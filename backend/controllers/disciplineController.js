const { query } = require('../db');
const { storeEmployeeDocumentFile } = require('./staffDocumentController');
const fs = require('fs');

const VALID_TYPES = ['Teguran Lisan', 'Teguran Tertulis', 'SP-1', 'SP-2', 'SP-3'];

exports.getAll = async (req, res) => {
  try {
    const { employee_id, status, type } = req.query;
    let sql = `
      SELECT d.*, e.name AS employee_name, e.employee_type, b.name AS branch_name,
             ed.original_name AS document_name, ed.mime_type AS document_mime, ed.folder_name AS document_folder
      FROM discipline_records d
      JOIN employees e ON e.id = d.employee_id
      LEFT JOIN branches b ON b.id = e.branch_id
      LEFT JOIN employee_documents ed ON ed.id = d.document_id
      WHERE 1=1
    `;
    const params = [];
    if (employee_id) { sql += ' AND d.employee_id = ?'; params.push(parseInt(employee_id, 10)); }
    if (status)      { sql += ' AND d.status = ?';      params.push(status); }
    if (type)        { sql += ' AND d.type = ?';         params.push(type); }
    sql += ' ORDER BY d.date DESC, d.created_at DESC';
    const rows = await query.all(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('API Error (discipline getAll):', err);
    res.status(500).json({ success: false, message: 'Server error memuat data disiplin.' });
  }
};

function getTodayLocalDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

exports.create = async (req, res) => {
  const tempPath = req.file?.path;
  const cleanupTemp = () => {
    try { if (tempPath && fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
  };
  try {
    const { employee_id, type, date, description, issued_by } = req.body;
    const cleanDesc = String(description || '').trim();
    if (!employee_id || !type || !date || !cleanDesc) {
      cleanupTemp();
      return res.status(400).json({ success: false, message: 'Karyawan, tipe, tanggal, dan keterangan wajib diisi.' });
    }
    if (!VALID_TYPES.includes(type)) {
      cleanupTemp();
      return res.status(400).json({ success: false, message: 'Tipe sanksi tidak valid.' });
    }
    const empId = parseInt(employee_id, 10);
    const emp = await query.get('SELECT id FROM employees WHERE id = ? AND status = ?', [empId, 'Active']);
    if (!emp) {
      cleanupTemp();
      return res.status(400).json({ success: false, message: 'Karyawan tidak ditemukan atau tidak aktif.' });
    }

    let documentId = null;
    if (req.file) {
      const storedDoc = await storeEmployeeDocumentFile({
        employeeId: empId,
        tempFilePath: tempPath,
        originalName: req.file.originalname,
        fileSize: req.file.size,
        category: 'SP / Pelanggaran',
        notes: `${type} (${date})`,
        uploadedBy: req.user?.username || null,
      });
      documentId = storedDoc.id;
    }

    const result = await query.run(
      `INSERT INTO discipline_records (employee_id, type, date, description, issued_by, document_id, status)
       VALUES (?, ?, ?, ?, ?, ?, 'Aktif')`,
      [empId, type, date, cleanDesc, (issued_by || '').trim(), documentId]
    );
    const row = await query.get(
      `SELECT d.*, e.name AS employee_name, e.employee_type, b.name AS branch_name,
              ed.original_name AS document_name, ed.mime_type AS document_mime, ed.folder_name AS document_folder
       FROM discipline_records d
       JOIN employees e ON e.id = d.employee_id
       LEFT JOIN branches b ON b.id = e.branch_id
       LEFT JOIN employee_documents ed ON ed.id = d.document_id
       WHERE d.id = ?`, [result.id]
    );
    res.json({ success: true, data: row, message: 'Catatan disiplin berhasil ditambahkan.' });
  } catch (err) {
    cleanupTemp();
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    console.error('API Error (discipline create):', err);
    res.status(500).json({ success: false, message: 'Server error menyimpan catatan disiplin.' });
  }
};

exports.resolve = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { resolution_note } = req.body;
    if (!resolution_note || !resolution_note.trim()) {
      return res.status(400).json({ success: false, message: 'Catatan penyelesaian wajib diisi.' });
    }
    const rec = await query.get('SELECT id, status FROM discipline_records WHERE id = ?', [id]);
    if (!rec) return res.status(404).json({ success: false, message: 'Catatan tidak ditemukan.' });
    if (rec.status === 'Resolved') return res.status(400).json({ success: false, message: 'Catatan sudah diselesaikan.' });
    const today = getTodayLocalDateStr();
    await query.run(
      `UPDATE discipline_records SET status='Resolved', resolution_note=?, resolved_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`,
      [resolution_note.trim(), today, id]
    );
    const row = await query.get(
      `SELECT d.*, e.name AS employee_name, e.employee_type, b.name AS branch_name
       FROM discipline_records d
       JOIN employees e ON e.id = d.employee_id
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE d.id = ?`, [id]
    );
    res.json({ success: true, data: row, message: 'Sanksi berhasil diselesaikan.' });
  } catch (err) {
    console.error('API Error (discipline resolve):', err);
    res.status(500).json({ success: false, message: 'Server error menyelesaikan sanksi.' });
  }
};

exports.remove = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const rec = await query.get('SELECT id FROM discipline_records WHERE id = ?', [id]);
    if (!rec) return res.status(404).json({ success: false, message: 'Catatan tidak ditemukan.' });
    await query.run('DELETE FROM discipline_records WHERE id = ?', [id]);
    res.json({ success: true, message: 'Catatan disiplin dihapus.' });
  } catch (err) {
    console.error('API Error (discipline remove):', err);
    res.status(500).json({ success: false, message: 'Server error menghapus catatan.' });
  }
};

exports.getStats = async (req, res) => {
  try {
    const rows = await query.all(`
      SELECT type, status, COUNT(*) as count
      FROM discipline_records
      GROUP BY type, status
    `);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('API Error (discipline stats):', err);
    res.status(500).json({ success: false, message: 'Server error memuat statistik.' });
  }
};
