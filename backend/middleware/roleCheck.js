/**
 * Middleware factory — restricts a route to specific roles.
 * Usage: requireRole('master') or requireRole('finance', 'master')
 * Note: When 'staff' is included (representing any active logged-in user),
 * custom roles (e.g., admin, hr, frontliner) are also permitted.
 */
function requireRole(...roles) {
  const allowAnyAuthenticatedRole = roles.includes('staff');
  return (req, res, next) => {
    const userRole = req.user && req.user.role;
    if (!userRole) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROLE',
        message: 'Akses ditolak. Peran Anda tidak memiliki izin untuk tindakan ini.',
      });
    }
    if (allowAnyAuthenticatedRole || roles.includes(userRole)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      code: 'FORBIDDEN_ROLE',
      message: 'Akses ditolak. Peran Anda tidak memiliki izin untuk tindakan ini.',
    });
  };
}

/**
 * Middleware factory — restricts a route to users whose role has at least one
 * of the specified menu permissions (configured dynamically by Master).
 * Master role always bypasses menu restrictions.
 * @param {...string} menuKeys
 */
function requireMenu(...menuKeys) {
  return (req, res, next) => {
    const userRole = req.user && req.user.role;
    if (!userRole) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROLE',
        message: 'Akses ditolak. Peran Anda tidak memiliki izin untuk menu ini.',
      });
    }
    if (userRole === 'master') return next();
    const perms = Array.isArray(req.user.menu_permissions) ? req.user.menu_permissions : [];
    const allowed = menuKeys.some((k) => perms.includes(k));
    if (!allowed) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROLE',
        message: 'Akses ditolak. Level user Anda tidak memiliki akses ke menu ini.',
      });
    }
    return next();
  };
}

module.exports = { requireRole, requireMenu };
