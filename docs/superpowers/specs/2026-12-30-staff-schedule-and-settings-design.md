# Desain: Jadwal Kerja Staff (08:00–16:00, Sabtu 09:00) & Pengaturan Shift Lengkap

**Tanggal:** 2026-12-30  
**Ukuran Perubahan:** Perubahan kecil-menengah (*small-medium change*)

## Tujuan & Latar Belakang
Saat ini HRMv2 baru memisahkan jadwal kerja **CS (3 shift)** dan **Reguler / Frontliner (Pagi 06:30 / Siang 14:30)**, sehingga karyawan `Staff` non-CS masih memakai batas telat Frontliner. Selain itu, aturan **Tanggal Spesial** (`special_work_schedules`) belum memiliki kolom jam kerja khusus `Staff`.

Perubahan ini menambahkan:
1. Jadwal kerja khusus **Staff (non-CS)**: Senin–Jumat `08:00–16:00`, dan khusus **Sabtu** masuk pukul `09:00` (`09:00–16:00`).
2. Pengaturan terpusat di menu **Pengaturan** untuk semua kategori karyawan (**Frontliner**, **CS**, **Staff**), **Jadwal Minggu**, dan **Tanggal Spesial** (berlaku untuk semua karyawan: Frontliner, CS, dan Staff, atau per grup target).

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Membedakan `isStaffEmployee(emp)` (`employee_type === 'Staff'` dan **bukan** `isCsEmployee(emp)`).
  - Menambahkan pengaturan jam kerja Staff normal (`staff_shift_start` = `'08:00'`, `staff_shift_end` = `'16:00'`), Staff hari Sabtu (`staff_saturday_enabled` = `'1'`, `staff_saturday_start` = `'09:00'`, `staff_saturday_end` = `'16:00'`), dan Staff hari Minggu (`sunday_staff_start` = `'08:00'`, `sunday_staff_end` = `'16:00'`).
  - Menambahkan kolom `staff_shift_start` dan `staff_shift_end` pada `special_work_schedules` serta opsi `target_group = 'staff'` (di samping `'all'`, `'regular'`, `'cs'`).
  - Memakai cutoff Staff di `computeStatus`, `getShiftCutoff`, `resolveEffectiveSchedule`, `AttendanceManagement.jsx`, dan `mobileController.js` (check-in & info cutoff).
- **Non-Goals:**
  - Tidak mengubah alur shift Frontliner (2 shift) maupun CS (3 shift) yang sudah berjalan.
  - Tidak memaksa karyawan CS yang memiliki `employee_type = 'Staff'` untuk ikut jadwal Staff (prioritas tetap `isCsEmployee` lebih dulu).
- **Anti-Goals:**
  - Karyawan CS terdeteksi sebagai Staff hanya karena `employee_type = 'Staff'`.
  - Auto-detect shift `14 -> Siang` menimpa shift Staff (auto-detect hanya untuk Frontliner non-CS & non-Staff).

## Pendekatan yang Dipilih
- **Memperluas `system_settings`, `special_work_schedules`, dan `resolveEffectiveSchedule` secara backward-compatible:**
  - Semua setting baru memiliki nilai default (`08:00–16:00`, Sabtu `09:00–16:00`) dan di-seed otomatis di `db.js`.
  - `resolveEffectiveSchedule(dateStr, settings)` mengembalikan objek `{ regular, cs, staff }` dengan urutan prioritas:
    1. `special_work_schedules` aktif pada tanggal tersebut (berlaku untuk semua karyawan `'all'` atau grup tertentu).
    2. `sunday` jika hari Minggu dan `sunday_shift_enabled = '1'`.
    3. `saturday` khusus Staff jika hari Sabtu dan `staff_saturday_enabled = '1'` (`09:00–16:00`).
    4. `normal` (Senin–Jumat, atau Sabtu untuk Frontliner/CS).
  - Di `AttendanceManagement.jsx`:
    - Untuk Staff non-CS, dropdown shift menampilkan `Staff (08:00–16:00)` (atau jam efektif hari itu) dan `Fullday (2 Hari)`, serta tidak ikut auto-detect `14 -> Siang`.
    - `GET /api/attendance/daily` dan `GET /api/attendance/monthly` mengembalikan `staff_schedule` (`{ start, end, cutoff }`) agar preview status & hitung menit telat di frontend akurat.
  - Di `Settings.jsx`:
    - Merapikan bagian Pengaturan Jam Kerja & Shift menjadi kartu yang jelas untuk **Frontliner (Reguler)**, **CS (3 Shift)**, **Staff (Senin–Jumat & Khusus Sabtu)**, **Jadwal Hari Minggu**, dan **Tanggal Spesial (Semua Karyawan: Frontliner, CS, Staff)**.
  - Di `mobileController.js`:
    - `checkIn` dan endpoint home/status memakai `isStaffEmployee` (setelah `isCsEmployee`) dan menyertakan `staff_shift_cutoff` secara backward compatible di payload.

## Dampak Mobile (Flutter)
- **Opsional / Backward Compatible:** Field baru `staff_shift_cutoff` ditambahkan di response `/api/mobile/*` tanpa mengubah field lama (`shift_cutoffs`, `cs_shift_cutoffs`), dan perhitungan telat di backend `checkIn` otomatis berlaku untuk Staff.
