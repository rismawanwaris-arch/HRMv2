import API_BASE_URL from '../config';

const API_BASE = API_BASE_URL;

/**
 * Convert parameters object to URL query string.
 * @param {Record<string, any>} [params]
 * @returns {string}
 */
const buildQueryString = (params) => {
  if (!params) return '';
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  }
  return searchParams.toString();
};

/**
 * Generic fetch wrapper for API calls
 * @param {string} endpoint 
 * @param {RequestInit} options 
 */
async function fetchApi(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;

  const token = localStorage.getItem('auth_token');
  const authHeader = token ? { Authorization: `Bearer ${token}` } : {};
  const reqOptions = { ...options };

  if (!(reqOptions.body instanceof FormData)) {
    reqOptions.headers = {
      'Content-Type': 'application/json',
      ...authHeader,
      ...reqOptions.headers,
    };
  } else {
    reqOptions.headers = { ...authHeader, ...reqOptions.headers };
  }

  const response = await fetch(url, reqOptions);

  if (response.status === 204) {
    return null;
  }

  // Handle non-JSON responses (like file downloads or reverse proxy error pages)
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!response.ok) {
      throw new Error((await response.text()) || `HTTP ${response.status}`);
    }
    return response;
  }

  const text = await response.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(response.ok ? 'Respons server bukan JSON yang valid.' : `HTTP ${response.status}: ${text.slice(0, 120)}`);
    }
  }

  if (!response.ok) {
    const isAuthEndpoint = endpoint.startsWith('/login') || endpoint.startsWith('/change-password');
    const isExpiredToken =
      (response.status === 401 && !isAuthEndpoint) ||
      (response.status === 403 && data?.code !== 'FORBIDDEN_ROLE' && (data?.code === 'TOKEN_INVALID' || /token|kedaluwarsa|sesi/i.test(data?.message || '')));
    if (isExpiredToken && token) {
      localStorage.removeItem('auth_token');
      localStorage.removeItem('auth_username');
      localStorage.removeItem('auth_role');
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw new Error(data.message || 'API request failed');
  }
  return data;
}

export const api = {
  get: (endpoint, headers) => fetchApi(endpoint, { method: 'GET', headers }),
  post: (endpoint, body, headers) => fetchApi(endpoint, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body), headers }),
  put: (endpoint, body, headers) => fetchApi(endpoint, { method: 'PUT', body: body instanceof FormData ? body : JSON.stringify(body), headers }),
  delete: (endpoint, headers) => fetchApi(endpoint, { method: 'DELETE', headers }),
};

/**
 * --- AUTH API ---
 * Services for managing administrator authentication and credentials.
 */
export const authApi = {
  /**
   * Log in an administrator.
   * @param {Object} credentials - The admin login credentials.
   * @param {string} credentials.username - Admin username.
   * @param {string} credentials.password - Admin password.
   * @returns {Promise<Object>} Resolves to login success status and authorization token.
   */
  login: (credentials) => api.post('/login', credentials),

  /**
   * Fetch current authenticated user's profile, role name, and live menu permissions.
   */
  me: () => api.get('/auth/me'),

  /**
   * Update current user's UI preferences (e.g. ui_design).
   */
  updatePreferences: (data) => api.put('/auth/preferences', data),

  /**
   * Revoke current session on the server.
   */
  logout: () => api.post('/logout', {}),

  /**
   * Change the password of the currently authenticated administrator.
   * @param {Object} data - Password change data.
   * @param {string} data.oldPassword - The current password.
   * @param {string} data.newPassword - The new password to set.
   * @returns {Promise<Object>} Resolves to change status message.
   */
  changePassword: (data) => api.post('/change-password', data),
};

/**
 * --- CANDIDATE API ---
 * Services for managing candidate records, recruitment stages, and documents.
 */
