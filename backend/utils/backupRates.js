const { query } = require('../db');

/**
 * Resolve the applicable backup pay rule for a destination branch on a date.
 * Specificity: branch override (3) > city (2) > general (1); newest effective_from wins on ties.
 * @param {{id:number, city?:string}} branch destination branch
 * @param {string} dateStr YYYY-MM-DD
 * @returns {Promise<{id:number, name:string, amount_per_shift:number}|null>}
 */
async function resolveBackupRate(branch, dateStr) {
  const rules = await query.all(
    `SELECT * FROM backup_rate_rules
     WHERE is_active = 1 AND effective_from <= ? AND (effective_to IS NULL OR effective_to = '' OR effective_to >= ?)`,
    [dateStr, dateStr]
  );
  const city = String(branch?.city || '').trim().toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const r of rules) {
    let score = 0;
    if (r.branch_id) {
      if (branch && Number(r.branch_id) === Number(branch.id)) score = 3;
    } else if (r.city && String(r.city).trim() !== '') {
      if (city && String(r.city).trim().toLowerCase() === city) score = 2;
    } else {
      score = 1;
    }
    if (score === 0) continue;
    const better =
      !best ||
      score > bestScore ||
      (score === bestScore && (r.effective_from > best.effective_from || (r.effective_from === best.effective_from && r.id > best.id)));
    if (better) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Total backup pay + counted shifts for an employee in a date range (Hadir/Telat sessions only).
 */
async function sumBackupPay(employeeId, startDate, endDate) {
  const row = await query.get(
    `SELECT COALESCE(SUM(rate_amount), 0) AS total, COUNT(*) AS shifts
     FROM attendance_backups
     WHERE employee_id = ? AND date BETWEEN ? AND ? AND status IN ('Hadir', 'Telat')
       AND COALESCE(payment_source, 'payroll') = 'payroll'`,
    [employeeId, startDate, endDate]
  );
  return { total: Math.round(row?.total || 0), shifts: row?.shifts || 0 };
}

/**
 * Days worked only through backup (no own Hadir/Telat/Cuti record that date) — counted as 1 effective day each.
 */
async function getBackupExtraDays(employeeId, startDate, endDate) {
  const row = await query.get(
    `SELECT COUNT(DISTINCT ab.date) AS days
     FROM attendance_backups ab
     WHERE ab.employee_id = ? AND ab.date BETWEEN ? AND ? AND ab.status IN ('Hadir', 'Telat')
       AND COALESCE(ab.payment_source, 'payroll') = 'payroll'
       AND NOT EXISTS (
         SELECT 1 FROM daily_attendance dd
         WHERE dd.employee_id = ab.employee_id AND dd.date = ab.date AND dd.status IN ('Hadir', 'Telat', 'Cuti')
       )`,
    [employeeId, startDate, endDate]
  );
  return row?.days || 0;
}

/**
 * Total backup deduction for an employee who was replaced with charge_replaced=1 (Skema A).
 */
async function sumBackupDeduction(employeeId, startDate, endDate) {
  const row = await query.get(
    `SELECT COALESCE(SUM(rate_amount), 0) AS total, COUNT(*) AS shifts
     FROM attendance_backups
     WHERE replaced_employee_id = ? AND date BETWEEN ? AND ?
       AND status IN ('Hadir', 'Telat') AND COALESCE(charge_replaced, 0) = 1
       AND COALESCE(payment_source, 'payroll') = 'payroll'`,
    [employeeId, startDate, endDate]
  );
  return { total: Math.round(row?.total || 0), shifts: row?.shifts || 0 };
}

module.exports = { resolveBackupRate, sumBackupPay, sumBackupDeduction, getBackupExtraDays };
