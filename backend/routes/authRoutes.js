const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticateToken } = require('../middleware/auth');
const { auditLog } = require('../middleware/audit');

// Throttle credential-guessing: 10 attempts per IP per 15 minutes.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.' }
});

const loginHandlers = process.env.NODE_ENV === 'test'
  ? [authController.login]
  : [loginLimiter, authController.login];

const changePasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Terlalu banyak percobaan ganti password. Coba lagi dalam 15 menit.' }
});

const changePasswordHandlers = process.env.NODE_ENV === 'test'
  ? [authenticateToken, auditLog, authController.changePassword]
  : [changePasswordLimiter, authenticateToken, auditLog, authController.changePassword];

const { requireRole } = require('../middleware/roleCheck');

router.post('/login', ...loginHandlers);
router.post('/logout', authenticateToken, auditLog, authController.logout);
router.post('/change-password', ...changePasswordHandlers);
router.get('/auth/me', authenticateToken, authController.getAuthMe);
router.put('/auth/preferences', authenticateToken, auditLog, authController.updatePreferences);

// Admin / User management — master only
router.get('/admins', authenticateToken, requireRole('master'), authController.listAdmins);
router.post('/admins', authenticateToken, auditLog, requireRole('master'), authController.createAdmin);
router.put('/admins/:id/role', authenticateToken, auditLog, requireRole('master'), authController.updateAdminRole);
router.put('/admins/:id/permissions', authenticateToken, auditLog, requireRole('master'), authController.updateAdminPermissions);
router.put('/admins/:id/reset-password', authenticateToken, auditLog, requireRole('master'), authController.resetAdminPassword);
router.post('/admins/:id/revoke-sessions', authenticateToken, auditLog, requireRole('master'), authController.revokeAdminSessions);
router.delete('/admins/:id', authenticateToken, auditLog, requireRole('master'), authController.deleteAdmin);

// Custom Role & Menu Permission management — master only
router.get('/roles', authenticateToken, requireRole('master'), authController.listRoles);
router.post('/roles', authenticateToken, auditLog, requireRole('master'), authController.createRole);
router.put('/roles/:code', authenticateToken, auditLog, requireRole('master'), authController.updateRole);
router.delete('/roles/:code', authenticateToken, auditLog, requireRole('master'), authController.deleteRole);

// Mobile session management — master only
router.get('/mobile-sessions', authenticateToken, requireRole('master'), authController.listMobileSessions);
router.post('/mobile-sessions/revoke-all', authenticateToken, auditLog, requireRole('master'), authController.revokeAllMobileSessions);
router.post('/mobile-sessions/:sessionId/revoke', authenticateToken, auditLog, requireRole('master'), authController.revokeMobileSession);

module.exports = router;
