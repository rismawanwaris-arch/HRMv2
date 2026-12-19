const { dbReady, login, authed } = require('./helpers');
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('CS 3-Shift Automatic Attendance Rules', () => {
  let api;
  let csBranchId;
  let regBranchId;
  let csByPosId;
  let csByBranchId;
  let regularEmpId;

  before(async () => {
    await dbReady();
    const token = await login('admin', 'admin123');
    api = authed(token);

    const bCs = await api.post('/api/branches').send({ code: 'CS-TEST', name: 'CS', city: 'Bandung' });
    const bReg = await api.post('/api/branches').send({ code: 'REG-TEST', name: 'Outlet Reguler', city: 'Bandung' });
    csBranchId = bCs.body.data.id;
    regBranchId = bReg.body.data.id;

    // 1. CS by position (even in regular branch)
    const e1 = await api.post('/api/staff').send({
      name: 'Indri CS Position',
      branch_id: regBranchId,
      position: 'CS',
      employee_type: 'Frontliner',
      salary: 3000000,
    });
    csByPosId = e1.body.employeeId;

    // 2. CS by branch ('CS')
    const e2 = await api.post('/api/staff').send({
      name: 'Nanda CS Branch',
      branch_id: csBranchId,
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 3000000,
    });
    csByBranchId = e2.body.employeeId;

    // 3. Regular non-CS employee
    const e3 = await api.post('/api/staff').send({
      name: 'Budi Reguler',
      branch_id: regBranchId,
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 3000000,
    });
    regularEmpId = e3.body.employeeId;
  });

  it('GET /api/attendance/daily flags is_cs=true only for CS employees and exposes cs_cutoffs', async () => {
    const res = await api.get('/api/attendance/daily?date=2026-12-01');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.cs_cutoffs, { pagi: '06:30', siang: '11:30', sore: '16:30' });

    const rCsPos = res.body.data.find((e) => e.id === csByPosId);
    const rCsBranch = res.body.data.find((e) => e.id === csByBranchId);
    const rReg = res.body.data.find((e) => e.id === regularEmpId);

    assert.equal(rCsPos.is_cs, true);
    assert.equal(rCsBranch.is_cs, true);
    assert.equal(rReg.is_cs, false);
  });

  it('CS employees use 3-shift cutoffs (06:30, 11:30, 16:30) while regular employees stay on 2-shift cutoffs (06:30, 14:30)', async () => {
    // CS Siang at 11:30 -> Hadir; 11:31 -> Telat
    const csSiangOk = await api.put(`/api/attendance/daily/${csByPosId}/2026-12-01`).send({
      shift: 'Siang',
      check_in_time: '11:30',
    });
    assert.equal(csSiangOk.status, 200);
    assert.equal(csSiangOk.body.data.status, 'Hadir');
    assert.equal(csSiangOk.body.data.is_late, 0);

    const csSiangLate = await api.put(`/api/attendance/daily/${csByPosId}/2026-12-02`).send({
      shift: 'Siang',
      check_in_time: '11:31',
    });
    assert.equal(csSiangLate.status, 200);
    assert.equal(csSiangLate.body.data.status, 'Telat');
    assert.equal(csSiangLate.body.data.is_late, 1);

    // CS Sore at 16:30 -> Hadir; 16:35 -> Telat
    const csSoreOk = await api.put(`/api/attendance/daily/${csByBranchId}/2026-12-01`).send({
      shift: 'Sore',
      check_in_time: '16:30',
    });
    assert.equal(csSoreOk.status, 200);
    assert.equal(csSoreOk.body.data.shift, 'Sore');
    assert.equal(csSoreOk.body.data.status, 'Hadir');

    const csSoreLate = await api.put(`/api/attendance/daily/${csByBranchId}/2026-12-02`).send({
      shift: 'Sore',
      check_in_time: '16:35',
    });
    assert.equal(csSoreLate.status, 200);
    assert.equal(csSoreLate.body.data.shift, 'Sore');
    assert.equal(csSoreLate.body.data.status, 'Telat');

    // Regular employee Siang at 14:00 -> still Hadir (regular Siang cutoff is 14:30!)
    const regSiangOk = await api.put(`/api/attendance/daily/${regularEmpId}/2026-12-01`).send({
      shift: 'Siang',
      check_in_time: '14:00',
    });
    assert.equal(regSiangOk.status, 200);
    assert.equal(regSiangOk.body.data.status, 'Hadir');
    assert.equal(regSiangOk.body.data.is_late, 0);

    // Mobile check-in for CS supports 'Sore' shift
    const mobSore = await api.post('/api/mobile/attendance/checkin').send({
      employee_id: csByPosId,
      shift: 'Sore',
      date: '2026-12-03',
      check_in_time: '16:25',
    });
    assert.equal(mobSore.status, 200);
    assert.equal(mobSore.body.data.shift, 'Sore');
    assert.equal(mobSore.body.data.status, 'Hadir');
  });

  it('PUT /api/settings allows customizing CS 3-shift hours and updates attendance & mobile cutoffs dynamically', async () => {
    const upd = await api.put('/api/settings').send({
      cs_shift_pagi_start: '07:00',
      cs_shift_pagi_end: '12:30',
      cs_shift_siang_start: '12:00',
      cs_shift_siang_end: '17:30',
      cs_shift_sore_start: '17:00',
      cs_shift_sore_end: '22:30',
    });
    assert.equal(upd.status, 200);

    const daily = await api.get('/api/attendance/daily?date=2026-12-04');
    assert.equal(daily.status, 200);
    assert.deepEqual(daily.body.cs_cutoffs, { pagi: '07:00', siang: '12:00', sore: '17:00' });
    assert.equal(daily.body.cs_schedules.Sore.end, '22:30');

    // Now CS Siang at 11:55 is Hadir (new cutoff 12:00!)
    const csOk = await api.put(`/api/attendance/daily/${csByPosId}/2026-12-04`).send({
      shift: 'Siang',
      check_in_time: '11:55',
    });
    assert.equal(csOk.status, 200);
    assert.equal(csOk.body.data.status, 'Hadir');

    // Mobile master-data also reflects custom CS schedule
    const md = await api.get('/api/mobile/master-data');
    assert.equal(md.status, 200);
    assert.deepEqual(md.body.data.cs_shift_cutoffs, { pagi: '07:00', siang: '12:00', sore: '17:00' });

    // Restore defaults
    await api.put('/api/settings').send({
      cs_shift_pagi_start: '06:30',
      cs_shift_pagi_end: '12:00',
      cs_shift_siang_start: '11:30',
      cs_shift_siang_end: '17:00',
      cs_shift_sore_start: '16:30',
      cs_shift_sore_end: '22:00',
    });
  });
});
