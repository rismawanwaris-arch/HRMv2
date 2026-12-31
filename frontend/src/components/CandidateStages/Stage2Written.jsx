import React, { useState, useEffect } from 'react';
import { externalAssessmentApi } from '../../services/api';

function toNumOrEmpty(val) {
  return val === null || val === undefined || val === '' ? '' : String(val);
}

function Stage2Written({ candidate, stageId = 2, stageData, setStageData, handleStageSubmit, setView, submitting = false }) {
  const externalAssessments = Array.isArray(candidate?.externalAssessments) ? candidate.externalAssessments : [];
  const existingApp = externalAssessments.find((ea) => ea.source === 'AppKaryawanBaru') || null;
  const existingMath = externalAssessments.find((ea) => ea.source === 'MathSimple') || null;

  const [appForm, setAppForm] = useState({
    psy_logika: '',
    psy_sikap: '',
    psy_kk: '',
    psy_aptitude: '',
    cog_math: '',
    cog_sn: '',
    cog_sjt: '',
    final_score: '',
    recommendation_status: 'REKOMENDASI',
  });

  const [mathForm, setMathForm] = useState({
    math_score: '',
    math_status: 'Lulus',
    tab_switches: '0',
  });

  const [savingAll, setSavingAll] = useState(false);

  useEffect(() => {
    setAppForm({
      psy_logika: toNumOrEmpty(existingApp?.psy_logika),
      psy_sikap: toNumOrEmpty(existingApp?.psy_sikap),
      psy_kk: toNumOrEmpty(existingApp?.psy_kk),
      psy_aptitude: toNumOrEmpty(existingApp?.psy_aptitude),
      cog_math: toNumOrEmpty(existingApp?.cog_math),
      cog_sn: toNumOrEmpty(existingApp?.cog_sn),
      cog_sjt: toNumOrEmpty(existingApp?.cog_sjt),
      final_score: toNumOrEmpty(existingApp?.final_score),
      recommendation_status: existingApp?.recommendation_status || 'REKOMENDASI',
    });
    setMathForm({
      math_score: toNumOrEmpty(existingMath?.math_score),
      math_status: existingMath?.math_status || 'Lulus',
      tab_switches: existingMath?.tab_switches !== null && existingMath?.tab_switches !== undefined ? String(existingMath.tab_switches) : '0',
    });
  }, [candidate?.id, existingApp?.id, existingMath?.id]);

  const computeCombinedScore = (nextApp, nextMath) => {
    const appScore = nextApp.final_score !== '' ? Number(nextApp.final_score) : null;
    const mScore = nextMath.math_score !== '' ? Number(nextMath.math_score) : null;
    if (appScore !== null && mScore !== null && Number.isFinite(appScore) && Number.isFinite(mScore)) {
      return Math.round((appScore + mScore) / 2);
    }
    if (appScore !== null && Number.isFinite(appScore)) return Math.round(appScore);
    if (mScore !== null && Number.isFinite(mScore)) return Math.round(mScore);
    return stageData.total_score ?? 0;
  };

  const syncStageSummary = (nextApp, nextMath) => {
    const combined = computeCombinedScore(nextApp, nextMath);
    const appPass = nextApp.final_score !== '' && (nextApp.recommendation_status === 'REKOMENDASI' || Number(nextApp.final_score) >= 75);
    const mathPass = nextMath.math_score !== '' && Number(nextMath.math_score) >= 75;
    const hasApp = nextApp.final_score !== '';
    const hasMath = nextMath.math_score !== '';
    const autoPassed = (hasApp || hasMath)
      ? ((!hasApp || appPass) && (!hasMath || mathPass) ? 1 : 0)
      : (stageData.passed ? 1 : 0);

    setStageData((p) => ({
      ...p,
      score_numerik: nextMath.math_score !== '' ? Math.round(Number(nextMath.math_score)) : (nextApp.cog_math !== '' ? Math.round(Number(nextApp.cog_math)) : 0),
      score_situasional: nextApp.cog_sjt !== '' ? Math.round(Number(nextApp.cog_sjt)) : 0,
      score_pengetahuan: nextApp.psy_aptitude !== '' ? Math.round(Number(nextApp.psy_aptitude)) : 0,
      score_nominal: nextApp.cog_sn !== '' ? Math.round(Number(nextApp.cog_sn)) : 0,
      total_score: combined,
      passed: autoPassed,
    }));
  };

  const handleAppChange = (field, value) => {
    const nextApp = { ...appForm, [field]: value };
    setAppForm(nextApp);
    syncStageSummary(nextApp, mathForm);
  };

  const handleMathScoreChange = (value) => {
    const parsed = value === '' ? null : Number(value);
    const nextStatus = parsed !== null && Number.isFinite(parsed)
      ? (parsed >= 75 ? 'Lulus' : 'Remedial')
      : mathForm.math_status;
    const nextMath = { ...mathForm, math_score: value, math_status: nextStatus };
    setMathForm(nextMath);
    syncStageSummary(appForm, nextMath);
  };

  const hasAppInput = () => {
    return ['psy_logika', 'psy_sikap', 'psy_kk', 'psy_aptitude', 'cog_math', 'cog_sn', 'cog_sjt', 'final_score']
      .some((k) => String(appForm[k]).trim() !== '');
  };

  const hasMathInput = () => {
    return String(mathForm.math_score).trim() !== '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSavingAll(true);
    try {
      if (hasAppInput()) {
        const appPayload = {
          source: 'AppKaryawanBaru',
          candidate_id: candidate.id,
          participant_name: candidate.name,
          whatsapp: candidate.phone || '',
          position: 'Frontliner / Kasir Outlet',
          ...appForm,
        };
        if (existingApp) {
          await externalAssessmentApi.update(existingApp.id, appPayload);
        } else {
          await externalAssessmentApi.create(appPayload);
        }
      }

      if (hasMathInput()) {
        const mathPayload = {
          source: 'MathSimple',
          candidate_id: candidate.id,
          participant_name: candidate.name,
          whatsapp: candidate.phone || '',
          math_score: mathForm.math_score,
          math_status: mathForm.math_status,
          tab_switches: mathForm.tab_switches || '0',
        };
        if (existingMath) {
          await externalAssessmentApi.update(existingMath.id, mathPayload);
        } else {
          await externalAssessmentApi.create(mathPayload);
        }
      }

      const finalTotal = computeCombinedScore(appForm, mathForm);
      await handleStageSubmit(stageId, {
        ...stageData,
        score_numerik: mathForm.math_score !== '' ? Math.round(Number(mathForm.math_score)) : (appForm.cog_math !== '' ? Math.round(Number(appForm.cog_math)) : 0),
        score_situasional: appForm.cog_sjt !== '' ? Math.round(Number(appForm.cog_sjt)) : 0,
        score_pengetahuan: appForm.psy_aptitude !== '' ? Math.round(Number(appForm.psy_aptitude)) : 0,
        score_nominal: appForm.cog_sn !== '' ? Math.round(Number(appForm.cog_sn)) : 0,
        total_score: finalTotal,
      });
    } catch (err) {
      alert(err.message || 'Gagal menyimpan penilaian tahap 2.');
    } finally {
      setSavingAll(false);
    }
  };

  const isBusy = submitting || savingAll;

  return (
    <form onSubmit={handleSubmit}>
      <div className="eval-title">
        <span>Tahap 2: Tes Tertulis (App Karyawan Baru &amp; Tes Matematika)</span>
        <span className={`badge ${stageData.passed ? 'badge-hired' : 'badge-active'}`}>
          {stageData.passed ? `Lolos (Skor: ${stageData.total_score ?? 0})` : 'Menunggu Hasil'}
        </span>
      </div>

      {/* 1. APP KARYAWAN BARU */}
      <div style={{ marginBottom: '22px', padding: '18px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="badge" style={{ background: 'rgba(14,165,233,0.14)', color: '#38bdf8' }}>AppKaryawanBaru</span>
              <strong style={{ fontSize: '14px', color: 'var(--text-primary)' }}>Penilaian App Karyawan Baru (Basic Retail)</strong>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px' }}>
              Isi persentase aspek Psikotes, Kognitif, dan Skor Akhir sesuai hasil dari App Karyawan Baru.
            </div>
          </div>
          {setView && (
            <button type="button" className="btn btn-secondary" onClick={() => setView('external-assessments')} style={{ fontSize: '12px', padding: '6px 12px' }}>
              Buka Rekap Eksternal
            </button>
          )}
        </div>

        <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
          Aspek Psikotes (%)
        </div>
        <div className="form-grid" style={{ marginBottom: '14px' }}>
          <div className="form-group">
            <label>Logika (%)</label>
            <input type="number" min="0" max="100" step="0.1" placeholder="contoh: 88" value={appForm.psy_logika} onChange={(e) => handleAppChange('psy_logika', e.target.value)} />
          </div>
          <div className="form-group">
            <label>Sikap (%)</label>
            <input type="number" min="0" max="100" step="0.1" placeholder="contoh: 89" value={appForm.psy_sikap} onChange={(e) => handleAppChange('psy_sikap', e.target.value)} />
          </div>
          <div className="form-group">
            <label>K&amp;K (%)</label>
            <input type="number" min="0" max="100" step="0.1" placeholder="contoh: 100" value={appForm.psy_kk} onChange={(e) => handleAppChange('psy_kk', e.target.value)} />
          </div>
          <div className="form-group">
            <label>Aptitude Konter (%)</label>
            <input type="number" min="0" max="100" step="0.1" placeholder="contoh: 100" value={appForm.psy_aptitude} onChange={(e) => handleAppChange('psy_aptitude', e.target.value)} />
          </div>
        </div>

        <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
          Aspek Kognitif &amp; Hasil Akhir
        </div>
        <div className="form-grid">
          <div className="form-group">
            <label>Math (%)</label>
            <input type="number" min="0" max="100" step="0.1" placeholder="contoh: 86" value={appForm.cog_math} onChange={(e) => handleAppChange('cog_math', e.target.value)} />
          </div>
          <div className="form-group">
            <label>SN (%)</label>
            <input type="number" min="0" max="100" step="0.1" placeholder="contoh: 43" value={appForm.cog_sn} onChange={(e) => handleAppChange('cog_sn', e.target.value)} />
          </div>
          <div className="form-group">
            <label>SJT (%)</label>
            <input type="number" min="0" max="100" step="0.1" placeholder="contoh: 100" value={appForm.cog_sjt} onChange={(e) => handleAppChange('cog_sjt', e.target.value)} />
          </div>
          <div className="form-group">
            <label>Skor Akhir (0 - 100)</label>
            <input type="number" min="0" max="100" step="0.1" placeholder="contoh: 75" value={appForm.final_score} onChange={(e) => handleAppChange('final_score', e.target.value)} />
          </div>
          <div className="form-group" style={{ gridColumn: 'span 2' }}>
            <label>Status Rekomendasi</label>
            <select value={appForm.recommendation_status} onChange={(e) => handleAppChange('recommendation_status', e.target.value)}>
              <option value="REKOMENDASI">REKOMENDASI</option>
              <option value="PERTIMBANGKAN">PERTIMBANGKAN</option>
              <option value="TIDAK REKOMENDASI">TIDAK REKOMENDASI</option>
            </select>
          </div>
        </div>
      </div>

      {/* 2. TES MATEMATIKA (MATHSIMPLE - LANGSUNG SKOR AKHIR) */}
      <div style={{ marginBottom: '22px', padding: '18px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)' }}>
        <div style={{ marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="badge" style={{ background: 'rgba(59,130,246,0.14)', color: '#60a5fa' }}>MathSimple</span>
            <strong style={{ fontSize: '14px', color: 'var(--text-primary)' }}>Tes Matematika (Langsung Skor Akhir)</strong>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '3px' }}>
            Masukkan langsung skor akhir hasil tes matematika kandidat (Passing Grade ≥ 75).
          </div>
        </div>

        <div className="form-grid">
          <div className="form-group">
            <label>Skor Akhir Matematika (0 - 100)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              placeholder="contoh: 85"
              value={mathForm.math_score}
              onChange={(e) => handleMathScoreChange(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Status Tes Matematika</label>
            <select
              value={mathForm.math_status}
              onChange={(e) => setMathForm((p) => ({ ...p, math_status: e.target.value }))}
            >
              <option value="Lulus">Lulus</option>
              <option value="Remedial">Remedial</option>
            </select>
          </div>
          <div className="form-group">
            <label>Tab Switch (Opsional)</label>
            <input
              type="number"
              min="0"
              value={mathForm.tab_switches}
              onChange={(e) => setMathForm((p) => ({ ...p, tab_switches: e.target.value }))}
            />
          </div>
          <div className="form-group">
            <label>Skor Gabungan Tahap 2</label>
            <input
              type="number"
              value={stageData.total_score ?? 0}
              onChange={(e) => setStageData((p) => ({ ...p, total_score: Math.min(100, Math.max(0, Number(e.target.value) || 0)) }))}
              min="0"
              max="100"
            />
          </div>
        </div>
      </div>

      {/* Checklist Kelulusan */}
      <div
        className={`checklist-item ${stageData.passed ? 'checked' : ''}`}
        style={{ border: '1px dashed var(--border-color)', marginBottom: '20px' }}
        onClick={() => setStageData((p) => ({ ...p, passed: p.passed ? 0 : 1 }))}
      >
        <div className="checkbox-custom"></div>
        <div className="checklist-label">
          <strong>Nyatakan Lolos Tahap 2 (Tes Tertulis)</strong>
          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            Kandidat akan otomatis maju ke tahap seleksi berikutnya saat disimpan.
          </div>
        </div>
      </div>

      {candidate.status === 'Active' && (
        <button type="submit" className="btn btn-primary" disabled={isBusy}>
          {isBusy ? 'Menyimpan...' : 'Simpan Hasil Tahap 2'}
        </button>
      )}
    </form>
  );
}

export default Stage2Written;
