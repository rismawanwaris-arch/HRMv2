const { app, request, dbReady, login, authed } = require('./helpers');
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('Custom User Management & Dynamic Role Menu Permissions (RBAC)', () => {
  let masterApi;

  before(async () => {
    await dbReady();
    const token = await login('admin', 'admin123');
    masterApi = authed(token);
  });

  it('GET /api/roles returns seeded preset roles (master, admin, hr, finance, staff, frontliner) and menu_catalog', async () => {
    const res = await masterApi.get('/api/roles');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    const codes = res.body.data.map((r) => r.code);
    for (const expected of ['master', 'admin', 'hr', 'finance', 'staff', 'frontliner']) {
      assert.ok(codes.includes(expected), `Expected preset role ${expected}`);
    }
    assert.ok(Array.isArray(res.body.menu_catalog));
    assert.ok(res.body.menu_catalog.some((m) => m.key === 'user_management'));
  });

  it('Master can create custom role, assign user, customize menus dynamically, and enforce backend requireMenu', async () => {
    const roleCode = 'spv_custom_' + Date.now();
    const createRole = await masterApi.post('/api/roles').send({
      code: roleCode,
      name: 'Supervisor Area',
      description: 'Hanya boleh akses dashboard & aset',
      color: '#ec4899',
      permissions: ['dashboard', 'assets'],
    });
    assert.equal(createRole.status, 201);
    assert.deepEqual(createRole.body.data.permissions, ['dashboard', 'assets']);

    // Create user with this custom role
    const username = 'spv_user_' + Date.now();
    const createUser = await masterApi.post('/api/admins').send({
      username,
      password: 'Password123!',
      role: roleCode,
    });
    assert.equal(createUser.status, 200);
    const userId = createUser.body.data.id;

    // Login as custom role user
    const loginRes = await request(app).post('/api/login').send({ username, password: 'Password123!' });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.role, roleCode);
    assert.equal(loginRes.body.role_name, 'Supervisor Area');
    assert.deepEqual(loginRes.body.menu_permissions, ['dashboard', 'assets']);

    const spvApi = authed(loginRes.body.token);

    // Allowed: /api/assets & /api/auth/me
    assert.equal((await spvApi.get('/api/assets')).status, 200);
    assert.equal((await spvApi.get('/api/auth/me')).status, 200);

    // Denied: /api/payroll & /api/roles (master only)
    const deniedPayroll = await spvApi.get('/api/payroll');
    assert.equal(deniedPayroll.status, 403);
    assert.equal(deniedPayroll.body.code, 'FORBIDDEN_ROLE');
    assert.equal((await spvApi.get('/api/roles')).status, 403);

    // Master dynamically grants 'payroll' to this custom role -> takes effect immediately!
    const updateRole = await masterApi.put(`/api/roles/${roleCode}`).send({
      permissions: ['dashboard', 'assets', 'payroll'],
    });
    assert.equal(updateRole.status, 200);

    const meAfter = await spvApi.get('/api/auth/me');
    assert.ok(meAfter.body.data.menu_permissions.includes('payroll'));
    const allowedPayroll = await spvApi.get('/api/payroll');
    assert.notEqual(allowedPayroll.status, 403);

    // Cannot delete role while assigned to a user
    const delWhileUsed = await masterApi.delete(`/api/roles/${roleCode}`);
    assert.equal(delWhileUsed.status, 400);

    // Master resets user password -> old token revoked, new password works
    const resetRes = await masterApi.put(`/api/admins/${userId}/reset-password`).send({
      newPassword: 'ResetPassword999!',
    });
    assert.equal(resetRes.status, 200);
    assert.equal((await spvApi.get('/api/auth/me')).status, 401);

    const relogin = await request(app).post('/api/login').send({ username, password: 'ResetPassword999!' });
    assert.equal(relogin.status, 200);

    // Delete user then delete custom role succeeds
    assert.equal((await masterApi.delete(`/api/admins/${userId}`)).status, 200);
    assert.equal((await masterApi.delete(`/api/roles/${roleCode}`)).status, 200);
  });

  it('Master role permissions remain protected and system roles cannot be deleted', async () => {
    const updMaster = await masterApi.put('/api/roles/master').send({
      name: 'Master',
      permissions: ['dashboard'], // Attempt to strip permissions
    });
    assert.equal(updMaster.status, 200);
    assert.ok(updMaster.body.data.permissions.includes('user_management'));
    assert.ok(updMaster.body.data.permissions.includes('settings'));

    const delSystem = await masterApi.delete('/api/roles/master');
    assert.equal(delSystem.status, 400);
  });

  it('Role with only absensi & disiplin can fetch PII-minimized employee options for backup & discipline while /api/staff remains 403', async () => {
    const roleCode = 'adminhr_' + Date.now();
    const createRole = await masterApi.post('/api/roles').send({
      code: roleCode,
      name: 'Admin HR Terbatas',
      permissions: ['dashboard', 'absensi', 'disiplin'],
    });
    assert.equal(createRole.status, 201);

    const empRes = await masterApi.post('/api/staff').send({
      name: 'Karyawan Backup Test',
      nik: '3201010101010001',
      salary: 3500000,
      bank_account: '1234567890',
      employee_type: 'Frontliner',
    });
    assert.equal(empRes.status, 200);

    const username = 'adminhr_user_' + Date.now();
    const createUser = await masterApi.post('/api/admins').send({
      username,
      password: 'Password123!',
      role: roleCode,
    });
    assert.equal(createUser.status, 200);
    const userId = createUser.body.data.id;

    const loginRes = await request(app).post('/api/login').send({ username, password: 'Password123!' });
    assert.equal(loginRes.status, 200);
    const hrApi = authed(loginRes.body.token);

    // Full /api/staff must still be 403
    assert.equal((await hrApi.get('/api/staff')).status, 403);

    // Attendance & Discipline employee options succeed and redact all PII
    for (const endpoint of ['/api/attendance/employees', '/api/discipline/employees']) {
      const optRes = await hrApi.get(endpoint);
      assert.equal(optRes.status, 200);
      assert.equal(optRes.body.success, true);
      const found = optRes.body.data.find((e) => e.id === empRes.body.employeeId);
      assert.ok(found, `Expected employee in ${endpoint}`);
      assert.equal(found.name, 'Karyawan Backup Test');
      assert.equal('nik' in found, false);
      assert.equal('salary' in found, false);
      assert.equal('bank_account' in found, false);
    }

    assert.equal((await masterApi.delete(`/api/admins/${userId}`)).status, 200);
    assert.equal((await masterApi.delete(`/api/roles/${roleCode}`)).status, 200);
  });

  it('resolveUserPermissions applies per-user none/view/edit overrides and keeps master full edit', () => {
    const { resolveUserPermissions, sanitizeMenuOverrides } = require('../utils/rolePermissions');
    const overrides = sanitizeMenuOverrides({
      karyawan: 'view',
      absensi: 'none',
      payroll: 'edit',
      invalid_key: 'view',
      disiplin: 'inherit',
    });
    assert.deepEqual(overrides, { karyawan: 'view', absensi: 'none', payroll: 'edit' });

    const resolved = resolveUserPermissions(
      { code: 'hr', permissions: ['dashboard', 'karyawan', 'absensi'] },
      overrides
    );
    assert.deepEqual(resolved.menu_access, { dashboard: 'edit', karyawan: 'view', payroll: 'edit' });
    assert.deepEqual(resolved.menu_permissions, ['dashboard', 'karyawan', 'payroll']);

    const masterResolved = resolveUserPermissions({ code: 'master', permissions: ['dashboard'] }, overrides);
    assert.equal(masterResolved.menu_access.absensi, 'edit');
    assert.equal(masterResolved.menu_access.karyawan, 'edit');
  });

  it('Master can configure per-user read-only, none, and edit overrides that take effect immediately', async () => {
    const username = 'ro_user_' + Date.now();
    const createUser = await masterApi.post('/api/admins').send({
      username,
      password: 'Password123!',
      role: 'hr',
    });
    assert.equal(createUser.status, 200);
    const userId = createUser.body.data.id;

    const loginRes = await request(app).post('/api/login').send({ username, password: 'Password123!' });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.menu_access.karyawan, 'edit');
    const userApi = authed(loginRes.body.token);

    // Non-master cannot modify admin permissions
    assert.equal((await userApi.put(`/api/admins/${userId}/permissions`).send({ menu_overrides: { karyawan: 'view' } })).status, 403);

    // Master sets per-user overrides: karyawan=view, absensi=none, assets=edit
    const updRes = await masterApi.put(`/api/admins/${userId}/permissions`).send({
      menu_overrides: { karyawan: 'view', absensi: 'none', assets: 'edit', dashboard: 'inherit' },
    });
    assert.equal(updRes.status, 200);
    assert.deepEqual(updRes.body.data.menu_overrides, { karyawan: 'view', absensi: 'none', assets: 'edit' });

    // Takes effect immediately on next request without re-login
    const meRes = await userApi.get('/api/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.menu_access.karyawan, 'view');
    assert.equal(meRes.body.data.menu_access.assets, 'edit');
    assert.equal(meRes.body.data.menu_access.absensi, undefined);
    assert.ok(meRes.body.data.menu_permissions.includes('karyawan'));
    assert.ok(meRes.body.data.menu_permissions.includes('assets'));
    assert.ok(!meRes.body.data.menu_permissions.includes('absensi'));

    // Read-only on karyawan: GET allowed, POST/PUT/DELETE blocked with READ_ONLY_ACCESS
    assert.equal((await userApi.get('/api/staff')).status, 200);
    for (const mut of [
      userApi.post('/api/staff').send({ name: 'Should Fail' }),
      userApi.put('/api/staff/1').send({ name: 'Should Fail' }),
      userApi.delete('/api/staff/1'),
    ]) {
      const r = await mut;
      assert.equal(r.status, 403);
      assert.equal(r.body.code, 'READ_ONLY_ACCESS');
    }

    // Overridden to none on absensi: GET blocked with FORBIDDEN_ROLE
    const absRes = await userApi.get('/api/attendance/daily?date=2026-12-30');
    assert.equal(absRes.status, 403);
    assert.equal(absRes.body.code, 'FORBIDDEN_ROLE');

    // Overridden to edit on assets (not in hr role): GET 200 and POST reaches controller validation (400, not 403)
    assert.equal((await userApi.get('/api/assets')).status, 200);
    const assetPost = await userApi.post('/api/assets').send({});
    assert.notEqual(assetPost.status, 403);

    // Self-service change-password remains allowed
    const cpRes = await userApi.post('/api/change-password').send({
      oldPassword: 'Password123!',
      newPassword: 'NewPassword123!',
    });
    assert.equal(cpRes.status, 200);

    // Master account cannot be restricted
    const listRes = await masterApi.get('/api/admins');
    assert.equal(listRes.status, 200);
    const masterRow = listRes.body.data.find((u) => u.role === 'master');
    assert.ok(masterRow);
    const restrictMaster = await masterApi.put(`/api/admins/${masterRow.id}/permissions`).send({
      menu_overrides: { karyawan: 'view' },
    });
    assert.equal(restrictMaster.status, 400);

    // Cleanup
    assert.equal((await masterApi.delete(`/api/admins/${userId}`)).status, 200);
  });
});