export const candidateApi = {
  /**
   * Fetch candidates list with optional search and filter parameters.
   * @param {Object} [params] - Query filter parameters.
   * @param {string} [params.search] - Search keyword (name or NIK).
   * @param {string} [params.status] - Status ('Active', 'Hired', 'Rejected').
   * @param {string|number} [params.stage] - Filter by specific stage ID.
   * @returns {Promise<Object>} Resolves to matching candidates array.
   */
  getAll: (params) => {
    const query = buildQueryString(params);
    return api.get(`/candidates${query ? `?${query}` : ''}`);
  },

  /**
   * Retrieve a candidate's complete profile and evaluation stage records.
   * @param {number} id - Candidate ID.
   * @returns {Promise<Object>} Resolves to candidate profile and stage evaluations details.
   */
  getById: (id) => api.get(`/candidates/${id}`),

  /**
   * Add a new candidate to the selection process.
   * @param {Object} data - Candidate biodata object matching database schema.
   * @returns {Promise<Object>} Resolves to creation status and candidate exam access code.
   */
  create: (data) => api.post('/candidates', data),

  /**
   * Update candidate profile biodata.
   * @param {number} id - Candidate ID.
   * @param {Object} data - Form fields to update.
   * @returns {Promise<Object>} Resolves to update status message.
   */
  update: (id, data) => api.put(`/candidates/${id}`, data),

  /**
   * Delete a candidate and cascade delete all their evaluation records and documents.
   * @param {number} id - Candidate ID.
   * @returns {Promise<Object>} Resolves to deletion status.
   */
  delete: (id) => api.delete(`/candidates/${id}`),

  /**
   * Add a new candidate with multiple uploaded documents (CV, KTP, Foto, Ijazah, Surat Lamaran) saved to ZimaOS storage.
   * @param {FormData} formData - Multipart form containing candidate fields and files.
   * @returns {Promise<Object>} Resolves to creation status, accessCode, and saved documents.
   */
  uploadWithDocuments: (formData) => api.post('/candidates/upload-with-docs', formData),

  /**
   * Bulk import candidates from Excel spreadsheet.
   * @param {FormData} formData - Multipart form containing the Excel file under 'file'.
   * @returns {Promise<Object>} Resolves to import stats.
   */
  importExcel: (formData) => api.post('/candidates/import-excel', formData),

  /**
   * Download the sample template Excel for bulk candidate import using Bearer auth.
   * @returns {Promise<Response>} Resolves to binary fetch Response.
   */
  downloadTemplate: () => api.get('/candidates/template-excel'),

  /**
   * Download the sample template Excel for bulk candidate import.
   * @returns {string} URL for direct download.
   */
  getTemplateExcelUrl: () => {
    const token = encodeURIComponent(localStorage.getItem('auth_token') || '');
    return `${API_BASE}/candidates/template-excel?token=${token}`;
  },
  
  /**
   * Retrieve documents uploaded for a candidate.
   * @param {number} id - Candidate ID.
   * @returns {Promise<Object>} Resolves to list of candidate documents.
   */
  getDocuments: (id) => api.get(`/candidates/${id}/documents`),

  /**
   * Upload a new candidate document attachment (CV, KTP, etc.).
   * @param {number} id - Candidate ID.
   * @param {FormData} formData - Multipart form containing file under 'file' and metadata 'doc_type'.
   * @returns {Promise<Object>} Resolves to uploaded document metadata.
   */
  uploadDocument: (id, formData) => api.post(`/candidates/${id}/documents`, formData),

  /**
   * Delete a candidate document.
   * @param {number} id - Candidate ID.
   * @param {number} docId - Document ID.
   * @returns {Promise<Object>} Resolves to deletion status.
   */
  deleteDocument: (id, docId) => api.delete(`/candidates/${id}/documents/${docId}`),

  /**
   * Generate direct download URL for candidate document.
   * @param {number} id - Candidate ID.
   * @param {number} docId - Document ID.
   * @returns {string} Download endpoint URL.
   */
  getDocumentUrl: (id, docId) => {
    const token = encodeURIComponent(localStorage.getItem('auth_token') || '');
    return `${API_BASE}/candidates/${id}/documents/${docId}/file?token=${token}`;
  },

  /**
   * Fetch candidate document blob using Authorization Bearer header (avoids token in URL).
   * @param {number} id - Candidate ID.
   * @param {number} docId - Document ID.
   * @returns {Promise<Blob>}
   */
  fetchDocumentBlob: async (id, docId) => {
    const token = localStorage.getItem('auth_token');
    const res = await fetch(`${API_BASE}/candidates/${id}/documents/${docId}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error('Gagal memuat dokumen kandidat.');
    }
    return res.blob();
  },

  /**
   * Update candidate evaluation stage details.
   * @param {number} id - Candidate ID.
   * @param {number} stageNum - Recruitment stage ID (or 8 for onboarding).
   * @param {Object} data - Evaluation form values.
   * @returns {Promise<Object>} Resolves to stage update results and next stage transition status.
   */
  updateStage: (id, stageNum, data) => api.put(`/candidates/${id}/stage/${stageNum}`, data),
};

/**
 * --- EMPLOYEE API ---
 * Services for managing active employee records.
 */
export const employeeApi = {
  /**
   * Retrieve employees list with search/filter options.
   * @param {Object} [params] - Query filters (search, branch_id).
   * @returns {Promise<Object>} Resolves to employees array.
   */
  getAll: (params) => {
    const query = buildQueryString(params);
    return api.get(`/employees${query ? `?${query}` : ''}`);
  },

  /**
   * Directly add a pre-existing employee manually.
   * @param {Object} data - Employee profile fields.
   * @returns {Promise<Object>} Resolves to created employee record.
   */
  addManual: (data) => api.post('/employees/manual', data),

  /**
   * Update employee profile or contract info.
   * @param {number} id - Employee ID.
   * @param {Object} data - Form data.
   * @returns {Promise<Object>} Resolves to update status.
   */
  update: (id, data) => api.put(`/employees/${id}`, data),

  /**
   * Import employees from Excel file.
   * @param {FormData} formData - Form data containing the excel file.
   * @returns {Promise<Object>} Resolves to import status.
   */
  // Do not set Content-Type manually: the browser must add the multipart
  // boundary itself when the body is a FormData.
  importExcel: (formData) => api.post('/employees/import', formData),
  downloadTemplate: () => api.get('/employees/template'),
};

/**
 * --- DASHBOARD API ---
 * Services for monitoring general recruitment progress statistics.
 */
export const dashboardApi = {
  /**
   * Retrieve statistics counts for the recruitment dashboard.
   * @returns {Promise<Object>} Resolves to metrics: total, active, hired, rejected.
   */
  getStats: () => api.get('/dashboard/stats'),
  /**
   * Retrieve master operational & configuration summary (Employees, Branches, Settings, Rules).
   * @returns {Promise<Object>} Resolves to master summary object.
   */
  getMasterSummary: () => api.get('/dashboard/master-summary'),
};

/**
 * --- BRANCH API ---
 * Services for managing outlets/branches.
 */
export const branchApi = {
  /**
   * Fetch all registered branches.
   * @returns {Promise<Object>} Resolves to branches array.
   */
  getAll: () => api.get('/branches'),

  /**
   * Create a new outlet branch.
   * @param {Object} data - Branch information.
   * @returns {Promise<Object>} Resolves to created branch.
   */
  create: (data) => api.post('/branches', data),

  /**
   * Update outlet branch details.
   * @param {number} id - Branch ID.
   * @param {Object} data - Update data fields.
   * @returns {Promise<Object>} Resolves to update status.
   */
  update: (id, data) => api.put(`/branches/${id}`, data),

  /**
   * Delete an outlet branch.
   * @param {number} id - Branch ID.
   * @returns {Promise<Object>} Resolves to deletion status.
   */
  delete: (id) => api.delete(`/branches/${id}`),
  importExcel: (formData) => api.post('/branches/import', formData),
  downloadTemplate: () => api.get('/branches/template'),
};

export const disciplineApi = {
  getEmployees: () => api.get('/discipline/employees'),
  getAll: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/discipline${qs ? '?' + qs : ''}`);
  },
  getStats: () => api.get('/discipline/stats'),
  create: (data) => api.post('/discipline', data),
  resolve: (id, data) => api.put(`/discipline/${id}/resolve`, data),
  remove: (id) => api.delete(`/discipline/${id}`),
};

