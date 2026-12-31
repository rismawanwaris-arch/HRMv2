import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { adminApi, roleApi } from '../services/api';

const PRESET_COLORS = [
  '#7c3aed', '#2563eb', '#0d9488', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#6366f1',
];

export default function UserManagement({ onPermissionsUpdated }) {
  const [activeTab, setActiveTab] = useState('users'); // 'users' | 'roles'

  // Users state
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersMsg, setUsersMsg] = useState(null);
  const [showAddUser, setShowAddUser] = useState(false);
  const [userForm, setUserForm] = useState({ username: '', password: '', role: 'frontliner' });
  const [savingUser, setSavingUser] = useState(false);

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [savingReset, setSavingReset] = useState(false);

  // Per-user custom permissions modal state
  const [permTarget, setPermTarget] = useState(null);
  const [permDraft, setPermDraft] = useState({});
  const [savingPerms, setSavingPerms] = useState(false);

  // Roles & Menu Catalog state
  const [roles, setRoles] = useState([]);
  const [menuCatalog, setMenuCatalog] = useState([]);
  const [loadingRoles, setLoadingRoles] = useState(true);
  const [selectedRoleCode, setSelectedRoleCode] = useState('admin');
  const [editRoleForm, setEditRoleForm] = useState({ name: '', description: '', color: '#2563eb', permissions: [] });
  const [savingRole, setSavingRole] = useState(false);
  const [roleMsg, setRoleMsg] = useState(null);

  // Create new custom role modal
  const [showNewRoleModal, setShowNewRoleModal] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({
    name: '',
    code: '',
    description: '',
    color: '#06b6d4',
    permissions: ['dashboard', 'absensi', 'cuti', 'klaim'],
  });
  const [creatingRole, setCreatingRole] = useState(false);

  const loadAll = useCallback(async () => {
    setLoadingUsers(true);
    setLoadingRoles(true);
    try {
      const [uRes, rRes] = await Promise.all([adminApi.list(), roleApi.list()]);
      if (uRes.success) setUsers(uRes.data || []);
      if (rRes.success) {
        const list = rRes.data || [];
        setRoles(list);
        setMenuCatalog(rRes.menu_catalog || []);
        setSelectedRoleCode((prev) => {
          if (list.some((r) => r.code === prev)) return prev;
          return list[0]?.code || 'master';
        });
      }
    } catch (err) {
      setUsersMsg({ type: 'err', text: err.message || 'Gagal memuat data user & level.' });
    } finally {
      setLoadingUsers(false);
      setLoadingRoles(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.code === selectedRoleCode) || null,
    [roles, selectedRoleCode]
  );

  useEffect(() => {
    if (selectedRole) {
      setEditRoleForm({
        name: selectedRole.name || '',
        description: selectedRole.description || '',
        color: selectedRole.color || '#6366f1',
        permissions: Array.isArray(selectedRole.permissions) ? [...selectedRole.permissions] : [],
      });
      setRoleMsg(null);
    }
  }, [selectedRole]);

  const groupedMenus = useMemo(() => {
    const groups = {};
    for (const item of menuCatalog) {
      const g = item.group || 'Lainnya';
      if (!groups[g]) groups[g] = [];
      groups[g].push(item);
    }
    return Object.entries(groups);
  }, [menuCatalog]);

  // --- USER ACTIONS ---
  const handleCreateUser = async (e) => {
    e.preventDefault();
    setSavingUser(true);
    setUsersMsg(null);
    try {
      const res = await adminApi.create(userForm);
      if (res.success) {
        setUsersMsg({ type: 'ok', text: res.message || 'User berhasil ditambahkan.' });
        setUserForm({ username: '', password: '', role: roles.find(r => r.code !== 'master')?.code || 'frontliner' });
        setShowAddUser(false);
        loadAll();
      } else {
        setUsersMsg({ type: 'err', text: res.message || 'Gagal menambahkan user.' });
      }
    } catch (err) {
      setUsersMsg({ type: 'err', text: err.message || 'Gagal menambahkan user.' });
    } finally {
      setSavingUser(false);
    }
  };

  const handleChangeUserRole = async (userId, newRole) => {
    setUsersMsg(null);
    try {
      const res = await adminApi.updateRole(userId, newRole);
      if (res.success) {
        setUsersMsg({ type: 'ok', text: res.message || 'Level user berhasil diperbarui.' });
        loadAll();
      } else {
        setUsersMsg({ type: 'err', text: res.message || 'Gagal mengubah level.' });
      }
    } catch (err) {
      setUsersMsg({ type: 'err', text: err.message || 'Gagal mengubah level.' });
    }
  };

  const handleRevokeSessions = async (user) => {
    if (!window.confirm(`Cabut seluruh sesi aktif (Web & Mobile) milik "${user.username}"?`)) return;
    setUsersMsg(null);
    try {
      const res = await adminApi.revokeSessions(user.id);
      setUsersMsg({ type: res.success ? 'ok' : 'err', text: res.message || 'Sesi dicabut.' });
    } catch (err) {
      setUsersMsg({ type: 'err', text: err.message || 'Gagal mencabut sesi.' });
    }
  };

  const handleDeleteUser = async (user) => {
    if (!window.confirm(`Hapus akun user "${user.username}"?`)) return;
    setUsersMsg(null);
    try {
      const res = await adminApi.delete(user.id);
      if (res.success) {
        setUsersMsg({ type: 'ok', text: res.message || 'User berhasil dihapus.' });
        loadAll();
      } else {
        setUsersMsg({ type: 'err', text: res.message || 'Gagal menghapus user.' });
      }
    } catch (err) {
      setUsersMsg({ type: 'err', text: err.message || 'Gagal menghapus user.' });
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!resetTarget || resetPasswordVal.length < 8) return;
    setSavingReset(true);
    try {
      const res = await adminApi.resetPassword(resetTarget.id, resetPasswordVal);
      if (res.success) {
        setUsersMsg({ type: 'ok', text: res.message });
        setResetTarget(null);
        setResetPasswordVal('');
      } else {
        alert(res.message || 'Gagal mereset password.');
      }
    } catch (err) {
      alert(err.message || 'Gagal mereset password.');
    } finally {
      setSavingReset(false);
    }
  };

  // --- ROLE ACTIONS ---
  const toggleEditPermission = (key) => {
    if (selectedRole?.code === 'master') return;
    setEditRoleForm((prev) => {
      const exists = prev.permissions.includes(key);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((k) => k !== key)
          : [...prev.permissions, key],
      };
    });
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (!selectedRole) return;
    setSavingRole(true);
    setRoleMsg(null);
    try {
      const res = await roleApi.update(selectedRole.code, editRoleForm);
      if (res.success) {
        setRoleMsg({ type: 'ok', text: res.message || 'Hak akses level berhasil disimpan.' });
        await loadAll();
        if (onPermissionsUpdated) onPermissionsUpdated();
      } else {
        setRoleMsg({ type: 'err', text: res.message || 'Gagal menyimpan level.' });
      }
    } catch (err) {
      setRoleMsg({ type: 'err', text: err.message || 'Gagal menyimpan level.' });
    } finally {
      setSavingRole(false);
    }
  };

  const handleCreateRole = async (e) => {
    e.preventDefault();
    setCreatingRole(true);
    setRoleMsg(null);
    try {
      const res = await roleApi.create(newRoleForm);
      if (res.success) {
        setShowNewRoleModal(false);
        const createdCode = res.data?.code;
        setNewRoleForm({
          name: '',
          code: '',
          description: '',
          color: '#06b6d4',
          permissions: ['dashboard', 'absensi', 'cuti', 'klaim'],
        });
        await loadAll();
        if (createdCode) setSelectedRoleCode(createdCode);
        setRoleMsg({ type: 'ok', text: res.message || 'Level baru berhasil dibuat.' });
      } else {
        alert(res.message || 'Gagal membuat level baru.');
      }
    } catch (err) {
      alert(err.message || 'Gagal membuat level baru.');
    } finally {
      setCreatingRole(false);
    }
  };

  const handleDeleteRole = async (role) => {
    if (!window.confirm(`Hapus level "${role.name}" (${role.code})?`)) return;
    setRoleMsg(null);
    try {
      const res = await roleApi.delete(role.code);
      if (res.success) {
        setRoleMsg({ type: 'ok', text: res.message });
        setSelectedRoleCode('master');
        await loadAll();
      } else {
        setRoleMsg({ type: 'err', text: res.message || 'Gagal menghapus level.' });
      }
    } catch (err) {
      setRoleMsg({ type: 'err', text: err.message || 'Gagal menghapus level.' });
    }
  };

  return (
    <div style={{ maxWidth: '1150px', margin: '0 auto', paddingBottom: '40px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>Manajemen User & Hak Akses Level</h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
            Kelola akun pengguna (Master, Admin, HR, Finance, Staff, Frontliner, atau level custom) dan atur menu apa saja yang dapat diakses masing-masing level.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => { setActiveTab('roles'); setShowNewRoleModal(true); }}
            style={{ padding: '9px 15px', borderRadius: '9px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
          >
            + Buat Level Custom
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('users'); setShowAddUser(true); }}
            style={{ padding: '9px 16px', borderRadius: '9px', border: 'none', background: 'linear-gradient(135deg, #7c3aed, #4f46e5)', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
          >
            + Tambah User Baru
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px', flexWrap: 'wrap' }}>
        {[
          { id: 'users', label: `👥 Daftar User & Akun (${users.length})` },
          { id: 'roles', label: `🔐 Level & Kustomisasi Menu (${roles.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            style={{
              padding: '9px 16px',
              borderRadius: '10px',
              border: 'none',
              background: activeTab === t.id ? 'var(--primary)' : 'transparent',
              color: activeTab === t.id ? '#fff' : 'var(--text-secondary)',
              fontWeight: activeTab === t.id ? 700 : 500,
              fontSize: '13px',
              cursor: 'pointer',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── TAB 1: DAFTAR USER & AKUN ── */}
      {activeTab === 'users' && (
        <div className="card">
          {showAddUser && (
            <form onSubmit={handleCreateUser} style={{ background: 'var(--bg-hover)', borderRadius: '12px', padding: '16px', marginBottom: '18px', border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <strong style={{ fontSize: '14px', color: 'var(--text-primary)' }}>➕ Tambah Akun User Baru</strong>
                <button type="button" onClick={() => setShowAddUser(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '16px' }}>✕</button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'end' }}>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Username *</label>
                  <input
                    required
                    value={userForm.username}
                    onChange={(e) => setUserForm((p) => ({ ...p, username: e.target.value }))}
                    placeholder="contoh: hr_bandung"
                    style={{ width: '100%', padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Password * (min. 8 karakter)</label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={userForm.password}
                    onChange={(e) => setUserForm((p) => ({ ...p, password: e.target.value }))}
                    placeholder="minimal 8 karakter"
                    style={{ width: '100%', padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Level / Role *</label>
                  <select
                    value={userForm.role}
                    onChange={(e) => setUserForm((p) => ({ ...p, role: e.target.value }))}
                    style={{ width: '100%', padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' }}
                  >
                    {roles.map((r) => (
                      <option key={r.code} value={r.code}>{r.name} ({r.permissions.length} menu)</option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={savingUser}
                  style={{ padding: '9px 18px', borderRadius: '8px', border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: savingUser ? 'not-allowed' : 'pointer' }}
                >
                  {savingUser ? 'Menyimpan...' : 'Simpan User'}
                </button>
              </div>
            </form>
          )}

          {usersMsg && (
            <div style={{
              marginBottom: '14px',
              padding: '10px 14px',
              borderRadius: '9px',
              fontSize: '13px',
              fontWeight: 600,
              background: usersMsg.type === 'ok' ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
              color: usersMsg.type === 'ok' ? 'var(--color-success)' : 'var(--color-danger)',
            }}>
              {usersMsg.type === 'ok' ? '✓ ' : '✕ '}{usersMsg.text}
            </div>
          )}

          {loadingUsers ? (
            <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>Memuat daftar user...</div>
          ) : users.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>Belum ada akun user.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {users.map((u) => {
                const roleObj = roles.find((r) => r.code === u.role);
                const accent = roleObj?.color || u.role_color || '#6366f1';
                return (
                  <div
                    key={u.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '12px',
                      padding: '12px 16px',
                      borderRadius: '11px',
                      background: 'var(--bg-hover)',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: '180px' }}>
                      <div style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        background: accent,
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '14px',
                        flexShrink: 0,
                      }}>
                        {u.username.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>{u.username}</span>
                          {u.role !== 'master' && u.menu_overrides && Object.keys(u.menu_overrides).length > 0 && (
                            <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', background: 'rgba(245,158,11,0.16)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.35)' }}>
                              Custom ({Object.keys(u.menu_overrides).length} menu)
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                          Level: <strong style={{ color: accent }}>{roleObj?.name || u.role_name || u.role}</strong>
                          {u.menu_access
                            ? ` · ${Object.keys(u.menu_access).length} menu (${Object.values(u.menu_access).filter((v) => v === 'view').length} lihat saja)`
                            : (roleObj ? ` · ${roleObj.permissions.length} menu aktif` : '')}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <select
                        value={u.role}
                        onChange={(e) => handleChangeUserRole(u.id, e.target.value)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: '7px',
                          border: `1px solid ${accent}66`,
                          background: `${accent}18`,
                          color: accent,
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {roles.map((r) => (
                          <option key={r.code} value={r.code} style={{ background: 'var(--bg-surface-opaque)', color: 'var(--text-primary)' }}>
                            {r.name}
                          </option>
                        ))}
                      </select>

                      {u.role !== 'master' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPermTarget(u);
                            setPermDraft({ ...(u.menu_overrides || {}) });
                          }}
                          style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid rgba(59,130,246,0.4)', background: 'rgba(59,130,246,0.12)', color: '#60a5fa', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                        >
                          🛡️ Hak Akses
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => { setResetTarget(u); setResetPasswordVal(''); }}
                        style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        🔑 Reset Password
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRevokeSessions(u)}
                        style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.14)', color: 'var(--color-warning)', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Cabut Sesi
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid rgba(239,68,68,0.35)', background: 'var(--color-danger-bg)', color: 'var(--color-danger)', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: LEVEL & KUSTOMISASI HAK AKSES MENU ── */}
      {activeTab === 'roles' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 290px) 1fr', gap: '18px', alignItems: 'start' }}>
          {/* Sidebar daftar level */}
          <div className="card" style={{ padding: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <strong style={{ fontSize: '13.5px', color: 'var(--text-primary)' }}>Daftar Level User</strong>
              <button
                type="button"
                onClick={() => setShowNewRoleModal(true)}
                style={{ padding: '4px 10px', borderRadius: '7px', border: 'none', background: 'var(--primary)', color: '#fff', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
              >
                + Baru
              </button>
            </div>
            {loadingRoles ? (
              <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', padding: '16px', textAlign: 'center' }}>Memuat...</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {roles.map((r) => {
                  const isActive = r.code === selectedRoleCode;
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => setSelectedRoleCode(r.code)}
                      style={{
                        textAlign: 'left',
                        padding: '10px 12px',
                        borderRadius: '9px',
                        border: isActive ? `1.5px solid ${r.color}` : '1px solid var(--border-color)',
                        background: isActive ? `${r.color}1c` : 'var(--bg-hover)',
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                          <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: r.color, flexShrink: 0 }} />
                          <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>{r.name}</strong>
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {r.permissions.length}/{menuCatalog.length} menu · {r.user_count} user
                        </div>
                      </div>
                      <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.code}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panel konfigurasi menu untuk level terpilih */}
          {selectedRole && (
            <form onSubmit={handleSaveRole} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '16px', paddingBottom: '14px', borderBottom: '1px solid var(--border-color)' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: editRoleForm.color }} />
                    <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
                      Pengaturan Level: {selectedRole.name}
                    </h3>
                    <code style={{ fontSize: '11.5px', padding: '2px 7px', borderRadius: '6px', background: 'var(--bg-hover)', color: 'var(--text-muted)' }}>
                      {selectedRole.code}
                    </code>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                    {selectedRole.code === 'master'
                      ? 'Level Master selalu memiliki akses penuh ke seluruh menu agar sistem tidak terkunci.'
                      : 'Centang menu apa saja yang boleh diakses oleh user dengan level ini. Perubahan langsung berlaku.'}
                  </p>
                </div>

                {!selectedRole.is_system && (
                  <button
                    type="button"
                    onClick={() => handleDeleteRole(selectedRole)}
                    style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(239,68,68,0.35)', background: 'var(--color-danger-bg)', color: 'var(--color-danger)', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    🗑️ Hapus Level
                  </button>
                )}
              </div>

              {/* Detail Nama, Deskripsi, Warna */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Nama Level</label>
                  <input
                    required
                    value={editRoleForm.name}
                    onChange={(e) => setEditRoleForm((p) => ({ ...p, name: e.target.value }))}
                    style={{ width: '100%', padding: '8px 11px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Deskripsi Singkat</label>
                  <input
                    value={editRoleForm.description}
                    onChange={(e) => setEditRoleForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Tugas / ruang lingkup level ini..."
                    style={{ width: '100%', padding: '8px 11px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Warna Badge</label>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', paddingTop: '4px' }}>
                    {PRESET_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setEditRoleForm((p) => ({ ...p, color: c }))}
                        style={{
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          background: c,
                          border: editRoleForm.color === c ? '2.5px solid var(--text-primary)' : '2px solid transparent',
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Aksi cepat Pilih Semua / Kosongkan */}
              {selectedRole.code !== 'master' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
                    Menu yang Dapat Diakses ({editRoleForm.permissions.length} / {menuCatalog.length})
                  </strong>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setEditRoleForm((p) => ({ ...p, permissions: menuCatalog.map((m) => m.key) }))}
                      style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid var(--border-color)', background: 'var(--bg-hover)', color: 'var(--text-primary)', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      ✓ Pilih Semua
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditRoleForm((p) => ({ ...p, permissions: ['dashboard'] }))}
                      style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid var(--border-color)', background: 'var(--bg-hover)', color: 'var(--text-muted)', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Minimal (Dashboard saja)
                    </button>
                  </div>
                </div>
              )}

              {/* Daftar Menu per Grup */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '18px' }}>
                {groupedMenus.map(([groupName, items]) => (
                  <div key={groupName} style={{ background: 'var(--bg-hover)', borderRadius: '10px', padding: '12px 14px', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>
                      {groupName}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                      {items.map((m) => {
                        const checked = selectedRole.code === 'master' || editRoleForm.permissions.includes(m.key);
                        const locked = selectedRole.code === 'master';
                        return (
                          <label
                            key={m.key}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: '9px',
                              padding: '8px 10px',
                              borderRadius: '8px',
                              background: checked ? `${editRoleForm.color}16` : 'var(--bg-surface)',
                              border: checked ? `1px solid ${editRoleForm.color}55` : '1px solid var(--border-color)',
                              cursor: locked ? 'not-allowed' : 'pointer',
                              opacity: locked ? 0.85 : 1,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={() => toggleEditPermission(m.key)}
                              style={{ marginTop: '2px' }}
                            />
                            <div>
                              <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)' }}>{m.label}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>{m.description}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {roleMsg && (
                <div style={{
                  marginBottom: '12px',
                  padding: '10px 14px',
                  borderRadius: '9px',
                  fontSize: '13px',
                  fontWeight: 600,
                  background: roleMsg.type === 'ok' ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                  color: roleMsg.type === 'ok' ? 'var(--color-success)' : 'var(--color-danger)',
                }}>
                  {roleMsg.type === 'ok' ? '✓ ' : '✕ '}{roleMsg.text}
                </div>
              )}

              <button
                type="submit"
                disabled={savingRole}
                style={{
                  padding: '10px 22px',
                  borderRadius: '9px',
                  border: 'none',
                  background: savingRole ? '#666' : 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '13px',
                  cursor: savingRole ? 'not-allowed' : 'pointer',
                }}
              >
                {savingRole ? 'Menyimpan...' : '💾 Simpan Hak Akses Level'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* ── MODAL: BUAT LEVEL CUSTOM BARU ── */}
      {showNewRoleModal && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 3000, padding: '16px' }}
          onClick={() => !creatingRole && setShowNewRoleModal(false)}
        >
          <div className="card" style={{ width: '100%', maxWidth: '580px', maxHeight: '88vh', overflowY: 'auto', background: 'var(--bg-surface-opaque)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>✨ Buat Level User Custom Baru</h3>
              <button type="button" onClick={() => setShowNewRoleModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer' }}>✕</button>
            </div>

            <form onSubmit={handleCreateRole}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '12px' }}>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Nama Level *</label>
                  <input
                    required
                    value={newRoleForm.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewRoleForm((p) => ({
                        ...p,
                        name: val,
                        code: val.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 32),
                      }));
                    }}
                    placeholder="Contoh: Supervisor Area, Tim GA"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Kode Unik *</label>
                  <input
                    required
                    value={newRoleForm.code}
                    onChange={(e) => setNewRoleForm((p) => ({ ...p, code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') }))}
                    placeholder="contoh: spv_area"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', fontFamily: 'monospace', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Deskripsi</label>
                <input
                  value={newRoleForm.description}
                  onChange={(e) => setNewRoleForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Deskripsi hak akses level baru ini"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>Pilih Menu Awal ({newRoleForm.permissions.length} dipilih)</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '6px', maxHeight: '220px', overflowY: 'auto', padding: '8px', background: 'var(--bg-hover)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  {menuCatalog.map((m) => {
                    const checked = newRoleForm.permissions.includes(m.key);
                    return (
                      <label key={m.key} style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '12px', color: 'var(--text-primary)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setNewRoleForm((p) => ({
                            ...p,
                            permissions: checked ? p.permissions.filter((k) => k !== m.key) : [...p.permissions, m.key],
                          }))}
                        />
                        {m.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" disabled={creatingRole} onClick={() => setShowNewRoleModal(false)} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', cursor: 'pointer' }}>
                  Batal
                </button>
                <button type="submit" disabled={creatingRole} style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  {creatingRole ? 'Membuat...' : 'Buat Level'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── MODAL: RESET PASSWORD USER ── */}
      {resetTarget && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 3000, padding: '16px' }}
          onClick={() => !savingReset && setResetTarget(null)}
        >
          <div className="card" style={{ width: '100%', maxWidth: '420px', background: 'var(--bg-surface-opaque)' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 8px', fontSize: '15.5px', fontWeight: 800, color: 'var(--text-primary)' }}>
              🔑 Reset Password: {resetTarget.username}
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: '12px', color: 'var(--text-muted)' }}>
              Semua sesi aktif user ini (Web & Mobile) akan otomatis dicabut setelah password direset.
            </p>
            <form onSubmit={handleResetPasswordSubmit}>
              <input
                type="password"
                required
                minLength={8}
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                placeholder="Password baru (min. 8 karakter)"
                style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '13px', marginBottom: '14px', boxSizing: 'border-box' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" disabled={savingReset} onClick={() => setResetTarget(null)} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', cursor: 'pointer' }}>
                  Batal
                </button>
                <button type="submit" disabled={savingReset} style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#f59e0b', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  {savingReset ? 'Mereset...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── MODAL: HAK AKSES CUSTOM PER USER ── */}
      {permTarget && createPortal(
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 3000, padding: '16px' }}
          onClick={() => !savingPerms && setPermTarget(null)}
        >
          <div className="card" style={{ width: '100%', maxWidth: '720px', maxHeight: '88vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-surface-opaque)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)' }}>
                  🛡️ Hak Akses Individual: {permTarget.username}
                </h3>
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                  Atur apakah user ini hanya bisa <strong>Lihat Saja</strong> atau <strong>Lihat &amp; Edit</strong> per menu (menimpa default level <strong>{permTarget.role_name || permTarget.role}</strong>).
                </p>
              </div>
              <button
                type="button"
                disabled={savingPerms}
                onClick={() => setPermTarget(null)}
                style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer', padding: '2px 6px' }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              <button
                type="button"
                onClick={() => setPermDraft({})}
                style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-secondary)', fontSize: '11.5px', fontWeight: 600, cursor: 'pointer' }}
              >
                Reset Semua ke Default Level
              </button>
              <button
                type="button"
                onClick={() => {
                  const roleObj = roles.find((r) => r.code === permTarget.role);
                  const rolePerms = roleObj?.permissions || [];
                  const next = {};
                  for (const key of rolePerms) next[key] = 'view';
                  setPermDraft(next);
                }}
                style={{ padding: '5px 10px', borderRadius: '7px', border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.12)', color: '#f59e0b', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
              >
                Jadikan Semua Menu Level Ini &quot;Lihat Saja&quot;
              </button>
            </div>

            <div style={{ overflowY: 'auto', flex: 1, paddingRight: '4px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {groupedMenus.map(([groupName, items]) => (
                <div key={groupName}>
                  <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: '6px' }}>
                    {groupName}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {items.map((item) => {
                      const roleObj = roles.find((r) => r.code === permTarget.role);
                      const roleHas = (roleObj?.permissions || []).includes(item.key);
                      const currentMode = permDraft[item.key] || 'inherit';
                      const effectiveMode = currentMode === 'inherit' ? (roleHas ? 'edit' : 'none') : currentMode;
                      const options = [
                        { id: 'inherit', label: `Ikuti Level (${roleHas ? 'Edit' : 'Tutup'})`, color: 'var(--text-secondary)' },
                        { id: 'none', label: 'Tidak Ada', color: '#ef4444' },
                        { id: 'view', label: 'Lihat Saja', color: '#f59e0b' },
                        { id: 'edit', label: 'Lihat & Edit', color: '#10b981' },
                      ];
                      return (
                        <div
                          key={item.key}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '8px',
                            padding: '8px 12px',
                            borderRadius: '9px',
                            background: 'var(--bg-hover)',
                            border: currentMode !== 'inherit' ? '1px solid rgba(59,130,246,0.4)' : '1px solid var(--border-color)',
                          }}
                        >
                          <div style={{ minWidth: '180px', flex: 1 }}>
                            <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                              {item.label}
                              <span style={{
                                marginLeft: '8px',
                                fontSize: '10px',
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: '999px',
                                background: effectiveMode === 'edit' ? 'rgba(16,185,129,0.15)' : effectiveMode === 'view' ? 'rgba(245,158,11,0.15)' : 'rgba(239,68,68,0.12)',
                                color: effectiveMode === 'edit' ? '#10b981' : effectiveMode === 'view' ? '#f59e0b' : '#ef4444',
                              }}>
                                {effectiveMode === 'edit' ? 'Lihat & Edit' : effectiveMode === 'view' ? 'Lihat Saja' : 'Tertutup'}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {options.map((opt) => {
                              const active = currentMode === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    setPermDraft((prev) => {
                                      const next = { ...prev };
                                      if (opt.id === 'inherit') delete next[item.key];
                                      else next[item.key] = opt.id;
                                      return next;
                                    });
                                  }}
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: '6px',
                                    border: active ? `1px solid ${opt.color}` : '1px solid var(--border-color)',
                                    background: active ? 'var(--bg-surface)' : 'transparent',
                                    color: active ? opt.color : 'var(--text-muted)',
                                    fontSize: '11px',
                                    fontWeight: active ? 700 : 500,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border-color)' }}>
              <button type="button" disabled={savingPerms} onClick={() => setPermTarget(null)} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', cursor: 'pointer' }}>
                Batal
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={async () => {
                  setSavingPerms(true);
                  setUsersMsg(null);
                  try {
                    const res = await adminApi.updatePermissions(permTarget.id, permDraft);
                    if (res.success) {
                      setUsersMsg({ type: 'ok', text: res.message || 'Hak akses user berhasil disimpan.' });
                      setPermTarget(null);
                      await loadAll();
                      if (onPermissionsUpdated) onPermissionsUpdated();
                    } else {
                      alert(res.message || 'Gagal menyimpan hak akses.');
                    }
                  } catch (err) {
                    alert(err.message || 'Gagal menyimpan hak akses.');
                  } finally {
                    setSavingPerms(false);
                  }
                }}
                style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
              >
                {savingPerms ? 'Menyimpan...' : 'Simpan Hak Akses'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
