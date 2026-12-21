import { Link } from 'react-router-dom';

export default function AccessDenied({ needed }) {
  return (
    <div style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
      <div style={{ maxWidth: 420 }}>
        <div style={{ fontSize: 56, fontFamily: 'var(--font-display)', fontWeight: 800, color: 'var(--accent)' }}>403</div>
        <h2 style={{ fontFamily: 'var(--font-display)', margin: '4px 0 8px' }}>Access denied</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 20 }}>
          You don’t have permission to view this page{needed ? ` (requires ${needed} access)` : ''}.
        </p>
        <Link to="/" className="btn accent">Back to home</Link>
      </div>
    </div>
  );
}