/**
 * --- ADMIN TEST QUESTIONS API ---
 * Services for managing the written cognitive/personality exam questions pool.
 */
export const adminTestApi = {
  /**
   * Retrieve all test questions.
   * @returns {Promise<Object>} Resolves to list of exam questions.
   */
  getQuestions: () => api.get('/admin/questions'),

  /**
   * Add a new exam question.
   * @param {Object} data - Question content, options, weights.
   * @returns {Promise<Object>} Resolves to added question.
   */
  addQuestion: (data) => api.post('/admin/questions', data),

  /**
   * Update question attributes.
   * @param {number} id - Question ID.
   * @param {Object} data - Update data.
   * @returns {Promise<Object>} Resolves to update status.
   */
  updateQuestion: (id, data) => api.put(`/admin/questions/${id}`, data),

  /**
   * Delete an exam question.
   * @param {number} id - Question ID.
   * @returns {Promise<Object>} Resolves to deletion status.
   */
  deleteQuestion: (id) => api.delete(`/admin/questions/${id}`),
};

/**
 * --- ADMIN TRAINING QUESTIONS API ---
 * Services for managing post-training competency test questions.
 */
export const adminTrainingApi = {
  /**
   * Retrieve all training exam questions.
   * @returns {Promise<Object>} Resolves to training questions array.
   */
  getQuestions: () => api.get('/admin/training-questions'),

  /**
   * Add a training exam question.
   * @param {Object} data - Question fields.
   * @returns {Promise<Object>} Resolves to added question.
   */
  addQuestion: (data) => api.post('/admin/training-questions', data),

  /**
   * Update training exam question attributes.
   * @param {number} id - Question ID.
   * @param {Object} data - Form inputs.
   * @returns {Promise<Object>} Resolves to update status.
   */
  updateQuestion: (id, data) => api.put(`/admin/training-questions/${id}`, data),

  /**
   * Delete a training question.
   * @param {number} id - Question ID.
   * @returns {Promise<Object>} Resolves to deletion status.
   */
  deleteQuestion: (id) => api.delete(`/admin/training-questions/${id}`),
};

