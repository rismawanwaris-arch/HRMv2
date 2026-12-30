const { query } = require('../db');
const { getPeriodDateRange, getPeriodForDate, getPeriodLabel } = require('../utils/payrollCalc');
const {
  resolveEffectiveSchedule,
  isCsEmployee,
  isStaffEmployee,
  getSettings,
  getPenaltyRules,
  normalizeTimeHHMM,
  computeStatus,
  syncEmployeePeriod,
} = require('../utils/attendanceSync');
const { resolveBackupRate } = require('../utils/backupRates');

const BACKUP_SHIFTS_REGULAR = ['Pagi', 'Siang'];
const BACKUP_SHIFTS_CS = ['Pagi', 'Siang', 'Sore'];

/**
 * GET /api/attendance/employees (also reused by /api/discipline/employees)
 * Returns PII-minimized active employee list for operational dropdowns (e.g. backup & discipline).
 */
exports.getEmployeeOptions = async (req, res) => {
  try {
    const rows = await query.all(
      `SELECT e.id, e.name, e.position, e.employee_type, e.branch_id,
              b.name AS branch_name, b.code AS branch_code
       FROM employees e
       LEFT JOIN branches b ON e.branch_id = b.id
       WHERE e.status = 'Active'
       ORDER BY e.name ASC`
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('API Error (getEmployeeOptions):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * GET /api/attendance/daily?date=YYYY-MM-DD[&branch_id=N]
 * Returns all active employees with their daily attendance record for the given date.
 */
exports.getByDate = async (req, res) => {
  try {
    const { date, branch_id, city } = req.query;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, message: 'Parameter date wajib format YYYY-MM-DD.' });
    }

    let sql = `
      SELECT e.id, e.name, e.position, e.employee_type, e.status AS employee_status, e.resign_date,
             e.branch_id, b.name AS branch_name, b.city AS branch_city,
             d.id AS record_id, d.shift, d.check_in_time, d.status, d.is_late, d.notes,
             d.checkin_lat, d.checkin_lng, d.checkin_distance_m, d.checkin_photo
      FROM employees e
      LEFT JOIN branches b ON e.branch_id = b.id
      LEFT JOIN daily_attendance d ON d.employee_id = e.id AND d.date = ?
      WHERE (e.status = 'Active' OR (e.status IN ('Resign', 'Terminated') AND e.resign_date IS NOT NULL AND e.resign_date >= ?))
    `;
    const params = [date, date];
    if (branch_id) { sql += ' AND e.branch_id = ?'; params.push(branch_id); }
    if (city && String(city).trim() !== '') {
      sql += " AND LOWER(TRIM(COALESCE(b.city, ''))) LIKE LOWER(?)";
      params.push(`%${String(city).trim()}%`);
    }
    sql += ' ORDER BY b.city ASC, b.name ASC, e.name ASC';

    const settings = await getSettings();
    const rows = await query.all(sql, params);
    // Employees without a record get default Belum Absen status
    const result = rows.map(r => ({
      ...r,
      is_cs: isCsEmployee(r),
      is_staff: isStaffEmployee(r),
      status: r.status || 'Belum Absen',
      shift: r.shift || '',
      check_in_time: r.check_in_time || '',
      notes: r.notes || '',
    }));
    const effective = await resolveEffectiveSchedule(date, settings);

    // Backup sessions (employees working at this branch on loan from other branches)
    let backupSql = `
      SELECT ab.id, ab.employee_id, ab.date, ab.shift, ab.branch_id, ab.check_in_time, ab.status, ab.is_late,
             ab.replaced_employee_id, ab.charge_replaced, COALESCE(ab.payment_source, 'payroll') AS payment_source,
             ab.rate_amount, ab.notes,
             e.name AS employee_name, e.position, e.employee_type, e.branch_id AS home_branch_id,
             hb.name AS home_branch_name, hb.city AS home_branch_city,
             tb.name AS branch_name, tb.city AS branch_city,
             re.name AS replaced_name,
             (SELECT d2.status FROM daily_attendance d2 WHERE d2.employee_id = ab.replaced_employee_id AND d2.date = ab.date) AS replaced_status
      FROM attendance_backups ab
      JOIN employees e ON e.id = ab.employee_id
      LEFT JOIN branches hb ON hb.id = e.branch_id
      JOIN branches tb ON tb.id = ab.branch_id
      LEFT JOIN employees re ON re.id = ab.replaced_employee_id
      WHERE ab.date = ?
    `;
    const backupParams = [date];
    if (branch_id) { backupSql += ' AND ab.branch_id = ?'; backupParams.push(branch_id); }
    if (city && String(city).trim() !== '') {
      backupSql += " AND LOWER(TRIM(COALESCE(tb.city, ''))) LIKE LOWER(?)";
      backupParams.push(`%${String(city).trim()}%`);
    }
    backupSql += ' ORDER BY tb.name ASC, ab.shift ASC, e.name ASC';
    const backupRows = await query.all(backupSql, backupParams);
    const backupSessions = backupRows.map(b => ({
      ...b,
      is_cs: isCsEmployee({ position: b.position, employee_type: b.employee_type, branch_name: b.home_branch_name }),
      is_staff: isStaffEmployee({ position: b.position, employee_type: b.employee_type, branch_name: b.home_branch_name }),
      replaced_status: b.replaced_employee_id ? (b.replaced_status || 'Belum Absen') : null,
    }));

    res.json({
      success: true,
      data: result,
      backup_sessions: backupSessions,
      cutoffs: effective.regular,
      cs_cutoffs: {
        pagi: effective.cs.Pagi.cutoff,
        siang: effective.cs.Siang.cutoff,
        sore: effective.cs.Sore.cutoff,
      },
      cs_schedules: effective.cs,
      staff_schedule: effective.staff,
      schedule_info: {
        type: effective.type,
        label: effective.label,
        name: effective.name,
        target_group: effective.target_group,
        is_free_late: effective.is_free_late,
        notes: effective.notes,
      },
    });
  } catch (err) {
    console.error('API Error (attendance getByDate):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * POST /api/attendance/backup
 * Body: { employee_id, date, shift, branch_id, check_in_time?, replaced_employee_id?, notes? }
 * Records an employee working a shift at another branch (backup). Rate is snapshotted from backup_rate_rules.
 */
exports.createBackup = async (req, res) => {
  try {
    const employeeId = parseInt(req.body.employee_id, 10);
    const branchId = parseInt(req.body.branch_id, 10);
    const date = String(req.body.date || '').trim();
    const shift = String(req.body.shift || '').trim();
    const replacedId = req.body.replaced_employee_id ? parseInt(req.body.replaced_employee_id, 10) : null;
    const notes = req.body.notes ? String(req.body.notes).slice(0, 300) : null;

    if (!employeeId || !branchId) return res.status(400).json({ success: false, message: 'Karyawan dan cabang tujuan wajib diisi.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ success: false, message: 'Format tanggal harus YYYY-MM-DD.' });

    const emp = await query.get(
      `SELECT e.id, e.name, e.position, e.employee_type, e.branch_id, b.name AS branch_name
       FROM employees e LEFT JOIN branches b ON e.branch_id = b.id
       WHERE e.id = ? AND e.status = 'Active'`,
      [employeeId]
    );
    if (!emp) return res.status(404).json({ success: false, message: 'Karyawan tidak ditemukan atau tidak aktif.' });
    const isCs = isCsEmployee(emp);
    const isStaff = isStaffEmployee(emp);

    const allowedShifts = isCs ? BACKUP_SHIFTS_CS : BACKUP_SHIFTS_REGULAR;
    if (!allowedShifts.includes(shift)) {
      return res.status(400).json({ success: false, message: `Shift backup harus salah satu dari: ${allowedShifts.join(', ')}.` });
    }

    const branch = await query.get("SELECT id, name, city FROM branches WHERE id = ? AND status = 'Active'", [branchId]);
    if (!branch) return res.status(404).json({ success: false, message: 'Cabang tujuan tidak ditemukan atau tidak aktif.' });

    // Prevent backing up on the exact same shift already worked in daily_attendance on that date
    const ownSameDay = await query.get(
      "SELECT shift, status FROM daily_attendance WHERE employee_id = ? AND date = ? AND status IN ('Hadir', 'Telat')",
      [employeeId, date]
    );
    if (
      ownSameDay &&
      (ownSameDay.shift === shift ||
        ownSameDay.shift === 'Fullday' ||
        (ownSameDay.shift === 'Staff' && (shift === 'Pagi' || shift === 'Siang')))
    ) {
      return res.status(409).json({
        success: false,
        message: `${emp.name} sudah tercatat masuk pada shift ${ownSameDay.shift} tanggal ${date}. Pilih shift lain untuk backup.`,
      });
    }

    if (replacedId) {
      if (replacedId === employeeId) return res.status(400).json({ success: false, message: 'Karyawan yang digantikan tidak boleh sama dengan karyawan backup.' });
      const replaced = await query.get('SELECT id FROM employees WHERE id = ?', [replacedId]);
      if (!replaced) return res.status(404).json({ success: false, message: 'Karyawan yang digantikan tidak ditemukan.' });
    }

    let cleanTime = '';
    if (req.body.check_in_time && String(req.body.check_in_time).trim() !== '') {
      const normalized = normalizeTimeHHMM(req.body.check_in_time);
      if (!normalized) return res.status(400).json({ success: false, message: 'Format jam masuk harus HH:MM (contoh 14:20).' });
      cleanTime = normalized;
    }

    const dup = await query.get('SELECT id FROM attendance_backups WHERE employee_id = ? AND date = ? AND shift = ?', [employeeId, date, shift]);
    if (dup) {
      return res.status(409).json({ success: false, message: `${emp.name} sudah tercatat backup shift ${shift} pada ${date}.` });
    }

    const settings = await getSettings();
    const effectiveSchedule = await resolveEffectiveSchedule(date, settings);
    let status = 'Hadir';
    let isLate = 0;
    if (cleanTime) {
      const computed = computeStatus(shift, cleanTime, settings, isCs, effectiveSchedule, isStaff);
      status = computed.status;
      isLate = computed.is_late;
    }

    const rule = await resolveBackupRate(branch, date);
    const rate = rule ? Math.round(rule.amount_per_shift || 0) : 0;
    const paymentSource = req.body.payment_source !== undefined && req.body.payment_source !== null && String(req.body.payment_source).trim() !== ''
      ? String(req.body.payment_source).trim()
      : 'payroll';
    if (!['payroll', 'outlet_cash'].includes(paymentSource)) {
      return res.status(400).json({ success: false, message: "Sumber bayar harus 'payroll' atau 'outlet_cash'." });
    }
    const chargeReplaced =
      paymentSource === 'payroll' &&
      replacedId &&
      (req.body.charge_replaced === true || req.body.charge_replaced === 1 || req.body.charge_replaced === '1')
        ? 1
        : 0;

    const result = await query.run(
      `INSERT INTO attendance_backups
        (employee_id, date, shift, branch_id, check_in_time, status, is_late, replaced_employee_id, charge_replaced, payment_source, rate_amount, rate_rule_id, notes, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [employeeId, date, shift, branchId, cleanTime || null, status, isLate, replacedId, chargeReplaced, paymentSource, rate, rule ? rule.id : null, notes, req.user?.username || null]
    );
    if (replacedId && chargeReplaced === 1) {
      const startDay = parseInt(settings.payroll_period_start_day, 10) || 29;
      const endDay = parseInt(settings.payroll_period_end_day, 10) || 28;
      const period = getPeriodForDate(date, startDay, endDay);
      const rules = await getPenaltyRules();
      await syncEmployeePeriod(replacedId, period, settings, rules);
    }
    const created = await query.get('SELECT * FROM attendance_backups WHERE id = ?', [result.id]);
    res.status(201).json({
      success: true,
      data: created,
      message: `Backup ${emp.name} (${shift}) di ${branch.name} tersimpan${rate ? `, upah backup Rp ${rate.toLocaleString('id-ID')}` : ''}.`,
      rate_missing: !rule,
    });
  } catch (err) {
    console.error('API Error (attendance createBackup):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * PATCH /api/attendance/backup/:id/charge
 * Toggle charge_replaced (Skema A) on an existing backup session and re-sync replaced employee.
 */
exports.toggleBackupCharge = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await query.get(
      "SELECT id, replaced_employee_id, date, charge_replaced, COALESCE(payment_source, 'payroll') AS payment_source FROM attendance_backups WHERE id = ?",
      [id]
    );
    if (!existing) return res.status(404).json({ success: false, message: 'Data backup tidak ditemukan.' });
    if (existing.payment_source === 'outlet_cash') {
      return res.status(400).json({ success: false, message: 'Backup kas operasional outlet tidak dapat memotong gaji karyawan lain.' });
    }
    if (!existing.replaced_employee_id) {
      return res.status(400).json({ success: false, message: 'Sesi backup ini tidak memiliki karyawan yang digantikan.' });
    }
    const nextCharge =
      req.body.charge_replaced !== undefined
        ? (req.body.charge_replaced === true || req.body.charge_replaced === 1 || req.body.charge_replaced === '1' ? 1 : 0)
        : (existing.charge_replaced ? 0 : 1);

    await query.run(
      'UPDATE attendance_backups SET charge_replaced = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [nextCharge, id]
    );

    const settings = await getSettings();
    const startDay = parseInt(settings.payroll_period_start_day, 10) || 29;
    const endDay = parseInt(settings.payroll_period_end_day, 10) || 28;
    const period = getPeriodForDate(existing.date, startDay, endDay);
    const rules = await getPenaltyRules();
    await syncEmployeePeriod(existing.replaced_employee_id, period, settings, rules);

    const updated = await query.get('SELECT * FROM attendance_backups WHERE id = ?', [id]);
    res.json({
      success: true,
      data: updated,
      message: nextCharge ? 'Potongan Skema A diaktifkan untuk karyawan yang digantikan.' : 'Potongan Skema A dinonaktifkan (ditanggung perusahaan).',
    });
  } catch (err) {
    console.error('API Error (attendance toggleBackupCharge):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * DELETE /api/attendance/backup/:id
 */
exports.deleteBackup = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await query.get('SELECT id, replaced_employee_id, date, charge_replaced FROM attendance_backups WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ success: false, message: 'Data backup tidak ditemukan.' });
    await query.run('DELETE FROM attendance_backups WHERE id = ?', [id]);
    if (existing.replaced_employee_id && existing.charge_replaced) {
      const settings = await getSettings();
      const startDay = parseInt(settings.payroll_period_start_day, 10) || 29;
      const endDay = parseInt(settings.payroll_period_end_day, 10) || 28;
      const period = getPeriodForDate(existing.date, startDay, endDay);
      const rules = await getPenaltyRules();
      await syncEmployeePeriod(existing.replaced_employee_id, period, settings, rules);
    }
    res.json({ success: true, message: 'Data backup dihapus.' });
  } catch (err) {
    console.error('API Error (attendance deleteBackup):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * PUT /api/attendance/daily/:employeeId/:date
 * Upsert daily attendance for one employee.
 * Body: { shift, check_in_time?, status?, notes? }
 * - If check_in_time provided: auto-compute status (Hadir/Telat) from shift cutoff.
 * - If no check_in_time: use explicit status (Tidak Hadir / Izin / Sakit).
 * Auto-syncs to attendance_records after saving.
 */
exports.upsertDaily = async (req, res) => {
  try {
    const employeeId = parseInt(req.params.employeeId, 10);
    const { date } = req.params;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, message: 'Format date harus YYYY-MM-DD.' });
    }

    const emp = await query.get(
      `SELECT e.id, e.position, e.employee_type, b.name AS branch_name
       FROM employees e
       LEFT JOIN branches b ON e.branch_id = b.id
       WHERE e.id = ? AND (e.status = 'Active' OR (e.status IN ('Resign', 'Terminated') AND e.resign_date IS NOT NULL AND e.resign_date >= ?))`,
      [employeeId, date]
    );
    if (!emp) return res.status(404).json({ success: false, message: 'Karyawan tidak ditemukan atau tidak aktif.' });
    const isCs = isCsEmployee(emp);
    const isStaff = isStaffEmployee(emp);

    const { shift: rawShift = '', check_in_time = '', status: bodyStatus = 'Tidak Hadir', notes = '', manual_status = false } = req.body;
    const shift = (!isCs && rawShift === 'Sore') ? 'Siang' : rawShift;
    let cleanTime = '';
    if (check_in_time && String(check_in_time).trim() !== '') {
      const normalized = normalizeTimeHHMM(check_in_time);
      if (!normalized) {
        return res.status(400).json({ success: false, message: 'Format jam masuk harus HH:MM (contoh 06:30).' });
      }
      cleanTime = normalized;
    }

    const settings = await getSettings();
    const effectiveSchedule = await resolveEffectiveSchedule(date, settings);

    let status, is_late;
    if (cleanTime) {
      if (manual_status && ['Hadir', 'Telat'].includes(bodyStatus)) {
        status = bodyStatus;
        is_late = bodyStatus === 'Telat' ? 1 : 0;
      } else {
        const computed = computeStatus(shift, cleanTime, settings, isCs, effectiveSchedule, isStaff);
        status = computed.status;
        is_late = computed.is_late;
      }
    } else {
      // Manual status: Tidak Hadir, Izin, Sakit, Cuti, Libur
      const allowed = ['Tidak Hadir', 'Izin', 'Sakit', 'Cuti', 'Libur'];
      status = allowed.includes(bodyStatus) ? bodyStatus : 'Tidak Hadir';
      is_late = 0;
    }

    const existing = await query.get(
      'SELECT id FROM daily_attendance WHERE employee_id = ? AND date = ?',
      [employeeId, date]
    );

    if (existing) {
      await query.run(
        `UPDATE daily_attendance SET shift=?, check_in_time=?, status=?, is_late=?, notes=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
        [shift, cleanTime || null, status, is_late, notes || null, existing.id]
      );
    } else {
      await query.run(
        `INSERT INTO daily_attendance (employee_id, date, shift, check_in_time, status, is_late, notes) VALUES (?,?,?,?,?,?,?)`,
        [employeeId, date, shift, cleanTime || null, status, is_late, notes || null]
      );
    }

    // Auto-sync to attendance_records for the payroll period that this date falls into
    const startDay = parseInt(settings.payroll_period_start_day, 10) || 29;
    const endDay = parseInt(settings.payroll_period_end_day, 10) || 28;
    const period = getPeriodForDate(date, startDay, endDay);
    const rules = await getPenaltyRules();
    await syncEmployeePeriod(employeeId, period, settings, rules);

    const saved = await query.get(
      'SELECT * FROM daily_attendance WHERE employee_id = ? AND date = ?',
      [employeeId, date]
    );
    // Preserve employee_id in `id` and expose daily_attendance PK as `record_id` matching getByDate shape
    res.json({
      success: true,
      data: {
        ...saved,
        record_id: saved.id,
        id: employeeId,
        shift: saved.shift || '',
        check_in_time: saved.check_in_time || '',
        notes: saved.notes || '',
      },
      message: 'Absensi disimpan.'
    });
  } catch (err) {
    console.error('API Error (attendance upsertDaily):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * GET /api/attendance/monthly?period=YYYY-MM[&branch_id=N]
 * Monthly summary per employee aggregated from daily_attendance.
 * Also includes cash_advance/fake_money from attendance_records (manual inputs).
 */
exports.getMonthlySummary = async (req, res) => {
  try {
    const { period, branch_id, city } = req.query;
    if (!period || !/^\d{4}-\d{2}$/.test(period)) {
      return res.status(400).json({ success: false, message: 'Parameter period wajib format YYYY-MM.' });
    }
    const settings = await getSettings();
    const startDay = parseInt(settings.payroll_period_start_day, 10) || 29;
    const endDay = parseInt(settings.payroll_period_end_day, 10) || 28;
    const { startDate, endDate } = getPeriodDateRange(period, startDay, endDay);

    let sql = `
      SELECT e.id, e.name, e.position, e.employee_type, e.status AS employee_status, e.resign_date,
             e.branch_id, b.name AS branch_name, b.city AS branch_city,
             COUNT(d.id) AS total_recorded,
             COUNT(CASE WHEN d.status = 'Hadir' THEN 1 END) AS days_hadir,
             COUNT(CASE WHEN d.status = 'Telat' THEN 1 END) AS days_telat,
             COUNT(CASE WHEN d.status = 'Tidak Hadir' THEN 1 END) AS days_tidak_hadir,
             COUNT(CASE WHEN d.status = 'Izin' THEN 1 END) AS days_izin,
             COUNT(CASE WHEN d.status = 'Sakit' THEN 1 END) AS days_sakit,
             COUNT(CASE WHEN d.status = 'Cuti' THEN 1 END) AS days_cuti,
             COUNT(CASE WHEN d.status = 'Libur' THEN 1 END) AS days_libur,
             COUNT(CASE WHEN d.shift = 'Fullday' AND d.status IN ('Hadir', 'Telat') THEN 1 END) AS days_fullday,
             (
               COUNT(CASE WHEN d.status IN ('Hadir', 'Telat') AND COALESCE(d.shift, '') != 'Fullday' THEN 1 END)
               + (2 * COUNT(CASE WHEN d.shift = 'Fullday' AND d.status IN ('Hadir', 'Telat') THEN 1 END))
               + COUNT(CASE WHEN d.status = 'Cuti' THEN 1 END)
             ) AS effective_days,
             COUNT(CASE WHEN d.is_late = 1 THEN 1 END) AS late_count,
             (SELECT COUNT(*) FROM attendance_backups ab WHERE ab.employee_id = e.id AND ab.date BETWEEN ? AND ? AND ab.status IN ('Hadir', 'Telat') AND COALESCE(ab.payment_source, 'payroll') = 'payroll') AS backup_count,
             (SELECT COALESCE(SUM(ab.rate_amount), 0) FROM attendance_backups ab WHERE ab.employee_id = e.id AND ab.date BETWEEN ? AND ? AND ab.status IN ('Hadir', 'Telat') AND COALESCE(ab.payment_source, 'payroll') = 'payroll') AS backup_amount,
             (SELECT COUNT(*) FROM attendance_backups ab WHERE ab.replaced_employee_id = e.id AND ab.date BETWEEN ? AND ?) AS replaced_count,
             (SELECT COUNT(*) FROM attendance_backups ab WHERE ab.replaced_employee_id = e.id AND ab.date BETWEEN ? AND ? AND ab.status IN ('Hadir', 'Telat') AND COALESCE(ab.charge_replaced, 0) = 1 AND COALESCE(ab.payment_source, 'payroll') = 'payroll') AS replaced_charged_count,
             (SELECT COALESCE(SUM(ab.rate_amount), 0) FROM attendance_backups ab WHERE ab.replaced_employee_id = e.id AND ab.date BETWEEN ? AND ? AND ab.status IN ('Hadir', 'Telat') AND COALESCE(ab.charge_replaced, 0) = 1 AND COALESCE(ab.payment_source, 'payroll') = 'payroll') AS deduction_backup,
             (SELECT COUNT(DISTINCT ab.date) FROM attendance_backups ab WHERE ab.employee_id = e.id AND ab.date BETWEEN ? AND ? AND ab.status IN ('Hadir', 'Telat') AND COALESCE(ab.payment_source, 'payroll') = 'payroll'
               AND NOT EXISTS (SELECT 1 FROM daily_attendance dd WHERE dd.employee_id = e.id AND dd.date = ab.date AND dd.status IN ('Hadir', 'Telat', 'Cuti'))) AS backup_extra_days,
             a.id AS record_id, a.days_absent, a.late_count AS rec_late_count,
             a.cash_advance, a.fake_money,
             a.deduction_absent, a.deduction_late, a.asben_contribution, a.notes AS rec_notes
      FROM employees e
      LEFT JOIN branches b ON e.branch_id = b.id
      LEFT JOIN daily_attendance d ON d.employee_id = e.id AND d.date BETWEEN ? AND ?
      LEFT JOIN attendance_records a ON a.employee_id = e.id AND a.period = ?
      WHERE (e.status = 'Active' OR (e.status IN ('Resign', 'Terminated') AND e.resign_date IS NOT NULL AND e.resign_date >= ?))
    `;
    const params = [
      startDate, endDate,
      startDate, endDate,
      startDate, endDate,
      startDate, endDate,
      startDate, endDate,
      startDate, endDate,
      startDate, endDate,
      period, startDate,
    ];
    if (branch_id) { sql += ' AND e.branch_id = ?'; params.push(branch_id); }
    if (city && String(city).trim() !== '') {
      sql += " AND LOWER(TRIM(COALESCE(b.city, ''))) LIKE LOWER(?)";
      params.push(`%${String(city).trim()}%`);
    }
    sql += ' GROUP BY e.id ORDER BY b.city ASC, b.name ASC, e.name ASC';

    const rows = await query.all(sql, params);
    for (const r of rows) {
      r.effective_days = (r.effective_days || 0) + (r.backup_extra_days || 0);
      r.is_cs = isCsEmployee(r);
      r.is_staff = isStaffEmployee(r);
    }
    res.json({
      success: true,
      data: rows,
      period_range: { startDate, endDate, label: getPeriodLabel(period, startDay, endDay) }
    });
  } catch (err) {
    console.error('API Error (attendance getMonthlySummary):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * GET /api/attendance/daily-detail/:employeeId?period=YYYY-MM
 * Day-by-day records for one employee in a given period.
 */
exports.getEmployeeDailyDetail = async (req, res) => {
  try {
    const employeeId = parseInt(req.params.employeeId, 10);
    const { period } = req.query;
    if (!period || !/^\d{4}-\d{2}$/.test(period)) {
      return res.status(400).json({ success: false, message: 'period wajib format YYYY-MM.' });
    }
    const settings = await getSettings();
    const startDay = parseInt(settings.payroll_period_start_day, 10) || 29;
    const endDay = parseInt(settings.payroll_period_end_day, 10) || 28;
    const { startDate, endDate } = getPeriodDateRange(period, startDay, endDay);
    const emp = await query.get(
      `SELECT e.id, e.position, e.employee_type, b.name AS branch_name
       FROM employees e
       LEFT JOIN branches b ON e.branch_id = b.id
       WHERE e.id = ?`,
      [employeeId]
    );
    const isCs = isCsEmployee(emp);
    const isStaff = isStaffEmployee(emp);
    const csSchedules = require('../utils/attendanceSync').getCsSchedules(settings);
    const rows = await query.all(
      'SELECT * FROM daily_attendance WHERE employee_id = ? AND date BETWEEN ? AND ? ORDER BY date ASC',
      [employeeId, startDate, endDate]
    );
    const backups = await query.all(
      `SELECT ab.id, ab.date, ab.shift, ab.check_in_time, ab.status, ab.is_late, ab.rate_amount, ab.notes,
              ab.branch_id, tb.name AS branch_name, tb.city AS branch_city,
              ab.replaced_employee_id, re.name AS replaced_name
       FROM attendance_backups ab
       JOIN branches tb ON tb.id = ab.branch_id
       LEFT JOIN employees re ON re.id = ab.replaced_employee_id
       WHERE ab.employee_id = ? AND ab.date BETWEEN ? AND ?
       ORDER BY ab.date ASC, ab.shift ASC`,
      [employeeId, startDate, endDate]
    );
    const enrichedRows = [];
    for (const r of rows) {
      const eff = await resolveEffectiveSchedule(r.date, settings);
      let effectiveCutoff = eff.regular.pagi;
      if (isCs) {
        effectiveCutoff = r.shift === 'Sore' ? eff.cs.Sore.cutoff : r.shift === 'Siang' ? eff.cs.Siang.cutoff : eff.cs.Pagi.cutoff;
      } else if (isStaff) {
        effectiveCutoff = eff.staff.cutoff;
      } else if (r.shift === 'Siang') {
        effectiveCutoff = eff.regular.siang;
      }
      enrichedRows.push({ ...r, effective_cutoff: effectiveCutoff });
    }
    const staffStart = normalizeTimeHHMM(settings.staff_shift_start) || '08:00';
    const staffEnd = normalizeTimeHHMM(settings.staff_shift_end) || '16:00';
    res.json({
      success: true,
      data: enrichedRows,
      backups,
      is_cs: isCs,
      is_staff: isStaff,
      staff_schedule: { start: staffStart, end: staffEnd, cutoff: staffStart },
      period_range: { startDate, endDate, label: getPeriodLabel(period, startDay, endDay) },
      cutoffs: {
        pagi: normalizeTimeHHMM(settings.shift_pagi_cutoff) || '06:30',
        siang: normalizeTimeHHMM(settings.shift_siang_cutoff) || '14:30',
      },
      cs_cutoffs: {
        pagi: csSchedules.Pagi.cutoff,
        siang: csSchedules.Siang.cutoff,
        sore: csSchedules.Sore.cutoff,
      },
    });
  } catch (err) {
    console.error('API Error (attendance getEmployeeDailyDetail):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * PUT /api/attendance/record/:employeeId/:period
 * Update cash_advance/fake_money/notes on the monthly attendance_record.
 */
exports.upsertRecord = async (req, res) => {
  try {
    const employeeId = parseInt(req.params.employeeId, 10);
    const { period } = req.params;
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return res.status(400).json({ success: false, message: 'Format period harus YYYY-MM.' });
    }
    const emp = await query.get('SELECT id FROM employees WHERE id = ?', [employeeId]);
    if (!emp) return res.status(404).json({ success: false, message: 'Karyawan tidak ditemukan.' });

    const cash_advance = Math.max(0, parseFloat(req.body.cash_advance) || 0);
    const fake_money = Math.max(0, parseFloat(req.body.fake_money) || 0);

    const existing = await query.get(
      'SELECT id, notes FROM attendance_records WHERE employee_id = ? AND period = ?',
      [employeeId, period]
    );
    const finalNotes = req.body.notes !== undefined
      ? String(req.body.notes ?? '')
      : (existing ? (existing.notes || '') : '');

    if (existing) {
      await query.run(
        `UPDATE attendance_records SET cash_advance=?, fake_money=?, notes=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
        [cash_advance, fake_money, finalNotes, existing.id]
      );
    } else {
      await query.run(
        `INSERT INTO attendance_records (employee_id, period, cash_advance, fake_money, notes) VALUES (?,?,?,?,?)`,
        [employeeId, period, cash_advance, fake_money, finalNotes]
      );
    }
    const saved = await query.get(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND period = ?',
      [employeeId, period]
    );
    res.json({ success: true, data: saved, message: 'Kasbon/uang palsu disimpan.' });
  } catch (err) {
    console.error('API Error (attendance upsertRecord):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * POST /api/attendance/sync/:period
 * Sync all employees' daily_attendance → attendance_records for the period.
 */
exports.syncPeriod = async (req, res) => {
  try {
    const { period } = req.params;
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return res.status(400).json({ success: false, message: 'Format period harus YYYY-MM.' });
    }
    const settings = await getSettings();
    const rules = await getPenaltyRules();
    const startDay = parseInt(settings.payroll_period_start_day, 10) || 29;
    const endDay = parseInt(settings.payroll_period_end_day, 10) || 28;
    const { startDate, endDate } = getPeriodDateRange(period, startDay, endDay);

    const employees = await query.all(
      `SELECT DISTINCT employee_id FROM daily_attendance WHERE date BETWEEN ? AND ?`,
      [startDate, endDate]
    );

    for (const { employee_id } of employees) {
      await syncEmployeePeriod(employee_id, period, settings, rules);
    }

    res.json({ success: true, message: `Sinkronisasi selesai untuk ${employees.length} karyawan.` });
  } catch (err) {
    console.error('API Error (attendance syncPeriod):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * GET /api/attendance/summary?period=YYYY-MM[&branch_id=N]
 * Branch-level ASBEN aggregate (used by payroll/financial reports).
 */
exports.summary = async (req, res) => {
  try {
    const { period, branch_id } = req.query;
    if (!period) return res.status(400).json({ success: false, message: 'period wajib.' });

    let sql = `
      SELECT b.id AS branch_id, b.name AS branch_name,
             COUNT(a.id) AS recorded,
             COALESCE(SUM(a.days_absent),0) AS total_absent_days,
             COALESCE(SUM(a.deduction_absent),0) AS total_absent_deduction,
             COALESCE(SUM(a.deduction_late),0) AS total_late_deduction,
             COALESCE(SUM(a.asben_contribution),0) AS total_asben,
             COALESCE(SUM(a.cash_advance),0) AS total_kasbon,
             COALESCE(SUM(a.fake_money),0) AS total_fake_money
      FROM branches b
      LEFT JOIN employees e ON e.branch_id = b.id AND e.status = 'Active'
      LEFT JOIN attendance_records a ON a.employee_id = e.id AND a.period = ?
      WHERE b.status = 'Active'
    `;
    const params = [period];
    if (branch_id) { sql += ' AND b.id = ?'; params.push(branch_id); }
    sql += ' GROUP BY b.id ORDER BY b.name ASC';

    const rows = await query.all(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('API Error (attendance summary):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};
