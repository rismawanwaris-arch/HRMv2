import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { externalAssessmentApi, candidateApi, staffApi } from '../services/api';

const inp = {
  background: 'var(--bg-input)',
  border: '1px solid var(--border-color)',
  borderRadius: '8px',
  padding: '8px 11px',
  color: 'var(--text-primary)',
  fontSize: '13px',
  width: '100%',
  boxSizing: 'border-box',
  outline: 'none',
  fontFamily: 'inherit',
};

const lbl = {
  display: 'block',
  fontSize: '11px',
  fontWeight: 700,
  color: 'var(--text-muted)',
  marginBottom: '4px',
  textTransform: 'uppercase',
  letterSpacing: '0.4px',
};

const EMPTY_FORM = (source) => ({
  source,
  candidate_id: '',
  employee_id: '',
  participant_name: '',
  whatsapp: '',
  position: source === 'AppKaryawanBaru' ? 'Frontliner / Kasir Outlet' : '',
  session_id: '',
  completed_at: '',
  math_correct: '',
  math_total: '30',
  math_score: '',
  tab_switches: '0',
  math_status: 'Lulus',
  psy_logika: '',
  psy_sikap: '',
  psy_kk: '',
  psy_aptitude: '',
  cog_math: '',
  cog_sn: '',
  cog_sjt: '',
  final_score: '',
  recommendation_status: 'REKOMENDASI',
  notes: '',
});