/**
 * --- CANDIDATE TEST PORTAL API ---
 * Services consumed directly by candidate portal during examination.
 */
export const portalTestApi = {
  /**
   * Validate a candidate's access code for the written exam.
   * @param {string} code - Candidate exam access code.
   * @returns {Promise<Object>} Resolves to candidate profile info if valid.
   */
  validateAccess: (code) => api.get(`/test/validate/${code}`),

  /**
   * Retrieve questions assigned for the candidate's exam.
   * @param {string} code - Candidate access code.
   * @returns {Promise<Object>} Resolves to test questions.
   */
  getQuestions: (code) => api.get(`/test/questions/${code}`),

  /**
   * Submit exam answers for automatic grading.
   * @param {Object} data - Candidate answers array and access code.
   * @returns {Promise<Object>} Resolves to score and submission status.
   */
  submitTest: (data) => api.post('/test/submit', data),
};

/**
 * --- CANDIDATE TRAINING TEST PORTAL API ---
 * Services consumed directly by trainees during final training evaluation.
 */
export const portalTrainingApi = {
  /**
   * Validate trainee access code.
   * @param {string} code - Access code.
   * @returns {Promise<Object>} Resolves to trainee validation status.
   */
  validateAccess: (code) => api.get(`/training-test/validate/${code}`),

  /**
   * Submit post-training evaluation exam answers.
   * @param {Object} data - Trainee answers.
   * @returns {Promise<Object>} Resolves to score and evaluation status.
   */
  submitEvaluation: (data) => api.post('/training-test/submit', data),
};

