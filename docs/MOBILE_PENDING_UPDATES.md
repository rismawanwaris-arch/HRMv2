# Daftar Antrean Update Aplikasi Mobile (Flutter HRMv2)

Dokumen ini menjadi catatan tunggal setiap perubahan fitur/API di Website & Backend HRMv2 yang perlu atau opsional untuk dilanjutkan di project aplikasi mobile **Flutter**.

> **Status Prioritas:**
> - **`[WAJIB]`** — Perubahan keamanan, autentikasi/sesi, atau kontrak API yang sebaiknya segera diterapkan di rilis APK berikutnya.
> - **`[OPSIONAL]`** — Peningkatan fitur/UX lapangan; APK lama tetap berjalan normal tanpa update ini.

---

## Antrean Update Saat Ini

- [ ] **`[WAJIB]` Manajemen Sesi Mobile, Idle Timeout, App Lock & Auto-Wipe Cache** *(2026-11-27)*
  - **Ringkasan:** Backend kini menerapkan `session_policy` dinamis dari Website, server-side idle timeout (`401 SESSION_IDLE_TIMEOUT`), `POST /api/mobile/session/refresh`, pelacakan perangkat (`mobile_sessions`), dan pencabutan sesi jarak jauh.
  - **Yang perlu dilakukan di Flutter:**
    1. Kirim metadata perangkat (`device_id`, `device_name`, `platform`, `app_version`) saat `POST /mobile/login`.
    2. Simpan `session_policy` dari `/mobile/login` & `/mobile/me` di `flutter_secure_storage`.
    3. Tangani `401 SESSION_IDLE_TIMEOUT` & `401 SESSION_REVOKED` dengan auto-logout + *wipe* cache baca lokal.
    4. Pasang *App Lock* (`local_auth`) saat app kembali dari *background* melebihi `app_lock_minutes`.
    5. Tambahkan *sliding refresh* ke `POST /mobile/session/refresh` saat sisa token `< 30 menit`.
  - **Panduan Lengkap:** [`docs/FLUTTER_SESSION_MANAGEMENT_GUIDE.md`](./FLUTTER_SESSION_MANAGEMENT_GUIDE.md)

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
