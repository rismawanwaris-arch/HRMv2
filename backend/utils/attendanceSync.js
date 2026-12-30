const { query } = require('../db');
const {
  calcDeductionAbsent,
  calcDeductionLate,
  getPeriodDateRange,
} = require('./payrollCalc');

async function getSettings() {
  const rows = await query.all('SELECT key, value FROM system_settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

async function getPenaltyRules() {
  return query.all('SELECT * FROM late_penalty_rules ORDER BY min_count ASC');
}

function normalizeTimeHHMM(raw) {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

const CS_SHIFT_SCHEDULES = {
  Pagi:  { start: '06:30', end: '12:00', cutoff: '06:30' },
  Siang: { start: '11:30', end: '17:00', cutoff: '11:30' },
  Sore:  { start: '16:30', end: '22:00', cutoff: '16:30' },
};

/**
 * Resolve effective CS 3-shift schedules from system_settings (falling back to defaults).
 * @param {Object} [settings={}]
 */
function getCsSchedules(settings = {}) {
  const pagiStart = normalizeTimeHHMM(settings.cs_shift_pagi_start) || CS_SHIFT_SCHEDULES.Pagi.start;
  const pagiEnd = normalizeTimeHHMM(settings.cs_shift_pagi_end) || CS_SHIFT_SCHEDULES.Pagi.end;
  const siangStart = normalizeTimeHHMM(settings.cs_shift_siang_start) || CS_SHIFT_SCHEDULES.Siang.start;
  const siangEnd = normalizeTimeHHMM(settings.cs_shift_siang_end) || CS_SHIFT_SCHEDULES.Siang.end;
  const soreStart = normalizeTimeHHMM(settings.cs_shift_sore_start) || CS_SHIFT_SCHEDULES.Sore.start;
  const soreEnd = normalizeTimeHHMM(settings.cs_shift_sore_end) || CS_SHIFT_SCHEDULES.Sore.end;
  return {
    Pagi:  { start: pagiStart, end: pagiEnd, cutoff: pagiStart },
    Siang: { start: siangStart, end: siangEnd, cutoff: siangStart },
    Sore:  { start: soreStart, end: soreEnd, cutoff: soreStart },
  };
}

/**
 * Determine whether an employee is a Customer Service (CS) employee.
 * Matches position ('CS' / 'Customer Service'), branch_name ('CS'), or employee_type ('CS').
 */
function isCsEmployee(emp) {
  if (!emp) return false;
  const pos = String(emp.position || '').trim();
  const branch = String(emp.branch_name || '').trim();
  const empType = String(emp.employee_type || '').trim();
  if (/^cs$/i.test(pos) || /\bcs\b/i.test(pos) || /c[ou]st[uo]mer\s*service/i.test(pos)) return true;
  if (/^cs$/i.test(branch)) return true;
  if (/^cs$/i.test(empType)) return true;
  return false;
}

/**
 * Determine whether an employee is a non-CS Staff employee.
 * CS employees (matched by isCsEmployee) must never be detected as Staff
 * even if their employee_type is 'Staff'.
 */
function isStaffEmployee(emp) {
  if (!emp) return false;
  if (isCsEmployee(emp)) return false;
  return /^staff$/i.test(String(emp.employee_type || '').trim());
}

/**
 * Get the late cutoff HH:MM for a given shift and employee type (CS vs Staff vs regular).
 */
function getShiftCutoff(shift, settings = {}, isCs = false, isStaff = false) {
  if (isCs) {
    const cs = getCsSchedules(settings);
    if (shift === 'Siang') return cs.Siang.cutoff;
    if (shift === 'Sore') return cs.Sore.cutoff;
    return cs.Pagi.cutoff; // Pagi & Fullday use morning cutoff
  }
  if (isStaff) {
    return normalizeTimeHHMM(settings.staff_shift_start) || '08:00';
  }
  return shift === 'Siang'
    ? (normalizeTimeHHMM(settings.shift_siang_cutoff) || '14:30')
    : (normalizeTimeHHMM(settings.shift_pagi_cutoff) || '06:30'); // Pagi & Fullday
}

/**
 * Check if a YYYY-MM-DD date string falls on Sunday (UTC-safe using local calendar parts).
 */
function isSundayDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 0;
}

/**
 * Check if a YYYY-MM-DD date string falls on Saturday (UTC-safe using local calendar parts).
 */
function isSaturdayDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 6;
}

/**
 * Resolve effective regular, CS & Staff schedules for a given YYYY-MM-DD date.
 * Precedence:
 *   1. Active special_work_schedules row matching date
 *   2. Sunday custom schedule (when date is Sunday and sunday_shift_enabled = '1' and scope matches)
 *   3. Saturday Staff schedule (when date is Saturday and staff_saturday_enabled is not '0')
 *   4. Normal Monday–Saturday schedule
 */
async function resolveEffectiveSchedule(dateStr, settings = {}) {
  const baseRegular = {
    pagi: normalizeTimeHHMM(settings.shift_pagi_cutoff) || '06:30',
    siang: normalizeTimeHHMM(settings.shift_siang_cutoff) || '14:30',
  };
  const baseCs = getCsSchedules(settings);
  const staffStart = normalizeTimeHHMM(settings.staff_shift_start) || '08:00';
  const staffEnd = normalizeTimeHHMM(settings.staff_shift_end) || '16:00';
  const baseStaff = {
    start: staffStart,
    end: staffEnd,
    cutoff: staffStart,
  };

  // 1. Determine day-of-week baseline (Sunday > Saturday Staff > Normal)
  let dayRegular = baseRegular;
  let dayCs = baseCs;
  let dayStaff = baseStaff;
  let daySchedule = {
    type: 'normal',
    label: 'Jadwal Normal (Senin–Sabtu)',
    name: 'Normal',
    target_group: 'all',
    is_free_late: false,
    notes: '',
  };

  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const sundayEnabled = settings.sunday_shift_enabled === '1' || settings.sunday_shift_enabled === true;
    const staffSatEnabled =
      settings.staff_saturday_enabled === undefined ||
      settings.staff_saturday_enabled === null ||
      settings.staff_saturday_enabled === '' ||
      settings.staff_saturday_enabled === '1' ||
      settings.staff_saturday_enabled === 1 ||
      settings.staff_saturday_enabled === true ||
      settings.staff_saturday_enabled === 'true';

    if (sundayEnabled && isSundayDate(dateStr)) {
      const scope = settings.sunday_shift_scope || 'all';
      const activeMonth = String(settings.sunday_shift_month || '').trim();
      const monthMatches = scope !== 'month' || !activeMonth || dateStr.startsWith(activeMonth);
      if (monthMatches) {
        dayRegular = {
          pagi: normalizeTimeHHMM(settings.sunday_shift_pagi_cutoff) || baseRegular.pagi,
          siang: normalizeTimeHHMM(settings.sunday_shift_siang_cutoff) || baseRegular.siang,
        };
        dayCs = {
          Pagi: {
            start: normalizeTimeHHMM(settings.sunday_cs_pagi_start) || baseCs.Pagi.start,
            end: normalizeTimeHHMM(settings.sunday_cs_pagi_end) || baseCs.Pagi.end,
            cutoff: normalizeTimeHHMM(settings.sunday_cs_pagi_start) || baseCs.Pagi.cutoff,
          },
          Siang: {
            start: normalizeTimeHHMM(settings.sunday_cs_siang_start) || baseCs.Siang.start,
            end: normalizeTimeHHMM(settings.sunday_cs_siang_end) || baseCs.Siang.end,
            cutoff: normalizeTimeHHMM(settings.sunday_cs_siang_start) || baseCs.Siang.cutoff,
          },
          Sore: {
            start: normalizeTimeHHMM(settings.sunday_cs_sore_start) || baseCs.Sore.start,
            end: normalizeTimeHHMM(settings.sunday_cs_sore_end) || baseCs.Sore.end,
            cutoff: normalizeTimeHHMM(settings.sunday_cs_sore_start) || baseCs.Sore.cutoff,
          },
        };
        const sunStaffStart = normalizeTimeHHMM(settings.sunday_staff_start) || baseStaff.start;
        const sunStaffEnd = normalizeTimeHHMM(settings.sunday_staff_end) || baseStaff.end;
        dayStaff = {
          start: sunStaffStart,
          end: sunStaffEnd,
          cutoff: sunStaffStart,
        };
        daySchedule = {
          type: 'sunday',
          label: scope === 'month' && activeMonth
            ? `Jadwal Khusus Hari Minggu (Bulan ${activeMonth})`
            : 'Jadwal Khusus Hari Minggu',
          name: 'Hari Minggu',
          target_group: 'all',
          is_free_late: false,
          notes: '',
        };
      }
    } else if (staffSatEnabled && isSaturdayDate(dateStr)) {
      const satStart = normalizeTimeHHMM(settings.staff_saturday_start) || '09:00';
      const satEnd = normalizeTimeHHMM(settings.staff_saturday_end) || '16:00';
      dayStaff = {
        start: satStart,
        end: satEnd,
        cutoff: satStart,
      };
      daySchedule = {
        type: 'saturday_staff',
        label: 'Jadwal Hari Sabtu (Staff)',
        name: 'Sabtu Staff',
        target_group: 'staff',
        is_free_late: false,
        notes: '',
      };
    }

    // 2. Overlay Special Date schedule (highest priority, only targeted groups)
    const special = await query.get(
      'SELECT * FROM special_work_schedules WHERE date = ? AND is_active = 1',
      [dateStr]
    );
    if (special) {
      const target = special.target_group || 'all';
      const applyRegular = target === 'all' || target === 'regular';
      const applyCs = target === 'all' || target === 'cs';
      const applyStaff = target === 'all' || target === 'staff';

      const regular = applyRegular
        ? {
            pagi: normalizeTimeHHMM(special.shift_pagi_cutoff) || dayRegular.pagi,
            siang: normalizeTimeHHMM(special.shift_siang_cutoff) || dayRegular.siang,
          }
        : dayRegular;

      const cs = applyCs
        ? {
            Pagi: {
              start: normalizeTimeHHMM(special.cs_shift_pagi_start) || dayCs.Pagi.start,
              end: normalizeTimeHHMM(special.cs_shift_pagi_end) || dayCs.Pagi.end,
              cutoff: normalizeTimeHHMM(special.cs_shift_pagi_start) || dayCs.Pagi.cutoff,
            },
            Siang: {
              start: normalizeTimeHHMM(special.cs_shift_siang_start) || dayCs.Siang.start,
              end: normalizeTimeHHMM(special.cs_shift_siang_end) || dayCs.Siang.end,
              cutoff: normalizeTimeHHMM(special.cs_shift_siang_start) || dayCs.Siang.cutoff,
            },
            Sore: {
              start: normalizeTimeHHMM(special.cs_shift_sore_start) || dayCs.Sore.start,
              end: normalizeTimeHHMM(special.cs_shift_sore_end) || dayCs.Sore.end,
              cutoff: normalizeTimeHHMM(special.cs_shift_sore_start) || dayCs.Sore.cutoff,
            },
          }
        : dayCs;

      const staff = applyStaff
        ? {
            start: normalizeTimeHHMM(special.staff_shift_start) || dayStaff.start,
            end: normalizeTimeHHMM(special.staff_shift_end) || dayStaff.end,
            cutoff: normalizeTimeHHMM(special.staff_shift_start) || dayStaff.cutoff,
          }
        : dayStaff;

      return {
        type: 'special',
        label: `Tanggal Spesial: ${special.name}`,
        name: special.name,
        target_group: target,
        is_free_late: Boolean(special.is_free_late),
        notes: special.notes || '',
        regular,
        cs,
        staff,
      };
    }
  }

  return {
    ...daySchedule,
    regular: dayRegular,
    cs: dayCs,
    staff: dayStaff,
  };
  return {
    type: 'normal',
    label: 'Jadwal Normal (Senin–Sabtu)',
    name: 'Normal',
    target_group: 'all',
    is_free_late: false,
    notes: '',
    regular: baseRegular,
    cs: baseCs,
    staff: baseStaff,
  };
}

