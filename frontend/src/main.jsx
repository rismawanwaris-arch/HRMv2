import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './liquid-glass.css'
import App from './App.jsx'
import API_BASE from './config'

// Auto-inject Authorization header ONLY for trusted API origins (never leak tokens to arbitrary URLs)
const TRUSTED_API_ORIGINS = new Set([window.location.origin]);
try {
  TRUSTED_API_ORIGINS.add(new URL(API_BASE, window.location.origin).origin);
} catch {
  // ignore invalid API_BASE
}

const originalFetch = window.fetch;
window.fetch = async (url, options = {}) => {
  const token = localStorage.getItem('auth_token');
  const urlStr = typeof url === 'string' ? url : url instanceof URL ? url.href : url?.url || '';
  let isTrustedApi = false;
  if (token && urlStr) {
    try {
      const parsed = new URL(urlStr, window.location.origin);
      isTrustedApi = TRUSTED_API_ORIGINS.has(parsed.origin) && parsed.pathname.startsWith('/api/');
    } catch {
      isTrustedApi = false;
    }
  }
  if (isTrustedApi) {
    const baseHeaders = options.headers || (typeof Request !== 'undefined' && url instanceof Request ? url.headers : undefined);
    const headers = new Headers(baseHeaders);
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return originalFetch(url, { ...options, headers });
  }
  return originalFetch(url, options);
};

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
