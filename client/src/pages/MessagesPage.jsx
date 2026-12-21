import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import { imgUrl } from '../utils/media';
import { formatDayDivider, formatSent, formatSeen, timeAgo } from '../utils/time';
import AvatarLightbox from '../components/user/AvatarLightbox';
import styles from './MessagesPage.module.css';

const QUICK_EMOJIS = ['😀','😂','😍','😊','😉','😎','🤔','😢','😮','😡','👍','👎','👏','🙏','🔥','🎉','❤️','💯','😭','😴'];

function Avatar({ url, name, className }) {
  const src = imgUrl(url);
  return (
    <div className={className}>
      {src ? <img src={src} alt={name} /> : <span>{name?.[0]?.toUpperCase() || '?'}</span>}
    </div>
  );
}

export default function MessagesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { conversationId } = useParams();

  const [conversations, setConversations] = useState([]);
  const [loadingList, setLoadingList] = useState(true);

  const [meta, setMeta] = useState(null); // { otherUser, otherUserTyping }
  const [messages, setMessages] = useState([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null); // { id, body }
  const [openMenuId, setOpenMenuId] = useState(null);
  const [lightboxSrc, setLightboxSrc] = useState(null);

  const [imageFiles, setImageFiles] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const [userQuery, setUserQuery] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const bottomRef   = useRef(null);
  const listPollRef = useRef(null);
  const threadPollRef = useRef(null);
  const typingThrottleRef = useRef(0);
  const fileInputRef = useRef(null);
  const searchDebounceRef = useRef(null);

  /* ── Conversation list ────────────────────────────────────────────────── */

  const fetchConversations = useCallback(async () => {
    try {
      const r = await api.get('/messages/conversations');
      setConversations(r.data);
    } catch {}
  }, []);

  useEffect(() => {
    if (!user) return;
    setLoadingList(true);
    fetchConversations().finally(() => setLoadingList(false));
    listPollRef.current = setInterval(fetchConversations, 5000);
    return () => clearInterval(listPollRef.current);
  }, [user, fetchConversations]);

  /* ── Active thread ────────────────────────────────────────────────────── */

  const fetchMeta = useCallback(async (id) => {
    try {
      const r = await api.get(`/messages/conversations/${id}`);
      setMeta(r.data);
    } catch {}
  }, []);

  const fetchMessages = useCallback(async (id) => {
    try {
      const r = await api.get(`/messages/conversations/${id}/messages?limit=60`);
      setMessages(r.data.messages);
    } catch {}
  }, []);

  useEffect(() => {
    if (!conversationId) { setMeta(null); setMessages([]); return; }
    setLoadingThread(true);
    setError('');
    setReplyTo(null);
    setEditing(null);
    Promise.all([fetchMeta(conversationId), fetchMessages(conversationId)])
      .finally(() => setLoadingThread(false));

    api.post(`/messages/conversations/${conversationId}/read`).catch(() => {});

    clearInterval(threadPollRef.current);
    threadPollRef.current = setInterval(() => {
      fetchMessages(conversationId);
      fetchMeta(conversationId);
      api.post(`/messages/conversations/${conversationId}/read`).catch(() => {});
    }, 3000);

    return () => clearInterval(threadPollRef.current);
  }, [conversationId, fetchMeta, fetchMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, conversationId]);

  /* ── Start a new conversation via search ──────────────────────────────── */

  useEffect(() => {
    clearTimeout(searchDebounceRef.current);
    const q = userQuery.trim();
    if (!q) { setUserResults([]); return; }
    setSearching(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const r = await api.get(`/users/search?q=${encodeURIComponent(q)}&limit=8`);
        setUserResults(r.data.filter(u => u.id !== user?.id));
      } catch { setUserResults([]); }
      finally { setSearching(false); }
    }, 300);
    return () => clearTimeout(searchDebounceRef.current);
  }, [userQuery, user?.id]);

  const startConversation = async (username) => {
    try {
      const r = await api.post('/messages/conversations', { username });
      setUserQuery('');
      setUserResults([]);
      navigate(`/messages/${r.data.conversationId}`);
      fetchConversations();
    } catch (e) {
      setError(e.response?.data?.error || 'Could not start conversation.');
    }
  };

  /* ── Typing ────────────────────────────────────────────────────────────── */

  const notifyTyping = () => {
    if (!conversationId) return;
    const now = Date.now();
    if (now - typingThrottleRef.current < 2000) return;
    typingThrottleRef.current = now;
    api.post(`/messages/conversations/${conversationId}/typing`).catch(() => {});
  };

  /* ── Images ────────────────────────────────────────────────────────────── */

  const handleFilePick = (e) => {
    const files = Array.from(e.target.files || []).slice(0, 4 - imageFiles.length);
    if (files.length === 0) return;
    setImageFiles(prev => [...prev, ...files]);
    setImagePreviews(prev => [...prev, ...files.map(f => URL.createObjectURL(f))]);
    e.target.value = '';
  };
  const removeImage = (idx) => {
    setImageFiles(prev => prev.filter((_, i) => i !== idx));
    setImagePreviews(prev => prev.filter((_, i) => i !== idx));
  };

  /* ── Send / edit ───────────────────────────────────────────────────────── */

  const resetComposer = () => {
    setInput('');
    setReplyTo(null);
    setImageFiles([]);
    setImagePreviews([]);
  };

  const send = async () => {
    const text = input.trim();
    if (editing) {
      if (!text) return;
      setSending(true);
      try {
        await api.patch(`/messages/${editing.id}`, { body: text });
        setMessages(prev => prev.map(m => m.id === editing.id ? { ...m, body: text, edited: true } : m));
        setEditing(null);
        setInput('');
      } catch (e) {
        setError(e.response?.data?.error || 'Failed to edit message.');
      } finally { setSending(false); }
      return;
    }

    if (!text && imageFiles.length === 0) return;
    if (!conversationId || sending) return;
    setSending(true);
    setError('');
    try {
      const fd = new FormData();
      if (text) fd.append('body', text);
      if (replyTo) fd.append('replyToId', replyTo.id);
      imageFiles.forEach(f => fd.append('images', f));

      const r = await api.post(`/messages/conversations/${conversationId}/messages`, fd);
      setMessages(prev => [...prev, {
        ...r.data,
        replyTo: replyTo ? { id: replyTo.id, senderId: replyTo.senderId, body: replyTo.body, deleted: replyTo.deleted } : null,
      }]);
      resetComposer();
      fetchConversations();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to send message.');
    } finally { setSending(false); }
  };

  const handleKey = e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const startEdit = (msg) => {
    setEditing({ id: msg.id, body: msg.body });
    setInput(msg.body || '');
    setReplyTo(null);
    setOpenMenuId(null);
  };
  const cancelEdit = () => { setEditing(null); setInput(''); };

  const startReply = (msg) => {
    setReplyTo(msg);
    setEditing(null);
    setOpenMenuId(null);
  };

  const deleteMessage = async (msg, scope) => {
    setOpenMenuId(null);
    if (scope === 'everyone' && !confirm('Unsend this message for everyone?')) return;
    try {
      await api.delete(`/messages/${msg.id}?scope=${scope}`);
      if (scope === 'everyone') {
        setMessages(prev => prev.map(m => m.id === msg.id ? { ...m, deleted: true, body: null, images: [] } : m));
      } else {
        setMessages(prev => prev.filter(m => m.id !== msg.id));
      }
    } catch {
      setError('Failed to delete message.');
    }
  };

  const copyText = (text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setOpenMenuId(null);
  };

  /* ── Rendering helpers ─────────────────────────────────────────────────── */

  const grouped = [];
  let lastDay = null;
  messages.forEach((msg, i) => {
    const day = formatDayDivider(msg.createdAt);
    if (day !== lastDay) { grouped.push({ type: 'divider', day }); lastDay = day; }
    const prev = messages[i - 1];
    const isChain = prev && prev.senderId === msg.senderId &&
      (new Date(msg.createdAt) - new Date(prev.createdAt)) < 5 * 60 * 1000;
    grouped.push({ type: 'msg', msg, isChain });
  });

  const lastOwnMessage = [...messages].reverse().find(m => m.senderId === user?.id && !m.deleted);

  if (!user) {
    return (
      <div className={styles.layout} style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', padding: 40 }}>
          <p style={{ color: 'var(--text-muted)', marginBottom: 16 }}>You need to be logged in to use messages.</p>
          <Link to="/login" className="btn accent">Log in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.layout}>

      {/* ── Conversation list ── */}
      <aside className={`${styles.convoPane} ${conversationId ? styles.hiddenOnMobile : ''}`}>
        <div className={styles.convoPaneHeader}>
          <div className={styles.convoPaneTitle}>Messages</div>
          <div className={styles.searchWrap}>
            <input
              className={styles.searchInput}
              placeholder="Search people to message…"
              value={userQuery}
              onChange={e => setUserQuery(e.target.value)}
            />
            {userQuery && (
              <div className={styles.searchResults}>
                {searching && <div className={styles.searchEmpty}>Searching…</div>}
                {!searching && userResults.length === 0 && (
                  <div className={styles.searchEmpty}>No users found.</div>
                )}
                {!searching && userResults.map(u => (
                  <div key={u.id} className={styles.searchResultRow} onClick={() => startConversation(u.username)}>
                    <Avatar url={u.avatar_url} name={u.username} className={styles.convoAvatar} />
                    <div>
                      <div className={styles.convoName}>{u.display_name || u.username}</div>
                      <div className={styles.convoPreview}>@{u.username}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className={styles.convoList}>
          {loadingList && <p className={styles.emptyConvoList}>Loading…</p>}
          {!loadingList && conversations.length === 0 && (
            <p className={styles.emptyConvoList}>No messages yet. Search for someone above to start a conversation.</p>
          )}
          {conversations.map(c => (
            <button
              key={c.conversationId}
              className={`${styles.convoItem} ${String(c.conversationId) === conversationId ? styles.convoActive : ''}`}
              onClick={() => navigate(`/messages/${c.conversationId}`)}
            >
              <div className={styles.convoAvatarWrap}>
                <Avatar url={c.otherUser.avatar_url} name={c.otherUser.username} className={styles.convoAvatar} />
                {c.otherUser.is_online && <span className={styles.onlineDot} />}
              </div>
              <div className={styles.convoInfo}>
                <div className={styles.convoTopLine}>
                  <span className={styles.convoName}>{c.otherUser.display_name || c.otherUser.username}</span>
                  {c.lastMessage && <span className={styles.convoTime}>{timeAgo(c.lastMessage.createdAt)}</span>}
                </div>
                <div className={styles.convoBottomLine}>
                  <span className={`${styles.convoPreview} ${c.unreadCount > 0 ? styles.convoUnread : ''}`}>
                    {!c.lastMessage ? 'Say hello 👋'
                      : c.lastMessage.deleted ? 'Message removed'
                      : c.lastMessage.hasComic ? (c.lastMessage.senderId === user.id ? 'You shared a comic 📖' : 'Shared a comic 📖')
                      : c.lastMessage.body ? (c.lastMessage.senderId === user.id ? `You: ${c.lastMessage.body}` : c.lastMessage.body)
                      : c.lastMessage.hasImage ? (c.lastMessage.senderId === user.id ? 'You sent an image' : 'Sent an image')
                      : ''}
                  </span>
                  {c.unreadCount > 0 && <span className={styles.unreadBadge}>{c.unreadCount}</span>}
                </div>
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* ── Thread ── */}
      <main className={`${styles.main} ${!conversationId ? styles.hiddenOnMobile : ''}`}>
        {!conversationId || !meta ? (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>💬</div>
            <p>{loadingThread ? 'Loading…' : 'Select a conversation to start messaging.'}</p>
          </div>
        ) : (
          <>
            <header className={styles.threadHeader}>
              <button className={styles.backBtn} onClick={() => navigate('/messages')} aria-label="Back to messages">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6"/></svg>
              </button>
              <Link to={`/users/${meta.otherUser.username}`}>
                <Avatar url={meta.otherUser.avatar_url} name={meta.otherUser.username} className={styles.threadHeaderAvatar} />
              </Link>
              <div>
                <Link to={`/users/${meta.otherUser.username}`} className={styles.threadHeaderName} style={{ textDecoration: 'none', color: 'inherit' }}>
                  {meta.otherUser.display_name || meta.otherUser.username}
                </Link>
                <div className={`${styles.threadHeaderStatus} ${meta.otherUser.is_online ? styles.online : ''}`}>
                  {meta.otherUserTyping ? 'typing…' : meta.otherUser.is_online ? 'Online' : 'Offline'}
                </div>
              </div>
            </header>

            <div className={styles.messages}>
              {grouped.map((item, idx) => {
                if (item.type === 'divider') {
                  return <div key={`d${idx}`} className={styles.dateLine}><span>{item.day}</span></div>;
                }
                const { msg, isChain } = item;
                const isOwn = msg.senderId === user.id;
                const isLastOwn = isOwn && lastOwnMessage && msg.id === lastOwnMessage.id;

                return (
                  <div key={msg.id} className={`${styles.bubbleRow} ${isOwn ? styles.own : ''} ${isChain ? styles.chain : ''}`}>
                    {!isOwn && (
                      <div className={styles.bubbleActions}>
                        <button className={styles.bubbleActionBtn} onClick={() => startReply(msg)} title="Reply">↩</button>
                      </div>
                    )}

                    <div className={styles.bubbleGroup}>
                      {msg.deleted ? (
                        <div className={`${styles.bubble} ${styles.bubbleDeleted}`}>
                          {isOwn ? 'You unsent a message' : 'This message was removed'}
                        </div>
                      ) : (
                        <div className={styles.bubble}>
                          {msg.replyTo && (
                            <div className={styles.replyPreview}>
                              <strong>{msg.replyTo.senderId === user.id ? 'You' : meta.otherUser.username}</strong>
                              <span>{msg.replyTo.deleted ? 'Message removed' : (msg.replyTo.body || 'Image')}</span>
                            </div>
                          )}
                          {msg.sharedComic && (
                            msg.sharedComic.available ? (
                              <Link to={`/comics/${msg.sharedComic.slug}`} className={styles.comicCard}>
                                {msg.sharedComic.coverUrl
                                  ? <img src={imgUrl(msg.sharedComic.coverUrl)} alt="" className={styles.comicCardCover} />
                                  : <div className={styles.comicCardCover} />
                                }
                                <div className={styles.comicCardInfo}>
                                  <span className={styles.comicCardTitle}>{msg.sharedComic.title}</span>
                                  <span className={styles.comicCardAuthor}>by {msg.sharedComic.author}</span>
                                </div>
                              </Link>
                            ) : (
                              <div className={`${styles.comicCard} ${styles.comicUnavailable}`}>
                                <div className={styles.comicCardCover} />
                                <div className={styles.comicCardInfo}>
                                  <span className={styles.comicCardTitle}>{msg.sharedComic.title}</span>
                                  <span className={styles.comicCardBadge}>No longer available</span>
                                </div>
                              </div>
                            )
                          )}
                          {msg.images?.length > 0 && (
                            <div className={styles.bubbleImages}>
                              {msg.images.map((src, i) => (
                                <img key={i} src={imgUrl(src)} alt="attachment" onClick={() => setLightboxSrc(imgUrl(src))} />
                              ))}
                            </div>
                          )}
                          {msg.body && <div>{msg.body}</div>}
                          {msg.edited && <span className={styles.bubbleEdited}>(edited)</span>}
                        </div>
                      )}

                      {isLastOwn && (
                        <div className={styles.bubbleMeta}>
                          {msg.seen ? formatSeen(msg.createdAt) : formatSent(msg.createdAt)}
                        </div>
                      )}
                    </div>

                    {isOwn && !msg.deleted && (
                      <div className={styles.bubbleActions} style={{ position: 'relative' }}>
                        <button className={styles.bubbleActionBtn} onClick={() => startReply(msg)} title="Reply">↩</button>
                        <button
                          className={styles.bubbleActionBtn}
                          onClick={() => setOpenMenuId(openMenuId === msg.id ? null : msg.id)}
                          title="More"
                        >⋯</button>
                        {openMenuId === msg.id && (
                          <div className={styles.actionMenu} style={{ right: 0 }}>
                            {msg.body && <button onClick={() => copyText(msg.body)}>Copy text</button>}
                            {msg.body && <button onClick={() => startEdit(msg)}>Edit</button>}
                            <button className={styles.danger} onClick={() => deleteMessage(msg, 'everyone')}>Unsend for everyone</button>
                            <button onClick={() => deleteMessage(msg, 'me')}>Delete for me</button>
                          </div>
                        )}
                      </div>
                    )}
                    {!isOwn && !msg.deleted && (
                      <div className={styles.bubbleActions} style={{ position: 'relative' }}>
                        <button
                          className={styles.bubbleActionBtn}
                          onClick={() => setOpenMenuId(openMenuId === msg.id ? null : msg.id)}
                          title="More"
                        >⋯</button>
                        {openMenuId === msg.id && (
                          <div className={styles.actionMenu}>
                            {msg.body && <button onClick={() => copyText(msg.body)}>Copy text</button>}
                            <button onClick={() => deleteMessage(msg, 'me')}>Delete for me</button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <div className={styles.composer}>
              {error && <p className={styles.inputError}>{error}</p>}

              {editing && (
                <div className={styles.editingBar}>
                  <span>Editing message</span>
                  <button className={styles.cancelBarBtn} onClick={cancelEdit}>✕</button>
                </div>
              )}
              {replyTo && !editing && (
                <div className={styles.replyingBar}>
                  <span>Replying to <strong>{replyTo.senderId === user.id ? 'yourself' : meta.otherUser.username}</strong></span>
                  <button className={styles.cancelBarBtn} onClick={() => setReplyTo(null)}>✕</button>
                </div>
              )}

              {imagePreviews.length > 0 && (
                <div className={styles.imagePreviewRow}>
                  {imagePreviews.map((src, i) => (
                    <div key={i} className={styles.imagePreviewItem}>
                      <img src={src} alt="preview" />
                      <button className={styles.imagePreviewRemove} onClick={() => removeImage(i)}>✕</button>
                    </div>
                  ))}
                </div>
              )}

              <div className={styles.inputWrap}>
                {!editing && (
                  <>
                    <div style={{ position: 'relative' }}>
                      <button
                        className={styles.attachBtn}
                        onClick={() => setEmojiOpen(o => !o)}
                        title="Emoji"
                        type="button"
                      >🙂</button>
                      {emojiOpen && (
                        <div className={styles.emojiPopover}>
                          {QUICK_EMOJIS.map(e => (
                            <button
                              key={e}
                              type="button"
                              className={styles.emojiOption}
                              onClick={() => { setInput(prev => prev + e); setEmojiOpen(false); }}
                            >{e}</button>
                          ))}
                        </div>
                      )}
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={handleFilePick}
                    />
                    <button
                      className={styles.attachBtn}
                      onClick={() => fileInputRef.current?.click()}
                      disabled={imageFiles.length >= 4}
                      title="Attach images"
                      type="button"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                    </button>
                  </>
                )}
                <textarea
                  className={styles.input}
                  value={input}
                  onChange={e => { setInput(e.target.value); notifyTyping(); }}
                  onKeyDown={handleKey}
                  placeholder={editing ? 'Edit your message…' : `Message ${meta.otherUser.display_name || meta.otherUser.username}`}
                  rows={1}
                  maxLength={4000}
                  disabled={sending}
                />
                <button
                  className={`btn accent ${styles.sendBtn}`}
                  onClick={send}
                  disabled={sending || (editing ? !input.trim() : (!input.trim() && imageFiles.length === 0))}
                >{sending ? '…' : editing ? 'Save' : '↵'}</button>
              </div>
            </div>
          </>
        )}
      </main>

      {lightboxSrc && (
        <AvatarLightbox src={lightboxSrc} username="" onClose={() => setLightboxSrc(null)} />
      )}
    </div>
  );
}