/**
 * --- SETTINGS API ---
 */
export const settingsApi = {
  getSettings: () => api.get('/settings'),
  updateSettings: (data) => api.put('/settings', data),
  getDropdownOptions: () => api.get('/settings/dropdown-options'),
  updateDropdownOptions: (data) => api.put('/settings/dropdown-options', data),
  getMobileConfig: () => api.get('/settings/mobile-config'),
  getPenaltyRules: () => api.get('/settings/penalty-rules'),
  createPenaltyRule: (data) => api.post('/settings/penalty-rules', data),
  updatePenaltyRule: (id, data) => api.put(`/settings/penalty-rules/${id}`, data),
  deletePenaltyRule: (id) => api.delete(`/settings/penalty-rules/${id}`),
  getSpecialSchedules: (month) => api.get(`/settings/special-schedules${month ? `?month=${encodeURIComponent(month)}` : ''}`),
  createSpecialSchedule: (data) => api.post('/settings/special-schedules', data),
  updateSpecialSchedule: (id, data) => api.put(`/settings/special-schedules/${id}`, data),
  deleteSpecialSchedule: (id) => api.delete(`/settings/special-schedules/${id}`),
  getBackupRates: () => api.get('/settings/backup-rates'),
  createBackupRate: (data) => api.post('/settings/backup-rates', data),
  updateBackupRate: (id, data) => api.put(`/settings/backup-rates/${id}`, data),
  deleteBackupRate: (id) => api.delete(`/settings/backup-rates/${id}`),
};

/**
 * --- SHARED DROPDOWN OPTIONS API (staff+, Single Source of Truth Web & Mobile) ---
 */
export const dropdownOptionsApi = {
  getAll: () => api.get('/dropdown-options'),
};

/**
 * --- STAFF API (tabel employees terpisah) ---
 */
export const externalAssessmentApi = {
  list: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/external-assessments${qs ? '?' + qs : ''}`);
  },
  create: (data) => api.post('/external-assessments', data),
  bulkImport: (items) => api.post('/external-assessments/bulk', { items }),
  update: (id, data) => api.put(`/external-assessments/${id}`, data),
  remove: (id) => api.delete(`/external-assessments/${id}`),
};

export const staffApi = {
  getAll: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/staff${qs ? '?' + qs : ''}`);
  },
  getById: (id) => api.get(`/staff/${id}`),
  create: (data) => api.post('/staff', data),
  update: (id, data) => api.put(`/staff/${id}`, data),
  deactivate: (id, data) => api.put(`/staff/${id}/status`, data),
  promote: (candidateId, data) => api.post(`/staff/promote/${candidateId}`, data),
  getHiredCandidates: () => api.get('/staff/hired-candidates'),
  getContractAlerts: (days) => api.get(`/staff/contract-alerts${days ? `?days=${days}` : ''}`),
  getHistory: (id) => api.get(`/staff/${id}/history`),
  addHistory: (id, data) => api.post(`/staff/${id}/history`, data),
  renewContract: (id, data) => api.post(`/staff/${id}/renew-contract`, data),
  getDocuments: (id) => api.get(`/staff/${id}/documents`),
  uploadDocument: (id, formData) => api.post(`/staff/${id}/documents`, formData),
  deleteDocument: (id, docId) => api.delete(`/staff/${id}/documents/${docId}`),
  fetchDocumentBlob: async (id, docId, download = false) => {
    const token = localStorage.getItem('auth_token');
    const url = `${API_BASE}/staff/${id}/documents/${docId}/file${download ? '?download=1' : ''}`;
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let msg = 'Gagal memuat berkas.';
      try {
        const j = await res.json();
        if (j?.message) msg = j.message;
      } catch {}
      throw new Error(msg);
    }
    return res.blob();
  },
};

/**
 * --- LEAVE MANAGEMENT API (Cuti & Izin) ---
 */
