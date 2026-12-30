import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { attendanceApi, branchApi } from '../services/api';

const fmt = (n) => n != null ? new Intl.NumberFormat('id-ID').format(n) : '0';

const STATUS_COLORS = {
  'Hadir':       { bg: 'rgba(16,185,129,0.15)',  color: '#10b981' },
  'Telat':       { bg: 'rgba(245,158,11,0.15)',  color: '#f59e0b' },
  'Tidak Hadir': { bg: 'rgba(239,68,68,0.15)',   color: '#ef4444' },
  'Izin':        { bg: 'rgba(99,102,241,0.15)',  color: '#6366f1' },
  'Sakit':       { bg: 'rgba(59,130,246,0.15)',  color: '#3b82f6' },
  'Cuti':        { bg: 'rgba(20,184,166,0.15)',  color: '#14b8a6' },
  'Libur':       { bg: 'rgba(168,85,247,0.15)',  color: '#a855f7' },
  'Belum Absen': { bg: 'rgba(107,114,128,0.1)',  color: '#6b7280' },
};

function StatusBadge({ status }) {
  const c = STATUS_COLORS[status] || STATUS_COLORS['Belum Absen'];
  return (
    <span style={{
      background: c.bg, color: c.color,
      padding: '3px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 700,
      whiteSpace: 'nowrap', display: 'inline-block',
    }}>{status || 'Belum Absen'}</span>
  );
}

const inputS = {
  background: 'var(--bg-input)', border: '1px solid var(--border-color)', borderRadius: '8px',
  padding: '6px 10px', color: 'var(--text-primary)', fontSize: '13px',
  boxSizing: 'border-box', outline: 'none', fontFamily: 'inherit',
};

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function currentPeriod() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function periodOptions() {
  const opts = [];
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    opts.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return opts;
}

function getAreaOptions(branches = []) {
  const base = ['Bandung', 'Cimahi'];
  const seen = new Set(base.map(c => c.toLowerCase()));
  const extra = [];
  for (const b of branches) {
    const city = String(b.city || '').trim();
    if (!city) continue;
    const key = city.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      extra.push(city);
    }
  }
  return [...base, ...extra.sort((a, b) => a.localeCompare(b))];
}

// ──────────────────────────────────────────────────────────────────────────────
// Tab 1: Input Harian
// ──────────────────────────────────────────────────────────────────────────────

