const { dbReady, login, authed } = require('./helpers');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const attendanceSync = require('../utils/attendanceSync');

describe('Sunday & Special Date Custom Work Schedules', () => {
  let api;
  let branchId;
  let csEmpId;
  let regEmpId;

  before(async () => {
    await dbReady();
    const token = await login('admin', 'admin123');
    api = authed(token);

    const b = await api.post('/api/branches').send({ code: 'SPC-01', name: 'Outlet Spesial', city: 'Bandung' });
    branchId = b.body.data.id;

    const eReg = await api.post('/api/staff').send({
      name: 'Andi Reguler',
      branch_id: branchId,
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 3000000,
    });
    regEmpId = eReg.body.employeeId;

    const eCs = await api.post('/api/staff').send({
      name: 'Siti CS',
      branch_id: branchId,
      position: 'CS',
      employee_type: 'Staff',
      salary: 3000000,
    });
    csEmpId = eCs.body.employeeId;
  });

  after(async () => {
    await api.put('/api/settings').send({ sunday_shift_enabled: '0', sunday_shift_scope: 'all', sunday_shift_month: '' });
  });

  it('Sunday custom schedule applies only on Sundays and respects regular vs CS cutoffs', async () => {
    // Enable Sunday schedule: Regular Pagi 08:00, CS Pagi 07:30
    const upd = await api.put('/api/settings').send({
      sunday_shift_enabled: '1',
      sunday_shift_scope: 'all',
      sunday_shift_pagi_cutoff: '08:00',
      sunday_shift_siang_cutoff: '15:00',
      sunday_cs_pagi_start: '07:30',
      sunday_cs_pagi_end: '12:30',
    });
    assert.equal(upd.status, 200);

    // 2026-12-20 is a Sunday; 2026-12-21 is a Monday
    const sunDaily = await api.get('/api/attendance/daily?date=2026-12-20');
    assert.equal(sunDaily.status, 200);
    assert.equal(sunDaily.body.schedule_info.type, 'sunday');
    assert.equal(sunDaily.body.cutoffs.pagi, '08:00');
    assert.equal(sunDaily.body.cs_cutoffs.pagi, '07:30');

    // Regular at 07:45 on Sunday -> Hadir (cutoff 08:00)
    const regSun = await api.put(`/api/attendance/daily/${regEmpId}/2026-12-20`).send({ shift: 'Pagi', check_in_time: '07:45' });
    assert.equal(regSun.status, 200);
    assert.equal(regSun.body.data.status, 'Hadir');

    // CS at 07:45 on Sunday -> Telat (CS Sunday cutoff 07:30)
    const csSun = await api.put(`/api/attendance/daily/${csEmpId}/2026-12-20`).send({ shift: 'Pagi', check_in_time: '07:45' });
    assert.equal(csSun.status, 200);
    assert.equal(csSun.body.data.status, 'Telat');

    // Monday 2026-12-21 uses normal schedule (Regular Pagi cutoff 06:30) -> 07:45 is Telat
    const monDaily = await api.get('/api/attendance/daily?date=2026-12-21');
    assert.equal(monDaily.body.schedule_info.type, 'normal');
    const regMon = await api.put(`/api/attendance/daily/${regEmpId}/2026-12-21`).send({ shift: 'Pagi', check_in_time: '07:45' });
    assert.equal(regMon.body.data.status, 'Telat');
  });

  it('Special date (e.g. Lebaran) overrides Sunday schedule and supports is_free_late & monthly filtering', async () => {
    // 2026-12-27 is a Sunday — add Special Date overriding Sunday with custom cutoff 09:00
    const sp1 = await api.post('/api/settings/special-schedules').send({
      date: '2026-12-27',
      name: 'Hari Raya Khusus',
      target_group: 'all',
      is_free_late: false,
      shift_pagi_cutoff: '09:00',
      cs_shift_pagi_start: '09:00',
      cs_shift_pagi_end: '14:00',
      notes: 'Buka lebih siang',
    });
    assert.equal(sp1.status, 201);

    const listDec = await api.get('/api/settings/special-schedules?month=2026-12');
    assert.equal(listDec.status, 200);
    assert.ok(listDec.body.data.some((s) => s.date === '2026-12-27'));

    const d27 = await api.get('/api/attendance/daily?date=2026-12-27');
    assert.equal(d27.body.schedule_info.type, 'special');
    assert.equal(d27.body.cutoffs.pagi, '09:00');

    // Regular at 08:50 -> Hadir (overrides Sunday 08:00!)
    const regSp = await api.put(`/api/attendance/daily/${regEmpId}/2026-12-27`).send({ shift: 'Pagi', check_in_time: '08:50' });
    assert.equal(regSp.body.data.status, 'Hadir');

    // Update special date to is_free_late=true -> even 11:00 is Hadir!
    const updSp = await api.put(`/api/settings/special-schedules/${sp1.body.data.id}`).send({ is_free_late: true });
    assert.equal(updSp.status, 200);

    const regFree = await api.put(`/api/attendance/daily/${regEmpId}/2026-12-27`).send({ shift: 'Pagi', check_in_time: '11:00' });
    assert.equal(regFree.body.data.status, 'Hadir');
    assert.equal(regFree.body.data.is_late, 0);

    // Delete special schedule
    const delSp = await api.delete(`/api/settings/special-schedules/${sp1.body.data.id}`);
    assert.equal(delSp.status, 200);
  });

  it('GET /api/attendance/daily and /monthly filter employees by branch city (Bandung vs Cimahi)', async () => {
    const bCimahi = await api.post('/api/branches').send({ code: 'CMH-01', name: 'Outlet Cimahi Test', city: 'Cimahi' });
    const eCimahi = await api.post('/api/staff').send({
      name: 'Rina Cimahi',
      branch_id: bCimahi.body.data.id,
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 3000000,
    });
    const cimahiId = eCimahi.body.employeeId;

    const dailyCimahi = await api.get('/api/attendance/daily?date=2026-12-23&city=Cimahi');
    assert.equal(dailyCimahi.status, 200);
    assert.ok(dailyCimahi.body.data.some((r) => r.id === cimahiId));
    assert.ok(!dailyCimahi.body.data.some((r) => r.id === regEmpId));

    const dailyBandung = await api.get('/api/attendance/daily?date=2026-12-23&city=Bandung');
    assert.equal(dailyBandung.status, 200);
    assert.ok(dailyBandung.body.data.some((r) => r.id === regEmpId));
    assert.ok(!dailyBandung.body.data.some((r) => r.id === cimahiId));

    const monthlyCimahi = await api.get('/api/attendance/monthly?period=2026-12&city=Cimahi');
    assert.equal(monthlyCimahi.status, 200);
    assert.ok(monthlyCimahi.body.data.some((r) => r.id === cimahiId));
    assert.ok(!monthlyCimahi.body.data.some((r) => r.id === regEmpId));
  });

  it('PUT /api/attendance/daily supports Libur status without absent deduction and counts days_libur in monthly summary', async () => {
    const saveLibur = await api
      .put(`/api/attendance/daily/${regEmpId}/2026-04-12`)
      .send({ shift: 'Pagi', check_in_time: '', status: 'Libur', notes: 'Jadwal libur mingguan' });
    assert.equal(saveLibur.status, 200);
    assert.equal(saveLibur.body.data.status, 'Libur');
    assert.equal(saveLibur.body.data.is_late, 0);

    const monthly = await api.get('/api/attendance/monthly?period=2026-04');
    assert.equal(monthly.status, 200);
    const empRow = monthly.body.data.find((r) => r.id === regEmpId);
    assert.ok(empRow);
    assert.equal(empRow.days_libur, 1);
    assert.equal(empRow.days_tidak_hadir, 0);
    assert.equal(empRow.deduction_absent, 0);
  });

  it('Fullday shift counts as 2 effective days and mid-period Resign employees get prorated daily salary without allowance/bonus', async () => {
    // Create a dedicated employee with salary 2,900,000 and allowance 300,000
    // Period 2026-03 runs 2026-02-28 .. 2026-03-28 (29 days total)
    const createRes = await api.post('/api/staff').send({
      name: 'Budi Resign Prorata',
      branch_id: branchId,
      position: 'Frontliner',
      employee_type: 'Frontliner',
      salary: 2900000,
      allowance: 300000,
    });
    assert.equal(createRes.status, 200);
    const empId = createRes.body.employeeId;

    // 10 normal Hadir days + 2 Fullday days (= 4 effective days) + 1 Libur day (= 0) + 1 Cuti day (= 1) => total 15 effective days
    for (let d = 1; d <= 10; d++) {
      const dateStr = `2026-03-${String(d).padStart(2, '0')}`;
      const r = await api.put(`/api/attendance/daily/${empId}/${dateStr}`).send({
        shift: 'Pagi',
        check_in_time: '06:20',
      });
      assert.equal(r.status, 200);
    }
    for (const d of [11, 12]) {
      const dateStr = `2026-03-${String(d).padStart(2, '0')}`;
      const r = await api.put(`/api/attendance/daily/${empId}/${dateStr}`).send({
        shift: 'Fullday',
        check_in_time: '06:25',
      });
      assert.equal(r.status, 200);
      assert.equal(r.body.data.status, 'Hadir');
    }
    await api.put(`/api/attendance/daily/${empId}/2026-03-13`).send({ shift: 'Pagi', check_in_time: '', status: 'Libur' });
    await api.put(`/api/attendance/daily/${empId}/2026-03-14`).send({ shift: 'Pagi', check_in_time: '', status: 'Cuti' });

    // Mark employee as Resign on 2026-03-15 (mid-period of 2026-03)
    const resignRes = await api.put(`/api/staff/${empId}/status`).send({
      status: 'Resign',
      resign_date: '2026-03-15',
      resign_reason: 'Mengundurkan Diri',
    });
    assert.equal(resignRes.status, 200);

    // Check daily attendance after resign date excludes resigned employee, while on/before resign date includes them
    const dailyAfter = await api.get('/api/attendance/daily?date=2026-03-16');
    assert.ok(!dailyAfter.body.data.some((r) => r.id === empId));
    const dailyBefore = await api.get('/api/attendance/daily?date=2026-03-15');
    assert.ok(dailyBefore.body.data.some((r) => r.id === empId));

    // Check monthly summary includes resigned employee with days_fullday=2, days_libur=1, effective_days=15
    const monthly = await api.get('/api/attendance/monthly?period=2026-03');
    const mRow = monthly.body.data.find((r) => r.id === empId);
    assert.ok(mRow);
    assert.equal(mRow.days_fullday, 2);
    assert.equal(mRow.days_libur, 1);
    assert.equal(mRow.effective_days, 15);
    assert.equal(mRow.employee_status, 'Resign');

    // Generate payroll for 2026-03: 2,900,000 / 29 * 15 = 1,500,000; allowance = 0; deduction_absent = 0
    const genRes = await api.post('/api/payroll/periods/2026-03/generate').send({});
    assert.equal(genRes.status, 200);

    const entriesRes = await api.get('/api/payroll/periods/2026-03/entries');
    const pRow = entriesRes.body.data.find((r) => r.employee_id === empId);
    assert.ok(pRow);
    assert.equal(pRow.salary, 1500000);
    assert.equal(pRow.allowance, 0);
    assert.equal(pRow.deduction_absent, 0);
    assert.equal(pRow.take_home_pay, 1500000);
    assert.equal(pRow.employee_status, 'Resign');
  });

  it('Staff non-CS follows 08:00-16:00 on weekdays and 09:00-16:00 on Saturday', async () => {
    const staffEmp = { employee_type: 'Staff', position: 'Admin' };
    assert.equal(attendanceSync.isCsEmployee(staffEmp), false);
    assert.equal(attendanceSync.isStaffEmployee(staffEmp), true);

    const settings = {};
    // 2026-12-22 is a Tuesday (weekday)
    const weekdaySched = await attendanceSync.resolveEffectiveSchedule('2026-12-22', settings);
    assert.equal(weekdaySched.staff.start, '08:00');
    assert.equal(weekdaySched.staff.end, '16:00');
    assert.equal(weekdaySched.staff.cutoff, '08:00');

    assert.deepEqual(
      attendanceSync.computeStatus('Pagi', '08:00', settings, false, weekdaySched, true),
      { status: 'Hadir', is_late: 0 }
    );
    assert.deepEqual(
      attendanceSync.computeStatus('Pagi', '08:10', settings, false, weekdaySched, true),
      { status: 'Telat', is_late: 1 }
    );

    // 2026-12-26 is a Saturday
    const satSched = await attendanceSync.resolveEffectiveSchedule('2026-12-26', settings);
    assert.equal(satSched.staff.start, '09:00');
    assert.equal(satSched.staff.end, '16:00');
    assert.equal(satSched.staff.cutoff, '09:00');

    assert.deepEqual(
      attendanceSync.computeStatus('Pagi', '08:50', settings, false, satSched, true),
      { status: 'Hadir', is_late: 0 }
    );
    assert.deepEqual(
      attendanceSync.computeStatus('Pagi', '09:05', settings, false, satSched, true),
      { status: 'Telat', is_late: 1 }
    );
  });

  it('CS employee with employee_type Staff and position CS is not detected as Staff and follows CS cutoffs', async () => {
    const csWithStaffType = { employee_type: 'Staff', position: 'CS' };
    assert.equal(attendanceSync.isCsEmployee(csWithStaffType), true);
    assert.equal(attendanceSync.isStaffEmployee(csWithStaffType), false);

    const settings = {};
    // 2026-12-26 is Saturday: Staff cutoff is 09:00, but CS Pagi cutoff is 06:30
    const satSched = await attendanceSync.resolveEffectiveSchedule('2026-12-26', settings);
    assert.deepEqual(
      attendanceSync.computeStatus('Pagi', '08:00', settings, true, satSched, false),
      { status: 'Telat', is_late: 1 }
    );
    assert.deepEqual(
      attendanceSync.computeStatus('Pagi', '06:30', settings, true, satSched, false),
      { status: 'Hadir', is_late: 0 }
    );
  });

  it('POST /api/settings/special-schedules supports target_group staff with staff_shift_start/end and rejects invalid time format', async () => {
    const invalidRes = await api.post('/api/settings/special-schedules').send({
      date: '2026-12-28',
      name: 'Invalid Time Test',
      target_group: 'staff',
      staff_shift_start: '25:99-bad',
      staff_shift_end: '16:00',
    });
    assert.equal(invalidRes.status, 400);

    const spRes = await api.post('/api/settings/special-schedules').send({
      date: '2026-12-28',
      name: 'Rapat Akhir Tahun Staff',
      target_group: 'staff',
      staff_shift_start: '10:00',
      staff_shift_end: '16:00',
    });
    assert.equal(spRes.status, 201);
    assert.equal(spRes.body.data.target_group, 'staff');
    assert.equal(spRes.body.data.staff_shift_start, '10:00');
    assert.equal(spRes.body.data.staff_shift_end, '16:00');

    const sched = await attendanceSync.resolveEffectiveSchedule('2026-12-28', {});
    assert.equal(sched.type, 'special');
    assert.equal(sched.target_group, 'staff');
    assert.equal(sched.staff.start, '10:00');
    assert.equal(sched.staff.end, '16:00');
    assert.equal(sched.staff.cutoff, '10:00');

    assert.deepEqual(
      attendanceSync.computeStatus('Pagi', '09:45', {}, false, sched, true),
      { status: 'Hadir', is_late: 0 }
    );
    assert.deepEqual(
      attendanceSync.computeStatus('Pagi', '10:05', {}, false, sched, true),
      { status: 'Telat', is_late: 1 }
    );

    const delRes = await api.delete(`/api/settings/special-schedules/${spRes.body.data.id}`);
    assert.equal(delRes.status, 200);
  });

  it('PUT /api/settings persists staff schedule settings', async () => {
    const payload = {
      staff_shift_start: '08:30',
      staff_shift_end: '16:30',
      staff_saturday_enabled: '1',
      staff_saturday_start: '09:15',
      staff_saturday_end: '15:30',
      sunday_staff_start: '10:00',
      sunday_staff_end: '17:00',
    };
    const putRes = await api.put('/api/settings').send(payload);
    assert.equal(putRes.status, 200);

    const getRes = await api.get('/api/settings');
    assert.equal(getRes.status, 200);
    for (const [k, v] of Object.entries(payload)) {
      assert.equal(getRes.body.data[k], v);
    }

    // Restore defaults
    await api.put('/api/settings').send({
      staff_shift_start: '08:00',
      staff_shift_end: '16:00',
      staff_saturday_enabled: '1',
      staff_saturday_start: '09:00',
      staff_saturday_end: '16:00',
      sunday_staff_start: '08:00',
      sunday_staff_end: '16:00',
    });
  });

  it('GET /api/attendance/daily, /monthly, upsertDaily, and /api/mobile/* expose Staff schedule and apply Staff cutoffs', async () => {
    const eStaff = await api.post('/api/staff').send({
      name: 'Dian Admin Staff',
      branch_id: branchId,
      position: 'Admin',
      employee_type: 'Staff',
      salary: 4000000,
    });
    assert.equal(eStaff.status, 200);
    const staffEmpId = eStaff.body.employeeId;

    // 2026-12-22 is Tuesday (weekday: 08:00-16:00)
    const dailyTue = await api.get('/api/attendance/daily?date=2026-12-22');
    assert.equal(dailyTue.status, 200);
    assert.deepEqual(dailyTue.body.staff_schedule, {
      start: '08:00',
      end: '16:00',
      cutoff: '08:00',
    });

    const staffRow = dailyTue.body.data.find((r) => r.id === staffEmpId);
    const csRow = dailyTue.body.data.find((r) => r.id === csEmpId);
    const regRow = dailyTue.body.data.find((r) => r.id === regEmpId);
    assert.equal(staffRow.is_staff, true);
    assert.equal(staffRow.is_cs, false);
    assert.equal(csRow.is_staff, false);
    assert.equal(csRow.is_cs, true);
    assert.equal(regRow.is_staff, false);

    // 2026-12-26 is Saturday (Staff Saturday: 09:00-16:00)
    const dailySat = await api.get('/api/attendance/daily?date=2026-12-26');
    assert.equal(dailySat.status, 200);
    assert.deepEqual(dailySat.body.staff_schedule, {
      start: '09:00',
      end: '16:00',
      cutoff: '09:00',
    });

    // Staff check-in at 08:45 on Saturday -> Hadir (cutoff 09:00)
    const staffSatOk = await api.put(`/api/attendance/daily/${staffEmpId}/2026-12-26`).send({
      shift: 'Pagi',
      check_in_time: '08:45',
    });
    assert.equal(staffSatOk.status, 200);
    assert.equal(staffSatOk.body.data.status, 'Hadir');
    assert.equal(staffSatOk.body.data.is_late, 0);

    // Mobile check-in for Staff at 08:10 on Tuesday -> Telat (weekday cutoff 08:00)
    const mobStaffLate = await api.post('/api/mobile/attendance/checkin').send({
      employee_id: staffEmpId,
      shift: 'Pagi',
      date: '2026-12-22',
      check_in_time: '08:10',
    });
    assert.equal(mobStaffLate.status, 200);
    assert.equal(mobStaffLate.body.data.status, 'Telat');
    assert.equal(mobStaffLate.body.data.is_late, 1);

    // Monthly summary includes is_staff on rows
    const monthly = await api.get('/api/attendance/monthly?period=2026-12');
    assert.equal(monthly.status, 200);
    const mStaff = monthly.body.data.find((r) => r.id === staffEmpId);
    const mCs = monthly.body.data.find((r) => r.id === csEmpId);
    assert.equal(mStaff.is_staff, true);
    assert.equal(mCs.is_staff, false);

    // Mobile master-data returns staff_shift_schedule without breaking shift_cutoffs or cs_shift_cutoffs
    const md = await api.get('/api/mobile/master-data');
    assert.equal(md.status, 200);
    assert.ok(md.body.data.shift_cutoffs);
    assert.ok(md.body.data.shift_cutoffs.pagi);
    assert.ok(md.body.data.cs_shift_cutoffs);
    assert.ok(md.body.data.cs_shift_cutoffs.pagi);
    assert.ok(md.body.data.staff_shift_schedule);
    assert.ok(md.body.data.staff_shift_schedule.start);
    assert.ok(md.body.data.staff_shift_schedule.end);
    assert.ok(md.body.data.staff_shift_schedule.cutoff);
  });

  it('Review Focus fixes: CS-only Special Date on Saturday preserves Staff 09:00, PUT special-schedules validates staff time, daily-detail returns staff_schedule & effective_cutoff, Staff shift & backup overlap', async () => {
    const eStaff2 = await api.post('/api/staff').send({
      name: 'Rina Staff Ops',
      branch_id: branchId,
      position: 'Operasional',
      employee_type: 'Staff',
      salary: 4000000,
    });
    assert.equal(eStaff2.status, 200);
    const staff2Id = eStaff2.body.employeeId;

    // 1. CS-only Special Date on Saturday 2026-12-26 must NOT drop Staff Saturday 09:00 cutoff
    const csSatSpecial = await api.post('/api/settings/special-schedules').send({
      date: '2026-12-26',
      name: 'CS Special Sabtu',
      target_group: 'cs',
      cs_shift_pagi_start: '09:30',
      cs_shift_pagi_end: '14:00',
    });
    assert.equal(csSatSpecial.status, 201);
    const specId = csSatSpecial.body.data.id;

    try {
      const satStaffRes = await api.put(`/api/attendance/daily/${staff2Id}/2026-12-26`).send({
        shift: 'Staff',
        check_in_time: '08:45',
      });
      assert.equal(satStaffRes.status, 200);
      assert.equal(satStaffRes.body.data.status, 'Hadir');
      assert.equal(satStaffRes.body.data.is_late, 0);

      // PUT /api/settings/special-schedules/:id rejects invalid staff_shift_start
      const badPut = await api.put(`/api/settings/special-schedules/${specId}`).send({
        staff_shift_start: '25:99',
      });
      assert.equal(badPut.status, 400);
    } finally {
      await api.delete(`/api/settings/special-schedules/${specId}`);
    }

    // 2. Mobile check-in for Staff accepts shift='Staff' without coercing to 'Pagi'
    const mobStaffShift = await api.post('/api/mobile/attendance/checkin').send({
      employee_id: staff2Id,
      shift: 'Staff',
      date: '2026-12-23',
      check_in_time: '08:15',
    });
    assert.equal(mobStaffShift.status, 200);
    assert.equal(mobStaffShift.body.data.shift, 'Staff');
    assert.equal(mobStaffShift.body.data.status, 'Telat');

    // 3. Staff working shift='Staff' (08:00-16:00) on 2026-12-23 cannot double-book Pagi backup same day
    const b2 = await api.post('/api/branches').send({ code: 'BDG-STF2', name: 'Konter Bandung Staff2', city: 'Bandung' });
    const otherBranchId = b2.body.data.id;
    const overlapBkp = await api.post('/api/attendance/backup').send({
      employee_id: staff2Id,
      date: '2026-12-23',
      shift: 'Pagi',
      branch_id: otherBranchId,
    });
    assert.equal(overlapBkp.status, 409);

    // 4. GET /api/attendance/daily-detail/:employeeId returns staff_schedule and per-date effective_cutoff
    const detail = await api.get(`/api/attendance/daily-detail/${staff2Id}?period=2026-12`);
    assert.equal(detail.status, 200);
    assert.ok(detail.body.staff_schedule);
    const satRow = detail.body.data.find((d) => d.date === '2026-12-26');
    assert.ok(satRow);
    assert.equal(satRow.effective_cutoff, '09:00');
  });
});
