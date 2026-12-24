const { query } = require('../db');

const VALID_SOURCES = ['MathSimple', 'AppKaryawanBaru'];

const numOrNull = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const intOrNull = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
};

exports.list = async (req, res) => {
  try {
    const { source, candidate_id, employee_id, search } = req.query;
    let sql = `
      SELECT ea.*, c.name AS candidate_name, e.name AS employee_name
      FROM external_assessments ea
      LEFT JOIN candidates c ON c.id = ea.candidate_id
      LEFT JOIN employees e ON e.id = ea.employee_id
      WHERE 1=1
    `;
    const params = [];
    if (source && VALID_SOURCES.includes(source)) {
      sql += ' AND ea.source = ?';
      params.push(source);
    }
    if (candidate_id) {
      sql += ' AND ea.candidate_id = ?';
      params.push(parseInt(candidate_id, 10));
    }
    if (employee_id) {
      sql += ' AND ea.employee_id = ?';
      params.push(parseInt(employee_id, 10));
    }
    if (search && String(search).trim() !== '') {
      const q = `%${String(search).trim()}%`;
      sql += ' AND (LOWER(ea.participant_name) LIKE LOWER(?) OR LOWER(COALESCE(ea.whatsapp, \'\')) LIKE LOWER(?) OR LOWER(COALESCE(ea.session_id, \'\')) LIKE LOWER(?))';
      params.push(q, q, q);
    }
    sql += ' ORDER BY ea.created_at DESC, ea.id DESC';
    const rows = await query.all(sql, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('API Error (externalAssessment list):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

async function insertOne(payload, username) {
  const source = VALID_SOURCES.includes(payload.source) ? payload.source : null;
  if (!source) {
    const err = new Error('Sumber penilaian harus MathSimple atau AppKaryawanBaru.');
    err.statusCode = 400;
    throw err;
  }

  const candidateId = intOrNull(payload.candidate_id);
  const employeeId = intOrNull(payload.employee_id);
  let participantName = String(payload.participant_name || '').trim();
  if (!participantName && candidateId) {
    const c = await query.get('SELECT name FROM candidates WHERE id = ?', [candidateId]);
    if (c) participantName = c.name;
  }
  if (!participantName && employeeId) {
    const e = await query.get('SELECT name FROM employees WHERE id = ?', [employeeId]);
    if (e) participantName = e.name;
  }
  if (!participantName) {
    const err = new Error('Nama peserta wajib diisi.');
    err.statusCode = 400;
    throw err;
  }

  const mathCorrect = intOrNull(payload.math_correct);
  const mathTotal = intOrNull(payload.math_total);
  let mathScore = numOrNull(payload.math_score);
  if (mathScore === null && mathCorrect !== null && mathTotal && mathTotal > 0) {
    mathScore = Math.round(((mathCorrect / mathTotal) * 100) * 10) / 10;
  }
  const mathStatus = payload.math_status
    ? String(payload.math_status).trim()
    : (source === 'MathSimple' && mathScore !== null ? (mathScore >= 75 ? 'Lulus' : 'Remedial') : null);

  const result = await query.run(
    `INSERT INTO external_assessments (
      source, candidate_id, employee_id, participant_name, whatsapp, position, session_id, completed_at,
      math_correct, math_total, math_score, tab_switches, math_status,
      psy_logika, psy_sikap, psy_kk, psy_aptitude, cog_math, cog_sn, cog_sjt,
      final_score, recommendation_status, notes, recorded_by
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      source,
      candidateId,
      employeeId,
      participantName,
      String(payload.whatsapp || '').trim() || null,
      String(payload.position || '').trim() || null,
      String(payload.session_id || '').trim() || null,
      String(payload.completed_at || '').trim() || null,
      mathCorrect,
      mathTotal,
      mathScore,
      intOrNull(payload.tab_switches) ?? 0,
      mathStatus,
      numOrNull(payload.psy_logika),
      numOrNull(payload.psy_sikap),
      numOrNull(payload.psy_kk),
      numOrNull(payload.psy_aptitude),
      numOrNull(payload.cog_math),
      numOrNull(payload.cog_sn),
      numOrNull(payload.cog_sjt),
      numOrNull(payload.final_score),
      String(payload.recommendation_status || '').trim() || null,
      String(payload.notes || '').trim() || null,
      username || null,
    ]
  );

  return query.get(
    `SELECT ea.*, c.name AS candidate_name, e.name AS employee_name
     FROM external_assessments ea
     LEFT JOIN candidates c ON c.id = ea.candidate_id
     LEFT JOIN employees e ON e.id = ea.employee_id
     WHERE ea.id = ?`,
    [result.id]
  );
}

exports.create = async (req, res) => {
  try {
    const created = await insertOne(req.body || {}, req.user?.username);
    res.status(201).json({ success: true, data: created, message: `Hasil penilaian ${created.source} berhasil disimpan.` });
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ success: false, message: err.message });
    console.error('API Error (externalAssessment create):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.bulkImport = async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) {
      return res.status(400).json({ success: false, message: 'Data import kosong.' });
    }
    const inserted = [];
    for (const item of items) {
      const row = await insertOne(item, req.user?.username);
      inserted.push(row);
    }
    res.status(201).json({ success: true, data: inserted, message: `${inserted.length} data penilaian berhasil diimport.` });
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ success: false, message: err.message });
    console.error('API Error (externalAssessment bulkImport):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.update = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await query.get('SELECT * FROM external_assessments WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ success: false, message: 'Data penilaian tidak ditemukan.' });

    const b = req.body || {};
    await query.run(
      `UPDATE external_assessments SET
        candidate_id=?, employee_id=?, participant_name=?, whatsapp=?, position=?, session_id=?, completed_at=?,
        math_correct=?, math_total=?, math_score=?, tab_switches=?, math_status=?,
        psy_logika=?, psy_sikap=?, psy_kk=?, psy_aptitude=?, cog_math=?, cog_sn=?, cog_sjt=?,
        final_score=?, recommendation_status=?, notes=?, updated_at=CURRENT_TIMESTAMP
       WHERE id=?`,
      [
        b.candidate_id !== undefined ? intOrNull(b.candidate_id) : existing.candidate_id,
        b.employee_id !== undefined ? intOrNull(b.employee_id) : existing.employee_id,
        String(b.participant_name || existing.participant_name).trim(),
        b.whatsapp !== undefined ? (String(b.whatsapp || '').trim() || null) : existing.whatsapp,
        b.position !== undefined ? (String(b.position || '').trim() || null) : existing.position,
        b.session_id !== undefined ? (String(b.session_id || '').trim() || null) : existing.session_id,
        b.completed_at !== undefined ? (String(b.completed_at || '').trim() || null) : existing.completed_at,
        b.math_correct !== undefined ? intOrNull(b.math_correct) : existing.math_correct,
        b.math_total !== undefined ? intOrNull(b.math_total) : existing.math_total,
        b.math_score !== undefined ? numOrNull(b.math_score) : existing.math_score,
        b.tab_switches !== undefined ? (intOrNull(b.tab_switches) ?? 0) : existing.tab_switches,
        b.math_status !== undefined ? (String(b.math_status || '').trim() || null) : existing.math_status,
        b.psy_logika !== undefined ? numOrNull(b.psy_logika) : existing.psy_logika,
        b.psy_sikap !== undefined ? numOrNull(b.psy_sikap) : existing.psy_sikap,
        b.psy_kk !== undefined ? numOrNull(b.psy_kk) : existing.psy_kk,
        b.psy_aptitude !== undefined ? numOrNull(b.psy_aptitude) : existing.psy_aptitude,
        b.cog_math !== undefined ? numOrNull(b.cog_math) : existing.cog_math,
        b.cog_sn !== undefined ? numOrNull(b.cog_sn) : existing.cog_sn,
        b.cog_sjt !== undefined ? numOrNull(b.cog_sjt) : existing.cog_sjt,
        b.final_score !== undefined ? numOrNull(b.final_score) : existing.final_score,
        b.recommendation_status !== undefined ? (String(b.recommendation_status || '').trim() || null) : existing.recommendation_status,
        b.notes !== undefined ? (String(b.notes || '').trim() || null) : existing.notes,
        id,
      ]
    );
    const updated = await query.get(
      `SELECT ea.*, c.name AS candidate_name, e.name AS employee_name
       FROM external_assessments ea
       LEFT JOIN candidates c ON c.id = ea.candidate_id
       LEFT JOIN employees e ON e.id = ea.employee_id
       WHERE ea.id = ?`,
      [id]
    );
    res.json({ success: true, data: updated, message: 'Data penilaian diperbarui.' });
  } catch (err) {
    console.error('API Error (externalAssessment update):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.remove = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const del = await query.run('DELETE FROM external_assessments WHERE id = ?', [id]);
    if (del.changes === 0) return res.status(404).json({ success: false, message: 'Data penilaian tidak ditemukan.' });
    res.json({ success: true, message: 'Data penilaian dihapus.' });
  } catch (err) {
    console.error('API Error (externalAssessment remove):', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};
