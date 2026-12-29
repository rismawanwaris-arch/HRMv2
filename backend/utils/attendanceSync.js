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
  if (/^cs$/i.test(pos) || /\bcs\b/i.test(pos) || /customer\s*service/i.test(pos)) return true;
  if (/^cs$/i.test(branch)) return true;
  if (/^cs$/i.test(empType)) return true;
  return false;
}

/**
 * Get the late cutoff HH:MM for a given shift and employee type (CS vs regular).
 */
function getShiftCutoff(shift, settings = {}, isCs = false) {
  if (isCs) {
    const cs = getCsSchedules(settings);
    if (shift === 'Siang') return cs.Siang.cutoff;
    if (shift === 'Sore') return cs.Sore.cutoff;
    return cs.Pagi.cutoff; // Pagi & Fullday use morning cutoff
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
 * Resolve effective regular & CS schedules for a given YYYY-MM-DD date.
 * Precedence:
 *   1. Active special_work_schedules row matching date
 *   2. Sunday custom schedule (when date is Sunday and sunday_shift_enabled = '1' and scope matches)
 *   3. Normal Monday–Saturday schedule
 */
async function resolveEffectiveSchedule(dateStr, settings = {}) {
  const baseRegular = {
    pagi: normalizeTimeHHMM(settings.shift_pagi_cutoff) || '06:30',
    siang: normalizeTimeHHMM(settings.shift_siang_cutoff) || '14:30',
  };
  const baseCs = getCsSchedules(settings);

  // 1. Check Special Date schedule (highest priority)
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const special = await query.get(
      'SELECT * FROM special_work_schedules WHERE date = ? AND is_active = 1',
      [dateStr]
    );
    if (special) {
      const target = special.target_group || 'all';
      const applyRegular = target === 'all' || target === 'regular';
      const applyCs = target === 'all' || target === 'cs';

      const regular = applyRegular
        ? {
            pagi: normalizeTimeHHMM(special.shift_pagi_cutoff) || baseRegular.pagi,
            siang: normalizeTimeHHMM(special.shift_siang_cutoff) || baseRegular.siang,
          }
        : baseRegular;

      const cs = applyCs
        ? {
            Pagi: {
              start: normalizeTimeHHMM(special.cs_shift_pagi_start) || baseCs.Pagi.start,
              end: normalizeTimeHHMM(special.cs_shift_pagi_end) || baseCs.Pagi.end,
              cutoff: normalizeTimeHHMM(special.cs_shift_pagi_start) || baseCs.Pagi.cutoff,
            },
            Siang: {
              start: normalizeTimeHHMM(special.cs_shift_siang_start) || baseCs.Siang.start,
              end: normalizeTimeHHMM(special.cs_shift_siang_end) || baseCs.Siang.end,
              cutoff: normalizeTimeHHMM(special.cs_shift_siang_start) || baseCs.Siang.cutoff,
            },
            Sore: {
              start: normalizeTimeHHMM(special.cs_shift_sore_start) || baseCs.Sore.start,
              end: normalizeTimeHHMM(special.cs_shift_sore_end) || baseCs.Sore.end,
              cutoff: normalizeTimeHHMM(special.cs_shift_sore_start) || baseCs.Sore.cutoff,
            },
          }
        : baseCs;

      return {
        type: 'special',
        label: `Tanggal Spesial: ${special.name}`,
        name: special.name,
        target_group: target,
        is_free_late: Boolean(special.is_free_late),
        notes: special.notes || '',
        regular,
        cs,
      };
    }

    // 2. Check Sunday custom schedule
    const sundayEnabled = settings.sunday_shift_enabled === '1' || settings.sunday_shift_enabled === true;
    if (sundayEnabled && isSundayDate(dateStr)) {
      const scope = settings.sunday_shift_scope || 'all';
      const activeMonth = String(settings.sunday_shift_month || '').trim();
      const monthMatches = scope !== 'month' || !activeMonth || dateStr.startsWith(activeMonth);
      if (monthMatches) {
        const regular = {
          pagi: normalizeTimeHHMM(settings.sunday_shift_pagi_cutoff) || baseRegular.pagi,
          siang: normalizeTimeHHMM(settings.sunday_shift_siang_cutoff) || baseRegular.siang,
        };
        const cs = {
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
        return {
          type: 'sunday',
          label: scope === 'month' && activeMonth
            ? `Jadwal Khusus Hari Minggu (Bulan ${activeMonth})`
            : 'Jadwal Khusus Hari Minggu',
          name: 'Hari Minggu',
          target_group: 'all',
          is_free_late: false,
          notes: '',
          regular,
          cs,
        };
      }
    }
  }

  // 3. Default Normal (Senin–Sabtu)
  return {
    type: 'normal',
    label: 'Jadwal Normal (Senin–Sabtu)',
    name: 'Normal',
    target_group: 'all',
    is_free_late: false,
    notes: '',
    regular: baseRegular,
    cs: baseCs,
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
 * @returns {{ status: string, is_late: number }}
 */
function computeStatus(shift, checkInTime, settings, isCs = false, effectiveSchedule = null) {
  if (!checkInTime) return { status: 'Tidak Hadir', is_late: 0 };
  const normalized = normalizeTimeHHMM(checkInTime) || String(checkInTime).trim();

  if (effectiveSchedule) {
    const applies =
      effectiveSchedule.target_group === 'all' ||
      (effectiveSchedule.target_group === 'cs' && isCs) ||
      (effectiveSchedule.target_group === 'regular' && !isCs);

    if (applies && effectiveSchedule.is_free_late) {
      return { status: 'Hadir', is_late: 0 };
    }
    const cutoff = isCs
      ? (shift === 'Sore'
          ? effectiveSchedule.cs.Sore.cutoff
          : shift === 'Siang'
            ? effectiveSchedule.cs.Siang.cutoff
            : effectiveSchedule.cs.Pagi.cutoff)
      : (shift === 'Siang' ? effectiveSchedule.regular.siang : effectiveSchedule.regular.pagi);
    const late = normalized > cutoff;
    return { status: late ? 'Telat' : 'Hadir', is_late: late ? 1 : 0 };
  }

  const cutoff = getShiftCutoff(shift, settings, isCs);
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
  isSundayDate,
  resolveEffectiveSchedule,
  getShiftCutoff,
  getSettings,
  getPenaltyRules,
  normalizeTimeHHMM,
  computeStatus,
  syncEmployeePeriod,
  syncAllExistingAttendancePeriods,
};
