import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errMsg } from '../utils/api';
import styles from './AuthPage.module.css';

export default function VerifyEmailPage() {
  const { token } = useParams();
  const [state, setState] = useState({ status: 'loading', message: '' });

  useEffect(() => {
    let alive = true;
    api.post(`/auth/verify-email/${token}`)
      .then(r => alive && setState({ status: 'ok', message: r.data.message }))
      .catch(e => alive && setState({ status: 'error', message: errMsg(e) }));
    return () => { alive = false; };
  }, [token]);

  return (
    <div className={styles.page}>
      <div className={styles.panel} style={{ textAlign: 'center' }}>
        <div className={styles.logoBlock}><div className={styles.logo}>Raw<em>Ink</em></div></div>
        <h2 className={styles.heading}>
          {state.status === 'loading' ? 'Verifying…' : state.status === 'ok' ? 'Email verified' : 'Verification failed'}
        </h2>
        {state.message && <p style={{ color: 'var(--text-secondary)', margin: '8px 0 20px' }}>{state.message}</p>}
        {state.status !== 'loading' && <Link to="/login" className="btn accent">Go to login</Link>}
      </div>
    </div>
  );
}