function parseCsvLine(line, sep) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQ = !inQ;
    } else if (ch === sep && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export default function ExternalAssessments() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [modalSource, setModalSource] = useState(null); // 'MathSimple' | 'AppKaryawanBaru' | null
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM('MathSimple'));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [banner, setBanner] = useState(null);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (sourceFilter !== 'ALL') params.source = sourceFilter;
      if (search.trim()) params.search = search.trim();
      const res = await externalAssessmentApi.list(params);
      if (res.success) setRows(res.data || []);
    } catch {}
    finally { setLoading(false); }
  }, [sourceFilter, search]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  useEffect(() => {
    candidateApi.getAll().then(r => { if (r.success) setCandidates(r.data || []); }).catch(() => {});
    staffApi.getAll({ status: 'Active' }).then(r => { if (r.success) setEmployees(r.data || []); }).catch(() => {});
  }, []);

  const openCreateModal = (source) => {
    setEditingId(null);
    setForm(EMPTY_FORM(source));
    setFormError('');
    setModalSource(source);
  };

  const openEditModal = (row) => {
    setEditingId(row.id);
    setForm({
      ...EMPTY_FORM(row.source),
      ...row,
      candidate_id: row.candidate_id ? String(row.candidate_id) : '',
      employee_id: row.employee_id ? String(row.employee_id) : '',
      math_correct: row.math_correct ?? '',
      math_total: row.math_total ?? '30',
      math_score: row.math_score ?? '',
      tab_switches: row.tab_switches ?? '0',
      psy_logika: row.psy_logika ?? '',
      psy_sikap: row.psy_sikap ?? '',
      psy_kk: row.psy_kk ?? '',
      psy_aptitude: row.psy_aptitude ?? '',
      cog_math: row.cog_math ?? '',
      cog_sn: row.cog_sn ?? '',
      cog_sjt: row.cog_sjt ?? '',
      final_score: row.final_score ?? '',
    });
    setFormError('');
    setModalSource(row.source);
  };

  const handleSave = async (ev) => {
    ev.preventDefault();
    setFormError('');
    if (!form.participant_name.trim() && !form.candidate_id && !form.employee_id) {
      setFormError('Nama peserta wajib diisi atau pilih dari daftar Kandidat/Karyawan.');
      return;
    }
    setSaving(true);
    try {
      const res = editingId
        ? await externalAssessmentApi.update(editingId, form)
        : await externalAssessmentApi.create(form);
      if (res.success) {
        setModalSource(null);
        setBanner({ type: 'success', text: res.message });
        fetchRows();
      } else {
        setFormError(res.message || 'Gagal menyimpan data penilaian.');
      }
    } catch (err) {
      setFormError(err.message || 'Gagal menyimpan data penilaian.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    if (!window.confirm(`Hapus hasil penilaian ${row.source} untuk ${row.participant_name}?`)) return;
    try {
      const res = await externalAssessmentApi.remove(row.id);
      if (res.success) {
        setBanner({ type: 'success', text: res.message });
        fetchRows();
      }
    } catch {}
  };

  const handleImportMathCsv = async (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        setBanner({ type: 'error', text: 'File CSV kosong atau tidak memiliki baris data.' });
        return;
      }
      const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
      const headers = parseCsvLine(lines[0], sep).map(h => h.toLowerCase());
      const idx = (keys) => headers.findIndex(h => keys.some(k => h.includes(k)));

      const iName = idx(['nama', 'name', 'peserta']);
      const iSession = idx(['id sesi', 'session', 'id']);
      const iTime = idx(['waktu', 'selesai', 'completed', 'tanggal']);
      const iTab = idx(['pindah tab', 'tab']);
      const iCorrect = idx(['benar']);
      const iScore = idx(['skor', 'score', 'nilai']);
      const iStatus = idx(['status']);

      const items = [];
      for (let r = 1; r < lines.length; r++) {
        const cols = parseCsvLine(lines[r], sep);
        const name = iName >= 0 ? cols[iName] : cols[1];
        if (!name) continue;
        let correct = null;
        let total = 30;
        if (iCorrect >= 0 && cols[iCorrect]) {
          const m = cols[iCorrect].match(/(\d+)\s*\/\s*(\d+)/);
          if (m) { correct = Number(m[1]); total = Number(m[2]); }
          else if (/^\d+$/.test(cols[iCorrect])) { correct = Number(cols[iCorrect]); }
        }
        const tabRaw = iTab >= 0 ? cols[iTab] : '0';
        const tabNum = parseInt(String(tabRaw).replace(/[^0-9]/g, ''), 10) || 0;
        const scoreVal = iScore >= 0 ? parseFloat(String(cols[iScore]).replace(',', '.')) : null;

        items.push({
          source: 'MathSimple',
          participant_name: name,
          session_id: iSession >= 0 ? cols[iSession] : '',
          completed_at: iTime >= 0 ? cols[iTime] : '',
          tab_switches: tabNum,
          math_correct: correct,
          math_total: total,
          math_score: Number.isFinite(scoreVal) ? scoreVal : null,
          math_status: iStatus >= 0 && cols[iStatus] ? cols[iStatus] : undefined,
        });
      }
      if (items.length === 0) {
        setBanner({ type: 'error', text: 'Tidak ada baris valid yang dapat dibaca dari CSV.' });
        return;
      }
      const res = await externalAssessmentApi.bulkImport(items);
      if (res.success) {
        setBanner({ type: 'success', text: res.message });
        fetchRows();
      } else {
        setBanner({ type: 'error', text: res.message || 'Gagal mengimport CSV.' });
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Gagal membaca file CSV.' });
    }
  };

  const mathRows = rows.filter(r => r.source === 'MathSimple');
  const retailRows = rows.filter(r => r.source === 'AppKaryawanBaru');
  const mathPassed = mathRows.filter(r => (r.math_score ?? 0) >= 75 || r.math_status === 'Lulus').length;
  const retailRec = retailRows.filter(r => r.recommendation_status === 'REKOMENDASI').length;

  return (
    <div style={{ padding: '24px 28px', maxWidth: '1400px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div>
          <h1 className="page-title">Penilaian Eksternal (MathSimple &amp; Basic Retail)</h1>
          <p className="page-subtitle">
            Rekap &amp; input hasil ujian pelamar dari aplikasi eksternal <strong>MathSimple</strong> dan <strong>AppKaryawanBaru</strong>.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <label className="btn btn-secondary" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span>📄 Import CSV MathSimple</span>
            <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleImportMathCsv} />
          </label>
          <button type="button" className="btn btn-primary" onClick={() => openCreateModal('MathSimple')}>
            + Input MathSimple
          </button>
          <button type="button" className="btn btn-primary" style={{ background: 'linear-gradient(135deg, #0ea5e9, #2563eb)' }} onClick={() => openCreateModal('AppKaryawanBaru')}>
            + Input Basic Retail
          </button>
        </div>
      </div>

      {banner && (
        <div className="glass-panel" style={{
          padding: '12px 16px', marginBottom: '16px',
          border: `1px solid ${banner.type === 'error' ? 'rgba(239,68,68,0.35)' : 'rgba(16,185,129,0.35)'}`,
          background: banner.type === 'error' ? 'var(--color-danger-bg)' : 'rgba(16,185,129,0.1)',
          color: banner.type === 'error' ? 'var(--color-danger)' : '#10b981',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', fontWeight: 600,
        }}>
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '16px' }}>×</button>
        </div>
      )}

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
        <div className="glass-panel" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Penilaian</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '4px' }}>{rows.length}</div>
        </div>
        <div className="glass-panel" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#3b82f6', textTransform: 'uppercase' }}>MathSimple (Lulus ≥ 75)</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#3b82f6', marginTop: '4px' }}>{mathPassed} / {mathRows.length}</div>
        </div>
        <div className="glass-panel" style={{ padding: '14px 18px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#10b981', textTransform: 'uppercase' }}>Basic Retail (Rekomendasi)</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>{retailRec} / {retailRows.length}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-panel" style={{ padding: '12px 16px', marginBottom: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {[
            ['ALL', 'Semua Sumber'],
            ['MathSimple', 'MathSimple (Matematika)'],
            ['AppKaryawanBaru', 'AppKaryawanBaru (Basic Retail)'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSourceFilter(k)}
              style={{
                padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border-color)', cursor: 'pointer', fontSize: '12.5px', fontWeight: 600, fontFamily: 'inherit',
                background: sourceFilter === k ? 'var(--color-primary)' : 'var(--bg-input)',
                color: sourceFilter === k ? '#fff' : 'var(--text-secondary)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          style={{ ...inp, maxWidth: '280px' }}
          placeholder="Cari nama peserta / WA / ID sesi..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {/* Table */}
      <div className="glass-panel" style={{ overflowX: 'auto' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>Memuat data penilaian...</div>
        ) : rows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
            Belum ada data penilaian eksternal. Klik <strong>+ Input MathSimple</strong>, <strong>+ Input Basic Retail</strong>, atau <strong>Import CSV MathSimple</strong>.
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Peserta &amp; Relasi</th>
                <th>Sumber Ujian</th>
                <th>Detail Nilai</th>
                <th style={{ textAlign: 'center' }}>Skor Akhir</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th style={{ textAlign: 'center', width: '130px' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const isMath = r.source === 'MathSimple';
                const statusText = isMath ? (r.math_status || '—') : (r.recommendation_status || '—');
                const isGood = statusText === 'Lulus' || statusText === 'REKOMENDASI';
                const isMid = statusText === 'PERLU INTERVIEW';
                return (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{r.participant_name}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
                        {r.position && <span>{r.position}</span>}
                        {r.whatsapp && <span>· {r.whatsapp}</span>}
                        {r.candidate_name && <span style={{ color: '#8b5cf6', fontWeight: 600 }}>· Kandidat: {r.candidate_name}</span>}
                        {r.employee_name && <span style={{ color: '#10b981', fontWeight: 600 }}>· Karyawan: {r.employee_name}</span>}
                      </div>
                    </td>
                    <td>
                      <span style={{
                        padding: '3px 9px', borderRadius: '8px', fontSize: '11px', fontWeight: 700,
                        background: isMath ? 'rgba(59,130,246,0.14)' : 'rgba(139,92,246,0.14)',
                        color: isMath ? '#3b82f6' : '#8b5cf6',
                      }}>
                        {r.source}
                      </span>
                      {r.session_id && <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: '3px' }}>{r.session_id}</div>}
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {isMath ? (
                        <div>
                          <span>Benar: <strong>{r.math_correct ?? '—'} / {r.math_total ?? '—'}</strong></span>
                          <span style={{ marginLeft: '10px', color: (r.tab_switches || 0) > 0 ? '#f59e0b' : '#10b981', fontWeight: 700 }}>
                            Pindah Tab: {r.tab_switches || 0}× {(r.tab_switches || 0) === 0 ? '(Jujur)' : ''}
                          </span>
                          {r.completed_at && <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Selesai: {r.completed_at}</div>}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <div>
                            Psikotes: Logika <strong>{r.psy_logika ?? '—'}%</strong> · Sikap <strong>{r.psy_sikap ?? '—'}%</strong> · K&amp;K <strong>{r.psy_kk ?? '—'}%</strong> · Apt <strong>{r.psy_aptitude ?? '—'}%</strong>
                          </div>
                          <div>
                            Kognitif: Math <strong>{r.cog_math ?? '—'}%</strong> · SN <strong>{r.cog_sn ?? '—'}%</strong> · SJT <strong>{r.cog_sjt ?? '—'}%</strong>
                          </div>
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'center', fontSize: '16px', fontWeight: 800, color: isGood ? '#10b981' : isMid ? '#f59e0b' : '#ef4444' }}>
                      {isMath ? (r.math_score ?? '—') : (r.final_score ?? '—')}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span style={{
                        padding: '3px 10px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
                        background: isGood ? 'rgba(16,185,129,0.14)' : isMid ? 'rgba(245,158,11,0.14)' : 'rgba(239,68,68,0.14)',
                        color: isGood ? '#10b981' : isMid ? '#f59e0b' : '#ef4444',
                      }}>
                        {statusText}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <button type="button" onClick={() => openEditModal(r)} style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid var(--border-color)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer', marginRight: '6px', fontFamily: 'inherit' }}>
                        Edit
                      </button>
                      <button type="button" onClick={() => handleDelete(r)} style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid rgba(239,68,68,0.3)', background: 'var(--color-danger-bg)', color: 'var(--color-danger)', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                        Hapus
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalSource && createPortal(
        <div onClick={() => !saving && setModalSource(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 3000, padding: '16px' }}>
          <div className="card" style={{ width: '100%', maxWidth: '620px', maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-surface-opaque)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: 'var(--text-primary)' }}>
                {editingId ? 'Edit' : 'Input'} Hasil {modalSource === 'MathSimple' ? 'MathSimple (Matematika)' : 'AppKaryawanBaru (Basic Retail)'}
              </h3>
              <button type="button" onClick={() => setModalSource(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer' }}>×</button>
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="responsive-grid-2">
                <div>
                  <label style={lbl}>Tautkan ke Kandidat (Opsional)</label>
                  <select style={inp} value={form.candidate_id} onChange={e => {
                    const cId = e.target.value;
                    const cObj = candidates.find(c => String(c.id) === cId);
                    setForm(p => ({
                      ...p,
                      candidate_id: cId,
                      participant_name: p.participant_name || cObj?.name || '',
                      whatsapp: p.whatsapp || cObj?.phone || '',
                    }));
                  }}>
                    <option value="">— Pilih Kandidat —</option>
                    {candidates.map(c => <option key={c.id} value={c.id}>{c.name} ({c.status})</option>)}
                  </select>
                </div>
                <div>
                  <label style={lbl}>Tautkan ke Karyawan (Opsional)</label>
                  <select style={inp} value={form.employee_id} onChange={e => {
                    const eId = e.target.value;
                    const eObj = employees.find(x => String(x.id) === eId);
                    setForm(p => ({
                      ...p,
                      employee_id: eId,
                      participant_name: p.participant_name || eObj?.name || '',
                    }));
                  }}>
                    <option value="">— Pilih Karyawan —</option>
                    {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="responsive-grid-2">
                <div>
                  <label style={lbl}>Nama Peserta *</label>
                  <input required style={inp} placeholder="Contoh: Dini Oktiani" value={form.participant_name} onChange={e => setForm(p => ({ ...p, participant_name: e.target.value }))} />
                </div>
                {modalSource === 'MathSimple' ? (
                  <div>
                    <label style={lbl}>ID Sesi / Waktu Selesai</label>
                    <input style={inp} placeholder="Contoh: 03bff457-d72 · 08.58" value={form.session_id} onChange={e => setForm(p => ({ ...p, session_id: e.target.value }))} />
                  </div>
                ) : (
                  <div>
                    <label style={lbl}>Kontak WhatsApp</label>
                    <input style={inp} placeholder="0812..." value={form.whatsapp} onChange={e => setForm(p => ({ ...p, whatsapp: e.target.value }))} />
                  </div>
                )}
              </div>

              {modalSource === 'MathSimple' ? (
                <>
                  <div className="responsive-grid-2">
                    <div>
                      <label style={lbl}>Jumlah Benar</label>
                      <input type="number" min="0" style={inp} placeholder="26" value={form.math_correct} onChange={e => setForm(p => ({ ...p, math_correct: e.target.value }))} />
                    </div>
                    <div>
                      <label style={lbl}>Total Soal</label>
                      <input type="number" min="1" style={inp} placeholder="30" value={form.math_total} onChange={e => setForm(p => ({ ...p, math_total: e.target.value }))} />
                    </div>
                  </div>
                  <div className="responsive-grid-2">
                    <div>
                      <label style={lbl}>Skor Akhir (Skala 100, kosongkan utk auto)</label>
                      <input type="number" step="0.1" min="0" max="100" style={inp} placeholder="86.7" value={form.math_score} onChange={e => setForm(p => ({ ...p, math_score: e.target.value }))} />
                    </div>
                    <div>
                      <label style={lbl}>Pindah Tab (×)</label>
                      <input type="number" min="0" style={inp} placeholder="0" value={form.tab_switches} onChange={e => setForm(p => ({ ...p, tab_switches: e.target.value }))} />
                    </div>
                  </div>
                  <div>
                    <label style={lbl}>Status</label>
                    <select style={inp} value={form.math_status} onChange={e => setForm(p => ({ ...p, math_status: e.target.value }))}>
                      <option value="Lulus">Lulus</option>
                      <option value="Remedial">Remedial</option>
                    </select>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label style={lbl}>Posisi Dilamar</label>
                    <input style={inp} value={form.position} onChange={e => setForm(p => ({ ...p, position: e.target.value }))} />
                  </div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#8b5cf6', textTransform: 'uppercase', marginTop: '4px' }}>Psikotes (Tahap 1) — %</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                    <div><label style={lbl}>Logika</label><input type="number" step="0.1" style={inp} placeholder="75" value={form.psy_logika} onChange={e => setForm(p => ({ ...p, psy_logika: e.target.value }))} /></div>
                    <div><label style={lbl}>Sikap</label><input type="number" step="0.1" style={inp} placeholder="100" value={form.psy_sikap} onChange={e => setForm(p => ({ ...p, psy_sikap: e.target.value }))} /></div>
                    <div><label style={lbl}>K&amp;K</label><input type="number" step="0.1" style={inp} placeholder="100" value={form.psy_kk} onChange={e => setForm(p => ({ ...p, psy_kk: e.target.value }))} /></div>
                    <div><label style={lbl}>Aptitude</label><input type="number" step="0.1" style={inp} placeholder="43" value={form.psy_aptitude} onChange={e => setForm(p => ({ ...p, psy_aptitude: e.target.value }))} /></div>
                  </div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#3b82f6', textTransform: 'uppercase', marginTop: '4px' }}>Skor Kognitif / SN / SJT — %</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                    <div><label style={lbl}>Math</label><input type="number" step="0.1" style={inp} placeholder="57" value={form.cog_math} onChange={e => setForm(p => ({ ...p, cog_math: e.target.value }))} /></div>
                    <div><label style={lbl}>SN</label><input type="number" step="0.1" style={inp} placeholder="100" value={form.cog_sn} onChange={e => setForm(p => ({ ...p, cog_sn: e.target.value }))} /></div>
                    <div><label style={lbl}>SJT</label><input type="number" step="0.1" style={inp} placeholder="100" value={form.cog_sjt} onChange={e => setForm(p => ({ ...p, cog_sjt: e.target.value }))} /></div>
                  </div>
                  <div className="responsive-grid-2">
                    <div>
                      <label style={lbl}>Skor Akhir (/100)</label>
                      <input type="number" step="0.1" min="0" max="100" style={inp} placeholder="85" value={form.final_score} onChange={e => setForm(p => ({ ...p, final_score: e.target.value }))} />
                    </div>
                    <div>
                      <label style={lbl}>Status Rekomendasi</label>
                      <select style={inp} value={form.recommendation_status} onChange={e => setForm(p => ({ ...p, recommendation_status: e.target.value }))}>
                        <option value="REKOMENDASI">REKOMENDASI</option>
                        <option value="PERLU INTERVIEW">PERLU INTERVIEW</option>
                        <option value="TIDAK LOLOS">TIDAK LOLOS</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label style={lbl}>Catatan Tambahan</label>
                <input style={inp} placeholder="Catatan HRD (opsional)" value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
              </div>

              {formError && <div style={{ color: 'var(--color-danger)', fontSize: '12.5px' }}>⚠ {formError}</div>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                <button type="button" onClick={() => setModalSource(null)} className="btn btn-secondary">Batal</button>
                <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Menyimpan...' : 'Simpan Hasil'}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
