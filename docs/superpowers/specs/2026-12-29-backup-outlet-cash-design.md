# Desain: Pembayaran Backup dari Kas Operasional Outlet

**Tanggal:** 2026-12-29  
**Ukuran Perubahan:** Perubahan kecil (*small change*)

## Tujuan & Latar Belakang
Ketika sebuah outlet (misalnya Konter A) memang kekurangan karyawan (bukan menggantikan karyawan yang izin/absen) dan dibackup oleh karyawan dari cabang lain, upah backup dibayarkan tunai langsung dari kas operasional outlet.

Sistem perlu mencatat kehadiran/shift backup tersebut tanpa:
1. Membayar upah backup untuk kedua kalinya melalui payroll pusat (`bonus_backup`).
2. Menambah `total_beban` di Laporan Keuangan Outlet secara otomatis (karena admin keuangan sudah memasukkan pengeluaran cash tersebut ke input manual `operasional` di `outlet_financials`).

## Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Membedakan sumber pembayaran sesi backup: `Payroll Pusat` vs `Kas Operasional Outlet`.
  - Mengecualikan sesi backup `Kas Operasional Outlet` dari perhitungan `bonus_backup` dan `extraBackupDays` di payroll.
  - Menampilkan total referensi biaya backup cash outlet per cabang/periode di Laporan Keuangan Outlet untuk memudahkan cross-check dengan nota operasional manual.
- **Non-Goals:**
  - Tidak mengubah rumus `total_beban` (`gaji + sewa + operasional`) di Laporan Keuangan Outlet.
  - Tidak membuat alur kasbon/reimbursement otomatis atau modul input backup baru di aplikasi mobile.
- **Anti-Goals:**
  - Pembayaran ganda (dibayar cash di outlet sekaligus masuk slip gaji).
  - Pembebanan ganda di Laporan Laba-Rugi Outlet.

## Pendekatan yang Dipertimbangkan
1. **Pendekatan A — Tambah kolom `payment_source` di `attendance_backups` *(Dipilih)***
   - Nilai: `'payroll'` (default) atau `'outlet_cash'`.
   - *Kelebihan:* Eksplisit dan fleksibel jika satu outlet mengalami dua jenis backup sekaligus (kekurangan karyawan vs menggantikan karyawan absen).
   - *Trade-off:* Perlu 1 kolom baru di DB, filter di query payroll, dan 1 pilihan di form input backup.
2. **Pendekatan B — Otomatis dari kosongnya `replaced_employee_id` *(Ditolak)***
   - *Kelemahan:* Rawan salah jika suatu saat ada backup tanpa menggantikan individu tertentu yang tetap harus dibayar lewat payroll pusat.

## Rincian Desain
1. **Database (`backend/db.js`)**:
   - Tambah kolom `payment_source TEXT NOT NULL DEFAULT 'payroll'` pada tabel `attendance_backups` (data historis otomatis `'payroll'`).
2. **Absensi Backup (`backend/controllers/attendanceController.js`)**:
   - `createBackup` menerima `payment_source` (`'payroll'` | `'outlet_cash'`, default `'payroll'`).
   - Jika `payment_source === 'outlet_cash'`, `charge_replaced` dipaksa `0`.
   - Sertakan `payment_source` pada response `GET` sesi backup dan `POST /api/attendance/backup`.
3. **Payroll (`backend/utils/backupRates.js`)**:
   - `sumBackupPay` hanya menghitung baris dengan `COALESCE(payment_source, 'payroll') = 'payroll'`.
   - `getBackupExtraDays` hanya menghitung baris dengan `COALESCE(payment_source, 'payroll') = 'payroll'`.
4. **Laporan Keuangan Outlet (`backend/controllers/financialController.js`)**:
   - Di `getOutletReport`, hitung ringkasan `backup_outlet_cash` (`total` & `shifts` dari `attendance_backups` dengan `branch_id` outlet terkait, `payment_source = 'outlet_cash'`, dan `status IN ('Hadir', 'Telat')` pada rentang periode).
   - Tampilkan sebagai informasi referensi/cross-check saja, **tidak** dijumlahkan ke `total_beban`.
5. **Frontend Web**:
   - Tambahkan pilihan `Sumber Bayar` (`Payroll Pusat` / `Kas Operasional Outlet`) pada form input backup dan badge penanda di daftar sesi backup.
   - Tampilkan info referensi `backup_outlet_cash` pada baris Laporan Outlet bila nilainya > 0.
6. **Dampak Mobile (Flutter)**:
   - Tidak ada perubahan endpoint `/api/mobile/*` karena input backup dan laporan outlet dikelola di web admin.
