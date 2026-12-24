const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { query } = require('../db');
const { sanitizeFilenameFragment } = require('../utils/helpers');

const EMPLOYEE_DOCS_ROOT = path.resolve(__dirname, '..', 'storage', 'employee_docs');
const TEMP_UPLOAD_DIR = path.resolve(__dirname, '..', 'uploads', 'temp');

const ALLOWED_CATEGORIES = [
  'CV',
  'KTP',
  'KK',
  'Ijazah',
  'Pas Foto',
  'SIM',
  'SKCK',
  'NPWP',
  'BPJS',
  'Masa Percobaan',
  'Kontrak Kerja',
  'SK Pengangkatan',
  'SP / Pelanggaran',
  'Surat Resign / Paklaring',
  'Lainnya',
];

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const EXT_TO_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

function ensureDirSecure(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  }
}

function safeUnlink(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
}

/**
 * Verify file magic bytes strictly against allowed image (JPG/PNG/WEBP) or PDF headers.
 * Returns detected MIME type or null if invalid/spoofed.
 */
function detectMagicMime(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return null;

    if (buf.toString('ascii', 0, 4) === '%PDF') return 'application/pdf';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (
      bytesRead >= 8 &&
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (
      bytesRead >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    ) {
      return 'image/webp';
    }
    return null;
  } catch {
    return null;
  }
}

