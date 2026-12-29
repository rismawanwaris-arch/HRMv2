const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/attendanceController');
const { requireRole } = require('../middleware/roleCheck');

const FINANCE = ['finance', 'master'];

// PII-minimized active employee list for backup dropdown
router.get('/employees', ctrl.getEmployeeOptions);

// Daily attendance input
router.get('/daily', ctrl.getByDate);
router.put('/daily/:employeeId/:date', ctrl.upsertDaily);

// Backup sessions (employee works a shift at another branch)
router.post('/backup', ctrl.createBackup);
router.patch('/backup/:id/charge', ctrl.toggleBackupCharge);
router.delete('/backup/:id', ctrl.deleteBackup);

// Monthly summary and per-employee detail
router.get('/monthly', ctrl.getMonthlySummary);
router.get('/daily-detail/:employeeId', ctrl.getEmployeeDailyDetail);

// Cash advance / fake money update on attendance_records (affects payroll — finance/master only)
router.put('/record/:employeeId/:period', requireRole(...FINANCE), ctrl.upsertRecord);

// Sync daily → attendance_records (finance/master only)
router.post('/sync/:period', requireRole(...FINANCE), ctrl.syncPeriod);

// Branch-level ASBEN summary (used by payroll)
router.get('/summary', ctrl.summary);

module.exports = router;
