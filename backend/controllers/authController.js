const crypto = require('crypto');
const { query } = require('../db');
const { verifyPassword, generateToken, hashPassword, needsRehash } = require('../utils/crypto');
const { getMobileSessionPolicy } = require('../utils/mobileSessionPolicy');
const {
  MENU_CATALOG,
  ALL_MENU_KEYS,
  sanitizePermissions,
  sanitizeMenuOverrides,
  resolveUserPermissions,
  getRoleProfile,
  listAllRoles,
} = require('../utils/rolePermissions');

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_USERNAME_LENGTH = 64;
const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,50}$/;
// Used to equalize timing when the requested username does not exist.
const DUMMY_PASSWORD_HASH = hashPassword('dummy-timing-equalizer-secret-value');

function sanitizeDeviceField(val, maxLen = 120) {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  return s ? s.slice(0, maxLen) : null;
}

exports.login = async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ success: false, message: 'Username dan password wajib berupa teks.' });
    }
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      return res.status(400).json({ success: false, message: 'Username dan password wajib diisi.' });
    }
    if (cleanUsername.length > MAX_USERNAME_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({ success: false, message: 'Panjang username atau password melebihi batas yang diizinkan.' });
    }
    const admin = await query.get('SELECT * FROM admins WHERE username = ?', [cleanUsername]);
    if (!admin) {
      verifyPassword(password, DUMMY_PASSWORD_HASH);
      return res.status(401).json({ success: false, message: 'Username atau password salah.' });
    }
    if (verifyPassword(password, admin.password)) {
      // Transparently upgrade legacy/low-iteration hashes on successful login.
      if (needsRehash(admin.password)) {
        try {
          await query.run('UPDATE admins SET password = ? WHERE id = ?', [hashPassword(password), admin.id]);
        } catch (e) {
          console.error('Password rehash failed:', e);
        }
      }
      const role = admin.role || 'master';
      const roleProfile = await getRoleProfile(role);
      const resolvedPerms = resolveUserPermissions(roleProfile, admin.menu_overrides_json);
      const isMobile = req.baseUrl === '/api/mobile' || (req.originalUrl || '').startsWith('/api/mobile/');
      const tv = Number(admin.token_version || 1);

      if (isMobile) {
        const policy = await getMobileSessionPolicy();
        const ttlMs = policy.token_ttl_hours * 3600 * 1000;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const expiresAtIso = new Date(nowMs + ttlMs).toISOString();
        const sid = crypto.randomUUID();

        if (policy.single_device_mode) {
          await query.run(
            "UPDATE mobile_sessions SET revoked_at = ?, revoked_reason = 'new_device_login' WHERE admin_id = ? AND revoked_at IS NULL",
            [nowIso, admin.id]
          );
        }

        const deviceId = sanitizeDeviceField(req.body.device_id, 128);
        const deviceName = sanitizeDeviceField(req.body.device_name, 128) || sanitizeDeviceField(req.headers['user-agent'], 128) || 'Flutter Mobile';
        const platform = sanitizeDeviceField(req.body.platform, 32) || 'mobile';
        const appVersion = sanitizeDeviceField(req.body.app_version, 32);
        const ipAddress = sanitizeDeviceField(req.ip || req.socket?.remoteAddress, 64);

        await query.run(
          `INSERT INTO mobile_sessions (
            session_id, admin_id, username, device_id, device_name, platform, app_version,
            ip_address, created_at, last_active_at, expires_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [sid, admin.id, admin.username, deviceId, deviceName, platform, appVersion, ipAddress, nowIso, nowIso, expiresAtIso]
        );

        const token = generateToken(admin.username, { role, tv, aud: 'mobile', sid }, ttlMs);
        return res.json({
          success: true,
          message: 'Login berhasil.',
          token,
          session_id: sid,
          expires_in: Math.floor(ttlMs / 1000),
          expires_at: expiresAtIso,
          session_policy: policy,
          role,
          role_name: roleProfile.name,
          menu_permissions: resolvedPerms.menu_permissions,
          menu_access: resolvedPerms.menu_access,
          username: admin.username,
          user: {
            id: admin.id,
            username: admin.username,
            name: admin.username === 'admin' ? 'Administrator HRGA' : admin.username,
            role,
            role_name: roleProfile.name,
          }
        });
      }

      const ttlMs = 24 * 3600 * 1000;
      const token = generateToken(admin.username, { role, tv, aud: 'web' }, ttlMs);
      const uiDesign = admin.ui_design === 'liquid-glass' ? 'liquid-glass' : 'default';
      res.json({
        success: true,
        message: 'Login berhasil.',
        token,
        expires_in: Math.floor(ttlMs / 1000),
        expires_at: new Date(Date.now() + ttlMs).toISOString(),
        role,
        role_name: roleProfile.name,
        menu_permissions: resolvedPerms.menu_permissions,
        menu_access: resolvedPerms.menu_access,
        ui_design: uiDesign,
        username: admin.username,
        user: {
          id: admin.id,
          username: admin.username,
          name: admin.username === 'admin' ? 'Administrator HRGA' : admin.username,
          role,
          role_name: roleProfile.name,
          ui_design: uiDesign,
        }
      });
    } else {
      res.status(401).json({ success: false, message: 'Username atau password salah.' });
    }
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Server error saat login.' });
  }
};

exports.changePassword = async (req, res) => {
  try {
    // Identity comes from the authenticated token, never from the request body.
    const username = req.user && req.user.username;
    const { oldPassword, newPassword } = req.body;

    if (!username) {
      return res.status(401).json({ success: false, message: 'Sesi tidak valid.' });
    }
    if (typeof oldPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({ success: false, message: 'Password lama dan baru wajib diisi.' });
    }
    if (!oldPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Password lama dan baru wajib diisi.' });
    }
    if (oldPassword.length > MAX_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({ success: false, message: `Panjang password maksimal ${MAX_PASSWORD_LENGTH} karakter.` });
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ success: false, message: `Password baru minimal ${MIN_PASSWORD_LENGTH} karakter.` });
    }

    const admin = await query.get('SELECT * FROM admins WHERE username = ?', [username]);
    if (admin && verifyPassword(oldPassword, admin.password)) {
      const hashed = hashPassword(newPassword);
      await query.run(
        'UPDATE admins SET password = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?',
        [hashed, admin.id]
      );
      await query.run(
        "UPDATE mobile_sessions SET revoked_at = ?, revoked_reason = 'password_changed' WHERE admin_id = ? AND revoked_at IS NULL",
        [new Date().toISOString(), admin.id]
      );
      res.json({ success: true, message: 'Password berhasil diubah. Semua sesi aktif lainnya telah dicabut.' });
    } else {
      res.status(401).json({ success: false, message: 'Password lama tidak cocok.' });
    }
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ success: false, message: 'Server error saat mengganti password.' });
  }
};

const ROLE_CODE_REGEX = /^[a-z0-9][a-z0-9_-]{1,31}$/;

exports.getAuthMe = async (req, res) => {
  try {
    const roleProfile = await getRoleProfile(req.user?.role || 'staff');
    const resolvedPerms = req.user?.menu_access
      ? { menu_permissions: req.user.menu_permissions, menu_access: req.user.menu_access }
      : resolveUserPermissions(roleProfile, null);
    res.json({
      success: true,
      data: {
        id: req.user?.id,
        username: req.user?.username,
        role: roleProfile.code,
        role_name: roleProfile.name,
        role_color: roleProfile.color,
        menu_permissions: resolvedPerms.menu_permissions,
        menu_access: resolvedPerms.menu_access,
        menu_catalog: MENU_CATALOG,
        ui_design: req.user?.ui_design === 'liquid-glass' ? 'liquid-glass' : 'default',
      },
    });
  } catch (err) {
    console.error('getAuthMe error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat profil sesi.' });
  }
};

const VALID_UI_DESIGNS = new Set(['default', 'liquid-glass']);

exports.updatePreferences = async (req, res) => {
  try {
    const adminId = req.user?.id;
    if (!adminId) {
      return res.status(401).json({ success: false, message: 'Sesi pengguna tidak valid.' });
    }
    const { ui_design } = req.body || {};
    if (typeof ui_design !== 'string' || !VALID_UI_DESIGNS.has(ui_design)) {
      return res.status(400).json({
        success: false,
        message: "Tema desain tidak valid. Pilih 'default' atau 'liquid-glass'.",
      });
    }
    await query.run('UPDATE admins SET ui_design = ? WHERE id = ?', [ui_design, adminId]);
    res.json({
      success: true,
      message: 'Preferensi tampilan berhasil disimpan.',
      data: { ui_design },
    });
  } catch (err) {
    console.error('updatePreferences error:', err);
    res.status(500).json({ success: false, message: 'Gagal menyimpan preferensi tampilan.' });
  }
};

exports.listAdmins = async (req, res) => {
  try {
    const rows = await query.all(
      `SELECT a.id, a.username, a.role, a.menu_overrides_json,
              COALESCE(r.name, a.role) AS role_name,
              COALESCE(r.color, '#6366f1') AS role_color
       FROM admins a
       LEFT JOIN roles r ON r.code = a.role
       ORDER BY a.id ASC`
    );
    const roles = await listAllRoles();
    const roleMap = new Map(roles.map((r) => [r.code, r]));
    const data = rows.map((row) => {
      const roleProfile = roleMap.get(row.role) || { code: row.role, permissions: [] };
      const resolved = resolveUserPermissions(roleProfile, row.menu_overrides_json);
      return {
        id: row.id,
        username: row.username,
        role: row.role,
        role_name: row.role_name,
        role_color: row.role_color,
        menu_overrides: resolved.menu_overrides,
        menu_access: resolved.menu_access,
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.createAdmin = async (req, res) => {
  try {
    const { username, password, role, menu_overrides } = req.body || {};
    const cleanUsername = typeof username === 'string' ? username.trim() : '';
    const cleanRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
    if (!cleanUsername || typeof password !== 'string' || !password || !cleanRole) {
      return res.status(400).json({ success: false, message: 'Username, password, dan level/role wajib diisi.' });
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      return res.status(400).json({ success: false, message: 'Username hanya boleh berisi huruf, angka, titik, underscore, atau strip (3-50 karakter).' });
    }
    const roleRow = await query.get('SELECT code, name FROM roles WHERE code = ?', [cleanRole]);
    if (!roleRow) {
      return res.status(400).json({ success: false, message: 'Level/role tidak ditemukan.' });
    }
    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({ success: false, message: `Password minimal ${MIN_PASSWORD_LENGTH} dan maksimal ${MAX_PASSWORD_LENGTH} karakter.` });
    }
    const existing = await query.get('SELECT id FROM admins WHERE username = ?', [cleanUsername]);
    if (existing) {
      return res.status(409).json({ success: false, message: 'Username sudah digunakan.' });
    }
    const hashed = hashPassword(password);
    const cleanOverrides = cleanRole === 'master' ? {} : sanitizeMenuOverrides(menu_overrides);
    const overridesJson = Object.keys(cleanOverrides).length > 0 ? JSON.stringify(cleanOverrides) : null;
    const result = await query.run(
      'INSERT INTO admins (username, password, role, menu_overrides_json) VALUES (?, ?, ?, ?)',
      [cleanUsername, hashed, cleanRole, overridesJson]
    );
    res.json({
      success: true,
      data: {
        id: result.id,
        username: cleanUsername,
        role: cleanRole,
        role_name: roleRow.name,
        menu_overrides: cleanOverrides,
      },
      message: `User "${cleanUsername}" (${roleRow.name}) berhasil dibuat.`,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.updateAdminRole = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const cleanRole = String(req.body.role || '').trim().toLowerCase();
    const roleRow = await query.get('SELECT code, name FROM roles WHERE code = ?', [cleanRole]);
    if (!roleRow) {
      return res.status(400).json({ success: false, message: 'Level/role tidak valid.' });
    }
    const target = await query.get('SELECT id FROM admins WHERE id = ?', [id]);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Akun user tidak ditemukan.' });
    }
    // Prevent demoting yourself
    const self = await query.get('SELECT id FROM admins WHERE username = ?', [req.user.username]);
    if (self && self.id === id) {
      return res.status(400).json({ success: false, message: 'Tidak bisa mengubah level akun Anda sendiri.' });
    }
    await query.run('UPDATE admins SET role = ? WHERE id = ?', [cleanRole, id]);
    res.json({ success: true, message: `Level user berhasil diubah ke ${roleRow.name}.` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.updateAdminPermissions = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const target = await query.get('SELECT id, username, role FROM admins WHERE id = ?', [id]);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Akun user tidak ditemukan.' });
    }
    if (target.role === 'master') {
      return res.status(400).json({ success: false, message: 'Hak akses akun Master selalu penuh dan tidak dapat dibatasi.' });
    }
    const cleanOverrides = sanitizeMenuOverrides(req.body?.menu_overrides);
    const overridesJson = Object.keys(cleanOverrides).length > 0 ? JSON.stringify(cleanOverrides) : null;
    await query.run('UPDATE admins SET menu_overrides_json = ? WHERE id = ?', [overridesJson, id]);
    const roleProfile = await getRoleProfile(target.role);
    const resolved = resolveUserPermissions(roleProfile, cleanOverrides);
    res.json({
      success: true,
      data: {
        id: target.id,
        username: target.username,
        menu_overrides: resolved.menu_overrides,
        menu_access: resolved.menu_access,
        menu_permissions: resolved.menu_permissions,
      },
      message: `Hak akses custom untuk "${target.username}" berhasil disimpan.`,
    });
  } catch (err) {
    console.error('updateAdminPermissions error:', err);
    res.status(500).json({ success: false, message: 'Gagal menyimpan hak akses user.' });
  }
};

exports.resetAdminPassword = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
      return res.status(400).json({ success: false, message: `Password baru minimal ${MIN_PASSWORD_LENGTH} dan maksimal ${MAX_PASSWORD_LENGTH} karakter.` });
    }
    const target = await query.get('SELECT id, username FROM admins WHERE id = ?', [id]);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Akun user tidak ditemukan.' });
    }
    const hashed = hashPassword(String(newPassword));
    await query.run(
      'UPDATE admins SET password = ?, token_version = COALESCE(token_version, 1) + 1 WHERE id = ?',
      [hashed, id]
    );
    await query.run(
      "UPDATE mobile_sessions SET revoked_at = ?, revoked_reason = 'password_reset_by_master' WHERE admin_id = ? AND revoked_at IS NULL",
      [new Date().toISOString(), id]
    );
    res.json({ success: true, message: `Password "${target.username}" berhasil direset dan sesi lamanya dicabut.` });
  } catch (err) {
    console.error('resetAdminPassword error:', err);
    res.status(500).json({ success: false, message: 'Gagal mereset password.' });
  }
};

exports.listRoles = async (req, res) => {
  try {
    const roles = await listAllRoles();
    res.json({ success: true, data: roles, menu_catalog: MENU_CATALOG });
  } catch (err) {
    console.error('listRoles error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat daftar level & hak akses.' });
  }
};

exports.createRole = async (req, res) => {
  try {
    const rawCode = String(req.body.code || '').trim().toLowerCase().replace(/\s+/g, '_');
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim().slice(0, 300);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(req.body.color || '').trim())
      ? String(req.body.color).trim()
      : '#6366f1';

    if (!name) {
      return res.status(400).json({ success: false, message: 'Nama level wajib diisi.' });
    }
    const code = rawCode || name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!ROLE_CODE_REGEX.test(code)) {
      return res.status(400).json({ success: false, message: 'Kode level harus huruf kecil/angka/underscore (2–32 karakter).' });
    }
    const existing = await query.get('SELECT code FROM roles WHERE code = ?', [code]);
    if (existing) {
      return res.status(409).json({ success: false, message: `Kode level "${code}" sudah digunakan.` });
    }
    const permissions = sanitizePermissions(req.body.permissions || ['dashboard']);
    if (permissions.length === 0) permissions.push('dashboard');

    await query.run(
      `INSERT INTO roles (code, name, description, color, is_system, permissions_json)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [code, name.slice(0, 80), description, color, JSON.stringify(permissions)]
    );
    const created = await getRoleProfile(code);
    res.status(201).json({ success: true, data: created, message: `Level "${name}" berhasil dibuat.` });
  } catch (err) {
    console.error('createRole error:', err);
    res.status(500).json({ success: false, message: 'Gagal membuat level baru.' });
  }
};

