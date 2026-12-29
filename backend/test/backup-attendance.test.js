const { app, request, dbReady, login, authed } = require('./helpers');
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('Backup Attendance & Configurable Backup Rate Rules', () => {
  let api;
  let adminToken;
  let bandungBranchId;
  let cimahiBranchId;
  let regEmpId;
  let csEmpId;
  let replacedEmpId;

  before(async () => {
    await dbReady();
    adminToken = await login('admin', 'admin123');
    api = authed(adminToken);

    const b1 = await api.post('/api/branches').send({ code: 'BDG-BK1', name: 'Konter Bandung A', city: 'Bandung' });
    bandungBranchId = b1.body.data.id;
    const b2 = await api.post('/api/branches').send({ code: 'CMH-BK1', name: 'Konter Cimahi B', city: 'Cimahi' });
    cimahiBranchId = b2.body.data.id;

    const e1 = await api.post('/api/staff').send({
      name: 'Rudi Backup Reg',
      branch_id: bandungBranchId,
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 2500000,
    });
    regEmpId = e1.body.employeeId;

    const e2 = await api.post('/api/staff').send({
      name: 'Maya Backup CS',
      branch_id: cimahiBranchId,
      position: 'CS',
      employee_type: 'Staff',
      salary: 2500000,
    });
    csEmpId = e2.body.employeeId;

    const e3 = await api.post('/api/staff').send({
      name: 'Dian Digantikan',
      branch_id: cimahiBranchId,
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 2500000,
    });
    replacedEmpId = e3.body.employeeId;
  });

  it('seeds Bandung 100k and Cimahi 70k backup rate rules and supports adding/updating rules', async () => {
    const listRes = await api.get('/api/settings/backup-rates');
    assert.equal(listRes.status, 200);
    const bdg = listRes.body.data.find((r) => r.city === 'Bandung');
    const cmh = listRes.body.data.find((r) => r.city === 'Cimahi');
    assert.equal(bdg.amount_per_shift, 100000);
    assert.equal(cmh.amount_per_shift, 70000);

    // Add a branch-specific override rule effective 2026-06-01
    const addRes = await api.post('/api/settings/backup-rates').send({
      name: 'Override Cimahi B',
      branch_id: cimahiBranchId,
      amount_per_shift: 85000,
      effective_from: '2026-06-01',
    });
    assert.equal(addRes.status, 201);
    assert.equal(addRes.body.data.amount_per_shift, 85000);
  });

  it('allows morning shift at home branch + afternoon backup at Cimahi (70k) without overwriting, and CS Sore backup at Bandung (100k)', async () => {
    // 2026-05-10: regEmpId works Pagi at Bandung A, then Siang backup at Cimahi B (rate 70k because effective_from override is 2026-06-01)
    const own = await api.put(`/api/attendance/daily/${regEmpId}/2026-05-10`).send({
      shift: 'Pagi',
      check_in_time: '06:20',
    });
    assert.equal(own.status, 200);

    const bkp1 = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-05-10',
      shift: 'Siang',
      branch_id: cimahiBranchId,
      check_in_time: '14:20',
      replaced_employee_id: replacedEmpId,
      notes: 'Backup dari grup WA',
    });
    assert.equal(bkp1.status, 201);
    assert.equal(bkp1.body.data.rate_amount, 70000);
    assert.equal(bkp1.body.data.status, 'Hadir');

    // CS employee can backup Sore shift at Bandung A (100k)
    const bkpCs = await api.post('/api/attendance/backup').send({
      employee_id: csEmpId,
      date: '2026-05-10',
      shift: 'Sore',
      branch_id: bandungBranchId,
      check_in_time: '16:25',
    });
    assert.equal(bkpCs.status, 201);
    assert.equal(bkpCs.body.data.rate_amount, 100000);
    assert.equal(bkpCs.body.data.status, 'Hadir');

    // Daily query returns backup_sessions with replaced_status warning when replaced employee hasn't been filled
    const daily = await api.get('/api/attendance/daily?date=2026-05-10');
    assert.equal(daily.status, 200);
    const bSession = daily.body.backup_sessions.find((s) => s.employee_id === regEmpId);
    assert.ok(bSession);
    assert.equal(bSession.replaced_name, 'Dian Digantikan');
    assert.equal(bSession.replaced_status, 'Belum Absen');

    // Monthly summary shows effective_days = 1 (not 2) for Pagi + backup Siang on same day, plus backup_count = 1, backup_amount = 70000
    const monthly = await api.get('/api/attendance/monthly?period=2026-05');
    const rRow = monthly.body.data.find((r) => r.id === regEmpId);
    assert.equal(rRow.effective_days, 1);
    assert.equal(rRow.backup_count, 1);
    assert.equal(rRow.backup_amount, 70000);

    // Generate payroll for 2026-05 -> bonus_backup included in THP
    const gen = await api.post('/api/payroll/periods/2026-05/generate').send({});
    assert.equal(gen.status, 200);
    const entries = await api.get('/api/payroll/periods/2026-05/entries');
    const pReg = entries.body.data.find((e) => e.employee_id === regEmpId);
    const pCs = entries.body.data.find((e) => e.employee_id === csEmpId);
    assert.equal(pReg.bonus_backup, 70000);
    assert.equal(pReg.backup_shift_count, 1);
    assert.equal(pReg.take_home_pay, 2570000);
    assert.equal(pCs.bonus_backup, 100000);
    assert.equal(pCs.take_home_pay, 2600000);
  });

  it('applies branch-specific override rate when date >= effective_from', async () => {
    const bkpOverride = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-06-05',
      shift: 'Siang',
      branch_id: cimahiBranchId,
      check_in_time: '14:15',
    });
    assert.equal(bkpOverride.status, 201);
    assert.equal(bkpOverride.body.data.rate_amount, 85000);
  });

  it('allows same-branch partner backup on a different shift and rejects duplicate same-shift backup', async () => {
    const partnerRes = await api.post('/api/staff').send({
      name: 'Partner Bandung A',
      branch_id: bandungBranchId,
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 2500000,
    });
    const partnerId = partnerRes.body.employeeId;

    // regEmpId works Pagi at Bandung A, then backups partner on Siang at Bandung A
    await api.put(`/api/attendance/daily/${regEmpId}/2026-07-10`).send({
      shift: 'Pagi',
      check_in_time: '06:20',
    });

    // Same shift (Pagi) should be rejected
    const sameShift = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-07-10',
      shift: 'Pagi',
      branch_id: bandungBranchId,
      check_in_time: '06:25',
      replaced_employee_id: partnerId,
    });
    assert.equal(sameShift.status, 409);

    // Different shift (Siang) at the same branch succeeds
    const partnerBackup = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-07-10',
      shift: 'Siang',
      branch_id: bandungBranchId,
      check_in_time: '14:20',
      replaced_employee_id: partnerId,
      notes: 'Backup partner satu konter',
    });
    assert.equal(partnerBackup.status, 201);
    assert.equal(partnerBackup.body.data.rate_amount, 100000);

    const daily = await api.get('/api/attendance/daily?date=2026-07-10');
    const sess = daily.body.backup_sessions.find((s) => s.id === partnerBackup.body.data.id);
    assert.ok(sess);
    assert.equal(sess.home_branch_id, bandungBranchId);
    assert.equal(sess.branch_id, bandungBranchId);
    assert.equal(sess.replaced_name, 'Partner Bandung A');
  });

  it('Skema A: charge_replaced=1 deducts backup rate from replaced employee and avoids double absent deduction', async () => {
    const absEmp = await api.post('/api/staff').send({
      name: 'Karyawan Diganti Cimahi',
      employee_type: 'Frontliner',
      position: 'Kasir',
      branch_id: cimahiBranchId,
      salary: 2500000,
    });
    assert.equal(absEmp.status, 200);
    const absEmpId = absEmp.body.employeeId;

    // Mark replaced employee as Tidak Hadir on 2026-07-12 (would normally deduct 100k = 2.5M / 25)
    const absentRes = await api.put(`/api/attendance/daily/${absEmpId}/2026-07-12`).send({
      shift: 'Pagi',
      status: 'Tidak Hadir',
    });
    assert.equal(absentRes.status, 200);

    // Backup with charge_replaced=true at Cimahi (70k)
    const bkpRes = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-07-12',
      shift: 'Pagi',
      branch_id: cimahiBranchId,
      check_in_time: '06:25',
      replaced_employee_id: absEmpId,
      charge_replaced: true,
    });
    assert.equal(bkpRes.status, 201);
    assert.equal(bkpRes.body.data.charge_replaced, 1);
    const expectedRate = bkpRes.body.data.rate_amount;
    assert.equal(expectedRate, 85000);

    // Monthly summary: deduction_backup = 85000, deduction_absent = 0 (Skema A avoids double deduction)
    const summary = await api.get('/api/attendance/monthly?period=2026-07');
    assert.equal(summary.status, 200);
    const target = summary.body.data.find((r) => r.id === absEmpId);
    assert.ok(target);
    assert.equal(target.deduction_backup, expectedRate);
    assert.equal(target.deduction_absent, 0);

    // Generate payroll for 2026-07: deduction_backup = 85000, deduction_absent = 0
    const gen = await api.post('/api/payroll/periods/2026-07/generate').send({});
    assert.equal(gen.status, 200);
    const entriesRes = await api.get('/api/payroll/periods/2026-07/entries');
    assert.equal(entriesRes.status, 200);
    const entry = entriesRes.body.data.find((e) => e.employee_id === absEmpId);
    assert.ok(entry);
    assert.equal(entry.deduction_backup, expectedRate);
    assert.equal(entry.deduction_absent, 0);
    assert.equal(entry.take_home_pay, 2500000 - expectedRate);
  });

  it('outlet_cash backup rejects invalid payment_source, forces charge_replaced=0, and excludes from sumBackupPay & getBackupExtraDays', async () => {
    const { sumBackupPay, getBackupExtraDays } = require('../utils/backupRates');

    const bad = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-08-05',
      shift: 'Pagi',
      branch_id: cimahiBranchId,
      payment_source: 'invalid',
    });
    assert.equal(bad.status, 400);

    // outlet_cash with replaced_employee_id + charge_replaced=true must force charge_replaced=0
    const cashBkp = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-08-05',
      shift: 'Pagi',
      branch_id: cimahiBranchId,
      check_in_time: '06:20',
      replaced_employee_id: replacedEmpId,
      charge_replaced: true,
      payment_source: 'outlet_cash',
    });
    assert.equal(cashBkp.status, 201);
    assert.equal(cashBkp.body.data.payment_source, 'outlet_cash');
    assert.equal(cashBkp.body.data.charge_replaced, 0);

    // GET /api/attendance/daily includes payment_source on backup_sessions
    const daily = await api.get('/api/attendance/daily?date=2026-08-05');
    assert.equal(daily.status, 200);
    const sess = daily.body.backup_sessions.find((s) => s.id === cashBkp.body.data.id);
    assert.ok(sess);
    assert.equal(sess.payment_source, 'outlet_cash');

    // Add a regular payroll backup on 2026-08-06 (also no daily_attendance on 2026-08-05 or 2026-08-06)
    const payrollBkp = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-08-06',
      shift: 'Siang',
      branch_id: cimahiBranchId,
      check_in_time: '14:20',
    });
    assert.equal(payrollBkp.status, 201);
    assert.equal(payrollBkp.body.data.payment_source, 'payroll');

    const pay = await sumBackupPay(regEmpId, '2026-08-01', '2026-08-31');
    assert.equal(pay.shifts, 1);
    assert.equal(pay.total, 85000);

    const extraDays = await getBackupExtraDays(regEmpId, '2026-08-01', '2026-08-31');
    assert.equal(extraDays, 1);
  });

  it('GET /api/financial/outlet returns backup_outlet_cash reference without adding to total_beban', async () => {
    // Upsert manual operasional 500000 on Cimahi B for 2026-08
    const up = await api.put(`/api/financial/outlet/${cimahiBranchId}/2026-08`).send({
      penjualan: 2000000,
      operasional: 500000,
    });
    assert.equal(up.status, 200);

    const rep = await api.get('/api/financial/outlet?period=2026-08');
    assert.equal(rep.status, 200);
    const cmh = rep.body.data.find((r) => r.branch_id === cimahiBranchId);
    const bdg = rep.body.data.find((r) => r.branch_id === bandungBranchId);
    assert.ok(cmh);
    assert.ok(bdg);
    assert.deepEqual(cmh.backup_outlet_cash, { total: 85000, shifts: 1 });
    assert.equal(cmh.total_beban, cmh.gaji + cmh.sewa + cmh.operasional);
    assert.deepEqual(bdg.backup_outlet_cash, { total: 0, shifts: 0 });
  });

  it('warehouse report succeeds, toggleBackupCharge rejects outlet_cash, monthly & payroll exclude outlet_cash, and outlet report respects period range', async () => {
    // 1. Warehouse report smoke test (must not throw ReferenceError: startDate is not defined)
    const whBranch = await api.post('/api/branches').send({
      code: 'GDG-BK1',
      name: 'Gudang Backup Test',
      city: 'Bandung',
      location_type: 'Gudang',
    });
    assert.equal(whBranch.status, 200);
    const whRep = await api.get('/api/financial/warehouse?period=2026-08');
    assert.equal(whRep.status, 200);

    // 2. toggleBackupCharge on outlet_cash session must return 400
    const daily05 = await api.get('/api/attendance/daily?date=2026-08-05');
    const cashSess = daily05.body.backup_sessions.find(
      (s) => s.employee_id === regEmpId && s.payment_source === 'outlet_cash'
    );
    assert.ok(cashSess);
    const toggleRes = await request(app)
      .patch(`/api/attendance/backup/${cashSess.id}/charge`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ charge_replaced: true });
    assert.equal(toggleRes.status, 400);

    // 3. Monthly summary for 2026-08 excludes outlet_cash from backup_count, backup_amount, backup_extra_days
    const monthly = await api.get('/api/attendance/monthly?period=2026-08');
    assert.equal(monthly.status, 200);
    const regRow = monthly.body.data.find((r) => r.id === regEmpId);
    assert.ok(regRow);
    assert.equal(regRow.backup_count, 1);
    assert.equal(regRow.backup_amount, 85000);
    assert.equal(regRow.backup_extra_days, 1);

    // 4. Payroll generation for 2026-08 excludes outlet_cash from bonus_backup and backup_shift_count
    const gen = await api.post('/api/payroll/periods/2026-08/generate').send({});
    assert.equal(gen.status, 200);
    const entriesRes = await api.get('/api/payroll/periods/2026-08/entries');
    assert.equal(entriesRes.status, 200);
    const regEntry = entriesRes.body.data.find((e) => e.employee_id === regEmpId);
    assert.ok(regEntry);
    assert.equal(regEntry.backup_shift_count, 1);
    assert.equal(regEntry.bonus_backup, 85000);

    // 5. Out-of-period outlet_cash backup (2026-08-29 belongs to 2026-09) must not appear in 2026-08 outlet report
    const nextPeriodBkp = await api.post('/api/attendance/backup').send({
      employee_id: regEmpId,
      date: '2026-08-29',
      shift: 'Pagi',
      branch_id: cimahiBranchId,
      payment_source: 'outlet_cash',
    });
    assert.equal(nextPeriodBkp.status, 201);
    const rep08 = await api.get('/api/financial/outlet?period=2026-08');
    assert.equal(rep08.status, 200);
    const cmh08 = rep08.body.data.find((r) => r.branch_id === cimahiBranchId);
    assert.deepEqual(cmh08.backup_outlet_cash, { total: 85000, shifts: 1 });
  });
});
