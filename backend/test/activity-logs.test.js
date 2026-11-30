const { app, dbReady, login, authed } = require('./helpers');
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('Complete Asset Edit & Unified User Activity Logs', () => {
  let api;
  let branch1Id;
  let branch2Id;

  before(async () => {
    await dbReady();
    const token = await login('admin', 'admin123');
    api = authed(token);

    const b1 = await api.post('/api/branches').send({ code: 'LOG-B1', name: 'Outlet Log 1', city: 'Bandung' });
    const b2 = await api.post('/api/branches').send({ code: 'LOG-B2', name: 'Outlet Log 2', city: 'Jakarta' });
    branch1Id = b1.body.data.id;
    branch2Id = b2.body.data.id;
  });

  it('PUT /api/assets/:id updates all asset fields and writes Edit Aset log to both outlet_asset_logs and outlet_activity_logs with actor & diff', async () => {
    const createRes = await api.post('/api/assets').send({
      name: 'AC Split 1 PK',
      category: 'Elektronik & HP',
      branch_id: branch1Id,
      purchase_date: '2026-01-10',
      purchase_cost: 3500000,
      condition: 'Baik',
      brand: 'Sharp',
      serial_number: 'SN-OLD-001',
      vendor_supplier: 'Toko Jaya',
      notes: 'Garansi 1 tahun',
    });
    assert.equal(createRes.status, 201);
    const assetId = createRes.body.id;

    // Edit all fields including branch, category, cost, brand, serial, vendor, notes, and edit_reason
    const editRes = await api.put(`/api/assets/${assetId}`).send({
      name: 'AC Split Inverter 1.5 PK',
      category: 'Furniture & Fixtures',
      branch_id: branch2Id,
      purchase_date: '2026-02-15',
      purchase_cost: 4200000,
      condition: 'Rusak Ringan',
      status: 'Aktif',
      brand: 'Daikin',
      serial_number: 'SN-NEW-999',
      vendor_supplier: 'CV Sejahtera',
      notes: 'Koreksi spesifikasi unit',
      edit_reason: 'Koreksi data invoice pembelian',
    });
    assert.equal(editRes.status, 200);

    // Verify all fields persisted and Edit Aset log recorded on asset detail
    const detailRes = await api.get(`/api/assets/${assetId}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.name, 'AC Split Inverter 1.5 PK');
    assert.equal(detailRes.body.data.branch_id, branch2Id);
    assert.equal(detailRes.body.data.category, 'Furniture & Fixtures');
    assert.equal(detailRes.body.data.purchase_cost, 4200000);
    assert.equal(detailRes.body.data.brand, 'Daikin');
    assert.equal(detailRes.body.data.serial_number, 'SN-NEW-999');
    assert.equal(detailRes.body.data.vendor_supplier, 'CV Sejahtera');

    const editLog = detailRes.body.data.logs.find((l) => l.log_type === 'Edit Aset');
    assert.ok(editLog, 'Edit Aset log must be recorded in outlet_asset_logs');
    assert.equal(editLog.performed_by, 'admin');
    assert.equal(editLog.reason, 'Koreksi data invoice pembelian');
    assert.match(editLog.notes, /Daikin/);
    assert.match(editLog.notes, /SN-NEW-999/);

    // Service & delete also record actor + permanent log even after delete
    const svcRes = await api.post(`/api/assets/${assetId}/service`).send({
      cost: 250000,
      reason: 'Cuci AC dan isi freon',
      performed_by: 'Teknisi Budi',
      new_condition: 'Baik',
    });
    assert.equal(svcRes.status, 200);

    const delRes = await api.delete(`/api/assets/${assetId}`);
    assert.equal(delRes.status, 200);

    // Unified activity logs retain Penambahan, Edit Aset, Perbaikan/Servis, and Penghapusan
    const actLogsRes = await api.get(`/api/outlet-activity/logs?module=asset&entity_id=${assetId}`);
    assert.equal(actLogsRes.status, 200);
    const types = actLogsRes.body.data.map((r) => r.action_type);
    assert.ok(types.includes('Penambahan'));
    assert.ok(types.includes('Edit Aset'));
    assert.ok(types.includes('Perbaikan/Servis'));
    assert.ok(types.includes('Penghapusan'));

    const svcUnified = actLogsRes.body.data.find((r) => r.action_type === 'Perbaikan/Servis');
    assert.match(svcUnified.performed_by, /Teknisi Budi/);
    assert.match(svcUnified.performed_by, /admin/);
  });

  it('Outlet Activity mutations (visit, incident, action item) record user activity logs with actor and field diff', async () => {
    // Visit create + edit
    const vCreate = await api.post('/api/outlet-activity/visits').send({
      branch_id: branch1Id,
      visit_date: '2026-11-30',
      purpose: 'Audit Kebersihan',
      score_cleanliness: 80,
      notes: 'Cukup bersih',
    });
    assert.equal(vCreate.status, 201);
    const visitId = vCreate.body.id;

    const vEdit = await api.put(`/api/outlet-activity/visits/${visitId}`).send({
      purpose: 'Audit Kebersihan & SOP',
      score_cleanliness: 95,
      notes: 'Sudah dirapikan',
    });
    assert.equal(vEdit.status, 200);

    // Incident create + status update
    const iCreate = await api.post('/api/outlet-activity/incidents').send({
      branch_id: branch1Id,
      category: 'Kerusakan Fasilitas',
      severity: 'High',
      title: 'Lampu Etalase Mati',
      description: 'Lampu sebelah kiri padam',
    });
    assert.equal(iCreate.status, 201);
    const incidentId = iCreate.body.id;

    const iEdit = await api.put(`/api/outlet-activity/incidents/${incidentId}`).send({
      status: 'Resolved',
      action_taken: 'Sudah diganti lampu LED baru',
    });
    assert.equal(iEdit.status, 200);

    // Action item create + update
    const aCreate = await api.post('/api/outlet-activity/action-items').send({
      branch_id: branch1Id,
      task_description: 'Cek ulang kabel etalase',
      assigned_to: 'Tim GA',
      priority: 'High',
    });
    assert.equal(aCreate.status, 201);
    const actionId = aCreate.body.id;

    const aEdit = await api.put(`/api/outlet-activity/action-items/${actionId}`).send({
      status: 'Done',
      completion_notes: 'Kabel aman',
    });
    assert.equal(aEdit.status, 200);

    // Verify all logs exist in GET /api/outlet-activity/logs
    const vLogs = await api.get(`/api/outlet-activity/logs?module=visit&entity_id=${visitId}`);
    assert.equal(vLogs.status, 200);
    assert.ok(vLogs.body.data.some((l) => l.action_type === 'Penambahan' && l.performed_by === 'admin'));
    assert.ok(vLogs.body.data.some((l) => l.action_type === 'Edit' && l.performed_by === 'admin' && /Audit Kebersihan & SOP/.test(l.summary)));

    const iLogs = await api.get(`/api/outlet-activity/logs?module=incident&entity_id=${incidentId}`);
    assert.equal(iLogs.status, 200);
    assert.ok(iLogs.body.data.some((l) => l.action_type === 'Update Status' && /Resolved/.test(l.summary)));

    const aLogs = await api.get(`/api/outlet-activity/logs?module=action_item&entity_id=${actionId}`);
    assert.equal(aLogs.status, 200);
    assert.ok(aLogs.body.data.some((l) => l.action_type === 'Selesai' && /admin/.test(l.summary)));
  });

  it('Visit with needs_action=true auto-creates linked Action, tracks completed_by, and returns activity_logs on visit detail', async () => {
    const vRes = await api.post('/api/outlet-activity/visits').send({
      branch_id: branch1Id,
      visit_date: '2026-11-30',
      purpose: 'Perbaikan/Maintenance',
      notes: 'Banner depan sobek',
      needs_action: true,
      action_task: 'Ganti banner baru di depan outlet',
      action_assigned_to: 'Tim GA',
      action_priority: 'High',
    });
    assert.equal(vRes.status, 201);
    assert.ok(vRes.body.id);
    assert.ok(vRes.body.action_item_id, 'Must auto-create linked action_item_id');

    const actionId = vRes.body.action_item_id;

    // Mark action done by Teknisi Andi
    const doneRes = await api.put(`/api/outlet-activity/action-items/${actionId}`).send({
      status: 'Done',
      completed_by: 'Teknisi Andi',
      completion_notes: 'Banner baru sudah terpasang rapi',
    });
    assert.equal(doneRes.status, 200);
    assert.match(doneRes.body.completed_by, /Teknisi Andi/);
    assert.match(doneRes.body.completed_by, /admin/);

    // Visit detail returns action_items + combined activity_logs
    const detail = await api.get(`/api/outlet-activity/visits/${vRes.body.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.needs_action, true);
    assert.equal(detail.body.data.action_items.length, 1);
    assert.equal(detail.body.data.action_items[0].status, 'Done');
    assert.match(detail.body.data.action_items[0].completed_by, /Teknisi Andi/);
    assert.ok(detail.body.data.activity_logs.some((l) => l.action_type === 'Selesai' && /Teknisi Andi/.test(l.summary)));
  });
});
