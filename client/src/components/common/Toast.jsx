import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import styles from './Toast.module.css';

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const id = useRef(0);
  const dismiss = useCallback(i => setItems(list => list.filter(t => t.id !== i)), []);
  const push = useCallback((message, type = 'info', ms = 4200) => {
    const i = ++id.current;
    setItems(list => [...list.slice(-3), { id: i, message, type }]);
    setTimeout(() => dismiss(i), ms);
  }, [dismiss]);
  const api = useCallback((m, t) => push(m, t), [push]);
  useEffect(() => {
    const h = e => push(e.detail, 'error', 6000);
    window.addEventListener('rawink:toast', h);
    return () => window.removeEventListener('rawink:toast', h);
  }, [push]);
  api.success = m => push(m, 'success'); api.error = m => push(m, 'error', 6000); api.info = m => push(m, 'info');

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className={styles.wrap} role="status" aria-live="polite">
        {items.map(t => (
          <div key={t.id} className={`${styles.toast} ${styles[t.type]}`} onClick={() => dismiss(t.id)}>{t.message}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