/**
 * Compute attendance status from shift and check_in_time.
 * Supports optional resolved effectiveSchedule (from resolveEffectiveSchedule).
 * @param {string} shift
 * @param {string} checkInTime
 * @param {Object} settings
 * @param {boolean} [isCs=false]
 * @param {Object|null} [effectiveSchedule=null]
 * @param {boolean} [isStaff=false]
 * @returns {{ status: string, is_late: number }}
 */
function computeStatus(shift, checkInTime, settings, isCs = false, effectiveSchedule = null, isStaff = false) {
  if (!checkInTime) return { status: 'Tidak Hadir', is_late: 0 };
  const normalized = normalizeTimeHHMM(checkInTime) || String(checkInTime).trim();

  if (effectiveSchedule) {
    const applies =
      effectiveSchedule.target_group === 'all' ||
      (effectiveSchedule.target_group === 'cs' && isCs) ||
      (effectiveSchedule.target_group === 'staff' && isStaff && !isCs) ||
      (effectiveSchedule.target_group === 'regular' && !isCs && !isStaff);

    if (applies && effectiveSchedule.is_free_late) {
      return { status: 'Hadir', is_late: 0 };
    }
    let cutoff;
    if (isCs) {
      cutoff = shift === 'Sore'
        ? effectiveSchedule.cs.Sore.cutoff
        : shift === 'Siang'
          ? effectiveSchedule.cs.Siang.cutoff
          : effectiveSchedule.cs.Pagi.cutoff;
    } else if (isStaff) {
      cutoff = (effectiveSchedule.staff && effectiveSchedule.staff.cutoff)
        || normalizeTimeHHMM(settings && settings.staff_shift_start)
        || '08:00';
    } else {
      cutoff = shift === 'Siang' ? effectiveSchedule.regular.siang : effectiveSchedule.regular.pagi;
    }
    const late = normalized > cutoff;
    return { status: late ? 'Telat' : 'Hadir', is_late: late ? 1 : 0 };
  }

  const cutoff = getShiftCutoff(shift, settings, isCs, isStaff);
  const late = normalized > cutoff;
  return { status: late ? 'Telat' : 'Hadir', is_late: late ? 1 : 0 };
}