export const leaveApi = {
  getTypes: (all = false) => api.get(`/leaves/types${all ? '?all=1' : ''}`),
  createType: (data) => api.post('/leaves/types', data),
  updateType: (id, data) => api.put(`/leaves/types/${id}`, data),
  getBalances: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/leaves/balances${qs ? '?' + qs : ''}`);
  },
  initYearBalances: (data) => api.post('/leaves/balances/init-year', data),
  updateBalance: (id, data) => api.put(`/leaves/balances/${id}`, data),
  getRequests: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/leaves/requests${qs ? '?' + qs : ''}`);
  },
  createRequest: (data) => api.post('/leaves/requests', data),
  approveRequest: (id, data = {}) => api.put(`/leaves/requests/${id}/approve`, data),
  rejectRequest: (id, data = {}) => api.put(`/leaves/requests/${id}/reject`, data),
  cancelRequest: (id, data = {}) => api.put(`/leaves/requests/${id}/cancel`, data),
};

/**
 * --- LOAN MANAGEMENT API (Pinjaman & Kasbon Berjangka) ---
 */
export const loanApi = {
  getAll: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/loans${qs ? '?' + qs : ''}`);
  },
  getSummary: () => api.get('/loans/summary'),
  getById: (id) => api.get(`/loans/${id}`),
  create: (data) => api.post('/loans', data),
  recordPayment: (id, data) => api.post(`/loans/${id}/payment`, data),
  cancel: (id) => api.put(`/loans/${id}/cancel`, {}),
};

/**
 * --- CLAIMS & THR API (Lembur, Reimbursement & THR) ---
 */
export const claimsApi = {
  getOvertime: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/claims/overtime${qs ? '?' + qs : ''}`);
  },
  createOvertime: (data) => api.post('/claims/overtime', data),
  approveOvertime: (id, data = {}) => api.put(`/claims/overtime/${id}/approve`, data),
  rejectOvertime: (id, data = {}) => api.put(`/claims/overtime/${id}/reject`, data),
  deleteOvertime: (id) => api.delete(`/claims/overtime/${id}`),

  getReimbursements: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/claims/reimbursements${qs ? '?' + qs : ''}`);
  },
  createReimbursement: (formDataOrJson) => api.post('/claims/reimbursements', formDataOrJson),
  approveReimbursement: (id, data = {}) => api.put(`/claims/reimbursements/${id}/approve`, data),
  rejectReimbursement: (id, data = {}) => api.put(`/claims/reimbursements/${id}/reject`, data),
  deleteReimbursement: (id) => api.delete(`/claims/reimbursements/${id}`),
  getReceiptUrl: (filename) => {
    const token = encodeURIComponent(localStorage.getItem('auth_token') || '');
    return `${API_BASE}/outlet-activity/photos/${encodeURIComponent(filename || '')}?token=${token}`;
  },

  previewTHR: (targetDate) => api.get(`/claims/thr/preview${targetDate ? `?target_date=${encodeURIComponent(targetDate)}` : ''}`),
  applyTHR: (data) => api.post('/claims/thr/apply', data),
};

/**
 * --- ATTENDANCE API ---
 */
export const attendanceApi = {
  getEmployees: () => api.get('/attendance/employees'),
  // Daily input
  getByDate: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/attendance/daily${qs ? '?' + qs : ''}`);
  },
  upsertDaily: (employeeId, date, data) => api.put(`/attendance/daily/${employeeId}/${date}`, data),
  createBackup: (data) => api.post('/attendance/backup', data),
  toggleBackupCharge: (id, chargeReplaced) => api.patch(`/attendance/backup/${id}/charge`, { charge_replaced: chargeReplaced }),
  deleteBackup: (id) => api.delete(`/attendance/backup/${id}`),

  // Monthly summary (aggregated from daily)
  getMonthlySummary: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/attendance/monthly${qs ? '?' + qs : ''}`);
  },
  getEmployeeDailyDetail: (employeeId, period) =>
    api.get(`/attendance/daily-detail/${employeeId}?period=${period}`),

  // Cash advance / fake money (monthly record)
  upsertRecord: (employeeId, period, data) =>
    api.put(`/attendance/record/${employeeId}/${period}`, data),

  // Sync daily → attendance_records
  syncPeriod: (period) => api.post(`/attendance/sync/${period}`, {}),

  // Branch-level ASBEN summary
  summary: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/attendance/summary${qs ? '?' + qs : ''}`);
  },
};

