const os = require('os');
const { query } = require('../db');
const {
  DEFAULT_DROPDOWN_OPTIONS,
  getDropdownOptions,
  saveDropdownOptions,
} = require('../utils/dropdownOptions');
const {
  POLICY_INT_RANGES,
  POLICY_BOOL_KEYS,
  getMobileSessionPolicy,
} = require('../utils/mobileSessionPolicy');

function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

function isAllowedCleartextHost(hostname) {
  const h = (hostname || '').toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '10.0.2.2') return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const octets = ipv4.slice(1).map(Number);
  if (octets.some((o) => o < 0 || o > 255)) return false;
  const [a, b] = octets;
  if (a === 10) return true; // RFC1918 10.0.0.0/8
  if (a === 192 && b === 168) return true; // RFC1918 192.168.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918 172.16.0.0/12
  if (a === 100 && b >= 64 && b <= 127) return true; // Tailscale CGNAT 100.64.0.0/10
  return false;
}

function isSafeMobileBaseUrl(raw) {
  const val = String(raw || '').trim();
  if (!val) return true;
  if (val.length > 256) return false;
  let parsed;
  try {
    parsed = new URL(val);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password || !parsed.hostname) return false;
  if (parsed.protocol === 'https:') return true;
  if (parsed.protocol === 'http:') return isAllowedCleartextHost(parsed.hostname);
  return false;
}

