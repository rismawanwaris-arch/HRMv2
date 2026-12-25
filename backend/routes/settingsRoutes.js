const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/settingsController');
const { requireMenu } = require('../middleware/roleCheck');

const SETTINGS_ONLY = requireMenu('settings');
const DROPDOWN_OR_SETTINGS = requireMenu('dropdown_settings', 'settings');

router.get('/', SETTINGS_ONLY, ctrl.getSettings);
router.put('/', SETTINGS_ONLY, ctrl.updateSettings);
router.get('/dropdown-options', DROPDOWN_OR_SETTINGS, ctrl.getDropdownOptions);
router.put('/dropdown-options', DROPDOWN_OR_SETTINGS, ctrl.updateDropdownOptions);
router.get('/mobile-config', SETTINGS_ONLY, ctrl.getMobileConfig);
router.get('/penalty-rules', SETTINGS_ONLY, ctrl.getPenaltyRules);
router.post('/penalty-rules', SETTINGS_ONLY, ctrl.createPenaltyRule);
router.put('/penalty-rules/:id', SETTINGS_ONLY, ctrl.updatePenaltyRule);
router.delete('/penalty-rules/:id', SETTINGS_ONLY, ctrl.deletePenaltyRule);
router.get('/special-schedules', SETTINGS_ONLY, ctrl.getSpecialSchedules);
router.post('/special-schedules', SETTINGS_ONLY, ctrl.createSpecialSchedule);
router.put('/special-schedules/:id', SETTINGS_ONLY, ctrl.updateSpecialSchedule);
router.delete('/special-schedules/:id', SETTINGS_ONLY, ctrl.deleteSpecialSchedule);
router.get('/backup-rates', SETTINGS_ONLY, ctrl.getBackupRates);
router.post('/backup-rates', SETTINGS_ONLY, ctrl.createBackupRate);
router.put('/backup-rates/:id', SETTINGS_ONLY, ctrl.updateBackupRate);
router.delete('/backup-rates/:id', SETTINGS_ONLY, ctrl.deleteBackupRate);

module.exports = router;
