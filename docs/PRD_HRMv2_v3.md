# PRD — HRMv2: Sistem HRM, HRGA & Payroll Terintegrasi

**Versi dokumen:** 3.0 (rangkuman ulang dari kode + semua dokumen)
**Tanggal:** 26 Desember 2026
**Perusahaan:** CV. Asya Bisnis Indonesia (jaringan konter pulsa + gudang, area Bandung & Cimahi)
**Sumber yang dibaca:** `prd.md` (v2.0, 29 Sep 2026), `dokumentasi.md`, `seleksi-frontliner-konter-pulsa.md`, seluruh `docs/*.md`, `backend/` (routes, controllers, utils, db.js, 21 file test), `frontend/src/` (26 view), dan git log (67 commit).

> [!NOTE]
> `prd.md` v2.0 masih akurat untuk modul inti (M0–M15), tetapi **sudah tertinggal**: belum mencakup Cuti, Lembur/Klaim/THR, Pinjaman, BPJS/PPh 21, Aset GA, Aktivitas Outlet, API Mobile, RBAC custom, Berkas Karyawan, dan hardening keamanan. Beberapa klaimnya juga tidak sesuai dengan kode (lihat §8).

---

## 1. Ringkasan Produk

HRMv2 adalah sistem internal berbasis web (dan backend untuk aplikasi Android Flutter) yang mencakup seluruh siklus karyawan di jaringan konter retail: **rekrutmen → karyawan → absensi → payroll → laporan keuangan cabang**, ditambah operasional **HRGA** (aset, kunjungan outlet, insiden) dan **layanan mandiri karyawan** (cuti, lembur, reimbursement) lewat mobile.

### Tujuan bisnis
1. Menyatukan data rekrutmen, karyawan, absensi, dan penggajian dalam satu sumber data.
2. Menghitung payroll otomatis (absensi, denda telat, kasbon, BPJS, PPh 21 TER, lembur, THR).
3. Membuat laporan P&L per konter/gudang dan konsolidasi secara otomatis dari data HR.
4. Mendukung tim lapangan (GA / supervisor) yang bekerja offline lewat aplikasi Android.

### Pengguna & Role
| Role (preset) | Akses default |
|---|---|
| `master` (Owner) | Semua menu, Settings, Audit Log, Manajemen User & Level |
| `admin` | Dashboard, karyawan, cabang, aktivitas outlet, aset, absensi, disiplin, cuti, klaim, rekrutmen, master dropdown |
| `hr` | Dashboard, karyawan, cabang, absensi, disiplin, cuti, klaim, rekrutmen |
| `finance` | Dashboard, karyawan, cabang, absensi, payroll, laporan, disiplin, cuti, pinjaman, klaim, aktivitas outlet, aset |
| `staff` | Dashboard, absensi, cuti, klaim, aktivitas outlet, aset, rekrutmen |
| `frontliner` | Dashboard, absensi, cuti, klaim, aktivitas outlet, aset |
| *Custom* | Dibuat Master, menu dipilih bebas dari 17 kunci menu (`backend/utils/rolePermissions.js`) |

---

## 2. Arsitektur & Teknologi

| Layer | Teknologi |
|---|---|
| Frontend web | React 19 + Vite 8, jsPDF + autotable (tanpa router library, navigasi berbasis state di `App.jsx`) |
| Backend | Node.js + Express 4, SQLite3 (`recruitment.db`), Multer, SheetJS (`xlsx`) |
| Auth | Token HMAC-SHA256 custom, `token_version` untuk pencabutan sesi, bcrypt |
| Enkripsi PII | AES-256-GCM + HMAC blind index untuk NIK |
| AI | Google Gemini (parsing CV pelamar, model fallback) |
| Mobile | Aplikasi Flutter Android **(repo terpisah)**, offline-first, konsumsi `/api/mobile/*` (API v2.0) |
| Deployment | Docker single container di **ZimaOS**, port **5002**, volume `/app/data`, akses via **Tailscale** (`100.103.255.45`) |
| Testing | `node --test` + supertest — **118 test, semua lulus** (dijalankan 26 Des 2026) |