exports.updateRole = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toLowerCase();
    const existing = await query.get('SELECT * FROM roles WHERE code = ?', [code]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Level tidak ditemukan.' });
    }

    const name = req.body.name !== undefined ? String(req.body.name).trim().slice(0, 80) : existing.name;
    if (!name) {
      return res.status(400).json({ success: false, message: 'Nama level tidak boleh kosong.' });
    }
    const description = req.body.description !== undefined
      ? String(req.body.description).trim().slice(0, 300)
      : (existing.description || '');
    const color = req.body.color !== undefined && /^#[0-9a-fA-F]{6}$/.test(String(req.body.color).trim())
      ? String(req.body.color).trim()
      : existing.color;

    // Master always retains all permissions so Master cannot lock themselves out
    const permissions = code === 'master'
      ? [...ALL_MENU_KEYS]
      : (req.body.permissions !== undefined
          ? sanitizePermissions(req.body.permissions)
          : sanitizePermissions(JSON.parse(existing.permissions_json || '[]')));

    await query.run(
      `UPDATE roles
       SET name = ?, description = ?, color = ?, permissions_json = ?, updated_at = CURRENT_TIMESTAMP
       WHERE code = ?`,
      [name, description, color, JSON.stringify(permissions), code]
    );
    const updated = await getRoleProfile(code);
    res.json({ success: true, data: updated, message: `Hak akses level "${name}" berhasil disimpan.` });
  } catch (err) {
    console.error('updateRole error:', err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui level.' });
  }
};