function resolveInsideRoot(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const resolved = path.resolve(EMPLOYEE_DOCS_ROOT, relativePath);
  if (!resolved.startsWith(EMPLOYEE_DOCS_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

const tempStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDirSecure(TEMP_UPLOAD_DIR);
    cb(null, TEMP_UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = EXT_TO_MIME[ext] ? ext : '';
    cb(null, `empdoc_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const multerDocUpload = multer({
  storage: tempStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if (!EXT_TO_MIME[ext] || !MIME_TO_EXT[mime]) {
      return cb(new Error('Format file tidak diizinkan. Gunakan JPG, PNG, WEBP, atau PDF (maks 5 MB).'));
    }
    return cb(null, true);
  },
});

exports.uploadMiddleware = (req, res, next) => {
  multerDocUpload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message || 'Gagal mengunggah file.' });
    }
    return next();
  });
};

exports.listDocuments = async (req, res) => {
  try {
    const employeeId = parseInt(req.params.id, 10);
    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return res.status(400).json({ success: false, message: 'ID karyawan tidak valid.' });
    }
    const emp = await query.get('SELECT id, name FROM employees WHERE id = ?', [employeeId]);
    if (!emp) return res.status(404).json({ success: false, message: 'Karyawan tidak ditemukan.' });

    const docs = await query.all(
      `SELECT id, employee_id, category, original_name, stored_filename, folder_name,
              mime_type, file_size, notes, uploaded_by, created_at
       FROM employee_documents
       WHERE employee_id = ?
       ORDER BY created_at DESC, id DESC`,
      [employeeId]
    );
    res.json({ success: true, data: docs, categories: ALLOWED_CATEGORIES });
  } catch (err) {
    console.error('API Error (listDocuments):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * Shared helper to validate magic bytes and store a file into an employee's private folder.
 * Used by Staff Document upload, Discipline attachment upload, and Candidate->Employee promotion.
 */
async function storeEmployeeDocumentFile({
  employeeId,
  tempFilePath,
  originalName,
  fileSize = 0,
  category = 'Lainnya',
  notes = null,
  uploadedBy = null,
  copyOnly = false,
}) {
  const emp = await query.get('SELECT id, name FROM employees WHERE id = ?', [employeeId]);
  if (!emp) {
    if (!copyOnly) safeUnlink(tempFilePath);
    const err = new Error('Karyawan tidak ditemukan.');
    err.statusCode = 404;
    throw err;
  }

  const detectedMime = detectMagicMime(tempFilePath);
  if (!detectedMime || !MIME_TO_EXT[detectedMime]) {
    if (!copyOnly) safeUnlink(tempFilePath);
    const err = new Error('Isi file tidak valid atau terdeteksi bukan gambar (JPG/PNG/WEBP) atau PDF asli.');
    err.statusCode = 400;
    throw err;
  }

  const safeCategory = ALLOWED_CATEGORIES.includes(category) ? category : 'Lainnya';
  const cleanNotes = notes ? String(notes).trim().slice(0, 255) : null;

  const existingDoc = await query.get(
    'SELECT folder_name FROM employee_documents WHERE employee_id = ? ORDER BY id ASC LIMIT 1',
    [employeeId]
  );
  const safeEmpSlug = sanitizeFilenameFragment(emp.name, 40) || 'karyawan';
  const folderName = existingDoc?.folder_name || `${emp.id}_${safeEmpSlug}`;
  const empDir = resolveInsideRoot(folderName);
  if (!empDir) {
    if (!copyOnly) safeUnlink(tempFilePath);
    const err = new Error('Nama folder tidak valid.');
    err.statusCode = 400;
    throw err;
  }
  ensureDirSecure(EMPLOYEE_DOCS_ROOT);
  ensureDirSecure(empDir);

  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const safeCat = sanitizeFilenameFragment(safeCategory, 20) || 'berkas';
  const ext = MIME_TO_EXT[detectedMime];
  const storedFilename = `${safeCat}_${ymd}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  const relativePath = path.join(folderName, storedFilename);
  const finalPath = resolveInsideRoot(relativePath);
  if (!finalPath) {
    if (!copyOnly) safeUnlink(tempFilePath);
    const err = new Error('Path file tidak valid.');
    err.statusCode = 400;
    throw err;
  }

  fs.copyFileSync(tempFilePath, finalPath);
  fs.chmodSync(finalPath, 0o600);
  if (!copyOnly) safeUnlink(tempFilePath);

  const cleanOriginalName = path.basename(originalName || storedFilename).slice(0, 180);
  const sizeBytes = fileSize || fs.statSync(finalPath).size || 0;
  const result = await query.run(
    `INSERT INTO employee_documents
      (employee_id, category, original_name, stored_filename, folder_name, relative_path, mime_type, file_size, notes, uploaded_by)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [
      employeeId,
      safeCategory,
      cleanOriginalName,
      storedFilename,
      folderName,
      relativePath,
      detectedMime,
      sizeBytes,
      cleanNotes,
      uploadedBy,
    ]
  );

  return query.get(
    `SELECT id, employee_id, category, original_name, stored_filename, folder_name,
            mime_type, file_size, notes, uploaded_by, created_at
     FROM employee_documents WHERE id = ?`,
    [result.id]
  );
}

exports.storeEmployeeDocumentFile = storeEmployeeDocumentFile;

exports.uploadDocument = async (req, res) => {
  const tempPath = req.file?.path;
  try {
    const employeeId = parseInt(req.params.id, 10);
    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      safeUnlink(tempPath);
      return res.status(400).json({ success: false, message: 'ID karyawan tidak valid.' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'File berkas wajib dipilih.' });
    }

    const created = await storeEmployeeDocumentFile({
      employeeId,
      tempFilePath: tempPath,
      originalName: req.file.originalname,
      fileSize: req.file.size,
      category: String(req.body?.category || 'Lainnya').trim(),
      notes: req.body?.notes || null,
      uploadedBy: req.user?.username || null,
    });
    res.status(201).json({ success: true, data: created, message: `Berkas ${created.category} berhasil diunggah.` });
  } catch (err) {
    safeUnlink(tempPath);
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('API Error (uploadDocument):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.serveDocumentFile = async (req, res) => {
  try {
    const employeeId = parseInt(req.params.id, 10);
    const docId = parseInt(req.params.docId, 10);
    if (!Number.isInteger(employeeId) || !Number.isInteger(docId)) {
      return res.status(400).json({ success: false, message: 'Parameter tidak valid.' });
    }

    const doc = await query.get(
      'SELECT * FROM employee_documents WHERE id = ? AND employee_id = ?',
      [docId, employeeId]
    );
    if (!doc) return res.status(404).json({ success: false, message: 'Berkas tidak ditemukan.' });

    const fullPath = resolveInsideRoot(doc.relative_path);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'File berkas tidak ditemukan di penyimpanan.' });
    }
    const stat = fs.lstatSync(fullPath);
    if (!stat.isFile()) {
      return res.status(403).json({ success: false, message: 'Akses ditolak.' });
    }

    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    const safeDownloadName = (doc.stored_filename || 'berkas').replace(/[^a-zA-Z0-9._-]/g, '_');

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'self'");
    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeDownloadName}"`);
    return res.sendFile(fullPath);
  } catch (err) {
    console.error('API Error (serveDocumentFile):', err);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.deleteDocument = async (req, res) => {
  try {
    const employeeId = parseInt(req.params.id, 10);
    const docId = parseInt(req.params.docId, 10);
    if (!Number.isInteger(employeeId) || !Number.isInteger(docId)) {
      return res.status(400).json({ success: false, message: 'Parameter tidak valid.' });
    }

    const doc = await query.get(
      'SELECT * FROM employee_documents WHERE id = ? AND employee_id = ?',
      [docId, employeeId]
    );
    if (!doc) return res.status(404).json({ success: false, message: 'Berkas tidak ditemukan.' });

    const fullPath = resolveInsideRoot(doc.relative_path);
    if (fullPath) safeUnlink(fullPath);

    await query.run('DELETE FROM employee_documents WHERE id = ? AND employee_id = ?', [docId, employeeId]);
    res.json({ success: true, message: 'Berkas berhasil dihapus.' });
  } catch (err) {
    console.error('API Error (deleteDocument):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};