exports.getSettings = async (req, res) => {
  try {
    const rows = await query.all('SELECT key, value FROM system_settings');
    const settings = {};
    for (const r of rows) settings[r.key] = r.value;
    res.json({ success: true, data: settings });
  } catch (error) {
    console.error('API Error (get settings):', error);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const intKeys = ['payroll_period_start_day', 'payroll_period_end_day', 'working_days_per_month'];
    const timeKeys = [
      'shift_pagi_cutoff',
      'shift_siang_cutoff',
      'cs_shift_pagi_start',
      'cs_shift_pagi_end',
      'cs_shift_siang_start',
      'cs_shift_siang_end',
      'cs_shift_sore_start',
      'cs_shift_sore_end',
      'sunday_shift_pagi_cutoff',
      'sunday_shift_siang_cutoff',
      'sunday_cs_pagi_start',
      'sunday_cs_pagi_end',
      'sunday_cs_siang_start',
      'sunday_cs_siang_end',
      'sunday_cs_sore_start',
      'sunday_cs_sore_end',
      'staff_shift_start',
      'staff_shift_end',
      'staff_saturday_start',
      'staff_saturday_end',
      'sunday_staff_start',
      'sunday_staff_end',
    ];

    for (const key of intKeys) {
      if (req.body[key] !== undefined) {
        const parsed = parseInt(req.body[key], 10);
        if (Number.isNaN(parsed) || parsed < 1 || parsed > 31) {
          return res.status(400).json({
            success: false,
            message: `Nilai ${key} harus berupa angka antara 1 sampai 31.`,
          });
        }
        await query.run(
          'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          [key, String(parsed)]
        );
      }
    }

    for (const key of timeKeys) {
      if (req.body[key] !== undefined) {
        // Validate HH:MM format
        const val = String(req.body[key]).trim();
        if (!/^\d{2}:\d{2}$/.test(val)) {
          return res.status(400).json({ success: false, message: `Format jam ${key} harus HH:MM.` });
        }
        await query.run(
          'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          [key, val]
        );
      }
    }

    if (req.body.mobile_api_base_url !== undefined) {
      const val = String(req.body.mobile_api_base_url).trim();
      if (!isSafeMobileBaseUrl(val)) {
        return res.status(400).json({
          success: false,
          message: 'mobile_api_base_url tidak valid. Gunakan HTTPS untuk domain publik, atau HTTP hanya untuk localhost/LAN/Tailscale.',
        });
      }
      await query.run(
        "INSERT INTO system_settings (key, value, updated_at) VALUES ('mobile_api_base_url', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        [val]
      );
    }

    const boolKeys = [
      'bpjs_payroll_enabled',
      'pph21_payroll_enabled',
      'sunday_shift_enabled',
      'staff_saturday_enabled',
      ...Object.keys(POLICY_BOOL_KEYS),
    ];
    for (const key of boolKeys) {
      if (req.body[key] !== undefined) {
        const val = (req.body[key] === true || req.body[key] === '1' || req.body[key] === 1 || req.body[key] === 'true') ? '1' : '0';
        await query.run(
          'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          [key, val]
        );
      }
    }

    for (const [key, { min, max }] of Object.entries(POLICY_INT_RANGES)) {
      if (req.body[key] !== undefined) {
        const parsed = parseInt(req.body[key], 10);
        if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
          return res.status(400).json({
            success: false,
            message: `Nilai ${key} harus berupa bilangan bulat antara ${min} sampai ${max}.`,
          });
        }
        await query.run(
          'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          [key, String(parsed)]
        );
      }
    }

    const floatRangeRules = {
      bpjs_kes_emp_rate: [0, 20],
      bpjs_kes_company_rate: [0, 20],
      bpjs_jht_emp_rate: [0, 20],
      bpjs_jht_company_rate: [0, 20],
      bpjs_jp_emp_rate: [0, 20],
      bpjs_jp_company_rate: [0, 20],
      bpjs_jkk_rate: [0, 20],
      bpjs_jkm_rate: [0, 20],
      bpjs_kes_cap: [0, 1000000000],
      bpjs_jp_cap: [0, 1000000000],
      contract_reminder_days: [1, 365],
      annual_leave_quota: [0, 60],
      overtime_hourly_divisor: [1, 500],
    };
    for (const [key, [minV, maxV]] of Object.entries(floatRangeRules)) {
      if (req.body[key] !== undefined) {
        const parsed = parseFloat(req.body[key]);
        if (!Number.isFinite(parsed) || parsed < minV || parsed > maxV) {
          return res.status(400).json({
            success: false,
            message: `Nilai ${key} harus berada di antara ${minV} sampai ${maxV}.`,
          });
        }
        await query.run(
          'INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
          [key, String(parsed)]
        );
      }
    }

    if (req.body.sunday_shift_scope !== undefined) {
      const scope = req.body.sunday_shift_scope === 'month' ? 'month' : 'all';
      await query.run(
        "INSERT INTO system_settings (key, value, updated_at) VALUES ('sunday_shift_scope', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        [scope]
      );
    }
    if (req.body.sunday_shift_month !== undefined) {
      const mVal = String(req.body.sunday_shift_month || '').trim();
      if (mVal && !/^\d{4}-\d{2}$/.test(mVal)) {
        return res.status(400).json({ success: false, message: 'Format bulan untuk jadwal Minggu harus YYYY-MM.' });
      }
      await query.run(
        "INSERT INTO system_settings (key, value, updated_at) VALUES ('sunday_shift_month', ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        [mVal]
      );
    }

    res.json({ success: true, message: 'Pengaturan berhasil disimpan.' });
  } catch (error) {
    console.error('API Error (update settings):', error);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.getPenaltyRules = async (req, res) => {
  try {
    const rules = await query.all('SELECT * FROM late_penalty_rules ORDER BY min_count ASC');
    res.json({ success: true, data: rules });
  } catch (error) {
    console.error('API Error (get penalty rules):', error);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.createPenaltyRule = async (req, res) => {
  try {
    const { min_count, max_count, penalty_per_occurrence } = req.body;
    const minVal = parseInt(min_count, 10);
    const maxVal = (max_count !== undefined && max_count !== null && String(max_count).trim() !== '')
      ? parseInt(max_count, 10)
      : null;
    const penVal = parseInt(penalty_per_occurrence, 10);

    if (Number.isNaN(minVal) || minVal < 1 || Number.isNaN(penVal) || penVal < 0) {
      return res.status(400).json({ success: false, message: 'min_count (>= 1) dan penalty_per_occurrence (>= 0) harus berupa angka valid.' });
    }
    if (maxVal !== null && (Number.isNaN(maxVal) || maxVal < minVal)) {
      return res.status(400).json({ success: false, message: 'Batas maksimal keterlambatan (max_count) harus >= batas minimal.' });
    }

    const result = await query.run(
      'INSERT INTO late_penalty_rules (min_count, max_count, penalty_per_occurrence) VALUES (?, ?, ?)',
      [minVal, maxVal, penVal]
    );
    await require('../utils/attendanceSync').syncAllExistingAttendancePeriods();
    const rule = await query.get('SELECT * FROM late_penalty_rules WHERE id = ?', [result.id]);
    res.json({ success: true, data: rule, message: 'Aturan denda berhasil ditambahkan.' });
  } catch (error) {
    console.error('API Error (create penalty rule):', error);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.updatePenaltyRule = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await query.get('SELECT * FROM late_penalty_rules WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Aturan denda tidak ditemukan.' });
    }

    const { min_count, max_count, penalty_per_occurrence } = req.body;
    const minVal = parseInt(min_count, 10);
    const maxVal = (max_count !== undefined && max_count !== null && String(max_count).trim() !== '')
      ? parseInt(max_count, 10)
      : null;
    const penVal = parseInt(penalty_per_occurrence, 10);

    if (Number.isNaN(minVal) || minVal < 1 || Number.isNaN(penVal) || penVal < 0) {
      return res.status(400).json({ success: false, message: 'min_count (>= 1) dan penalty_per_occurrence (>= 0) harus berupa angka valid.' });
    }
    if (maxVal !== null && (Number.isNaN(maxVal) || maxVal < minVal)) {
      return res.status(400).json({ success: false, message: 'Batas maksimal keterlambatan (max_count) harus >= batas minimal.' });
    }

    await query.run(
      'UPDATE late_penalty_rules SET min_count = ?, max_count = ?, penalty_per_occurrence = ? WHERE id = ?',
      [minVal, maxVal, penVal, id]
    );
    await require('../utils/attendanceSync').syncAllExistingAttendancePeriods();
    const rule = await query.get('SELECT * FROM late_penalty_rules WHERE id = ?', [id]);
    res.json({ success: true, data: rule, message: 'Aturan denda berhasil diperbarui.' });
  } catch (error) {
    console.error('API Error (update penalty rule):', error);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

exports.deletePenaltyRule = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const del = await query.run('DELETE FROM late_penalty_rules WHERE id = ?', [id]);
    if (del.changes === 0) {
      return res.status(404).json({ success: false, message: 'Aturan denda tidak ditemukan.' });
    }
    await require('../utils/attendanceSync').syncAllExistingAttendancePeriods();
    res.json({ success: true, message: 'Aturan denda berhasil dihapus.' });
  } catch (error) {
    console.error('API Error (delete penalty rule):', error);
    res.status(500).json({ success: false, message: 'Server error.' });
  }
};

/**
 * GET /api/settings/mobile-config
 * Mengembalikan info jaringan server untuk koneksi aplikasi Android Flutter
 */
exports.getMobileConfig = async (req, res) => {
  try {
    const port = process.env.PORT || '5002';
    const localIp = getLocalIpAddress();
    const customUrlRow = await query.get("SELECT value FROM system_settings WHERE key = 'mobile_api_base_url'");
    const customBaseUrl = customUrlRow ? customUrlRow.value : '';

    const assetSync = await query.get('SELECT COUNT(*) as count FROM outlet_assets WHERE client_uuid IS NOT NULL');
    const visitSync = await query.get('SELECT COUNT(*) as count FROM outlet_visits WHERE client_uuid IS NOT NULL');
    const incidentSync = await query.get('SELECT COUNT(*) as count FROM outlet_incidents WHERE client_uuid IS NOT NULL');
    const empSync = await query.get('SELECT COUNT(*) as count FROM candidates WHERE client_uuid IS NOT NULL');
    const sessionPolicy = await getMobileSessionPolicy();
    const nowIso = new Date().toISOString();
    const idleCutoffIso = new Date(Date.now() - sessionPolicy.idle_timeout_minutes * 60 * 1000).toISOString();
    const activeSessionsRow = await query.get(
      'SELECT COUNT(*) as count FROM mobile_sessions WHERE revoked_at IS NULL AND expires_at > ? AND last_active_at >= ?',
      [nowIso, idleCutoffIso]
    );

    res.json({
      success: true,
      data: {
        detected_ip: localIp,
        port: parseInt(port, 10),
        recommended_base_url: `http://${localIp}:${port}/api`,
        emulator_base_url: `http://10.0.2.2:${port}/api`,
        custom_base_url: customBaseUrl || `http://${localIp}:${port}/api`,
        session_policy: sessionPolicy,
        active_mobile_sessions: activeSessionsRow ? activeSessionsRow.count : 0,
        sync_stats: {
          synced_assets: assetSync ? assetSync.count : 0,
          synced_visits: visitSync ? visitSync.count : 0,
          synced_incidents: incidentSync ? incidentSync.count : 0,
          synced_employees: empSync ? empSync.count : 0
        }
      }
    });
  } catch (error) {
    console.error('API Error (getMobileConfig):', error);
    res.status(500).json({ success: false, message: 'Gagal memuat konfigurasi mobile API.' });
  }
};

/**
 * GET /api/dropdown-options (staff+) & GET /api/settings/dropdown-options (master)
 * Single source of truth untuk seluruh dropdown Web & Mobile.
 */
exports.getDropdownOptions = async (req, res) => {
  try {
    const data = await getDropdownOptions();
    res.json({
      success: true,
      data,
      defaults: DEFAULT_DROPDOWN_OPTIONS,
    });
  } catch (error) {
    console.error('API Error (getDropdownOptions):', error);
    res.status(500).json({ success: false, message: 'Gagal memuat opsi dropdown.' });
  }
};

/**
 * PUT /api/settings/dropdown-options (master only)
 * Memperbarui opsi dropdown yang otomatis sinkron ke Website dan Mobile API.
 */
exports.updateDropdownOptions = async (req, res) => {
  try {
    const data = await saveDropdownOptions(req.body);
    res.json({
      success: true,
      message: 'Opsi dropdown berhasil disimpan dan disinkronkan ke Web & Mobile.',
      data,
      defaults: DEFAULT_DROPDOWN_OPTIONS,
    });
  } catch (error) {
    if (error.status === 400) {
      return res.status(400).json({ success: false, message: error.message });
    }
    console.error('API Error (updateDropdownOptions):', error);
    res.status(500).json({ success: false, message: 'Gagal menyimpan opsi dropdown.' });
  }
};

// ──────────────────────────────────────────────────────────────────────────────
// SPECIAL WORK SCHEDULES (Tanggal Spesial: Lebaran, Hari Besar, Event Outlet)
// ──────────────────────────────────────────────────────────────────────────────

const VALID_TARGET_GROUPS = ['all', 'regular', 'cs', 'staff'];
const SPECIAL_TIME_FIELDS = [
  'shift_pagi_cutoff',
  'shift_siang_cutoff',
  'cs_shift_pagi_start',
  'cs_shift_pagi_end',
  'cs_shift_siang_start',
  'cs_shift_siang_end',
  'cs_shift_sore_start',
  'cs_shift_sore_end',
  'staff_shift_start',
  'staff_shift_end',
];

function validateSpecialSchedulePayload(body) {
  const date = String(body.date || '').trim();
  const name = String(body.name || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { error: 'Tanggal spesial wajib diisi dengan format YYYY-MM-DD.' };
  }
  if (!name) {
    return { error: 'Nama hari spesial / acara wajib diisi.' };
  }
  const target_group = VALID_TARGET_GROUPS.includes(body.target_group) ? body.target_group : 'all';
  const is_free_late = (body.is_free_late === true || body.is_free_late === 1 || body.is_free_late === '1' || body.is_free_late === 'true') ? 1 : 0;
  const is_active = (body.is_active === false || body.is_active === 0 || body.is_active === '0' || body.is_active === 'false') ? 0 : 1;
  const notes = body.notes ? String(body.notes).trim().slice(0, 500) : null;

  const times = {};
  for (const field of SPECIAL_TIME_FIELDS) {
    const raw = body[field] !== undefined && body[field] !== null ? String(body[field]).trim() : '';
    if (raw) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
        return { error: `Format jam ${field} harus HH:MM.` };
      }
      times[field] = raw;
    } else {
      times[field] = null;
    }
  }

  return {
    data: {
      date,
      name: name.slice(0, 120),
      target_group,
      is_free_late,
      is_active,
      notes,
      ...times,
    },
  };
}

