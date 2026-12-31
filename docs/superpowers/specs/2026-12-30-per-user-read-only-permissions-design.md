# Desain: Hak Akses Per-Individu (Lihat Saja vs Lihat & Edit)

**Tanggal:** 2026-12-30
**Status:** Menunggu Persetujuan

## 1. Tujuan & Latar Belakang
Saat ini RBAC di HRMv2 ([rolePermissions.js](file:///Users/wisnuwar/Documents/Coding/HRMv2/backend/utils/rolePermissions.js) & [roleCheck.js](file:///Users/wisnuwar/Documents/Coding/HRMv2/backend/middleware/roleCheck.js)) hanya menyimpan daftar `menu_permissions` per Level/Role. Akibatnya, setiap user yang memiliki akses ke suatu menu otomatis dapat melihat **dan** mengubah/menambah/menghapus data.

Pengguna membutuhkan kontrol **per individu (per user)** sehingga Master dapat mengatur tiap menu untuk masing-masing user menjadi:
- **Ikuti Level** (`inherit`) — memakai izin bawaan Level/Role (`edit` jika termasuk di `role.permissions`, `none` jika tidak).
- **Tidak Ada Akses** (`none`) — menu disembunyikan dan API diblokir (`403`).
- **Lihat Saja** (`view`) — menu tampil dan `GET` diizinkan, tetapi semua mutasi (`POST`, `PUT`, `PATCH`, `DELETE`) diblokir di backend (`403`) dan tombol aksi tulis disembunyikan/dinonaktifkan di frontend.
- **Lihat & Edit** (`edit`) — akses penuh melihat dan mengubah data pada menu tersebut.

**Non-Goals:**
- Mengubah perilaku akun `master` (selalu akses `edit` penuh ke semua menu dan tidak dapat dibatasi).
- Mengubah endpoint mandiri akun sendiri (`/api/auth/change-password`, `/api/auth/logout`, `/api/auth/me`) — user *read-only* tetap dapat mengganti password sendiri dan logout.

## 2. Arsitektur & Perubahan

### 2.1 Database (`backend/db.js`)
- Tambah kolom `menu_overrides_json TEXT DEFAULT NULL` pada tabel `admins` (via migrasi `ALTER TABLE admins ADD COLUMN ...` yang idempotent).
- Format JSON: objek `{ [menuKey]: 'none' | 'view' | 'edit' }`. Key yang tidak tercantum berarti mengikuti Level/Role user (`inherit`).

### 2.2 Resolusi Hak Akses (`backend/utils/rolePermissions.js`)
- Tambah fungsi `resolveUserPermissions(roleProfile, menuOverridesRaw)`:
  - Menghasilkan `menu_access` (peta `{ [menuKey]: 'view' | 'edit' }` untuk semua menu yang dapat diakses) dan `menu_permissions` (array `menuKey` yang bernilai `'view'` atau `'edit'`, demi *backward compatibility* penuh dengan frontend/mobile/test lama).
  - Untuk role `master`, semua key di `MENU_CATALOG` selalu bernilai `'edit'`.

### 2.3 Middleware Backend (`backend/middleware/auth.js` & `roleCheck.js`)
- `authenticateToken` mengisi `req.user.menu_permissions` dan `req.user.menu_access` dari `resolveUserPermissions(...)`.
- `requireMenu(...menuKeys)`:
  - `master` selalu lolos.
  - Cek apakah user memiliki `'view'` atau `'edit'` pada minimal satu `menuKey`. Jika tidak → `403 FORBIDDEN_ROLE`.
  - Jika metode HTTP adalah mutasi (`POST`, `PUT`, `PATCH`, `DELETE`), cek apakah user memiliki `'edit'` pada minimal satu `menuKey` yang cocok. Jika hanya `'view'` → `403 READ_ONLY_ACCESS` dengan pesan `"Akses ditolak. Akun Anda hanya memiliki izin lihat saja (read-only) untuk menu ini."`.

### 2.4 Auth & Manajemen User API (`backend/controllers/authController.js`, `routes/authRoutes.js`)
- `/api/auth/login`, `/api/auth/me`, dan `/api/mobile/login` tetap mengembalikan `menu_permissions` (array) dan menambahkan `menu_access` (object `{ [menuKey]: 'view' | 'edit' }`).
- `GET /api/admins` mengembalikan `menu_overrides` dan ringkasan `menu_access` per user.
- `POST /api/admins` dan `PUT /api/admins/:id/permissions` (khusus `master`) menerima `menu_overrides` untuk menyimpan custom akses per individu, serta menaikkan `token_version` / langsung berlaku di request berikutnya karena `authenticateToken` membaca DB secara langsung.

### 2.5 Frontend (`UserManagement.jsx`, `App.jsx`, `services/api.js`, & Views)
- **Manajemen User (`UserManagement.jsx`):** Pada tab **Daftar User**, tiap user non-master memiliki tombol **Hak Akses** yang membuka modal pengaturan per menu (`Ikuti Level`, `Tidak Ada`, `Lihat Saja`, `Lihat & Edit`) dan menampilkan badge ringkas jika user memiliki custom override.
- **App State (`App.jsx`):** Menyimpan `menuAccess` (`auth_menu_access` di `localStorage`) dan helper `canEdit(menuKey)` (`menuAccess[menuKey] === 'edit'`, atau `true` untuk `master`).
- **Proteksi UI Read-Only:**
  - Setiap view utama menerima prop `readOnly={!canEdit(menuKey)}` (atau `canEdit`).
  - Saat `readOnly` aktif: menampilkan banner info *"Mode Lihat Saja (Read-Only)"* di bagian atas halaman dan menyembunyikan/menonaktifkan tombol Tambah, Edit, Hapus, Import, Simpan, dan Approval pada modul terkait.

## 3. Verifikasi & Kompatibilitas Mobile
- Unit & integration test di `backend/test/user-roles.test.js` untuk menguji:
  - User dengan override `view` dapat melakukan `GET` (200) tetapi ditolak (`403 READ_ONLY_ACCESS`) pada `POST`/`PUT`/`DELETE`.
  - User dengan override `edit` pada menu yang tidak ada di levelnya tetap bisa mengakses & mengedit menu tersebut.
  - User dengan override `none` ditolak (`403`) bahkan jika levelnya punya akses.
  - `master` tetap kebal terhadap pembatasan.
- Backward-compatible untuk aplikasi Mobile Flutter (`menu_permissions` tetap array string; `menu_access` bersifat opsional).
