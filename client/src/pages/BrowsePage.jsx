import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import UserPopover from '../components/user/UserPopover';
import styles from './BrowsePage.module.css';

export default function BrowsePage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [servers,    setServers]    = useState([]);
  const [query,      setQuery]      = useState('');
  const [loading,    setLoading]    = useState(true);
  const [joining,    setJoining]    = useState({});  // slug -> true
  const [joined,     setJoined]     = useState({});  // slug -> true
  const [requested,  setRequested]  = useState({});  // slug -> true
  const [myServers,  setMyServers]  = useState([]);

  const fetchServers = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const r = await api.get(`/servers${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      setServers(r.data);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchServers(); }, []);

  useEffect(() => {
    if (!user) return;
    api.get('/servers/mine').then(r => {
      const slugs = {};
      r.data.forEach(s => slugs[s.slug] = true);
      setMyServers(r.data);
      setJoined(slugs);
    }).catch(() => {});
  }, [user]);

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => fetchServers(query), 350);
    return () => clearTimeout(t);
  }, [query]);

  const joinServer = async (slug) => {
    if (!user) { navigate('/login'); return; }
    setJoining(prev => ({ ...prev, [slug]: true }));
    try {
      const r = await api.post(`/servers/${slug}/join`);
      if (r.data.requested) {
        setRequested(prev => ({ ...prev, [slug]: true }));
      } else {
        setJoined(prev => ({ ...prev, [slug]: true }));
      }
    } catch {} finally {
      setJoining(prev => ({ ...prev, [slug]: false }));
    }
  };

  const cancelRequest = async (slug) => {
    setJoining(prev => ({ ...prev, [slug]: true }));
    try {
      await api.delete(`/servers/${slug}/join-requests/mine`);
      setRequested(prev => ({ ...prev, [slug]: false }));
    } catch {} finally {
      setJoining(prev => ({ ...prev, [slug]: false }));
    }
  };

  const openServer = (slug) => navigate('/chat');

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <h1 className={styles.heroTitle}>Find Your Community</h1>
        <p className={styles.heroSub}>Browse public waves, discover communities, and join the conversation.</p>

        <div className={styles.searchWrap}>
          
          <input
            className={styles.searchInput}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search waves by name or topic…"
          />
          {query && (
            <button className={styles.clearBtn} onClick={() => setQuery('')}>x</button>
          )}
        </div>
      </div>

      <div className={styles.content}>
        {loading ? (
          <div className={styles.loadingGrid}>
            {[...Array(8)].map((_, i) => <div key={i} className={styles.skeleton} />)}
          </div>
        ) : servers.length === 0 ? (
          <div className={styles.empty}>
            
            <p>{query ? `No waves found for "${query}"` : 'No public waves yet.'}</p>
            {user && (
              <button className="btn accent" onClick={() => navigate('/chat')}>
                Create the First One
              </button>
            )}
          </div>
        ) : (
          <>
            <p className={styles.resultCount}>
              {query ? `${servers.length} result${servers.length !== 1 ? 's' : ''} for "${query}"` : `${servers.length} public wave${servers.length !== 1 ? 's' : ''}`}
            </p>
            <div className={styles.grid}>
              {servers.map(s => (
                <ServerCard
                  key={s.id}
                  server={s}
                  isMember={!!joined[s.slug]}
                  isRequested={!!requested[s.slug]}
                  joining={!!joining[s.slug]}
                  onJoin={() => joinServer(s.slug)}
                  onCancelRequest={() => cancelRequest(s.slug)}
                  onOpen={() => openServer(s.slug)}
                  user={user}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ServerCard({ server, isMember, isRequested, joining, onJoin, onCancelRequest, onOpen, user }) {
  const initials = server.name.slice(0, 2).toUpperCase();
  const ago = timeAgo(server.created_at);

  return (
    <div className={styles.card}>
      <div className={styles.cardIcon} style={{ background: server.icon_color }}>
        {server.icon_letter || initials}
      </div>
      <div className={styles.cardBody}>
        <div className={styles.cardTitle}>
          {server.name}
          {!!server.require_approval && <span className={styles.privateTag}>Private</span>}
        </div>
        {server.description && (
          <p className={styles.cardDesc}>{server.description}</p>
        )}
        <div className={styles.cardMeta}>
          <span className={styles.metaChip}>
            <span className={styles.dot} /> {server.member_count} member{server.member_count !== 1 ? 's' : ''}
          </span>
          <span className={styles.metaChip}>
            by <UserPopover username={server.owner}><span className={styles.ownerLink}>{server.owner}</span></UserPopover>
          </span>
          <span className={styles.metaChip}>{ago}</span>
        </div>
      </div>
      <div className={styles.cardAction}>
        {isMember ? (
          <button className="btn ghost" onClick={onOpen}>Open</button>
        ) : isRequested ? (
          <button className="btn ghost" onClick={onCancelRequest} disabled={joining}>
            {joining ? '…' : 'Cancel request'}
          </button>
        ) : (
          <button className="btn accent" onClick={onJoin} disabled={joining}>
            {joining ? 'Joining…' : server.require_approval ? 'Request to Join' : 'Join'}
          </button>
        )}
      </div>
    </div>
  );
}

function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr)) / 1000;
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString([], { month: 'short', year: 'numeric' });
}