function InputHarian({ branches }) {
  const [date, setDate] = useState(todayStr);
  const [cityFilter, setCityFilter] = useState('');
  const [branchId, setBranchId] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [cutoffs, setCutoffs] = useState({ pagi: '06:30', siang: '14:30' });
  const [csCutoffs, setCsCutoffs] = useState({ pagi: '06:30', siang: '11:30', sore: '16:30' });
  const [csSchedules, setCsSchedules] = useState({
    Pagi: { start: '06:30', end: '12:00' },
    Siang: { start: '11:30', end: '17:00' },
    Sore: { start: '16:30', end: '22:00' },
  });
  const [staffSchedule, setStaffSchedule] = useState({ start: '08:00', end: '16:00', cutoff: '08:00' });
  const [scheduleInfo, setScheduleInfo] = useState({ type: 'normal', label: 'Jadwal Normal (Senin–Sabtu)', is_free_late: false, target_group: 'all' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [edits, setEdits] = useState({});
  const [saving, setSaving] = useState({});
  const [saved, setSaved] = useState({});
  const [backupSessions, setBackupSessions] = useState([]);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [allStaff, setAllStaff] = useState([]);
  const [savingBackup, setSavingBackup] = useState(false);
  const [backupForm, setBackupForm] = useState({
    employee_id: '',
    branch_id: '',
    shift: 'Siang',
    check_in_time: '',
    replaced_employee_id: '',
    charge_replaced: false,
    payment_source: 'payroll',
    notes: '',
  });

  const areaOptions = getAreaOptions(branches);
  const filteredBranches = cityFilter
    ? branches.filter(b => String(b.city || '').trim().toLowerCase().includes(cityFilter.toLowerCase()))
    : branches;

  const fetchRows = useCallback(async () => {
    if (!date) return;
    setLoading(true);
    setError('');
    setSaved({});
    try {
      const params = { date };
      if (cityFilter) params.city = cityFilter;
      if (branchId) params.branch_id = branchId;
      const res = await attendanceApi.getByDate(params);
      if (res.success) {
        setRows(res.data || []);
        setBackupSessions(res.backup_sessions || []);
        if (res.cutoffs) {
          setCutoffs({
            pagi: res.cutoffs.pagi || res.cutoffs.morning || '06:30',
            siang: res.cutoffs.siang || res.cutoffs.afternoon || '14:30',
          });
        }
        if (res.cs_cutoffs) {
          setCsCutoffs({
            pagi: res.cs_cutoffs.pagi || '06:30',
            siang: res.cs_cutoffs.siang || '11:30',
            sore: res.cs_cutoffs.sore || '16:30',
          });
        }
        if (res.cs_schedules) {
          setCsSchedules(res.cs_schedules);
        }
        if (res.staff_schedule) {
          setStaffSchedule(res.staff_schedule);
        }
        if (res.schedule_info) {
          setScheduleInfo(res.schedule_info);
        } else {
          setScheduleInfo({ type: 'normal', label: 'Jadwal Normal (Senin–Sabtu)', is_free_late: false, target_group: 'all' });
        }
        const init = {};
        for (const r of (res.data || [])) {
          const isStaffRow = Boolean(r.is_staff) && !Boolean(r.is_cs);
          const normalizedShift = isStaffRow
            ? (r.shift === 'Fullday' ? 'Fullday' : 'Staff')
            : (r.shift || 'Pagi');
          init[r.id] = {
            shift: normalizedShift,
            check_in_time: r.check_in_time || '',
            status: r.status === 'Belum Absen' ? 'Tidak Hadir' : r.status,
            notes: r.notes || '',
            manual_status: Boolean(r.record_id && r.check_in_time),
          };
        }
        setEdits(init);
      } else {
        setError(res.message || 'Gagal memuat data absensi.');
      }
    } catch (err) {
      setError(err.message || 'Gagal memuat data absensi.');
    } finally {
      setLoading(false);
    }
  }, [date, cityFilter, branchId]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const set = (empId, field, val) => {
    setSaved(p => {
      if (!p[empId]) return p;
      const next = { ...p };
      delete next[empId];
      return next;
    });
    const targetEmp = rows.find(r => r.id === empId);
    const isCsEmp = Boolean(targetEmp?.is_cs);
    const isStaffEmp = Boolean(targetEmp?.is_staff) && !isCsEmp;
    setEdits(p => {
      const cur = p[empId] || { shift: isStaffEmp ? 'Staff' : 'Pagi', check_in_time: '', status: 'Tidak Hadir', notes: '' };
      const updated = { ...cur, [field]: val };
      if (field === 'check_in_time' || field === 'shift') {
        updated.manual_status = false;
        if (field === 'check_in_time') {
          if (!val && ['Hadir', 'Telat', 'Belum Absen'].includes(cur.status)) {
            updated.status = 'Tidak Hadir';
          } else if (val) {
            updated.shift = detectRegularShiftFromTime(val, cur.shift, isCsEmp, isStaffEmp);
          }
        }
      } else if (field === 'status') {
        if (['Tidak Hadir', 'Izin', 'Sakit', 'Cuti', 'Libur'].includes(val)) {
          updated.check_in_time = '';
          updated.manual_status = false;
        } else {
          updated.manual_status = true;
        }
      }
      return { ...p, [empId]: updated };
    });
  };

  const openBackupModal = async () => {
    setBackupForm({
      employee_id: '',
      branch_id: branchId || '',
      shift: 'Siang',
      check_in_time: '',
      replaced_employee_id: '',
      charge_replaced: false,
      payment_source: 'payroll',
      notes: '',
    });
    setShowBackupModal(true);
    if (allStaff.length === 0) {
      try {
        const res = await attendanceApi.getEmployees();
        if (res.success) setAllStaff(res.data || []);
      } catch {}
    }
  };

  const handleCreateBackup = async (ev) => {
    ev.preventDefault();
    setSavingBackup(true);
    try {
      const res = await attendanceApi.createBackup({
        employee_id: Number(backupForm.employee_id),
        date,
        shift: backupForm.shift,
        branch_id: Number(backupForm.branch_id),
        check_in_time: backupForm.check_in_time || '',
        replaced_employee_id: backupForm.replaced_employee_id ? Number(backupForm.replaced_employee_id) : null,
        charge_replaced: backupForm.payment_source === 'outlet_cash'
          ? false
          : (backupForm.replaced_employee_id ? Boolean(backupForm.charge_replaced) : false),
        payment_source: backupForm.payment_source || 'payroll',
        notes: backupForm.notes || '',
      });
      if (res.success) {
        setShowBackupModal(false);
        fetchRows();
      } else {
        alert(res.message || 'Gagal menyimpan data backup.');
      }
    } catch (err) {
      alert(err.message || 'Gagal menyimpan data backup.');
    } finally {
      setSavingBackup(false);
    }
  };

  const handleToggleBackupCharge = async (b) => {
    try {
      const res = await attendanceApi.toggleBackupCharge(b.id, !b.charge_replaced);
      if (res.success) fetchRows();
      else alert(res.message || 'Gagal mengubah opsi potongan backup.');
    } catch (err) {
      alert(err.message || 'Gagal mengubah opsi potongan backup.');
    }
  };

  const handleDeleteBackup = async (b) => {
    if (!window.confirm(`Hapus sesi backup ${b.employee_name} (${b.shift}) di ${b.branch_name}?`)) return;
    try {
      const res = await attendanceApi.deleteBackup(b.id);
      if (res.success) fetchRows();
      else alert(res.message || 'Gagal menghapus data backup.');
    } catch (err) {
      alert(err.message || 'Gagal menghapus data backup.');
    }
  };

  const selectedBackupEmp = allStaff.find(s => String(s.id) === String(backupForm.employee_id));
  const selectedBackupIsCs = selectedBackupEmp && (
    /\bcs\b|c[ou]st[uo]mer\s*service/i.test(String(selectedBackupEmp.position || '')) ||
    /^cs$/i.test(String(selectedBackupEmp.branch_name || '')) ||
    /^cs$/i.test(String(selectedBackupEmp.employee_type || ''))
  );
  const replacedCandidates = backupForm.branch_id
    ? allStaff.filter(s => String(s.branch_id) === String(backupForm.branch_id) && String(s.id) !== String(backupForm.employee_id))
    : [];

  const handleSave = async (emp, overrideData = null) => {
    if (!date) {
      alert('Pilih tanggal terlebih dahulu.');
      return;
    }
    const d = overrideData || edits[emp.id] || {};
    setSaving(p => ({ ...p, [emp.id]: true }));
    try {
      const res = await attendanceApi.upsertDaily(emp.id, date, d);
      if (res.success) {
        setSaved(p => ({ ...p, [emp.id]: res.data.status }));
        setRows(prev => prev.map(r => r.id === emp.id
          ? {
              ...r,
              ...res.data,
              id: emp.id,
              record_id: res.data.record_id ?? res.data.id ?? r.record_id,
            }
          : r
        ));
      } else {
        alert(res.message || 'Gagal menyimpan absensi.');
      }
    } catch (err) {
      alert(err.message || 'Gagal menyimpan absensi.');
    } finally {
      setSaving(p => ({ ...p, [emp.id]: false }));
    }
  };

  const filteredRows = rows.filter(r => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (r.name || '').toLowerCase().includes(q) || (r.branch_name || '').toLowerCase().includes(q) || (r.position || '').toLowerCase().includes(q);
  });

  // Split: belum diisi (no record) vs sudah diisi (has record)
  const belumRows = filteredRows.filter(r => !r.record_id && !saved[r.id]);
  const sudahRows = filteredRows.filter(r => r.record_id || saved[r.id]);

  const hadir = sudahRows.filter(r => (saved[r.id] || r.status) === 'Hadir').length;
  const telat = sudahRows.filter(r => (saved[r.id] || r.status) === 'Telat').length;
  const absen = sudahRows.filter(r => (saved[r.id] || r.status) === 'Tidak Hadir').length;
  const libur = sudahRows.filter(r => (saved[r.id] || r.status) === 'Libur').length;

  const renderRow = (emp) => {
    const e = edits[emp.id] || {};
    const savedStatus = saved[emp.id];
    const isSaving = !!saving[emp.id];
    const isBelum = !emp.record_id && !savedStatus;

    const isCs = Boolean(emp.is_cs);
    const isStaff = Boolean(emp.is_staff) && !isCs;
    let previewStatus = e.status || 'Tidak Hadir';
    if (e.check_in_time && !e.manual_status) {
      const freeLateApplies =
        scheduleInfo?.is_free_late &&
        (scheduleInfo.target_group === 'all' ||
          (scheduleInfo.target_group === 'cs' && isCs) ||
          (scheduleInfo.target_group === 'staff' && isStaff) ||
          (scheduleInfo.target_group === 'regular' && !isCs && !isStaff));
      if (freeLateApplies) {
        previewStatus = 'Hadir';
      } else {
        const cutoff = isCs
          ? (e.shift === 'Sore' ? csCutoffs.sore : e.shift === 'Siang' ? csCutoffs.siang : csCutoffs.pagi)
          : isStaff
            ? (staffSchedule.cutoff || staffSchedule.start || '08:00')
            : (e.shift === 'Siang' ? cutoffs.siang : cutoffs.pagi);
        previewStatus = e.check_in_time > cutoff ? 'Telat' : 'Hadir';
      }
    }

    return (
      <tr key={emp.id} style={{
        background: isBelum ? 'rgba(245,158,11,0.04)' : 'rgba(16,185,129,0.03)',
        borderLeft: isBelum ? '3px solid rgba(245,158,11,0.4)' : '3px solid rgba(16,185,129,0.3)',
      }}>
        <td>
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span>{emp.name}</span>
            {emp.employee_status && emp.employee_status !== 'Active' && (
              <span style={{ background: 'rgba(239,68,68,0.14)', color: '#ef4444', padding: '1px 6px', borderRadius: '8px', fontSize: '10px', fontWeight: 700 }}>
                Resign{emp.resign_date ? ` (${emp.resign_date.slice(8, 10)}/${emp.resign_date.slice(5, 7)})` : ''}
              </span>
            )}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', marginTop: '2px' }}>
            <span style={{ background: 'rgba(59,130,246,0.12)', color: '#3b82f6', padding: '1px 6px', borderRadius: '10px', fontSize: '10px', fontWeight: 600 }}>{emp.employee_type}</span>
            {isCs && (
              <span style={{ background: 'rgba(139,92,246,0.16)', color: 'var(--color-primary)', padding: '1px 6px', borderRadius: '10px', fontSize: '10px', fontWeight: 700 }}>
                CS · 3 Shift
              </span>
            )}
            {isStaff && (
              <span style={{ background: 'rgba(16,185,129,0.16)', color: '#10b981', padding: '1px 6px', borderRadius: '10px', fontSize: '10px', fontWeight: 700 }}>
                Staff · {staffSchedule.start || '08:00'}–{staffSchedule.end || '16:00'}
              </span>
            )}
            <span>{emp.position || ''}</span>
          </div>
        </td>
        <td style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
          <div>{emp.branch_name || '—'}</div>
          {emp.branch_city && (
            <span style={{ fontSize: '10px', fontWeight: 700, padding: '1px 6px', borderRadius: '6px', background: String(emp.branch_city).toLowerCase().includes('cimahi') ? 'rgba(20,184,166,0.14)' : 'rgba(99,102,241,0.14)', color: String(emp.branch_city).toLowerCase().includes('cimahi') ? '#14b8a6' : '#818cf8' }}>
              {emp.branch_city}
            </span>
          )}
        </td>
        <td>
          <select
            style={{ ...inputS, width: (isCs || isStaff) ? '155px' : '95px', padding: '5px 8px' }}
            value={e.shift || (isStaff ? 'Staff' : 'Pagi')}
            onChange={ev => set(emp.id, 'shift', ev.target.value)}
          >
            {isCs ? (
              <>
                <option value="Pagi">Pagi ({csSchedules.Pagi?.start || '06:30'}–{csSchedules.Pagi?.end || '12:00'})</option>
                <option value="Siang">Siang ({csSchedules.Siang?.start || '11:30'}–{csSchedules.Siang?.end || '17:00'})</option>
                <option value="Sore">Sore ({csSchedules.Sore?.start || '16:30'}–{csSchedules.Sore?.end || '22:00'})</option>
                <option value="Fullday">Fullday (2 Hari)</option>
              </>
            ) : isStaff ? (
              <>
                <option value="Staff">Staff ({staffSchedule.start || '08:00'}–{staffSchedule.end || '16:00'})</option>
                <option value="Fullday">Fullday (2 Hari)</option>
              </>
            ) : (
              <>
                <option value="Pagi">Pagi</option>
                <option value="Siang">Siang</option>
                <option value="Fullday">Fullday (2 Hari)</option>
              </>
            )}
          </select>
        </td>
        <td>
          <input
            type="text"
            inputMode="numeric"
            maxLength={5}
            placeholder="HH:MM"
            style={{ ...inputS, width: '92px', padding: '5px 8px', textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
            value={e.check_in_time || ''}
            onChange={ev => {
              let v = ev.target.value.replace(/[^\d:]/g, '').slice(0, 5);
              if (/^\d{4}$/.test(v)) v = `${v.slice(0, 2)}:${v.slice(2)}`;
              set(emp.id, 'check_in_time', v);
            }}
            onBlur={ev => {
              const norm = normalizeQuickTime(ev.target.value);
              if (norm !== (e.check_in_time || '')) {
                set(emp.id, 'check_in_time', norm);
              }
            }}
            onKeyDown={ev => {
              if (ev.key === 'Enter' && !isSaving) {
                ev.preventDefault();
                const norm = normalizeQuickTime(e.check_in_time);
                const nextShift = norm ? detectRegularShiftFromTime(norm, e.shift || (isStaff ? 'Staff' : 'Pagi'), isCs, isStaff) : (e.shift || (isStaff ? 'Staff' : 'Pagi'));
                if (norm !== (e.check_in_time || '')) {
                  set(emp.id, 'check_in_time', norm);
                }
                handleSave(emp, { ...e, check_in_time: norm, shift: nextShift });
              }
            }}
          />
        </td>
        <td>
          <select
            style={{
              ...inputS,
              width: '126px',
              padding: '5px 8px',
              fontWeight: 600,
              color:
                previewStatus === 'Hadir' ? '#10b981' :
                previewStatus === 'Telat' ? '#f59e0b' :
                previewStatus === 'Libur' ? '#a855f7' :
                previewStatus === 'Tidak Hadir' ? '#ef4444' :
                'var(--text-primary)',
            }}
            value={e.check_in_time ? previewStatus : (e.status || 'Tidak Hadir')}
            onChange={ev => set(emp.id, 'status', ev.target.value)}
          >
            {e.check_in_time && <option value="Hadir">Hadir</option>}
            {e.check_in_time && <option value="Telat">Telat</option>}
            <option value="Tidak Hadir">Tidak Hadir</option>
            <option value="Izin">Izin</option>
            <option value="Sakit">Sakit</option>
            <option value="Cuti">Cuti</option>
            <option value="Libur">Libur</option>
          </select>
        </td>
        <td>
          <input
            type="text"
            placeholder="Catatan (opsional)"
            style={{ ...inputS, width: '100%' }}
            value={e.notes || ''}
            onChange={ev => set(emp.id, 'notes', ev.target.value)}
            onKeyDown={ev => {
              if (ev.key === 'Enter' && !isSaving) {
                ev.preventDefault();
                handleSave(emp);
              }
            }}
          />
        </td>
        <td style={{ textAlign: 'center' }}>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleSave(emp)}
            style={{
              background: savedStatus ? 'rgba(16,185,129,0.15)' : isBelum ? 'rgba(245,158,11,0.15)' : 'rgba(139,92,246,0.15)',
              border: `1px solid ${savedStatus ? 'rgba(16,185,129,0.3)' : isBelum ? 'rgba(245,158,11,0.3)' : 'rgba(139,92,246,0.3)'}`,
              color: savedStatus ? '#10b981' : isBelum ? '#f59e0b' : 'var(--color-primary)',
              padding: '6px 14px', borderRadius: '8px',
              cursor: isSaving ? 'not-allowed' : 'pointer',
              fontSize: '12px', fontWeight: 600, whiteSpace: 'nowrap', fontFamily: 'inherit',
            }}>
            {isSaving ? '...' : savedStatus ? '✓ Tersimpan' : (emp.record_id ? 'Update' : 'Simpan')}
          </button>
        </td>
      </tr>
    );
  };

  const theadRow = (
    <tr>
      <th style={{ minWidth: '160px' }}>Karyawan</th>
      <th>Cabang</th>
      <th style={{ width: '100px' }}>Shift</th>
      <th style={{ width: '110px' }}>Jam Masuk</th>
      <th style={{ width: '130px' }}>Status</th>
      <th style={{ width: '180px' }}>Keterangan</th>
      <th style={{ textAlign: 'center', width: '100px' }}>Aksi</th>
    </tr>
  );

  return (
    <div>
      {/* Area / Kota Category Pills (Bandung / Cimahi) */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px', alignItems: 'center' }}>
        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginRight: '4px' }}>📍 Area Cabang:</span>
        {['', ...areaOptions].map((area) => {
          const active = cityFilter === area;
          return (
            <button
              key={area || 'all'}
              type="button"
              onClick={() => {
                setCityFilter(area);
                setBranchId('');
              }}
              style={{
                padding: '6px 14px',
                borderRadius: '20px',
                border: active ? '1.5px solid var(--primary)' : '1px solid var(--border-color)',
                background: active ? 'var(--primary)' : 'var(--bg-surface)',
                color: active ? '#fff' : 'var(--text-secondary)',
                fontSize: '12.5px',
                fontWeight: active ? 700 : 600,
                cursor: 'pointer',
              }}
            >
              {area ? area : 'Semua Area'}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="glass-panel" style={{ padding: '16px 20px', marginBottom: '16px', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '4px' }}>Tanggal</label>
          <input type="date" style={{ ...inputS, width: '180px', maxWidth: '100%', padding: '9px 12px' }} value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '4px' }}>Cabang {cityFilter ? `(${cityFilter})` : ''}</label>
          <select style={{ ...inputS, width: '200px', maxWidth: '100%', padding: '9px 13px' }} value={branchId} onChange={e => setBranchId(e.target.value)}>
            <option value="">{cityFilter ? `Semua Cabang ${cityFilter}` : 'Semua Cabang'}</option>
            {filteredBranches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '4px' }}>Cari Karyawan</label>
          <input
            type="text"
            placeholder="Ketik nama atau cabang..."
            style={{ ...inputS, width: '210px', maxWidth: '100%', padding: '9px 12px' }}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', paddingBottom: '2px', alignItems: 'center' }}>
          <span style={{ fontSize: '13px', color: '#f59e0b', fontWeight: 700 }}>{belumRows.length} belum diisi</span>
          <span style={{ fontSize: '13px', color: '#10b981', fontWeight: 600 }}>{hadir} Hadir</span>
          <span style={{ fontSize: '13px', color: '#f59e0b', fontWeight: 600 }}>{telat} Telat</span>
          <span style={{ fontSize: '13px', color: '#ef4444', fontWeight: 600 }}>{absen} Absen</span>
          <span style={{ fontSize: '13px', color: '#a855f7', fontWeight: 600 }}>{libur} Libur</span>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <button
            type="button"
            onClick={openBackupModal}
            className="btn btn-primary"
            style={{ padding: '8px 14px', fontSize: '12.5px', fontWeight: 700 }}
          >
            + Input Backup
          </button>
        </div>
      </div>

      {error && (
        <div className="glass-panel" style={{ padding: '12px 16px', marginBottom: '16px', border: '1px solid rgba(239,68,68,0.35)', background: 'var(--color-danger-bg)', color: 'var(--color-danger)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '13px', fontWeight: 600 }}>⚠ {error}</span>
          <button type="button" onClick={fetchRows} className="btn btn-secondary" style={{ fontSize: '12px', padding: '6px 12px' }}>Coba Lagi</button>
        </div>
      )}

      {loading ? (
        <div className="glass-panel" style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
          <div className="loading-spinner" style={{ margin: '0 auto 12px' }} />Memuat data...
        </div>
      ) : rows.length === 0 ? (
        <div className="glass-panel" style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
          Tidak ada karyawan aktif. Tambah karyawan di menu Data Karyawan.
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="glass-panel" style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
          Tidak ada karyawan yang cocok dengan pencarian &quot;{search}&quot;.
        </div>
      ) : (
        <>
          {/* ── Belum Diisi ── */}
          {belumRows.length > 0 && (
            <div className="glass-panel" style={{ marginBottom: '16px', border: '1px solid rgba(245,158,11,0.25)' }}>
              <div style={{
                padding: '10px 20px', borderBottom: '1px solid rgba(245,158,11,0.2)',
                display: 'flex', alignItems: 'center', gap: '8px',
                background: 'rgba(245,158,11,0.06)', borderRadius: '12px 12px 0 0',
              }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#f59e0b' }}>
                  ● Belum Diisi
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  — {belumRows.length} karyawan perlu diisi absensinya
                </span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>{theadRow}</thead>
                  <tbody>{belumRows.map(renderRow)}</tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── Sudah Diisi ── */}
          {sudahRows.length > 0 && (
            <div className="glass-panel" style={{ border: '1px solid rgba(16,185,129,0.2)', opacity: belumRows.length > 0 ? 0.85 : 1 }}>
              <div style={{
                padding: '10px 20px', borderBottom: '1px solid rgba(16,185,129,0.15)',
                display: 'flex', alignItems: 'center', gap: '8px',
                background: 'rgba(16,185,129,0.05)', borderRadius: '12px 12px 0 0',
              }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#10b981' }}>
                  ✓ Sudah Diisi
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  — {sudahRows.length} karyawan
                </span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>{theadRow}</thead>
                  <tbody>{sudahRows.map(renderRow)}</tbody>
                </table>
              </div>
            </div>
          )}
          {/* ── Sesi Backup Antar Cabang ── */}
          {backupSessions.length > 0 && (
            <div className="glass-panel" style={{ marginTop: '16px', border: '1px solid rgba(59,130,246,0.28)' }}>
              <div style={{
                padding: '10px 20px', borderBottom: '1px solid rgba(59,130,246,0.2)',
                display: 'flex', alignItems: 'center', gap: '8px',
                background: 'rgba(59,130,246,0.06)', borderRadius: '12px 12px 0 0',
              }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#3b82f6' }}>
                  🔁 Sesi Backup Antar Cabang
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  — {backupSessions.length} sesi tercatat pada {date}
                </span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Karyawan Backup</th>
                      <th>Cabang Tujuan</th>
                      <th>Shift</th>
                      <th style={{ textAlign: 'center' }}>Jam Masuk</th>
                      <th style={{ textAlign: 'center' }}>Status</th>
                      <th>Menggantikan</th>
                      <th style={{ textAlign: 'right' }}>Upah Backup</th>
                      <th style={{ textAlign: 'center' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backupSessions.map(b => (
                      <tr key={b.id}>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{b.employee_name}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {b.home_branch_id && Number(b.home_branch_id) === Number(b.branch_id)
                              ? <span style={{ color: '#8b5cf6', fontWeight: 600 }}>Backup Partner ({b.home_branch_name || 'Cabang Sama'})</span>
                              : <>Backup dari <strong>{b.home_branch_name || '—'}</strong></>}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '13px' }}>{b.branch_name}</div>
                          {b.branch_city && <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{b.branch_city}</span>}
                        </td>
                        <td>
                          <span style={{ background: 'rgba(59,130,246,0.14)', color: '#3b82f6', padding: '2px 8px', borderRadius: '8px', fontSize: '11px', fontWeight: 700 }}>
                            {b.shift}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{b.check_in_time || '—'}</td>
                        <td style={{ textAlign: 'center' }}><StatusBadge status={b.status} /></td>
                        <td style={{ fontSize: '12.5px' }}>
                          {b.replaced_name ? (
                            <div>
                              <span style={{ fontWeight: 600 }}>{b.replaced_name}</span>
                              {b.payment_source === 'outlet_cash' ? (
                                <span
                                  style={{
                                    marginLeft: '6px',
                                    background: 'rgba(148,163,184,0.14)',
                                    border: '1px solid rgba(148,163,184,0.3)',
                                    color: 'var(--text-muted)',
                                    padding: '1px 7px',
                                    borderRadius: '6px',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                  }}
                                >
                                  Kas Outlet — tdk potong
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleToggleBackupCharge(b)}
                                  title="Klik untuk ubah: Potong gaji karyawan yang digantikan (Skema A) vs Ditanggung Kantor"
                                  style={{
                                    marginLeft: '6px',
                                    background: b.charge_replaced ? 'rgba(249,115,22,0.14)' : 'rgba(148,163,184,0.14)',
                                    border: `1px solid ${b.charge_replaced ? 'rgba(249,115,22,0.3)' : 'rgba(148,163,184,0.3)'}`,
                                    color: b.charge_replaced ? '#f97316' : 'var(--text-muted)',
                                    padding: '1px 7px',
                                    borderRadius: '6px',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    fontFamily: 'inherit',
                                  }}
                                >
                                  {b.charge_replaced ? 'Potong Ybs' : 'Ditanggung Kantor'}
                                </button>
                              )}
                              {b.replaced_status === 'Belum Absen' && (
                                <div style={{ fontSize: '10.5px', color: '#f59e0b', fontWeight: 700 }}>
                                  ⚠ Belum ada status (isi Izin/Sakit/Libur/Tdk Hadir)
                                </div>
                              )}
                            </div>
                          ) : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#10b981', fontVariantNumeric: 'tabular-nums' }}>
                          <div>Rp {fmt(b.rate_amount || 0)}</div>
                          {b.payment_source === 'outlet_cash' ? (
                            <span style={{ display: 'inline-block', marginTop: '2px', background: 'rgba(16,185,129,0.14)', color: '#10b981', border: '1px solid rgba(16,185,129,0.3)', padding: '1px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 700 }}>
                              Kas Outlet
                            </span>
                          ) : (
                            <span style={{ display: 'inline-block', marginTop: '2px', background: 'rgba(59,130,246,0.12)', color: '#3b82f6', border: '1px solid rgba(59,130,246,0.25)', padding: '1px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 700 }}>
                              Payroll
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleDeleteBackup(b)}
                            style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', padding: '4px 10px', borderRadius: '7px', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Input Backup */}
      {showBackupModal && createPortal(
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 3000, padding: '16px' }} onClick={() => !savingBackup && setShowBackupModal(false)}>
          <div className="card" style={{ width: '100%', maxWidth: '500px', maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-surface-opaque)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>🔁 Input Absen Backup ({date})</h3>
              <button type="button" onClick={() => setShowBackupModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer' }}>✕</button>
            </div>
            <form onSubmit={handleCreateBackup} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Karyawan yang Backup *</label>
                <select required style={{ ...inputS, width: '100%' }} value={backupForm.employee_id} onChange={e => setBackupForm(p => ({ ...p, employee_id: e.target.value, shift: 'Siang' }))}>
                  <option value="">— Pilih Karyawan —</option>
                  {allStaff.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.branch_name || 'Tanpa Cabang'} · {s.position || s.employee_type})</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Cabang Tujuan (Tempat Backup) *</label>
                <select required style={{ ...inputS, width: '100%' }} value={backupForm.branch_id} onChange={e => setBackupForm(p => ({ ...p, branch_id: e.target.value, replaced_employee_id: '' }))}>
                  <option value="">— Pilih Cabang Tujuan —</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name} ({b.city || '-'})</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Shift Backup *</label>
                  <select required style={{ ...inputS, width: '100%' }} value={backupForm.shift} onChange={e => setBackupForm(p => ({ ...p, shift: e.target.value }))}>
                    <option value="Pagi">Pagi</option>
                    <option value="Siang">Siang</option>
                    {selectedBackupIsCs && <option value="Sore">Sore (CS)</option>}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Jam Masuk (opsional)</label>
                  <input type="time" style={{ ...inputS, width: '100%' }} value={backupForm.check_in_time} onChange={e => setBackupForm(p => ({ ...p, check_in_time: e.target.value }))} />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Sumber Bayar Upah Backup</label>
                <select
                  style={{ ...inputS, width: '100%' }}
                  value={backupForm.payment_source}
                  onChange={e => {
                    const nextSource = e.target.value;
                    setBackupForm(p => ({
                      ...p,
                      payment_source: nextSource,
                      charge_replaced: nextSource === 'outlet_cash' ? false : p.charge_replaced,
                    }));
                  }}
                >
                  <option value="payroll">Payroll Pusat (masuk slip gaji)</option>
                  <option value="outlet_cash">Kas Operasional Outlet (dibayar cash di konter)</option>
                </select>
                {backupForm.payment_source === 'outlet_cash' && (
                  <div style={{ fontSize: '11px', color: '#10b981', marginTop: '4px' }}>
                    Tidak masuk slip gaji/payroll pusat dan tidak memotong gaji karyawan lain.
                  </div>
                )}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Menggantikan Karyawan (Opsional)</label>
                <select
                  style={{ ...inputS, width: '100%' }}
                  value={backupForm.replaced_employee_id}
                  onChange={e => {
                    const nextId = e.target.value;
                    const targetRow = rows.find(r => String(r.id) === String(nextId));
                    const targetStatus = edits[Number(nextId)]?.status || targetRow?.status || '';
                    const autoCharge = backupForm.payment_source !== 'outlet_cash' && Boolean(nextId) && !['Libur', 'Cuti', 'Sakit'].includes(targetStatus);
                    setBackupForm(p => ({ ...p, replaced_employee_id: nextId, charge_replaced: autoCharge }));
                  }}
                >
                  <option value="">— Tidak spesifik / Kosongkan —</option>
                  {replacedCandidates.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({s.position || s.employee_type})</option>
                  ))}
                </select>
                {backupForm.replaced_employee_id && backupForm.payment_source !== 'outlet_cash' && (
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginTop: '8px', padding: '8px 10px', borderRadius: '8px', background: 'rgba(249,115,22,0.08)', border: '1px solid rgba(249,115,22,0.22)', cursor: 'pointer', fontSize: '12px' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(backupForm.charge_replaced)}
                      onChange={e => setBackupForm(p => ({ ...p, charge_replaced: e.target.checked }))}
                      style={{ marginTop: '2px' }}
                    />
                    <div>
                      <div style={{ fontWeight: 700, color: '#f97316' }}>Potong gaji karyawan yang digantikan (Skema A)</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        Otomatis nonaktif untuk Libur/Cuti/Sakit. Jika dicentang &amp; status Tidak Hadir, potongan absen harian tidak dihitung ganda.
                      </div>
                    </div>
                  </label>
                )}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Catatan</label>
                <input type="text" placeholder="Contoh: Bantu shift siang dari grup WA" style={{ ...inputS, width: '100%' }} value={backupForm.notes} onChange={e => setBackupForm(p => ({ ...p, notes: e.target.value }))} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                <button type="button" onClick={() => setShowBackupModal(false)} className="btn btn-secondary">Batal</button>
                <button type="submit" disabled={savingBackup} className="btn btn-primary">{savingBackup ? 'Menyimpan...' : 'Simpan Backup'}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Shift cutoff info */}
      {scheduleInfo && scheduleInfo.type !== 'normal' && (
        <div style={{
          marginTop: '12px',
          padding: '10px 14px',
          borderRadius: '10px',
          background: scheduleInfo.type === 'special' ? 'rgba(236,72,153,0.12)' : 'rgba(245,158,11,0.12)',
          border: `1px solid ${scheduleInfo.type === 'special' ? 'rgba(236,72,153,0.35)' : 'rgba(245,158,11,0.35)'}`,
          color: 'var(--text-primary)',
          fontSize: '12.5px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
        }}>
          <span>{scheduleInfo.type === 'special' ? '🎉' : '☀️'}</span>
          <span>Berlaku <strong>{scheduleInfo.label}</strong></span>
          {scheduleInfo.is_free_late && (
            <span style={{ padding: '2px 8px', borderRadius: '6px', background: 'var(--color-success-bg)', color: 'var(--color-success)', fontSize: '11px', fontWeight: 700 }}>
              ✅ Bebas Telat
            </span>
          )}
          {scheduleInfo.notes && <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>— {scheduleInfo.notes}</span>}
        </div>
      )}
      <div style={{ marginTop: '10px', fontSize: '12px', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
        <div>
          Batas masuk Reguler: <strong>Shift Pagi {cutoffs.pagi}</strong> · <strong>Shift Siang {cutoffs.siang}</strong>.
        </div>
        <div>
          Khusus <strong>CS (3 Shift Otomatis)</strong>: <strong>Pagi {csSchedules.Pagi?.start || csCutoffs.pagi}–{csSchedules.Pagi?.end || '12:00'}</strong> · <strong>Siang {csSchedules.Siang?.start || csCutoffs.siang}–{csSchedules.Siang?.end || '17:00'}</strong> · <strong>Sore {csSchedules.Sore?.start || csCutoffs.sore}–{csSchedules.Sore?.end || '22:00'}</strong>. Status Hadir/Telat dihitung otomatis dari jam masuk.
        </div>
        <div>
          Khusus <strong>Staff (Non-CS)</strong>: <strong>{staffSchedule.start || '08:00'}–{staffSchedule.end || '16:00'}</strong> (batas masuk <strong>{staffSchedule.cutoff || staffSchedule.start || '08:00'}</strong>).
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Tab 2: Rekap Bulanan
// ──────────────────────────────────────────────────────────────────────────────

const DAY_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return `${DAY_ID[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')} ${MONTHS_SHORT_ID[d.getMonth()]}`;
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function timeToMinutes(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function getLateMinutes(row, isCs, cutoffs, csCutoffs, isStaff = false, staffCutoff = '08:00') {
  if (row.status !== 'Telat' || !row.check_in_time) return 0;
  const cutoff = row.effective_cutoff || (isCs
    ? (row.shift === 'Sore' ? csCutoffs.sore : row.shift === 'Siang' ? csCutoffs.siang : csCutoffs.pagi)
    : isStaff
      ? staffCutoff
      : (row.shift === 'Siang' ? cutoffs.siang : cutoffs.pagi));
  const inMin = timeToMinutes(row.check_in_time);
  const cutMin = timeToMinutes(cutoff);
  if (inMin === null || cutMin === null || inMin <= cutMin) return 0;
  return inMin - cutMin;
}

function buildPeriodDates(startDate, endDate) {
  if (!startDate || !endDate) return [];
  const res = [];
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  let cur = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  while (cur <= end && res.length < 45) {
    const dt = new Date(cur);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    res.push(`${yyyy}-${mm}-${dd}`);
    cur += 86400000;
  }
  return res;
}

function DetailModal({ emp, period, onClose }) {
  const [details, setDetails] = useState([]);
  const [backups, setBackups] = useState([]);
  const [periodRange, setPeriodRange] = useState(null);
  const [isCs, setIsCs] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [staffCutoff, setStaffCutoff] = useState('08:00');
  const [cutoffs, setCutoffs] = useState({ pagi: '06:30', siang: '14:30' });
  const [csCutoffs, setCsCutoffs] = useState({ pagi: '06:30', siang: '11:30', sore: '16:30' });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('list');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setStatusFilter('ALL');
    attendanceApi.getEmployeeDailyDetail(emp.id, period)
      .then(res => {
        if (!active) return;
        if (res.success) {
          setDetails(res.data || []);
          setBackups(res.backups || []);
          if (res.period_range) setPeriodRange(res.period_range);
          setIsCs(Boolean(res.is_cs));
          setIsStaff(Boolean(res.is_staff) && !Boolean(res.is_cs));
          if (res.staff_schedule?.cutoff) setStaffCutoff(res.staff_schedule.cutoff);
          if (res.cutoffs) setCutoffs(res.cutoffs);
          if (res.cs_cutoffs) setCsCutoffs(res.cs_cutoffs);
        } else {
          setError(res.message || 'Gagal memuat detail absensi.');
        }
      })
      .catch(err => {
        if (active) setError(err.message || 'Gagal memuat detail absensi.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [emp.id, period]);

  const ringkasan = {
    hadir: details.filter(d => d.status === 'Hadir').length,
    telat: details.filter(d => d.status === 'Telat').length,
    absen: details.filter(d => d.status === 'Tidak Hadir').length,
    izin: details.filter(d => d.status === 'Izin').length,
    sakit: details.filter(d => d.status === 'Sakit').length,
    cuti: details.filter(d => d.status === 'Cuti').length,
    libur: details.filter(d => d.status === 'Libur').length,
    fullday: details.filter(d => d.shift === 'Fullday' && ['Hadir', 'Telat'].includes(d.status)).length,
  };
  const normalWork = details.filter(d => d.shift !== 'Fullday' && ['Hadir', 'Telat'].includes(d.status)).length;
  const effectiveDays = normalWork + ringkasan.fullday * 2 + ringkasan.cuti;
  const totalCheckIns = ringkasan.hadir + ringkasan.telat;
  const onTimePct = totalCheckIns > 0 ? Math.round((ringkasan.hadir / totalCheckIns) * 100) : 100;

  const filteredDetails = details.filter(d => {
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'Fullday') return d.shift === 'Fullday' && ['Hadir', 'Telat'].includes(d.status);
    return d.status === statusFilter;
  });

  const filterPills = [
    { key: 'ALL', label: 'Semua', count: details.length, color: 'var(--text-primary)', bg: 'var(--bg-hover)' },
    { key: 'Hadir', label: 'Hadir', count: ringkasan.hadir, color: '#10b981', bg: 'rgba(16,185,129,0.14)' },
    { key: 'Telat', label: 'Telat', count: ringkasan.telat, color: '#f59e0b', bg: 'rgba(245,158,11,0.14)' },
    { key: 'Fullday', label: 'Fullday', count: ringkasan.fullday, color: '#ec4899', bg: 'rgba(236,72,153,0.14)' },
    { key: 'Libur', label: 'Libur', count: ringkasan.libur, color: '#a855f7', bg: 'rgba(168,85,247,0.14)' },
    { key: 'Tidak Hadir', label: 'Tdk Hadir', count: ringkasan.absen, color: '#ef4444', bg: 'rgba(239,68,68,0.14)' },
    { key: 'Izin', label: 'Izin', count: ringkasan.izin, color: '#6366f1', bg: 'rgba(99,102,241,0.14)' },
    { key: 'Sakit', label: 'Sakit', count: ringkasan.sakit, color: '#3b82f6', bg: 'rgba(59,130,246,0.14)' },
    { key: 'Cuti', label: 'Cuti', count: ringkasan.cuti, color: '#14b8a6', bg: 'rgba(20,184,166,0.14)' },
  ];

  const byDate = Object.fromEntries(details.map(d => [d.date, d]));
  const backupsByDate = {};
  for (const b of backups) {
    if (!backupsByDate[b.date]) backupsByDate[b.date] = [];
    backupsByDate[b.date].push(b);
  }
  const calendarDates = periodRange ? buildPeriodDates(periodRange.startDate, periodRange.endDate) : [];
  const firstDayOffset = calendarDates.length > 0
    ? (new Date(calendarDates[0] + 'T00:00:00').getDay() + 6) % 7 // Monday-first (0..6)
    : 0;

  return createPortal(
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 3000,
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
      backdropFilter: 'blur(6px)', overscrollBehavior: 'contain',
    }} onClick={onClose}>
      <div style={{
        background: 'var(--bg-surface-opaque)', borderRadius: '20px',
        width: '100%', maxWidth: '740px', maxHeight: '88vh',
        display: 'flex', flexDirection: 'column',
        boxShadow: '0 24px 80px rgba(0,0,0,0.5), var(--shadow-border)',
        border: '1px solid var(--border-color)',
        overflow: 'hidden',
      }} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
              <div style={{
                width: '44px', height: '44px', borderRadius: '14px', flexShrink: 0,
                background: 'linear-gradient(135deg, var(--primary), var(--secondary))',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#fff', fontWeight: 800, fontSize: '15px', letterSpacing: '0.5px',
                boxShadow: '0 4px 14px var(--primary-glow)',
              }}>
                {getInitials(emp.name)}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: 'var(--text-primary)' }}>{emp.name}</h3>
                  {emp.employee_type && (
                    <span style={{ background: 'rgba(59,130,246,0.14)', color: '#3b82f6', padding: '2px 8px', borderRadius: '8px', fontSize: '10px', fontWeight: 700 }}>
                      {emp.employee_type}
                    </span>
                  )}
                  {isCs && (
                    <span style={{ background: 'rgba(139,92,246,0.16)', color: 'var(--color-primary)', padding: '2px 8px', borderRadius: '8px', fontSize: '10px', fontWeight: 700 }}>
                      CS · 3 Shift
                    </span>
                  )}
                  {emp.employee_status && emp.employee_status !== 'Active' && (
                    <span style={{ background: 'rgba(239,68,68,0.14)', color: '#ef4444', padding: '2px 8px', borderRadius: '8px', fontSize: '10px', fontWeight: 700 }}>
                      Resign{emp.resign_date ? ` (${emp.resign_date.slice(8, 10)}/${emp.resign_date.slice(5, 7)})` : ''}
                    </span>
                  )}
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                  {emp.branch_name || 'Tanpa Cabang'} · {periodRange?.label || `Periode ${period}`}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {!loading && !error && (
                <div style={{
                  background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)',
                  borderRadius: '12px', padding: '6px 12px', textAlign: 'right',
                }}>
                  <div style={{ fontSize: '15px', fontWeight: 800, color: '#10b981', fontVariantNumeric: 'tabular-nums' }}>
                    {effectiveDays} Hari Efektif
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    {normalWork} normal · {ringkasan.fullday} fullday (×2)
                  </div>
                </div>
              )}
              <button type="button" onClick={onClose} aria-label="Tutup" style={{
                background: 'var(--bg-input)', border: '1px solid var(--border-color)',
                color: 'var(--text-muted)', fontSize: '15px', cursor: 'pointer',
                width: '34px', height: '34px', borderRadius: '10px', fontFamily: 'inherit',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>✕</button>
            </div>
          </div>

          {/* Punctuality progress bar */}
          {!loading && !error && details.length > 0 && (
            <div style={{ marginTop: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '5px' }}>
                <span>Proporsi Kehadiran ({details.length} hari tercatat)</span>
                <span style={{ fontWeight: 700, color: onTimePct >= 80 ? '#10b981' : '#f59e0b', fontVariantNumeric: 'tabular-nums' }}>
                  Ketepatan Waktu: {onTimePct}% ({ringkasan.hadir}/{totalCheckIns || 0})
                </span>
              </div>
              <div style={{ height: '6px', borderRadius: '999px', background: 'var(--bg-input)', overflow: 'hidden', display: 'flex', gap: '1px' }}>
                {[
                  [ringkasan.hadir, '#10b981'],
                  [ringkasan.telat, '#f59e0b'],
                  [ringkasan.libur + ringkasan.cuti, '#a855f7'],
                  [ringkasan.izin + ringkasan.sakit, '#3b82f6'],
                  [ringkasan.absen, '#ef4444'],
                ].map(([cnt, clr], idx) => cnt > 0 ? (
                  <div key={idx} style={{ width: `${(cnt / details.length) * 100}%`, background: clr, height: '100%' }} />
                ) : null)}
              </div>
            </div>
          )}

          {/* Interactive Filter Pills + View Switcher */}
          {!loading && !error && details.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {filterPills.map(p => {
                  const active = statusFilter === p.key;
                  const isZero = p.count === 0 && p.key !== 'ALL';
                  return (
                    <button
                      key={p.key}
                      type="button"
                      disabled={isZero}
                      onClick={() => { setStatusFilter(p.key); if (viewMode !== 'list') setViewMode('list'); }}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '5px',
                        padding: '5px 10px', borderRadius: '10px',
                        border: active ? `1.5px solid ${p.color}` : '1px solid var(--border-color)',
                        background: active ? p.bg : 'transparent',
                        color: active ? p.color : 'var(--text-secondary)',
                        opacity: isZero ? 0.42 : 1,
                        fontSize: '11.5px', fontWeight: active ? 700 : 600,
                        cursor: isZero ? 'default' : 'pointer',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <span>{p.label}</span>
                      <span style={{
                        background: active ? p.color : 'var(--bg-input)',
                        color: active ? '#fff' : p.color,
                        padding: '0 6px', borderRadius: '999px', fontSize: '10.5px', fontWeight: 700,
                      }}>{p.count}</span>
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', background: 'var(--bg-input)', padding: '3px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                {[
                  ['list', '📋 Daftar'],
                  ['calendar', '🗓️ Kalender'],
                ].map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    style={{
                      padding: '4px 10px', borderRadius: '7px', border: 'none', cursor: 'pointer',
                      fontSize: '11.5px', fontWeight: 600,
                      background: viewMode === mode ? 'var(--bg-card)' : 'transparent',
                      color: viewMode === mode ? 'var(--text-primary)' : 'var(--text-muted)',
                      boxShadow: viewMode === mode ? '0 1px 4px rgba(0,0,0,0.18)' : 'none',
                    }}
                  >{lbl}</button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div style={{ overflowY: 'auto', flex: 1, overscrollBehavior: 'contain', padding: viewMode === 'calendar' ? '16px 24px' : '0' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '56px', color: 'var(--text-muted)' }}>
              <div className="loading-spinner" style={{ margin: '0 auto 10px' }} />Memuat data absensi...
            </div>
          ) : error ? (
            <div style={{ textAlign: 'center', padding: '56px', color: 'var(--color-danger)' }}>
              ⚠ {error}
            </div>
          ) : details.length === 0 && backups.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '56px', color: 'var(--text-muted)' }}>
              Belum ada catatan absensi untuk periode ini.
            </div>
          ) : viewMode === 'calendar' ? (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px', marginBottom: '6px' }}>
                {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map(day => (
                  <div key={day} style={{ textAlign: 'center', fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', padding: '4px 0' }}>
                    {day}
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
                {Array.from({ length: firstDayOffset }).map((_, i) => (
                  <div key={`pad-${i}`} style={{ minHeight: '62px' }} />
                ))}
                {calendarDates.map(dateStr => {
                  const rec = byDate[dateStr];
                  const dayBackups = backupsByDate[dateStr] || [];
                  const hasBackup = dayBackups.length > 0;
                  const isLiburOrEmpty = !rec || rec.status === 'Libur';
                  const backupOnly = hasBackup && isLiburOrEmpty;

                  const dObj = new Date(dateStr + 'T00:00:00');
                  const dayNum = dObj.getDate();
                  const monthShort = MONTHS_SHORT_ID[dObj.getMonth()];
                  const isFullday = !backupOnly && rec?.shift === 'Fullday' && ['Hadir', 'Telat'].includes(rec?.status);
                  const badgeColor = backupOnly
                    ? '#3b82f6'
                    : !rec
                      ? 'var(--text-muted)'
                      : isFullday
                        ? '#ec4899'
                        : (STATUS_COLORS[rec.status]?.color || '#6b7280');
                  const badgeBg = backupOnly
                    ? 'rgba(59,130,246,0.12)'
                    : !rec
                      ? 'var(--bg-input)'
                      : isFullday
                        ? 'rgba(236,72,153,0.12)'
                        : (STATUS_COLORS[rec.status]?.bg || 'var(--bg-input)');
                  const backupTip = dayBackups.map(b => `Backup ${b.branch_name} (${b.shift}${b.check_in_time ? ` ${b.check_in_time}` : ''})`).join('; ');
                  const cellTip = backupOnly
                    ? `${dateStr}: ${backupTip}`
                    : rec
                      ? `${dateStr}: ${rec.shift || ''} · ${rec.status}${rec.check_in_time ? ` (${rec.check_in_time})` : ''}${hasBackup ? ` + ${backupTip}` : ''}`
                      : `${dateStr}: Belum ada catatan`;
                  const statusLabel = backupOnly
                    ? 'Backup'
                    : rec
                      ? `${isFullday ? 'Fullday' : rec.status}${hasBackup ? ' + Backup' : ''}`
                      : '—';
                  const timeLabel = backupOnly
                    ? (dayBackups[0]?.check_in_time || dayBackups[0]?.shift || '')
                    : (rec?.check_in_time || '');

                  return (
                    <div
                      key={dateStr}
                      title={cellTip}
                      style={{
                        minHeight: '64px', borderRadius: '10px', padding: '6px 7px',
                        background: badgeBg,
                        border: `1px solid ${(rec || backupOnly) ? `${badgeColor}40` : 'var(--border-color)'}`,
                        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '2px' }}>
                        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {dayNum} {dayNum === 1 || dateStr === calendarDates[0] ? monthShort : ''}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                          {isFullday && (
                            <span style={{ fontSize: '9px', fontWeight: 800, color: '#ec4899' }}>2×</span>
                          )}
                          {!backupOnly && hasBackup && (
                            <span style={{ fontSize: '8.5px', fontWeight: 800, color: '#3b82f6', background: 'rgba(59,130,246,0.16)', padding: '0 4px', borderRadius: '4px' }}>
                              +Bck
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ fontSize: '10px', fontWeight: 700, color: badgeColor, lineHeight: 1.2 }}>
                        {statusLabel}
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {timeLabel}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : filteredDetails.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
              Tidak ada data dengan filter <strong>{statusFilter}</strong>.
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Shift</th>
                  <th style={{ textAlign: 'center' }}>Jam Masuk</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                  <th>Catatan</th>
                </tr>
              </thead>
              <tbody>
                {filteredDetails.map(d => {
                  const isFullday = d.shift === 'Fullday' && ['Hadir', 'Telat'].includes(d.status);
                  const accentColor = isFullday
                    ? '#ec4899'
                    : (STATUS_COLORS[d.status]?.color || 'transparent');
                  const lateMins = getLateMinutes(d, isCs, cutoffs, csCutoffs, isStaff, staffCutoff);
                  return (
                    <tr key={d.id} style={{ borderLeft: `3px solid ${accentColor}` }}>
                      <td style={{ fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatDate(d.date)}</td>
                      <td>
                        <span style={{
                          background: d.shift === 'Fullday' ? 'rgba(236,72,153,0.14)' : d.shift === 'Sore' ? 'rgba(139,92,246,0.14)' : d.shift === 'Siang' ? 'rgba(245,158,11,0.12)' : 'rgba(99,102,241,0.12)',
                          color: d.shift === 'Fullday' ? '#ec4899' : d.shift === 'Sore' ? '#8b5cf6' : d.shift === 'Siang' ? '#f59e0b' : '#6366f1',
                          padding: '2px 8px', borderRadius: '8px', fontSize: '11px', fontWeight: 700, whiteSpace: 'nowrap',
                        }}>
                          {d.shift === 'Fullday' ? 'Fullday · 2h' : (d.shift || '—')}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                        <span style={{ fontWeight: 700, fontSize: '14px', letterSpacing: '0.4px', color: d.check_in_time ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                          {d.check_in_time || '—'}
                        </span>
                        {lateMins > 0 && (
                          <span style={{
                            marginLeft: '6px', background: 'rgba(245,158,11,0.16)', color: '#f59e0b',
                            padding: '1px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 700,
                          }}>
                            +{lateMins} mnt
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}><StatusBadge status={d.status} /></td>
                      <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{d.notes || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {backups.length > 0 && viewMode === 'list' && (
            <div style={{ borderTop: '1px solid var(--border-color)', padding: '14px 20px', background: 'rgba(59,130,246,0.04)' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#3b82f6', marginBottom: '8px' }}>
                🔁 Sesi Backup Cabang Lain ({backups.length} shift · Rp {fmt(backups.reduce((s, b) => s + (b.rate_amount || 0), 0))})
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Cabang Tujuan</th>
                    <th>Shift</th>
                    <th style={{ textAlign: 'center' }}>Jam</th>
                    <th>Menggantikan</th>
                    <th style={{ textAlign: 'right' }}>Upah</th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map(b => (
                    <tr key={b.id}>
                      <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatDate(b.date)}</td>
                      <td style={{ fontSize: '12.5px' }}>{b.branch_name}</td>
                      <td><span style={{ background: 'rgba(59,130,246,0.14)', color: '#3b82f6', padding: '2px 7px', borderRadius: '7px', fontSize: '11px', fontWeight: 700 }}>{b.shift}</span></td>
                      <td style={{ textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{b.check_in_time || '—'}</td>
                      <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{b.replaced_name || '—'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#10b981', fontVariantNumeric: 'tabular-nums' }}>Rp {fmt(b.rate_amount || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 24px', borderTop: '1px solid var(--border-color)', flexShrink: 0,
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap',
          background: 'var(--bg-secondary)',
        }}>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <span>
              Tukar Libur: <strong style={{ color: '#ec4899' }}>{ringkasan.fullday} Fullday</strong> / <strong style={{ color: '#a855f7' }}>{ringkasan.libur} Libur</strong>{' '}
              {ringkasan.fullday >= ringkasan.libur ? (
                <span style={{ color: '#10b981', fontWeight: 600 }}>· Terpenuhi</span>
              ) : (
                <span style={{ color: '#f59e0b', fontWeight: 600 }}>· Kurang {ringkasan.libur - ringkasan.fullday}</span>
              )}
            </span>
          </div>
          <button type="button" onClick={onClose} className="btn btn-secondary" style={{ padding: '6px 16px', fontSize: '12.5px' }}>
            Tutup
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function RekapBulanan({ branches }) {
  const [period, setPeriod] = useState(currentPeriod);
  const [cityFilter, setCityFilter] = useState('');
  const [branchId, setBranchId] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [kasbonEdits, setKasbonEdits] = useState({});
  const [kasbonSaving, setKasbonSaving] = useState({});
  const [kasbonSaved, setKasbonSaved] = useState({});
  const [detailEmp, setDetailEmp] = useState(null);
  const timersRef = useRef({});

  const areaOptions = getAreaOptions(branches);
  const filteredBranches = cityFilter
    ? branches.filter(b => String(b.city || '').trim().toLowerCase().includes(cityFilter.toLowerCase()))
    : branches;

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach(clearTimeout);
    };
  }, []);

  const fetchData = useCallback(async () => {
    if (!period) return;
    setLoading(true);
    setError('');
    setKasbonSaved({});
    try {
      const params = { period };
      if (cityFilter) params.city = cityFilter;
      if (branchId) params.branch_id = branchId;
      const res = await attendanceApi.getMonthlySummary(params);
      if (res.success) {
        setRows(res.data || []);
        const init = {};
        for (const r of (res.data || [])) {
          init[r.id] = {
            cash_advance: String(r.cash_advance ?? 0),
            fake_money: String(r.fake_money ?? 0),
          };
        }
        setKasbonEdits(init);
      } else {
        setError(res.message || 'Gagal memuat rekap absensi.');
      }
    } catch (err) {
      setError(err.message || 'Gagal memuat rekap absensi.');
    } finally {
      setLoading(false);
    }
  }, [period, cityFilter, branchId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSyncPeriod = async () => {
    setSyncing(true);
    try {
      const res = await attendanceApi.syncPeriod(period);
      if (res.success) {
        alert(res.message);
        fetchData();
      } else {
        alert(res.message || 'Gagal sinkronisasi.');
      }
    } catch (err) { alert(err.message || 'Gagal sinkronisasi.'); }
    setSyncing(false);
  };

  const handleSaveKasbon = async (emp) => {
    const d = kasbonEdits[emp.id] || {};
    const payload = {
      cash_advance: parseFloat(d.cash_advance) || 0,
      fake_money: parseFloat(d.fake_money) || 0,
    };
    setKasbonSaving(p => ({ ...p, [emp.id]: true }));
    try {
      const res = await attendanceApi.upsertRecord(emp.id, period, payload);
      if (res.success) {
        setRows(prev => prev.map(r => r.id === emp.id
          ? { ...r, ...(res.data || {}), cash_advance: payload.cash_advance, fake_money: payload.fake_money, id: emp.id }
          : r
        ));
        setKasbonSaved(p => ({ ...p, [emp.id]: true }));
        if (timersRef.current[emp.id]) clearTimeout(timersRef.current[emp.id]);
        timersRef.current[emp.id] = setTimeout(() => {
          setKasbonSaved(p => { const n = { ...p }; delete n[emp.id]; return n; });
        }, 2500);
      } else {
        alert(res.message || 'Gagal menyimpan kasbon.');
      }
    } catch (err) {
      alert(err.message || 'Gagal menyimpan kasbon.');
    } finally {
      setKasbonSaving(p => ({ ...p, [emp.id]: false }));
    }
  };

  const setKasbon = (empId, field, val) => {
    setKasbonSaved(p => {
      if (!p[empId]) return p;
      const n = { ...p };
      delete n[empId];
      return n;
    });
    setKasbonEdits(p => ({ ...p, [empId]: { ...p[empId], [field]: val } }));
  };

  const totalHadir = rows.reduce((s, r) => s + (r.days_hadir || 0), 0);
  const totalTelat = rows.reduce((s, r) => s + (r.days_telat || 0), 0);
  const totalAbsen = rows.reduce((s, r) => s + (r.days_tidak_hadir || 0), 0);
  const totalAsben = rows.reduce((s, r) => s + (r.asben_contribution || 0), 0);

  return (
    <div>
      {/* Area / Kota Category Pills (Bandung / Cimahi) */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px', alignItems: 'center' }}>
        <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginRight: '4px' }}>📍 Area Cabang:</span>
        {['', ...areaOptions].map((area) => {
          const active = cityFilter === area;
          return (
            <button
              key={area || 'all'}
              type="button"
              onClick={() => {
                setCityFilter(area);
                setBranchId('');
              }}
              style={{
                padding: '6px 14px',
                borderRadius: '20px',
                border: active ? '1.5px solid var(--primary)' : '1px solid var(--border-color)',
                background: active ? 'var(--primary)' : 'var(--bg-surface)',
                color: active ? '#fff' : 'var(--text-secondary)',
                fontSize: '12.5px',
                fontWeight: active ? 700 : 600,
                cursor: 'pointer',
              }}
            >
              {area ? area : 'Semua Area'}
            </button>
          );
        })}
      </div>

      {/* Filters + Sync */}
      <div className="glass-panel" style={{ padding: '16px 20px', marginBottom: '16px', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '4px' }}>Periode</label>
          <select style={{ ...inputS, width: '160px', maxWidth: '100%', padding: '9px 13px' }} value={period} onChange={e => setPeriod(e.target.value)}>
            {periodOptions().map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '4px' }}>Cabang {cityFilter ? `(${cityFilter})` : ''}</label>
          <select style={{ ...inputS, width: '200px', maxWidth: '100%', padding: '9px 13px' }} value={branchId} onChange={e => setBranchId(e.target.value)}>
            <option value="">{cityFilter ? `Semua Cabang ${cityFilter}` : 'Semua Cabang'}</option>
            {filteredBranches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <button
          type="button"
          disabled={syncing}
          onClick={handleSyncPeriod}
          style={{
            background: 'rgba(139,92,246,0.15)', border: '1px solid rgba(139,92,246,0.3)',
            color: 'var(--color-primary)', padding: '9px 18px', borderRadius: '8px',
            cursor: syncing ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 600, fontFamily: 'inherit',
          }}>
          {syncing ? 'Sinkronisasi...' : '⟳ Sinkron ke Payroll'}
        </button>
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', paddingBottom: '2px', marginLeft: '4px' }}>
          {[['Total Hadir', '#10b981', totalHadir + ' hari'], ['Total Telat', '#f59e0b', totalTelat + ' kali'], ['Total Absen', '#ef4444', totalAbsen + ' hari'], ['Total ASBEN', '#10b981', 'Rp ' + fmt(totalAsben)]].map(([lbl, clr, val]) => (
            <div key={lbl} style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {lbl}: <span style={{ color: clr, fontWeight: 700 }}>{val}</span>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="glass-panel" style={{ padding: '12px 16px', marginBottom: '16px', border: '1px solid rgba(239,68,68,0.35)', background: 'var(--color-danger-bg)', color: 'var(--color-danger)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '13px', fontWeight: 600 }}>⚠ {error}</span>
          <button type="button" onClick={fetchData} className="btn btn-secondary" style={{ fontSize: '12px', padding: '6px 12px' }}>Coba Lagi</button>
        </div>
      )}

      <div className="glass-panel">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>
            <div className="loading-spinner" style={{ margin: '0 auto 12px' }} />Memuat rekap...
          </div>
        ) : rows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px', color: 'var(--text-muted)' }}>Tidak ada karyawan aktif.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ minWidth: '160px' }}>Karyawan</th>
                  <th>Cabang</th>
                  <th style={{ textAlign: 'center' }}>Hadir</th>
                  <th style={{ textAlign: 'center' }}>Telat</th>
                  <th style={{ textAlign: 'center' }}>Tdk Hadir</th>
                  <th style={{ textAlign: 'center' }}>Izin</th>
                  <th style={{ textAlign: 'center' }}>Sakit</th>
                  <th style={{ textAlign: 'center' }}>Cuti</th>
                  <th style={{ textAlign: 'center', color: '#ec4899' }}>Fullday</th>
                  <th style={{ textAlign: 'center' }}>Libur</th>
                  <th style={{ textAlign: 'center', color: '#10b981' }}>Efektif</th>
                  <th style={{ textAlign: 'center', color: '#3b82f6' }}>Backup</th>
                  <th style={{ textAlign: 'right', color: '#f59e0b' }}>Pot. Absen</th>
                  <th style={{ textAlign: 'right', color: '#f97316' }}>Pot. Dibackup</th>
                  <th style={{ textAlign: 'right', color: '#ef4444' }}>ASBEN</th>
                  <th style={{ textAlign: 'right' }}>Kasbon (Rp)</th>
                  <th style={{ textAlign: 'right' }}>Uang Palsu (Rp)</th>
                  <th style={{ textAlign: 'center', width: '90px' }}>Simpan</th>
                  <th style={{ textAlign: 'center', width: '90px' }}>Detail</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(emp => {
                  const ke = kasbonEdits[emp.id] || {};
                  const isSaved = !!kasbonSaved[emp.id];
                  const isSaving = !!kasbonSaving[emp.id];
                  return (
                    <tr key={emp.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span>{emp.name}</span>
                          {emp.employee_status && emp.employee_status !== 'Active' && (
                            <span style={{ background: 'rgba(239,68,68,0.14)', color: '#ef4444', padding: '1px 6px', borderRadius: '8px', fontSize: '10px', fontWeight: 700 }}>
                              Resign{emp.resign_date ? ` (${emp.resign_date.slice(8, 10)}/${emp.resign_date.slice(5, 7)})` : ''}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{emp.position || emp.employee_type}</div>
                      </td>
                      <td style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
          <div>{emp.branch_name || '—'}</div>
          {emp.branch_city && (
            <span style={{ fontSize: '10px', fontWeight: 700, padding: '1px 6px', borderRadius: '6px', background: String(emp.branch_city).toLowerCase().includes('cimahi') ? 'rgba(20,184,166,0.14)' : 'rgba(99,102,241,0.14)', color: String(emp.branch_city).toLowerCase().includes('cimahi') ? '#14b8a6' : '#818cf8' }}>
              {emp.branch_city}
            </span>
          )}
        </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{ color: '#10b981', fontWeight: 700 }}>{emp.days_hadir || 0}</span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{ color: '#f59e0b', fontWeight: emp.days_telat > 0 ? 700 : 400 }}>{emp.days_telat || 0}</span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{ color: emp.days_tidak_hadir > 0 ? '#ef4444' : 'var(--text-muted)', fontWeight: emp.days_tidak_hadir > 0 ? 700 : 400 }}>{emp.days_tidak_hadir || 0}</span>
                      </td>
                      <td style={{ textAlign: 'center', color: '#6366f1' }}>{emp.days_izin || 0}</td>
                      <td style={{ textAlign: 'center', color: '#3b82f6' }}>{emp.days_sakit || 0}</td>
                      <td style={{ textAlign: 'center', color: '#14b8a6' }}>{emp.days_cuti || 0}</td>
                      <td style={{ textAlign: 'center', color: '#ec4899', fontWeight: emp.days_fullday > 0 ? 700 : 400 }}>{emp.days_fullday || 0}</td>
                      <td style={{ textAlign: 'center', color: '#a855f7', fontWeight: emp.days_libur > 0 ? 600 : 400 }}>
                        <div>{emp.days_libur || 0}</div>
                        {(emp.days_libur || 0) > (emp.days_fullday || 0) && (
                          <div style={{ fontSize: '9px', color: '#f59e0b', fontWeight: 700 }} title="Libur belum diganti Fullday">
                            -{(emp.days_libur || 0) - (emp.days_fullday || 0)}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'center', color: '#10b981', fontWeight: 700 }}>{emp.effective_days || 0}</td>
                      <td style={{ textAlign: 'center', fontSize: '12px' }}>
                        {emp.backup_count > 0 ? (
                          <div>
                            <span style={{ color: '#3b82f6', fontWeight: 700 }}>{emp.backup_count}×</span>
                            <div style={{ fontSize: '10px', color: '#10b981', fontWeight: 600 }}>Rp {fmt(emp.backup_amount || 0)}</div>
                          </div>
                        ) : <span style={{ color: 'var(--text-muted)' }}>0</span>}
                        {emp.replaced_count > 0 && (
                          <div style={{ fontSize: '9.5px', color: '#f59e0b' }}>Diganti {emp.replaced_count}×</div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', color: '#f59e0b', fontWeight: 600 }}>
                        {emp.deduction_absent != null ? `Rp ${fmt(emp.deduction_absent)}` : '—'}
                      </td>
                      <td style={{ textAlign: 'right', color: '#f97316', fontWeight: emp.deduction_backup > 0 ? 700 : 400 }}>
                        {emp.deduction_backup > 0 ? `Rp ${fmt(emp.deduction_backup)}` : 'Rp 0'}
                      </td>
                      <td style={{ textAlign: 'right', color: '#ef4444', fontWeight: 600 }}>
                        {emp.asben_contribution != null ? `Rp ${fmt(emp.asben_contribution)}` : '—'}
                      </td>
                      <td>
                        <input
                          type="number" min="0" step="1000"
                          style={{ ...inputS, width: '100%', textAlign: 'right' }}
                          value={ke.cash_advance ?? '0'}
                          onChange={e => setKasbon(emp.id, 'cash_advance', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number" min="0" step="1000"
                          style={{ ...inputS, width: '100%', textAlign: 'right' }}
                          value={ke.fake_money ?? '0'}
                          onChange={e => setKasbon(emp.id, 'fake_money', e.target.value)}
                        />
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleSaveKasbon(emp)}
                          style={{
                            background: isSaved ? 'rgba(16,185,129,0.15)' : 'rgba(139,92,246,0.15)',
                            border: `1px solid ${isSaved ? 'rgba(16,185,129,0.3)' : 'rgba(139,92,246,0.3)'}`,
                            color: isSaved ? '#10b981' : 'var(--color-primary)',
                            padding: '5px 12px', borderRadius: '8px',
                            cursor: isSaving ? 'not-allowed' : 'pointer',
                            fontSize: '12px', fontWeight: 600, fontFamily: 'inherit',
                          }}>
                          {isSaving ? '...' : isSaved ? '✓' : 'Simpan'}
                        </button>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => setDetailEmp(emp)}
                          style={{
                            background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.25)',
                            color: '#3b82f6', padding: '5px 12px', borderRadius: '8px',
                            cursor: 'pointer', fontSize: '12px', fontWeight: 600, fontFamily: 'inherit',
                          }}>Detail</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ marginTop: '12px', fontSize: '12px', color: 'var(--text-muted)' }}>
        Klik <strong>⟳ Sinkron ke Payroll</strong> untuk memperbarui data potongan di modul penggajian. Kasbon dan uang palsu disimpan terpisah.
      </div>

      {detailEmp && (
        <DetailModal emp={detailEmp} period={period} onClose={() => setDetailEmp(null)} />
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Main Component
// ──────────────────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'harian', label: 'Input Harian' },
  { id: 'bulanan', label: 'Rekap Bulanan' },
];

const normalizeQuickTime = (raw) => {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{1,2}$/.test(s)) {
    const h = parseInt(s, 10);
    if (h >= 0 && h <= 23) return `${String(h).padStart(2, '0')}:00`;
    return s;
  }
  if (/^\d{3}$/.test(s)) {
    const h = parseInt(s[0], 10);
    const m = parseInt(s.slice(1), 10);
    if (h >= 0 && h <= 9 && m >= 0 && m <= 59) return `0${h}:${s.slice(1)}`;
  }
  if (/^\d{4}$/.test(s)) {
    const h = parseInt(s.slice(0, 2), 10);
    const m = parseInt(s.slice(2), 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return `${s.slice(0, 2)}:${s.slice(2)}`;
  }
  const hm = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (hm) {
    const h = parseInt(hm[1], 10);
    const m = parseInt(hm[2].padEnd(2, '0'), 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return s;
};

const detectRegularShiftFromTime = (raw, currentShift, isCs, isStaff = false) => {
  if (isCs || isStaff || currentShift === 'Fullday') return currentShift;
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{2})(?::|$)/) || s.match(/^(\d):/);
  if (!m) return currentShift;
  const hour = parseInt(m[1], 10);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return currentShift;
  return hour >= 12 ? 'Siang' : 'Pagi';
};

export default function AttendanceManagement() {
  const [activeTab, setActiveTab] = useState('harian');
  const [branches, setBranches] = useState([]);

  useEffect(() => {
    branchApi.getAll()
      .then(r => {
        if (r.success) setBranches(r.data.filter(b => b.status === 'Active'));
      })
      .catch(() => {});
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Absensi Karyawan</h1>
          <p className="page-subtitle">Input dan rekap absensi harian karyawan per shift.</p>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '4px', marginBottom: '20px', background: 'var(--bg-input)', padding: '4px', borderRadius: '12px', width: 'fit-content' }}>
        {TABS.map(t => (
          <button
            type="button"
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            style={{
              padding: '8px 20px', borderRadius: '9px', border: 'none', cursor: 'pointer',
              fontSize: '13px', fontWeight: 600, fontFamily: 'inherit', transition: 'all 0.15s',
              background: activeTab === t.id ? 'var(--bg-card)' : 'transparent',
              color: activeTab === t.id ? 'var(--text-primary)' : 'var(--text-muted)',
              boxShadow: activeTab === t.id ? '0 1px 4px rgba(0,0,0,0.15)' : 'none',
            }}>
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'harian' && <InputHarian branches={branches} />}
      {activeTab === 'bulanan' && <RekapBulanan branches={branches} />}
    </div>
  );
}
