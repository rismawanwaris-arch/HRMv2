const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const candidateController = require('../controllers/candidateController');
const { requireRole } = require('../middleware/roleCheck');
const { candidateCreationUpload, excelUpload, enforceDocumentMagicBytes, enforceSpreadsheetMagicBytes, importRateLimiter } = require('../utils/helpers');

const cvParseLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Terlalu banyak permintaan parsing CV. Coba lagi beberapa saat lagi.' },
});

const cvParseGuard = process.env.NODE_ENV === 'test' ? [] : [cvParseLimiter];

router.get('/', candidateController.getCandidates);
router.post('/', candidateController.addCandidate);

// Dedicated applicant upload & bulk excel routes (ZimaOS storage)
router.get('/template-excel', candidateController.downloadCandidateTemplateExcel);
router.post('/import-excel', importRateLimiter, excelUpload.single('file'), enforceSpreadsheetMagicBytes, candidateController.importCandidatesExcel);
router.post('/parse-cv', ...cvParseGuard, candidateCreationUpload.single('file'), enforceDocumentMagicBytes, candidateController.parseCv);
router.post(
  '/upload-with-docs',
  candidateCreationUpload.fields([
    { name: 'cv', maxCount: 1 },
    { name: 'ktp', maxCount: 1 },
    { name: 'foto', maxCount: 1 },
    { name: 'ijazah', maxCount: 1 },
    { name: 'surat_lamaran', maxCount: 1 },
    { name: 'skck', maxCount: 1 },
    { name: 'other', maxCount: 5 }
  ]),
  enforceDocumentMagicBytes,
  candidateController.addCandidateWithDocuments
);

router.get('/:id', candidateController.getCandidateDetail);
router.put('/:id', candidateController.updateCandidate);
router.delete('/:id', requireRole('master'), candidateController.deleteCandidate);

router.get('/:id/documents', candidateController.getCandidateDocuments);
router.post('/:id/documents', candidateController.uploadDocument);
router.get('/:id/documents/:doc_id/file', candidateController.downloadDocument);
router.delete('/:id/documents/:doc_id', requireRole('master'), candidateController.deleteDocument);

router.put('/:id/stage/:stage_num', candidateController.updateCandidateStage);

module.exports = router;
