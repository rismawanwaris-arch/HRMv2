const { query } = require('../db');

function normalizeCompareValue(val) {
  if (val === undefined || val === null) return '';
  return String(val).trim();
}

/**
 * Format actor name clearly so both field technician (if provided) and logged-in user are preserved.
 * @param {string|null|undefined} providedBy - Optional performer name typed in form.
 * @param {Object|null|undefined} user - Express req.user object.
 * @returns {string}
 */
function formatActor(providedBy, user) {
  const loginUser = (user && user.username ? String(user.username).trim() : '') || 'System';
  const typed = providedBy !== undefined && providedBy !== null ? String(providedBy).trim() : '';
  if (!typed || typed.toLowerCase() === loginUser.toLowerCase()) {
    return loginUser;
  }
  return `${typed} (diinput oleh ${loginUser})`;
}

/**
 * Build human-readable diff and structured changes map between previous and next records.
 * @param {Object} beforeObj
 * @param {Object} afterObj
 * @param {Record<string, string>} fieldLabels - Map of field key -> Indonesian display label
 * @param {Record<string, (v: any) => string>} [formatters]
 * @returns {{ changes: Record<string, { label: string, from: string, to: string }>, summary: string, count: number }}
 */
function buildFieldDiff(beforeObj, afterObj, fieldLabels, formatters = {}) {
  const changes = {};
  const parts = [];

  for (const [key, label] of Object.entries(fieldLabels)) {
    if (!(key in afterObj)) continue;
    const oldNorm = normalizeCompareValue(beforeObj ? beforeObj[key] : '');
    const newNorm = normalizeCompareValue(afterObj[key]);
    if (oldNorm === newNorm) continue;

    const fmt = formatters[key] || ((v) => (v === '' ? '-' : v));
    const fromDisplay = fmt(oldNorm);
    const toDisplay = fmt(newNorm);
    changes[key] = { label, from: fromDisplay, to: toDisplay };
    parts.push(`${label}: "${fromDisplay}" → "${toDisplay}"`);
  }

  return {
    changes,
    summary: parts.join('; '),
    count: parts.length,
  };
}

/**
 * Insert a permanent user activity log entry into outlet_activity_logs.
 * Never throws so primary business actions are not disrupted by logging issues.
 */
async function logActivity({
  module,
  entityId = null,
  entityCode = null,
  entityTitle = null,
  branchId = null,
  actionType,
  user = null,
  performedBy = null,
  summary = '',
  changes = null,
}) {
  try {
    const actor = performedBy
      ? String(performedBy).trim()
      : ((user && user.username) ? String(user.username).trim() : 'System');
    const role = (user && user.role) ? String(user.role).trim() : null;
    const changesJson = changes && Object.keys(changes).length > 0 ? JSON.stringify(changes) : null;

    await query.run(
      `INSERT INTO outlet_activity_logs (
        module, entity_id, entity_code, entity_title, branch_id,
        action_type, performed_by, performed_role, summary, changes_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        module,
        entityId ? parseInt(entityId, 10) : null,
        entityCode ? String(entityCode).slice(0, 100) : null,
        entityTitle ? String(entityTitle).slice(0, 200) : null,
        branchId ? parseInt(branchId, 10) : null,
        actionType,
        actor.slice(0, 120),
        role,
        summary ? String(summary).slice(0, 1500) : null,
        changesJson ? changesJson.slice(0, 4000) : null,
      ]
    );
  } catch (err) {
    console.error('logActivity failed:', err.message);
  }
}

module.exports = {
  formatActor,
  buildFieldDiff,
  logActivity,
};