exports.getSpecialSchedules = async (req, res) => {
  try {
    const month = String(req.query.month || '').trim();
    let sql = 'SELECT * FROM special_work_schedules';
    const params = [];
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      sql += ' WHERE date LIKE ?';
      params.push(`${month}%`);
    }
    sql += ' ORDER BY date ASC, id ASC';
    const rows = await query.all(sql, params);
    res.json({
      success: true,
      data: rows.map((r) => ({
        ...r,
        is_free_late: Boolean(r.is_free_late),
        is_active: Boolean(r.is_active),
      })),
    });
  } catch (error) {
    console.error('API Error (getSpecialSchedules):', error);
    res.status(500).json({ success: false, message: 'Gagal memuat jadwal tanggal spesial.' });
  }
};

exports.createSpecialSchedule = async (req, res) => {
  try {
    const { data, error } = validateSpecialSchedulePayload(req.body);
    if (error) return res.status(400).json({ success: false, message: error });

    const existing = await query.get('SELECT id FROM special_work_schedules WHERE date = ?', [data.date]);
    if (existing) {
      return res.status(409).json({ success: false, message: `Tanggal ${data.date} sudah memiliki jadwal spesial. Silakan edit jadwal yang ada.` });
    }

    const result = await query.run(
      `INSERT INTO special_work_schedules (
        date, name, target_group, is_free_late,
        shift_pagi_cutoff, shift_siang_cutoff,
        cs_shift_pagi_start, cs_shift_pagi_end,
        cs_shift_siang_start, cs_shift_siang_end,
        cs_shift_sore_start, cs_shift_sore_end,
        staff_shift_start, staff_shift_end,
        notes, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.date, data.name, data.target_group, data.is_free_late,
        data.shift_pagi_cutoff, data.shift_siang_cutoff,
        data.cs_shift_pagi_start, data.cs_shift_pagi_end,
        data.cs_shift_siang_start, data.cs_shift_siang_end,
        data.cs_shift_sore_start, data.cs_shift_sore_end,
        data.staff_shift_start, data.staff_shift_end,
        data.notes, data.is_active,
      ]
    );
    const created = await query.get('SELECT * FROM special_work_schedules WHERE id = ?', [result.id]);
    res.status(201).json({
      success: true,
      message: `Jadwal spesial "${data.name}" (${data.date}) berhasil ditambahkan.`,
      data: { ...created, is_free_late: Boolean(created.is_free_late), is_active: Boolean(created.is_active) },
    });
  } catch (error) {
    console.error('API Error (createSpecialSchedule):', error);
    res.status(500).json({ success: false, message: 'Gagal menambahkan jadwal tanggal spesial.' });
  }
};

exports.updateSpecialSchedule = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await query.get('SELECT * FROM special_work_schedules WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Jadwal tanggal spesial tidak ditemukan.' });
    }
    const { data, error } = validateSpecialSchedulePayload({ ...existing, ...req.body });
    if (error) return res.status(400).json({ success: false, message: error });

    const duplicate = await query.get('SELECT id FROM special_work_schedules WHERE date = ? AND id != ?', [data.date, id]);
    if (duplicate) {
      return res.status(409).json({ success: false, message: `Tanggal ${data.date} sudah dipakai jadwal spesial lain.` });
    }

    await query.run(
      `UPDATE special_work_schedules
       SET date = ?, name = ?, target_group = ?, is_free_late = ?,
           shift_pagi_cutoff = ?, shift_siang_cutoff = ?,
           cs_shift_pagi_start = ?, cs_shift_pagi_end = ?,
           cs_shift_siang_start = ?, cs_shift_siang_end = ?,
           cs_shift_sore_start = ?, cs_shift_sore_end = ?,
           staff_shift_start = ?, staff_shift_end = ?,
           notes = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        data.date, data.name, data.target_group, data.is_free_late,
        data.shift_pagi_cutoff, data.shift_siang_cutoff,
        data.cs_shift_pagi_start, data.cs_shift_pagi_end,
        data.cs_shift_siang_start, data.cs_shift_siang_end,
        data.cs_shift_sore_start, data.cs_shift_sore_end,
        data.staff_shift_start, data.staff_shift_end,
        data.notes, data.is_active, id,
      ]
    );
    const updated = await query.get('SELECT * FROM special_work_schedules WHERE id = ?', [id]);
    res.json({
      success: true,
      message: `Jadwal spesial "${data.name}" berhasil diperbarui.`,
      data: { ...updated, is_free_late: Boolean(updated.is_free_late), is_active: Boolean(updated.is_active) },
    });
  } catch (error) {
    console.error('API Error (updateSpecialSchedule):', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui jadwal tanggal spesial.' });
  }
};

