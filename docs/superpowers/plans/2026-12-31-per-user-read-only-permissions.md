# Per-User Read-Only & Custom Menu Permissions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable Master to configure per-user, per-menu access overrides (`inherit`, `none`, `view`, `edit`) so individual users can be restricted to read-only (`view`) on specific menus while retaining full backward compatibility for roles and mobile clients.

**Architecture:** Store per-user overrides in `admins.menu_overrides_json`, resolve effective `menu_access` (`{ [menuKey]: 'view' | 'edit' }`) and `menu_permissions` (`string[]`) in `rolePermissions.js` / `authenticateToken`, enforce write-blocking (`403 READ_ONLY_ACCESS`) on `POST`/`PUT`/`PATCH`/`DELETE` in `requireMenu`, and expose a per-user "Hak Akses" modal in `UserManagement.jsx` plus read-only UI guards in `App.jsx` and module views.

**Tech Stack:** Node.js, Express 4, SQLite3, `node:test`, React 18, Vite.

**Spec:** `docs/superpowers/specs/2026-12-30-per-user-read-only-permissions-design.md`

## Global Constraints
- `master` role always resolves to `'edit'` on all keys in `MENU_CATALOG` and cannot be restricted or overridden.
- `menu_permissions` must remain a `string[]` of accessible menu keys (`'view'` or `'edit'`) in login, `/api/auth/me`, and `/api/mobile/me` responses for backward compatibility.
- Self-service auth endpoints (`/api/auth/change-password`, `/api/logout`, `/api/auth/me`) do not use `requireMenu` and must remain usable by read-only users.
- All modal dialogs in `UserManagement.jsx` must use `createPortal(..., document.body)`.

## Review Focus
- **Invalid/malformed `menu_overrides_json` in DB or request body:** Must safely ignore unknown menu keys or invalid modes (only `'none' | 'view' | 'edit'` stored; `'inherit'` removes the override key) and never crash `authenticateToken`.
- **Multi-menu routes (`requireMenu('settings', 'dropdown_settings')`):** A mutating request (`POST`/`PUT`/`PATCH`/`DELETE`) must succeed if the user has `'edit'` on *at least one* of the listed menu keys, and return `403 READ_ONLY_ACCESS` if the user only has `'view'` on the matched keys.
- **Role with no menu access (`'none'`) vs level default:** Setting a user override to `'none'` must revoke both `GET` and mutations (`403 FORBIDDEN_ROLE`) even if their base role grants that menu; setting `'edit'` or `'view'` on a menu missing from their base role must grant that exact level of access.
- **Immediate effect without re-login:** Updating a user's `menu_overrides` via `PUT /api/admins/:id/permissions` must take effect on their very next API call because `authenticateToken` loads the admin row from SQLite.
- **Master protection:** `PUT /api/admins/:id/permissions` must reject attempts to restrict a `master` user (`400`).

---

### Task 1: Database Schema & Permission Resolution Helper

**Files:**
- Modify: `backend/db.js:65-77`
- Modify: `backend/utils/rolePermissions.js:1-120`
- Test: `backend/test/user-roles.test.js`

**Interfaces:**
- Produces in `backend/utils/rolePermissions.js`:
  - `sanitizeMenuOverrides(raw: object | string) -> Record<string, 'none' | 'view' | 'edit'>`
  - `resolveUserPermissions(roleProfile: { code: string, permissions: string[] }, menuOverridesRaw?: object | string | null) -> { menu_overrides: Record<string, 'none' | 'view' | 'edit'>, menu_access: Record<string, 'view' | 'edit'>, menu_permissions: string[] }`

- [ ] **Step 1: Write failing unit tests for `sanitizeMenuOverrides` and `resolveUserPermissions` in `backend/test/user-roles.test.js`**

```js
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && node --test test/user-roles.test.js`
Expected: FAIL (`resolveUserPermissions is not a function`).

- [ ] **Step 3: Add `menu_overrides_json` migration in `backend/db.js` and implement `sanitizeMenuOverrides` & `resolveUserPermissions` in `backend/utils/rolePermissions.js`**

