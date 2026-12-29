# Backup Outlet Cash Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mendukung pencatatan sesi backup karyawan dari cabang lain yang dibayar tunai dari kas operasional outlet (`outlet_cash`) tanpa masuk ke payroll pusat (`bonus_backup`) dan tanpa menambah beban ganda di Laporan Keuangan Outlet.

**Architecture:** Tambah kolom `payment_source` (`'payroll'` | `'outlet_cash'`, default `'payroll'`) pada tabel `attendance_backups`. Filter `sumBackupPay` dan `getBackupExtraDays` agar hanya menghitung `'payroll'`, sambil menambahkan field referensi `backup_outlet_cash` (`{ total, shifts }`) di `getOutletReport` tanpa mengubah rumus `total_beban`, lalu memperbarui form input backup dan tabel Laporan Keuangan Konter di frontend.

**Tech Stack:** Node.js, Express, SQLite (`sqlite3`), `node --test` + `supertest`, React (Vite).

**Spec:** [2026-12-29-backup-outlet-cash-design.md](file:///Users/wisnuwar/Documents/Coding/HRMv2/docs/superpowers/specs/2026-12-29-backup-outlet-cash-design.md)

## Global Constraints

- Backward compatible: data lama di `attendance_backups` otomatis bernilai `'payroll'`, dan request `POST /api/attendance/backup` tanpa `payment_source` tetap dianggap `'payroll'`.
- Jika `payment_source === 'outlet_cash'`, `charge_replaced` wajib dipaksa `0` (tidak memotong gaji karyawan lain).
- `total_beban` di `getOutletReport` tetap `gaji + sewa + operasional` (tidak boleh menjumlahkan `backup_outlet_cash` agar tidak dobel hitung).
- Tidak ada perubahan pada endpoint `/api/mobile/*`.

## Review Focus

- Input `payment_source` tidak valid (mis. `'cash'` atau `'abc'`) pada `POST /api/attendance/backup` harus ditolak dengan HTTP `400`, bukan tersimpan sebagai nilai liar atau diam-diam menjadi `'payroll'`.
- Mengirim `payment_source: 'outlet_cash'` bersamaan dengan `replaced_employee_id` dan `charge_replaced: true` harus memaksa `charge_replaced = 0` sehingga karyawan yang digantikan tidak terpotong gajinya.
- Sesi backup `outlet_cash` pada hari libur karyawan (tidak ada `daily_attendance` pada tanggal itu) tidak boleh dihitung oleh `getBackupExtraDays` maupun `sumBackupPay` (termasuk jika karyawan resign di tengah periode).
- Sesi backup `outlet_cash` dengan status `Alpa` / `Izin` / `Sakit` (jika ada) tidak boleh ikut terhitung di ringkasan `backup_outlet_cash` pada `getOutletReport` (hanya `status IN ('Hadir', 'Telat')`).
- Pada `getOutletReport`, cabang dengan `0` sesi `outlet_cash` tetap mengembalikan `backup_outlet_cash: { total: 0, shifts: 0 }` dan tidak mengubah `total_beban` maupun `laba_rugi`.

---

### Task 1: Schema Migration, `backupRates.js` Filter & `createBackup` Validation

**Files:**
- Modify: `backend/db.js:614-635` and `backend/db.js:1190-1202`
- Modify: `backend/utils/backupRates.js:44-70`
- Modify: `backend/controllers/attendanceController.js:60-90` and `backend/controllers/attendanceController.js:120-217`
- Test: `backend/test/backup-attendance.test.js`

**Interfaces:**
- Produces: `attendance_backups.payment_source` (`'payroll' | 'outlet_cash'`), `POST /api/attendance/backup` accepting `payment_source`, `GET /api/attendance/daily` returning `payment_source` on `backup_sessions`, `sumBackupPay` & `getBackupExtraDays` filtering `COALESCE(payment_source, 'payroll') = 'payroll'`.

- [ ] **Step 1: Write failing tests in `backend/test/backup-attendance.test.js`**

Tambahkan test case di `backend/test/backup-attendance.test.js`:
1. `POST /api/attendance/backup` dengan `payment_source: 'invalid'` mengembalikan `400`.
2. `POST /api/attendance/backup` dengan `payment_source: 'outlet_cash'`, `replaced_employee_id: replacedEmpId`, `charge_replaced: true` menyimpan `payment_source === 'outlet_cash'` dan memaksa `charge_replaced === 0`.
3. `GET /api/attendance/daily?date=...` mengembalikan `payment_source` di `backup_sessions`.
4. `sumBackupPay(empId, start, end)` dan `getBackupExtraDays(empId, start, end)` mengecualikan sesi `outlet_cash` (hanya menghitung sesi `payroll`).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && node --test test/backup-attendance.test.js`
Expected: FAIL (validasi `payment_source` belum ada dan `sumBackupPay`/`getBackupExtraDays` masih menghitung `outlet_cash`).

- [ ] **Step 3: Add `payment_source` column in `backend/db.js`**

Tambahkan `payment_source TEXT NOT NULL DEFAULT 'payroll'` pada `CREATE TABLE IF NOT EXISTS attendance_backups` dan tambahkan `'ALTER TABLE attendance_backups ADD COLUMN payment_source TEXT NOT NULL DEFAULT \'payroll\''` pada array `sunfishAlterColumns`.

- [ ] **Step 4: Filter `sumBackupPay` and `getBackupExtraDays` in `backend/utils/backupRates.js`**

Tambahkan `AND COALESCE(payment_source, 'payroll') = 'payroll'` pada query `sumBackupPay` dan `AND COALESCE(ab.payment_source, 'payroll') = 'payroll'` pada query `getBackupExtraDays`.

- [ ] **Step 5: Support `payment_source` in `backend/controllers/attendanceController.js`**

- Di `GET` (`backupSql`), pilih `ab.payment_source`.
- Di `createBackup`: baca `paymentSource = req.body.payment_source ? String(req.body.payment_source).trim() : 'payroll'`. Validasi harus `'payroll'` atau `'outlet_cash'` (jika tidak, return `400`). Jika `paymentSource === 'outlet_cash'`, paksa `chargeReplaced = 0`. Simpan `paymentSource` pada `INSERT INTO attendance_backups`.

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd backend && node --test test/backup-attendance.test.js`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add backend/db.js backend/utils/backupRates.js backend/controllers/attendanceController.js backend/test/backup-attendance.test.js
git commit -m "feat(attendance): add payment_source outlet_cash for backup shifts"
```

---

### Task 2: Outlet Financial Report Reference (`backup_outlet_cash`)

**Files:**
- Modify: `backend/controllers/financialController.js:1-68`
- Test: `backend/test/backup-attendance.test.js`

**Interfaces:**
- Consumes: `attendance_backups.payment_source` (Task 1), `getPeriodDateRange` from `backend/utils/payrollCalc.js`, `getSettings` from `backend/utils/settings.js` (or `settings` table query).
- Produces: `GET /api/financial/outlet?period=YYYY-MM` response item includes `backup_outlet_cash: { total: number, shifts: number }`, while `total_beban` remains `gaji + sewa + operasional`.

- [ ] **Step 1: Write failing test in `backend/test/backup-attendance.test.js`**

Tambahkan test case yang memanggil `GET /api/financial/outlet?period=YYYY-MM` setelah ada sesi backup `outlet_cash` (status `Hadir`) dan sesi `payroll` di cabang tujuan:
- Memastikan `backup_outlet_cash.total` dan `backup_outlet_cash.shifts` hanya menghitung sesi `outlet_cash` (`Hadir`/`Telat`) di cabang tujuan pada rentang tanggal periode tersebut.
- Memastikan `total_beban` tetap `gaji + sewa + operasional` (tidak ditambah `backup_outlet_cash.total`).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && node --test test/backup-attendance.test.js`
Expected: FAIL (`backup_outlet_cash` undefined).

- [ ] **Step 3: Implement `backup_outlet_cash` in `backend/controllers/financialController.js`**

Di `getOutletReport`:
- Ambil `payroll_period_start_day` (default `29`) & `payroll_period_end_day` (default `28`) dari `settings` dan hitung `{ startDate, endDate }` via `getPeriodDateRange(period, startDay, endDay)`.
- Untuk setiap `branch`, query `SELECT COALESCE(SUM(rate_amount), 0) AS total, COUNT(*) AS shifts FROM attendance_backups WHERE branch_id = ? AND date BETWEEN ? AND ? AND status IN ('Hadir', 'Telat') AND payment_source = 'outlet_cash'`.
- Sertakan `backup_outlet_cash: { total: Math.round(bkpOutletRow?.total || 0), shifts: bkpOutletRow?.shifts || 0 }` pada setiap item `results` tanpa mengubah rumus `total_beban` dan `laba_rugi`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && node --test test/backup-attendance.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/controllers/financialController.js backend/test/backup-attendance.test.js
git commit -m "feat(financial): expose backup_outlet_cash reference in outlet report"
```

---

### Task 3: Frontend Web UI (`AttendanceManagement.jsx` & `LaporanKeuanganKonter.jsx`)

**Files:**
- Modify: `frontend/src/views/AttendanceManagement.jsx`
- Modify: `frontend/src/views/LaporanKeuanganKonter.jsx`

**Interfaces:**
- Consumes: `POST /api/attendance/backup` (`payment_source`), `backup_sessions[].payment_source`, `GET /api/financial/outlet` (`backup_outlet_cash`).

- [ ] **Step 1: Update form & list backup di `frontend/src/views/AttendanceManagement.jsx`**

- Tambah `payment_source: 'payroll'` pada state `backupForm` (default `'payroll'`).
- Di modal backup, tambah pilihan `Sumber Bayar` (`Payroll Pusat` vs `Kas Operasional Outlet`).
- Saat `payment_source === 'outlet_cash'`, sembunyikan/nonaktifkan opsi `Potong gaji karyawan yang digantikan` (`charge_replaced = false`) dan kirim `payment_source` pada `attendanceApi.createBackup(...)`.
- Di tabel/kartu daftar `backup_sessions`, tampilkan badge singkat `Kas Outlet` jika `b.payment_source === 'outlet_cash'` (dan `Payroll` jika `'payroll'`).

- [ ] **Step 2: Update info referensi di `frontend/src/views/LaporanKeuanganKonter.jsx`**

- Pada baris/kolom `Operasional` di tabel Laporan Keuangan Konter, jika `(row.backup_outlet_cash?.shifts || 0) > 0`, tampilkan teks referensi kecil di bawah input operasional: `Termasuk ref. backup kas outlet: {shifts} shift (Rp {total})` tanpa mengubah perhitungan `total_beban` atau `laba_rugi`.

- [ ] **Step 3: Verify frontend build & full backend test suite**

Run: `cd frontend && npm run build && cd ../backend && npm test`
Expected: Build sukses tanpa error dan seluruh test backend PASS.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/views/AttendanceManagement.jsx frontend/src/views/LaporanKeuanganKonter.jsx
git commit -m "feat(ui): add outlet cash backup source and financial reference"
```
