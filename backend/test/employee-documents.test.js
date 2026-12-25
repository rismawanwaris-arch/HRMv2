const { dbReady, login, authed, request, app } = require('./helpers');
const { dataDir } = require('../db');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

describe('Hardened Employee Documents Storage & Security', () => {
  let api;
  let empId;
  let otherEmpId;
  const createdFolders = [];

  before(async () => {
    await dbReady();
    const token = await login('admin', 'admin123');
    api = authed(token);

    const e1 = await api.post('/api/staff').send({
      name: 'Adi Mulyadi',
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 2000000,
    });
    empId = e1.body.employeeId;

    const e2 = await api.post('/api/staff').send({
      name: 'Budi Santoso',
      position: 'Staff',
      employee_type: 'Staff',
      salary: 2500000,
    });
    otherEmpId = e2.body.employeeId;
  });

  after(() => {
    const root = path.resolve(dataDir, 'storage', 'employee_docs');
    for (const folder of createdFolders) {
      const target = path.resolve(root, folder);
      if (target.startsWith(root + path.sep) && fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    }
  });

  it('rejects unauthenticated access to employee documents', async () => {
    const listRes = await request(app).get(`/api/staff/${empId}/documents`);
    assert.equal(listRes.status, 401);
  });

  it('rejects spoofed HTML/script file renamed as .jpg via magic-byte check', async () => {
    const fakeJpg = Buffer.from('<script>alert("xss")</script>', 'utf8');
    const res = await api
      .post(`/api/staff/${empId}/documents`)
      .field('category', 'KTP')
      .attach('file', fakeJpg, { filename: 'evil.jpg', contentType: 'image/jpeg' });
    assert.equal(res.status, 400);
  });

  it('uploads valid PNG into isolated {id}_{name} folder, serves with security headers, blocks IDOR, and deletes cleanly', async () => {
    // Minimal valid 1x1 PNG
    const validPng = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );

    const upRes = await api
      .post(`/api/staff/${empId}/documents`)
      .field('category', 'KTP')
      .field('notes', 'KTP Asli')
      .attach('file', validPng, { filename: 'ktp_adi.png', contentType: 'image/png' });

    assert.equal(upRes.status, 201);
    const doc = upRes.body.data;
    assert.equal(doc.category, 'KTP');
    assert.equal(doc.folder_name, `${empId}_Adi_Mulyadi`);
    createdFolders.push(doc.folder_name);

    const diskPath = path.resolve(dataDir, 'storage', 'employee_docs', doc.folder_name, doc.stored_filename);
    assert.ok(fs.existsSync(diskPath));

    // Direct static URL must NOT serve the image (SPA fallback returns text/html or 404)
    const publicAttempt = await request(app).get(`/storage/employee_docs/${doc.folder_name}/${doc.stored_filename}`);
    assert.notEqual(publicAttempt.headers['content-type'], 'image/png');

    // Authenticated file fetch returns image + strict security headers
    const fileRes = await api.get(`/api/staff/${empId}/documents/${doc.id}/file`);
    assert.equal(fileRes.status, 200);
    assert.equal(fileRes.headers['x-content-type-options'], 'nosniff');
    assert.match(fileRes.headers['cache-control'], /no-store/);
    assert.match(fileRes.headers['content-security-policy'], /default-src 'none'/);

    // Cross-employee IDOR must return 404
    const idorRes = await api.get(`/api/staff/${otherEmpId}/documents/${doc.id}/file`);
    assert.equal(idorRes.status, 404);

    // Delete removes both DB row and disk file
    const delRes = await api.delete(`/api/staff/${empId}/documents/${doc.id}`);
    assert.equal(delRes.status, 200);
    assert.equal(fs.existsSync(diskPath), false);
  });

  it('stores discipline attachment into the same employee folder and links it to both discipline & staff documents', async () => {
    const validPng = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const discRes = await api
      .post('/api/discipline')
      .field('employee_id', String(empId))
      .field('type', 'SP-1')
      .field('date', '2026-12-24')
      .field('description', 'Terlambat berturut-turut')
      .field('issued_by', 'HRD')
      .attach('file', validPng, { filename: 'sp1_adi.png', contentType: 'image/png' });

    assert.equal(discRes.status, 200);
    assert.ok(discRes.body.data.document_id);
    assert.equal(discRes.body.data.document_folder, `${empId}_Adi_Mulyadi`);

    const docsRes = await api.get(`/api/staff/${empId}/documents`);
    assert.equal(docsRes.status, 200);
    const spDoc = docsRes.body.data.find((d) => d.id === discRes.body.data.document_id);
    assert.ok(spDoc);
    assert.equal(spDoc.category, 'SP / Pelanggaran');
    assert.equal(spDoc.folder_name, `${empId}_Adi_Mulyadi`);
  });
});