exports.deleteRole = async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toLowerCase();
    const existing = await query.get('SELECT * FROM roles WHERE code = ?', [code]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Level tidak ditemukan.' });
    }
    if (existing.is_system) {
      return res.status(400).json({ success: false, message: `Level bawaan sistem ("${existing.name}") tidak dapat dihapus, tetapi hak akses menunya tetap bisa dikustomisasi.` });
    }
    const usedBy = await query.get('SELECT COUNT(*) as cnt FROM admins WHERE role = ?', [code]);
    if (usedBy && usedBy.cnt > 0) {
      return res.status(400).json({ success: false, message: `Level "${existing.name}" masih digunakan oleh ${usedBy.cnt} user. Pindahkan user ke level lain dulu sebelum menghapus.` });
    }
    await query.run('DELETE FROM roles WHERE code = ?', [code]);
    res.json({ success: true, message: `Level "${existing.name}" berhasil dihapus.` });
  } catch (err) {
    console.error('deleteRole error:', err);
    res.status(500).json({ success: false, message: 'Gagal menghapus level.' });
  }
};

exports.deleteAdmin = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const target = await query.get('SELECT id, role FROM admins WHERE id = ?', [id]);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Akun admin tidak ditemukan.' });
    }
    // Prevent deleting yourself
    const self = await query.get('SELECT id FROM admins WHERE username = ?', [req.user.username]);
    if (self && self.id === id) {
      return res.status(400).json({ success: false, message: 'Tidak bisa menghapus akun Anda sendiri.' });
    }
    // Ensure at least one master remains
    if (target.role === 'master') {
      const masterCount = await query.get("SELECT COUNT(*) as cnt FROM admins WHERE role = 'master'");
      if (masterCount.cnt <= 1) {
        return res.status(400).json({ success: false, message: 'Harus ada minimal satu akun master.' });
      }
    }
    await query.run('DELETE FROM admins WHERE id = ?', [id]);
    res.json({ success: true, message: 'Akun admin berhasil dihapus.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.logout = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Sesi tidak valid.' });
    }
    const nowIso = new Date().toISOString();
    await query.run(
      'UPDATE admins SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?',
      [req.user.id]
    );
    await query.run(
      "UPDATE mobile_sessions SET revoked_at = ?, revoked_reason = 'user_logout' WHERE admin_id = ? AND revoked_at IS NULL",
      [nowIso, req.user.id]
    );
    res.json({ success: true, message: 'Logout berhasil. Semua sesi aktif akun ini telah dicabut.' });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ success: false, message: 'Server error saat logout.' });
  }
};

