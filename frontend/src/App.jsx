import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import DesignThemeSelector from './components/DesignThemeSelector';
import MasterDashboard from './views/MasterDashboard';
import HRDashboard from './views/HRDashboard';
import CandidateList from './views/CandidateList';
import EmployeeData from './views/EmployeeData';
import CandidateDetail from './views/CandidateDetail';
import BranchManagement from './views/BranchManagement';
import StageManagement from './views/StageManagement';
import ExternalAssessments from './views/ExternalAssessments';
import EmployeeManagement from './views/EmployeeManagement';
import ResignedEmployees from './views/ResignedEmployees';
import AttendanceManagement from './views/AttendanceManagement';
import PayrollManagement from './views/PayrollManagement';
import LaporanKeuanganKonter from './views/LaporanKeuanganKonter';
import LaporanKeuanganGudang from './views/LaporanKeuanganGudang';
import LaporanKonsolidasi from './views/LaporanKonsolidasi';
import Settings from './views/Settings';
import DropdownSettings from './views/DropdownSettings';
import UserManagement from './views/UserManagement';
import Discipline from './views/Discipline';
import UploadPelamar from './views/UploadPelamar';
import OutletActivity from './views/OutletActivity';
import AssetManagement from './views/AssetManagement';
import LeaveManagement from './views/LeaveManagement';
import LoanManagement from './views/LoanManagement';
import ClaimsAndTHR from './views/ClaimsAndTHR';
import Login from './views/Login';
import { authApi } from './services/api';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('UI Crash caught by ErrorBoundary:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '60px 20px', textAlign: 'center', maxWidth: '500px', margin: '0 auto' }}>
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>⚠️</div>
          <h2 style={{ color: 'var(--text-primary)', marginBottom: '8px' }}>Terjadi Kesalahan Tampilan</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '13px', marginBottom: '20px', background: 'var(--bg-secondary)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-color)', textAlign: 'left', fontFamily: 'monospace' }}>
            {this.state.error?.message || 'Gagal memuat komponen.'}
          </p>
          <button
            onClick={() => { this.setState({ hasError: false, error: null }); window.location.reload(); }}
            className="btn btn-primary"
            style={{ padding: '10px 24px', fontWeight: 700 }}
          >
            Muat Ulang Halaman
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  const [view, setView] = useState('dashboard');
  const [selectedCandidateId, setSelectedCandidateId] = useState(null);
  const recruitmentViews = ['recruitment-dashboard', 'upload-pelamar', 'candidates', 'external-assessments', 'pipeline-settings'];
  const [isRekrutmenOpen, setIsRekrutmenOpen] = useState(false);
  const laporanViews = ['laporan-konter', 'laporan-gudang', 'laporan-konsolidasi'];
  const [isLaporanOpen, setIsLaporanOpen] = useState(() => {
    return window.location.pathname.includes('laporan');
  });
  const hrServiceViews = ['leaves', 'loans', 'claims'];
  const [isHrServiceOpen, setIsHrServiceOpen] = useState(false);

  // Auth state
  const [isAuthenticated, setIsAuthenticated] = useState(() => !!localStorage.getItem('auth_token'));
  const [currentUsername, setCurrentUsername] = useState(() => localStorage.getItem('auth_username') || '');
  const [currentRole, setCurrentRole] = useState(() => localStorage.getItem('auth_role') || 'master');
  const [menuPermissions, setMenuPermissions] = useState(() => {
    try {
      const raw = localStorage.getItem('auth_menu_permissions');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return null;
  });
  const [menuAccess, setMenuAccess] = useState(() => {
    try {
      const raw = localStorage.getItem('auth_menu_access');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return null;
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Sidebar collapse & resize state (desktop/tablet responsive)
  const SIDEBAR_MINI_WIDTH = 68;
  const SIDEBAR_MIN_WIDTH = 180;
  const SIDEBAR_MAX_WIDTH = 320;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    const saved = localStorage.getItem('sidebar_collapsed');
    if (saved !== null) return saved === 'true';
    // Auto-start in compact mini mode on tablet/narrow laptop screens
    return typeof window !== 'undefined' && window.innerWidth > 768 && window.innerWidth <= 1024;
  });
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = parseInt(localStorage.getItem('sidebar_width') || '', 10);
    if (!Number.isNaN(saved) && saved >= SIDEBAR_MIN_WIDTH && saved <= SIDEBAR_MAX_WIDTH) {
      return saved;
    }
    return 220;
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const toggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('sidebar_collapsed', String(next));
      return next;
    });
  }, []);

  const handleStartResize = useCallback((e) => {
    e.preventDefault();
    setIsResizingSidebar(true);
    const onMouseMove = (moveEvent) => {
      const x = moveEvent.clientX;
      if (x < 125) {
        setSidebarCollapsed(true);
        localStorage.setItem('sidebar_collapsed', 'true');
      } else {
        const clamped = Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, x));
        setSidebarCollapsed(false);
        setSidebarWidth(clamped);
        localStorage.setItem('sidebar_collapsed', 'false');
        localStorage.setItem('sidebar_width', String(clamped));
      }
    };
    const onMouseUp = () => {
      setIsResizingSidebar(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, []);

  const effectiveSidebarWidth = sidebarCollapsed ? SIDEBAR_MINI_WIDTH : sidebarWidth;

  const handleGroupToggle = (setter) => {
    if (sidebarCollapsed) {
      setSidebarCollapsed(false);
      localStorage.setItem('sidebar_collapsed', 'false');
      setter(true);
    } else {
      setter(p => !p);
    }
  };

  // Change Password state
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const pwCloseTimerRef = useRef(null);
  const readOnlyContainerRef = useRef(null);

  // Theme state (Light / Dark) & Design Theme state ('default' | 'liquid-glass')
  const [theme, setTheme] = useState(() => localStorage.getItem('app_theme') || 'dark');
  const [uiDesign, setUiDesign] = useState(() => (
    localStorage.getItem('app_ui_design') === 'liquid-glass' ? 'liquid-glass' : 'default'
  ));
  const [savingUiDesign, setSavingUiDesign] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('app_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-design', uiDesign);
    localStorage.setItem('app_ui_design', uiDesign);
  }, [uiDesign]);

  const handleLogout = useCallback((notifyServer = true) => {
    if (pwCloseTimerRef.current) {
      clearTimeout(pwCloseTimerRef.current);
      pwCloseTimerRef.current = null;
    }
    if (notifyServer && localStorage.getItem('auth_token')) {
      authApi.logout().catch(() => {});
    }
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_username');
    localStorage.removeItem('auth_role');
    localStorage.removeItem('auth_role_name');
    localStorage.removeItem('auth_menu_permissions');
    localStorage.removeItem('auth_menu_access');
    localStorage.removeItem('app_ui_design');
    setUiDesign('default');
    setIsAuthenticated(false);
    setCurrentUsername('');
    setCurrentRole('master');
    setMenuPermissions(null);
    setMenuAccess(null);
    setShowProfileModal(false);
    setMobileMenuOpen(false);
    setSelectedCandidateId(null);
    setView('dashboard');
  }, []);

  useEffect(() => {
    const handleAuthExpired = () => {
      handleLogout(false);
    };
    window.addEventListener('auth:expired', handleAuthExpired);
    return () => {
      window.removeEventListener('auth:expired', handleAuthExpired);
      if (pwCloseTimerRef.current) clearTimeout(pwCloseTimerRef.current);
    };
  }, [handleLogout]);

  useEffect(() => {
    if (!showProfileModal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowProfileModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showProfileModal]);

  const navigate = (targetView) => {
    setView(targetView);
    setMobileMenuOpen(false);
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    const style = document.createElement('style');
    style.append(document.createTextNode('*,*::before,*::after{transition:none !important}'));
    document.head.append(style);
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('app_theme', next);
    setTheme(next);
    void document.body.offsetHeight;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => style.remove());
    });
  };

  const handleChangeUiDesign = async (nextDesign) => {
    const normalized = nextDesign === 'liquid-glass' ? 'liquid-glass' : 'default';
    if (normalized === uiDesign) return true;
    const prevDesign = uiDesign;
    const style = document.createElement('style');
    style.append(document.createTextNode('*,*::before,*::after{transition:none !important}'));
    document.head.append(style);
    document.documentElement.setAttribute('data-design', normalized);
    localStorage.setItem('app_ui_design', normalized);
    setUiDesign(normalized);
    void document.body.offsetHeight;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => style.remove());
    });
    setSavingUiDesign(true);
    try {
      const res = await authApi.updatePreferences({ ui_design: normalized });
      if (!res?.success) {
        setUiDesign(prevDesign);
        localStorage.setItem('app_ui_design', prevDesign);
        document.documentElement.setAttribute('data-design', prevDesign);
        return false;
      }
      return true;
    } catch {
      setUiDesign(prevDesign);
      localStorage.setItem('app_ui_design', prevDesign);
      document.documentElement.setAttribute('data-design', prevDesign);
      return false;
    } finally {
      setSavingUiDesign(false);
    }
  };

  const refreshAuthProfile = useCallback(async () => {
    if (!localStorage.getItem('auth_token')) return;
    try {
      const res = await authApi.me();
      if (res.success && res.data) {
        if (res.data.role) {
          localStorage.setItem('auth_role', res.data.role);
          setCurrentRole(res.data.role);
        }
        if (res.data.role_name) {
          localStorage.setItem('auth_role_name', res.data.role_name);
        }
        if (Array.isArray(res.data.menu_permissions)) {
          localStorage.setItem('auth_menu_permissions', JSON.stringify(res.data.menu_permissions));
          setMenuPermissions(res.data.menu_permissions);
        }
        if (res.data.menu_access && typeof res.data.menu_access === 'object') {
          localStorage.setItem('auth_menu_access', JSON.stringify(res.data.menu_access));
          setMenuAccess(res.data.menu_access);
        }
        if (res.data.ui_design === 'liquid-glass' || res.data.ui_design === 'default') {
          localStorage.setItem('app_ui_design', res.data.ui_design);
          setUiDesign(res.data.ui_design);
        }
      }
    } catch {
      // auth:expired handler handles invalid tokens automatically
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      refreshAuthProfile();
    }
  }, [isAuthenticated, refreshAuthProfile]);

  const handleLogin = (token, username, role = 'master', perms = null, roleName = null, accessMap = null, nextUiDesign = 'default') => {
    localStorage.setItem('auth_token', token);
    localStorage.setItem('auth_username', username);
    localStorage.setItem('auth_role', role);
    const normalizedDesign = nextUiDesign === 'liquid-glass' ? 'liquid-glass' : 'default';
    localStorage.setItem('app_ui_design', normalizedDesign);
    setUiDesign(normalizedDesign);
    if (roleName) localStorage.setItem('auth_role_name', roleName);
    if (Array.isArray(perms)) {
      localStorage.setItem('auth_menu_permissions', JSON.stringify(perms));
      setMenuPermissions(perms);
    } else {
      localStorage.removeItem('auth_menu_permissions');
      setMenuPermissions(null);
    }
    if (accessMap && typeof accessMap === 'object') {
      localStorage.setItem('auth_menu_access', JSON.stringify(accessMap));
      setMenuAccess(accessMap);
    } else {
      localStorage.removeItem('auth_menu_access');
      setMenuAccess(null);
    }
    setIsAuthenticated(true);
    setCurrentUsername(username);
    setCurrentRole(role);
    setView('dashboard');
  };

  // Dynamic menu access control (Master always has full access; custom roles follow live permissions)
  const hasMenu = (key, legacyFallback) => {
    if (currentRole === 'master') return true;
    if (Array.isArray(menuPermissions)) return menuPermissions.includes(key);
    return legacyFallback;
  };

  const canEdit = (key) => {
    if (currentRole === 'master') return true;
    if (!key) return false;
    if (menuAccess && typeof menuAccess === 'object') {
      return menuAccess[key] === 'edit';
    }
    return true;
  };

  const VIEW_TO_MENU = {
    dashboard: 'dashboard',
    'recruitment-dashboard': 'rekrutmen',
    'upload-pelamar': 'rekrutmen',
    candidates: 'rekrutmen',
    detail: 'rekrutmen',
    'pipeline-settings': 'rekrutmen',
    'external-assessments': 'rekrutmen',
    employees: 'karyawan',
    'resigned-employees': 'karyawan',
    'employee-legacy': 'karyawan',
    branches: 'cabang',
    settings: 'settings',
    'dropdown-settings': 'dropdown_settings',
    'user-management': 'user_management',
    attendance: 'absensi',
    payroll: 'payroll',
    'laporan-konter': 'laporan',
    'laporan-gudang': 'laporan',
    'laporan-konsolidasi': 'laporan',
    discipline: 'disiplin',
    leaves: 'cuti',
    loans: 'pinjaman',
    claims: 'klaim',
    'outlet-activity': 'aktivitas_outlet',
    assets: 'assets',
  };

  const canAccess = {
    dashboard:        hasMenu('dashboard', true),
    rekrutmen:        hasMenu('rekrutmen', ['staff', 'master'].includes(currentRole)),
    karyawan:         hasMenu('karyawan', ['finance', 'master'].includes(currentRole)),
    cabang:           hasMenu('cabang', ['finance', 'master'].includes(currentRole)),
    absensi:          hasMenu('absensi', true),
    payroll:          hasMenu('payroll', ['finance', 'master'].includes(currentRole)),
    laporan:          hasMenu('laporan', ['finance', 'master'].includes(currentRole)),
    dropdown_settings:hasMenu('dropdown_settings', currentRole === 'master'),
    settings:         hasMenu('settings', currentRole === 'master'),
    user_management:  hasMenu('user_management', currentRole === 'master'),
    disiplin:         hasMenu('disiplin', ['finance', 'master'].includes(currentRole)),
    cuti:             hasMenu('cuti', true),
    pinjaman:         hasMenu('pinjaman', ['finance', 'master'].includes(currentRole)),
    klaim:            hasMenu('klaim', true),
    aktivitas_outlet: hasMenu('aktivitas_outlet', true),
    assets:           hasMenu('assets', true),
  };

  const activeMenuKey = VIEW_TO_MENU[view];
  const isCurrentViewReadOnly = Boolean(activeMenuKey && canAccess[activeMenuKey] && !canEdit(activeMenuKey));

  useEffect(() => {
    const el = readOnlyContainerRef.current;
    if (!el || !isCurrentViewReadOnly) return undefined;
    const SAFE_RE = /\b(lihat|detail|cari|filter|tutup|batal|kembali|export|unduh|download|cetak|print|pdf|excel|csv|refresh|muat ulang|sebelumnya|berikutnya|prev|next)\b/i;
    const MUTATE_RE = /(^\s*\+|\b(tambah|edit|ubah|hapus|delete|simpan|save|import|upload|unggah|setujui|approve|tolak|reject|gugurkan|promote|bayar|mutasi|servis|selesaikan|kirim|buat)\b)/i;
    const applyReadOnly = () => {
      el.querySelectorAll('button').forEach((btn) => {
        const txt = (btn.textContent || '').trim();
        if (!txt || SAFE_RE.test(txt)) return;
        if (MUTATE_RE.test(txt)) {
          btn.disabled = true;
          btn.title = 'Mode Lihat Saja (Read-Only)';
          btn.style.opacity = '0.45';
          btn.style.cursor = 'not-allowed';
        }
      });
      el.querySelectorAll('input[type="file"]').forEach((inp) => {
        inp.disabled = true;
      });
    };
    applyReadOnly();
    const obs = new MutationObserver(applyReadOnly);
    obs.observe(el, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [isCurrentViewReadOnly, view]);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');

    if (!oldPassword || !newPassword) {
      setPwError('Mohon lengkapi semua bidang.');
      return;
    }
    if (newPassword.length < 8) {
      setPwError('Password baru minimal 8 karakter.');
      return;
    }

    try {
      setPwSubmitting(true);
      const data = await authApi.changePassword({ oldPassword, newPassword });
      if (data.success) {
        setPwSuccess('Password berhasil diubah.');
        setOldPassword('');
        setNewPassword('');
        if (pwCloseTimerRef.current) clearTimeout(pwCloseTimerRef.current);
        pwCloseTimerRef.current = setTimeout(() => {
          setShowProfileModal(false);
          pwCloseTimerRef.current = null;
        }, 1600);
      } else {
        setPwError(data.message || 'Gagal mengubah password.');
      }
    } catch (err) {
      setPwError(err.message || 'Gagal mengubah password.');
    } finally {
      setPwSubmitting(false);
    }
  };

  const Denied = () => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '60vh', gap: '12px', color: 'var(--text-secondary)' }}>
      <div style={{ fontSize: '48px' }}>🔒</div>
      <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>Akses Ditolak</div>
      <div style={{ fontSize: '14px' }}>Peran Anda tidak memiliki izin untuk halaman ini.</div>
    </div>
  );

  // Router logic
  const renderView = () => {
    switch (view) {
      case 'dashboard':
        return <MasterDashboard setView={navigate} currentRole={currentRole} canAccess={canAccess} />;
      case 'recruitment-dashboard':
        return canAccess.rekrutmen ? (
          <HRDashboard
            onSelectCandidate={(id) => {
              setSelectedCandidateId(id);
              navigate('detail');
            }}
            setView={navigate}
          />
        ) : <Denied />;
      case 'upload-pelamar':
        return canAccess.rekrutmen ? (
          <UploadPelamar
            setView={navigate}
            onSelectCandidate={(id) => {
              setSelectedCandidateId(id);
              navigate('detail');
            }}
          />
        ) : <Denied />;
      case 'candidates':
        return canAccess.rekrutmen ? (
          <CandidateList
            onSelectCandidate={(id) => {
              setSelectedCandidateId(id);
              navigate('detail');
            }}
            setView={navigate}
          />
        ) : <Denied />;
      case 'employees':
        return canAccess.karyawan ? <EmployeeManagement /> : <Denied />;
      case 'resigned-employees':
        return canAccess.karyawan ? <ResignedEmployees /> : <Denied />;
      case 'employee-legacy':
        return canAccess.karyawan ? (
          <EmployeeData
            onSelectCandidate={(id) => {
              setSelectedCandidateId(id);
              navigate('detail');
            }}
            canAccess={canAccess}
          />
        ) : <Denied />;
      case 'detail':
        return canAccess.rekrutmen ? (
          <CandidateDetail
            candidateId={selectedCandidateId}
            onBack={() => navigate('candidates')}
            setView={navigate}
          />
        ) : <Denied />;
      case 'branches':
        return canAccess.cabang ? <BranchManagement /> : <Denied />;
      case 'settings':
        return canAccess.settings ? (
          <Settings
            currentRole={currentRole}
            uiDesign={uiDesign}
            onChangeUiDesign={handleChangeUiDesign}
            savingUiDesign={savingUiDesign}
          />
        ) : <Denied />;
      case 'dropdown-settings':
        return canAccess.dropdown_settings ? <DropdownSettings /> : <Denied />;
      case 'user-management':
        return canAccess.user_management ? <UserManagement onPermissionsUpdated={refreshAuthProfile} /> : <Denied />;
      case 'attendance':
        return canAccess.absensi ? <AttendanceManagement /> : <Denied />;
      case 'payroll':
        return canAccess.payroll ? <PayrollManagement /> : <Denied />;
      case 'laporan-konter':
        return canAccess.laporan ? <LaporanKeuanganKonter /> : <Denied />;
      case 'laporan-gudang':
        return canAccess.laporan ? <LaporanKeuanganGudang /> : <Denied />;
      case 'laporan-konsolidasi':
        return canAccess.laporan ? <LaporanKonsolidasi setView={navigate} /> : <Denied />;
      case 'pipeline-settings':
        return canAccess.rekrutmen ? <StageManagement /> : <Denied />;
      case 'external-assessments':
        return canAccess.rekrutmen ? <ExternalAssessments /> : <Denied />;
      case 'discipline':
        return canAccess.disiplin ? <Discipline /> : <Denied />;
      case 'leaves':
        return canAccess.cuti ? <LeaveManagement currentRole={currentRole} /> : <Denied />;
      case 'loans':
        return canAccess.pinjaman ? <LoanManagement /> : <Denied />;
      case 'claims':
        return canAccess.klaim ? <ClaimsAndTHR currentRole={currentRole} /> : <Denied />;
      case 'outlet-activity':
        return canAccess.aktivitas_outlet ? <OutletActivity /> : <Denied />;
      case 'assets':
        return canAccess.assets ? <AssetManagement /> : <Denied />;
      default:
        return <MasterDashboard setView={navigate} currentRole={currentRole} canAccess={canAccess} />;
    }
  };

  // Login Check
  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <div
      className={`app-container ${isResizingSidebar ? 'is-resizing' : ''}`}
      style={{ '--sidebar-width': `${effectiveSidebarWidth}px` }}
    >
      {/* Mobile Top Header (Visible on phone screens) */}
      <div className="mobile-topbar" style={{
        position: 'fixed', top: 0, left: 0, right: 0, height: '54px',
        background: 'var(--bg-sidebar)', borderBottom: '1px solid var(--border-color)',
        alignItems: 'center', justifyContent: 'space-between',
        padding: '0 16px', zIndex: 999, backdropFilter: 'blur(10px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <button
            onClick={() => setMobileMenuOpen(prev => !prev)}
            style={{
              background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
              color: 'var(--text-primary)', borderRadius: '8px', padding: '6px 10px',
              cursor: 'pointer', fontSize: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}
            aria-label="Toggle Menu"
          >
            ☰
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div className="sidebar-logo-icon" style={{ width: '26px', height: '26px', fontSize: '14px' }}>H</div>
            <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>HRMv2</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>{currentUsername}</span>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileMenuOpen(false)} />
      )}

      {/* Admin Sidebar */}
      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div
          className="sidebar-resizer"
          onMouseDown={handleStartResize}
          onDoubleClick={toggleSidebarCollapse}
          title="Tarik untuk mengubah ukuran sidebar (klik ganda untuk perkecil/perbesar)"
        />
        <div className="sidebar-logo" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div className="sidebar-logo-icon" title="Cv. Asya Bisnis Indonesia">H</div>
            <span className="sidebar-logo-text">Cv. Asya Bisnis Indonesia</span>
          </div>
          <button
            type="button"
            className="sidebar-toggle-btn"
            onClick={toggleSidebarCollapse}
            title={sidebarCollapsed ? 'Perbesar Sidebar' : 'Perkecil Sidebar'}
            aria-label={sidebarCollapsed ? 'Perbesar Sidebar' : 'Perkecil Sidebar'}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              {sidebarCollapsed ? (
                <polyline points="9 18 15 12 9 6" />
              ) : (
                <polyline points="15 18 9 12 15 6" />
              )}
            </svg>
          </button>
          {mobileMenuOpen && (
            <button
              onClick={() => setMobileMenuOpen(false)}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer', padding: '0 4px' }}
            >
              ✕
            </button>
          )}
        </div>

        <nav style={{ flexGrow: 1 }}>
          <ul className="sidebar-menu">
            <li
              className={`sidebar-item ${view === 'dashboard' ? 'active' : ''}`}
              onClick={() => navigate('dashboard')}
              title="Dashboard"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="9"></rect><rect x="14" y="3" width="7" height="5"></rect><rect x="14" y="12" width="7" height="9"></rect><rect x="3" y="16" width="7" height="5"></rect></svg>
              <span className="sidebar-label">Dashboard</span>
            </li>
            {canAccess.karyawan && <li
              className={`sidebar-item ${view === 'employees' ? 'active' : ''}`}
              onClick={() => navigate('employees')}
              title="Data Karyawan"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--color-success)' }}><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><polyline points="16 11 18 13 22 9"></polyline></svg>
              <span className="sidebar-label">Data Karyawan</span>
            </li>}

            {canAccess.karyawan && <li
              className={`sidebar-item ${view === 'resigned-employees' ? 'active' : ''}`}
              onClick={() => navigate('resigned-employees')}
              title="Karyawan Resign & Keluar"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#f59e0b' }}><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="18" y1="8" x2="23" y2="13"></line><line x1="23" y1="8" x2="18" y2="13"></line></svg>
              <span className="sidebar-label">Karyawan Resign & Keluar</span>
            </li>}

            {canAccess.cabang && <li
              className={`sidebar-item ${view === 'branches' ? 'active' : ''}`}
              onClick={() => navigate('branches')}
              title="Cabang Outlet"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#f59e0b' }}><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
              <span className="sidebar-label">Cabang Outlet</span>
            </li>}

            {canAccess.aktivitas_outlet && <li
              className={`sidebar-item ${view === 'outlet-activity' ? 'active' : ''}`}
              onClick={() => navigate('outlet-activity')}
              title="Aktivitas GA & Audit"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#10b981' }}><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              <span className="sidebar-label">Aktivitas GA & Audit</span>
            </li>}

            {canAccess.assets && <li
              className={`sidebar-item ${view === 'assets' ? 'active' : ''}`}
              onClick={() => navigate('assets')}
              title="Inventaris & Aset GA"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#f59e0b' }}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
              <span className="sidebar-label">Inventaris & Aset GA</span>
            </li>}
            {canAccess.absensi && <li
              className={`sidebar-item ${view === 'attendance' ? 'active' : ''}`}
              onClick={() => navigate('attendance')}
              title="Absensi"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#3b82f6' }}><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><polyline points="9 16 11 18 15 14"/></svg>
              <span className="sidebar-label">Absensi</span>
            </li>}
            {canAccess.payroll && <li
              className={`sidebar-item ${view === 'payroll' ? 'active' : ''}`}
              onClick={() => navigate('payroll')}
              title="Payroll & Slip Gaji"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#10b981' }}><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              <span className="sidebar-label">Payroll & Slip Gaji</span>
            </li>}
            {canAccess.disiplin && <li
              className={`sidebar-item ${view === 'discipline' ? 'active' : ''}`}
              onClick={() => navigate('discipline')}
              title="Disiplin & Pelanggaran"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#ef4444' }}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              <span className="sidebar-label">Disiplin & Pelanggaran</span>
            </li>}
            {/* ── LAYANAN HR & KLAIM GROUP (SunFish HR Modules) ── */}
            {(canAccess.cuti || canAccess.pinjaman || canAccess.klaim) && (
            <li style={{ listStyle: 'none' }}>
              <div
                className={`sidebar-item sidebar-group-header${hrServiceViews.includes(view) ? ' active' : ''}`}
                onClick={() => handleGroupToggle(setIsHrServiceOpen)}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                title="Layanan HR & Klaim"
              >
                <div className="sidebar-group-left" style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#14b8a6' }}><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/></svg>
                  <span className="sidebar-label">Layanan HR & Klaim</span>
                </div>
                <span className="sidebar-chevron" style={{ fontSize: '10px', transition: 'transform 0.2s', transform: isHrServiceOpen ? 'rotate(90deg)' : 'none', color: 'inherit', opacity: 0.7, marginRight: '4px' }}>▶</span>
              </div>
              {isHrServiceOpen && (
                <ul className="sidebar-submenu" style={{ listStyle: 'none', margin: '2px 0 4px', padding: '0', display: 'flex', flexDirection: 'column', gap: '2px', borderLeft: '2px solid rgba(20,184,166,0.35)', marginLeft: '12px', paddingLeft: '8px' }}>
                  {canAccess.cuti && (
                    <li
                      className={`sidebar-item ${view === 'leaves' ? 'active' : ''}`}
                      onClick={() => navigate('leaves')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      Cuti & Saldo Cuti
                    </li>
                  )}
                  {canAccess.pinjaman && (
                    <li
                      className={`sidebar-item ${view === 'loans' ? 'active' : ''}`}
                      onClick={() => navigate('loans')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      Kasbon & Pinjaman
                    </li>
                  )}
                  {canAccess.klaim && (
                    <li
                      className={`sidebar-item ${view === 'claims' ? 'active' : ''}`}
                      onClick={() => navigate('claims')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      Lembur, Klaim & THR
                    </li>
                  )}
                </ul>
              )}
            </li>
            )}
            {/* ── LAPORAN KEUANGAN GROUP ── */}
            {canAccess.laporan && (
              <li style={{ listStyle: 'none' }}>
                <div
                  className={`sidebar-item sidebar-group-header${laporanViews.includes(view) ? ' active' : ''}`}
                  onClick={() => handleGroupToggle(setIsLaporanOpen)}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                  title="Laporan Keuangan"
                >
                  <div className="sidebar-group-left" style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#06b6d4' }}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
                    <span className="sidebar-label">Laporan Keuangan</span>
                  </div>
                  <span className="sidebar-chevron" style={{ fontSize: '10px', transition: 'transform 0.2s', transform: isLaporanOpen ? 'rotate(90deg)' : 'none', color: 'inherit', opacity: 0.7, marginRight: '4px' }}>▶</span>
                </div>
                {isLaporanOpen && (
                  <ul className="sidebar-submenu" style={{ listStyle: 'none', margin: '2px 0 4px', padding: '0', display: 'flex', flexDirection: 'column', gap: '2px', borderLeft: '2px solid rgba(6,182,212,0.3)', marginLeft: '12px', paddingLeft: '8px' }}>
                    <li
                      className={`sidebar-item ${view === 'laporan-konter' ? 'active' : ''}`}
                      onClick={() => navigate('laporan-konter')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
                      Laporan Konter
                    </li>
                    <li
                      className={`sidebar-item ${view === 'laporan-gudang' ? 'active' : ''}`}
                      onClick={() => navigate('laporan-gudang')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
                      Laporan Gudang
                    </li>
                    <li
                      className={`sidebar-item ${view === 'laporan-konsolidasi' ? 'active' : ''}`}
                      onClick={() => navigate('laporan-konsolidasi')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
                      Konsolidasi Semua Lokasi
                    </li>
                  </ul>
                )}
              </li>
            )}
            {canAccess.dropdown_settings && <li
              className={`sidebar-item ${view === 'dropdown-settings' ? 'active' : ''}`}
              onClick={() => navigate('dropdown-settings')}
              title="Master Dropdown"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#8b5cf6' }}><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              <span className="sidebar-label">Master Dropdown</span>
            </li>}
            {canAccess.user_management && <li
              className={`sidebar-item ${view === 'user-management' ? 'active' : ''}`}
              onClick={() => navigate('user-management')}
              title="Manajemen User & Level"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#a855f7' }}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>
              <span className="sidebar-label">Manajemen User & Level</span>
            </li>}
            {canAccess.settings && <li
              className={`sidebar-item ${view === 'settings' ? 'active' : ''}`}
              onClick={() => navigate('settings')}
              title="Pengaturan Sistem"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#f59e0b' }}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              <span className="sidebar-label">Pengaturan Sistem</span>
            </li>}
            {/* ── REKRUTMEN GROUP ── */}
            {canAccess.rekrutmen && (
              <li style={{ listStyle: 'none' }}>
                <div
                  className={`sidebar-item sidebar-group-header${recruitmentViews.includes(view) ? ' active' : ''}`}
                  onClick={() => handleGroupToggle(setIsRekrutmenOpen)}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}
                  title="Rekrutmen"
                >
                  <div className="sidebar-group-left" style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#a78bfa' }}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                    <span className="sidebar-label">Rekrutmen</span>
                  </div>
                  <span className="sidebar-chevron" style={{ fontSize: '10px', transition: 'transform 0.2s', transform: isRekrutmenOpen ? 'rotate(90deg)' : 'none', color: 'inherit', opacity: 0.7, marginRight: '4px' }}>▶</span>
                </div>
                {isRekrutmenOpen && (
                  <ul className="sidebar-submenu" style={{ listStyle: 'none', margin: '2px 0 4px', padding: '0', display: 'flex', flexDirection: 'column', gap: '2px', borderLeft: '2px solid rgba(167,139,250,0.3)', marginLeft: '12px', paddingLeft: '8px' }}>
                    <li
                      className={`sidebar-item ${view === 'recruitment-dashboard' ? 'active' : ''}`}
                      onClick={() => navigate('recruitment-dashboard')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="9"></rect><rect x="14" y="3" width="7" height="5"></rect><rect x="14" y="12" width="7" height="9"></rect><rect x="3" y="16" width="7" height="5"></rect></svg>
                      Pipeline Rekrutmen
                    </li>
                    <li
                      className={`sidebar-item ${view === 'upload-pelamar' ? 'active' : ''}`}
                      onClick={() => navigate('upload-pelamar')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#10b981' }}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                      Upload Pelamar Baru
                    </li>
                    <li
                      className={`sidebar-item ${view === 'candidates' ? 'active' : ''}`}
                      onClick={() => navigate('candidates')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                      Pelamar Kerja
                    </li>
                    <li
                      className={`sidebar-item ${view === 'external-assessments' ? 'active' : ''}`}
                      onClick={() => navigate('external-assessments')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
                      Penilaian Eksternal
                    </li>
                    <li
                      className={`sidebar-item ${view === 'pipeline-settings' ? 'active' : ''}`}
                      onClick={() => navigate('pipeline-settings')}
                      style={{ fontSize: '13px', padding: '8px 10px' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#8b5cf6' }}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                      Pengaturan Pipeline
                    </li>
                  </ul>
                )}
              </li>
            )}
          </ul>
        </nav>

        <div className="sidebar-footer" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
          {/* Profile / Logout Menu */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
            <div className="sidebar-user-row" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }} title={`${currentUsername} (${currentRole})`}>
              <div style={{ width: '26px', height: '26px', borderRadius: '50%', background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', color: 'white', fontSize: '11px', flexShrink: 0 }}>
                {(currentUsername || 'A').charAt(0).toUpperCase()}
              </div>
              <div className="sidebar-user-info" style={{ minWidth: 0 }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentUsername}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <span className={`role-badge role-badge--${['master', 'finance', 'staff'].includes(currentRole) ? currentRole : 'staff'}`}>{currentRole}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="sidebar-footer-btn"
              title="Ganti Password"
              onClick={() => { setShowProfileModal(true); setMobileMenuOpen(false); setPwError(''); setPwSuccess(''); setOldPassword(''); setNewPassword(''); }}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '6px 8px', borderRadius: '7px', transition: 'background-color 150ms ease-out, color 150ms ease-out, scale 150ms ease-out', width: '100%', textAlign: 'left', fontSize: '11px' }}
              onMouseOver={e => e.currentTarget.style.background = 'var(--bg-hover)'}
              onMouseOut={e => e.currentTarget.style.background = 'transparent'}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path></svg>
              <span className="sidebar-label">Ganti Password</span>
            </button>

            <button
              type="button"
              className="sidebar-footer-btn"
              title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              onClick={toggleTheme}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '6px 8px', borderRadius: '7px', transition: 'background-color 150ms ease-out, color 150ms ease-out, scale 150ms ease-out', width: '100%', textAlign: 'left', fontSize: '11px' }}
              onMouseOver={e => e.currentTarget.style.background = 'var(--bg-hover)'}
              onMouseOut={e => e.currentTarget.style.background = 'transparent'}
            >
              <span className="icon-swap-grid" style={{ flexShrink: 0 }}>
                <span className={`icon-swap-layer ${theme === 'dark' ? 'is-shown' : 'is-hidden'}`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>
                </span>
                <span className={`icon-swap-layer ${theme === 'light' ? 'is-shown' : 'is-hidden'}`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
                </span>
              </span>
              <span className="sidebar-label">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
            </button>

            <button
              type="button"
              className="sidebar-footer-btn"
              title="Logout"
              onClick={() => handleLogout(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'transparent', border: 'none', color: 'var(--color-danger)', cursor: 'pointer', padding: '6px 8px', borderRadius: '7px', transition: 'background-color 150ms ease-out, color 150ms ease-out, scale 150ms ease-out', width: '100%', textAlign: 'left', fontSize: '11px' }}
              onMouseOver={e => e.currentTarget.style.background = 'var(--color-danger-bg)'}
              onMouseOut={e => e.currentTarget.style.background = 'transparent'}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
              <span className="sidebar-label">Logout</span>
            </button>
          </div>

          <p className="sidebar-copyright">© 2026 Konter Pulsa HR · v1.0.0</p>
        </div>
      </aside>

      {/* Admin Content Area */}
      <main className="main-content">
        <ErrorBoundary key={view}>
          <div
            key={view}
            ref={readOnlyContainerRef}
            className={`view-transition-wrapper${isCurrentViewReadOnly ? ' view-readonly-container' : ''}`}
          >
            {isCurrentViewReadOnly && (
              <div style={{
                marginBottom: '16px',
                padding: '10px 16px',
                borderRadius: '10px',
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#f59e0b',
                fontSize: '12.5px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}>
                <span>👁️</span>
                <span>Mode Lihat Saja (Read-Only) — Akun Anda hanya memiliki izin melihat data pada menu ini dan tidak dapat menambah, mengubah, atau menghapus data.</span>
              </div>
            )}
            {renderView()}
          </div>
        </ErrorBoundary>
      </main>

      {/* Profile, Design Theme & Change Password Modal (Portal) */}
      {showProfileModal && createPortal(
        <div
          className="modal-overlay"
          style={{ padding: '20px', zIndex: 3000 }}
          onClick={() => setShowProfileModal(false)}
        >
          <div
            className="modal-content"
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '460px', padding: 0,
              background: 'var(--bg-surface-opaque)',
              border: '1px solid var(--border-color)', borderRadius: '20px',
              boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
              color: 'var(--text-primary)'
            }}
          >
            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '18px', color: 'var(--text-primary)' }}>Akun & Tema Desain</h2>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="close-btn"
                aria-label="Tutup"
              >×</button>
            </div>

            <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-secondary)', marginBottom: '10px' }}>
                Tema Desain Antarmuka
              </div>
              <DesignThemeSelector
                uiDesign={uiDesign}
                onChangeUiDesign={handleChangeUiDesign}
                saving={savingUiDesign}
                compact
              />
            </div>

            <form onSubmit={handleChangePassword} style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-secondary)' }}>
                Ganti Password
              </div>
              {pwError && <div style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger)', padding: '10px 12px', borderRadius: '8px', fontSize: '13px', border: '1px solid rgba(239,68,68,0.3)' }}>{pwError}</div>}
              {pwSuccess && <div style={{ background: 'var(--color-success-bg)', color: 'var(--color-success)', padding: '10px 12px', borderRadius: '8px', fontSize: '13px', border: '1px solid rgba(16,185,129,0.3)' }}>{pwSuccess}</div>}

              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '12px', color: 'var(--text-secondary)' }}>Password Lama</label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={e => setOldPassword(e.target.value)}
                  placeholder="Masukkan password saat ini"
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontSize: '12px', color: 'var(--text-secondary)' }}>Password Baru (Min. 8 karakter)</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Masukkan password baru"
                  minLength={8}
                  required
                />
              </div>
              <button
                type="submit"
                disabled={pwSubmitting}
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center', padding: '12px', marginTop: '4px' }}
              >
                {pwSubmitting ? 'Menyimpan...' : 'Simpan Password'}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default App;
