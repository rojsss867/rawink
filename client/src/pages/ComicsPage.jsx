import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import { PlayIcon } from '../components/common/Icons';
import Reveal from '../components/common/Reveal';
import styles from './ComicsPage.module.css';

const API_BASE = import.meta.env.VITE_UPLOADS_URL || '';
function imgUrl(url) {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${API_BASE}${url}`;
}

const STYLES   = ['manga','manhua','manhwa','webtoon','western','graphic_novel','indie'];
const STATUSES = ['ongoing','completed','hiatus','dropped'];

/* A clickable author name that lives inside a card that's already a <Link> —
   using a real <Link> here would nest anchors, so we navigate manually and
   stop the click from also triggering the parent card's link. */
function AuthorLink({ username, className }) {
  const navigate = useNavigate();
  return (
    <span
      className={className}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); navigate(`/users/${username}`); }}
    >
      {username}
    </span>
  );
}
const SORTS    = [
  { value: 'popular', label: 'Popular' },
  { value: 'newest',  label: 'Newest'  },
  { value: 'updated', label: 'Updated' },
  { value: 'az',      label: 'A–Z'    },
];

export default function ComicsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [comics,   setComics]   = useState([]);
  const [trending, setTrending] = useState([]);
  const [continueReading, setContinueReading] = useState([]);
  const [total,    setTotal]    = useState(0);
  const [pages,    setPages]    = useState(1);
  const [loading,  setLoading]  = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const q      = params.get('q')      || '';
  const genre  = params.get('genre')  || '';
  const style  = params.get('style')  || '';
  const status = params.get('status') || '';
  const sort   = params.get('sort')   || 'popular';
  const page   = parseInt(params.get('page') || '1');

  const set = (key, val) => {
    const next = new URLSearchParams(params);
    if (val) next.set(key, val); else next.delete(key);
    next.delete('page');
    setParams(next);
  };

  const fetchComics = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get('/comics', { params: { q, genre, style, status, sort, page } });
      setComics(r.data.comics);
      setTotal(r.data.total);
      setPages(r.data.pages);
    } catch {} finally { setLoading(false); }
  }, [q, genre, style, status, sort, page]);

  useEffect(() => { fetchComics(); }, [fetchComics]);

  useEffect(() => {
    api.get('/comics/trending').then(r => setTrending(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) { setContinueReading([]); return; }
    api.get('/users/continue-reading', { params: { limit: 12 } })
      .then(r => setContinueReading(r.data))
      .catch(() => {});
  }, [user]);

  const hasFilters = q || genre || style || status;

  return (
    <div className={styles.page}>
      <div className={styles.hero}>
        <h1 className={styles.heroTitle}>Read Comics</h1>
        <p className={styles.heroSub}>Discover manga, manhwa, webtoons and more from independent creators.</p>
        <div className={styles.searchRow}>
          <div className={styles.searchWrap}>
            
            <input
              className={styles.searchInput}
              value={q}
              onChange={e => set('q', e.target.value)}
              placeholder="Search by title…"
            />
            {q && <button className={styles.clearBtn} onClick={() => set('q', '')}>x</button>}
          </div>
          {user && (
            <Link to="/creator/dashboard" className={`btn accent ${styles.createBtn}`}>
              + Publish Comic
            </Link>
          )}
        </div>
      </div>

      <div className={styles.body}>
        <button className={styles.filterToggle} onClick={() => setFiltersOpen(o => !o)}>
          Filters & Sort {filtersOpen ? ' ▲' : ' ▼'}
        </button>

        <aside className={`${styles.sidebar} ${filtersOpen ? styles.sidebarOpen : ''}`}>
          <div className={styles.filterGroup}>
            <h3 className={styles.filterTitle}>Sort by</h3>
            {SORTS.map(s => (
              <button
                key={s.value}
                className={`${styles.filterBtn} ${sort === s.value ? styles.filterActive : ''}`}
                onClick={() => set('sort', s.value)}
              >{s.label}</button>
            ))}
          </div>

          <div className={styles.filterGroup}>
            <h3 className={styles.filterTitle}>Style</h3>
            <button className={`${styles.filterBtn} ${!style ? styles.filterActive : ''}`} onClick={() => set('style', '')}>All</button>
            {STYLES.map(s => (
              <button key={s} className={`${styles.filterBtn} ${style === s ? styles.filterActive : ''}`} onClick={() => set('style', s)}>
                {s.replace('_', ' ')}
              </button>
            ))}
          </div>

          <div className={styles.filterGroup}>
            <h3 className={styles.filterTitle}>Status</h3>
            <button className={`${styles.filterBtn} ${!status ? styles.filterActive : ''}`} onClick={() => set('status', '')}>All</button>
            {STATUSES.map(s => (
              <button key={s} className={`${styles.filterBtn} ${status === s ? styles.filterActive : ''}`} onClick={() => set('status', s)}>
                {s}
              </button>
            ))}
          </div>

          {hasFilters && (
            <button className={`btn ghost ${styles.clearAll}`} onClick={() => setParams({})}>
              Clear all filters
            </button>
          )}
        </aside>

        <div className={styles.main}>
          {!hasFilters && page === 1 && continueReading.length > 0 && (
            <section className={styles.continueSection}>
              <h2 className={styles.sectionTitle}>Continue Reading</h2>
              <div className={styles.continueGrid}>
                {continueReading.map(item => {
                  const pct = item.total_pages
                    ? Math.min(100, Math.round((item.page_num / item.total_pages) * 100))
                    : 0;
                  const targetChapter = item.completed && item.next_chapter_id
                    ? item.next_chapter_id
                    : item.chapter_id;
                  return (
                    <Link
                      key={item.comic_id}
                      to={`/comics/${item.slug}/chapters/${targetChapter}`}
                      className={styles.continueCard}
                    >
                      <div className={styles.continueCover}>
                        {item.cover_url
                          ? <img src={imgUrl(item.cover_url)} alt={item.title} loading="lazy" />
                          : <div className={styles.noCover}>{item.title[0]}</div>}
                        <div className={styles.continuePlayBadge}><PlayIcon size={20} /></div>
                        <div className={styles.continueProgressTrack}>
                          <div className={styles.continueProgressFill} style={{ width: `${item.completed ? 100 : pct}%` }} />
                        </div>
                      </div>
                      <div className={styles.continueInfo}>
                        <span className={styles.continueTitle}>{item.title}</span>
                        <span className={styles.continueMeta}>
                          {item.completed && item.next_chapter_id
                            ? 'Up next'
                            : `Ch.${item.chapter_num}`}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {!hasFilters && page === 1 && trending.length > 0 && (
            <section className={styles.trendingSection}>
              <h2 className={styles.sectionTitle}> Trending</h2>
              <div className={styles.trendingGrid}>
                {trending.map(c => (
                  <Link key={c.id} to={`/comics/${c.slug}`} className={styles.trendCard}>
                    <div className={styles.trendCover}>
                      {c.cover_url
                        ? <img src={imgUrl(c.cover_url)} alt={c.title} />
                        : <div className={styles.noCover}>{c.title[0]}</div>}
                    </div>
                    <div className={styles.trendInfo}>
                      <span className={styles.trendTitle}>{c.title}</span>
                      <span className={styles.trendMeta}>by <AuthorLink username={c.author} className={styles.authorLink} /></span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <div className={styles.resultsHeader}>
            <span className={styles.resultCount}>
              {loading ? 'Loading…' : `${total} comic${total !== 1 ? 's' : ''}`}
              {hasFilters && ' found'}
            </span>
          </div>

          {loading ? (
            <div className={styles.grid}>
              {[...Array(12)].map((_, i) => <div key={i} className={styles.skeleton} />)}
            </div>
          ) : comics.length === 0 ? (
            <div className={styles.empty}>
              
              <p>{hasFilters ? 'No comics match your filters.' : 'No comics published yet.'}</p>
              {user && <Link to="/creator/dashboard" className="btn accent">Be the first to publish</Link>}
            </div>
          ) : (
            <div className={styles.grid}>
              {comics.map((c, i) => (
                <Reveal key={c.id} delay={(i % 10) * 45}>
                  <ComicCard comic={c} />
                </Reveal>
              ))}
            </div>
          )}

          {pages > 1 && (
            <div className={styles.pagination}>
              <button
                className="btn ghost"
                disabled={page <= 1}
                onClick={() => { const n = new URLSearchParams(params); n.set('page', page - 1); setParams(n); }}
              >← Prev</button>
              <span className={styles.pageInfo}>Page {page} of {pages}</span>
              <button
                className="btn ghost"
                disabled={page >= pages}
                onClick={() => { const n = new URLSearchParams(params); n.set('page', page + 1); setParams(n); }}
              >Next →</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ComicCard({ comic }) {
  return (
    <Link to={`/comics/${comic.slug}`} className={styles.card}>
      <div className={styles.cover}>
        {comic.cover_url
          ? <img src={imgUrl(comic.cover_url)} alt={comic.title} loading="lazy" />
          : <div className={styles.noCover}>{comic.title[0]}</div>}
        {comic.is_mature && <span className={styles.matureBadge}>18+</span>}
        <div className={styles.coverOverlay}>
          <span className={styles.viewCount}>{comic.view_count.toLocaleString()} views</span>
        </div>
      </div>
      <div className={styles.cardInfo}>
        <h3 className={styles.cardTitle}>{comic.title}</h3>
        <p className={styles.cardAuthor}>by <AuthorLink username={comic.author} className={styles.authorLink} /></p>
        <div className={styles.cardMeta}>
          {comic.genre && <span className={styles.tag}>{comic.genre}</span>}
          <span className={`${styles.tag} ${styles[comic.status]}`}>{comic.status}</span>
          <span className={styles.chCount}>{comic.chapter_count} ch</span>
        </div>
      </div>
    </Link>
  );
}
