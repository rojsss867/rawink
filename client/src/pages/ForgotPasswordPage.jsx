import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';
import styles from './AuthPage.module.css';

export default function ForgotPasswordPage() {
  const [email, setEmail]     = useState('');
  const [error, setError]     = useState('');
  const [sent, setSent]       = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email });
      // Always show the same success state — the backend intentionally
      // doesn't reveal whether the email is registered.
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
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

        <h2 className={styles.heading}>Forgot your password?</h2>

        {sent ? (
          <>
            <div className={styles.firstNote}>
              If an account with that email exists, we've sent a link to reset your
              password. It expires in 30 minutes — check your inbox (and spam folder).
            </div>
            <div className={styles.switchLink} style={{ marginTop: 20 }}>
              <Link to="/login">Back to log in</Link>
            </div>
          </>
        ) : (
          <>
            <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 20 }}>
              Enter the email address on your account and we'll send you a link to reset your password.
            </p>

            {error && <div className={styles.error}>{error}</div>}

            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label>Email</label>
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <button
                type="submit"
                className="btn accent"
                style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
                disabled={loading}
              >
                {loading ? 'Sending…' : 'Send reset link'}
              </button>
            </form>

            <div className={styles.switchLink}>
              <Link to="/login">Back to log in</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