exports.refreshMobileSession = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, code: 'TOKEN_INVALID', message: 'Sesi tidak valid.' });
    }
    const policy = await getMobileSessionPolicy();
    const ttlMs = policy.token_ttl_hours * 3600 * 1000;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + ttlMs).toISOString();
    const sid = req.user.sid || crypto.randomUUID();

    if (req.user.sid) {
      const upd = await query.run(
        'UPDATE mobile_sessions SET last_active_at = ?, expires_at = ? WHERE session_id = ? AND admin_id = ? AND revoked_at IS NULL',
        [nowIso, expiresAtIso, sid, req.user.id]
      );
      if (!upd.changes) {
        return res.status(401).json({
          success: false,
          code: 'SESSION_REVOKED',
          message: 'Sesi perangkat mobile Anda telah dicabut. Silakan login kembali.',
        });
      }
    } else {
      if (policy.single_device_mode) {
        await query.run(
          "UPDATE mobile_sessions SET revoked_at = ?, revoked_reason = 'new_device_login' WHERE admin_id = ? AND revoked_at IS NULL",
          [nowIso, req.user.id]
        );
      }
      await query.run(
        `INSERT INTO mobile_sessions (
          session_id, admin_id, username, device_name, platform, ip_address,
          created_at, last_active_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          sid,
          req.user.id,
          req.user.username,
          sanitizeDeviceField(req.headers['user-agent'], 128) || 'Flutter Mobile',
          'mobile',
          sanitizeDeviceField(req.ip || req.socket?.remoteAddress, 64),
          nowIso,
          nowIso,
          expiresAtIso,
        ]
      );
    }

    const token = generateToken(
      req.user.username,
      { role: req.user.role, tv: req.user.token_version, aud: 'mobile', sid },
      ttlMs
    );

    res.json({
      success: true,
      message: 'Sesi mobile berhasil diperbarui.',
      token,
      session_id: sid,
      expires_in: Math.floor(ttlMs / 1000),
      expires_at: expiresAtIso,
      session_policy: policy,
    });
  } catch (err) {
    console.error('Refresh mobile session error:', err);
    res.status(500).json({ success: false, message: 'Server error saat memperbarui sesi mobile.' });
  }
};

exports.revokeAdminSessions = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID admin tidak valid.' });
    }
    const target = await query.get('SELECT id FROM admins WHERE id = ?', [id]);
    if (!target) {
      return res.status(404).json({ success: false, message: 'Akun admin tidak ditemukan.' });
    }
    await query.run(
      'UPDATE admins SET token_version = COALESCE(token_version, 1) + 1 WHERE id = ?',
      [id]
    );
    await query.run(
      "UPDATE mobile_sessions SET revoked_at = ?, revoked_reason = 'admin_revoked' WHERE admin_id = ? AND revoked_at IS NULL",
      [new Date().toISOString(), id]
    );
    res.json({ success: true, message: 'Semua sesi aktif akun tersebut berhasil dicabut.' });
  } catch (err) {
    console.error('Revoke admin sessions error:', err);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.listMobileSessions = async (req, res) => {
  try {
    const policy = await getMobileSessionPolicy();
    const rows = await query.all(
      `SELECT ms.session_id, ms.admin_id, ms.username, COALESCE(a.role, 'staff') AS role,
              ms.device_id, ms.device_name, ms.platform, ms.app_version, ms.ip_address,
              ms.created_at, ms.last_active_at, ms.expires_at, ms.revoked_at, ms.revoked_reason
       FROM mobile_sessions ms
       LEFT JOIN admins a ON a.id = ms.admin_id
       ORDER BY (ms.revoked_at IS NULL) DESC, ms.last_active_at DESC
       LIMIT 100`
    );

    const nowMs = Date.now();
    const idleLimitMs = policy.idle_timeout_minutes * 60 * 1000;
    const data = rows.map((r) => {
      const expiresMs = Date.parse(r.expires_at || '');
      const lastActiveMs = Date.parse(r.last_active_at || '');
      const isExpired = Number.isFinite(expiresMs) && nowMs > expiresMs;
      const isIdleExpired = Number.isFinite(lastActiveMs) && nowMs - lastActiveMs > idleLimitMs;
      let status = 'active';
      if (r.revoked_at) status = 'revoked';
      else if (isExpired) status = 'expired';
      else if (isIdleExpired) status = 'idle_expired';
      return {
        ...r,
        status,
        is_active: status === 'active',
      };
    });

    res.json({ success: true, data, policy });
  } catch (err) {
    console.error('List mobile sessions error:', err);
    res.status(500).json({ success: false, message: 'Gagal memuat daftar sesi mobile.' });
  }
};

exports.revokeMobileSession = async (req, res) => {
  try {
    const sessionId = String(req.params.sessionId || '').trim();
    if (!sessionId || sessionId.length > 100) {
      return res.status(400).json({ success: false, message: 'ID sesi mobile tidak valid.' });
    }
    const existing = await query.get('SELECT session_id, revoked_at FROM mobile_sessions WHERE session_id = ?', [sessionId]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Sesi mobile tidak ditemukan.' });
    }
    if (!existing.revoked_at) {
      await query.run(
        "UPDATE mobile_sessions SET revoked_at = ?, revoked_reason = 'admin_revoked' WHERE session_id = ?",
        [new Date().toISOString(), sessionId]
      );
    }
    res.json({ success: true, message: 'Sesi perangkat mobile berhasil diputus.' });
  } catch (err) {
    console.error('Revoke mobile session error:', err);
    res.status(500).json({ success: false, message: 'Gagal mencabut sesi mobile.' });
  }
};

exports.revokeAllMobileSessions = async (req, res) => {
  try {
    const result = await query.run(
      "UPDATE mobile_sessions SET revoked_at = ?, revoked_reason = 'admin_revoked_all' WHERE revoked_at IS NULL",
      [new Date().toISOString()]
    );
    res.json({
      success: true,
      revoked_count: result.changes || 0,
      message: `Seluruh sesi mobile aktif (${result.changes || 0} perangkat) berhasil diputus.`,
    });
  } catch (err) {
    console.error('Revoke all mobile sessions error:', err);
    res.status(500).json({ success: false, message: 'Gagal mencabut seluruh sesi mobile.' });
  }
};