/**
 * --- PAYROLL API ---
 */
export const payrollApi = {
  listPeriods: () => api.get('/payroll/periods'),
  generateEntries: (period) => api.post(`/payroll/periods/${period}/generate`, {}),
  getEntries: (period, params) => {
    const qs = buildQueryString(params);
    return api.get(`/payroll/periods/${period}/entries${qs ? '?' + qs : ''}`);
  },
  getSummary: (period) => api.get(`/payroll/periods/${period}/summary`),
  submitPeriod: (period) => api.put(`/payroll/periods/${period}/submit`, {}),
  updateEntry: (id, data) => api.put(`/payroll/entries/${id}`, data),
  getSlip: (id) => api.get(`/payroll/entries/${id}/slip`),
};

/**
 * --- ADMIN MANAGEMENT API (master only) ---
 */
export const adminApi = {
  list: () => api.get('/admins'),
  create: (data) => api.post('/admins', data),
  updateRole: (id, role) => api.put(`/admins/${id}/role`, { role }),
  updatePermissions: (id, menu_overrides) => api.put(`/admins/${id}/permissions`, { menu_overrides }),
  resetPassword: (id, newPassword) => api.put(`/admins/${id}/reset-password`, { newPassword }),
  revokeSessions: (id) => api.post(`/admins/${id}/revoke-sessions`, {}),
  delete: (id) => api.delete(`/admins/${id}`),
};

/**
 * --- CUSTOM ROLE & MENU PERMISSION API (master only) ---
 */
export const roleApi = {
  list: () => api.get('/roles'),
  create: (data) => api.post('/roles', data),
  update: (code, data) => api.put(`/roles/${encodeURIComponent(code)}`, data),
  delete: (code) => api.delete(`/roles/${encodeURIComponent(code)}`),
};

/**
 * --- MOBILE SESSION MANAGEMENT API (master only) ---
 */
export const mobileSessionApi = {
  list: () => api.get('/mobile-sessions'),
  revokeOne: (sessionId) => api.post(`/mobile-sessions/${encodeURIComponent(sessionId)}/revoke`, {}),
  revokeAll: () => api.post('/mobile-sessions/revoke-all', {}),
};

/**
 * --- FINANCIAL API ---
 */
export const financialApi = {
  getOutletReport: (period) => api.get(`/financial/outlet?period=${period}`),
  upsertOutlet: (branchId, period, data) => api.put(`/financial/outlet/${branchId}/${period}`, data),
  getWarehouseReport: (period) => api.get(`/financial/warehouse?period=${period}`),
  upsertWarehouse: (branchId, period, data) => api.put(`/financial/warehouse/${branchId}/${period}`, data),
  getConsolidatedReport: (period) => api.get(`/financial/consolidation?period=${period}`),
};

/**
 * --- RECRUITMENT STAGES CONFIGURATION API ---
 * Services to configure recruitment pipeline workflow.
 */