```mermaid
flowchart LR
  R["Rekrutmen + Ujian Online + AI CV"] -->|Hired / promote| K["Karyawan"]
  C["Cabang (Konter/Gudang)"] --- K
  K --> A["Absensi harian, shift, backup"]
  CU["Cuti"] -->|sinkron status Cuti| A
  A --> P["Payroll (BPJS, PPh21, lembur, THR, pinjaman)"]
  L["Lembur & Reimbursement"] --> P
  PJ["Kasbon & Pinjaman"] --> P
  P --> LK["Laporan Konter / Gudang"]
  A -->|ASBEN denda telat| LK
  C -->|sewa| LK
  LK --> KS["Konsolidasi"]
  M["Flutter Android"] -->|/api/mobile| A
  M -->|sync offline| GA["Aset & Aktivitas Outlet GA"]
```

---

## 3. Status Fitur — Ringkasan

Legenda: ✅ Selesai (backend + UI web + ada test) · 🟡 Sebagian (ada celah fungsional) · ⏳ Backend siap, klien belum · ❌ Belum ada

| # | Modul | Status | Catatan singkat |
|---|---|:-:|---|
| M0 | Autentikasi, Sesi & Keamanan | ✅ | Login web/mobile, revoke sesi, rate limit, CSP, HSTS opt-in |
| M0b | Manajemen User & Level (RBAC dinamis) | ✅ | Level custom + `requireMenu` di backend |
| M1 | Rekrutmen (pipeline 8 tahap dinamis) | ✅ | Plus import Excel/Google Form, dokumen kandidat |
| M1b | Upload Pelamar + Parser CV Gemini | ✅ | Butuh `GEMINI_API_KEY` |
| M1c | Asesmen Eksternal (MathSimple / AppKaryawanBaru) | ✅ | Import hasil tes matematika & psikotes |
| M2 | Manajemen Karyawan | ✅ | 37+ atribut, PII terenkripsi, import Excel, riwayat |
| M2b | Kontrak & Riwayat (alert, perpanjang, PKWT→PKWTT) | ✅ | `employee_history` sebagai jejak audit |
| M2c | Karyawan Resign & Keluar | ✅ | Alasan + catatan, prorata di payroll |
| M2d | Berkas Pendukung Karyawan | ✅ | Penyimpanan privat per folder `{id}_{nama}` |
| M3 | Manajemen Cabang | ✅ | Kota, koordinat geofence, sewa, petshop, import Excel |
| M4 | Absensi | ✅ | Harian per shift, CS 3 shift, Fullday, Libur, Minggu & tanggal spesial, backup antar cabang |
| M5 | Cuti & Saldo Cuti | ✅ | Kuota, cek tumpang tindih, sinkron ke absensi, rollback saat batal |
| M6 | Lembur, Reimbursement & THR | ✅ | Lembur PP 35/2021, klaim dengan struk, preview/apply THR |
| M7 | Kasbon & Pinjaman | ✅ | Cicilan otomatis dipotong saat payroll diajukan |
| M8 | Payroll & Slip Gaji | 🟡 | Hitung lengkap + slip PDF. **Approve/Reject oleh Owner belum ada** |
| M9 | Laporan Keuangan Konter | 🟡 | Komponen otomatis jalan. **Finalisasi/kunci belum ada** |
| M10 | Laporan Keuangan Gudang | 🟡 | Sama: **belum ada finalisasi/kunci** |
| M11 | Laporan Konsolidasi | ✅ | Export PDF |
| M12 | Disiplin & Pelanggaran (SP-1..3) | ✅ | Statistik, resolve |
| M13 | Aktivitas GA (Kunjungan, Insiden, Action Item, Log) | ✅ | Ringkasan harian, laporan WhatsApp, riwayat cabang |
| M14 | Inventaris & Aset GA | ✅ | CRUD, mutasi, servis, penggantian, riwayat log |
| M15 | Pengaturan Sistem | ✅ | Periode payroll, shift, denda, jadwal khusus, tarif backup, kebijakan sesi mobile |
| M16 | Master Dropdown (Web + Mobile) | ✅ | Opsi dropdown dari satu sumber |
| M17 | Dashboard HRD & Master | ✅ | Analitik, redaksi data sensitif per role |
| M18 | Portal Ujian Online & Bank Soal | ✅ | Ujian rekrutmen (stage 2) & pelatihan (stage 6), publik via kode |
| M19 | Audit Log | ✅ | Khusus Master |
| M20 | API Mobile v2.0 (backend) | ✅ | 37 endpoint + alias lama untuk APK lama |
| M21 | Aplikasi Flutter Android | ⏳ | **11 item antrean belum diterapkan** (3 WAJIB) |

