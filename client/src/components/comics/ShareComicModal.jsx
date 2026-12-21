import { useState, useEffect, useRef } from 'react';
import api from '../../utils/api';
import { imgUrl } from '../../utils/media';
import styles from './ShareComicModal.module.css';

/**
 * Shared by both the "Share" and "Recommend" buttons on a comic — the spec
 * describes them as two entry points into essentially the same action
 * (send this comic, with an optional message, to a DM or a Wave), so rather
 * than build two parallel flows this is one modal with copy that adapts to
 * `mode`.
 */
export default function ShareComicModal({ comic, mode = 'share', onClose }) {
  const [tab, setTab] = useState('dm'); // 'dm' | 'wave'

  const [userQuery, setUserQuery] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const searchDebounceRef = useRef(null);

  const [waves, setWaves] = useState([]);
  const [selectedWave, setSelectedWave] = useState(null);
  const [waveDetail, setWaveDetail] = useState(null);
  const [selectedChannelId, setSelectedChannelId] = useState(null);

  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const title = mode === 'recommend' ? 'Recommend this comic' : 'Share this comic';

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    api.get('/servers/mine').then(r => setWaves(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    clearTimeout(searchDebounceRef.current);
    const q = userQuery.trim();
    if (!q) { setUserResults([]); return; }
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const r = await api.get(`/users/search?q=${encodeURIComponent(q)}&limit=8`);
        setUserResults(r.data);
      } catch { setUserResults([]); }
    }, 300);
    return () => clearTimeout(searchDebounceRef.current);
  }, [userQuery]);

  const selectWave = async (wave) => {
    setSelectedWave(wave);
    setSelectedChannelId(null);
    try {
      const r = await api.get(`/servers/${wave.slug}`);
      setWaveDetail(r.data);
      if (r.data.channels?.length > 0) setSelectedChannelId(r.data.channels[0].id);
    } catch {
      setWaveDetail(null);
    }
  };

  const send = async () => {
    setError('');

    if (tab === 'dm' && !selectedUser) { setError('Pick someone to send this to.'); return; }
    if (tab === 'wave' && (!selectedWave || !selectedChannelId)) { setError('Pick a Wave and an anchor.'); return; }

    setSending(true);
    try {
      if (tab === 'dm') {
        const convo = await api.post('/messages/conversations', { username: selectedUser.username });
        const fd = new FormData();
        if (message.trim()) fd.append('body', message.trim());
        fd.append('sharedComicId', comic.id);
        await api.post(`/messages/conversations/${convo.data.conversationId}/messages`, fd);
      } else {
        await api.post(`/servers/${selectedWave.slug}/channels/${selectedChannelId}/messages`, {
          content: message.trim() || undefined,
          sharedComicId: comic.id,
        });
      }
      setSuccess(true);
      setTimeout(onClose, 1300);
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <h3>{title}</h3>
          <button className={styles.close} onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className={styles.comicPreview}>
          {comic.cover_url
            ? <img src={imgUrl(comic.cover_url)} alt="" className={styles.previewCover} />
            : <div className={styles.previewCover} />
          }
          <div>
            <div className={styles.previewTitle}>{comic.title}</div>
            <div className={styles.previewAuthor}>by {comic.author}</div>
          </div>
        </div>

        <div className={styles.tabs}>
          <button className={`${styles.tab} ${tab === 'dm' ? styles.tabActive : ''}`} onClick={() => setTab('dm')}>
            Direct Message
          </button>
          <button className={`${styles.tab} ${tab === 'wave' ? styles.tabActive : ''}`} onClick={() => setTab('wave')}>
            A Wave
          </button>
        </div>

        <div className={styles.body}>
          {success ? (
            <div className={styles.success}>
              {mode === 'recommend' ? 'Recommendation sent!' : 'Shared!'}
            </div>
          ) : (
            <>
              {error && <div className={styles.error}>{error}</div>}

              {tab === 'dm' ? (
                <>
                  <input
                    className={styles.searchInput}
                    placeholder="Search people…"
                    value={selectedUser ? (selectedUser.display_name || selectedUser.username) : userQuery}
                    onChange={e => { setUserQuery(e.target.value); setSelectedUser(null); }}
                  />
                  {!selectedUser && userResults.map(u => (
                    <div key={u.id} className={styles.resultRow} onClick={() => { setSelectedUser(u); setUserResults([]); }}>
                      <div className={styles.resultAvatar}>
                        {u.avatar_url
                          ? <img src={imgUrl(u.avatar_url)} alt="" />
                          : <span>{u.username[0].toUpperCase()}</span>
                        }
                      </div>
                      <div>
                        <div className={styles.resultName}>{u.display_name || u.username}</div>
                        <div className={styles.resultSub}>@{u.username}</div>
                      </div>
                    </div>
                  ))}
                  {!selectedUser && userQuery && userResults.length === 0 && (
                    <p className={styles.emptyNote}>No users found.</p>
                  )}
                </>
              ) : (
                <>
                  {waves.length === 0 && <p className={styles.emptyNote}>You haven't joined any Waves yet.</p>}
                  {waves.map(w => (
                    <div key={w.id} className={`${styles.waveRow} ${selectedWave?.id === w.id ? styles.selected : ''}`} onClick={() => selectWave(w)}>
                      <div className={styles.waveIcon} style={{ background: w.icon_color }}>{w.icon_letter}</div>
                      <span className={styles.waveName}>{w.name}</span>
                    </div>
                  ))}
                  {selectedWave && waveDetail && (
                    <select
                      className={styles.channelSelect}
                      value={selectedChannelId || ''}
                      onChange={e => setSelectedChannelId(parseInt(e.target.value))}
                    >
                      {waveDetail.channels.map(ch => (
                        <option key={ch.id} value={ch.id}>⚓ {ch.name}</option>
                      ))}
                    </select>
                  )}
                </>
              )}

              <textarea
                className={styles.messageBox}
                rows={2}
                maxLength={500}
                placeholder={mode === 'recommend' ? 'Why are you recommending this? (optional)' : 'Add a message (optional)'}
                value={message}
                onChange={e => setMessage(e.target.value)}
              />
            </>
          )}
        </div>

        {!success && (
          <div className={styles.footer}>
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn accent" onClick={send} disabled={sending}>
              {sending ? 'Sending…' : mode === 'recommend' ? 'Recommend' : 'Send'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
