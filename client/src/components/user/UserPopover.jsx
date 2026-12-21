import { useState, useEffect, useRef } from 'react';
import api from '../../utils/api';
import UserCard from './UserCard';
import styles from './UserPopover.module.css';

/**
 * Wraps any trigger element (e.g. a username) — clicking it loads and
 * shows a compact UserCard in a floating popover. Click outside to close.
 */
export default function UserPopover({ username, children, className = '' }) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleClick = (e) => {
    e.stopPropagation();
    setOpen(o => !o);
    if (!profile && !loading) {
      setLoading(true);
      api.get(`/users/${username}/profile`)
        .then(r => setProfile(r.data))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  };

  return (
    <span className={`${styles.wrap} ${className}`} ref={wrapRef}>
      <span className={styles.trigger} onClick={handleClick}>{children}</span>
      {open && (
        <div className={styles.popover}>
          {loading && !profile && <div className={styles.loadingBox}>Loading...</div>}
          {profile && <UserCard profile={profile} compact linkToProfile />}
        </div>
      )}
    </span>
  );
}
