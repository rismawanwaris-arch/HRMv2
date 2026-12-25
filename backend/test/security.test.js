const { app, request, dbReady, login, authed } = require('./helpers');
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

function getLocalTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

describe('Security Hardening & Regression Suite', () => {
  let masterToken;
  let masterClient;
  let staffToken;
  let staffClient;
  let branchId;
  let employeeId;

  before(async () => {
    await dbReady();
    masterToken = await login('admin', 'admin123');
    masterClient = authed(masterToken);

    const branchRes = await masterClient.post('/api/branches').send({
      code: 'SEC-01',
      name: 'Cabang Security Test',
      city: 'Bandung',
      latitude: -6.2,
      longitude: 106.816666,
      geofence_radius_m: 200,
    });
    assert.equal(branchRes.status, 200);
    branchId = branchRes.body.data.id;

    const empRes = await masterClient.post('/api/staff').send({
      name: 'Karyawan Security QA',
      branch_id: branchId,
      employee_type: 'Frontliner',
      salary: 3200000,
    });
    assert.equal(empRes.status, 200);
    employeeId = empRes.body.employeeId;

    const staffUsername = 'sec_staff_' + Date.now();
    const createStaff = await masterClient.post('/api/admins').send({
      username: staffUsername,
      password: 'Password123!',
      role: 'staff',
    });
    assert.equal(createStaff.status, 200);

    const staffLogin = await request(app)
      .post('/api/mobile/login')
      .send({ username: staffUsername, password: 'Password123!' });
    assert.equal(staffLogin.status, 200);
    assert.ok(staffLogin.body.expires_in > 0);
    assert.ok(staffLogin.body.expires_at);
    staffToken = staffLogin.body.token;
    staffClient = authed(staffToken);
  });

  it('SEC-01: /docs static endpoint requires master authentication', async () => {
    const noAuth = await request(app).get('/docs/FLUTTER_API_INTEGRATION_GUIDE.md');
    assert.equal(noAuth.status, 401);

    const staffDocs = await staffClient.get('/docs/FLUTTER_API_INTEGRATION_GUIDE.md');
    assert.equal(staffDocs.status, 403);

    const masterDocs = await masterClient.get('/docs/FLUTTER_API_INTEGRATION_GUIDE.md');
    assert.equal(masterDocs.status, 200);
  });

  it('SEC-02: ?token= query param is rejected on JSON APIs, allowed only on media/download GETs, and /api sets Cache-Control: no-store', async () => {
    const empQueryRes = await request(app).get(`/api/employees?token=${encodeURIComponent(masterToken)}`);
    assert.equal(empQueryRes.status, 401);
    assert.equal(empQueryRes.body.code, 'TOKEN_MISSING');
    assert.match(empQueryRes.headers['cache-control'] || '', /no-store/);
    assert.equal(empQueryRes.headers['referrer-policy'], 'no-referrer');

    const mdQueryRes = await request(app).get(`/api/mobile/master-data?token=${encodeURIComponent(masterToken)}`);
    assert.equal(mdQueryRes.status, 401);
    assert.equal(mdQueryRes.body.code, 'TOKEN_MISSING');

    // Allowed binary photo route accepts ?token= (passes auth -> reaches handler -> 404 nonexistent file)
    const photoQueryRes = await request(app).get(`/api/mobile/photos/nonexistent.jpg?token=${encodeURIComponent(masterToken)}`);
    assert.equal(photoQueryRes.status, 404);
  });

  it('SEC-03: mobile logout, password change, and master session revocation invalidate active tokens immediately', async () => {
    const tempUser = 'sec_rev_' + Date.now();
    const createRes = await masterClient.post('/api/admins').send({
      username: tempUser,
      password: 'Password123!',
      role: 'staff',
    });
    assert.equal(createRes.status, 200);
    const tempUserId = createRes.body.data.id;

    // 1. Mobile logout revokes token
    const login1 = await request(app).post('/api/mobile/login').send({ username: tempUser, password: 'Password123!' });
    assert.equal(login1.status, 200);
    const t1 = login1.body.token;
    assert.equal((await authed(t1).get('/api/mobile/me')).status, 200);

    const logoutRes = await authed(t1).post('/api/mobile/logout').send({});
    assert.equal(logoutRes.status, 200);

    const afterLogout = await authed(t1).get('/api/mobile/me');
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.body.code, 'SESSION_REVOKED');

    // 2. Password change revokes token issued before password change
    const login2 = await request(app).post('/api/mobile/login').send({ username: tempUser, password: 'Password123!' });
    assert.equal(login2.status, 200);
    const t2 = login2.body.token;

    const chgRes = await authed(t2).post('/api/change-password').send({
      oldPassword: 'Password123!',
      newPassword: 'NewPassword456!',
    });
    assert.equal(chgRes.status, 200);

    const afterChg = await authed(t2).get('/api/mobile/me');
    assert.equal(afterChg.status, 401);
    assert.equal(afterChg.body.code, 'SESSION_REVOKED');

    // 3. Master admin revoke-sessions revokes target user's mobile session; staff cannot call revoke-sessions
    const login3 = await request(app).post('/api/mobile/login').send({ username: tempUser, password: 'NewPassword456!' });
    assert.equal(login3.status, 200);
    const t3 = login3.body.token;

    const staffRevokeAttempt = await staffClient.post(`/api/admins/${tempUserId}/revoke-sessions`).send({});
    assert.equal(staffRevokeAttempt.status, 403);

    const masterRevoke = await masterClient.post(`/api/admins/${tempUserId}/revoke-sessions`).send({});
    assert.equal(masterRevoke.status, 200);

    const afterRevoke = await authed(t3).get('/api/mobile/me');
    assert.equal(afterRevoke.status, 401);
    assert.equal(afterRevoke.body.code, 'SESSION_REVOKED');
  });

  it('SEC-04: staff cannot sync/register employees, check-in enforces server clock & GPS bounds, settings validate mobile URL, and X-Mobile-App-Key is enforced when configured', async () => {
    const meStaff = await staffClient.get('/api/mobile/me');
    assert.equal(meStaff.status, 200);
    assert.equal(meStaff.body.data.permissions.can_register_employee, false);

    const meMaster = await masterClient.get('/api/mobile/me');
    assert.equal(meMaster.status, 200);
    assert.equal(meMaster.body.data.permissions.can_register_employee, true);

    const staffSync1 = await staffClient.post('/api/mobile/sync/employee').send({
      client_uuid: 'staff-blocked-sync-' + Date.now(),
      name: 'Blocked Staff Sync',
      branch_id: branchId,
    });
    assert.equal(staffSync1.status, 403);
    assert.equal(staffSync1.body.code, 'FORBIDDEN_ROLE');

    const staffSync2 = await staffClient.post('/api/sync/employee').send({
      client_uuid: 'staff-blocked-alias-' + Date.now(),
      name: 'Blocked Staff Alias',
      branch_id: branchId,
    });
    assert.equal(staffSync2.status, 403);
    assert.equal(staffSync2.body.code, 'FORBIDDEN_ROLE');

    // Out-of-bounds GPS coordinates rejected with 400
    const badGps = await staffClient.post('/api/mobile/attendance/checkin').send({
      employee_id: employeeId,
      shift: 'Pagi',
      latitude: 999,
      longitude: 106.816666,
    });
    assert.equal(badGps.status, 400);

    // Staff cannot spoof historical date or check-in time
    const todayStr = getLocalTodayStr();
    const spoofCheckin = await staffClient.post('/api/mobile/attendance/checkin').send({
      employee_id: employeeId,
      shift: 'Pagi',
      latitude: -6.2,
      longitude: 106.816666,
      date: '2020-01-01',
      check_in_time: '05:00',
    });
    assert.equal(spoofCheckin.status, 200);
    assert.equal(spoofCheckin.body.data.date, todayStr);

    // mobile_api_base_url validation blocks dangerous or public HTTP origins
    const badUrl1 = await masterClient.put('/api/settings').send({ mobile_api_base_url: 'javascript:alert(1)' });
    assert.equal(badUrl1.status, 400);
    const badUrl2 = await masterClient.put('/api/settings').send({ mobile_api_base_url: 'http://evil.example.com/api' });
    assert.equal(badUrl2.status, 400);
    const okHttps = await masterClient.put('/api/settings').send({ mobile_api_base_url: 'https://hr.example.com/api' });
    assert.equal(okHttps.status, 200);
    const okTailscale = await masterClient.put('/api/settings').send({ mobile_api_base_url: 'http://100.103.255.45:5002/api' });
    assert.equal(okTailscale.status, 200);
    await masterClient.put('/api/settings').send({ mobile_api_base_url: '' });

    // Optional X-Mobile-App-Key attestation
    const prevKey = process.env.MOBILE_API_KEY;
    process.env.MOBILE_API_KEY = 'test-app-key-987654321';
    try {
      const hRes = await request(app).get('/api/mobile/health');
      assert.equal(hRes.status, 200);
      assert.equal(hRes.body.app_key_required, true);

      const noKey = await request(app).post('/api/mobile/login').send({ username: 'admin', password: 'admin123' });
      assert.equal(noKey.status, 403);
      assert.equal(noKey.body.code, 'INVALID_APP_KEY');

      const wrongKey = await request(app)
        .post('/api/mobile/login')
        .set('X-Mobile-App-Key', 'wrong-key')
        .send({ username: 'admin', password: 'admin123' });
      assert.equal(wrongKey.status, 403);
      assert.equal(wrongKey.body.code, 'INVALID_APP_KEY');

      const validKey = await request(app)
        .post('/api/mobile/login')
        .set('X-Mobile-App-Key', 'test-app-key-987654321')
        .send({ username: 'admin', password: 'admin123' });
      assert.equal(validKey.status, 200);
    } finally {
      if (prevKey === undefined) delete process.env.MOBILE_API_KEY;
      else process.env.MOBILE_API_KEY = prevKey;
    }
  });

  it('SEC-06: untrusted browser Origin is never reflected in Access-Control-Allow-Origin', async () => {
    const res = await request(app)
      .get('/api/mobile/health')
      .set('Origin', 'https://evil.example.com');
    assert.equal(res.status, 200);
    const acao = res.headers['access-control-allow-origin'];
    assert.notEqual(acao, 'https://evil.example.com');
    assert.notEqual(acao, '*');
  });

  it('SEC-07: spoofed non-image upload is rejected by magic-byte guard on outlet-activity & assets routes', async () => {
    const fakeHtmlBuffer = Buffer.from('<html><script>alert(1)</script></html>', 'utf-8');

    const visitSpoof = await staffClient
      .post('/api/outlet-activity/visits')
      .field('branch_id', String(branchId))
      .field('visit_date', getLocalTodayStr())
      .field('purpose', 'Security Upload Test')
      .attach('photos', fakeHtmlBuffer, { filename: 'bad.jpg', contentType: 'image/jpeg' });
    assert.equal(visitSpoof.status, 400);
    assert.match(visitSpoof.body.message, /bukan gambar asli/i);

    const assetSpoof = await staffClient
      .post('/api/assets')
      .field('name', 'Asset Spoof Test')
      .field('category', 'Elektronik')
      .field('branch_id', String(branchId))
      .attach('photos', fakeHtmlBuffer, { filename: 'bad.jpg', contentType: 'image/jpeg' });
    assert.equal(assetSpoof.status, 400);
    assert.match(assetSpoof.body.message, /bukan gambar asli/i);

    const reimbSpoof = await staffClient
      .post('/api/claims/reimbursements')
      .field('employee_id', String(employeeId))
      .field('claim_date', getLocalTodayStr())
      .field('category', 'Transportasi')
      .field('amount', '25000')
      .attach('receipt', fakeHtmlBuffer, { filename: 'receipt.jpg', contentType: 'image/jpeg' });
    assert.equal(reimbSpoof.status, 400);
    assert.match(reimbSpoof.body.message, /bukan gambar asli/i);

    const docSpoof = await staffClient
      .post('/api/candidates/parse-cv')
      .attach('file', fakeHtmlBuffer, { filename: 'cv.pdf', contentType: 'application/pdf' });
    assert.equal(docSpoof.status, 400);
    assert.match(docSpoof.body.message, /bukan file asli/i);
  });

  it('SEC-08: staff cannot modify payroll cash_advance/fake_money or trigger period sync', async () => {
    const recRes = await staffClient
      .put(`/api/attendance/record/${employeeId}/2026-11`)
      .send({ cash_advance: 500000, fake_money: 100000 });
    assert.equal(recRes.status, 403);
    assert.equal(recRes.body.code, 'FORBIDDEN_ROLE');

    const syncRes = await staffClient
      .post('/api/attendance/sync/2026-11')
      .send({});
    assert.equal(syncRes.status, 403);
    assert.equal(syncRes.body.code, 'FORBIDDEN_ROLE');

    // Master is allowed
    const masterRecRes = await masterClient
      .put(`/api/attendance/record/${employeeId}/2026-11`)
      .send({ cash_advance: 100000, fake_money: 0 });
    assert.equal(masterRecRes.status, 200);
    assert.equal(masterRecRes.body.success, true);
  });

  it('SEC-09: IDOR leave cancel blocked for non-owner staff, dashboard redacts rent/settings, and DELETE routes enforce RBAC', async () => {
    // 1. Leave cancel IDOR: master creates a pending leave request; staff cannot cancel it
    const typesRes = await masterClient.get('/api/leaves/types');
    assert.equal(typesRes.status, 200);
    const leaveTypeId = typesRes.body.data[0].id;

    const createLeave = await masterClient.post('/api/leaves/requests').send({
      employee_id: employeeId,
      leave_type_id: leaveTypeId,
      start_date: '2026-12-10',
      end_date: '2026-12-10',
      reason: 'IDOR Test',
    });
    assert.equal(createLeave.status, 201);
    const leaveId = createLeave.body.data.id;

    const staffCancel = await staffClient.put(`/api/leaves/requests/${leaveId}/cancel`).send({});
    assert.equal(staffCancel.status, 403);
    assert.equal(staffCancel.body.code, 'FORBIDDEN_OWNER');

    // Master can cancel it cleanly
    const masterCancel = await masterClient.put(`/api/leaves/requests/${leaveId}/cancel`).send({});
    assert.equal(masterCancel.status, 200);

    // 2. Dashboard summary redacts rent_amount, total_rent, and settings for staff
    const staffDash = await staffClient.get('/api/dashboard/master-summary');
    assert.equal(staffDash.status, 200);
    assert.equal(staffDash.body.data.branches.total_rent, null);
    assert.deepEqual(staffDash.body.data.settings, {});
    if (staffDash.body.data.branches.list.length > 0) {
      assert.equal('rent_amount' in staffDash.body.data.branches.list[0], false);
    }

    // 3. Staff cannot hard-delete assets, visits, candidates, or stages
    assert.equal((await staffClient.delete('/api/assets/999999')).status, 403);
    assert.equal((await staffClient.delete('/api/outlet-activity/visits/999999')).status, 403);
    assert.equal((await staffClient.delete('/api/outlet-activity/incidents/999999')).status, 403);
    assert.equal((await staffClient.delete('/api/candidates/999999')).status, 403);
    assert.equal((await staffClient.delete('/api/stages/999999')).status, 403);
  });

  it('SEC-10: admin role with dropdown_settings cannot access or modify /api/settings core endpoints', async () => {
    const adminUser = 'sec_admin_' + Date.now();
    const createAdmin = await masterClient.post('/api/admins').send({
      username: adminUser,
      password: 'Password123!',
      role: 'admin',
    });
    assert.equal(createAdmin.status, 200);

    const adminLogin = await request(app).post('/api/login').send({
      username: adminUser,
      password: 'Password123!',
    });
    assert.equal(adminLogin.status, 200);
    const adminClient = authed(adminLogin.body.token);

    // Allowed: dropdown-options
    assert.equal((await adminClient.get('/api/settings/dropdown-options')).status, 200);
    const ddRes = await adminClient.get('/api/settings/dropdown-options');
    assert.equal((await adminClient.put('/api/settings/dropdown-options').send({
      contract_types: ddRes.body.data.contract_types,
    })).status, 200);

    // Forbidden: core settings endpoints
    for (const [method, endpoint, body] of [
      ['get', '/api/settings'],
      ['put', '/api/settings', { working_days_per_month: 25 }],
      ['get', '/api/settings/mobile-config'],
      ['get', '/api/settings/penalty-rules'],
      ['get', '/api/settings/special-schedules'],
      ['get', '/api/settings/backup-rates'],
    ]) {
      const res = body ? await adminClient[method](endpoint).send(body) : await adminClient[method](endpoint);
      assert.equal(res.status, 403, `Expected 403 for admin ${method.toUpperCase()} ${endpoint}, got ${res.status}`);
      assert.equal(res.body.code, 'FORBIDDEN_ROLE');
    }
  });

  it('SEC-13: dynamic RBAC enforces menu permissions on test banks, mobile APIs, and discipline delete', async () => {
    const roleCode = 'dash_only_' + Date.now();
    const createRole = await masterClient.post('/api/roles').send({
      code: roleCode,
      name: 'Dashboard Only',
      permissions: ['dashboard'],
    });
    assert.equal(createRole.status, 201);

    const dashUser = 'sec_dash_' + Date.now();
    const createUser = await masterClient.post('/api/admins').send({
      username: dashUser,
      password: 'Password123!',
      role: roleCode,
    });
    assert.equal(createUser.status, 200);

    const dashLogin = await request(app).post('/api/login').send({
      username: dashUser,
      password: 'Password123!',
    });
    assert.equal(dashLogin.status, 200);
    const dashClient = authed(dashLogin.body.token);

    const forbiddenChecks = [
      ['get', '/api/admin/questions'],
      ['get', '/api/admin/training-questions'],
      ['get', '/api/mobile/assets'],
      ['post', '/api/mobile/sync/asset', { client_uuid: 'rbactest-asset-1234', name: 'X', category: 'Y', branch_id: branchId }],
      ['post', '/api/mobile/sync/visit', { client_uuid: 'rbactest-visit-1234', branch_id: branchId, visitor_name: 'X', purpose: 'Y' }],
      ['post', '/api/mobile/sync/incident', { client_uuid: 'rbactest-inc-12345', branch_id: branchId, title: 'X', description: 'Y', reported_by: 'Z' }],
      ['get', '/api/mobile/attendance/today'],
      ['get', '/api/mobile/leaves/requests'],
      ['get', '/api/mobile/overtime'],
      ['get', '/api/mobile/reimbursements'],
      ['get', '/api/mobile/photos/nonexistent.jpg'],
    ];
    for (const [method, endpoint, body] of forbiddenChecks) {
      const res = body ? await dashClient[method](endpoint).send(body) : await dashClient[method](endpoint);
      assert.equal(res.status, 403, `Expected 403 for dashboard-only ${method.toUpperCase()} ${endpoint}, got ${res.status}`);
      assert.equal(res.body.code, 'FORBIDDEN_ROLE');
    }

    // staff cannot delete discipline records
    const discDel = await staffClient.delete('/api/discipline/999999');
    assert.equal(discDel.status, 403);
    assert.equal(discDel.body.code, 'FORBIDDEN_ROLE');
  });

  it('SEC-15: CSP, Permissions-Policy, and nosniff perimeter headers are enforced', async () => {
    const res = await request(app).get('/api/mobile/health');
    assert.equal(res.status, 200);
    const csp = res.headers['content-security-policy'] || '';
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.ok(res.headers['permissions-policy'], 'Permissions-Policy header must be set');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });

  it('SEC-16: public training test submission rejects out-of-range ratings', async () => {
    const candRes = await masterClient.post('/api/candidates').send({
      name: 'Training Bounds Candidate',
      phone: '081200001111',
    });
    assert.equal(candRes.status, 201);
    const candId = candRes.body.candidateId;
    const accessCode = candRes.body.accessCode;

    // Move candidate to stage 6 (Tes Pasca Training)
    const updStage = await masterClient.put(`/api/candidates/${candId}`).send({
      name: 'Training Bounds Candidate',
      status: 'Active',
      current_stage: 6,
    });
    assert.equal(updStage.status, 200);

    const valRes = await request(app).get(`/api/training-test/validate/${accessCode}`);
    assert.equal(valRes.status, 200);
    assert.equal(valRes.body.isValid, true);
    const firstStmtId = valRes.body.statements[0].id;

    const highRes = await request(app).post('/api/training-test/submit').send({
      code: accessCode,
      ratings: { [firstStmtId]: 9999 },
    });
    assert.equal(highRes.status, 400);

    const negRes = await request(app).post('/api/training-test/submit').send({
      code: accessCode,
      ratings: { [firstStmtId]: -5 },
    });
    assert.equal(negRes.status, 400);
  });

  it('SEC-17: atomic loan payment and leave cancel prevent double-apply under concurrent requests', async () => {
    // 1. Concurrent loan payment
    const loanRes = await masterClient.post('/api/loans').send({
      employee_id: employeeId,
      loan_type: 'Kasbon',
      principal_amount: 100000,
      tenor_months: 1,
      start_period: '2026-12',
    });
    assert.equal(loanRes.status, 201);
    const loanId = loanRes.body.data.id;

    const [p1, p2] = await Promise.all([
      masterClient.post(`/api/loans/${loanId}/payment`).send({ amount: 100000, payment_date: '2026-12-25' }),
      masterClient.post(`/api/loans/${loanId}/payment`).send({ amount: 100000, payment_date: '2026-12-25' }),
    ]);
    const payStatuses = [p1.status, p2.status].sort((a, b) => a - b);
    assert.deepEqual(payStatuses, [200, 400], `Expected [200, 400], got ${JSON.stringify(payStatuses)}`);

    const loanAfter = await masterClient.get(`/api/loans/${loanId}`);
    assert.equal(loanAfter.status, 200);
    assert.equal(loanAfter.body.data.remaining_amount, 0);
    assert.equal(loanAfter.body.data.status, 'Paid Off');

    // 2. Concurrent leave cancel on Approved request
    const typesRes = await masterClient.get('/api/leaves/types');
    const annualType = typesRes.body.data.find((t) => t.code === 'ANNUAL') || typesRes.body.data[0];

    const balBeforeRes = await masterClient.get(`/api/leaves/balances?employee_id=${employeeId}&year=2027`);
    const balBefore = balBeforeRes.body.data.find((b) => b.leave_type_id === annualType.id);
    const usedBefore = balBefore ? balBefore.used : 0;

    const leaveCreate = await masterClient.post('/api/leaves/requests').send({
      employee_id: employeeId,
      leave_type_id: annualType.id,
      start_date: '2027-01-10',
      end_date: '2027-01-11',
      reason: 'Concurrency cancel test',
    });
    assert.equal(leaveCreate.status, 201);
    const leaveId = leaveCreate.body.data.id;

    const approveRes = await masterClient.put(`/api/leaves/requests/${leaveId}/approve`).send({});
    assert.equal(approveRes.status, 200);

    const [c1, c2] = await Promise.all([
      masterClient.put(`/api/leaves/requests/${leaveId}/cancel`).send({}),
      masterClient.put(`/api/leaves/requests/${leaveId}/cancel`).send({}),
    ]);
    const cancelStatuses = [c1.status, c2.status].sort((a, b) => a - b);
    assert.deepEqual(cancelStatuses, [200, 400], `Expected [200, 400], got ${JSON.stringify(cancelStatuses)}`);

    const balAfterRes = await masterClient.get(`/api/leaves/balances?employee_id=${employeeId}&year=2027`);
    const balAfter = balAfterRes.body.data.find((b) => b.leave_type_id === annualType.id);
    assert.equal(balAfter.used, usedBefore);
  });

  it('SEC-18: auth rejects oversized/non-string credentials and invalid admin usernames', async () => {
    const longPassword = 'A'.repeat(129);
    const webLong = await request(app).post('/api/login').send({ username: 'admin', password: longPassword });
    assert.equal(webLong.status, 400);

    const mobLong = await request(app).post('/api/mobile/login').send({ username: 'admin', password: longPassword });
    assert.equal(mobLong.status, 400);

    const webNonStr = await request(app).post('/api/login').send({ username: ['admin'], password: 'x' });
    assert.equal(webNonStr.status, 400);

    const mobNonStr = await request(app).post('/api/mobile/login').send({ username: ['admin'], password: 'x' });
    assert.equal(mobNonStr.status, 400);

    const badUsername = await masterClient.post('/api/admins').send({
      username: 'bad user!!',
      password: 'Password123!',
      role: 'staff',
    });
    assert.equal(badUsername.status, 400);
  });

  it('SEC-20: spreadsheet imports reject spoofed HTML files and createVisit sanitizes existing_photos', async () => {
    const fakeHtml = Buffer.from('<html><script>alert(1)</script></html>', 'utf-8');

    const empImp = await masterClient
      .post('/api/employees/import')
      .attach('file', fakeHtml, { filename: 'employees.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    assert.equal(empImp.status, 400);

    const branchImp = await masterClient
      .post('/api/branches/import')
      .attach('file', fakeHtml, { filename: 'branches.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    assert.equal(branchImp.status, 400);

    const candImp = await masterClient
      .post('/api/candidates/import-excel')
      .attach('file', fakeHtml, { filename: 'candidates.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    assert.equal(candImp.status, 400);

    const visitRes = await masterClient.post('/api/outlet-activity/visits').send({
      branch_id: branchId,
      visit_date: getLocalTodayStr(),
      purpose: 'Sanitize existing_photos test',
      existing_photos: ['../../etc/passwd', 'nonexistent.jpg'],
    });
    assert.equal(visitRes.status, 201);
    const visitDetail = await masterClient.get(`/api/outlet-activity/visits/${visitRes.body.id}`);
    assert.equal(visitDetail.status, 200);
    assert.deepEqual(visitDetail.body.data.photos, []);
  });
});