---

## 4. Detail Fitur yang Sudah Jadi

### M0 — Autentikasi, Sesi & Keamanan
- Login web `POST /api/login`, login mobile `POST /api/mobile/login` (metadata perangkat), logout, ganti password (mencabut semua sesi).
- `token_version` → pencabutan sesi instan; Master dapat **Cabut Sesi** per akun, per perangkat mobile, atau semua perangkat.
- **Kebijakan sesi mobile dinamis** (diatur di Website): TTL token, idle timeout di server (`401 SESSION_IDLE_TIMEOUT`), app lock, TTL cache offline, wipe cache, single device mode. Tabel `mobile_sessions`.
- Hardening: Helmet + CSP, `Permissions-Policy`, HSTS opt-in (`FORCE_HTTPS`), rate limit global 300/menit, login 10/15 menit, import Excel 15/15 menit, sync 120/menit; `Cache-Control: no-store`; validasi magic bytes upload; IDOR ownership check; `X-Mobile-App-Key` **aktif**; `/docs` khusus Master; 404 JSON ketat untuk `/api/*`.

### M0b — Manajemen User & Level
- CRUD akun admin, ganti role, reset password, hapus.
- Level preset (6) + level custom dengan pilihan menu; role sistem tidak bisa dihapus, permission Master terlindungi.
- Backend menegakkan akses per modul lewat `requireMenu(...)` di web & mobile.

### M1 — Rekrutmen
- Pipeline dinamis (tambah/edit/nonaktifkan/urutkan): Administrasi → Tes Tertulis → Simulasi → Wawancara HRD → Wawancara User → MCU & Referensi → Offering → Onboarding (sesuai `seleksi-frontliner-konter-pulsa.md`).
- Evaluasi per tahap (tabel khusus stage 1–7 + evaluasi generik untuk tahap custom).
- Dokumen kandidat (upload/preview/hapus), import Excel & format respons Google Form, deduplikasi nama.
- **Upload Pelamar + Gemini**: parsing CV (PDF/gambar) menjadi data kandidat terstruktur dan screening terhadap standar HRD.
- **Asesmen Eksternal**: impor hasil MathSimple (skor, jumlah pindah tab) & psikotes (logika, sikap, aptitude, kognitif), bisa ditautkan ke kandidat/karyawan, mendukung bulk.

### M2 — Karyawan
- Profil lengkap (pribadi, kontak, keluarga, kesehatan, pendidikan, keuangan, pekerjaan, PTKP, flag BPJS/PPh21).
- Kolom PII terenkripsi: NIK, NPWP, rekening, BPJS, riwayat kesehatan, alergi, obat.
- Promosi kandidat Hired → karyawan; import Excel sinkron ke kandidat & karyawan dengan pencocokan cabang otomatis.
- Alert kontrak habis, perpanjang kontrak, konversi tetap, riwayat karyawan.
- Menu Resign & Keluar (alasan resign/PHK, catatan).
- Berkas pendukung (KTP, KK, Ijazah, Pas Foto, SIM, SKCK, NPWP, BPJS, Kontrak) di penyimpanan privat.

