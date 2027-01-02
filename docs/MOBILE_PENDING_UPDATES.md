# Daftar Antrean Update Aplikasi Mobile (Flutter HRMv2)

Dokumen ini menjadi catatan tunggal setiap perubahan fitur/API di Website & Backend HRMv2 yang perlu atau opsional untuk dilanjutkan di project aplikasi mobile **Flutter**.

> **Status Prioritas:**
> - **`[WAJIB]`** — Perubahan keamanan, autentikasi/sesi, atau kontrak API yang sebaiknya segera diterapkan di rilis APK berikutnya.
> - **`[OPSIONAL]`** — Peningkatan fitur/UX lapangan; APK lama tetap berjalan normal tanpa update ini.

---

## Antrean Update Saat Ini

- [ ] **`[OPSIONAL]` Preferensi Tema Desain Web Per-User (`ui_design`: `default` / `liquid-glass`)** *(2027-01-02)*
  - **Ringkasan:** Website & Backend kini menyimpan preferensi tema desain per akun pengguna (`admins.ui_design` dengan nilai `'default'` atau `'liquid-glass'`) lewat `PUT /api/auth/preferences`, serta mengembalikan `ui_design` di `POST /api/login` dan `GET /api/auth/me`. Fitur ini khusus tampilan web (`data-design="liquid-glass"`). Endpoint `/api/mobile/*` tidak berubah dan **100% *backward compatible*** dengan APK lama.
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Tidak ada perubahan wajib di Flutter. Jika suatu saat ingin menyinkronkan preferensi tema web dari HP, dapat membaca/mengirim `ui_design` lewat `GET /api/auth/me` dan `PUT /api/auth/preferences`.

- [ ] **`[OPSIONAL]` Hak Akses Individual Per-User (Lihat Saja / Read-Only vs Lihat & Edit)** *(2026-12-31)*
  - **Ringkasan:** Website & Backend kini mendukung pengaturan hak akses per individu (`menu_overrides_json`) di atas level/role: `Ikuti Level`, `Tidak Ada`, `Lihat Saja` (`view`), atau `Lihat & Edit` (`edit`). Endpoint `POST /api/mobile/login`, `POST /api/login`, `GET /api/auth/me`, dan `GET /api/mobile/me` tetap mengembalikan `menu_permissions` (array) dan kini menyertakan `menu_access` (peta `{ [menuKey]: 'view' | 'edit' }`). Jika user berstatus `view` mengirim mutasi (`POST`/`PUT`/`PATCH`/`DELETE`), backend menolak dengan `403` (`code: 'READ_ONLY_ACCESS'`). **100% *backward compatible*** dengan APK lama.
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Baca `menu_access` dari `/api/mobile/login` atau `/api/mobile/me` bila ingin menyembunyikan tombol tambah/edit/hapus di Flutter untuk menu yang berstatus `'view'`.
    2. Tangani respons `403 READ_ONLY_ACCESS` dengan menampilkan pesan dari `message` server.

- [ ] **`[OPSIONAL]` Jadwal Shift Khusus Staff (Non-CS) & Target Group `staff` di Tanggal Spesial** *(2026-12-30)*
  - **Ringkasan:** Website & Backend kini mendukung pengaturan jam kerja khusus **Staff (Non-CS)** (Senin–Jumat default `08:00–16:00`, Sabtu `09:00–16:00`, Minggu `08:00–16:00`) serta opsi `target_group: 'staff'` pada Tanggal Spesial. Karyawan CS tetap mengikuti aturan 3 Shift CS dan tidak terdeteksi sebagai Staff. Endpoint `GET /api/mobile/master-data` kini menyertakan `staff_shift_schedule`, sedangkan `GET /api/attendance/daily` mengembalikan `staff_schedule` dan flag `is_staff`. **100% *backward compatible*** dengan APK lama.
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Baca `staff_shift_schedule` dari `GET /api/mobile/master-data` bila ingin menampilkan info jam masuk/pulang Staff di layar Check-in Absensi atau ringkasan jadwal di HP.

