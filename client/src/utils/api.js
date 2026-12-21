import axios from 'axios';

// Relative base: in dev Vite proxies /api → backend (port from the root .env);
// in production the backend serves this app, so same origin. Nothing hardcoded.
const api = axios.create({ baseURL: `${import.meta.env.VITE_API_BASE_URL || ''}/api`, timeout: 30000 });

api.interceptors.request.use(config => {
  const token = localStorage.getItem('rawink_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/forgot-password', '/auth/reset-password', '/auth/verify-email'];

api.interceptors.response.use(
  res => res,
  err => {
    const status = err.response?.status;
    const code   = err.response?.data?.code;
    const url    = err.config?.url || '';
    const hadToken = !!localStorage.getItem('rawink_token');

    // Expired / invalid / deactivated session → tell the app once; AuthContext clears state
    // and ProtectedRoute redirects with a message (no hard page reload, no redirect loops).
    if (hadToken && !AUTH_PATHS.some(p => url.startsWith(p)) &&
        (status === 401 || (status === 403 && code === 'DEACTIVATED'))) {
      window.dispatchEvent(new CustomEvent('rawink:session-expired', { detail: { code } }));
    }
    return Promise.reject(err);
  }
);

/** Human-readable message from any axios error (offline, server down, validation…). */
export function errMsg(err, fallback = 'Something went wrong. Please try again.') {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
  if (err?.request && !err?.response) return 'Cannot reach the server. Check your connection and try again.';
  return fallback;
}

export default api;
