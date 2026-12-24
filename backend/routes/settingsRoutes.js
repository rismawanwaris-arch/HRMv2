const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/settingsController');

router.get('/', ctrl.getSettings);
router.put('/', ctrl.updateSettings);
router.get('/dropdown-options', ctrl.getDropdownOptions);
router.put('/dropdown-options', ctrl.updateDropdownOptions);
router.get('/mobile-config', ctrl.getMobileConfig);
router.get('/penalty-rules', ctrl.getPenaltyRules);
router.post('/penalty-rules', ctrl.createPenaltyRule);
router.put('/penalty-rules/:id', ctrl.updatePenaltyRule);
router.delete('/penalty-rules/:id', ctrl.deletePenaltyRule);
router.get('/special-schedules', ctrl.getSpecialSchedules);
router.post('/special-schedules', ctrl.createSpecialSchedule);
router.put('/special-schedules/:id', ctrl.updateSpecialSchedule);
router.delete('/special-schedules/:id', ctrl.deleteSpecialSchedule);
router.get('/backup-rates', ctrl.getBackupRates);
router.post('/backup-rates', ctrl.createBackupRate);
router.put('/backup-rates/:id', ctrl.updateBackupRate);
router.delete('/backup-rates/:id', ctrl.deleteBackupRate);

module.exports = router;
