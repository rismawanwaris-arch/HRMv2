const { dbReady, login, authed, request, app } = require('./helpers');
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('External Assessments (MathSimple & AppKaryawanBaru)', () => {
  let api;

  before(async () => {
    await dbReady();
    const token = await login('admin', 'admin123');
    api = authed(token);
  });

  it('rejects unauthenticated access', async () => {
    const res = await request(app).get('/api/external-assessments');
    assert.equal(res.status, 401);
  });

  it('creates MathSimple assessment with auto-calculated score and status', async () => {
    const res = await api.post('/api/external-assessments').send({
      source: 'MathSimple',
      participant_name: 'Dini Oktiani',
      session_id: '03bff457-d72',
      completed_at: '08.58',
      math_correct: 26,
      math_total: 30,
      tab_switches: 0,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.math_score, 86.7);
    assert.equal(res.body.data.math_status, 'Lulus');
  });

  it('creates AppKaryawanBaru assessment and supports bulk CSV import', async () => {
    const res = await api.post('/api/external-assessments').send({
      source: 'AppKaryawanBaru',
      participant_name: 'Faizal Indra Wijaya',
      whatsapp: '085216224027',
      position: 'Frontliner / Kasir Outlet',
      psy_logika: 100,
      psy_sikap: 100,
      psy_kk: 100,
      psy_aptitude: 46,
      cog_math: 100,
      cog_sn: 100,
      cog_sjt: 100,
      final_score: 100,
      recommendation_status: 'REKOMENDASI',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.final_score, 100);
    assert.equal(res.body.data.recommendation_status, 'REKOMENDASI');

    const bulk = await api.post('/api/external-assessments/bulk').send({
      items: [
        { source: 'MathSimple', participant_name: 'Erni Septiana', math_correct: 24, math_total: 30, tab_switches: 0 },
        { source: 'MathSimple', participant_name: 'Bunga Apriliani', math_correct: 17, math_total: 30, tab_switches: 0 },
      ],
    });
    assert.equal(bulk.status, 201);
    assert.equal(bulk.body.data.length, 2);

    const list = await api.get('/api/external-assessments?source=MathSimple');
    assert.equal(list.status, 200);
    assert.ok(list.body.data.length >= 3);
  });
});