exports.deleteSpecialSchedule = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const del = await query.run('DELETE FROM special_work_schedules WHERE id = ?', [id]);
    if (del.changes === 0) {
      return res.status(404).json({ success: false, message: 'Jadwal tanggal spesial tidak ditemukan.' });
    }
    res.json({ success: true, message: 'Jadwal tanggal spesial berhasil dihapus.' });
  } catch (error) {
    console.error('API Error (deleteSpecialSchedule):', error);
    res.status(500).json({ success: false, message: 'Gagal menghapus jadwal tanggal spesial.' });
  }
};

function validateBackupRatePayload(body = {}) {
  const name = String(body.name || '').trim();
  if (!name) return { error: 'Nama aturan tarif backup wajib diisi.' };
  const amount = Number(body.amount_per_shift);
  if (!Number.isFinite(amount) || amount < 0) return { error: 'Nominal upah backup per shift tidak valid.' };
  const effective_from = String(body.effective_from || '2000-01-01').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effective_from)) return { error: 'Format effective_from harus YYYY-MM-DD.' };
  const effective_to = body.effective_to ? String(body.effective_to).trim() : null;
  if (effective_to && !/^\d{4}-\d{2}-\d{2}$/.test(effective_to)) return { error: 'Format effective_to harus YYYY-MM-DD.' };
  const branch_id = body.branch_id ? parseInt(body.branch_id, 10) : null;
  const city = branch_id ? null : (body.city ? String(body.city).trim() : null);
  const is_active = body.is_active === false || body.is_active === 0 ? 0 : 1;
  const notes = body.notes ? String(body.notes).trim() : null;
  return {
    data: {
      name,
      city,
      branch_id,
      amount_per_shift: Math.round(amount),
      effective_from,
      effective_to,
      is_active,
      notes,
    },
  };
}

