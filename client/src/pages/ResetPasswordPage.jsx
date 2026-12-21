import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import styles from './AuthPage.module.css';

export default function ResetPasswordPage() {
  const { token } = useParams();
  const navigate   = useNavigate();

  const [checking, setChecking] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);

  const [form, setForm]       = useState({ password: '', confirm: '' });
  const [error, setError]     = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get(`/auth/reset-password/${token}`)
      .then(r => setTokenValid(!!r.data.valid))
      .catch(() => setTokenValid(false))
      .finally(() => setChecking(false));
  }, [token]);

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');

    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (form.password !== form.confirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await api.post(`/auth/reset-password/${token}`, { password: form.password });
      setSuccess(true);
      setTimeout(() => navigate('/login'), 2500);
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  let body;

  if (checking) {
    body = <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>Checking your reset link…</p>;
  } else if (success) {
    body = (
      <>
        <div className={styles.firstNote}>
          Your password has been reset. Redirecting you to log in…
        </div>
        <div className={styles.switchLink} style={{ marginTop: 20 }}>
          <Link to="/login">Go to log in now</Link>
        </div>
      </>
    );
  } else if (!tokenValid) {
    body = (
      <>
        <div className={styles.error}>
          This reset link is invalid or has expired.
        </div>
        <div className={styles.switchLink} style={{ marginTop: 20 }}>
          <Link to="/forgot-password">Request a new link</Link>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 20 }}>
          Choose a new password for your account.
        </p>

        {error && <div className={styles.error}>{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>New password</label>
            <input
              type="password"
              placeholder="••••••••"
              value={form.password}
              onChange={set('password')}
              required
              autoFocus
            />
          </div>
          <div className="form-group">
            <label>Confirm new password</label>
            <input
              type="password"
              placeholder="••••••••"
              value={form.confirm}
              onChange={set('confirm')}
              required
            />
          </div>
          <button
            type="submit"
            className="btn accent"
            style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
            disabled={loading}
          >
            {loading ? 'Resetting…' : 'Reset password'}
          </button>
        </form>
      </>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.panel}>
        <div className={styles.logoBlock}>
          <div className={styles.logo}>Raw<em>Ink</em></div>
          <p className={styles.tagline}>Your manga & comics platform</p>
        </div>

        <h2 className={styles.heading}>Reset your password</h2>

        {body}
      </div>
    </div>
  );
}
