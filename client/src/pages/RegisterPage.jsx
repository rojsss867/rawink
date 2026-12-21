import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errMsg } from '../utils/api';
import styles from './AuthPage.module.css';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate     = useNavigate();
  const [form, setForm]   = useState({ username: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const result = await register(form.username, form.email, form.password);
      if (result.needsVerification) { setNotice(result.message); return; }
      navigate(result.user.role === 'superadmin' ? '/admin' : '/');
    } catch (err) {
      setError(errMsg(err, 'Registration failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.panel}>
        <div className={styles.logoBlock}>
          <div className={styles.logo}>Raw<em>Ink</em></div>
          <p className={styles.tagline}>Join the community</p>
        </div>

        <h2 className={styles.heading}>Create your account</h2>

        {error && <div className={styles.error}>{error}</div>}

        {notice && <div className={styles.error} style={{ background: 'rgba(62,207,142,.1)', color: '#3ecf8e', borderColor: 'rgba(62,207,142,.3)' }}>{notice} <Link to="/login">Go to login</Link></div>}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Username</label>
            <input
              type="text"
              placeholder="coolcreator42"
              value={form.username}
              onChange={set('username')}
              minLength={3}
              maxLength={40}
              required
              autoFocus
            />
          </div>
          <div className="form-group">
            <label>Email</label>
            <input
              type="email"
              placeholder="you@example.com"
              value={form.email}
              onChange={set('email')}
              required
            />
          </div>
          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              placeholder="At least 8 characters"
              value={form.password}
              onChange={set('password')}
              minLength={8}
              required
            />
          </div>
          <button
            type="submit"
            className="btn accent"
            style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
            disabled={loading}
          >
            {loading ? 'Creating account…' : 'Sign up'}
          </button>
        </form>

        <div className={styles.switchLink}>
          Already have an account? <Link to="/login">Log in</Link>
        </div>

        <p className={styles.firstNote}>
          The first account registered becomes the <strong>Super Admin</strong>.
        </p>
      </div>
    </div>
  );
}
