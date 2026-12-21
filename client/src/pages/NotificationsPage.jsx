import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { errMsg } from '../utils/api';
import { imgUrl } from '../utils/media';
import { timeAgo } from '../utils/time';
import { useToast } from '../components/common/Toast';
import { Skeleton, EmptyState, ErrorState } from '../components/common/States';

export default function NotificationsPage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const toast = useToast();
  const navigate = useNavigate();

  const load = useCallback(() => {
    api.get('/notifications?limit=60').then(r => setItems(r.data.notifications)).catch(e => setError(errMsg(e)));
  }, []);
  useEffect(() => { load(); }, [load]);

  const open = async n => {
    if (!n.is_read) { api.post(`/notifications/${n.id}/read`).catch(() => {}); setItems(l => l.map(x => x.id === n.id ? { ...x, is_read: 1 } : x)); window.dispatchEvent(new Event('rawink:notifications')); }
    if (n.link) navigate(n.link);
  };
  const readAll = async () => { try { await api.post('/notifications/read-all'); setItems(l => l.map(x => ({ ...x, is_read: 1 }))); window.dispatchEvent(new Event('rawink:notifications')); } catch (e) { toast.error(errMsg(e)); } };
  const remove = async (e, n) => { e.stopPropagation(); try { await api.delete(`/notifications/${n.id}`); setItems(l => l.filter(x => x.id !== n.id)); window.dispatchEvent(new Event('rawink:notifications')); } catch (er) { toast.error(errMsg(er)); } };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '28px 16px 64px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
        <h1 style={{ font: '800 26px var(--font-display)' }}>Notifications</h1>
        {items?.some(n => !n.is_read) && <button className="btn ghost" onClick={readAll}>Mark all read</button>}
      </div>
      {error ? <ErrorState message={error} onRetry={() => { setError(''); load(); }} /> : !items ? <Skeleton h={220} r={14} /> : !items.length ? (
        <EmptyState title="You're all caught up" text="New chapters, comments and account updates show up here." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.map(n => (
            <div key={n.id} onClick={() => open(n)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && open(n)}
              style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', borderRadius: 12, cursor: 'pointer',
                background: n.is_read ? 'var(--bg-surface)' : 'var(--accent-muted)', border: 'var(--border-subtle)' }}>
              {n.actor_avatar ? <img src={imgUrl(n.actor_avatar)} alt="" style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover' }} />
                : <span style={{ width: 38, height: 38, borderRadius: '50%', background: 'var(--bg-elevated)', display: 'grid', placeItems: 'center', fontWeight: 700 }}>{(n.actor_username || 'R')[0].toUpperCase()}</span>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: n.is_read ? 500 : 700, fontSize: 14 }}>{n.title}</div>
                {n.body && <div style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 2 }}>{n.body}</div>}
                <div style={{ color: 'var(--text-muted)', fontSize: 11.5, marginTop: 3 }}>{timeAgo(n.created_at)}</div>
              </div>
              <button aria-label="Dismiss" className="btn ghost" style={{ padding: '4px 10px' }} onClick={e => remove(e, n)}>✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