### M3 — Cabang
- Kode unik, kota (Bandung/Cimahi), tipe Konter/Gudang, petshop, sewa, status, **latitude/longitude + radius geofence**. Import/template Excel.

### M4 — Absensi
- Input harian per karyawan per shift dengan deteksi terlambat otomatis dari batas jam shift.
- Shift: Pagi/Siang (non-CS), Pagi/Siang/Sore (CS, deteksi otomatis), **Fullday** (bobot 2 hari).
- Status: Hadir, Telat, Cuti, Sakit, Tidak Hadir, **Libur** (tanpa potongan).
- Jadwal efektif: **Tanggal Spesial (termasuk Bebas Telat) → Hari Minggu → Normal**.
- **Backup antar cabang** (dan cabang yang sama): tarif per kota (default Bandung Rp100.000, Cimahi Rp70.000/shift), Skema A `charge_replaced` (biaya dibebankan ke karyawan yang digantikan tanpa potongan ganda), bonus backup otomatis.
- Rekap bulanan (hari efektif, fullday, libur, status resign), filter kota, sinkron ke `attendance_records`.
- Check-in mobile dengan validasi **GPS geofence**, selfie opsional, jam server (anti-tamper).

### M5 — Cuti
- Jenis cuti (Tahunan 12 hari, Sakit, Unpaid, dll.), saldo per tahun (inisialisasi tahunan), pengajuan, approve/reject, batal.
- Approve otomatis menandai absensi harian; batal mengembalikan kuota & absensi.

### M6 — Lembur, Reimbursement & THR
- Lembur (weekday/holiday) dengan perhitungan PP 35/2021 → masuk payroll setelah Approved.
- Reimbursement dengan foto struk, approve ke periode payroll tertentu → status `Paid` saat payroll diajukan.
- THR: preview & apply ke payroll.

### M7 — Kasbon & Pinjaman
- Pinjaman dengan cicilan bulanan, pembayaran manual, pembatalan, ringkasan.
- Cicilan **otomatis tercatat** (`Potong Gaji`) saat payroll periode diajukan, status `Paid Off` otomatis.

### M8 — Payroll
- Generate per periode dari data karyawan + absensi: gaji pokok, tunjangan, bonus (penjualan, tartun, lain, backup), lembur, reimbursement, THR; potongan (kasbon, pinjaman, absen, backup, telat, uang palsu, **BPJS Kesehatan/TK karyawan**, **PPh 21 TER PP 58/2023**). BPJS perusahaan bersifat informasi saja.
- Prorata harian untuk karyawan resign di tengah periode (tanpa tunjangan/bonus).
- Edit entry saat Draft, rekap per cabang, slip gaji PDF, **Ajukan ke Owner** (mengunci entry).

### M9–M11 — Laporan Keuangan
- Konter: pendapatan, HPP, laba kotor, biaya; otomatis dari ASBEN (denda telat), payroll cabang, sewa, potongan 17%; komponen petshop bila aktif.
- Gudang: penjualan grosir internal, pendapatan konter, payroll staff/direksi, penyusutan.
- Konsolidasi semua lokasi per periode + export PDF.

### M12 — Disiplin
- Teguran Lisan/Tertulis, SP-1..SP-3, statistik (aktif, selesai, SP-3 aktif), resolve dengan catatan.

### M13 — Aktivitas GA & Audit Outlet
- Kunjungan outlet (skor kebersihan, keamanan, display, SOP; foto; staf hadir), pilihan **Laporan Saja / Perlu Action** yang otomatis membuat action item.
- Insiden (kategori, severity, status), action item / PR dengan `completed_by` & `completed_at`.
- Ringkasan harian + laporan siap kirim WhatsApp, riwayat per cabang, **log aktivitas user** permanen (termasuk data dari mobile).

