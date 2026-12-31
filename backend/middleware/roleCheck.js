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
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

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
    const menuAccess = req.user.menu_access && typeof req.user.menu_access === 'object' ? req.user.menu_access : null;
    const perms = Array.isArray(req.user.menu_permissions) ? req.user.menu_permissions : [];
    const matchedKeys = menuKeys.filter((k) => (menuAccess ? Boolean(menuAccess[k]) : perms.includes(k)));
    if (matchedKeys.length === 0) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROLE',
        message: 'Akses ditolak. Level user Anda tidak memiliki akses ke menu ini.',
      });
    }
    if (WRITE_METHODS.has(String(req.method || 'GET').toUpperCase())) {
      const canWrite = menuAccess
        ? matchedKeys.some((k) => menuAccess[k] === 'edit')
        : true;
      if (!canWrite) {
        return res.status(403).json({
          success: false,
          code: 'READ_ONLY_ACCESS',
          message: 'Akses ditolak. Akun Anda hanya memiliki izin lihat saja (read-only) untuk menu ini.',
        });
      }
    }
    return next();
  };
}

module.exports = { requireRole, requireMenu };
