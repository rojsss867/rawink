import { Link } from 'react-router-dom';
import { imgUrl } from '../../utils/media';
import styles from './ComicCard.module.css';

/** Cover card used across the site. `progress` = { page_num, total_pages, completed } for reading status. */
export default function ComicCard({ comic, progress, href }) {
  const cover = imgUrl(comic.cover_url);
  const pct = progress?.total_pages ? Math.min(100, Math.round((progress.page_num / progress.total_pages) * 100)) : 0;
  return (
    <Link to={href || `/comics/${comic.slug}`} className={styles.card}>
      <div className={styles.cover}>
        {cover
          ? <img src={cover} alt="" loading="lazy" decoding="async" />
          : <div className={styles.noCover}>{comic.title?.[0]?.toUpperCase()}</div>}
        {comic.avg_rating ? <span className={styles.rating}>★ {Number(comic.avg_rating).toFixed(1)}</span> : null}
        {comic.is_mature ? <span className={styles.mature}>18+</span> : null}
        {progress && (
          <>
            <span className={styles.status}>{progress.completed ? 'Finished' : `Ch. ${Number(progress.chapter_num ?? 0) || ''} · p.${progress.page_num}`.replace(' Ch.  ·', '')}</span>
            <div className={styles.bar}><i style={{ width: `${progress.completed ? 100 : pct}%` }} /></div>
          </>
        )}
      </div>
      <div className={styles.title}>{comic.title}</div>
      <div className={styles.meta}>{[comic.author, comic.genre?.split(',')[0]?.trim()].filter(Boolean).join(' · ')}</div>
    </Link>
  );
}
