import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../utils/api';
import { imgUrl } from '../utils/media';
import styles from './SearchPage.module.css';

const SearchIcon = () => (
  <svg className={styles.searchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery]     = useState(params.get('q') || '');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const debounceRef = useRef(null);

  useEffect(() => {
    const q = query.trim();

    clearTimeout(debounceRef.current);

    // keep the URL shareable without spamming history entries
    const next = new URLSearchParams(params);
    if (q) next.set('q', q); else next.delete('q');
    setParams(next, { replace: true });

    if (!q) {
      setResults([]);
      setSearched(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const r = await api.get(`/users/search?q=${encodeURIComponent(q)}`);
        setResults(r.data);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
        setSearched(true);
      }
    }, 350);

    return () => clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>Find people</h1>

      <div className={styles.searchWrap}>
        <SearchIcon />
        <input
          className={styles.searchInput}
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search by username, display name, or user ID…"
          autoFocus
        />
        {query && (
          <button className={styles.clearBtn} onClick={() => setQuery('')} aria-label="Clear search">×</button>
        )}
      </div>

      {loading && (
        <div className={styles.resultList}>
          {[...Array(4)].map((_, i) => (
            <div key={i} className={styles.skeletonRow}>
              <div className={styles.skeletonAvatar} />
              <div className={styles.skeletonLines}>
                <div className={styles.skeletonLine} style={{ width: '55%' }} />
                <div className={`${styles.skeletonLine} ${styles.short}`} />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && !query && (
        <p className={styles.state}>Start typing to find someone on RawInk.</p>
      )}

      {!loading && query && searched && results.length === 0 && (
        <p className={styles.state}>No users found for "{query}".</p>
      )}

      {!loading && results.length > 0 && (
        <div className={styles.resultList}>
          {results.map(u => {
            const avatar = imgUrl(u.avatar_url);
            return (
              <Link key={u.id} to={`/users/${u.username}`} className={styles.resultRow}>
                <div className={styles.resultAvatar}>
                  {avatar
                    ? <img src={avatar} alt={u.username} />
                    : <span>{(u.display_name || u.username)[0].toUpperCase()}</span>
                  }
                </div>
                <div className={styles.resultInfo}>
                  <span className={styles.resultDisplayName}>{u.display_name || u.username}</span>
                  <span className={styles.resultUsername}>@{u.username}</span>
                </div>
                {u.role !== 'user' && (
                  <span className={`badge ${u.role} ${styles.resultRole}`}>{u.role}</span>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
