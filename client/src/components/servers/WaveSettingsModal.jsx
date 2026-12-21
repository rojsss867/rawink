import { useState, useEffect } from 'react';
import api from '../../utils/api';
import styles from './WaveSettingsModal.module.css';

export default function WaveSettingsModal({ server, onClose, onChange }) {
  const [requireApproval, setRequireApproval] = useState(!!server.requireApproval);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggle = async () => {
    const next = !requireApproval;
    setRequireApproval(next);
    setSaving(true);
    setSaved(false);
    try {
      await api.patch(`/servers/${server.slug}/settings`, { requireApproval: next });
      setSaved(true);
      onChange?.();
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setRequireApproval(!next); // revert on failure
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <h3>Wave settings</h3>
          <button className={styles.close} onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className={styles.toggleRow}>
          <div>
            <div className={styles.toggleLabel}>Require admin approval to join</div>
            <div className={styles.toggleDesc}>
              {server.is_public
                ? 'This Wave is listed in Browse. When enabled, new members must be approved by the owner or an admin instead of joining instantly.'
                : 'When enabled, new members must be approved by the owner or an admin instead of joining instantly.'}
            </div>
          </div>
          <button
            className={`${styles.switch} ${requireApproval ? styles.on : ''}`}
            onClick={toggle}
            disabled={saving}
            aria-label="Toggle admin approval"
          >
            <span className={styles.switchKnob} />
          </button>
        </div>

        {saved && <div className={styles.success}>Saved.</div>}
      </div>
    </div>
  );
}