### M14 — Aset GA
- Inventaris per cabang (kategori, kondisi, status, merek, SN, vendor, harga, foto), edit lengkap, **mutasi antar cabang, servis, penggantian aset rusak**, riwayat log, statistik.

### M15–M16 — Pengaturan & Master Dropdown
- Periode payroll (start/end day), hari kerja, batas jam shift, aturan denda telat, jadwal khusus, tarif backup, konfigurasi koneksi mobile & kebijakan sesi, daftar sesi perangkat.
- Master Dropdown: opsi dropdown terpusat untuk Web & Mobile.

### M17–M19 — Dashboard, Ujian Online, Audit
- Dashboard HRD (pipeline rekrutmen, karyawan, cabang) & Master (ringkasan payroll, keuangan, alert).
- Portal ujian publik via kode akses: tes rekrutmen & pelatihan, anti-submit ganda, bank soal terpisah (28 soal seed).
- Audit log seluruh aksi tulis (body disanitasi), khusus Master.

### M20 — API Mobile v2.0 (backend)
Health, login/logout/refresh sesi, `me` (role, `menu_permissions`, `session_policy`), master data, foto, sync offline idempoten (`client_uuid`) untuk aset/visit/insiden/karyawan, daftar aset & karyawan (PII diminimalkan), check-in geofence, absensi hari ini/riwayat, cuti, lembur, reimbursement (termasuk approve untuk Finance/Master). Alias lama `/api/master-data`, `/api/sync/*`, `/api/attendance/checkin` tetap ada untuk APK lama.

---

## 5. Yang Harus Dikembangkan (Backlog Prioritas)

### P0 — Celah fungsional inti (alur bisnis belum lengkap)
| # | Item | Kondisi sekarang | Yang dibutuhkan |
|---|---|---|---|
| 1 | **Approve / Reject Payroll oleh Owner** | Backend hanya punya `PUT /payroll/periods/:period/submit`. Status `Approved`/`Rejected` hanya ada sebagai warna badge di UI. Periode berhenti di `Submitted` selamanya. | Endpoint approve/reject (role master) + `owner_notes`, tombol di UI, alur **Rejected → kembali Draft** (termasuk membatalkan cicilan pinjaman & status `Paid` klaim yang sudah tercatat saat submit). |
| 2 | **Finalisasi Laporan Keuangan Konter & Gudang** | PRD menyebut `Draft → Finalized`, tetapi tidak ada endpoint, kolom, atau UI finalisasi. Laporan bisa diedit kapan saja. | Status + endpoint finalize/unfinalize (master), kunci edit, tampilkan status di konsolidasi. |
| 3 | **Penerapan antrean Flutter (3 item WAJIB)** | `MOBILE_API_KEY` sudah aktif di server → APK yang belum mengirim `X-Mobile-App-Key` akan mendapat `403 INVALID_APP_KEY`. | Rilis APK dengan header app key, HTTPS, penanganan `403 FORBIDDEN_ROLE`/`429`, manajemen sesi (idle timeout, app lock, wipe cache, refresh). Lihat [MOBILE_PENDING_UPDATES.md](./MOBILE_PENDING_UPDATES.md). |

