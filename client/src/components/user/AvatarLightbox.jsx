import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '../common/Icons';
import styles from './AvatarLightbox.module.css';

/**
 * Full-screen preview of a profile picture, opened by double-clicking an
 * avatar — mirrors Instagram's desktop "double click to view profile photo"
 * behavior. Click the backdrop, press Escape, or hit the close icon to dismiss.
 */
export default function AvatarLightbox({ src, username, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  if (!src) return null;

  return createPortal(
    <div className={styles.backdrop} onClick={onClose}>
      <button className={styles.closeBtn} onClick={onClose} title="Close">
        <CloseIcon size={26} />
      </button>
      <div className={styles.frame} onClick={(e) => e.stopPropagation()}>
        <img src={src} alt={username} className={styles.img} />
        <span className={styles.caption}>{username}</span>
      </div>
    </div>,
    document.body
  );
}