/**
 * Sync daily records for one employee+period -> update attendance_records aggregate.
 */
async function syncEmployeePeriod(employeeId, period, settings, rules) {
  const startDay = parseInt(settings.payroll_period_start_day, 10) || 29;
  const endDay = parseInt(settings.payroll_period_end_day, 10) || 28;
  const { startDate, endDate } = getPeriodDateRange(period, startDay, endDay);
  const agg = await query.get(
    `SELECT
       COUNT(CASE WHEN status = 'Tidak Hadir' AND NOT EXISTS (
         SELECT 1 FROM attendance_backups ab
         WHERE ab.replaced_employee_id = daily_attendance.employee_id
           AND ab.date = daily_attendance.date
           AND ab.status IN ('Hadir', 'Telat')
           AND COALESCE(ab.charge_replaced, 0) = 1
           AND COALESCE(ab.payment_source, 'payroll') = 'payroll'
       ) THEN 1 END) AS days_absent,
       COUNT(CASE WHEN is_late = 1 THEN 1 END) AS late_count
     FROM daily_attendance
     WHERE employee_id = ? AND date BETWEEN ? AND ?`,
    [employeeId, startDate, endDate]
  );

  const days_absent = agg ? agg.days_absent : 0;
  const late_count = agg ? agg.late_count : 0;

  const employee = await query.get('SELECT salary FROM employees WHERE id = ?', [employeeId]);
  if (!employee) return;

  const workingDays = parseInt(settings.working_days_per_month, 10) || 25;
  const deduction_absent = calcDeductionAbsent(days_absent, employee.salary, workingDays);
  const deduction_late = calcDeductionLate(late_count, rules);
  const asben_contribution = deduction_late;

  const existing = await query.get(
    'SELECT id FROM attendance_records WHERE employee_id = ? AND period = ?',
    [employeeId, period]
  );

  if (existing) {
    await query.run(
      `UPDATE attendance_records
         SET days_absent=?, late_count=?, deduction_absent=?, deduction_late=?,
             asben_contribution=?, updated_at=CURRENT_TIMESTAMP
       WHERE id=?`,
      [days_absent, late_count, deduction_absent, deduction_late, asben_contribution, existing.id]
    );
  } else {
    await query.run(
      `INSERT INTO attendance_records
         (employee_id, period, days_absent, late_count, deduction_absent, deduction_late, asben_contribution)
       VALUES (?,?,?,?,?,?,?)`,
      [employeeId, period, days_absent, late_count, deduction_absent, deduction_late, asben_contribution]
    );
  }
}

/**
 * Re-sync all existing attendance_records rows (used when penalty rules change).
 */
async function syncAllExistingAttendancePeriods() {
  const settings = await getSettings();
  const rules = await getPenaltyRules();
  const pairs = await query.all('SELECT DISTINCT employee_id, period FROM attendance_records');
  for (const row of pairs) {
    await syncEmployeePeriod(row.employee_id, row.period, settings, rules);
  }
}

module.exports = {
  CS_SHIFT_SCHEDULES,
  getCsSchedules,
  isCsEmployee,
  isStaffEmployee,
  isSundayDate,
  isSaturdayDate,
  resolveEffectiveSchedule,
  getShiftCutoff,
  getSettings,
  getPenaltyRules,
  normalizeTimeHHMM,
  computeStatus,
  syncEmployeePeriod,
  syncAllExistingAttendancePeriods,
};
