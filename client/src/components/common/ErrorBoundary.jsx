import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('UI crashed:', error, info?.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
        <div>
          <h2 style={{ fontFamily: 'var(--font-display)', marginBottom: 8 }}>Something broke on this page</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 18 }}>The rest of RawInk is fine. Reload to try again.</p>
          <button className="btn accent" onClick={() => { this.setState({ error: null }); window.location.reload(); }}>Reload</button>
        </div>
      </div>
    );
  }
}
