import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api, { errMsg } from '../utils/api';
import styles from './AuthPage.module.css';

export default function LoginPage() {
  const { login, sessionNotice, clearSessionNotice } = useAuth();
  const navigate  = useNavigate();
  const location  = useLocation();
  const [unverified, setUnverified] = useState(false);
  const [info, setInfo] = useState('');
  const [form, setForm]   = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = key => e => { clearSessionNotice(); setForm(f => ({ ...f, [key]: e.target.value })); };

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(form.email, form.password);
      const dest = location.state?.from;
      navigate(dest || (user.role === 'superadmin' || user.role === 'admin' ? '/admin' : '/'), { replace: true });
    } catch (err) {
      setUnverified(err.response?.data?.code === 'EMAIL_NOT_VERIFIED');
      setError(errMsg(err, 'Login failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.panel}>
        <div className={styles.logoBlock}>
          <div className={styles.logo}>Raw<em>Ink</em></div>
          <p className={styles.tagline}>Your manga & comics platform</p>
        </div>

        <h2 className={styles.heading}>Welcome back</h2>

        {sessionNotice && !error && <div className={styles.error}>{sessionNotice}</div>}
        {info && <div className={styles.error} style={{ background: 'rgba(62,207,142,.1)', color: '#3ecf8e', borderColor: 'rgba(62,207,142,.3)' }}>{info}</div>}
        {error && <div className={styles.error}>{error}
          {unverified && form.email && (
            <button type="button" className="btn ghost" style={{ marginTop: 8 }} onClick={async () => {
              try { const r = await api.post('/auth/resend-verification', { email: form.email }); setInfo(r.data.message); setError(''); }
              catch (e) { setError(errMsg(e)); }
            }}>Resend verification email</button>
          )}
        </div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Email</label>
            <input
              type="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={set('email')}
              required
              autoFocus
            />
          </div>
          <div className="form-group">
            <label>
              Password
              <Link
                to="/forgot-password"
                style={{ float: 'right', fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}
              >
                Forgot password?
              </Link>
            </label>
            <input
              type="password"
              placeholder="••••••••"
              value={form.password}
              onChange={set('password')}
              required
            />
          </div>
          <button
            type="submit"
            className="btn accent"
            style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
            disabled={loading}
          >
            {loading ? 'Logging in…' : 'Log in'}
          </button>
        </form>

        <div className={styles.switchLink}>
          New to RawInk? <Link to="/register">Create an account</Link>
        </div>
      </div>
    </div>
  );
}
