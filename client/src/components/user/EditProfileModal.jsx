import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../utils/api';
import { imgUrl } from '../../utils/media';
import styles from './EditProfileModal.module.css';

export default function EditProfileModal({ profile, onClose, onSaved }) {
  const { user, setUser, updateToken } = useAuth();
  const navigate = useNavigate();
  const fileRef = useRef(null);

  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [username, setUsername]       = useState(profile.username || '');
  const [displayName, setDisplayName] = useState(profile.display_name || '');
  const [bio, setBio]                 = useState(profile.bio || '');
  const [showDrafts, setShowDrafts]   = useState(!!profile.showDraftsOnProfile);
  const [error, setError]   = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleAvatarPick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const res = await api.post('/auth/avatar', fd);
      setAvatarUrl(res.data.avatar_url);
      if (user) setUser({ ...user, avatar_url: res.data.avatar_url });
      onSaved({ avatar_url: res.data.avatar_url });
    } catch (err) {
      setError(err.response?.data?.error || 'Photo upload failed. Try a smaller image.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');

    const trimmedUsername = username.trim();
    if (trimmedUsername.length < 3 || trimmedUsername.length > 40) {
      setError('Username must be 3–40 characters.'); return;
    }
    if (!/^[a-zA-Z0-9_.]+$/.test(trimmedUsername)) {
      setError('Username can only contain letters, numbers, periods, and underscores.'); return;
    }
    if (displayName.length > 60) { setError('Display name must be 60 characters or fewer.'); return; }
    if (bio.length > 280)        { setError('Bio must be 280 characters or fewer.'); return; }

    setSaving(true);
    try {
      const res = await api.patch('/users/me/settings', {
        username: trimmedUsername,
        displayName,
        bio,
        showDraftsOnProfile: showDrafts,
      });

      const savedDisplayName = displayName.trim() || res.data.username;
      const usernameChanged  = res.data.username !== profile.username;

      if (user) setUser({ ...user, username: res.data.username, display_name: savedDisplayName });
      if (res.data.token) updateToken(res.data.token);

      onClose();
      if (usernameChanged) {
        // profile lives at /users/:username — the fresh fetch on the new
        // URL picks up every field we just changed, so no need to also
        // patch local state here.
        navigate(`/users/${res.data.username}`, { replace: true });
      } else {
        onSaved({ display_name: savedDisplayName, bio, showDraftsOnProfile: showDrafts });
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const avatar = imgUrl(avatarUrl);
  const initials = (displayName || username || '?')[0]?.toUpperCase();

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <h3>Edit profile</h3>
          <button className={styles.close} onClick={onClose} aria-label="Close">×</button>
        </div>

        {error && <div className={styles.error}>{error}</div>}

        <div className={styles.avatarRow}>
          <button
            type="button"
            className={styles.avatarWrap}
            onClick={() => fileRef.current?.click()}
            title="Change profile picture"
          >
            {avatar
              ? <img src={avatar} alt={username} className={styles.avatarImg} />
              : <div className={styles.avatarInitials}>{initials}</div>
            }
            <div className={styles.avatarOverlay}>{uploadingAvatar ? '…' : 'Change'}</div>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={handleAvatarPick}
          />
          <span className={styles.avatarHint}>Click your photo to change it</span>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Username</label>
            <input
              value={username}
              onChange={e => setUsername(e.target.value)}
              maxLength={40}
            />
          </div>

          <div className="form-group">
            <label>Display name</label>
            <input
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              maxLength={60}
              placeholder={username}
            />
          </div>

          <div className="form-group">
            <label>Bio</label>
            <textarea
              value={bio}
              onChange={e => setBio(e.target.value)}
              maxLength={280}
              rows={3}
              placeholder="Tell people about yourself..."
            />
            <span className={styles.counter}>{bio.length}/280</span>
          </div>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={showDrafts}
              onChange={e => setShowDrafts(e.target.checked)}
            />
            Show upcoming (draft) comics on my public profile
          </label>

          <div className={styles.actions}>
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn accent" disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
