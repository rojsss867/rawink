import { Link } from 'react-router-dom';
import styles from './States.module.css';

export function Skeleton({ w = '100%', h = 16, r = 8, style }) {
  return <div className={styles.skel} style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />;
}

export function CardGridSkeleton({ count = 8 }) {
  return (
    <div className={styles.grid}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i}><Skeleton h={0} style={{ paddingBottom: '140%', height: 'auto' }} r={12} /><Skeleton w="75%" h={14} style={{ marginTop: 10 }} /><Skeleton w="45%" h={12} style={{ marginTop: 6 }} /></div>
      ))}
    </div>
  );
}

export function PageLoader() {
  return <div className={styles.loader} role="status" aria-label="Loading"><span className={styles.spinner} /></div>;
}

export function EmptyState({ title, text, action, to }) {
  return (
    <div className={styles.empty}>
      <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12h8M12 8v8" opacity=".5"/></svg>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && to && <Link to={to} className="btn accent">{action}</Link>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className={styles.empty}>
      <h3>Couldn’t load this</h3>
      <p>{message || 'Something went wrong.'}</p>
      {onRetry && <button className="btn ghost" onClick={onRetry}>Try again</button>}
    </div>
  );
}
