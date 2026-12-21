import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
      <div>
        <div style={{ fontSize: 56, fontFamily: 'var(--font-display)', fontWeight: 800, color: 'var(--accent)' }}>404</div>
        <h2 style={{ fontFamily: 'var(--font-display)', margin: '4px 0 8px' }}>Page not found</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 20 }}>That page doesn’t exist or has moved.</p>
        <Link to="/" className="btn accent">Back to home</Link>
      </div>
    </div>
  );
}
