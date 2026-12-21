import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import { PlayIcon, TrashIcon } from '../components/common/Icons';
import styles from './RecentlyReadPage.module.css';

const API_BASE = import.meta.env.VITE_UPLOADS_URL || '';
function imgUrl(url) {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${API_BASE}${url}`;
}

function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr)) / 1000;
  if (diff < 60)      return 'just now';
  if (diff < 3600)    return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400)   return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function RecentlyReadPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = parseInt(params.get('page') || '1');

  const [history, setHistory] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState(null);

  useEffect(() => { if (!user) navigate('/login'); }, [user, navigate]);

  const fetchHistory = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const r = await api.get('/users/history', { params: { page } });
      setHistory(r.data.history);
      setTotal(r.data.total);
      setPages(r.data.pages);
    } catch {} finally { setLoading(false); }
  }, [page, user]);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  if (!user) return null;

  const removeItem = async (comicId) => {
    setRemovingId(comicId);
    try {
      await api.delete(`/users/history/${comicId}`);
      setHistory(h => h.filter(item => item.comic_id !== comicId));
      setTotal(t => t - 1);
    } catch {} finally { setRemovingId(null); }
  };

  const setPage = (p) => {
    const next = new URLSearchParams(params);
    next.set('page', p);
    setParams(next);
  };

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <h1 className={styles.heroTitle}>Recently Read</h1>
        <p className={styles.heroSub}>
          {loading ? 'Loading…' : `${total} comic${total !== 1 ? 's' : ''} in your history`}
        </p>
      </div>

      {loading ? (
        <div className={styles.list}>
          {[...Array(6)].map((_, i) => <div key={i} className={styles.skeletonRow} />)}
        </div>
      ) : history.length === 0 ? (
        <div className={styles.empty}>
          <p>You haven't read anything yet.</p>
          <Link to="/comics" className="btn accent">Browse Comics</Link>
        </div>
      ) : (
        <div className={styles.list}>
          {history.map(item => {
            const pct = item.total_pages
              ? Math.min(100, Math.round((item.page_num / item.total_pages) * 100))
              : 0;
            return (
              <div key={item.comic_id} className={styles.row}>
                <Link to={`/comics/${item.slug}`} className={styles.coverLink}>
                  <div className={styles.cover}>
                    {item.cover_url
                      ? <img src={imgUrl(item.cover_url)} alt={item.title} loading="lazy" />
                      : <div className={styles.noCover}>{item.title[0]}</div>}
                  </div>
                </Link>

                <div className={styles.rowInfo}>
                  <Link to={`/comics/${item.slug}`} className={styles.rowTitle}>{item.title}</Link>
                  <p className={styles.rowMeta}>
                    Ch.{item.chapter_num}{item.chapter_title ? ` — ${item.chapter_title}` : ''}
                    {item.completed ? ' · finished' : item.total_pages ? ` · page ${item.page_num} of ${item.total_pages}` : ''}
                  </p>
                  <div className={styles.progressTrack}>
                    <div className={styles.progressFill} style={{ width: `${item.completed ? 100 : pct}%` }} />
                  </div>
                  <span className={styles.rowTime}>{timeAgo(item.updated_at)}</span>
                </div>

                <div className={styles.rowActions}>
                  <Link
                    to={`/comics/${item.slug}/chapters/${item.chapter_id}`}
                    className={`btn accent ${styles.resumeBtn}`}
                  >
                    <PlayIcon size={14} /> Resume
                  </Link>
                  <button
                    className={styles.removeBtn}
                    onClick={() => removeItem(item.comic_id)}
                    disabled={removingId === item.comic_id}
                    title="Remove from history"
                  >
                    <TrashIcon size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pages > 1 && (
        <div className={styles.pagination}>
          <button className="btn ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button>
          <span className={styles.pageInfo}>Page {page} of {pages}</span>
          <button className="btn ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next →</button>
        </div>
      )}
    </div>
  );
}