- [ ] **`[WAJIB]` Persiapan Deploy Internet, `MOBILE_API_KEY` AKTIF & Hardening RBAC Mobile** *(2026-12-25)*
  - **Ringkasan:** `MOBILE_API_KEY` kini **AKTIF** di server (`.env` & `backend/.env`). Seluruh request `/api/mobile/*` dan alias `/api/*` (kecuali `/api/mobile/health`) **wajib** menyertakan header `X-Mobile-App-Key` — tanpa header valid server mengembalikan `403 INVALID_APP_KEY`. Selain itu, backend kini menerapkan Content-Security-Policy (CSP), `Permissions-Policy`, opt-in HSTS (`FORCE_HTTPS=true`), global rate limiting (`/api`: 300 req/menit/IP; import Excel: 15 req/15 menit/IP), validasi kredensial ketat (`username` maks 64, `password` maks 128), pengecekan transaksi atomik pada pembayaran pinjaman & pembatalan cuti, serta penegakan `requireMenu(...)` per modul di seluruh endpoint `/api/mobile/*` dan alias `/api/*` (100% *backward compatible* untuk role bawaan `master`, `admin`, `hr`, `finance`, `staff`, `frontliner`).
  - **Yang perlu dilakukan di Flutter:**
    1. **WAJIB** kirim header `X-Mobile-App-Key: <MOBILE_API_KEY>` pada seluruh request `/api/mobile/*` & alias `/api/*` (kecuali `/api/mobile/health`). Ambil nilainya langsung dari file `.env` server dan inject saat build via `--dart-define=MOBILE_API_KEY=...` (jangan di-hardcode atau di-commit ke repositori Git).
    2. Wajib gunakan `https://` untuk `baseUrl` di build rilis (`cleartextTrafficPermitted="false"` / ATS aktif).
    3. Tangani respons `403 FORBIDDEN_ROLE` dengan menampilkan pesan bahwa level/role akun tidak memiliki akses ke menu tersebut (terutama untuk level custom buatan Master).
    4. Tangani respons `429 Too Many Requests` dengan *backoff*/pesan retry ramah pengguna saat terkena global/sync rate limiting.
    5. Pastikan tidak ada input password > 128 karakter di form login dan tetap simpan token + `session_policy` hanya di `flutter_secure_storage`.
  - **Panduan Lengkap:** [`docs/MOBILE_SECURITY_REMEDIATION_GUIDE.md`](./MOBILE_SECURITY_REMEDIATION_GUIDE.md)

- [ ] **`[OPSIONAL]` Berkas & Dokumen Pendukung Karyawan (Terproteksi)** *(2026-12-24)*
  - **Ringkasan:** Website & Backend kini mendukung upload dan preview berkas pendukung karyawan (KTP, KK, Ijazah, Pas Foto, SIM, SKCK, NPWP, BPJS, Kontrak Kerja) per folder terisolasi `{id}_{nama}` di penyimpanan privat (`GET/POST /api/staff/:id/documents`, `GET /api/staff/:id/documents/:docId/file`, `DELETE /api/staff/:id/documents/:docId`). Tidak berdampak ke kontrak API mobile yang ada.
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Jika suatu saat ingin HR/Admin dapat melihat atau mengunggah berkas pendukung karyawan dari HP, integrasikan endpoint `/api/staff/:id/documents` dengan header `Authorization: Bearer <token>`.

- [ ] **`[WAJIB]` Manajemen Sesi Mobile, Idle Timeout, App Lock & Auto-Wipe Cache** *(2026-11-27)*
  - **Ringkasan:** Backend kini menerapkan `session_policy` dinamis dari Website, server-side idle timeout (`401 SESSION_IDLE_TIMEOUT`), `POST /api/mobile/session/refresh`, pelacakan perangkat (`mobile_sessions`), dan pencabutan sesi jarak jauh.
  - **Yang perlu dilakukan di Flutter:**
    1. Kirim metadata perangkat (`device_id`, `device_name`, `platform`, `app_version`) saat `POST /mobile/login`.
    2. Simpan `session_policy` dari `/mobile/login` & `/mobile/me` di `flutter_secure_storage`.
    3. Tangani `401 SESSION_IDLE_TIMEOUT` & `401 SESSION_REVOKED` dengan auto-logout + *wipe* cache baca lokal.
    4. Pasang *App Lock* (`local_auth`) saat app kembali dari *background* melebihi `app_lock_minutes`.
    5. Tambahkan *sliding refresh* ke `POST /mobile/session/refresh` saat sisa token `< 30 menit`.
  - **Panduan Lengkap:** [`docs/FLUTTER_SESSION_MANAGEMENT_GUIDE.md`](./FLUTTER_SESSION_MANAGEMENT_GUIDE.md)

