import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import { imgUrl } from '../utils/media';
import UserPopover from '../components/user/UserPopover';
import MembersModal from '../components/servers/MembersModal';
import WaveSettingsModal from '../components/servers/WaveSettingsModal';
import styles from './ChatPage.module.css';

function timeStr(d) {
  return new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function dateStr(d) {
  const t = new Date(d); const now = new Date();
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (t.toDateString() === now.toDateString()) return 'Today';
  if (t.toDateString() === yest.toDateString()) return 'Yesterday';
  return t.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// colour palette for server icons
const COLORS = ['#e63946','#2196f3','#4caf50','#ff9800','#9c27b0','#00bcd4','#795548','#607d8b'];

export default function ChatPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [servers,       setServers]       = useState([]);
  const [activeServer,  setActiveServer]  = useState(null);  // full server object w/ channels
  const [activeChannel, setActiveChannel] = useState(null);  // channel object
  const [messages,      setMessages]      = useState([]);
  const [input,         setInput]         = useState('');
  const [loading,       setLoading]       = useState(false);
  const [sending,       setSending]       = useState(false);
  const [error,         setError]         = useState('');
  const [sidebarOpen,   setSidebar]       = useState(false);

  // Create server modal
  const [showCreate,   setShowCreate]   = useState(false);
  const [newName,      setNewName]      = useState('');
  const [newDesc,      setNewDesc]      = useState('');
  const [newColor,     setNewColor]     = useState(COLORS[0]);
  const [creating,     setCreating]     = useState(false);
  const [createErr,    setCreateErr]    = useState('');

  // Create channel modal
  const [showAddCh,    setShowAddCh]    = useState(false);
  const [newChName,    setNewChName]    = useState('');
  const [newChDesc,    setNewChDesc]    = useState('');
  const [addingCh,     setAddingCh]     = useState(false);
  const [addChErr,     setAddChErr]     = useState('');

  // Members / Settings modals
  const [showMembers,  setShowMembers]  = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const bottomRef = useRef(null);
  const pollRef   = useRef(null);
  const inputRef  = useRef(null);

  // Load user's servers
  useEffect(() => {
    if (!user) return;
    api.get('/servers/mine').then(r => {
      setServers(r.data);
      if (r.data.length > 0 && !activeServer) {
        loadServer(r.data[0].slug);
      }
    }).catch(() => {});
  }, [user]);

  const loadServer = async (slug) => {
    try {
      const r = await api.get(`/servers/${slug}`);
      setActiveServer(r.data);
      if (r.data.channels?.length > 0) {
        setActiveChannel(r.data.channels[0]);
      } else {
        setActiveChannel(null);
        setMessages([]);
      }
    } catch {}
  };

  // fetch messages when channel changes
  const fetchMsgs = useCallback(async (srv, ch) => {
    if (!srv || !ch) return;
    try {
      const r = await api.get(`/servers/${srv.slug}/channels/${ch.id}/messages?limit=60`);
      setMessages(r.data);
    } catch {}
  }, []);

  useEffect(() => {
    if (!activeServer || !activeChannel) return;
    setLoading(true);
    setMessages([]);
    setError('');
    fetchMsgs(activeServer, activeChannel).finally(() => setLoading(false));
    clearInterval(pollRef.current);
    pollRef.current = setInterval(() => fetchMsgs(activeServer, activeChannel), 3000);
    return () => clearInterval(pollRef.current);
  }, [activeServer?.id, activeChannel?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async () => {
    const text = input.trim();
    if (!text || sending || !activeServer || !activeChannel) return;
    setSending(true); setError('');
    try {
      const r = await api.post(`/servers/${activeServer.slug}/channels/${activeChannel.id}/messages`, { content: text });
      setMessages(prev => [...prev, r.data]);
      setInput('');
      inputRef.current?.focus();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send.');
    } finally { setSending(false); }
  };

  const deleteMsg = async id => {
    try {
      await api.delete(`/servers/${activeServer.slug}/channels/${activeChannel.id}/messages/${id}`);
      setMessages(prev => prev.filter(m => m.id !== id));
    } catch { setError('Failed to delete message.'); }
  };

  const handleKey = e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  // Create server
  const createServer = async () => {
    if (!newName.trim()) { setCreateErr('Name is required.'); return; }
    setCreating(true); setCreateErr('');
    try {
      const r = await api.post('/servers', { name: newName, description: newDesc, icon_color: newColor });
      const srv = r.data;
      setServers(prev => [...prev, srv]);
      setShowCreate(false);
      setNewName(''); setNewDesc(''); setNewColor(COLORS[0]);
      loadServer(srv.slug);
    } catch (e) {
      setCreateErr(e.response?.data?.error || 'Failed to create server.');
    } finally { setCreating(false); }
  };

  // Add channel
  const addChannel = async () => {
    if (!newChName.trim()) { setAddChErr('Name is required.'); return; }
    setAddingCh(true); setAddChErr('');
    try {
      const r = await api.post(`/servers/${activeServer.slug}/channels`, { name: newChName, description: newChDesc });
      const ch = r.data;
      setActiveServer(prev => ({ ...prev, channels: [...(prev.channels || []), ch] }));
      setShowAddCh(false);
      setNewChName(''); setNewChDesc('');
      setActiveChannel(ch);
    } catch (e) {
      setAddChErr(e.response?.data?.error || 'Failed to add channel.');
    } finally { setAddingCh(false); }
  };

  // Delete channel
  const deleteChannel = async (ch) => {
    if (!confirm(`Delete #${ch.name}? All messages will be lost.`)) return;
    try {
      await api.delete(`/servers/${activeServer.slug}/channels/${ch.id}`);
      const remaining = activeServer.channels.filter(c => c.id !== ch.id);
      setActiveServer(prev => ({ ...prev, channels: remaining }));
      if (activeChannel?.id === ch.id) {
        setActiveChannel(remaining[0] || null);
      }
    } catch (e) { setError(e.response?.data?.error || 'Failed to delete channel.'); }
  };

  // Join server from browse
  const joinServer = async (slug) => {
    try {
      await api.post(`/servers/${slug}/join`);
      const r = await api.get('/servers/mine');
      setServers(r.data);
      loadServer(slug);
    } catch {}
  };

  // Group messages for rendering
  const grouped = [];
  let lastDate = null;
  messages.forEach((msg, i) => {
    const d = dateStr(msg.created_at);
    if (d !== lastDate) { grouped.push({ type: 'divider', d }); lastDate = d; }
    const prev = messages[i - 1];
    const isChain = prev && prev.user_id === msg.user_id &&
      new Date(msg.created_at) - new Date(prev.created_at) < 5 * 60 * 1000;
    grouped.push({ type: 'msg', msg, isChain });
  });

  const isOwner = activeServer && user && activeServer.owner_id === user.id;
  const isStaff = activeServer && (activeServer.myRole === 'owner' || activeServer.myRole === 'admin');

  if (!user) {
    return (
      <div className={styles.layout} style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', padding: 40 }}>
          <p style={{ color: 'var(--text-muted)', marginBottom: 16 }}>You need to be logged in to use community servers.</p>
          <Link to="/login" className="btn accent">Log in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.layout}>

      {/* ── Left: server list ── */}
      <div className={`${styles.serverList} ${sidebarOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.serverListInner}>
          {servers.map(s => (
            <button
              key={s.id}
              className={`${styles.serverIcon} ${activeServer?.id === s.id ? styles.serverActive : ''}`}
              onClick={() => { loadServer(s.slug); setSidebar(false); }}
              title={s.name}
              style={{ background: s.icon_color }}
            >
              {s.icon_letter}
            </button>
          ))}
          <button
            className={styles.addServerBtn}
            onClick={() => { setShowCreate(true); setSidebar(false); }}
            title="Create a wave"
          >+</button>
        </div>
      </div>

      {/* ── Middle: channel list ── */}
      {activeServer && (
        <aside className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ''}`}>
          <div className={styles.sidebarTitle}>
            <span>{activeServer.name}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {isStaff && (
                <button className={styles.sidebarClose} onClick={() => setShowSettings(true)} title="Wave settings">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                </button>
              )}
              <button className={styles.sidebarClose} onClick={() => setSidebar(false)}>x</button>
            </div>
          </div>

          {/* member count */}
          <button className={styles.memberCount} onClick={() => setShowMembers(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%' }}>
            {activeServer.member_count} member{activeServer.member_count !== 1 ? 's' : ''}
            {isStaff && activeServer.pendingRequestCount > 0 && (
              <span className={styles.pendingBadge}>{activeServer.pendingRequestCount} pending</span>
            )}
          </button>

          <p className={styles.sidebarSection}>Anchors</p>
          <nav className={styles.channelList}>
            {(activeServer.channels || []).map(ch => (
              <div
                key={ch.id}
                className={`${styles.chRow} ${activeChannel?.id === ch.id ? styles.chActive : ''}`}
              >
                <button
                  className={styles.chBtn}
                  onClick={() => { setActiveChannel(ch); setSidebar(false); }}
                >
                  <span className={styles.chIcon}>⚓</span>
                  <span className={styles.chLabel}>{ch.name}</span>
                </button>
                {isOwner && (activeServer.channels || []).length > 1 && (
                  <button className={styles.chDelete} onClick={() => deleteChannel(ch)} title="Delete anchor">x</button>
                )}
              </div>
            ))}
          </nav>

          {isOwner && (
            <button className={styles.addChBtn} onClick={() => setShowAddCh(true)}>
              + Add Anchor
            </button>
          )}

          {user && (
            <Link to={`/users/${user.username}`} className={styles.userBar}>
              <div className={styles.userAvatar}>
                {imgUrl(user.avatar_url)
                  ? <img src={imgUrl(user.avatar_url)} alt={user.username} className={styles.avatarImg} />
                  : <span>{user.username[0].toUpperCase()}</span>
                }
              </div>
              <div className={styles.userBarText}>
                <span className={styles.userBarName}>{user.username}</span>
              </div>
            </Link>
          )}
        </aside>
      )}

      {/* overlay */}
      {sidebarOpen && <div className={styles.overlay} onClick={() => setSidebar(false)} />}

      {/* ── Main chat ── */}
      <main className={styles.main}>

        {/* Mobile-only bar: replaces old floating menu button */}
        <div className={styles.chatTopBar}>
          <button className={styles.chatTopBarBtn} onClick={() => setSidebar(true)} aria-label="Open waves and anchors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>
          </button>
          <span className={styles.chatTopBarTitle}>
            {activeServer ? activeServer.name : 'Your Waves'}
            {activeChannel ? <em> ⚓ {activeChannel.name}</em> : null}
          </span>
        </div>

        {!activeServer ? (
          <div className={styles.emptyState} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
            
            <p>You haven't joined any waves yet.</p>
            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn accent" onClick={() => setShowCreate(true)}>Create a Wave</button>
              <Link to="/servers" className="btn ghost">Browse Waves</Link>
            </div>
          </div>
        ) : !activeChannel ? (
          <div className={styles.emptyState} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
            <p style={{ color: 'var(--text-muted)' }}>No anchors yet.</p>
            {isOwner && <button className="btn accent" onClick={() => setShowAddCh(true)}>Add an Anchor</button>}
          </div>
        ) : (
          <>
            <header className={styles.chanHeader}>
              <span className={styles.chanName}>⚓ {activeChannel.name}</span>
              {activeChannel.description && <span className={styles.chanDesc}>{activeChannel.description}</span>}
            </header>

            <div className={styles.messages}>
              {loading && <p className={styles.info}>Loading…</p>}
              {!loading && messages.length === 0 && (
                <div className={styles.emptyState}>
                  <div className={styles.emptyIcon}>⚓</div>
                  <p>No messages yet — be the first to say something!</p>
                </div>
              )}

              {grouped.map((item, idx) => {
                if (item.type === 'divider') return (
                  <div key={`d${idx}`} className={styles.dateLine}><span>{item.d}</span></div>
                );
                const { msg, isChain } = item;
                const canDelete = user && (user.id === msg.user_id || isOwner);
                return (
                  <div key={msg.id} className={`${styles.message} ${isChain ? styles.chain : ''}`}>
                    {isChain ? (
                      <div className={styles.avatarGap} />
                    ) : (
                      <UserPopover username={msg.username}>
                        <div className={styles.avatar}>
                          {imgUrl(msg.avatar_url)
                            ? <img src={imgUrl(msg.avatar_url)} alt={msg.username} className={styles.avatarImg} />
                            : <span>{msg.username[0].toUpperCase()}</span>
                          }
                        </div>
                      </UserPopover>
                    )}
                    <div className={styles.msgBody}>
                      {!isChain && (
                        <div className={styles.msgMeta}>
                          <UserPopover username={msg.username}>
                            <span className={styles.msgAuthor}>{msg.username}</span>
                          </UserPopover>
                          <span className={styles.msgTime}>{timeStr(msg.created_at)}</span>
                        </div>
                      )}
                      {msg.content && <p className={styles.msgText}>{msg.content}</p>}
                      {msg.shared_comic_title && (
                        msg.shared_comic_id ? (
                          <Link to={`/comics/${msg.shared_comic_slug}`} className={styles.comicCard}>
                            {msg.shared_comic_cover_url
                              ? <img src={imgUrl(msg.shared_comic_cover_url)} alt="" className={styles.comicCardCover} />
                              : <div className={styles.comicCardCover} />
                            }
                            <div className={styles.comicCardInfo}>
                              <span className={styles.comicCardTitle}>{msg.shared_comic_title}</span>
                              <span className={styles.comicCardAuthor}>by {msg.shared_comic_author}</span>
                            </div>
                          </Link>
                        ) : (
                          <div className={`${styles.comicCard} ${styles.comicUnavailable}`}>
                            <div className={styles.comicCardCover} />
                            <div className={styles.comicCardInfo}>
                              <span className={styles.comicCardTitle}>{msg.shared_comic_title}</span>
                              <span className={styles.comicCardBadge}>No longer available</span>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                    {canDelete && (
                      <button className={styles.delBtn} onClick={() => deleteMsg(msg.id)} title="Delete">x</button>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <div className={styles.inputBar}>
              {error && <p className={styles.inputError}>{error}</p>}
              <div className={styles.inputWrap}>
                <textarea
                  ref={inputRef}
                  className={styles.input}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKey}
                  placeholder={`Message ⚓ ${activeChannel.name}`}
                  rows={1}
                  maxLength={2000}
                  disabled={sending}
                />
                <button
                  className={`btn accent ${styles.sendBtn}`}
                  onClick={send}
                  disabled={!input.trim() || sending}
                >{sending ? '…' : '↵'}</button>
              </div>
              <span className={styles.hint}>Enter to send · Shift+Enter for newline</span>
            </div>
          </>
        )}
      </main>

      {/* ── Create Server modal ── */}
      {showCreate && (
        <div className={styles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <h2 className={styles.modalTitle}>Create a Wave</h2>
            <p className={styles.modalSub}>A wave is a community where you and others can talk, share, and hang out.</p>

            {createErr && <div className="alert-error" style={{ marginBottom: 12 }}>{createErr}</div>}

            <div className="form-group">
              <label>Wave Name *</label>
              <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Manga Fans" maxLength={100} />
            </div>
            <div className="form-group">
              <label>Description</label>
              <input value={newDesc} onChange={e => setNewDesc(e.target.value)} placeholder="What's this wave about?" maxLength={255} />
            </div>
            <div className="form-group">
              <label>Icon Colour</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {COLORS.map(c => (
                  <button
                    key={c}
                    onClick={() => setNewColor(c)}
                    style={{
                      width: 32, height: 32, borderRadius: '50%', background: c, border: 'none', cursor: 'pointer',
                      outline: newColor === c ? '3px solid #fff' : 'none',
                      outlineOffset: 2,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Preview */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '8px 0 16px' }}>
              <div style={{ width: 48, height: 48, borderRadius: 16, background: newColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700, color: '#fff' }}>
                {newName[0]?.toUpperCase() || 'S'}
              </div>
              <span style={{ color: 'var(--text-secondary)' }}>{newName || 'Wave name'}</span>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="btn ghost" onClick={() => { setShowCreate(false); setCreateErr(''); }}>Cancel</button>
              <button className="btn accent" onClick={createServer} disabled={creating}>
                {creating ? 'Creating…' : 'Create Wave'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Add Anchor modal ── */}
      {showAddCh && (
        <div className={styles.modalOverlay} onClick={() => setShowAddCh(false)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <h2 className={styles.modalTitle}>Add an Anchor</h2>
            {addChErr && <div className="alert-error" style={{ marginBottom: 12 }}>{addChErr}</div>}
            <div className="form-group">
              <label>Anchor Name *</label>
              <input value={newChName} onChange={e => setNewChName(e.target.value)} placeholder="e.g. fan-art" maxLength={80} />
            </div>
            <div className="form-group">
              <label>Description</label>
              <input value={newChDesc} onChange={e => setNewChDesc(e.target.value)} placeholder="What's this anchor for?" maxLength={255} />
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button className="btn ghost" onClick={() => { setShowAddCh(false); setAddChErr(''); }}>Cancel</button>
              <button className="btn accent" onClick={addChannel} disabled={addingCh}>
                {addingCh ? 'Adding…' : 'Add Anchor'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showMembers && activeServer && (
        <MembersModal
          server={activeServer}
          isStaff={isStaff}
          onClose={() => setShowMembers(false)}
          onChange={() => loadServer(activeServer.slug)}
        />
      )}

      {showSettings && activeServer && (
        <WaveSettingsModal
          server={activeServer}
          onClose={() => setShowSettings(false)}
          onChange={() => loadServer(activeServer.slug)}
        />
      )}

    </div>
  );
}
