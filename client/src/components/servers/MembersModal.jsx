import { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../utils/api';
import { imgUrl } from '../../utils/media';
import styles from './MembersModal.module.css';

export default function MembersModal({ server, isStaff, onClose, onChange }) {
  const { user } = useAuth();
  const [tab, setTab] = useState('members'); // 'members' | 'requests'

  const [members, setMembers] = useState([]);
  const [query, setQuery] = useState('');
  const [loadingMembers, setLoadingMembers] = useState(true);
  const myRole = server.myRole;

  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(true);

  const [busyId, setBusyId] = useState(null);
  const debounceRef = useRef(null);
  const pollRef = useRef(null);

  const fetchMembers = useCallback(async (q) => {
    try {
      const r = await api.get(`/servers/${server.slug}/members${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      setMembers(r.data.members);
    } catch {}
  }, [server.slug]);

  const fetchRequests = useCallback(async () => {
    try {
      const r = await api.get(`/servers/${server.slug}/join-requests`);
      setRequests(r.data);
    } catch {}
  }, [server.slug]);

  useEffect(() => {
    setLoadingMembers(true);
    fetchMembers('').finally(() => setLoadingMembers(false));
  }, [fetchMembers]);

  useEffect(() => {
    if (!isStaff) return;
    setLoadingRequests(true);
    fetchRequests().finally(() => setLoadingRequests(false));
  }, [isStaff, fetchRequests]);

  // Light polling so joins/leaves/requests show up while the modal is open.
  useEffect(() => {
    pollRef.current = setInterval(() => {
      fetchMembers(query);
      if (isStaff) fetchRequests();
    }, 5000);
    return () => clearInterval(pollRef.current);
  }, [query, isStaff, fetchMembers, fetchRequests]);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchMembers(query), 300);
    return () => clearTimeout(debounceRef.current);
  }, [query, fetchMembers]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const promote = async (userId) => {
    setBusyId(userId);
    try {
      await api.post(`/servers/${server.slug}/members/${userId}/promote`);
      await fetchMembers(query);
      onChange?.();
    } catch {} finally { setBusyId(null); }
  };
  const demote = async (userId) => {
    setBusyId(userId);
    try {
      await api.post(`/servers/${server.slug}/members/${userId}/demote`);
      await fetchMembers(query);
      onChange?.();
    } catch {} finally { setBusyId(null); }
  };
  const remove = async (userId, name) => {
    if (!confirm(`Remove ${name} from ${server.name}?`)) return;
    setBusyId(userId);
    try {
      await api.delete(`/servers/${server.slug}/members/${userId}`);
      await fetchMembers(query);
      onChange?.();
    } catch {} finally { setBusyId(null); }
  };

  const accept = async (userId) => {
    setBusyId(userId);
    try {
      await api.post(`/servers/${server.slug}/join-requests/${userId}/accept`);
      await Promise.all([fetchRequests(), fetchMembers(query)]);
      onChange?.();
    } catch {} finally { setBusyId(null); }
  };
  const reject = async (userId) => {
    setBusyId(userId);
    try {
      await api.post(`/servers/${server.slug}/join-requests/${userId}/reject`);
      await fetchRequests();
      onChange?.();
    } catch {} finally { setBusyId(null); }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <h3>{server.name}</h3>
          <button className={styles.close} onClick={onClose} aria-label="Close">×</button>
        </div>

        {isStaff && (
          <div className={styles.tabs}>
            <button className={`${styles.tab} ${tab === 'members' ? styles.tabActive : ''}`} onClick={() => setTab('members')}>
              Members
            </button>
            <button className={`${styles.tab} ${tab === 'requests' ? styles.tabActive : ''}`} onClick={() => setTab('requests')}>
              Requests
              {requests.length > 0 && <span className={styles.tabBadge}>{requests.length}</span>}
            </button>
          </div>
        )}

        {tab === 'members' ? (
          <>
            <div className={styles.searchWrap}>
              <input
                className={styles.searchInput}
                placeholder="Search members…"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>
            <div className={styles.list}>
              {loadingMembers && <p className={styles.emptyState}>Loading…</p>}
              {!loadingMembers && members.length === 0 && (
                <p className={styles.emptyState}>{query ? 'No members match your search.' : 'No members yet.'}</p>
              )}
              {members.map(m => (
                <div key={m.id} className={styles.row}>
                  <Link to={`/users/${m.username}`} className={styles.avatar} onClick={onClose}>
                    {m.avatar_url
                      ? <img src={imgUrl(m.avatar_url)} alt="" />
                      : <span>{m.username[0].toUpperCase()}</span>
                    }
                  </Link>
                  <Link to={`/users/${m.username}`} className={styles.info} onClick={onClose}>
                    <span className={styles.name}>{m.display_name || m.username}</span>
                    <span className={styles.sub}>@{m.username}</span>
                  </Link>
                  {m.role !== 'member' && (
                    <span className={`${styles.roleTag} ${m.role === 'owner' ? styles.roleOwner : styles.roleAdmin}`}>
                      {m.role}
                    </span>
                  )}
                  {myRole === 'owner' && m.role !== 'owner' && m.id !== user?.id && (
                    <div className={styles.rowActions}>
                      {m.role === 'admin' ? (
                        <button className={styles.actionBtn} disabled={busyId === m.id} onClick={() => demote(m.id)}>Demote</button>
                      ) : (
                        <button className={styles.actionBtn} disabled={busyId === m.id} onClick={() => promote(m.id)}>Promote</button>
                      )}
                      <button className={`${styles.actionBtn} ${styles.danger}`} disabled={busyId === m.id} onClick={() => remove(m.id, m.display_name || m.username)}>Remove</button>
                    </div>
                  )}
                  {myRole === 'admin' && m.role === 'member' && m.id !== user?.id && (
                    <div className={styles.rowActions}>
                      <button className={`${styles.actionBtn} ${styles.danger}`} disabled={busyId === m.id} onClick={() => remove(m.id, m.display_name || m.username)}>Remove</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className={styles.list}>
            {loadingRequests && <p className={styles.emptyState}>Loading…</p>}
            {!loadingRequests && requests.length === 0 && (
              <p className={styles.emptyState}>No pending requests.</p>
            )}
            {requests.map(r => (
              <div key={r.id} className={styles.row}>
                <Link to={`/users/${r.username}`} className={styles.avatar} onClick={onClose}>
                  {r.avatar_url
                    ? <img src={imgUrl(r.avatar_url)} alt="" />
                    : <span>{r.username[0].toUpperCase()}</span>
                  }
                </Link>
                <Link to={`/users/${r.username}`} className={styles.info} onClick={onClose}>
                  <span className={styles.name}>{r.display_name || r.username}</span>
                  <span className={styles.sub}>@{r.username}</span>
                </Link>
                <div className={styles.rowActions}>
                  <button className={`${styles.actionBtn} ${styles.accept}`} disabled={busyId === r.id} onClick={() => accept(r.id)}>Accept</button>
                  <button className={`${styles.actionBtn} ${styles.reject}`} disabled={busyId === r.id} onClick={() => reject(r.id)}>Reject</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