- [ ] **`[OPSIONAL]` Absensi Backup Antar Cabang, Skema Tarif & Potongan Skema A** *(2026-12-24)*
  - **Ringkasan:** Website & Backend kini mendukung pencatatan sesi **Backup Antar Cabang** (`POST /api/attendance/backup`, `DELETE /api/attendance/backup/:id`) untuk shift Pagi/Siang (dan Sore untuk CS), pengaturan **Tarif Upah Backup** (`/api/settings/backup-rates`, default Bandung Rp 100.000 & Cimahi Rp 70.000 per shift), opsi **`charge_replaced` (Skema A)** agar biaya backup dapat dibebankan ke karyawan yang digantikan tanpa potongan absen ganda (`deduction_backup` pada `payroll_entries`), serta perhitungan otomatis **Bonus Backup** (`bonus_backup`). Endpoint mobile (`POST /api/mobile/attendance/checkin`) **100% *backward compatible*** tanpa perubahan wajib di APK.
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Jika suatu saat ingin karyawan input absen backup langsung dari HP, tambahkan opsi "Absen sebagai Backup" dengan pilihan `branch_id` tujuan, `replaced_employee_id`, serta flag opsional `charge_replaced`.
    2. Jika menampilkan rincian slip gaji di mobile, tampilkan baris potongan `deduction_backup` ("Potongan Dibackup") bila nilainya `> 0`.

- [ ] **`[OPSIONAL]` Shift `Fullday` (Bobot 2 Hari) & Karyawan Resign di Absensi/Payroll** *(2026-12-23)*
  - **Ringkasan:** `PUT /api/attendance/daily/:employeeId/:date` dan `POST /api/mobile/attendance/checkin` kini menerima shift `Fullday` (cutoff pagi, bobot 2 hari kerja di rekap bulanan). `GET /api/attendance/monthly` mengembalikan `days_fullday`, `effective_days`, `employee_status`, dan `resign_date`. Generate Payroll otomatis menghitung gaji prorata harian (`salary / hari_periode × effective_days`) tanpa tunjangan/bonus untuk karyawan yang resign di tengah periode. 100% *backward compatible* dengan APK lama.
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Tambahkan opsi shift `Fullday` pada dropdown shift di layar Check-in Absensi Flutter bila karyawan toko/CS melakukan absen Fullday dari HP.

- [ ] **`[OPSIONAL]` Status Absensi "Libur"** *(2026-12-23)*
  - **Ringkasan:** `PUT /api/attendance/daily/:employeeId/:date` kini mendukung status `Libur` (tanpa potongan absen/telat) dan `GET /api/attendance/monthly` mengembalikan `days_libur`. 100% *backward compatible* dengan APK lama.
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Tambahkan styling badge/warna khusus untuk status `Libur` di tampilan daftar/riwayat absensi Flutter bila belum ada fallback warna untuk status baru.

- [ ] **`[OPSIONAL]` Filter Area / Kota Cabang (Bandung / Cimahi) pada Absensi** *(2026-12-23)*
  - **Ringkasan:** `GET /api/attendance/daily`, `GET /api/attendance/monthly`, dan `GET /api/mobile/attendance/today` kini mendukung query parameter opsional `city` (contoh: `?city=Bandung` atau `?city=Cimahi`) serta mengembalikan `branch_city`. 100% *backward compatible* dengan APK lama.
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Tambahkan chip/filter kota (`Semua` / `Bandung` / `Cimahi`) di layar Absensi Hari Ini Flutter bila admin/SPV lapangan ingin memfilter per area kota.

- [ ] **`[OPSIONAL]` Jadwal Jam Kerja Khusus Hari Minggu & Tanggal Spesial (Lebaran/Hari Besar)** *(2026-12-19)*
  - **Ringkasan:** Backend & Website kini mendukung aturan jam kerja khusus Hari Minggu (`sunday_shift_enabled`, cakupan permanen atau bulan tertentu) serta Tanggal Spesial (`special_work_schedules`, termasuk opsi `is_free_late` / Bebas Telat). Prioritas otomatis: **Tanggal Spesial → Hari Minggu → Normal (Senin–Sabtu)**. `POST /api/mobile/attendance/checkin` **otomatis** memakai jadwal efektif di server tanpa perlu update APK (*100% backward compatible*).
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Tampilkan label `schedule_info.label` dari `GET /api/mobile/attendance/today` di layar Absensi Flutter jika ingin karyawan melihat info jadwal khusus (Minggu/Lebaran) di HP.