export const stageApi = {
  /**
   * Retrieve all stages.
   * @returns {Promise<Object>} Resolves to list of active and inactive stages.
   */
  getAll: () => api.get('/stages'),

  /**
   * Create a new recruitment stage.
   * @param {Object} data - Stage information.
   * @param {string} data.name - Name of stage.
   * @returns {Promise<Object>} Resolves to created stage.
   */
  create: (data) => api.post('/stages', data),

  /**
   * Update recruitment stage attributes (rename, toggle active status, etc.).
   * @param {number} id - Stage ID.
   * @param {Object} data - Updated stage properties.
   * @returns {Promise<Object>} Resolves to update status.
   */
  update: (id, data) => api.put(`/stages/${id}`, data),

  /**
   * Delete a custom recruitment stage.
   * @param {number} id - Stage ID.
   * @returns {Promise<Object>} Resolves to deletion status.
   */
  delete: (id) => api.delete(`/stages/${id}`),

  /**
   * Save the new sorted order of recruitment pipeline stages.
   * @param {Array<number>} stageIds - Array of stage IDs in desired order.
   * @returns {Promise<Object>} Resolves to status.
   */
  reorder: (stageIds) => api.post('/stages/reorder', { stageIds }),
};

/**
 * --- OUTLET ACTIVITY & GA INSPECTION API ---
 * Services for branch visits, incident logs, action items, and WhatsApp executive summary.
 */
export const outletActivityApi = {
  getSummary: (date) => api.get(`/outlet-activity/summary${date ? `?date=${date}` : ''}`),
  getVisits: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/outlet-activity/visits${qs ? `?${qs}` : ''}`);
  },
  getVisitById: (id) => api.get(`/outlet-activity/visits/${id}`),
  createVisit: (formDataOrJson) => api.post('/outlet-activity/visits', formDataOrJson),
  updateVisit: (id, formDataOrJson) => api.put(`/outlet-activity/visits/${id}`, formDataOrJson),
  deleteVisit: (id) => api.delete(`/outlet-activity/visits/${id}`),

  getIncidents: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/outlet-activity/incidents${qs ? `?${qs}` : ''}`);
  },
  createIncident: (formDataOrJson) => api.post('/outlet-activity/incidents', formDataOrJson),
  updateIncident: (id, data) => api.put(`/outlet-activity/incidents/${id}`, data),
  deleteIncident: (id) => api.delete(`/outlet-activity/incidents/${id}`),

  getActionItems: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/outlet-activity/action-items${qs ? `?${qs}` : ''}`);
  },
  createActionItem: (data) => api.post('/outlet-activity/action-items', data),
  updateActionItem: (id, data) => api.put(`/outlet-activity/action-items/${id}`, data),
  deleteActionItem: (id) => api.delete(`/outlet-activity/action-items/${id}`),

  getLogs: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/outlet-activity/logs${qs ? `?${qs}` : ''}`);
  },
  getBranchHistory: (branchId) => api.get(`/outlet-activity/branches/${branchId}/history`),
  getPhotoUrl: (filename) => {
    const token = encodeURIComponent(localStorage.getItem('auth_token') || '');
    return `${API_BASE}/outlet-activity/photos/${encodeURIComponent(filename || '')}?token=${token}`;
  }
};

/**
 * --- ASSET & INVENTORY API ---
 * Services for branch assets, additions, replacements, mutations, and repairs.
 */
export const assetApi = {
  getAll: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/assets${qs ? `?${qs}` : ''}`);
  },
  getStats: () => api.get('/assets/stats'),
  getById: (id) => api.get(`/assets/${id}`),
  create: (formDataOrJson) => api.post('/assets', formDataOrJson),
  update: (id, formDataOrJson) => api.put(`/assets/${id}`, formDataOrJson),
  delete: (id) => api.delete(`/assets/${id}`),
  replace: (id, formDataOrJson) => api.post(`/assets/${id}/replace`, formDataOrJson),
  mutate: (id, data) => api.post(`/assets/${id}/mutate`, data),
  service: (id, data) => api.post(`/assets/${id}/service`, data),
  getLogs: (params) => {
    const qs = buildQueryString(params);
    return api.get(`/assets/logs/all${qs ? `?${qs}` : ''}`);
  },
  getPhotoUrl: (filename) => {
    const token = encodeURIComponent(localStorage.getItem('auth_token') || '');
    return `${API_BASE}/outlet-activity/photos/${encodeURIComponent(filename || '')}?token=${token}`;
  }
};