In `backend/db.js`, add `menu_overrides_json TEXT DEFAULT NULL` to `CREATE TABLE IF NOT EXISTS admins` and idempotent `ALTER TABLE admins ADD COLUMN menu_overrides_json TEXT DEFAULT NULL`.
In `backend/utils/rolePermissions.js`, parse/validate overrides against `VALID_MENU_SET` and `new Set(['none', 'view', 'edit'])`, and resolve `menu_access` + `menu_permissions` in `MENU_CATALOG` order.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && node --test test/user-roles.test.js`
Expected: PASS.

---

### Task 2: Auth Middleware & `requireMenu` Read-Only Enforcement

**Files:**
- Modify: `backend/middleware/auth.js:12-108`
- Modify: `backend/middleware/roleCheck.js:35-59`
- Test: `backend/test/user-roles.test.js`

**Interfaces:**
- Consumes: `resolveUserPermissions` from `backend/utils/rolePermissions.js`
- Produces: `req.user.menu_access` (`Record<string, 'view' | 'edit'>`) and `req.user.menu_permissions` (`string[]`) in `authenticateToken`; `requireMenu(...menuKeys)` returns `403 READ_ONLY_ACCESS` on `POST`/`PUT`/`PATCH`/`DELETE` when matched menus only have `'view'`.

- [ ] **Step 1: Write failing middleware/integration test in `backend/test/user-roles.test.js`**

Test a user with `karyawan: 'view'` and `assets: 'edit'` (via `menu_overrides_json`):
- `GET /api/staff` returns `200`
- `POST /api/staff` returns `403` with `body.code === 'READ_ONLY_ACCESS'`
- `PUT /api/staff/1` returns `403` with `body.code === 'READ_ONLY_ACCESS'`
- `DELETE /api/staff/1` returns `403` with `body.code === 'READ_ONLY_ACCESS'`
- `GET /api/assets` returns `200` and `POST /api/assets` is not `403` (reaches controller validation)
- `POST /api/change-password` is still allowed (`200` with valid current password)

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && node --test test/user-roles.test.js`
Expected: FAIL.

- [ ] **Step 3: Update `authenticateToken` in `backend/middleware/auth.js` and `requireMenu` in `backend/middleware/roleCheck.js`**

In `auth.js`, select `menu_overrides_json` on `admins` query, call `resolveUserPermissions(roleProfile, admin.menu_overrides_json)`, and attach `menu_permissions` and `menu_access` to `req.user`.
In `roleCheck.js`, check `req.user.menu_access` (falling back to `req.user.menu_permissions` as `'edit'` if `menu_access` is absent in unit mocks), allow `GET`/`HEAD`/`OPTIONS` for `'view'` or `'edit'`, and require `'edit'` on at least one matched `menuKey` for `POST`/`PUT`/`PATCH`/`DELETE`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && node --test test/user-roles.test.js`
Expected: PASS.

---

### Task 3: Auth & Admin User Override Endpoints

**Files:**
- Modify: `backend/controllers/authController.js:90-130, 185-260`
- Modify: `backend/routes/authRoutes.js:35-45`
- Modify: `backend/controllers/mobileController.js:90-115`
- Test: `backend/test/user-roles.test.js`

**Interfaces:**
- Produces:
  - `PUT /api/admins/:id/permissions` (master-only, `auditLog`) accepting `{ menu_overrides: Record<string, 'inherit' | 'none' | 'view' | 'edit'> }`
  - `POST /api/admins` optionally accepting `menu_overrides`
  - `GET /api/admins` returning `menu_overrides` (parsed object) and `menu_access` per user
  - `/api/login`, `/api/auth/me`, `/api/mobile/me` returning `menu_access` alongside `menu_permissions`

- [ ] **Step 1: Write failing API tests in `backend/test/user-roles.test.js`**

Test `PUT /api/admins/:id/permissions`:
- Master sets `{ rekrutmen: 'view', absensi: 'none', assets: 'edit' }` on a custom user -> returns `200`, `GET /api/admins` reflects `menu_overrides` & `menu_access`, user's `/api/auth/me` immediately returns updated `menu_access` & `menu_permissions`.
- Attempting `PUT /api/admins/:masterId/permissions` returns `400`.
- Non-master user calling `PUT /api/admins/:id/permissions` returns `403`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && node --test test/user-roles.test.js`
Expected: FAIL (`404` on `PUT /api/admins/:id/permissions`).

