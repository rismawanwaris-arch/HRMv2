const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/disciplineController');
const { getEmployeeOptions } = require('../controllers/attendanceController');
const { uploadMiddleware } = require('../controllers/staffDocumentController');
const { requireRole } = require('../middleware/roleCheck');

router.get('/employees', getEmployeeOptions);
router.get('/stats', ctrl.getStats);
router.get('/', ctrl.getAll);
router.post('/', (req, res, next) => {
  if (req.is('multipart/form-data')) {
    return uploadMiddleware(req, res, next);
  }
  return next();
}, ctrl.create);
router.put('/:id/resolve', ctrl.resolve);
router.delete('/:id', requireRole('finance', 'master'), ctrl.remove);

module.exports = router;
