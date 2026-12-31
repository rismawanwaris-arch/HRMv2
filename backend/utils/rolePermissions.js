const { query } = require('../db');

const MENU_CATALOG = [
  { key: 'dashboard', label: 'Dashboard Utama', group: 'Umum', description: 'Ringkasan metrik operasional & shortcut menu' },
  { key: 'karyawan', label: 'Data Karyawan & Resign', group: 'SDM & Karyawan', description: 'Kelola karyawan aktif, import Excel, dan karyawan resign' },
  { key: 'disiplin', label: 'Disiplin & Pelanggaran', group: 'SDM & Karyawan', description: 'Catatan SP, teguran, dan pelanggaran karyawan' },
  { key: 'cabang', label: 'Cabang Outlet', group: 'Operasional', description: 'Master cabang, koordinat geofence, dan profil outlet' },
  { key: 'aktivitas_outlet', label: 'Aktivitas GA & Audit', group: 'Operasional', description: 'Kunjungan toko, kejadian/insiden, PR, dan log aktivitas user' },
  { key: 'assets', label: 'Inventaris & Aset GA', group: 'Operasional', description: 'Daftar aset, edit, mutasi, servis, penggantian & riwayat aset' },
  { key: 'absensi', label: 'Absensi', group: 'Operasional', description: 'Rekap kehadiran harian, check-in, dan keterlambatan' },
  { key: 'cuti', label: 'Cuti & Saldo Cuti', group: 'Layanan HR', description: 'Pengajuan, saldo, dan riwayat cuti/izin' },
  { key: 'klaim', label: 'Lembur, Klaim & THR', group: 'Layanan HR', description: 'Pengajuan lembur, reimbursement, dan THR' },
  { key: 'pinjaman', label: 'Kasbon & Pinjaman', group: 'Keuangan & HR', description: 'Kelola kasbon, cicilan, dan pinjaman karyawan' },
  { key: 'payroll', label: 'Payroll & Slip Gaji', group: 'Keuangan & HR', description: 'Hitung gaji, BPJS, PPh 21, dan cetak slip gaji' },
  { key: 'laporan', label: 'Laporan Keuangan', group: 'Keuangan & HR', description: 'Laporan konter, gudang, dan konsolidasi semua lokasi' },
  { key: 'rekrutmen', label: 'Rekrutmen & Bank Soal', group: 'Rekrutmen', description: 'Pipeline pelamar, upload pelamar, tahapan, dan bank soal ujian' },
  { key: 'dropdown_settings', label: 'Master Dropdown', group: 'Pengaturan', description: 'Kustomisasi opsi dropdown Web & Mobile' },
  { key: 'settings', label: 'Pengaturan Sistem', group: 'Pengaturan', description: 'Periode payroll, shift, denda, dan koneksi/sesi mobile' },
  { key: 'user_management', label: 'Manajemen User & Level', group: 'Pengaturan', description: 'Kelola akun user, level custom, dan hak akses menu' },
];

const ALL_MENU_KEYS = MENU_CATALOG.map((m) => m.key);
const VALID_MENU_SET = new Set(ALL_MENU_KEYS);

const FALLBACK_ROLE_PERMISSIONS = {
  master: [...ALL_MENU_KEYS],
  admin: ['dashboard', 'karyawan', 'cabang', 'aktivitas_outlet', 'assets', 'absensi', 'disiplin', 'cuti', 'klaim', 'rekrutmen', 'dropdown_settings'],
  hr: ['dashboard', 'karyawan', 'cabang', 'absensi', 'disiplin', 'cuti', 'klaim', 'rekrutmen'],
  finance: ['dashboard', 'karyawan', 'cabang', 'absensi', 'payroll', 'laporan', 'disiplin', 'cuti', 'pinjaman', 'klaim', 'aktivitas_outlet', 'assets'],
  staff: ['dashboard', 'absensi', 'cuti', 'klaim', 'aktivitas_outlet', 'assets', 'rekrutmen'],
  frontliner: ['dashboard', 'absensi', 'cuti', 'klaim', 'aktivitas_outlet', 'assets'],
};

