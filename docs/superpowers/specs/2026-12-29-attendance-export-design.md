# Desain Export Detail Absensi (Daftar PDF & Kalender PNG)

**Tanggal:** 2026-12-29
**Ukuran:** Perubahan kecil (client-side export di modal detail absensi)

## Tujuan & Konteks
Admin/HR perlu membagikan rekap absensi bulanan langsung ke karyawan (misalnya melalui WhatsApp) dari modal detail absensi di `frontend/src/views/AttendanceManagement.jsx`.
- Saat tab **Daftar** aktif: export ke file **PDF**.
- Saat tab **Kalender** aktif: export ke file **Gambar (PNG)**.

## Pendekatan yang Dipertimbangkan
1. **Canvas 2D Langsung untuk Kalender + `jspdf`/`jspdf-autotable` untuk Daftar (Dipilih)**
   - *Trade-off:* Tidak menambah dependency npm baru, hasil PNG selalu bersih (background terang, resolusi 2× retina, tidak terpotong scroll/dark mode), namun layout Canvas perlu dirawat terpisah jika desain UI kalender berubah.
2. **Capture DOM (`html-to-image`)**
   - *Trade-off:* Otomatis identik dengan DOM, tetapi butuh dependency baru, rawan terpotong scroll, dan mengikuti dark mode saat dibuka di web.

**Alasan Pilihan:** Hasil export ditujukan untuk dikirim ke karyawan di HP, sehingga kartu kalender yang konsisten cerah, tajam, dan lengkap lebih penting daripada menyalin CSS tema web.

## Rancangan Singkat
1. **Helper Export (`frontend/src/utils/attendanceExport.js`):**
   - `exportAttendanceListToPDF(...)`: Menggunakan `jsPDF` + `autoTable` (mengikuti pola `src/utils/pdfExport.js`). Memuat header identitas karyawan (nama, tipe/jabatan, cabang, periode), ringkasan metrik (Hari Efektif, normal vs fullday, ketepatan waktu, status Tukar Libur), tabel daftar absensi sesuai filter aktif (Tanggal, Shift, Jam Masuk + info telat, Status, Catatan), serta tabel sesi Backup Cabang Lain jika ada.
   - `exportAttendanceCalendarToImage(...)`: Menggambar kartu PNG 2× via HTML5 `<canvas>` berlatar putih bersih: header karyawan & periode, badge Hari Efektif & Ketepatan Waktu, grid kalender 7 kolom (Sen–Min) lengkap dengan tanggal, status warna, penanda `2×` Fullday dan `+Bck` Backup, serta footer status Tukar Libur.
2. **UI Modal Detail (`frontend/src/views/AttendanceManagement.jsx`):**
   - Menambahkan tombol aksi kontekstual di area header/switcher atau footer modal:
     - Saat `viewMode === 'list'` → tombol **Export PDF**
     - Saat `viewMode === 'calendar'` → tombol **Export Gambar**
   - Nama file otomatis informatif, misalnya `Absensi_<NamaKaryawan>_<Periode>.pdf` / `.png`.
3. **Non-Goals / Batasan:**
   - Tidak mengubah endpoint backend maupun aplikasi mobile Flutter.