### P1 — Operasional & keandalan
| # | Item | Alasan |
|---|---|---|
| 4 | **Backup otomatis database & file upload** | Semua data (termasuk PII terenkripsi & berkas) ada di satu SQLite + folder di volume Docker ZimaOS. Belum ada prosedur backup/restore terjadwal maupun offsite. |
| 5 | **Pengelolaan kunci** (`JWT_SECRET`, `DATA_ENCRYPTION_KEY`, `MOBILE_API_KEY`) | Kehilangan `DATA_ENCRYPTION_KEY` = data PII tidak bisa dibuka. Perlu SOP simpan & rotasi. `MOBILE_API_KEY` tertanam di APK sehingga sifatnya penanda klien, bukan rahasia kuat. |
| 6 | **Deploy internet dengan HTTPS** | Saat ini HTTP via Tailscale. Untuk akses publik butuh domain + TLS (reverse proxy), `FORCE_HTTPS=true`, `TRUST_PROXY`, update `ApiHostGuard` Flutter. |
| 7 | **Layanan mandiri karyawan (ESS)** | Mobile masih berbasis akun admin/staff yang memilih `employee_id`. Belum ada akun per karyawan yang otomatis terikat ke data dirinya (lihat slip sendiri, saldo cuti sendiri). |
| 8 | **Slip gaji & riwayat payroll di mobile** | Belum ada endpoint mobile untuk slip; antrean hanya menyebut tampilan `deduction_backup`. |
| 9 | **Notifikasi** | Tidak ada notifikasi (email/WA/push) untuk approval cuti/lembur/klaim/payroll, kontrak habis, atau action item jatuh tempo. Laporan WA GA masih salin manual. |

### P2 — Peningkatan & kualitas kode
| # | Item | Alasan |
|---|---|---|
| 10 | **Test frontend & E2E** | 118 test hanya di backend; frontend tanpa test sama sekali. |
| 11 | **Pecah komponen besar** | `OutletActivity.jsx` 3.174 baris, `Settings.jsx` 2.499, `AssetManagement.jsx` 2.092, `AttendanceManagement.jsx` 1.785, `EmployeeManagement.jsx` 1.515. Navigasi berbasis state tanpa URL (tidak bisa deep link / refresh di halaman). |
| 12 | **KPI masa probasi 30-60-90 hari** | Didefinisikan di `seleksi-frontliner-konter-pulsa.md` (akurasi kas, kehadiran, tes produk, komplain, upselling), belum ada modulnya. |
| 13 | **Formulir penilaian wawancara berbobot** | Dokumen seleksi menetapkan 6 dimensi berbobot + ambang keputusan (≥4.0 dst.); perlu dicek apakah evaluasi stage 4/5 sudah memakai skema ini. |
| 14 | **Opsional Flutter** (8 item) | Opsi Fullday, badge Libur, filter kota, label jadwal khusus, 3 shift CS, toggle Perlu Action, menu dinamis, absen backup dari HP. |
| 15 | **Perbarui dokumentasi** | `prd.md` dan `dokumentasi.md` perlu diselaraskan (lihat §8); `README.md` hanya 20 byte. |

---

## 6. Hal yang Perlu Diperhatikan (Risiko)

> [!WARNING]
> **APK lama berisiko tidak bisa dipakai.** `MOBILE_API_KEY` sudah aktif di `.env` server sejak 25 Des 2026. Semua request mobile tanpa header `X-Mobile-App-Key` ditolak `403`. Pastikan APK baru sudah terpasang di semua HP lapangan, atau kosongkan sementara `MOBILE_API_KEY` sampai rilis APK siap.

> [!CAUTION]
> **Single point of failure data.** Satu file SQLite di satu server rumahan (ZimaOS) menyimpan payroll, PII, dan berkas karyawan. Tanpa backup terjadwal, kerusakan disk atau `docker volume rm` berarti kehilangan seluruh data.

- **Password default `admin123`**: pada non-production, akun admin di-seed dengan `admin123` bila `ADMIN_INITIAL_PASSWORD` kosong (production menolak password < 12 karakter). Pastikan `NODE_ENV=production` di Docker.
- **Integritas payroll**: karena belum ada approve/reject, pengajuan payroll tidak bisa dibatalkan, padahal submit sudah mencatat cicilan pinjaman dan menandai klaim `Paid`. Kesalahan hitung setelah submit harus diperbaiki manual di database.
- **Laporan keuangan tanpa kunci** dapat berubah setelah dilaporkan ke owner, sehingga angka konsolidasi tidak stabil.
- **Kepatuhan UU PDP No. 27/2022**: data kesehatan & dokumen identitas sudah dienkripsi/privat, tetapi belum ada kebijakan retensi, penghapusan data pelamar yang ditolak, atau log akses baca PII.
- **Ketergantungan Gemini**: fitur parsing CV butuh API key & internet; data CV dikirim ke pihak ketiga (perlu persetujuan pelamar).
- **SQLite & konkurensi**: cukup untuk skala sekarang, tetapi sync massal dari banyak HP bersamaan bisa memicu kunci tulis (`SQLITE_BUSY`). Pantau saat jumlah perangkat bertambah.

