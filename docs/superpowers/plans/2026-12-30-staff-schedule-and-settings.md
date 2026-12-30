# Staff Schedule & Full Shift Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan jadwal kerja khusus Staff non-CS (Senin–Jumat `08:00–16:00`, Sabtu `09:00–16:00`), melengkapi pengaturan shift untuk Frontliner, CS, Staff, Hari Minggu, dan Tanggal Spesial (mendukung semua grup termasuk `staff`), serta menerapkannya pada absensi web & mobile.

**Architecture:** Memperluas `isStaffEmployee(emp)` di `backend/utils/attendanceSync.js` (dengan prioritas `isCsEmployee(emp)` lebih dulu agar CS yang `employee_type === 'Staff'` tetap ikut CS), menambah kolom `staff_shift_start`/`staff_shift_end` di `special_work_schedules` + setting Staff di `system_settings`, memperbarui `resolveEffectiveSchedule` dan `computeStatus` untuk menghasilkan `staff: { start, end, cutoff }`, serta memperbarui UI `Settings.jsx`, `AttendanceManagement.jsx`, dan payload `mobileController.js`.

**Tech Stack:** Node.js, Express, SQLite (`sqlite3`), `node --test` + `supertest`, React (Vite).

**Spec:** [2026-12-30-staff-schedule-and-settings-design.md](file:///Users/wisnuwar/Documents/Coding/HRMv2/docs/superpowers/specs/2026-12-30-staff-schedule-and-settings-design.md)

## Global Constraints

- Karyawan `CS` (yang cocok `isCsEmployee(emp)`) **tidak boleh** terdeteksi sebagai `Staff` meskipun `employee_type === 'Staff'`.
- Default Staff: Senin–Jumat `08:00–16:00`, Sabtu `09:00–16:00`, Minggu `08:00–16:00` (atau ikut jadwal Minggu bila diaktifkan).
- Tanggal Spesial (`special_work_schedules`) mendukung `target_group`: `'all'`, `'regular'` (Frontliner), `'cs'`, `'staff'`.
- Endpoint `/api/mobile/*` harus tetap *backward compatible* (`shift_cutoffs` dan `cs_shift_cutoffs` tidak berubah; `staff_schedule` / `staff_shift_cutoff` ditambahkan sebagai field baru).

## Review Focus

- Karyawan dengan `employee_type: 'Staff'` dan `position: 'CS'` harus tetap dievaluasi dengan jadwal **CS**, bukan **Staff**.
- Pada hari Sabtu (`2026-12-26`), karyawan Staff non-CS masuk `08:45` harus berstatus `Hadir` (batas `09:00`), sedangkan pada hari Jumat (`2026-12-25`) masuk `08:45` harus `Telat` (batas `08:00`).
- Tanggal Spesial dengan `target_group = 'all'` atau `target_group = 'staff'` dan `staff_shift_start = '10:00'` membuat Staff masuk `09:50` berstatus `Hadir`, sementara Tanggal Spesial dengan `target_group = 'cs'` tidak mengubah batas telat Staff.
- Input jam `14` pada tabel absensi web untuk karyawan **Staff** tidak boleh mengubah shift menjadi `Siang` (auto-detect hanya untuk Frontliner non-CS & non-Staff).
- `special_work_schedules` POST/PUT menolak format jam `staff_shift_start`/`staff_shift_end` yang tidak valid dengan HTTP `400`.

---

### Task 1: Schema, `attendanceSync.js` (`isStaffEmployee`, Saturday & Special Staff Schedule) & `settingsController.js`

**Files:**
- Modify: `backend/db.js:562-583` and `backend/db.js:1190-1205`
- Modify: `backend/utils/attendanceSync.js`
- Modify: `backend/controllers/settingsController.js`
- Test: `backend/test/special-schedules.test.js`

**Interfaces:**
- Produces: `isStaffEmployee(emp)`, `resolveEffectiveSchedule(dateStr, settings)` returning `{ ..., staff: { start, end, cutoff } }`, `computeStatus(shift, checkInTime, settings, isCs, effectiveSchedule, isStaff)`, `settingsController` supporting `staff_shift_start`, `staff_shift_end`, `staff_saturday_enabled`, `staff_saturday_start`, `staff_saturday_end`, `sunday_staff_start`, `sunday_staff_end`, and `special_work_schedules` supporting `target_group = 'staff'` + `staff_shift_start`/`staff_shift_end`.

- [ ] **Step 1: Write failing tests in `backend/test/special-schedules.test.js`**

Tambahkan test case:
1. Staff non-CS (`employee_type: 'Staff'`, `position: 'Admin'`) masuk `08:00` di hari biasa → `Hadir`, masuk `08:10` → `Telat`; di hari Sabtu masuk `08:50` → `Hadir` (batas `09:00`), masuk `09:05` → `Telat`.
2. Karyawan CS dengan `employee_type: 'Staff'`, `position: 'CS'` tetap ikut batas CS (bukan Staff).
3. `POST /api/settings/special-schedules` mendukung `target_group: 'staff'` dan `staff_shift_start: '10:00'`, `staff_shift_end: '16:00'`, serta menolak format jam invalid (`400`).
4. `PUT /api/settings` menyimpan `staff_shift_start`, `staff_shift_end`, `staff_saturday_enabled`, `staff_saturday_start`, `staff_saturday_end`, `sunday_staff_start`, `sunday_staff_end`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/test/special-schedules.test.js`
Expected: FAIL.

- [ ] **Step 3: Update `backend/db.js`, `backend/utils/attendanceSync.js`, and `backend/controllers/settingsController.js`**

- Di `db.js`: tambah `staff_shift_start TEXT`, `staff_shift_end TEXT` pada `special_work_schedules` (dan `ALTER TABLE` di `sunfishAlterColumns`).
- Di `attendanceSync.js`: tambah `isStaffEmployee(emp)` (`!isCsEmployee(emp) && /^staff$/i.test(emp.employee_type)`), perbarui `getShiftCutoff`, `resolveEffectiveSchedule` (prioritas: Special -> Sunday -> Saturday Staff -> Normal), dan `computeStatus` (parameter opsional `isStaff = false`).
- Di `settingsController.js`: tambah key setting Staff di `validateSettings` / `updateSettings`, tambah `staff_shift_start`/`staff_shift_end` dan `target_group` `'staff'` di `validateSpecialSchedulePayload`, `createSpecialSchedule`, dan `updateSpecialSchedule`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test backend/test/special-schedules.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/db.js backend/utils/attendanceSync.js backend/controllers/settingsController.js backend/test/special-schedules.test.js
git commit -m "feat(schedule): add Staff work schedule (08:00-16:00, Saturday 09:00) and special schedule support"
```

---

### Task 2: Attendance & Mobile Controllers (`attendanceController.js`, `mobileController.js`)

**Files:**
- Modify: `backend/controllers/attendanceController.js`
- Modify: `backend/controllers/mobileController.js`
- Test: `backend/test/special-schedules.test.js`

**Interfaces:**
- Consumes: `isStaffEmployee`, `computeStatus(..., isStaff)`, `resolveEffectiveSchedule` (Task 1).
- Produces: `GET /api/attendance/daily` & `/monthly` returning `is_staff` on rows and `staff_schedule` on response; `upsertDaily`, `createBackup` passing `isStaff`; `mobileController.checkIn` passing `isStaff` and `getMasterData` returning `staff_shift_schedule`.

- [ ] **Step 1: Write failing tests in `backend/test/special-schedules.test.js`**

Verifikasi `GET /api/attendance/daily` mengembalikan `staff_schedule: { start, end, cutoff }` dan `is_staff: true` pada row Staff non-CS, serta `GET /api/mobile/master-data` mengembalikan `staff_shift_schedule` tanpa memutus `shift_cutoffs` dan `cs_shift_cutoffs`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test backend/test/special-schedules.test.js`
Expected: FAIL.

- [ ] **Step 3: Update `attendanceController.js` and `mobileController.js`**

- Di `attendanceController.js`: hitung `isStaff = isStaffEmployee(emp)`, kirim ke `computeStatus`, sertakan `is_staff` pada row `GET /daily` & `/monthly` dan `staff_schedule: effective.staff` pada response.
- Di `mobileController.js`: hitung `isStaff = isStaffEmployee(emp)` di `checkIn` dan kirim ke `computeStatus`; di `getMasterData` sertakan `staff_shift_schedule: effective.staff` (backward compatible).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test backend/test/special-schedules.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/controllers/attendanceController.js backend/controllers/mobileController.js backend/test/special-schedules.test.js
git commit -m "feat(attendance,mobile): apply Staff schedule cutoffs in daily attendance and mobile check-in"
```

---

### Task 3: Frontend UI (`Settings.jsx` & `AttendanceManagement.jsx`) + Docs Sync

**Files:**
- Modify: `frontend/src/views/Settings.jsx`
- Modify: `frontend/src/views/AttendanceManagement.jsx`
- Modify: `docs/MOBILE_PENDING_UPDATES.md`

**Interfaces:**
- Consumes: `staff_shift_*`, `staff_saturday_*`, `sunday_staff_*`, `special_work_schedules.staff_shift_*`, `GET /api/attendance/daily` (`is_staff`, `staff_schedule`).

- [ ] **Step 1: Update `frontend/src/views/Settings.jsx`**

- Tambahkan state & form input untuk **Aturan Shift Staff (non-CS)**: Jam Kerja Normal (`staff_shift_start`, `staff_shift_end`), Khusus Hari Sabtu (`staff_saturday_enabled`, `staff_saturday_start`, `staff_saturday_end`), dan Jadwal Minggu Staff (`sunday_staff_start`, `sunday_staff_end`).
- Pada modal **Tanggal Spesial**, tambahkan opsi `target_group`: `staff` ("Khusus Staff") dan input `staff_shift_start` / `staff_shift_end` (serta tampilkan info jadwal Staff pada daftar tanggal spesial).

- [ ] **Step 2: Update `frontend/src/views/AttendanceManagement.jsx`**

- Gunakan `staffSchedule` (dari `res.staff_schedule`) dan `emp.is_staff` untuk:
  - Menampilkan pilihan shift khusus Staff (`Staff (08:00–16:00)` + `Fullday (2 Hari)`).
  - Menghitung `previewStatus` & `getLateMinutes` dengan cutoff `staffSchedule.cutoff`.
  - Mengecualikan `is_staff` dari auto-detect `14 -> Siang` (hanya Frontliner non-CS & non-Staff).
  - Menampilkan info batas masuk Staff di banner jadwal harian.

- [ ] **Step 3: Update `docs/MOBILE_PENDING_UPDATES.md`**

Tambahkan entri `[OPSIONAL]` untuk `staff_shift_schedule` di `GET /api/mobile/master-data`.

- [ ] **Step 4: Verify frontend build & full backend test suite**

Run: `cd frontend && npm run build && cd ../backend && npm test`
Expected: Vite build sukses & seluruh test backend PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/views/Settings.jsx frontend/src/views/AttendanceManagement.jsx docs/MOBILE_PENDING_UPDATES.md
git commit -m "feat(ui): add Staff schedule settings and attendance cutoff preview"
```