- [ ] **Step 3: Implement `updateAdminPermissions` in `authController.js`, route in `authRoutes.js`, and `menu_access` in `login` / `getAuthMe` / `listAdmins` / `createAdmin` / `mobileController.me`**

- [ ] **Step 4: Run full backend test suite**

Run: `cd backend && npm test`
Expected: All tests PASS.

---

### Task 4: Frontend API, Auth State (`canEdit`), and Per-User Access Modal in `UserManagement.jsx`

**Files:**
- Modify: `frontend/src/services/api.js` (`adminApi.updatePermissions`)
- Modify: `frontend/src/App.jsx` (`menuAccess` state, `canEdit(menuKey)` helper, read-only banner + props to views)
- Modify: `frontend/src/views/UserManagement.jsx` ("Hak Akses" button per non-master user + portal modal with `Ikuti Level` / `Tidak Ada` / `Lihat Saja` / `Lihat & Edit` per menu)

**Interfaces:**
- Produces:
  - `adminApi.updatePermissions(id, menu_overrides)` in `frontend/src/services/api.js`
  - `canEdit(menuKey)` and `readOnly={!canEdit(menuKey)}` passed to module views in `frontend/src/App.jsx`

- [ ] **Step 1: Add `adminApi.updatePermissions` in `frontend/src/services/api.js`**
- [ ] **Step 2: Add `menuAccess` state (`auth_menu_access` in `localStorage`) and `canEdit(menuKey)` in `frontend/src/App.jsx`**
- [ ] **Step 3: Add per-user "Hak Akses" modal & override badge in `frontend/src/views/UserManagement.jsx`**
- [ ] **Step 4: Run frontend build**

Run: `cd frontend && npm run build`
Expected: Build succeeds with 0 errors.

---

### Task 5: Read-Only UI Guards Across Module Views & Final Verification

**Files:**
- Modify: `frontend/src/App.jsx` (pass `readOnly` prop + render read-only indicator banner above read-only views, and add CSS/class guard if needed)
- Modify: Module views to respect `readOnly` prop (hide/disable primary create/edit/delete/import/save/approve actions cleanly):
  - `CandidateList.jsx`, `CandidateDetail.jsx`, `UploadPelamar.jsx`, `StageManagement.jsx`, `ExternalAssessments.jsx`
  - `EmployeeManagement.jsx`, `ResignedEmployees.jsx`, `EmployeeData.jsx`, `Discipline.jsx`
  - `BranchManagement.jsx`, `OutletActivity.jsx`, `AssetManagement.jsx`, `AttendanceManagement.jsx`
  - `LeaveManagement.jsx`, `LoanManagement.jsx`, `ClaimsAndTHR.jsx`, `PayrollManagement.jsx`
  - `DropdownSettings.jsx`, `Settings.jsx`
- Modify: `docs/MOBILE_PENDING_UPDATES.md` (note optional `menu_access` field on `/api/login` & `/api/mobile/me`)

- [ ] **Step 1: Add clean `readOnly` banner in `App.jsx` and wire `readOnly={!canEdit('<menuKey>')}` across all module views**
- [ ] **Step 2: Ensure each module view hides or disables mutation buttons (`Tambah`, `Edit`, `Hapus`, `Import`, `Simpan`, `Approve/Reject`) when `readOnly` is `true`**
- [ ] **Step 3: Update `docs/MOBILE_PENDING_UPDATES.md`**
- [ ] **Step 4: Run full verification**

Run: `cd backend && npm test && cd ../frontend && npm run build`
Expected: All backend tests pass and frontend builds cleanly.