- [ ] **`[OPSIONAL]` Absensi 3 Shift Otomatis Khusus Karyawan CS (Pagi 06:30–12:00, Siang 11:30–17:00, Sore 16:30–22:00)** *(2026-12-01)*
  - **Ringkasan:** Backend & Website kini otomatis mendeteksi karyawan CS (jabatan `CS` / `Customer Service` atau cabang `CS`) dan menerapkan 3 shift (`Pagi` batas `06:30`, `Siang` batas `11:30`, `Sore` batas `16:30`), sedangkan non-CS tetap 2 shift (`Pagi` `06:30`, `Siang` `14:30`). Endpoint `POST /api/mobile/attendance/checkin` sudah menerima `shift: "Sore"` untuk CS, dan `GET /api/mobile/master-data` kini menyertakan `cs_shift_cutoffs` & `cs_shift_schedules` (*backward compatible*).
  - **Yang perlu dilakukan di Flutter (jika CS absen lewat HP):**
    1. Tampilkan pilihan 3 shift (`Pagi`, `Siang`, `Sore`) di layar Check-in Absensi saat karyawan yang dipilih berstatus CS (`position` mengandung `CS` atau cabang `CS`).

- [ ] **`[OPSIONAL]` Kunjungan Outlet: Pilihan "Perlu Action / Laporan Saja" & Penyelesaian Action** *(2026-11-30)*
  - **Ringkasan:** Website & Backend kini mendukung flag `needs_action` pada `outlet_visits` (otomatis membuat `outlet_action_items` jika perlu action), pop-up Detail Kunjungan beserta daftar action & log aktivitas, serta pelacakan `completed_by` & `completed_at` saat action diselesaikan. Endpoint `/api/mobile/sync/visit` **tetap 100% *backward compatible*** (`needs_action` default `0`).
  - **Yang perlu dilakukan di Flutter (opsional):**
    1. Tambahkan toggle "Laporan Saja" vs "Perlu Action" di form Kunjungan GA di Flutter bila ingin tim lapangan bisa langsung menandai kunjungan yang butuh tindak lanjut.

- [ ] **`[OPSIONAL]` Level User Custom & Hak Akses Menu Dinamis (`menu_permissions`)** *(2026-11-30)*
  - **Ringkasan:** Website & Backend kini mendukung level user preset (`master`, `admin`, `hr`, `finance`, `staff`, `frontliner`) maupun level custom buatan Master dengan kustomisasi menu bebas. `POST /api/mobile/login` dan `GET /api/mobile/me` kini ikut mengembalikan `role_name` dan array `menu_permissions` (100% *backward compatible* — APK lama tetap jalan normal).
  - **Yang perlu dilakukan di Flutter (opsional jika ingin menu di HP ikut mengikuti kustomisasi Master):**
    1. Simpan `role_name` & `menu_permissions` dari response `/mobile/login` & `/mobile/me`.
    2. Tampilkan/sembunyikan tab/menu di Flutter (mis. `absensi`, `cuti`, `klaim`, `aktivitas_outlet`, `assets`, `karyawan`) berdasarkan `menu_permissions.contains(...)`.
    3. Tampilkan `role_name` di halaman Profil aplikasi mobile agar label level custom tampil rapi.

- [ ] **`[OPSIONAL]` Edit Aset Lengkap & Tampilan Log Aktivitas User** *(2026-11-30)*
  - **Ringkasan:** Website & Backend kini mendukung form edit aset lengkap serta tabel permanen `outlet_activity_logs` (`GET /api/outlet-activity/logs`). Data sync dari mobile (`POST /mobile/sync/asset`, `/sync/visit`, `/sync/incident`) **sudah otomatis tercatat** di log server tanpa perlu perubahan di APK.
  - **Yang perlu dilakukan di Flutter (opsional jika nanti tim lapangan butuh di HP):**
    1. Tidak ada perubahan wajib; APK saat ini 100% kompatibel.
    2. Opsional: tambahkan layar lihat riwayat log aset (`GET /api/assets/:id`) atau log aktivitas jika dibutuhkan di HP.

---

## Riwayat Selesai (Sudah Diterapkan di Flutter)
*(Pindahkan item ke sini dan ubah menjadi `[x]` setelah selesai diterapkan & dirilis di APK Flutter.)*