---

## 7. Status Aplikasi Mobile (Flutter)

| Prioritas | Item antrean | Tanggal |
|---|---|---|
| **WAJIB** | Header `X-Mobile-App-Key`, HTTPS, handling 403/429, batas password 128 | 2026-12-25 |
| **WAJIB** | Manajemen sesi: metadata perangkat, `session_policy`, idle timeout/revoke, app lock, sliding refresh | 2026-11-27 |
| **WAJIB** *(dari panduan keamanan)* | `ApiHostGuard` + `SecureDioClient`, `POST /mobile/logout`, `can_register_employee` | — |
| Opsional | Berkas karyawan, backup antar cabang + `deduction_backup`, Fullday, Libur, filter kota, jadwal khusus, 3 shift CS, toggle Perlu Action, menu dinamis, log aset | 2026-11-30 s/d 2026-12-24 |

Panduan lengkap: [FLUTTER_API_INTEGRATION_GUIDE.md](./FLUTTER_API_INTEGRATION_GUIDE.md), [MOBILE_SECURITY_REMEDIATION_GUIDE.md](./MOBILE_SECURITY_REMEDIATION_GUIDE.md), [FLUTTER_SESSION_MANAGEMENT_GUIDE.md](./FLUTTER_SESSION_MANAGEMENT_GUIDE.md), [ANDROID_SECURITY_AND_SYNC_GUIDE.md](./ANDROID_SECURITY_AND_SYNC_GUIDE.md), [FLUTTER_HRGA_SPEC.md](./FLUTTER_HRGA_SPEC.md).

---

## 8. Perbedaan Dokumen Lama dengan Kode

| Topik | `prd.md` v2.0 / `dokumentasi.md` | Kode saat ini |
|---|---|---|
| Port | 5000 (dev backend 5001) | **5002** |
| Role | 3 role (`staff`, `finance`, `master`) | 6 preset + level custom, akses per menu |
| Payroll | Draft → Submitted → Approved/Rejected | Hanya Draft → Submitted |
| Laporan keuangan | Draft → Finalized + endpoint `/finalize` | Tidak ada finalisasi |
| Endpoint laporan | `/api/financial/konter`, `/gudang`, `/konsolidasi` | `/api/financial/outlet`, `/warehouse`, `/consolidation` |
| Endpoint payroll | `/api/payroll/periods/:id`, `/summary` | `/api/payroll/periods/:period/generate`, `/entries`, `/summary`, `/submit`, `/entries/:id/slip` |
| Absensi | Input rekap bulanan (hari absen, jumlah telat) | Input **harian per shift** + rekap bulanan otomatis |
| Komponen payroll | Tanpa BPJS/PPh21/lembur/THR/pinjaman | Semua sudah dihitung |
| Mobile, Aset, GA, Cuti, Klaim, Pinjaman | Tidak disebut | Sudah ada |

---

## 9. Rekomendasi Urutan Kerja

```mermaid
flowchart LR
  A["1. Rilis APK: app key + sesi"] --> B["2. Approve/Reject payroll"]
  B --> C["3. Finalisasi laporan keuangan"]
  C --> D["4. Backup otomatis + SOP kunci"]
  D --> E["5. HTTPS / deploy internet"]
  E --> F["6. ESS karyawan + slip mobile + notifikasi"]
  F --> G["7. KPI probasi, test frontend, refactor"]
```
