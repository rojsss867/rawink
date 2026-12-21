import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import api from '../utils/api';

const AuthContext = createContext(null);

export const ROLE_LEVELS = { user: 0, creator: 1, moderator: 2, admin: 3, superadmin: 4 };

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');

  // Rehydrate the session on every page load / refresh.
  useEffect(() => {
    const token = localStorage.getItem('rawink_token');
    if (!token) { setLoading(false); return; }
    api.get('/auth/me')
      .then(res => setUser(res.data))
      .catch(err => {
        const s = err.response?.status;
        if (s === 401 || s === 403) localStorage.removeItem('rawink_token');   // truly invalid
        // network error / 503: keep the token so a refresh works once the backend is back
      })
      .finally(() => setLoading(false));
  }, []);

  // Session expired / account deactivated while the app is open.
  useEffect(() => {
    const onExpired = e => {
      localStorage.removeItem('rawink_token');
      setUser(null);
      setSessionNotice(e.detail?.code === 'DEACTIVATED' ? 'Your account has been deactivated.' : 'Your session expired. Please log in again.');
    };
    window.addEventListener('rawink:session-expired', onExpired);
    return () => window.removeEventListener('rawink:session-expired', onExpired);
  }, []);

  // Keep logged-in state in sync across browser tabs.
  useEffect(() => {
    const onStorage = e => { if (e.key === 'rawink_token' && !e.newValue) setUser(null); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Online-presence heartbeat.
  useEffect(() => {
    if (!user) return;
    const ping = () => { if (!document.hidden) api.post('/auth/heartbeat').catch(() => {}); };
    ping();
    const t = setInterval(ping, 30000);
    return () => clearInterval(t);
  }, [user?.id]);

  const login = useCallback(async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('rawink_token', res.data.token);
    setSessionNotice('');
    setUser(res.data.user);
    return res.data.user;
  }, []);

  /** Returns { user } when logged in immediately, or { needsVerification, message }. */
  const register = useCallback(async (username, email, password) => {
    const res = await api.post('/auth/register', { username, email, password });
    if (res.data.token) {
      localStorage.setItem('rawink_token', res.data.token);
      setUser(res.data.user);
      return { user: res.data.user };
    }
    return { needsVerification: true, message: res.data.message };
  }, []);

  const logout = useCallback(() => {
    api.post('/auth/logout').catch(() => {});
    localStorage.removeItem('rawink_token');
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try { const res = await api.get('/auth/me'); setUser(res.data); return res.data; } catch { return null; }
  }, []);

  const updateToken = useCallback(token => { if (token) localStorage.setItem('rawink_token', token); }, []);

  const value = useMemo(() => {
    const hasRole = min => !!user && (ROLE_LEVELS[user.role] ?? 0) >= (ROLE_LEVELS[min] ?? 99);
    return {
      user, loading, setUser, sessionNotice, clearSessionNotice: () => setSessionNotice(''),
      login, register, logout, refreshUser, updateToken,
      hasRole, isCreator: () => hasRole('creator'), isModerator: () => hasRole('moderator'),
      isAdmin: () => hasRole('admin'), isSuperAdmin: () => hasRole('superadmin'),
    };
  }, [user, loading, sessionNotice, login, register, logout, refreshUser, updateToken]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
