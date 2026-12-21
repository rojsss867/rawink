import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import styles from './SettingsPage.module.css';

export default function SettingsPage() {
  const { user } = useAuth();
  const navigate  = useNavigate();

  useEffect(() => { if (!user) navigate('/login'); }, [user, navigate]);

  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [error, setError]     = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (form.newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (form.newPassword !== form.confirm) {
      setError('New passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.patch('/auth/change-password', {
        currentPassword: form.currentPassword,
        newPassword:     form.newPassword,
      });
      setSuccess(res.data.message || 'Password changed successfully.');
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (!user) return null;

  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>Settings</h1>
      <p className={styles.subheading}>Manage your account, {user.username}.</p>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>Change password</h2>
        <p className={styles.sectionDesc}>
          Choose a strong password you're not using elsewhere.
        </p>

        {error   && <div className={styles.error}>{error}</div>}
        {success && <div className={styles.success}>{success}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Current password</label>
            <input
              type="password"
              placeholder="••••••••"
              value={form.currentPassword}
              onChange={set('currentPassword')}
              required
            />
          </div>
          <div className="form-group">
            <label>New password</label>
            <input
              type="password"
              placeholder="At least 8 characters"
              value={form.newPassword}
              onChange={set('newPassword')}
              required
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
          <div className={styles.actions}>
            <button type="submit" className="btn accent" disabled={loading}>
              {loading ? 'Saving…' : 'Change password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