function sanitizePermissions(perms) {
  if (!Array.isArray(perms)) return [];
  const seen = new Set();
  const out = [];
  for (const p of perms) {
    const k = String(p || '').trim();
    if (VALID_MENU_SET.has(k) && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

function parseRoleRow(row) {
  if (!row) return null;
  let perms = [];
  if (row.code === 'master') {
    perms = [...ALL_MENU_KEYS];
  } else {
    try {
      perms = sanitizePermissions(JSON.parse(row.permissions_json || '[]'));
    } catch {
      perms = FALLBACK_ROLE_PERMISSIONS[row.code] || ['dashboard'];
    }
  }
  return {
    code: row.code,
    name: row.name,
    description: row.description || '',
    color: row.color || '#6366f1',
    is_system: Boolean(row.is_system),
    permissions: perms,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function getRoleProfile(roleCode) {
  const code = String(roleCode || 'staff').trim().toLowerCase();
  if (code === 'master') {
    return {
      code: 'master',
      name: 'Master',
      description: 'Akses penuh ke seluruh menu, pengaturan sistem, dan manajemen user/level.',
      color: '#7c3aed',
      is_system: true,
      permissions: [...ALL_MENU_KEYS],
    };
  }
  try {
    const row = await query.get('SELECT * FROM roles WHERE code = ?', [code]);
    if (row) return parseRoleRow(row);
  } catch (err) {
    console.error('getRoleProfile error:', err.message);
  }
  return {
    code,
    name: code.charAt(0).toUpperCase() + code.slice(1),
    description: '',
    color: '#6366f1',
    is_system: false,
    permissions: FALLBACK_ROLE_PERMISSIONS[code] || ['dashboard'],
  };
}

async function listAllRoles() {
  const rows = await query.all(
    `SELECT r.*, (SELECT COUNT(*) FROM admins a WHERE a.role = r.code) AS user_count
     FROM roles r
     ORDER BY CASE r.code WHEN 'master' THEN 1 WHEN 'admin' THEN 2 WHEN 'hr' THEN 3 WHEN 'finance' THEN 4 WHEN 'staff' THEN 5 WHEN 'frontliner' THEN 6 ELSE 7 END, r.name ASC`
  );
  return rows.map((r) => ({
    ...parseRoleRow(r),
    user_count: Number(r.user_count || 0),
  }));
}

const VALID_OVERRIDE_MODES = new Set(['none', 'view', 'edit']);

function sanitizeMenuOverrides(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return {};
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = String(k || '').trim();
    const mode = String(v || '').trim().toLowerCase();
    if (VALID_MENU_SET.has(key) && VALID_OVERRIDE_MODES.has(mode)) {
      out[key] = mode;
    }
  }
  return out;
}

function resolveUserPermissions(roleProfile, menuOverridesRaw = null) {
  const roleCode = String(roleProfile?.code || 'staff').trim().toLowerCase();
  if (roleCode === 'master') {
    const menuAccess = {};
    for (const key of ALL_MENU_KEYS) {
      menuAccess[key] = 'edit';
    }
    return {
      menu_overrides: {},
      menu_access: menuAccess,
      menu_permissions: [...ALL_MENU_KEYS],
    };
  }

  const baseSet = new Set(Array.isArray(roleProfile?.permissions) ? roleProfile.permissions : []);
  const overrides = sanitizeMenuOverrides(menuOverridesRaw);
  const menuAccess = {};
  const menuPermissions = [];

  for (const key of ALL_MENU_KEYS) {
    const override = overrides[key];
    let effective = baseSet.has(key) ? 'edit' : 'none';
    if (override === 'none' || override === 'view' || override === 'edit') {
      effective = override;
    }
    if (effective === 'view' || effective === 'edit') {
      menuAccess[key] = effective;
      menuPermissions.push(key);
    }
  }

  return {
    menu_overrides: overrides,
    menu_access: menuAccess,
    menu_permissions: menuPermissions,
  };
}

module.exports = {
  MENU_CATALOG,
  ALL_MENU_KEYS,
  VALID_MENU_SET,
  sanitizePermissions,
  sanitizeMenuOverrides,
  resolveUserPermissions,
  parseRoleRow,
  getRoleProfile,
  listAllRoles,
};
