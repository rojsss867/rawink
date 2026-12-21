import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import { BookmarkIcon } from '../components/common/Icons';
import styles from './BookmarksPage.module.css';

const API_BASE = import.meta.env.VITE_UPLOADS_URL || '';
function imgUrl(url) {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${API_BASE}${url}`;
}

export default function BookmarksPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = parseInt(params.get('page') || '1');

  const [bookmarks, setBookmarks] = useState([]);
  const [total, setTotal]   = useState(0);
  const [pages, setPages]   = useState(1);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState(null);

  useEffect(() => { if (!user) navigate('/login'); }, [user, navigate]);

  const fetchBookmarks = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const r = await api.get('/users/bookmarks', { params: { page } });
      setBookmarks(r.data.bookmarks);
      setTotal(r.data.total);
      setPages(r.data.pages);
    } catch {} finally { setLoading(false); }
  }, [page, user]);

  useEffect(() => { fetchBookmarks(); }, [fetchBookmarks]);

  if (!user) return null;

  const removeBookmark = async (slug, comicId) => {
    setRemovingId(comicId);
    try {
      await api.delete(`/comics/${slug}/bookmark`);
      setBookmarks(bs => bs.filter(b => b.id !== comicId));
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
        <h1 className={styles.heroTitle}>Bookmarks</h1>
        <p className={styles.heroSub}>
          {loading ? 'Loading…' : `${total} comic${total !== 1 ? 's' : ''} saved`}
        </p>
      </div>

      {loading ? (
        <div className={styles.grid}>
          {[...Array(8)].map((_, i) => <div key={i} className={styles.skeleton} />)}
        </div>
      ) : bookmarks.length === 0 ? (
        <div className={styles.empty}>
          <BookmarkIcon size={40} />
          <p>You haven't bookmarked any comics yet.</p>
          <Link to="/comics" className="btn accent">Browse Comics</Link>
        </div>
      ) : (
        <div className={styles.grid}>
          {bookmarks.map(c => (
            <div key={c.id} className={styles.card}>
              <Link to={`/comics/${c.slug}`} className={styles.coverLink}>
                <div className={styles.cover}>
                  {c.cover_url
                    ? <img src={imgUrl(c.cover_url)} alt={c.title} loading="lazy" />
                    : <div className={styles.noCover}>{c.title[0]}</div>}
                </div>
              </Link>
              <div className={styles.cardInfo}>
                <Link to={`/comics/${c.slug}`} className={styles.cardTitle}>{c.title}</Link>
                <p className={styles.cardAuthor}>by <Link to={`/users/${c.author}`} className={styles.authorLink} onClick={e => e.stopPropagation()}>{c.author}</Link></p>
                <div className={styles.cardMeta}>
                  <span className={`${styles.tag} ${styles[c.status]}`}>{c.status}</span>
                  <span className={styles.chCount}>{c.chapter_count} ch</span>
                </div>
              </div>
              <button
                className={styles.removeBtn}
                onClick={() => removeBookmark(c.slug, c.id)}
                disabled={removingId === c.id}
                title="Remove bookmark"
              >
                {removingId === c.id ? 'Removing…' : 'Remove'}
              </button>
            </div>
          ))}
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
