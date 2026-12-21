import { useState, useRef, useEffect } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../utils/api';
import styles from './Sidebar.module.css';

import { imgUrl as avatarUrl } from '../../utils/media';

export default function Sidebar() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [uploading, setUploading]   = useState(false);
  const [unreadDms, setUnreadDms]   = useState(0);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [scrolled, setScrolled]     = useState(false);
  const fileRef = useRef(null);

  // The mobile top bar starts as a light glass sheet and solidifies once the
  // page scrolls underneath it — most pages scroll at the window level (Chat
  // and Messages scroll their own internal panes instead, so the bar simply
  // stays in its resting state there).
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!user) return;
    const fetchUnread = () => {
      api.get('/messages/unread-count').then(r => setUnreadDms(r.data.count)).catch(() => {});
    };
    const fetchNotifs = () => {
      api.get('/notifications/unread-count').then(r => setUnreadNotifs(r.data.unread)).catch(() => {});
    };
    const tick = () => { if (!document.hidden) { fetchUnread(); fetchNotifs(); } };
    tick();
    const interval = setInterval(tick, 15000);
    window.addEventListener('rawink:notifications', fetchNotifs);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(interval); window.removeEventListener('rawink:notifications', fetchNotifs); document.removeEventListener('visibilitychange', tick); };
  }, [user]);

  const handleLogout = () => { logout(); navigate('/login'); };
  const close = () => setMobileOpen(false);

  const linkClass = ({ isActive }) =>
    `${styles.link} ${isActive ? styles.active : ''}`;

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      await api.post('/auth/avatar', fd);
      // Refresh page so AuthContext re-fetches /me
      await refreshUser();
    } catch {
      window.dispatchEvent(new CustomEvent('rawink:toast', { detail: 'Upload failed. Try a smaller image (max 3 MB).' }));
    } finally {
      setUploading(false);
    }
  };

  const initials = user ? user.username[0].toUpperCase() : '?';
  const avatar   = user ? avatarUrl(user.avatar_url) : null;

  return (
    <>
      {/* Mobile top bar */}
      <div className={`${styles.mobileBar} ${scrolled ? styles.scrolled : ''}`}>
        <span className={styles.mobileLogo}>Raw<em>Ink</em></span>
        <button
          className={`${styles.hamburger} ${mobileOpen ? styles.open : ''}`}
          onClick={() => setMobileOpen(o => !o)}
          aria-label="Toggle menu"
        >
          <span /><span /><span />
        </button>
      </div>

      {/* Backdrop */}
      {mobileOpen && <div className={styles.backdrop} onClick={close} />}

      {/* Sidebar */}
      <aside className={`${styles.sidebar} ${mobileOpen ? styles.sidebarOpen : ''}`}>

        {/* Logo */}
        <div className={styles.logo}>Raw<em>Ink</em></div>

        {/* Nav links */}
        <nav className={styles.nav}>
          <NavLink to="/" end className={linkClass} onClick={close}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 11l9-8 9 8v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/></svg>
            Home
          </NavLink>
          <NavLink to="/comics"           className={linkClass} onClick={close}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M3 9h6M3 15h6"/></svg>
            Comics
          </NavLink>
          <NavLink to="/search"           className={linkClass} onClick={close}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            Search
          </NavLink>
          <NavLink to="/servers"          className={linkClass} onClick={close}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            Community
          </NavLink>
          <NavLink to="/chat"             className={linkClass} onClick={close}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            Chat
          </NavLink>
          {user && (
            <NavLink to="/messages"        className={linkClass} onClick={close}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 8l7.89 5.26a2 2 0 0 0 2.22 0L21 8M5 19h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2z"/></svg>
              Messages
              {unreadDms > 0 && <span className={styles.navBadge}>{unreadDms > 99 ? '99+' : unreadDms}</span>}
            </NavLink>
          )}
          {user && (
            <NavLink to="/bookmarks" className={linkClass} onClick={close}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
              Bookmarks
            </NavLink>
          )}
          {user && (
            <NavLink to="/history" className={linkClass} onClick={close}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              History
            </NavLink>
          )}
          {user && (
            <NavLink to="/creator/dashboard" className={linkClass} onClick={close}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
              Dashboard
            </NavLink>
          )}
          {user && (
            <NavLink to={`/users/${user.username}`} className={linkClass} onClick={close}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              Profile
            </NavLink>
          )}
          {user && (
            <NavLink to="/notifications" className={linkClass} onClick={close}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
              Notifications
              {unreadNotifs > 0 && <span className={styles.navBadge}>{unreadNotifs > 99 ? '99+' : unreadNotifs}</span>}
            </NavLink>
          )}
          {user && ['moderator', 'admin', 'superadmin'].includes(user.role) && (
            <NavLink to="/admin" className={linkClass} onClick={close}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              Admin
            </NavLink>
          )}
        </nav>

        {/* Spacer */}
        <div className={styles.spacer} />

        {/* User section */}
        {user ? (
          <div className={styles.userSection}>
            <div className={styles.avatarWrap} onClick={() => fileRef.current?.click()} title="Change profile picture">
              {avatar
                ? <img src={avatar} alt={user.username} className={styles.avatarImg} />
                : <div className={styles.avatarInitials}>{initials}</div>
              }
              <div className={styles.avatarOverlay}>{uploading ? '...' : 'Edit'}</div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleAvatarChange}
              />
            </div>
            <div className={styles.userInfo}>
              <Link to={`/users/${user.username}`} className={styles.userInfoLink}>
                <span className={styles.username}>{user.username}</span>
                <span className={styles.role}>{user.role}</span>
              </Link>
            </div>
            <Link to="/settings" className={styles.logoutBtn} onClick={close} title="Settings">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </Link>
            <button className={styles.logoutBtn} onClick={handleLogout} title="Log out">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            </button>
          </div>
        ) : (
          <div className={styles.authButtons}>
            <NavLink to="/login"    className={`btn ghost ${styles.authBtn}`} onClick={close}>Log in</NavLink>
            <NavLink to="/register" className={`btn accent ${styles.authBtn}`} onClick={close}>Sign up</NavLink>
          </div>
        )}
      </aside>
    </>
  );
}
