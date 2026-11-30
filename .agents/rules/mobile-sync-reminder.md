---
trigger: always_on
---

# Aturan Wajib: Pengingat Sinkronisasi & Dokumentasi Mobile (Flutter)

Setiap kali pengguna menambahkan fitur baru, mengubah endpoint API, mengubah struktur data, atau mengembangkan fitur baru di Website/Backend **HRMv2**:

1. **Evaluasi Dampak ke Aplikasi Mobile (Flutter):**
   - Cek apakah perubahan tersebut berdampak ke aplikasi mobile Flutter (endpoint `/api/mobile/*`, autentikasi/sesi, field input/validasi, dropdown, atau fitur operasional lapangan).
   - Pastikan perubahan backend tetap *backward compatible* agar APK lama di lapangan tidak crash.
2. **Ingatkan Pengguna di Akhir Respons:**
   - Selalu sertakan bagian pengingat singkat apakah fitur baru tersebut **perlu** atau **opsional/tidak perlu** di-update di aplikasi Flutter.
3. **Siapkan / Perbarui Dokumentasi `.md` untuk Flutter:**
   - Perbarui daftar antrean di `docs/MOBILE_PENDING_UPDATES.md` dengan entri baru (tanggal, status `[WAJIB]` / `[OPSIONAL]`, ringkasan perubahan, endpoint/payload terkait, dan referensi file panduan).
   - Jika fitur baru cukup besar untuk mobile, buat atau perbarui file panduan `.md` khusus di folder `docs/` agar siap langsung dilanjutkan di project Flutter.
