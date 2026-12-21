import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api, { errMsg } from '../utils/api';
import { imgUrl } from '../utils/media';
import { useToast } from '../components/common/Toast';
import styles from './CreatorDashboard.module.css';

const STYLES_LIST = ['manga','manhua','manhwa','donghua','webtoon','western','graphic_novel','indie'];
const READING_DIRS= [{ value: 'ltr', label: 'Left → Right' }, { value: 'rtl', label: 'Right ← Left' }, { value: 'vertical', label: '↓ Vertical' }];
const STATUSES    = ['ongoing','completed','hiatus','dropped'];

export default function CreatorDashboard() {
  const toast = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [comics,      setComics]      = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [view,        setView]        = useState('list'); // 'list' | 'create' | 'edit' | 'chapters'
  const [activeComic, setActiveComic] = useState(null);
  const [showDrafts,  setShowDrafts]  = useState(false);
  const [savingPref,  setSavingPref]  = useState(false);

  useEffect(() => { if (user) fetchComics(); }, [user]);
  useEffect(() => {
    if (!user) return;
    api.get(`/users/${user.username}/profile`)
      .then(r => setShowDrafts(!!r.data.showDraftsOnProfile))
      .catch(() => {});
  }, [user]);

  const toggleShowDrafts = () => {
    const next = !showDrafts;
    setShowDrafts(next);
    setSavingPref(true);
    api.patch('/users/me/settings', { showDraftsOnProfile: next })
      .catch(() => setShowDrafts(!next)) // revert on failure
      .finally(() => setSavingPref(false));
  };

  const fetchComics = () => {
    setLoading(true);
    api.get('/comics/mine')
      .then(r => setComics(r.data))
      .catch(e => toast.error(errMsg(e)))
      .finally(() => setLoading(false));
  };

  if (!user) return (
    <div className={styles.page}>
      <div className={styles.guestBanner}>
        <h2>Creator Dashboard</h2>
        <p>Log in to publish and manage your comics.</p>
        <Link to="/login" className="btn accent">Log in</Link>
      </div>
    </div>
  );

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Creator Dashboard</h1>
          <p className={styles.sub}>Publish and manage your comics, upload chapters.</p>
        </div>
        <div className={styles.headerActions}>
          <Link to="/comics" className="btn ghost">Browse Comics</Link>
          {view === 'list' && (
            <button className="btn accent" onClick={() => setView('create')}>+ New Comic</button>
          )}
        </div>
      </div>

      {view === 'create' && (
        <ComicForm
          onSaved={(slug) => { fetchComics(); setView('list'); }}
          onCancel={() => setView('list')}
        />
      )}

      {view === 'edit' && activeComic && (
        <ComicForm
          existing={activeComic}
          onSaved={() => { fetchComics(); setView('list'); setActiveComic(null); }}
          onCancel={() => { setView('list'); setActiveComic(null); }}
        />
      )}

      {view === 'chapters' && activeComic && (
        <ChaptersView
          comic={activeComic}
          onBack={() => { setView('list'); setActiveComic(null); fetchComics(); }}
        />
      )}

      {view === 'list' && (
        <>
          {!loading && comics.length > 0 && (
            <div className={styles.summary}>
              {[['Comics', comics.length], ['Views', comics.reduce((a, c) => a + c.view_count, 0)], ['Bookmarks', comics.reduce((a, c) => a + c.bookmark_count, 0)],
                ['Readers', comics.reduce((a, c) => a + c.reader_count, 0)], ['Published chapters', comics.reduce((a, c) => a + c.published_chapter_count, 0)]]
                .map(([l, v]) => <div key={l}><b>{Number(v).toLocaleString()}</b><span>{l}</span></div>)}
            </div>
          )}
          <div className={styles.settingsBox}>
            <div>
              <span className={styles.settingsTitle}>Show drafts on my public profile</span>
              <p className={styles.settingsDesc}>
                When on, visitors to your profile page can see your unpublished comics as "Upcoming".
              </p>
            </div>
            <button
              className={`${styles.toggle} ${showDrafts ? styles.toggleOn : ''}`}
              onClick={toggleShowDrafts}
              disabled={savingPref}
              aria-pressed={showDrafts}
            >
              <span className={styles.toggleKnob} />
            </button>
          </div>

          {loading ? (
            <div className={styles.loadingRow}>
              {[...Array(3)].map((_, i) => <div key={i} className={styles.skeleton} />)}
            </div>
          ) : comics.length === 0 ? (
            <div className={styles.empty}>
              
              <h3>No comics yet</h3>
              <p>Start publishing your first comic series.</p>
              <button className="btn accent" onClick={() => setView('create')}>Create Comic</button>
            </div>
          ) : (
            <div className={styles.comicGrid}>
              {comics.map(c => (
                <ComicRow
                  key={c.id}
                  comic={c}
                  onManageChapters={() => { setActiveComic(c); setView('chapters'); }}
                  onEdit={() => { setActiveComic(c); setView('edit'); }}
                  onRefresh={fetchComics}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ── Comic Form (create + edit) ─────────────────────────────────────────── */

function ComicForm({ existing, onSaved, onCancel }) {
  const toast = useToast();
  const isEdit = !!existing;
  const [form,    setForm]    = useState({
    title:       existing?.title       || '',
    description: existing?.description || '',
    style:       existing?.style       || 'manga',
    reading_dir: existing?.reading_dir || 'ltr',
    genre:       existing?.genre       || '',
    status:      existing?.status      || 'ongoing',
    is_mature:   existing?.is_mature   || false,
  });
  const [cover,   setCover]   = useState(null);
  const [preview, setPreview] = useState(existing?.cover_url ? imgUrl(existing.cover_url) : '');
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState('');
  const fileRef = useRef();

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const pickFile = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    setCover(f);
    setPreview(URL.createObjectURL(f));
  };

  const submit = async () => {
    if (!form.title.trim()) { setError('Title is required.'); return; }
    setSaving(true); setError('');
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (cover) fd.append('cover', cover);

      if (isEdit) {
        await api.patch(`/comics/${existing.slug}`, fd);
        onSaved(existing.slug);
      } else {
        const r = await api.post('/comics', fd);
        onSaved(r.data.slug);
      }
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to save comic.');
    } finally { setSaving(false); }
  };

  return (
    <div className={styles.formCard}>
      <h2 className={styles.formTitle}>{isEdit ? `Edit — ${existing.title}` : 'New Comic'}</h2>
      {error && <div className={styles.error}>{error}</div>}

      <div className={styles.formLayout}>
        <div className={styles.coverUpload} onClick={() => fileRef.current.click()}>
          {preview
            ? <img src={preview} alt="cover" className={styles.coverPreview} />
            : <div className={styles.coverPlaceholder}>
                
                <span>Upload Cover</span>
              </div>}
          <input ref={fileRef} type="file" accept="image/*" onChange={pickFile} hidden />
        </div>

        <div className={styles.fields}>
          <label className={styles.label}>Title *</label>
          <input className={styles.input} value={form.title} onChange={e => set('title', e.target.value)} placeholder="My Awesome Comic" />

          <label className={styles.label}>Description</label>
          <textarea className={styles.textarea} value={form.description} onChange={e => set('description', e.target.value)} placeholder="What's this comic about?" rows={3} />

          <div className={styles.fieldRow}>
            <div>
              <label className={styles.label}>Style</label>
              <select className={styles.select} value={form.style} onChange={e => set('style', e.target.value)}>
                {STYLES_LIST.map(s => <option key={s} value={s}>{s.replace('_',' ')}</option>)}
              </select>
            </div>
            <div>
              <label className={styles.label}>Reading Direction</label>
              <select className={styles.select} value={form.reading_dir} onChange={e => set('reading_dir', e.target.value)}>
                {READING_DIRS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </div>
            <div>
              <label className={styles.label}>Status</label>
              <select className={styles.select} value={form.status} onChange={e => set('status', e.target.value)}>
                {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          <label className={styles.label}>Genre</label>
          <input className={styles.input} value={form.genre} onChange={e => set('genre', e.target.value)} placeholder="e.g. Action, Romance, Fantasy" />

          <label className={styles.checkLabel}>
            <input type="checkbox" checked={form.is_mature} onChange={e => set('is_mature', e.target.checked)} />
            Mature content (18+)
          </label>
        </div>
      </div>

      <div className={styles.formActions}>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
        <button className="btn accent" onClick={submit} disabled={saving}>
          {saving ? (isEdit ? 'Saving…' : 'Creating…') : (isEdit ? 'Save Changes' : 'Create Comic')}
        </button>
      </div>
    </div>
  );
}

/* ── Comic row card ──────────────────────────────────────────────────────── */

function ComicRow({ comic, onManageChapters, onEdit, onRefresh }) {
  const toast = useToast();
  const [publishing, setPublishing] = useState(false);

  const togglePublish = async () => {
    setPublishing(true);
    try {
      await api.patch(`/comics/${comic.slug}`, { is_published: comic.is_published ? 'false' : 'true' });
      onRefresh();
    } catch (e) { toast.error(errMsg(e)); } finally { setPublishing(false); }
  };

  const deleteComic = async () => {
    if (!confirm(`Delete "${comic.title}"? This cannot be undone.`)) return;
    try { await api.delete(`/comics/${comic.slug}`); toast.success('Comic deleted'); onRefresh(); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className={styles.comicRow}>
      <div className={styles.rowCover}>
        {comic.cover_url
          ? <img src={imgUrl(comic.cover_url)} alt={comic.title} />
          : <div className={styles.rowNoCover}>{comic.title[0]}</div>}
      </div>
      <div className={styles.rowInfo}>
        <div className={styles.rowTitle}>{comic.title}</div>
        <div className={styles.rowMeta}>
          <span className={styles.metaChip}>{comic.style}</span>
          <span className={styles.metaChip}>{comic.status}</span>
          <span className={styles.metaChip}>{comic.chapter_count} chapters</span>
          <span className={styles.metaChip}>{comic.view_count} views</span>
          <span className={styles.metaChip}>{comic.bookmark_count} bookmarks</span>
          <span className={styles.metaChip}>{comic.like_count} likes</span>
          {comic.rating_count > 0 && <span className={styles.metaChip}>★ {comic.avg_rating} ({comic.rating_count})</span>}
          {comic.is_hidden ? <span className={`${styles.metaChip} ${styles.draft}`}>Hidden by moderators</span> : null}
          <span className={`${styles.metaChip} ${comic.is_published ? styles.published : styles.draft}`}>
            {comic.is_published ? 'Published' : 'Draft'}
          </span>
        </div>
      </div>
      <div className={styles.rowActions}>
        <button className="btn ghost" onClick={onManageChapters}>Chapters</button>
        <button className="btn ghost" onClick={onEdit}>Edit</button>
        <Link to={`/comics/${comic.slug}`} className="btn ghost" target="_blank">Preview</Link>
        <button className="btn ghost" onClick={togglePublish} disabled={publishing}>
          {comic.is_published ? 'Unpublish' : 'Publish'}
        </button>
        <button className={`btn ghost ${styles.deleteBtn}`} onClick={deleteComic}>Delete</button>
      </div>
    </div>
  );
}

/* ── Chapters manager ────────────────────────────────────────────────────── */

function ChaptersView({ comic, onBack }) {
  const toast = useToast();
  const [chapters,   setChapters]   = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [newCh,      setNewCh]      = useState({ chapter_num: '', title: '' });
  const [adding,     setAdding]     = useState(false);
  const [expanded,   setExpanded]   = useState(null); // chapterId with pages panel open
  const [chapterPages, setChapterPages] = useState({}); // chapterId -> pages[]

  useEffect(() => { fetchChapters(); }, []);

  const fetchChapters = async () => {
    setLoading(true);
    try {
      // Use creator-only endpoint that returns ALL chapters (including drafts)
      const r = await api.get(`/comics/${comic.slug}/chapters`);
      setChapters(r.data);
    } catch {
      // Fallback: get from comic detail (will only show published, but better than nothing)
      try {
        const r = await api.get(`/comics/${comic.slug}`);
        setChapters(r.data.chapters || []);
      } catch (e) { toast.error(errMsg(e)); }
    } finally { setLoading(false); }
  };

  const fetchPages = async (chapterId) => {
    try {
      const r = await api.get(`/comics/${comic.slug}/chapters/${chapterId}/pages`);
      setChapterPages(p => ({ ...p, [chapterId]: r.data }));
    } catch (e) { toast.error(errMsg(e)); }
  };

  const addChapter = async () => {
    if (!newCh.chapter_num) return;
    setAdding(true);
    try {
      await api.post(`/comics/${comic.slug}/chapters`, newCh);
      setNewCh({ chapter_num: '', title: '' });
      fetchChapters();
    } catch (e) { toast.error(errMsg(e)); } finally { setAdding(false); }
  };

  const deleteChapter = async (chapterId) => {
    if (!confirm('Delete this chapter and all its pages?')) return;
    try {
      await api.delete(`/comics/${comic.slug}/chapters/${chapterId}`);
      setExpanded(null);
      fetchChapters();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const toggleExpand = (chapterId) => {
    if (expanded === chapterId) {
      setExpanded(null);
    } else {
      setExpanded(chapterId);
      fetchPages(chapterId);
    }
  };

  return (
    <div className={styles.chaptersView}>
      <div className={styles.chViewHeader}>
        <button className="btn ghost" onClick={onBack}>← Back</button>
        <h2 className={styles.chViewTitle}>Chapters — {comic.title}</h2>
        <Link to={`/comics/${comic.slug}`} className="btn ghost" target="_blank">View Comic</Link>
      </div>

      {/* Add chapter */}
      <div className={styles.addChapter}>
        <h3 className={styles.addChTitle}>Add New Chapter</h3>
        <div className={styles.addChRow}>
          <input
            className={styles.input}
            style={{ width: 120 }}
            placeholder="Ch. number"
            type="number"
            step="0.1"
            value={newCh.chapter_num}
            onChange={e => setNewCh(c => ({ ...c, chapter_num: e.target.value }))}
          />
          <input
            className={styles.input}
            style={{ flex: 1 }}
            placeholder="Title (optional)"
            value={newCh.title}
            onChange={e => setNewCh(c => ({ ...c, title: e.target.value }))}
          />
          <button className="btn accent" onClick={addChapter} disabled={adding || !newCh.chapter_num}>
            {adding ? 'Adding…' : 'Add Chapter'}
          </button>
        </div>
      </div>

      {loading ? <p className={styles.loadingText}>Loading chapters…</p>
       : chapters.length === 0 ? <p className={styles.loadingText}>No chapters yet. Add one above.</p>
       : (
        <div className={styles.chapterCards}>
          {chapters.map(ch => (
            <ChapterCard
              key={ch.id}
              chapter={ch}
              comic={comic}
              pages={chapterPages[ch.id]}
              isExpanded={expanded === ch.id}
              onToggleExpand={() => toggleExpand(ch.id)}
              onPagesChanged={() => { fetchChapters(); fetchPages(ch.id); }}
              onDelete={() => deleteChapter(ch.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Single chapter card with page management ────────────────────────────── */

function ChapterCard({ chapter, comic, pages, isExpanded, onToggleExpand, onPagesChanged, onDelete }) {
  const toast = useToast();
  const [publishing,  setPublishing]  = useState(false);
  const [uploading,   setUploading]   = useState(false);
  const [uploadPct,   setUploadPct]   = useState(0);
  const [dragOver,    setDragOver]    = useState(false);
  const fileInputRef  = useRef();
  const folderInputRef = useRef();
  const zipInputRef   = useRef();

  const publishChapter = async () => {
    setPublishing(true);
    try {
      const willPublish = !chapter.is_published;
      await api.patch(`/comics/${comic.slug}/chapters/${chapter.id}/publish`, {
        publish: willPublish,
      });
      onPagesChanged();
    } catch (e) { toast.error(errMsg(e)); } finally { setPublishing(false); }
  };

  const doUpload = async (files, isZip = false) => {
    if (!files?.length) return;
    setUploading(true);
    setUploadPct(0);
    try {
      if (isZip) {
        const fd = new FormData();
        fd.append('zip', files[0]);
        await api.post(`/comics/${comic.slug}/chapters/${chapter.id}/pages/zip`, fd, {
          onUploadProgress: e => setUploadPct(Math.round(e.loaded * 100 / e.total)),
        });
      } else {
        const fd = new FormData();
        // Sort by name to preserve order
        Array.from(files)
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
          .forEach(f => fd.append('pages', f));
        await api.post(`/comics/${comic.slug}/chapters/${chapter.id}/pages`, fd, {
          onUploadProgress: e => setUploadPct(Math.round(e.loaded * 100 / e.total)),
        });
      }
      onPagesChanged();
    } catch (e) { toast.error(errMsg(e)); } finally { setUploading(false); setUploadPct(0); }
  };

  const deletePage = async (pageId) => {
    try {
      await api.delete(`/comics/${comic.slug}/chapters/${chapter.id}/pages/${pageId}`);
      onPagesChanged();
    } catch (e) { toast.error(errMsg(e)); }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const files = e.dataTransfer.files;
    if (!files?.length) return;
    // If single zip
    if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
      doUpload([files[0]], true);
    } else {
      doUpload(files, false);
    }
  };

  return (
    <div className={styles.chapterCard}>
      <div className={styles.chCardTop} onClick={onToggleExpand} style={{ cursor: 'pointer' }}>
        <span className={styles.chCardNum}>Ch.{chapter.chapter_num}</span>
        <span className={styles.chCardTitle}>{chapter.title || `Chapter ${chapter.chapter_num}`}</span>
        <span className={styles.chCardPages}>{chapter.page_count ?? 0} pages</span>
        <span className={`${styles.chStatus} ${chapter.is_published ? styles.published : styles.draft}`}>
          {chapter.is_published ? 'Live' : 'Draft'}
        </span>
        <span className={styles.expandIcon}>{isExpanded ? '▲' : '▼'}</span>
      </div>

      {isExpanded && (
        <div className={styles.chExpandedBody}>

          {/* Upload zone */}
          <div
            className={`${styles.dropZone} ${dragOver ? styles.dropZoneActive : ''}`}
            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
          >
            {uploading ? (
              <div className={styles.uploadProgress}>
                <div className={styles.progressBar}>
                  <div className={styles.progressFill} style={{ width: `${uploadPct}%` }} />
                </div>
                <span className={styles.uploadPct}>{uploadPct}%</span>
              </div>
            ) : (
              <>
                
                <span className={styles.dropLabel}>Drag & drop images or ZIP here</span>
                <div className={styles.uploadBtns}>
                  <input ref={fileInputRef}   type="file" accept="image/*" multiple hidden onChange={e => doUpload(e.target.files)} />
                  <input ref={folderInputRef} type="file" accept="image/*" multiple hidden webkitdirectory="true" onChange={e => doUpload(e.target.files)} />
                  <input ref={zipInputRef}    type="file" accept=".zip"    hidden onChange={e => doUpload(e.target.files, true)} />
                  <button className="btn ghost" onClick={() => fileInputRef.current.click()}>Images</button>
                  <button className="btn ghost" onClick={() => folderInputRef.current.click()}>Folder</button>
                  <button className="btn ghost" onClick={() => zipInputRef.current.click()}>ZIP</button>
                </div>
              </>
            )}
          </div>

          {/* Page previews */}
          {pages && pages.length > 0 && (
            <div className={styles.pagesGrid}>
              {pages.map((p, idx) => (
                <div key={p.id} className={styles.pageThumb}>
                  <img src={imgUrl(p.image_url)} alt={`Page ${p.page_num}`} loading="lazy" />
                  <div className={styles.pageOverlay}>
                    <span className={styles.pageNum}>#{p.page_num}</span>
                    <button
                      className={styles.deletePageBtn}
                      onClick={() => deletePage(p.id)}
                      title="Delete page"
                    >x</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Chapter actions */}
          <div className={styles.chCardActions}>
            <button
              className={chapter.is_published ? 'btn ghost' : 'btn accent'}
              onClick={publishChapter}
              disabled={publishing}
            >
              {publishing ? '…' : chapter.is_published ? 'Unpublish' : 'Publish Chapter'}
            </button>
            <Link to={`/comics/${comic.slug}/chapters/${chapter.id}`} className="btn ghost" target="_blank">
              Preview
            </Link>
            <button className={`btn ghost ${styles.deleteBtn}`} onClick={onDelete}>
              Delete Chapter
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
