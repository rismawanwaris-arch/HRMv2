import React from 'react';

function Stage2Written({ candidate, stageId = 2, stageData, setStageData, handleStageSubmit, setView, submitting = false }) {
  const numScore = stageData.score_numerik ?? 0;
  const sitScore = stageData.score_situasional ?? 0;
  const penScore = stageData.score_pengetahuan ?? 0;
  const nomScore = stageData.score_nominal ?? 0;
  const externalAssessments = Array.isArray(candidate?.externalAssessments) ? candidate.externalAssessments : [];

  return (
    <form onSubmit={(e) => { e.preventDefault(); handleStageSubmit(stageId, stageData); }}>
      <div className="eval-title">
        <span>Tahap 2: Tes Tertulis &amp; Penilaian Eksternal</span>
        <span className={`badge ${stageData.passed ? 'badge-hired' : 'badge-active'}`}>
          {stageData.passed ? `Lolos (Skor: ${stageData.total_score ?? 0})` : 'Menunggu Hasil'}
        </span>
      </div>

      {/* Penilaian Eksternal (MathSimple & AppKaryawanBaru) */}
      <div style={{ marginBottom: '24px', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: externalAssessments.length > 0 ? '14px' : '0' }}>
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>Hasil Penilaian Eksternal (MathSimple &amp; Basic Retail)</div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {externalAssessments.length > 0
                ? `${externalAssessments.length} hasil penilaian eksternal terhubung ke kandidat ini.`
                : 'Belum ada hasil penilaian eksternal yang dihubungkan ke kandidat ini.'}
            </div>
          </div>
          {setView && (
            <button type="button" className="btn btn-secondary" onClick={() => setView('external-assessments')}>
              Kelola Penilaian Eksternal
            </button>
          )}
        </div>

        {externalAssessments.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {externalAssessments.map((ea) => {
              const isMath = ea.source === 'MathSimple';
              const score = isMath ? ea.math_score : ea.final_score;
              const statusText = isMath ? ea.math_status : ea.recommendation_status;
              const isPassed = statusText === 'Lulus' || statusText === 'REKOMENDASI';
              return (
                <div key={ea.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', padding: '12px 14px', borderRadius: '10px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="badge" style={{ background: isMath ? 'rgba(59,130,246,0.14)' : 'rgba(14,165,233,0.14)', color: isMath ? '#60a5fa' : '#38bdf8' }}>
                        {ea.source}
                      </span>
                      <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
                        Skor: {score !== null && score !== undefined ? score : '-'}
                      </strong>
                      {statusText && (
                        <span className={`badge ${isPassed ? 'badge-hired' : 'badge-rejected'}`}>
                          {statusText}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      {isMath
                        ? `Benar: ${ea.math_correct ?? '-'}/${ea.math_total ?? '-'} • Tab Switch: ${ea.tab_switches ?? 0}`
                        : `Logika: ${ea.psy_logika ?? '-'} • Sikap: ${ea.psy_sikap ?? '-'} • Aptitude: ${ea.psy_aptitude ?? '-'} • SJT: ${ea.cog_sjt ?? '-'}`}
                      {ea.completed_at ? ` • ${ea.completed_at}` : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {stageData.test_completed_at ? (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', background: 'var(--bg-secondary)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h4 style={{ color: 'var(--text-primary)', margin: 0 }}>Ujian Selesai Dikerjakan Kandidat</h4>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px', marginBottom: 0 }}>Waktu Selesai: {new Date(stageData.test_completed_at).toLocaleString('id-ID')}</p>
            </div>
            <div className={`score-badge-large ${stageData.passed ? 'passed' : 'failed'}`}>
              {stageData.total_score ?? 0}
            </div>
          </div>

          <h3 style={{ fontSize: '16px', marginBottom: '16px' }}>Hasil Rincian Sub-Tes Cognitive</h3>
          <div className="subtest-score-row">
            <div className="subtest-score-card">
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Numerik & Kasir</span>
              <span className="subtest-score-val" style={{ color: numScore >= 65 ? 'var(--color-success)' : 'var(--color-danger)' }}>{numScore}%</span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Bobot: 30%</span>
            </div>
            <div className="subtest-score-card">
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Situasional Servis</span>
              <span className="subtest-score-val" style={{ color: sitScore >= 65 ? 'var(--color-success)' : 'var(--color-danger)' }}>{sitScore}%</span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Bobot: 25%</span>
            </div>
            <div className="subtest-score-card">
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Produk & Teknologi</span>
              <span className="subtest-score-val" style={{ color: penScore >= 65 ? 'var(--color-success)' : 'var(--color-danger)' }}>{penScore}%</span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Bobot: 25%</span>
            </div>
            <div className="subtest-score-card">
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Penulisan Nominal</span>
              <span className="subtest-score-val" style={{ color: nomScore >= 65 ? 'var(--color-success)' : 'var(--color-danger)' }}>{nomScore}%</span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Bobot: 20%</span>
            </div>
          </div>

          {(() => {
            try {
              if (!stageData.cognitive_details) return null;
              const details = typeof stageData.cognitive_details === 'string'
                ? JSON.parse(stageData.cognitive_details)
                : stageData.cognitive_details;
              if (!Array.isArray(details) || details.length === 0) return null;

              return (
                <div style={{ marginTop: '24px', marginBottom: '24px' }}>
                  <h3 style={{ fontSize: '16px', marginBottom: '12px', color: 'var(--color-danger)' }}>Daftar Jawaban Salah (Cognitive)</h3>
                  <div style={{ maxHeight: '300px', overflowY: 'auto', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '12px', background: 'var(--color-danger-bg)' }}>
                    <table className="interview-scoring-table" style={{ margin: 0, width: '100%' }}>
                      <thead>
                        <tr>
                          <th>Subtes</th>
                          <th>Pertanyaan</th>
                          <th>Jawaban Kandidat</th>
                          <th>Jawaban Benar</th>
                        </tr>
                      </thead>
                      <tbody>
                        {details.map((d, idx) => (
                          <tr key={idx}>
                            <td style={{ textTransform: 'capitalize', fontSize: '12px', color: 'var(--text-muted)' }}>{d.subtest}</td>
                            <td style={{ fontSize: '13px' }}>{d.question_text}</td>
                            <td style={{ color: 'var(--color-danger)', fontWeight: '600' }}>{d.candidate_answer}</td>
                            <td style={{ color: 'var(--color-success)', fontWeight: '600' }}>{d.correct_answer}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            } catch {
              return null;
            }
          })()}

          <h3 style={{ fontSize: '16px', marginBottom: '16px' }}>Hasil Kepribadian & Integritas (Dimensi Likert & Forced-Choice)</h3>
          <div style={{ maxHeight: '250px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '12px' }}>
            <table className="interview-scoring-table" style={{ margin: 0 }}>
              <thead>
                <tr>
                  <th>Aspek / Dimensi</th>
                  <th>Hasil Jawaban Kandidat</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  try {
                    if (!stageData.score_kepribadian) {
                      return <tr><td colSpan="2">Tidak ada data kepribadian.</td></tr>;
                    }
                    const traits = typeof stageData.score_kepribadian === 'string'
                      ? JSON.parse(stageData.score_kepribadian)
                      : stageData.score_kepribadian;
                    if (!Array.isArray(traits) || traits.length === 0) {
                      return <tr><td colSpan="2">Tidak ada data kepribadian.</td></tr>;
                    }
                    return traits.map((t, idx) => (
                      <tr key={idx}>
                        <td>
                          <strong>{t.dimension}</strong>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Tipe: {t.type}</div>
                        </td>
                        <td style={{ fontWeight: '600', color: 'var(--text-primary)' }}>
                          {t.type === 'likert' ? `Poin Rating: ${t.answer ?? 0} / 5` : `Pilihan: Opsi ${t.answer || '-'}`}
                        </td>
                      </tr>
                    ));
                  } catch {
                    return <tr><td colSpan="2">Format data kepribadian tidak valid.</td></tr>;
                  }
                })()}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div>
          <h3 style={{ fontSize: '16px', marginBottom: '16px' }}>Input Hasil Tes Tertulis (Manual)</h3>
          <div className="form-grid">
            <div className="form-group">
              <label>Skor Numerik & Kasir (0 - 100)</label>
              <input
                type="number"
                value={numScore}
                onChange={(e) => {
                  const val = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                  const avg = Math.round((val + sitScore + penScore + nomScore) / 4);
                  setStageData(p => ({ ...p, score_numerik: val, total_score: avg, passed: avg >= 65 ? 1 : 0 }));
                }}
                min="0" max="100"
              />
            </div>
            <div className="form-group">
              <label>Skor Situasional Pelayanan (0 - 100)</label>
              <input
                type="number"
                value={sitScore}
                onChange={(e) => {
                  const val = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                  const avg = Math.round((numScore + val + penScore + nomScore) / 4);
                  setStageData(p => ({ ...p, score_situasional: val, total_score: avg, passed: avg >= 65 ? 1 : 0 }));
                }}
                min="0" max="100"
              />
            </div>
            <div className="form-group">
              <label>Skor Produk & Teknologi (0 - 100)</label>
              <input
                type="number"
                value={penScore}
                onChange={(e) => {
                  const val = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                  const avg = Math.round((numScore + sitScore + val + nomScore) / 4);
                  setStageData(p => ({ ...p, score_pengetahuan: val, total_score: avg, passed: avg >= 65 ? 1 : 0 }));
                }}
                min="0" max="100"
              />
            </div>
            <div className="form-group">
              <label>Skor Penulisan Nominal (0 - 100)</label>
              <input
                type="number"
                value={nomScore}
                onChange={(e) => {
                  const val = Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0));
                  const avg = Math.round((numScore + sitScore + penScore + val) / 4);
                  setStageData(p => ({ ...p, score_nominal: val, total_score: avg, passed: avg >= 65 ? 1 : 0 }));
                }}
                min="0" max="100"
              />
            </div>
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label>Skor Rata-rata Akhir (Auto-graded)</label>
              <input type="number" value={stageData.total_score ?? 0} readOnly style={{ background: 'var(--bg-hover)', border: 'none' }} />
            </div>
          </div>

          <div className={`checklist-item ${stageData.passed ? 'checked' : ''}`} style={{ border: '1px dashed var(--border-color)', marginTop: '24px', marginBottom: '24px' }}
               onClick={() => setStageData(p => ({ ...p, passed: p.passed ? 0 : 1 }))}>
            <div className="checkbox-custom"></div>
            <div className="checklist-label">
              <strong>Nyatakan Lolos Tes Tertulis (Passing Grade ≥ 65)</strong>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Centang manual untuk mengabaikan atau menyetujui hasil kelulusan.</div>
            </div>
          </div>
        </div>
      )}

      {candidate.status === 'Active' && (
        <button type="submit" className="btn btn-primary" style={{ marginTop: '24px' }} disabled={submitting}>
          {submitting ? 'Menyimpan...' : 'Simpan Hasil Tahap 2'}
        </button>
      )}
    </form>
  );
}

export default Stage2Written;
