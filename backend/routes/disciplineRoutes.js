const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/disciplineController');
const { uploadMiddleware } = require('../controllers/staffDocumentController');

router.get('/stats', ctrl.getStats);
router.get('/', ctrl.getAll);
router.post('/', (req, res, next) => {
  if (req.is('multipart/form-data')) {
    return uploadMiddleware(req, res, next);
  }
  return next();
}, ctrl.create);
router.put('/:id/resolve', ctrl.resolve);
router.delete('/:id', ctrl.remove);

module.exports = router;
