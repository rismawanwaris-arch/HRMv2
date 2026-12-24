const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/externalAssessmentController');

router.get('/', ctrl.list);
router.post('/', ctrl.create);
router.post('/bulk', ctrl.bulkImport);
router.put('/:id', ctrl.update);
router.delete('/:id', ctrl.remove);

module.exports = router;
