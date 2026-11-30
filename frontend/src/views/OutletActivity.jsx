import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { outletActivityApi, branchApi, dropdownOptionsApi } from '../services/api';
import { DEFAULT_DROPDOWN_OPTIONS, withCurrentOption } from '../utils/dropdownDefaults';

const getTodayStr = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export default function OutletActivity() {
  const [activeTab, setActiveTab] = useState('summary'); // 'summary' | 'visits' | 'incidents' | 'actions' | 'explorer'

  // Branches master list (Active only) & shared dropdown options
  const [branches, setBranches] = useState([]);
  const [dropdownOptions, setDropdownOptions] = useState(DEFAULT_DROPDOWN_OPTIONS);
  const visitPurposesList = dropdownOptions.visit_purposes || DEFAULT_DROPDOWN_OPTIONS.visit_purposes;
  const incidentCategoriesList = dropdownOptions.incident_categories || DEFAULT_DROPDOWN_OPTIONS.incident_categories;

  const getDefaultVisitForm = useCallback((dateOverride) => ({
    branch_id: branches[0]?.id ? String(branches[0].id) : '',
    visit_date: dateOverride || getTodayStr(),
    visit_time: new Date().toTimeString().slice(0, 5),
    visitor_name: localStorage.getItem('auth_username') || 'Wisnu',
    purpose: 'Audit Kebersihan & Keamanan',
    status: 'Completed',
    score_cleanliness: 90,
    score_security: 90,
    score_display: 90,
    score_sop: 90,
    notes: '',
    action_plan: '',
    staff_present: '',
    needs_action: false,
    action_task: '',
    action_assigned_to: '',
    action_priority: 'Medium',
    action_due_date: '',
  }), [branches]);

  const [selectedDate, setSelectedDate] = useState(getTodayStr);
  const [summaryData, setSummaryData] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  // Unified User Activity Logs State
  const [activityLogs, setActivityLogs] = useState([]);
  const [activityLogsLoading, setActivityLogsLoading] = useState(false);
  const [logFilterModule, setLogFilterModule] = useState('');
  const [logFilterAction, setLogFilterAction] = useState('');
  const [logFilterBranch, setLogFilterBranch] = useState('');
  const [logFilterSearch, setLogFilterSearch] = useState('');

  // Visits State
  const [visits, setVisits] = useState([]);
  const [visitsLoading, setVisitsLoading] = useState(false);
  const [visitFilterBranch, setVisitFilterBranch] = useState('');
  const [visitFilterStatus, setVisitFilterStatus] = useState('');
  const [showVisitModal, setShowVisitModal] = useState(false);
  const [editingVisit, setEditingVisit] = useState(null);
  const [visitSubmitting, setVisitSubmitting] = useState(false);

  // Visit Detail Pop-up Modal State
  const [showVisitDetailModal, setShowVisitDetailModal] = useState(false);
  const [visitDetailData, setVisitDetailData] = useState(null);
  const [visitDetailLoading, setVisitDetailLoading] = useState(false);
  const [quickActionForm, setQuickActionForm] = useState({ task_description: '', assigned_to: '', priority: 'Medium', due_date: '' });
  const [addingQuickAction, setAddingQuickAction] = useState(false);
  const [completingActionId, setCompletingActionId] = useState(null);
  const [completeByInput, setCompleteByInput] = useState('');
  const [completeNotesInput, setCompleteNotesInput] = useState('');

  // Visit Form State
  const [visitForm, setVisitForm] = useState(() => ({
    branch_id: '',
    visit_date: getTodayStr(),
    visit_time: new Date().toTimeString().slice(0, 5),
    visitor_name: localStorage.getItem('auth_username') || 'Wisnu',
    purpose: 'Audit Kebersihan & Keamanan',
    status: 'Completed',
    score_cleanliness: 90,
    score_security: 90,
    score_display: 90,
    score_sop: 90,
    notes: '',
    action_plan: '',
    staff_present: '',
    needs_action: false,
    action_task: '',
    action_assigned_to: '',
    action_priority: 'Medium',
    action_due_date: '',
  }));
  const [visitFiles, setVisitFiles] = useState([]);

  // Incidents State
  const [incidents, setIncidents] = useState([]);
  const [incidentsLoading, setIncidentsLoading] = useState(false);
  const [incidentFilterBranch, setIncidentFilterBranch] = useState('');
  const [incidentFilterStatus, setIncidentFilterStatus] = useState('');
  const [incidentFilterCategory, setIncidentFilterCategory] = useState('');
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [editingIncident, setEditingIncident] = useState(null);
  const [incidentSubmitting, setIncidentSubmitting] = useState(false);

  // Incident Form State
  const [incidentForm, setIncidentForm] = useState(() => ({
    branch_id: '',
    incident_date: getTodayStr(),
    category: 'Kerusakan Fasilitas',
    severity: 'Medium',
    title: '',
    description: '',
    action_taken: '',
    status: 'Open',
    reported_by: localStorage.getItem('auth_username') || 'Wisnu'
  }));
  const [incidentFiles, setIncidentFiles] = useState([]);

  // Action Items State
  const [actionItems, setActionItems] = useState([]);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionFilterStatus, setActionFilterStatus] = useState('');
  const [showActionModal, setShowActionModal] = useState(false);
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [actionForm, setActionForm] = useState(() => ({
    branch_id: '',
    task_description: '',
    assigned_to: '',
    due_date: getTodayStr(),
    priority: 'Medium'
  }));

  // Store Explorer State
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [branchHistory, setBranchHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Notification Toast
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
  }, []);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 3000);
  }, []);

  useEffect(() => {
    const anyModal = showVisitModal || showIncidentModal || showActionModal;
    if (!anyModal) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showVisitModal && !visitSubmitting) setShowVisitModal(false);
        if (showIncidentModal && !incidentSubmitting) setShowIncidentModal(false);
        if (showActionModal && !actionSubmitting) setShowActionModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showVisitModal, showIncidentModal, showActionModal, visitSubmitting, incidentSubmitting, actionSubmitting]);

  // Load Active Branches & Shared Dropdown Options
  useEffect(() => {
    branchApi.getAll()
      .then(res => {
        if (res.success && Array.isArray(res.data)) {
          const activeBranches = res.data.filter(b => b.status === 'Active');
          setBranches(activeBranches);
          if (activeBranches.length > 0) {
            const firstId = String(activeBranches[0].id);
            setSelectedBranchId(firstId);
            setVisitForm(prev => ({ ...prev, branch_id: prev.branch_id || firstId }));
            setIncidentForm(prev => ({ ...prev, branch_id: prev.branch_id || firstId }));
            setActionForm(prev => ({ ...prev, branch_id: prev.branch_id || firstId }));
          }
        }
      })
      .catch(err => console.error('Error loading branches:', err));

    dropdownOptionsApi.getAll()
      .then(res => {
        if (res.success && res.data) {
          setDropdownOptions(prev => ({ ...prev, ...res.data }));
          if (res.data.visit_purposes?.length) {
            setVisitForm(prev => ({ ...prev, purpose: res.data.visit_purposes[0] }));
          }
          if (res.data.incident_categories?.length) {
            setIncidentForm(prev => ({ ...prev, category: res.data.incident_categories[0] }));
          }
        }
      })
      .catch(() => {});
  }, []);

  // Fetch Daily Summary
  const fetchSummary = useCallback(async (date) => {
    if (!date) return;
    setSummaryLoading(true);
    try {
      const res = await outletActivityApi.getSummary(date);
      if (res.success) {
        setSummaryData(res.data);
      }
    } catch (err) {
      console.error('Error loading summary:', err);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'summary') {
      fetchSummary(selectedDate);
    }
  }, [activeTab, selectedDate, fetchSummary]);

  // Fetch Visits
  const fetchVisits = useCallback(async () => {
    setVisitsLoading(true);
    try {
      const params = {};
      if (visitFilterBranch) params.branch_id = visitFilterBranch;
      if (visitFilterStatus) params.status = visitFilterStatus;
      const res = await outletActivityApi.getVisits(params);
      if (res.success) setVisits(res.data || []);
    } catch (err) {
      console.error('Error loading visits:', err);
    } finally {
      setVisitsLoading(false);
    }
  }, [visitFilterBranch, visitFilterStatus]);

  useEffect(() => {
    if (activeTab === 'visits') {
      fetchVisits();
    }
  }, [activeTab, fetchVisits]);

  // Fetch Incidents
  const fetchIncidents = useCallback(async () => {
    setIncidentsLoading(true);
    try {
      const params = {};
      if (incidentFilterBranch) params.branch_id = incidentFilterBranch;
      if (incidentFilterStatus) params.status = incidentFilterStatus;
      if (incidentFilterCategory) params.category = incidentFilterCategory;
      const res = await outletActivityApi.getIncidents(params);
      if (res.success) setIncidents(res.data || []);
    } catch (err) {
      console.error('Error loading incidents:', err);
    } finally {
      setIncidentsLoading(false);
    }
  }, [incidentFilterBranch, incidentFilterStatus, incidentFilterCategory]);

  useEffect(() => {
    if (activeTab === 'incidents') {
      fetchIncidents();
    }
  }, [activeTab, fetchIncidents]);

  // Fetch Action Items
  const fetchActionItems = useCallback(async () => {
    setActionLoading(true);
    try {
      const params = {};
      if (actionFilterStatus) params.status = actionFilterStatus;
      const res = await outletActivityApi.getActionItems(params);
      if (res.success) setActionItems(res.data || []);
    } catch (err) {
      console.error('Error loading action items:', err);
    } finally {
      setActionLoading(false);
    }
  }, [actionFilterStatus]);

  useEffect(() => {
    if (activeTab === 'actions') {
      fetchActionItems();
    }
  }, [activeTab, fetchActionItems]);

  // Fetch Store Explorer History
  const fetchBranchHistory = useCallback(async (branchId) => {
    if (!branchId) return;
    setHistoryLoading(true);
    try {
      const res = await outletActivityApi.getBranchHistory(branchId);
      if (res.success) {
        setBranchHistory(res.data);
      }
    } catch (err) {
      console.error('Error loading branch history:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'explorer' && selectedBranchId) {
      fetchBranchHistory(selectedBranchId);
    }
  }, [activeTab, selectedBranchId, fetchBranchHistory]);

  const fetchActivityLogs = useCallback(async () => {
    setActivityLogsLoading(true);
    try {
      const params = { limit: 150 };
      if (logFilterModule) params.module = logFilterModule;
      if (logFilterAction) params.action_type = logFilterAction;
      if (logFilterBranch) params.branch_id = logFilterBranch;
      if (logFilterSearch.trim()) params.search = logFilterSearch.trim();
      const res = await outletActivityApi.getLogs(params);
      if (res.success) setActivityLogs(res.data || []);
    } catch (err) {
      console.error('Error loading activity logs:', err);
    } finally {
      setActivityLogsLoading(false);
    }
  }, [logFilterModule, logFilterAction, logFilterBranch, logFilterSearch]);

  useEffect(() => {
    if (activeTab === 'logs') {
      fetchActivityLogs();
    }
  }, [activeTab, fetchActivityLogs]);

  // Handle Copy to WhatsApp
  const handleCopyWhatsApp = async () => {
    if (!summaryData?.whatsappText) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(summaryData.whatsappText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = summaryData.whatsappText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopySuccess(true);
      showToast('Laporan berhasil disalin! Silakan paste di WhatsApp.');
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopySuccess(false), 3000);
    } catch {
      alert('Gagal menyalin teks laporan ke clipboard.');
    }
  };

  // Change Date helper (+1 / -1 day)
  const shiftDate = (delta) => {
    const base = selectedDate ? new Date(selectedDate + 'T00:00:00') : new Date();
    const d = Number.isNaN(base.getTime()) ? new Date() : base;
    d.setDate(d.getDate() + delta);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setSelectedDate(`${year}-${month}-${day}`);
  };

  // Save Visit
  const handleSaveVisit = async (e) => {
    e.preventDefault();
    if (!visitForm.branch_id || !visitForm.visit_date) {
      alert('Pilih cabang outlet dan tanggal kunjungan terlebih dahulu.');
      return;
    }

    setVisitSubmitting(true);
    try {
      const formData = new FormData();
      Object.keys(visitForm).forEach(k => {
        formData.append(k, visitForm[k]);
      });
      visitFiles.forEach(file => {
        formData.append('photos', file);
      });

      if (editingVisit) {
        await outletActivityApi.updateVisit(editingVisit.id, formData);
        showToast('Data kunjungan berhasil diperbarui.');
      } else {
        await outletActivityApi.createVisit(formData);
        showToast('Kunjungan outlet berhasil dicatat.');
      }

      setShowVisitModal(false);
      setEditingVisit(null);
      setVisitFiles([]);
      if (activeTab === 'visits') fetchVisits();
      if (activeTab === 'summary') fetchSummary(selectedDate);
      if (activeTab === 'explorer') fetchBranchHistory(selectedBranchId);
    } catch (err) {
      alert(err.message || 'Gagal menyimpan kunjungan.');
    } finally {
      setVisitSubmitting(false);
    }
  };

  // Save Incident
  const handleSaveIncident = async (e) => {
    e.preventDefault();
    if (!incidentForm.branch_id || !incidentForm.title.trim() || !incidentForm.description.trim()) {
      alert('Mohon lengkapi cabang, judul kejadian, dan deskripsi kronologi.');
      return;
    }

    setIncidentSubmitting(true);
    try {
      const formData = new FormData();
      Object.keys(incidentForm).forEach(k => {
        formData.append(k, incidentForm[k]);
      });
      incidentFiles.forEach(file => {
        formData.append('photos', file);
      });

      if (editingIncident) {
        await outletActivityApi.updateIncident(editingIncident.id, formData);
        showToast('Kejadian berhasil diperbarui.');
      } else {
        await outletActivityApi.createIncident(formData);
        showToast('Kejadian outlet berhasil dicatat.');
      }

      setShowIncidentModal(false);
      setEditingIncident(null);
      setIncidentFiles([]);
      if (activeTab === 'incidents') fetchIncidents();
      if (activeTab === 'summary') fetchSummary(selectedDate);
      if (activeTab === 'explorer') fetchBranchHistory(selectedBranchId);
    } catch (err) {
      alert(err.message || 'Gagal mencatat kejadian.');
    } finally {
      setIncidentSubmitting(false);
    }
  };

  // Save Action Item
  const handleSaveAction = async (e) => {
    e.preventDefault();
    if (!actionForm.branch_id || !actionForm.task_description.trim()) {
      alert('Pilih cabang dan tulis deskripsi tindak lanjut.');
      return;
    }

    setActionSubmitting(true);
    try {
      await outletActivityApi.createActionItem(actionForm);
      showToast('Tindak lanjut (PR) berhasil ditambahkan.');
      setShowActionModal(false);
      setActionForm(prev => ({ ...prev, task_description: '', assigned_to: '' }));
      if (activeTab === 'actions') fetchActionItems();
      if (activeTab === 'summary') fetchSummary(selectedDate);
      if (activeTab === 'explorer') fetchBranchHistory(selectedBranchId);
    } catch (err) {
      alert(err.message || 'Gagal menambahkan PR.');
    } finally {
      setActionSubmitting(false);
    }
  };

  // Toggle Action Status
  const handleToggleActionStatus = async (item) => {
    const nextStatus = item.status === 'Done' ? 'Pending' : 'Done';
    try {
      await outletActivityApi.updateActionItem(item.id, { status: nextStatus });
      showToast(`Tugas ditandai: ${nextStatus === 'Done' ? 'Selesai ✅' : 'Tertunda ⏳'}`);
      if (activeTab === 'actions') fetchActionItems();
      if (activeTab === 'summary') fetchSummary(selectedDate);
      if (activeTab === 'explorer') fetchBranchHistory(selectedBranchId);
    } catch (err) {
      alert(err.message || 'Gagal mengubah status tugas.');
    }
  };

  // Toggle Incident Status
  const handleToggleIncidentStatus = async (item) => {
    const nextStatus = item.status === 'Resolved' ? 'Open' : 'Resolved';
    try {
      await outletActivityApi.updateIncident(item.id, { status: nextStatus });
      showToast(`Status insiden diubah: ${nextStatus === 'Resolved' ? 'Terselesaikan ✅' : 'Dibuka kembali 🚨'}`);
      if (activeTab === 'incidents') fetchIncidents();
      if (activeTab === 'summary') fetchSummary(selectedDate);
      if (activeTab === 'explorer') fetchBranchHistory(selectedBranchId);
    } catch (err) {
      alert(err.message || 'Gagal mengubah status insiden.');
    }
  };

  // Open Visit Detail Pop-up Modal (with linked Actions & Activity Logs)
  const openVisitDetail = async (visit) => {
    setShowVisitDetailModal(true);
    setVisitDetailLoading(true);
    setVisitDetailData({ ...visit, action_items: [], incidents: [], activity_logs: [] });
    setCompletingActionId(null);
    setCompleteByInput('');
    setCompleteNotesInput('');
    setQuickActionForm({ task_description: '', assigned_to: '', priority: 'Medium', due_date: '' });
    try {
      const res = await outletActivityApi.getVisitById(visit.id);
      if (res.success && res.data) {
        setVisitDetailData(res.data);
      }
    } catch (err) {
      console.error('Error loading visit detail:', err);
    } finally {
      setVisitDetailLoading(false);
    }
  };

  const handleAddQuickAction = async (e) => {
    e.preventDefault();
    if (!visitDetailData || !quickActionForm.task_description.trim()) return;
    setAddingQuickAction(true);
    try {
      const res = await outletActivityApi.createActionItem({
        branch_id: visitDetailData.branch_id,
        visit_id: visitDetailData.id,
        task_description: quickActionForm.task_description.trim(),
        assigned_to: quickActionForm.assigned_to.trim(),
        priority: quickActionForm.priority,
        due_date: quickActionForm.due_date || null,
      });
      if (res.success) {
        showToast('Action / Tindak lanjut berhasil ditambahkan.');
        setQuickActionForm({ task_description: '', assigned_to: '', priority: 'Medium', due_date: '' });
        await openVisitDetail(visitDetailData);
        fetchVisits();
      }
    } catch (err) {
      alert(err.message || 'Gagal menambah action.');
    } finally {
      setAddingQuickAction(false);
    }
  };

  const handleConfirmCompleteAction = async (item) => {
    try {
      const res = await outletActivityApi.updateActionItem(item.id, {
        status: 'Done',
        completed_by: completeByInput.trim() || undefined,
        completion_notes: completeNotesInput.trim() || undefined,
      });
      if (res.success) {
        showToast(res.message || 'Action ditandai selesai ✅');
        setCompletingActionId(null);
        setCompleteByInput('');
        setCompleteNotesInput('');
        if (visitDetailData) await openVisitDetail(visitDetailData);
        fetchVisits();
        if (activeTab === 'actions') fetchActionItems();
        if (activeTab === 'logs') fetchActivityLogs();
      }
    } catch (err) {
      alert(err.message || 'Gagal menyelesaikan action.');
    }
  };

  // Open Edit Visit Modal
  const openEditVisit = (v) => {
    setEditingVisit(v);
    setVisitForm({
      branch_id: String(v.branch_id),
      visit_date: v.visit_date,
      visit_time: v.visit_time || '',
      visitor_name: v.visitor_name,
      purpose: v.purpose,
      status: v.status || 'Completed',
      score_cleanliness: v.score_cleanliness ?? 90,
      score_security: v.score_security ?? 90,
      score_display: v.score_display ?? 90,
      score_sop: v.score_sop ?? 90,
      notes: v.notes || '',
      action_plan: v.action_plan || '',
      staff_present: v.staff_present || '',
      needs_action: Boolean(v.needs_action) || Number(v.action_total_count || 0) > 0,
      action_task: '',
      action_assigned_to: '',
      action_priority: 'Medium',
      action_due_date: '',
    });
    setVisitFiles([]);
    setShowVisitModal(true);
  };

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', paddingBottom: '60px' }}>
      {/* Toast Notification */}
      {toastMsg && createPortal(
        <div style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          zIndex: 3100,
          background: 'linear-gradient(135deg, #10b981, #059669)',
          color: '#fff',
          padding: '12px 20px',
          borderRadius: '10px',
          fontWeight: 600,
          boxShadow: '0 8px 24px rgba(16, 185, 129, 0.4)',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <span>✅</span>
          <span>{toastMsg}</span>
        </div>,
        document.body
      )}

      {/* Header Banner */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
        marginBottom: '20px'
      }}>
        <div>
          <h1 style={{
            fontSize: '24px',
            fontWeight: 800,
            margin: '0 0 4px',
            color: 'var(--text-primary)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px'
          }}>
            <span>🏢</span> Aktivitas GA & Audit Outlet
          </h1>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>
            Log kunjungan toko, audit kebersihan & keamanan, pencatatan insiden per cabang, dan laporan harian ke WhatsApp.
          </p>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              setEditingVisit(null);
              setVisitForm(getDefaultVisitForm());
              setVisitFiles([]);
              setShowVisitModal(true);
            }}
            style={{
              background: 'linear-gradient(135deg, var(--primary), #3b82f6)',
              color: '#fff',
              border: 'none',
              borderRadius: '10px',
              padding: '10px 16px',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 4px 12px rgba(59, 130, 246, 0.3)'
            }}
          >
            <span>➕</span> Catat Kunjungan
          </button>

          <button
            onClick={() => {
              setEditingIncident(null);
              setIncidentForm({
                branch_id: branches[0]?.id ? String(branches[0].id) : '',
                incident_date: getTodayStr(),
                category: 'Kerusakan Fasilitas',
                severity: 'Medium',
                title: '',
                description: '',
                action_taken: '',
                status: 'Open',
                reported_by: localStorage.getItem('auth_username') || 'Wisnu'
              });
              setIncidentFiles([]);
              setShowIncidentModal(true);
            }}
            style={{
              background: 'rgba(239, 68, 68, 0.15)',
              color: '#ef4444',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              borderRadius: '10px',
              padding: '10px 14px',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <span>🚨</span> Lapor Kejadian
          </button>
        </div>
      </div>

      {/* Tabs Navigation (Scrollable on Mobile) */}
      <div style={{
        display: 'flex',
        gap: '6px',
        overflowX: 'auto',
        paddingBottom: '6px',
        marginBottom: '20px',
        borderBottom: '1px solid var(--border-color)',
        scrollbarWidth: 'none'
      }}>
        {[
          { id: 'summary', label: '📊 Rangkuman & Kirim WA', count: null },
          { id: 'visits', label: '📝 Riwayat Kunjungan', count: visits.length },
          { id: 'incidents', label: '🚨 Log Kejadian Cabang', count: incidents.filter(i => i.status !== 'Resolved').length },
          { id: 'actions', label: '📌 Daftar PR & Tugas', count: actionItems.filter(a => a.status !== 'Done').length },
          { id: 'explorer', label: '🏢 Rekam Jejak per Cabang', count: null },
          { id: 'logs', label: '📜 Log Aktivitas User', count: null }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: '9px 16px',
              borderRadius: '10px',
              border: 'none',
              background: activeTab === tab.id ? 'var(--primary)' : 'transparent',
              color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)',
              fontWeight: activeTab === tab.id ? 700 : 500,
              fontSize: '13px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.2s',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <span>{tab.label}</span>
            {tab.count !== null && tab.count > 0 && (
              <span style={{
                background: activeTab === tab.id ? 'rgba(255,255,255,0.25)' : 'rgba(239, 68, 68, 0.2)',
                color: activeTab === tab.id ? '#fff' : '#ef4444',
                fontSize: '10px',
                padding: '1px 6px',
                borderRadius: '10px',
                fontWeight: 800
              }}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ─────────────────────────────────────────────────────────────
          TAB 1: RANGKUMAN HARIAN & COPY TO WA
      ─────────────────────────────────────────────────────────────── */}
      {activeTab === 'summary' && (
        <div>
          {/* Date Selector Bar */}
          <div className="card" style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '20px',
            padding: '14px 18px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                onClick={() => shiftDate(-1)}
                style={{
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  borderRadius: '8px',
                  padding: '6px 12px',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '12px'
                }}
              >
                ◀ Kemarin
              </button>

              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                style={{
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  borderRadius: '8px',
                  padding: '6px 12px',
                  fontSize: '13px',
                  fontWeight: 700
                }}
              />

              <button
                onClick={() => shiftDate(1)}
                style={{
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  borderRadius: '8px',
                  padding: '6px 12px',
                  cursor: 'pointer',
                  fontWeight: 600,
                  fontSize: '12px'
                }}
              >
                Besok ▶
              </button>

              {selectedDate !== getTodayStr() && (
                <button
                  onClick={() => setSelectedDate(getTodayStr())}
                  style={{
                    background: 'rgba(59, 130, 246, 0.15)',
                    border: '1px solid rgba(59, 130, 246, 0.4)',
                    color: 'var(--primary)',
                    borderRadius: '8px',
                    padding: '6px 10px',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: '12px'
                  }}
                >
                  Hari Ini
                </button>
              )}
            </div>

            {/* Copy WA Button Header */}
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={handleCopyWhatsApp}
                style={{
                  background: copySuccess ? '#059669' : 'linear-gradient(135deg, #10b981, #059669)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '10px 18px',
                  fontWeight: 800,
                  fontSize: '13px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                  transition: 'all 0.2s'
                }}
              >
                <span>{copySuccess ? '✅' : '📋'}</span>
                <span>{copySuccess ? 'Tersalin!' : 'Salin Laporan ke WA'}</span>
              </button>

              {summaryData?.whatsappText && (
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(summaryData.whatsappText)}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    background: 'rgba(16, 185, 129, 0.15)',
                    color: '#10b981',
                    border: '1px solid rgba(16, 185, 129, 0.4)',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    fontWeight: 700,
                    fontSize: '13px',
                    textDecoration: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <span>📲</span> Buka WA
                </a>
              )}
            </div>
          </div>

          {/* Metric Cards Row */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '14px',
            marginBottom: '20px'
          }}>
            <div className="card" style={{ padding: '16px', borderLeft: '4px solid #3b82f6' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>
                Cabang Dikunjungi
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: 'var(--text-primary)', margin: '6px 0 2px' }}>
                {summaryData?.metrics?.totalVisits || 0}
              </div>
              <div style={{ fontSize: '11px', color: '#3b82f6' }}>
                {summaryData?.metrics?.completedVisits || 0} Selesai • {summaryData?.metrics?.plannedVisits || 0} Rencana
              </div>
            </div>

            <div className="card" style={{ padding: '16px', borderLeft: '4px solid #10b981' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>
                Rata-rata Skor Audit
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#10b981', margin: '6px 0 2px' }}>
                {summaryData?.metrics?.avgScore ? `${summaryData.metrics.avgScore}/100` : '-'}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {summaryData?.metrics?.avgScore >= 85 ? '🌟 Kondisi Sangat Baik' : summaryData?.metrics?.avgScore >= 70 ? '⚠️ Butuh Perhatian' : 'Kunjungan Rutin'}
              </div>
            </div>

            <div className="card" style={{ padding: '16px', borderLeft: '4px solid #ef4444' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>
                Kejadian / Insiden
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: summaryData?.metrics?.totalIncidents > 0 ? '#ef4444' : 'var(--text-primary)', margin: '6px 0 2px' }}>
                {summaryData?.metrics?.totalIncidents || 0}
              </div>
              <div style={{ fontSize: '11px', color: summaryData?.metrics?.criticalIncidents > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                {summaryData?.metrics?.criticalIncidents > 0 ? `🚨 ${summaryData.metrics.criticalIncidents} Urgensi Tinggi` : 'Aman terkendali'}
              </div>
            </div>

            <div className="card" style={{ padding: '16px', borderLeft: '4px solid #f59e0b' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>
                PR & Tindak Lanjut Terbuka
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#f59e0b', margin: '6px 0 2px' }}>
                {summaryData?.metrics?.openActionItemsCount || 0}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Tugas perbaikan outlet
              </div>
            </div>
          </div>

          {/* WhatsApp Text Preview Box */}
          <div className="card" style={{ marginBottom: '24px' }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: '12px',
              marginBottom: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '18px' }}>💬</span>
                <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Preview Laporan Siap Kirim WhatsApp
                </span>
              </div>
              <button
                onClick={handleCopyWhatsApp}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  borderRadius: '6px',
                  padding: '4px 10px',
                  fontSize: '12px',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                {copySuccess ? '✅ Tersalin' : '📋 Salin Teks'}
              </button>
            </div>

            <div style={{
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              padding: '14px 16px',
              fontFamily: 'monospace',
              fontSize: '12px',
              lineHeight: '1.6',
              whiteSpace: 'pre-wrap',
              color: 'var(--text-primary)',
              maxHeight: '280px',
              overflowY: 'auto'
            }}>
              {summaryLoading ? 'Memuat laporan...' : (summaryData?.whatsappText || 'Belum ada data laporan.')}
            </div>
          </div>

          {/* Visits List on this date */}
          <div style={{ marginBottom: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '12px', color: 'var(--text-primary)' }}>
              Kunjungan Outlet ({summaryData?.visits?.length || 0})
            </h3>
            {summaryLoading ? (
              <div className="card" style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                Memuat data kunjungan...
              </div>
            ) : (!summaryData?.visits || summaryData.visits.length === 0) ? (
              <div className="card" style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
                Belum ada catatan kunjungan pada tanggal {summaryData?.formattedDate || selectedDate}.
                <div style={{ marginTop: '12px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingVisit(null);
                      setVisitForm(getDefaultVisitForm(selectedDate));
                      setVisitFiles([]);
                      setShowVisitModal(true);
                    }}
                    className="btn btn-primary"
                    style={{ fontSize: '12px' }}
                  >
                    + Catat Kunjungan Tanggal Ini
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {summaryData.visits.map(v => (
                  <div key={v.id} className="card" style={{ padding: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text-primary)' }}>
                            {v.branch_name} ({v.branch_code})
                          </span>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            background: v.status === 'Completed' ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                            color: v.status === 'Completed' ? 'var(--color-success)' : 'var(--color-warning)'
                          }}>
                            {v.status === 'Completed' ? 'Selesai' : 'Rencana'}
                          </span>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          🕒 {v.visit_time || 'Waktu tidak ditentukan'} • Petugas: <strong>{v.visitor_name}</strong> • Fokus: <em>{v.purpose}</em>
                        </div>
                      </div>

                      {v.overall_score > 0 && (
                        <div style={{
                          background: v.overall_score >= 85 ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                          border: `1px solid ${v.overall_score >= 85 ? 'var(--color-success)' : 'var(--color-warning)'}`,
                          color: v.overall_score >= 85 ? 'var(--color-success)' : 'var(--color-warning)',
                          fontWeight: 800,
                          fontSize: '14px',
                          padding: '4px 10px',
                          borderRadius: '8px'
                        }}>
                          Skor: {v.overall_score}/100
                        </div>
                      )}
                    </div>

                    {v.notes && (
                      <div style={{ marginTop: '10px', fontSize: '13px', color: 'var(--text-secondary)', background: 'var(--bg-secondary)', padding: '8px 12px', borderRadius: '8px' }}>
                        <strong>Catatan:</strong> {v.notes}
                      </div>
                    )}

                    {v.action_plan && (
                      <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--color-warning)' }}>
                        ↳ <strong>Rencana Tindak Lanjut:</strong> {v.action_plan}
                      </div>
                    )}

                    {/* Photos Preview if any */}
                    {v.photos && v.photos.length > 0 && (
                      <div style={{ marginTop: '10px', display: 'flex', gap: '8px', overflowX: 'auto' }}>
                        {v.photos.map((photo, pIdx) => (
                          <a
                            key={pIdx}
                            href={outletActivityApi.getPhotoUrl(photo)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <img
                              src={outletActivityApi.getPhotoUrl(photo)}
                              alt="Dokumentasi"
                              style={{ width: '60px', height: '60px', objectFit: 'cover', borderRadius: '6px', border: '1px solid var(--border-color)' }}
                            />
                          </a>
                        ))}
                      </div>
                    )}

                    <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => openEditVisit(v)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--primary)',
                          fontSize: '12px',
                          cursor: 'pointer',
                          fontWeight: 600
                        }}
                      >
                        ✏️ Edit Kunjungan
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          TAB 2: DAFTAR KUNJUNGAN (STORE VISITS)
      ─────────────────────────────────────────────────────────────── */}
      {activeTab === 'visits' && (
        <div>
          {/* Filter Bar */}
          <div className="card" style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            alignItems: 'center',
            marginBottom: '16px',
            padding: '12px 16px'
          }}>
            <select
              value={visitFilterBranch}
              onChange={(e) => setVisitFilterBranch(e.target.value)}
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '13px'
              }}
            >
              <option value="">Semua Cabang</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>

            <select
              value={visitFilterStatus}
              onChange={(e) => setVisitFilterStatus(e.target.value)}
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '13px'
              }}
            >
              <option value="">Semua Status</option>
              <option value="Completed">Selesai (Completed)</option>
              <option value="Planned">Rencana (Planned)</option>
            </select>

            <div style={{ marginLeft: 'auto' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Total: <strong>{visits.length}</strong> Kunjungan
              </span>
            </div>
          </div>

          {/* Visits Table / Mobile Cards */}
          {visitsLoading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>Memuat data kunjungan...</div>
          ) : visits.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              Tidak ada data kunjungan yang cocok dengan filter.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {visits.map(v => {
                const totalAct = Number(v.action_total_count || 0);
                const doneAct = Number(v.action_done_count || 0);
                const pendingAct = Number(v.action_pending_count || 0);
                const needsAct = Boolean(v.needs_action) || totalAct > 0;
                return (
                <div
                  key={v.id}
                  className="card"
                  onClick={() => openVisitDetail(v)}
                  style={{ padding: '16px', cursor: 'pointer', transition: 'border-color 0.15s ease' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text-primary)' }}>
                          {v.branch_name}
                        </span>
                        <code style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{v.branch_code}</code>
                        <span style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background: v.status === 'Completed' ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                          color: v.status === 'Completed' ? 'var(--color-success)' : 'var(--color-warning)'
                        }}>
                          {v.status === 'Completed' ? 'Selesai' : 'Rencana'}
                        </span>
                        {needsAct ? (
                          <span style={{
                            fontSize: '10.5px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            background: pendingAct > 0 || totalAct === 0 ? 'rgba(245,158,11,0.16)' : 'var(--color-success-bg)',
                            color: pendingAct > 0 || totalAct === 0 ? 'var(--color-warning)' : 'var(--color-success)',
                            border: `1px solid ${pendingAct > 0 || totalAct === 0 ? 'rgba(245,158,11,0.35)' : 'rgba(16,185,129,0.35)'}`,
                          }}>
                            {totalAct === 0
                              ? '⚡ Perlu Action'
                              : pendingAct > 0
                                ? `⚡ Perlu Action (${doneAct}/${totalAct} Selesai)`
                                : `✅ Action Selesai (${doneAct}/${totalAct})`}
                          </span>
                        ) : (
                          <span style={{
                            fontSize: '10.5px',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            background: 'var(--bg-secondary)',
                            color: 'var(--text-muted)',
                            border: '1px solid var(--border-color)',
                          }}>
                            📄 Laporan Saja
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        📅 <strong>{v.visit_date}</strong> {v.visit_time ? `(${v.visit_time} WIB)` : ''} • Petugas: <strong>{v.visitor_name}</strong>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--primary)', marginTop: '2px' }}>
                        🎯 Fokus: <strong>{v.purpose}</strong>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                      {v.overall_score > 0 && (
                        <div style={{
                          background: v.overall_score >= 85 ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                          border: `1px solid ${v.overall_score >= 85 ? 'var(--color-success)' : 'var(--color-warning)'}`,
                          color: v.overall_score >= 85 ? 'var(--color-success)' : 'var(--color-warning)',
                          fontWeight: 800,
                          fontSize: '14px',
                          padding: '4px 10px',
                          borderRadius: '8px'
                        }}>
                          {v.overall_score}/100
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => openVisitDetail(v)}
                        style={{
                          background: 'rgba(139, 92, 246, 0.14)',
                          border: '1px solid rgba(139, 92, 246, 0.35)',
                          color: 'var(--color-primary)',
                          borderRadius: '6px',
                          padding: '6px 10px',
                          cursor: 'pointer',
                          fontSize: '12px',
                          fontWeight: 700,
                        }}
                      >
                        👁️ Detail & Action
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditVisit(v)}
                        style={{
                          background: 'var(--bg-secondary)',
                          border: '1px solid var(--border-color)',
                          color: 'var(--text-primary)',
                          borderRadius: '6px',
                          padding: '6px 10px',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                      >
                        ✏️ Edit
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Hapus catatan kunjungan ke ${v.branch_name} pada ${v.visit_date}?`)) return;
                          try {
                            await outletActivityApi.deleteVisit(v.id);
                            showToast('Kunjungan berhasil dihapus.');
                            fetchVisits();
                          } catch (err) {
                            alert(err.message || 'Gagal menghapus catatan kunjungan.');
                          }
                        }}
                        style={{
                          background: 'var(--color-danger-bg)',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                          color: 'var(--color-danger)',
                          borderRadius: '6px',
                          padding: '6px 10px',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                      >
                        🗑️
                      </button>
                    </div>
                  </div>

                  {/* Sub Scores badges */}
                  {(v.score_cleanliness > 0 || v.score_security > 0 || v.score_display > 0 || v.score_sop > 0) && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
                      {v.score_cleanliness > 0 && (
                        <span style={{ fontSize: '11px', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: '4px', color: 'var(--text-secondary)' }}>
                          🧹 Kebersihan: <strong>{v.score_cleanliness}</strong>
                        </span>
                      )}
                      {v.score_security > 0 && (
                        <span style={{ fontSize: '11px', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: '4px', color: 'var(--text-secondary)' }}>
                          🔒 Keamanan: <strong>{v.score_security}</strong>
                        </span>
                      )}
                      {v.score_display > 0 && (
                        <span style={{ fontSize: '11px', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: '4px', color: 'var(--text-secondary)' }}>
                          🛍️ Display: <strong>{v.score_display}</strong>
                        </span>
                      )}
                      {v.score_sop > 0 && (
                        <span style={{ fontSize: '11px', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: '4px', color: 'var(--text-secondary)' }}>
                          👥 SOP: <strong>{v.score_sop}</strong>
                        </span>
                      )}
                    </div>
                  )}

                  {v.notes && (
                    <div style={{ marginTop: '10px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                      📝 {v.notes}
                    </div>
                  )}

                  {v.action_plan && (
                    <div style={{ marginTop: '4px', fontSize: '12px', color: 'var(--color-warning)' }}>
                      ↳ <strong>Rencana Lanjutan:</strong> {v.action_plan}
                    </div>
                  )}

                  {/* Photos */}
                  {v.photos && v.photos.length > 0 && (
                    <div style={{ marginTop: '10px', display: 'flex', gap: '8px', overflowX: 'auto' }} onClick={(e) => e.stopPropagation()}>
                      {v.photos.map((photo, pIdx) => (
                        <a
                          key={pIdx}
                          href={outletActivityApi.getPhotoUrl(photo)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <img
                            src={outletActivityApi.getPhotoUrl(photo)}
                            alt="Foto Visit"
                            style={{ width: '70px', height: '70px', objectFit: 'cover', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                          />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          TAB 3: LOG KEJADIAN CABANG (INCIDENTS PER OUTLET)
      ─────────────────────────────────────────────────────────────── */}
      {activeTab === 'incidents' && (
        <div>
          {/* Incident Filter Bar */}
          <div className="card" style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            alignItems: 'center',
            marginBottom: '16px',
            padding: '12px 16px'
          }}>
            <select
              value={incidentFilterBranch}
              onChange={(e) => setIncidentFilterBranch(e.target.value)}
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '13px'
              }}
            >
              <option value="">Semua Cabang</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>

            <select
              value={incidentFilterCategory}
              onChange={(e) => setIncidentFilterCategory(e.target.value)}
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '13px'
              }}
            >
              <option value="">Semua Kategori</option>
              {incidentCategoriesList.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={incidentFilterStatus}
              onChange={(e) => setIncidentFilterStatus(e.target.value)}
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '8px 12px',
                borderRadius: '8px',
                fontSize: '13px'
              }}
            >
              <option value="">Semua Status</option>
              <option value="Open">Belum Selesai (Open)</option>
              <option value="In Progress">Sedang Ditangani</option>
              <option value="Resolved">Selesai (Resolved)</option>
            </select>

            <div style={{ marginLeft: 'auto' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Total: <strong>{incidents.length}</strong> Kejadian
              </span>
            </div>
          </div>

          {incidentsLoading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>Memuat data kejadian...</div>
          ) : incidents.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              Tidak ada catatan kejadian yang cocok dengan filter.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {incidents.map(inc => (
                <div key={inc.id} className="card" style={{
                  padding: '16px',
                  borderLeft: `4px solid ${
                    inc.severity === 'Critical' ? '#ef4444' :
                    inc.severity === 'High' ? '#f97316' :
                    inc.severity === 'Medium' ? '#f59e0b' : '#3b82f6'
                  }`
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background: 'var(--color-info-bg)',
                          color: 'var(--color-info)'
                        }}>
                          {inc.branch_name}
                        </span>

                        <span style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background: 'var(--bg-secondary)',
                          color: 'var(--text-secondary)'
                        }}>
                          {inc.category}
                        </span>

                        <span style={{
                          fontSize: '10px',
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          textTransform: 'uppercase',
                          background:
                            inc.severity === 'Critical' ? 'var(--color-danger-bg)' :
                            inc.severity === 'High' ? 'rgba(249, 115, 22, 0.2)' :
                            inc.severity === 'Medium' ? 'var(--color-warning-bg)' : 'var(--color-info-bg)',
                          color:
                            inc.severity === 'Critical' ? 'var(--color-danger)' :
                            inc.severity === 'High' ? '#ea580c' :
                            inc.severity === 'Medium' ? 'var(--color-warning)' : 'var(--color-info)'
                        }}>
                          {inc.severity}
                        </span>

                        <span style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background:
                            inc.status === 'Resolved' ? 'var(--color-success-bg)' :
                            inc.status === 'In Progress' ? 'var(--color-warning-bg)' : 'var(--color-danger-bg)',
                          color:
                            inc.status === 'Resolved' ? 'var(--color-success)' :
                            inc.status === 'In Progress' ? 'var(--color-warning)' : 'var(--color-danger)'
                        }}>
                          {inc.status === 'Resolved' ? 'Terselesaikan' : inc.status === 'In Progress' ? 'Sedang Ditangani' : inc.status === 'Open' ? 'Belum Selesai' : inc.status}
                        </span>
                      </div>

                      <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '6px' }}>
                        {inc.title}
                      </div>

                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        📅 Tanggal: {inc.incident_date} • Pelapor: <strong>{inc.reported_by}</strong>
                        {inc.linked_employee_name && ` • Terkait Karyawan: ${inc.linked_employee_name}`}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => handleToggleIncidentStatus(inc)}
                        style={{
                          background: inc.status === 'Resolved' ? 'var(--color-danger-bg)' : 'var(--color-success-bg)',
                          color: inc.status === 'Resolved' ? 'var(--color-danger)' : 'var(--color-success)',
                          border: `1px solid ${inc.status === 'Resolved' ? 'rgba(239,68,68,0.3)' : 'rgba(16, 185, 129, 0.4)'}`,
                          borderRadius: '6px',
                          padding: '6px 12px',
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: '12px'
                        }}
                      >
                        {inc.status === 'Resolved' ? 'Buka Kembali' : '✓ Tandai Selesai'}
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Hapus catatan kejadian "${inc.title}"?`)) return;
                          try {
                            await outletActivityApi.deleteIncident(inc.id);
                            showToast('Kejadian berhasil dihapus.');
                            fetchIncidents();
                          } catch (err) {
                            alert(err.message || 'Gagal menghapus kejadian.');
                          }
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-muted)',
                          fontSize: '14px',
                          cursor: 'pointer'
                        }}
                      >
                        🗑️
                      </button>
                    </div>
                  </div>

                  {/* Description */}
                  <div style={{
                    marginTop: '10px',
                    fontSize: '13px',
                    color: 'var(--text-secondary)',
                    background: 'var(--bg-secondary)',
                    padding: '10px 14px',
                    borderRadius: '8px',
                    lineHeight: '1.5'
                  }}>
                    {inc.description}
                  </div>

                  {inc.action_taken && (
                    <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--color-success)' }}>
                      ↳ <strong>Tindakan yang Sudah Diambil:</strong> {inc.action_taken}
                    </div>
                  )}

                  {/* Photos */}
                  {inc.photos && inc.photos.length > 0 && (
                    <div style={{ marginTop: '10px', display: 'flex', gap: '8px', overflowX: 'auto' }}>
                      {inc.photos.map((photo, pIdx) => (
                        <a
                          key={pIdx}
                          href={outletActivityApi.getPhotoUrl(photo)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <img
                            src={outletActivityApi.getPhotoUrl(photo)}
                            alt="Foto Kejadian"
                            style={{ width: '70px', height: '70px', objectFit: 'cover', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                          />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          TAB 4: DAFTAR PR & ACTION ITEMS
      ─────────────────────────────────────────────────────────────── */}
      {activeTab === 'actions' && (
        <div>
          <div className="card" style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '16px',
            padding: '12px 16px'
          }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <select
                value={actionFilterStatus}
                onChange={(e) => setActionFilterStatus(e.target.value)}
                style={{
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-primary)',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  fontSize: '13px'
                }}
              >
                <option value="">Semua Status</option>
                <option value="Pending">Tertunda (Pending)</option>
                <option value="Done">Selesai (Done)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowActionModal(true)}
              style={{
                background: 'var(--primary)',
                color: '#fff',
                border: 'none',
                borderRadius: '8px',
                padding: '8px 14px',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer'
              }}
            >
              + Buat Tugas / PR Baru
            </button>
          </div>

          {actionLoading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>Memuat daftar PR...</div>
          ) : actionItems.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              Tidak ada PR atau tindak lanjut perbaikan yang terbuka.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {actionItems.map(item => (
                <div key={item.id} className="card" style={{
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  opacity: item.status === 'Done' ? 0.65 : 1
                }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flexGrow: 1 }}>
                    <input
                      type="checkbox"
                      checked={item.status === 'Done'}
                      onChange={() => handleToggleActionStatus(item)}
                      style={{ width: '18px', height: '18px', marginTop: '3px', cursor: 'pointer' }}
                    />

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-info)', background: 'var(--color-info-bg)', padding: '2px 6px', borderRadius: '4px' }}>
                          {item.branch_name}
                        </span>
                        <span style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '4px',
                          background: item.priority === 'High' ? 'var(--color-danger-bg)' : 'var(--color-warning-bg)',
                          color: item.priority === 'High' ? 'var(--color-danger)' : 'var(--color-warning)'
                        }}>
                          {item.priority}
                        </span>
                      </div>

                      <div style={{
                        fontSize: '14px',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        marginTop: '4px',
                        textDecoration: item.status === 'Done' ? 'line-through' : 'none'
                      }}>
                        {item.task_description}
                      </div>

                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        PIC: <strong>{item.assigned_to || 'Tidak ada'}</strong> • Target: <strong>{item.due_date || 'Fleksibel'}</strong>
                      </div>
                      {item.status === 'Done' && item.completed_by && (
                        <div style={{ fontSize: '11.5px', color: 'var(--color-success)', marginTop: '3px', fontWeight: 600 }}>
                          ✅ Diselesaikan oleh: <strong>{item.completed_by}</strong>
                          {item.completed_at ? ` · ${new Date(item.completed_at).toLocaleString('id-ID')}` : ''}
                          {item.completion_notes ? ` — "${item.completion_notes}"` : ''}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Hapus tugas tindak lanjut ini?')) return;
                      try {
                        await outletActivityApi.deleteActionItem(item.id);
                        showToast('Tugas dihapus.');
                        fetchActionItems();
                      } catch (err) {
                        alert(err.message || 'Gagal menghapus tugas.');
                      }
                    }}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                  >
                    🗑️
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          TAB 5: REKAM JEJAK OUTLET (STORE EXPLORER)
      ─────────────────────────────────────────────────────────────── */}
      {activeTab === 'explorer' && (
        <div>
          {/* Branch Selector */}
          <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
              PILIH CABANG OUTLET UNTUK DILIHAT REKAM JEJAKNYA:
            </label>
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              style={{
                width: '100%',
                maxWidth: '400px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                padding: '10px 14px',
                borderRadius: '8px',
                fontSize: '14px',
                fontWeight: 700
              }}
            >
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name} ({b.code}) - {b.city || 'Kota'}</option>
              ))}
            </select>
          </div>

          {historyLoading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>Memuat rekam jejak cabang...</div>
          ) : branchHistory ? (
            <div>
              {/* Branch Stats Banner */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px',
                marginBottom: '20px'
              }}>
                <div className="card" style={{ padding: '14px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>TOTAL KUNJUNGAN</div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '4px' }}>
                    {branchHistory.stats?.totalVisits || 0} Kali
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    Terakhir: {branchHistory.stats?.lastVisitDate || 'Belum pernah'}
                  </div>
                </div>

                <div className="card" style={{ padding: '14px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>RATA-RATA SKOR AUDIT</div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-success)', marginTop: '4px' }}>
                    {(branchHistory.stats?.avgScore || 0) > 0 ? `${branchHistory.stats.avgScore}/100` : '-'}
                  </div>
                </div>

                <div className="card" style={{ padding: '14px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>INSIDEN BELUM SELESAI</div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: (branchHistory.stats?.openIncidents || 0) > 0 ? 'var(--color-danger)' : 'var(--color-success)', marginTop: '4px' }}>
                    {branchHistory.stats?.openIncidents || 0} Kejadian
                  </div>
                </div>

                <div className="card" style={{ padding: '14px' }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>PR / PERBAIKAN PENDING</div>
                  <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--color-warning)', marginTop: '4px' }}>
                    {branchHistory.stats?.pendingActions || 0} Tugas
                  </div>
                </div>
              </div>

              {/* Action Items at this branch */}
              <div className="card" style={{ marginBottom: '20px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, marginBottom: '14px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>📌</span> Daftar PR & Tindak Lanjut Cabang Ini ({branchHistory.action_items?.length || 0})
                </h3>
                {(!branchHistory.action_items || branchHistory.action_items.length === 0) ? (
                  <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '10px 0' }}>
                    Tidak ada daftar PR atau tindak lanjut untuk cabang ini.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {branchHistory.action_items.map(item => (
                      <div key={item.id} style={{
                        background: 'var(--bg-secondary)',
                        padding: '12px 14px',
                        borderRadius: '8px',
                        borderLeft: `3px solid ${item.status === 'Done' ? '#10b981' : '#f59e0b'}`
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-primary)', textDecoration: item.status === 'Done' ? 'line-through' : 'none' }}>
                            {item.task_description}
                          </span>
                          <span style={{ fontSize: '11px', fontWeight: 700, color: item.status === 'Done' ? 'var(--color-success)' : 'var(--color-warning)' }}>
                            {item.status === 'Done' ? 'Selesai' : `Pending (${item.priority || 'Medium'})`}
                          </span>
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          PIC: <strong>{item.assigned_to || 'Tidak ada'}</strong> • Target: <strong>{item.due_date || 'Fleksibel'}</strong>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Incidents at this branch */}
              <div className="card" style={{ marginBottom: '20px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, marginBottom: '14px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>🚨</span> Riwayat Insiden & Kejadian di Cabang Ini ({branchHistory.incidents?.length || 0})
                </h3>
                {(!branchHistory.incidents || branchHistory.incidents.length === 0) ? (
                  <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '10px 0' }}>
                    Tidak ada catatan insiden di cabang ini.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {branchHistory.incidents.map(inc => (
                      <div key={inc.id} style={{
                        background: 'var(--bg-secondary)',
                        padding: '12px 14px',
                        borderRadius: '8px',
                        borderLeft: `3px solid ${inc.status === 'Resolved' ? '#10b981' : '#ef4444'}`
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div>
                            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>{inc.incident_date}</span> • <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{inc.title}</span>
                          </div>
                          <span style={{ fontSize: '11px', fontWeight: 700, color: inc.status === 'Resolved' ? 'var(--color-success)' : inc.status === 'In Progress' ? 'var(--color-warning)' : 'var(--color-danger)' }}>
                            {inc.status === 'Resolved' ? 'Terselesaikan' : inc.status === 'In Progress' ? 'Sedang Ditangani' : inc.status}
                          </span>
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                          {inc.description}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Visits history at this branch */}
              <div className="card">
                <h3 style={{ fontSize: '15px', fontWeight: 800, marginBottom: '14px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>📝</span> Riwayat Kunjungan di Cabang Ini ({branchHistory.visits?.length || 0})
                </h3>
                {(!branchHistory.visits || branchHistory.visits.length === 0) ? (
                  <div style={{ fontSize: '13px', color: 'var(--text-muted)', padding: '10px 0' }}>
                    Belum ada riwayat kunjungan di cabang ini.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {branchHistory.visits.map(v => (
                      <div key={v.id} style={{ background: 'var(--bg-secondary)', padding: '12px 14px', borderRadius: '8px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div>
                            <strong>{v.visit_date}</strong> {v.visit_time ? `(${v.visit_time})` : ''} • Petugas: {v.visitor_name} • <em>{v.purpose}</em>
                          </div>
                          {v.overall_score > 0 && (
                            <span style={{ fontWeight: 800, color: 'var(--color-success)', fontSize: '13px' }}>
                              Skor: {v.overall_score}/100
                            </span>
                          )}
                        </div>
                        {v.notes && (
                          <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                            Catatan: {v.notes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          TAB 6: LOG AKTIVITAS USER (INVENTARIS, KUNJUNGAN, KEJADIAN, PR)
      ─────────────────────────────────────────────────────────────── */}
      {activeTab === 'logs' && (
        <div>
          <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '16px', padding: '12px 16px' }}>
            <select
              value={logFilterModule}
              onChange={(e) => setLogFilterModule(e.target.value)}
              style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', padding: '8px 12px', borderRadius: '8px', fontSize: '13px' }}
            >
              <option value="">Semua Modul</option>
              <option value="asset">📦 Inventaris / Aset</option>
              <option value="visit">📝 Kunjungan Outlet</option>
              <option value="incident">🚨 Kejadian / Insiden</option>
              <option value="action_item">📌 PR / Tindak Lanjut</option>
            </select>

            <select
              value={logFilterAction}
              onChange={(e) => setLogFilterAction(e.target.value)}
              style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', padding: '8px 12px', borderRadius: '8px', fontSize: '13px' }}
            >
              <option value="">Semua Jenis Aksi</option>
              <option value="Penambahan">Penambahan</option>
              <option value="Edit Aset">Edit Aset</option>
              <option value="Edit">Edit Aktivitas</option>
              <option value="Mutasi Cabang">Mutasi Cabang</option>
              <option value="Perbaikan/Servis">Perbaikan / Servis</option>
              <option value="Penggantian">Penggantian Aset</option>
              <option value="Update Status">Update Status</option>
              <option value="Penghapusan">Penghapusan</option>
            </select>

            <select
              value={logFilterBranch}
              onChange={(e) => setLogFilterBranch(e.target.value)}
              style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', padding: '8px 12px', borderRadius: '8px', fontSize: '13px' }}
            >
              <option value="">Semua Cabang</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>

            <input
              type="text"
              value={logFilterSearch}
              onChange={(e) => setLogFilterSearch(e.target.value)}
              placeholder="Cari petugas, nama item, kode, atau perubahan..."
              style={{ flex: 1, minWidth: '200px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', padding: '8px 12px', borderRadius: '8px', fontSize: '13px' }}
            />

            <button
              type="button"
              onClick={fetchActivityLogs}
              style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' }}
            >
              🔄 Muat Ulang
            </button>

            <div style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--text-muted)' }}>
              Total: <strong>{activityLogs.length}</strong> Log
            </div>
          </div>

          {activityLogsLoading ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>Memuat log aktivitas user...</div>
          ) : activityLogs.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              Belum ada log aktivitas yang cocok dengan filter.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {activityLogs.map(log => {
                const modLabel =
                  log.module === 'asset' ? '📦 Inventaris' :
                  log.module === 'visit' ? '📝 Kunjungan' :
                  log.module === 'incident' ? '🚨 Kejadian' : '📌 PR / Tugas';
                const accent =
                  log.action_type === 'Penghapusan' ? '#ef4444' :
                  log.action_type === 'Penambahan' ? '#10b981' :
                  log.action_type === 'Mutasi Cabang' ? '#3b82f6' :
                  log.action_type === 'Penggantian' ? '#f59e0b' :
                  log.action_type === 'Edit Aset' || log.action_type === 'Edit' ? '#06b6d4' : '#8b5cf6';
                return (
                  <div key={log.id} className="card" style={{ padding: '13px 16px', borderLeft: `4px solid ${accent}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: 'var(--bg-secondary)', color: 'var(--text-secondary)', border: '1px solid var(--border-color)' }}>
                          {modLabel}
                        </span>
                        <span style={{ fontSize: '11px', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', background: `${accent}22`, color: accent }}>
                          {log.action_type}
                        </span>
                        <strong style={{ fontSize: '13px', color: 'var(--text-primary)' }}>
                          {log.entity_title || '-'}{log.entity_code ? ` (${log.entity_code})` : ''}
                        </strong>
                        {log.branch_name && (
                          <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>· 🏢 {log.branch_name}</span>
                        )}
                      </div>
                      <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        🕒 {log.created_at ? new Date(log.created_at).toLocaleString('id-ID') : '-'}
                      </span>
                    </div>

                    {log.summary && (
                      <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '6px', lineHeight: 1.5 }}>
                        {log.summary}
                      </div>
                    )}

                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '5px' }}>
                      👤 Dilakukan oleh: <strong style={{ color: 'var(--text-primary)' }}>{log.performed_by}</strong>
                      {log.performed_role ? ` (${log.performed_role})` : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: FORM CATAT KUNJUNGAN (STORE VISIT MODAL)
      ─────────────────────────────────────────────────────────────── */}
      {showVisitModal && createPortal(
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 3000,
            padding: '16px',
            overscrollBehavior: 'contain'
          }}
          onClick={() => !visitSubmitting && setShowVisitModal(false)}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '680px',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'var(--bg-surface-opaque)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                {editingVisit ? '✏️ Edit Catatan Kunjungan' : '➕ Catat Kunjungan Outlet Baru'}
              </h2>
              <button
                type="button"
                disabled={visitSubmitting}
                onClick={() => setShowVisitModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveVisit}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                    Cabang Outlet *
                  </label>
                  <select
                    value={visitForm.branch_id}
                    onChange={(e) => setVisitForm({ ...visitForm, branch_id: e.target.value })}
                    required
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)'
                    }}
                  >
                    <option value="">-- Pilih Cabang --</option>
                    {branches.map(b => (
                      <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                    Status Kunjungan
                  </label>
                  <select
                    value={visitForm.status}
                    onChange={(e) => setVisitForm({ ...visitForm, status: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)'
                    }}
                  >
                    <option value="Completed">Selesai (Sudah Dilakukan)</option>
                    <option value="Planned">Rencana (Jadwal Kunjungan)</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                    Tanggal *
                  </label>
                  <input
                    type="date"
                    value={visitForm.visit_date}
                    onChange={(e) => setVisitForm({ ...visitForm, visit_date: e.target.value })}
                    required
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                    Jam Kunjungan
                  </label>
                  <input
                    type="time"
                    value={visitForm.visit_time}
                    onChange={(e) => setVisitForm({ ...visitForm, visit_time: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                    Nama Petugas (Visitor)
                  </label>
                  <input
                    type="text"
                    value={visitForm.visitor_name}
                    onChange={(e) => setVisitForm({ ...visitForm, visitor_name: e.target.value })}
                    required
                    placeholder="Wisnu"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Tujuan / Fokus Kunjungan *
                </label>
                <select
                  value={visitForm.purpose}
                  onChange={(e) => setVisitForm({ ...visitForm, purpose: e.target.value })}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    marginBottom: '6px'
                  }}
                >
                  {withCurrentOption(visitPurposesList, visitForm.purpose).map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              {/* Audit Checklist Scoring Box */}
              <div style={{
                background: 'rgba(59, 130, 246, 0.06)',
                border: '1px solid rgba(59, 130, 246, 0.2)',
                borderRadius: '10px',
                padding: '14px',
                marginBottom: '14px'
              }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--primary)', marginBottom: '8px' }}>
                  📊 Skor Penilaian Audit (0 - 100)
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'block' }}>🧹 Kebersihan & 5R</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={visitForm.score_cleanliness}
                      onChange={(e) => setVisitForm({ ...visitForm, score_cleanliness: e.target.value })}
                      style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'block' }}>🔒 Keamanan & Aset</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={visitForm.score_security}
                      onChange={(e) => setVisitForm({ ...visitForm, score_security: e.target.value })}
                      style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'block' }}>🛍️ Display & Produk</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={visitForm.score_display}
                      onChange={(e) => setVisitForm({ ...visitForm, score_display: e.target.value })}
                      style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'block' }}>👥 Kepatuhan SOP</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={visitForm.score_sop}
                      onChange={(e) => setVisitForm({ ...visitForm, score_sop: e.target.value })}
                      style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                    />
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Karyawan yang Bertugas saat Visit
                </label>
                <input
                  type="text"
                  value={visitForm.staff_present}
                  onChange={(e) => setVisitForm({ ...visitForm, staff_present: e.target.value })}
                  placeholder="Contoh: Siti (Kasir Pagi), Rian (Shift Siang)"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)'
                  }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Catatan / Temuan Lapangan
                </label>
                <textarea
                  rows="3"
                  value={visitForm.notes}
                  onChange={(e) => setVisitForm({ ...visitForm, notes: e.target.value })}
                  placeholder="Ceritakan kondisi outlet, temuan sampah, lampu, barang habis, atau interaksi kasir..."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* Pilihan Tipe Kunjungan: Laporan Saja vs Perlu Action */}
              <div style={{ marginBottom: '14px', padding: '12px', borderRadius: '10px', background: 'var(--bg-hover)', border: '1px solid var(--border-color)' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
                  Tipe Tindak Lanjut Kunjungan *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setVisitForm({ ...visitForm, needs_action: false })}
                    style={{
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: !visitForm.needs_action ? '1.5px solid var(--primary)' : '1px solid var(--border-color)',
                      background: !visitForm.needs_action ? 'rgba(139,92,246,0.14)' : 'var(--bg-surface)',
                      color: !visitForm.needs_action ? 'var(--color-primary)' : 'var(--text-secondary)',
                      fontWeight: 700,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    📄 Laporan Saja
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisitForm({ ...visitForm, needs_action: true })}
                    style={{
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: visitForm.needs_action ? '1.5px solid #f59e0b' : '1px solid var(--border-color)',
                      background: visitForm.needs_action ? 'rgba(245,158,11,0.16)' : 'var(--bg-surface)',
                      color: visitForm.needs_action ? 'var(--color-warning)' : 'var(--text-secondary)',
                      fontWeight: 700,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    ⚡ Perlu Action / Tindak Lanjut
                  </button>
                </div>

                {visitForm.needs_action && !editingVisit && (
                  <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px dashed var(--border-color)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                        Deskripsi Action yang Harus Dikerjakan *
                      </label>
                      <input
                        type="text"
                        required={visitForm.needs_action}
                        value={visitForm.action_task}
                        onChange={(e) => setVisitForm({ ...visitForm, action_task: e.target.value, action_plan: e.target.value })}
                        placeholder="Contoh: Tambal lubang depan outlet / ganti banner rusak"
                        style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '13px', boxSizing: 'border-box' }}
                      />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px' }}>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Ditugaskan ke (PIC)</label>
                        <input
                          type="text"
                          value={visitForm.action_assigned_to}
                          onChange={(e) => setVisitForm({ ...visitForm, action_assigned_to: e.target.value })}
                          placeholder="Contoh: Tim GA / Teknisi"
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '12.5px', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Prioritas</label>
                        <select
                          value={visitForm.action_priority}
                          onChange={(e) => setVisitForm({ ...visitForm, action_priority: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '12.5px', boxSizing: 'border-box' }}
                        >
                          <option value="High">High (Segera)</option>
                          <option value="Medium">Medium</option>
                          <option value="Low">Low</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Target Selesai</label>
                        <input
                          type="date"
                          value={visitForm.action_due_date}
                          onChange={(e) => setVisitForm({ ...visitForm, action_due_date: e.target.value })}
                          style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontSize: '12.5px', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Rencana Tindak Lanjut (Action Plan)
                </label>
                <input
                  type="text"
                  value={visitForm.action_plan}
                  onChange={(e) => setVisitForm({ ...visitForm, action_plan: e.target.value })}
                  placeholder="Contoh: Tukang listrik datang besok jam 10, restock kartu perdana"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)'
                  }}
                />
              </div>

              {/* Upload Foto Dokumentasi (Camera / Gallery) */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  📸 Upload Foto Dokumentasi Lapangan (Maks. 5 Foto)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) {
                      setVisitFiles(Array.from(e.target.files));
                    }
                    e.target.value = '';
                  }}
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: '8px',
                    background: 'var(--bg-secondary)',
                    border: '1px dashed var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: '12px'
                  }}
                />
                {visitFiles.length > 0 && (
                  <div style={{ fontSize: '11px', color: 'var(--color-success)', marginTop: '4px' }}>
                    ✓ {visitFiles.length} foto dipilih untuk diunggah.
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  disabled={visitSubmitting}
                  onClick={() => setShowVisitModal(false)}
                  style={{
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-primary)',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: 600
                  }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={visitSubmitting}
                  style={{
                    background: 'var(--primary)',
                    border: 'none',
                    color: '#fff',
                    padding: '8px 20px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: 700
                  }}
                >
                  {visitSubmitting ? 'Menyimpan...' : 'Simpan Kunjungan'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: FORM LAPOR KEJADIAN / INSIDEN
      ─────────────────────────────────────────────────────────────── */}
      {showIncidentModal && createPortal(
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 3000,
            padding: '16px',
            overscrollBehavior: 'contain'
          }}
          onClick={() => !incidentSubmitting && setShowIncidentModal(false)}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '560px',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'var(--bg-surface-opaque)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--color-danger)' }}>
                🚨 Lapor Kejadian / Insiden di Outlet
              </h2>
              <button
                type="button"
                disabled={incidentSubmitting}
                onClick={() => setShowIncidentModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveIncident}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Cabang Outlet *
                </label>
                <select
                  value={incidentForm.branch_id}
                  onChange={(e) => setIncidentForm({ ...incidentForm, branch_id: e.target.value })}
                  required
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                >
                  <option value="">-- Pilih Cabang --</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px', marginBottom: '12px' }}>
                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Tanggal</label>
                  <input
                    type="date"
                    value={incidentForm.incident_date}
                    onChange={(e) => setIncidentForm({ ...incidentForm, incident_date: e.target.value })}
                    required
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Kategori</label>
                  <select
                    value={incidentForm.category}
                    onChange={(e) => setIncidentForm({ ...incidentForm, category: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                  >
                    {withCurrentOption(incidentCategoriesList, incidentForm.category).map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Tingkat Urgensi</label>
                  <select
                    value={incidentForm.severity}
                    onChange={(e) => setIncidentForm({ ...incidentForm, severity: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                  >
                    <option value="Low">Low (Rendah)</option>
                    <option value="Medium">Medium (Sedang)</option>
                    <option value="High">High (Tinggi)</option>
                    <option value="Critical">Critical (Darurat)</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Judul Kejadian *
                </label>
                <input
                  type="text"
                  value={incidentForm.title}
                  onChange={(e) => setIncidentForm({ ...incidentForm, title: e.target.value })}
                  placeholder="Contoh: AC Mati, Lampu Plang Rusak, Kasir Selisih Setoran"
                  required
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Kronologi / Deskripsi Kejadian *
                </label>
                <textarea
                  rows="3"
                  value={incidentForm.description}
                  onChange={(e) => setIncidentForm({ ...incidentForm, description: e.target.value })}
                  placeholder="Ceritakan kejadiannya secara jelas agar selalu diingat..."
                  required
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Tindakan yang Sudah Diambil
                </label>
                <input
                  type="text"
                  value={incidentForm.action_taken}
                  onChange={(e) => setIncidentForm({ ...incidentForm, action_taken: e.target.value })}
                  placeholder="Contoh: Sudah ditegur dan dicatat, sudah dipanggil teknisi"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                />
              </div>

              {/* Upload Foto Bukti Kejadian */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  📸 Foto Bukti Kejadian (Kamera / Galeri)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) {
                      setIncidentFiles(Array.from(e.target.files));
                    }
                    e.target.value = '';
                  }}
                  style={{
                    width: '100%',
                    padding: '8px',
                    borderRadius: '8px',
                    background: 'var(--bg-secondary)',
                    border: '1px dashed var(--border-color)',
                    color: 'var(--text-primary)',
                    fontSize: '12px'
                  }}
                />
                {incidentFiles.length > 0 && (
                  <div style={{ fontSize: '11px', color: 'var(--color-success)', marginTop: '4px' }}>
                    ✓ {incidentFiles.length} foto bukti siap diunggah.
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  disabled={incidentSubmitting}
                  onClick={() => setShowIncidentModal(false)}
                  style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={incidentSubmitting}
                  style={{ background: '#ef4444', border: 'none', color: '#fff', padding: '8px 20px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                >
                  {incidentSubmitting ? 'Menyimpan...' : 'Simpan Kejadian'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: FORM BUAT PR / TINDAK LANJUT
      ─────────────────────────────────────────────────────────────── */}
      {showActionModal && createPortal(
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 3000,
            padding: '16px',
            overscrollBehavior: 'contain'
          }}
          onClick={() => !actionSubmitting && setShowActionModal(false)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: '480px', maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-surface-opaque)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                📌 Tambah PR / Tugas Tindak Lanjut
              </h2>
              <button
                type="button"
                disabled={actionSubmitting}
                onClick={() => setShowActionModal(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '18px', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAction}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Cabang Outlet *
                </label>
                <select
                  value={actionForm.branch_id}
                  onChange={(e) => setActionForm({ ...actionForm, branch_id: e.target.value })}
                  required
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                >
                  <option value="">-- Pilih Cabang --</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Deskripsi Tugas / PR *
                </label>
                <input
                  type="text"
                  value={actionForm.task_description}
                  onChange={(e) => setActionForm({ ...actionForm, task_description: e.target.value })}
                  placeholder="Contoh: Ganti lampu neon sign, bersihkan debu etalase"
                  required
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>PIC / Ditugaskan ke</label>
                  <input
                    type="text"
                    value={actionForm.assigned_to}
                    onChange={(e) => setActionForm({ ...actionForm, assigned_to: e.target.value })}
                    placeholder="Contoh: Pak Joko / Kasir"
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Target Selesai</label>
                  <input
                    type="date"
                    value={actionForm.due_date}
                    onChange={(e) => setActionForm({ ...actionForm, due_date: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Prioritas</label>
                  <select
                    value={actionForm.priority}
                    onChange={(e) => setActionForm({ ...actionForm, priority: e.target.value })}
                    style={{ width: '100%', padding: '8px', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  disabled={actionSubmitting}
                  onClick={() => setShowActionModal(false)}
                  style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer' }}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={actionSubmitting}
                  style={{ background: 'var(--primary)', border: 'none', color: '#fff', padding: '8px 20px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                >
                  {actionSubmitting ? 'Menyimpan...' : 'Simpan PR'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: POP-UP DETAIL KARTU KUNJUNGAN + ACTION + LOG AKTIVITAS
      ─────────────────────────────────────────────────────────────── */}
      {showVisitDetailModal && visitDetailData && createPortal(
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center',
            alignItems: 'center', zIndex: 3050, padding: '16px', overscrollBehavior: 'contain'
          }}
          onClick={() => setShowVisitDetailModal(false)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-surface-opaque)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '14px', paddingBottom: '12px', borderBottom: '1px solid var(--border-color)' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--text-primary)' }}>
                    🏢 {visitDetailData.branch_name}
                  </h2>
                  <code style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{visitDetailData.branch_code}</code>
                  <span style={{
                    fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '6px',
                    background: visitDetailData.needs_action ? 'rgba(245,158,11,0.16)' : 'var(--bg-secondary)',
                    color: visitDetailData.needs_action ? 'var(--color-warning)' : 'var(--text-muted)',
                  }}>
                    {visitDetailData.needs_action ? '⚡ Perlu Action' : '📄 Laporan Saja'}
                  </span>
                </div>
                <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  📅 <strong>{visitDetailData.visit_date}</strong> {visitDetailData.visit_time ? `(${visitDetailData.visit_time} WIB)` : ''} · Petugas: <strong>{visitDetailData.visitor_name}</strong>
                </div>
                <div style={{ fontSize: '12.5px', color: 'var(--primary)', marginTop: '2px' }}>
                  🎯 Fokus: <strong>{visitDetailData.purpose}</strong>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {visitDetailData.overall_score > 0 && (
                  <div style={{
                    background: visitDetailData.overall_score >= 85 ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                    border: `1px solid ${visitDetailData.overall_score >= 85 ? 'var(--color-success)' : 'var(--color-warning)'}`,
                    color: visitDetailData.overall_score >= 85 ? 'var(--color-success)' : 'var(--color-warning)',
                    fontWeight: 800, fontSize: '14px', padding: '5px 11px', borderRadius: '8px',
                  }}>
                    {visitDetailData.overall_score}/100
                  </div>
                )}
                <button type="button" onClick={() => setShowVisitDetailModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '20px', cursor: 'pointer' }}>✕</button>
              </div>
            </div>

            {visitDetailLoading ? (
              <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>Memuat detail kunjungan & log...</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Skor Audit */}
                {(visitDetailData.score_cleanliness > 0 || visitDetailData.score_security > 0 || visitDetailData.score_display > 0 || visitDetailData.score_sop > 0) && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '8px' }}>
                    {[
                      { label: '🧹 Kebersihan', val: visitDetailData.score_cleanliness },
                      { label: '🔒 Keamanan', val: visitDetailData.score_security },
                      { label: '🛍️ Display', val: visitDetailData.score_display },
                      { label: '👥 SOP', val: visitDetailData.score_sop },
                    ].map((sc) => (
                      <div key={sc.label} style={{ background: 'var(--bg-hover)', padding: '8px 12px', borderRadius: '9px', border: '1px solid var(--border-color)' }}>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{sc.label}</div>
                        <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>{sc.val || 0}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Catatan & Staf Hadir */}
                <div style={{ background: 'var(--bg-hover)', padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>📝 CATATAN & TEMUAN LAPANGAN</div>
                  <div style={{ fontSize: '13.5px', color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
                    {visitDetailData.notes || 'Tidak ada catatan.'}
                  </div>
                  {visitDetailData.staff_present && (
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '8px' }}>
                      👥 <strong>Staf Bertugas:</strong> {visitDetailData.staff_present}
                    </div>
                  )}
                  {visitDetailData.action_plan && (
                    <div style={{ fontSize: '12.5px', color: 'var(--color-warning)', marginTop: '6px' }}>
                      ↳ <strong>Rencana Lanjutan:</strong> {visitDetailData.action_plan}
                    </div>
                  )}
                </div>

                {/* Foto Dokumentasi */}
                {Array.isArray(visitDetailData.photos) && visitDetailData.photos.length > 0 && (
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>📸 Foto Dokumentasi ({visitDetailData.photos.length})</div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      {visitDetailData.photos.map((photo, idx) => (
                        <a key={idx} href={outletActivityApi.getPhotoUrl(photo)} target="_blank" rel="noreferrer">
                          <img
                            src={outletActivityApi.getPhotoUrl(photo)}
                            alt={`Foto ${idx + 1}`}
                            style={{ width: '110px', height: '110px', objectFit: 'cover', borderRadius: '10px', border: '1px solid var(--border-color)' }}
                          />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Daftar Action / Tindak Lanjut Kunjungan Ini */}
                <div style={{ background: 'var(--bg-hover)', padding: '14px', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
                    <strong style={{ fontSize: '13.5px', color: 'var(--text-primary)' }}>
                      ⚡ Action / Tindak Lanjut ({(visitDetailData.action_items || []).length})
                    </strong>
                  </div>

                  {(!visitDetailData.action_items || visitDetailData.action_items.length === 0) ? (
                    <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                      Belum ada tugas action untuk kunjungan ini. Anda bisa menambahkannya di bawah jika diperlukan.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                      {visitDetailData.action_items.map((act) => (
                        <div key={act.id} style={{ padding: '10px 12px', borderRadius: '9px', background: 'var(--bg-surface)', border: '1px solid var(--border-color)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span style={{
                                  fontSize: '10.5px', fontWeight: 800, padding: '2px 7px', borderRadius: '5px',
                                  background: act.status === 'Done' ? 'var(--color-success-bg)' : 'rgba(245,158,11,0.16)',
                                  color: act.status === 'Done' ? 'var(--color-success)' : 'var(--color-warning)',
                                }}>
                                  {act.status === 'Done' ? '✅ Selesai' : '⏳ Belum Selesai'}
                                </span>
                                <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)' }}>
                                  Prioritas: {act.priority || 'Medium'}
                                </span>
                              </div>
                              <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px', textDecoration: act.status === 'Done' ? 'line-through' : 'none' }}>
                                {act.task_description}
                              </div>
                              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                PIC: <strong>{act.assigned_to || '-'}</strong> · Target: <strong>{act.due_date || 'Fleksibel'}</strong>
                              </div>
                              {act.status === 'Done' && (
                                <div style={{ fontSize: '12px', color: 'var(--color-success)', fontWeight: 600, marginTop: '4px' }}>
                                  👤 Diselesaikan oleh: <strong>{act.completed_by || 'System'}</strong>
                                  {act.completed_at ? ` · ${new Date(act.completed_at).toLocaleString('id-ID')}` : ''}
                                  {act.completion_notes ? ` — "${act.completion_notes}"` : ''}
                                </div>
                              )}
                            </div>

                            {act.status !== 'Done' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCompletingActionId(completingActionId === act.id ? null : act.id);
                                  setCompleteByInput(localStorage.getItem('auth_username') || '');
                                  setCompleteNotesInput('');
                                }}
                                style={{ padding: '6px 11px', borderRadius: '7px', border: 'none', background: '#10b981', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                              >
                                ✓ Selesaikan Action
                              </button>
                            )}
                          </div>

                          {/* Form Konfirmasi Siapa yang Menyelesaikan */}
                          {completingActionId === act.id && (
                            <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px dashed var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
                                <input
                                  type="text"
                                  value={completeByInput}
                                  onChange={(e) => setCompleteByInput(e.target.value)}
                                  placeholder="Diselesaikan oleh siapa? (kosongkan = akun Anda)"
                                  style={{ padding: '7px 10px', borderRadius: '7px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '12.5px' }}
                                />
                                <input
                                  type="text"
                                  value={completeNotesInput}
                                  onChange={(e) => setCompleteNotesInput(e.target.value)}
                                  placeholder="Catatan penyelesaian (opsional)"
                                  style={{ padding: '7px 10px', borderRadius: '7px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '12.5px' }}
                                />
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                                <button type="button" onClick={() => setCompletingActionId(null)} style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-muted)', fontSize: '12px', cursor: 'pointer' }}>
                                  Batal
                                </button>
                                <button type="button" onClick={() => handleConfirmCompleteAction(act)} style={{ padding: '5px 12px', borderRadius: '6px', border: 'none', background: '#10b981', color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                                  Simpan & Tandai Selesai
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Form Tambah Action Baru langsung di Pop-up Detail */}
                  <form onSubmit={handleAddQuickAction} style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '10px', borderTop: '1px dashed var(--border-color)' }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-secondary)' }}>➕ Tambah Action Baru untuk Kunjungan Ini</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                      <input
                        type="text"
                        required
                        value={quickActionForm.task_description}
                        onChange={(e) => setQuickActionForm((p) => ({ ...p, task_description: e.target.value }))}
                        placeholder="Deskripsi action / perbaikan..."
                        style={{ gridColumn: '1 / -1', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '12.5px' }}
                      />
                      <input
                        type="text"
                        value={quickActionForm.assigned_to}
                        onChange={(e) => setQuickActionForm((p) => ({ ...p, assigned_to: e.target.value }))}
                        placeholder="Ditugaskan ke (PIC)"
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '12px' }}
                      />
                      <select
                        value={quickActionForm.priority}
                        onChange={(e) => setQuickActionForm((p) => ({ ...p, priority: e.target.value }))}
                        style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontSize: '12px' }}
                      >
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                      </select>
                      <button
                        type="submit"
                        disabled={addingQuickAction}
                        style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: 'var(--primary)', color: '#fff', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}
                      >
                        {addingQuickAction ? 'Menambah...' : '+ Tambah Action'}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Riwayat Log Aktivitas Kunjungan & Action Ini */}
                <div>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '8px' }}>
                    📜 Log Riwayat Aktivitas Kunjungan Ini ({(visitDetailData.activity_logs || []).length})
                  </div>
                  {(!visitDetailData.activity_logs || visitDetailData.activity_logs.length === 0) ? (
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '12px', background: 'var(--bg-hover)', borderRadius: '8px' }}>
                      Belum ada riwayat log tercatat.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                      {visitDetailData.activity_logs.map((lg) => (
                        <div key={lg.id} style={{ padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-hover)', border: '1px solid var(--border-color)', fontSize: '12px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                            <span style={{ fontWeight: 800, color: lg.action_type === 'Selesai' ? 'var(--color-success)' : 'var(--color-primary)' }}>
                              [{lg.action_type}] {lg.entity_code}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {lg.created_at ? new Date(lg.created_at).toLocaleString('id-ID') : '-'}
                            </span>
                          </div>
                          <div style={{ color: 'var(--text-secondary)', marginTop: '3px' }}>{lg.summary}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            👤 Oleh: <strong style={{ color: 'var(--text-primary)' }}>{lg.performed_by}</strong>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