exports.getBackupRates = async (req, res) => {
  try {
    const rows = await query.all(
      `SELECT r.*, b.name AS branch_name, b.city AS branch_city
       FROM backup_rate_rules r
       LEFT JOIN branches b ON b.id = r.branch_id
       ORDER BY r.is_active DESC, r.effective_from DESC, r.id DESC`
    );
    res.json({
      success: true,
      data: rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })),
    });
  } catch (error) {
    console.error('API Error (getBackupRates):', error);
    res.status(500).json({ success: false, message: 'Gagal memuat aturan tarif backup.' });
  }
};

exports.createBackupRate = async (req, res) => {
  try {
    const { data, error } = validateBackupRatePayload(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    const result = await query.run(
      `INSERT INTO backup_rate_rules (name, city, branch_id, amount_per_shift, effective_from, effective_to, is_active, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [data.name, data.city, data.branch_id, data.amount_per_shift, data.effective_from, data.effective_to, data.is_active, data.notes]
    );
    const created = await query.get(
      `SELECT r.*, b.name AS branch_name FROM backup_rate_rules r LEFT JOIN branches b ON b.id = r.branch_id WHERE r.id = ?`,
      [result.id]
    );
    res.status(201).json({
      success: true,
      message: `Aturan tarif "${data.name}" berhasil ditambahkan.`,
      data: { ...created, is_active: Boolean(created.is_active) },
    });
  } catch (error) {
    console.error('API Error (createBackupRate):', error);
    res.status(500).json({ success: false, message: 'Gagal menambahkan aturan tarif backup.' });
  }
};

exports.updateBackupRate = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await query.get('SELECT * FROM backup_rate_rules WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ success: false, message: 'Aturan tarif backup tidak ditemukan.' });
    const { data, error } = validateBackupRatePayload({ ...existing, ...req.body });
    if (error) return res.status(400).json({ success: false, message: error });
    await query.run(
      `UPDATE backup_rate_rules
       SET name = ?, city = ?, branch_id = ?, amount_per_shift = ?, effective_from = ?, effective_to = ?, is_active = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [data.name, data.city, data.branch_id, data.amount_per_shift, data.effective_from, data.effective_to, data.is_active, data.notes, id]
    );
    const updated = await query.get(
      `SELECT r.*, b.name AS branch_name FROM backup_rate_rules r LEFT JOIN branches b ON b.id = r.branch_id WHERE r.id = ?`,
      [id]
    );
    res.json({
      success: true,
      message: `Aturan tarif "${data.name}" diperbarui.`,
      data: { ...updated, is_active: Boolean(updated.is_active) },
    });
  } catch (error) {
    console.error('API Error (updateBackupRate):', error);
    res.status(500).json({ success: false, message: 'Gagal memperbarui aturan tarif backup.' });
  }
};

exports.deleteBackupRate = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const del = await query.run('DELETE FROM backup_rate_rules WHERE id = ?', [id]);
    if (del.changes === 0) return res.status(404).json({ success: false, message: 'Aturan tarif backup tidak ditemukan.' });
    res.json({ success: true, message: 'Aturan tarif backup dihapus.' });
  } catch (error) {
    console.error('API Error (deleteBackupRate):', error);
    res.status(500).json({ success: false, message: 'Gagal menghapus aturan tarif backup.' });
  }
};

