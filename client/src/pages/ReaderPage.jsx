import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api, { errMsg } from '../utils/api';
import { imgUrl } from '../utils/media';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';
import styles from './ReaderPage.module.css';

export default function ReaderPage() {
  const { slug, chapterId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const rootRef = useRef(null);

  const [pages, setPages]     = useState([]);
  const [comic, setComic]     = useState(null);
  const [chapter, setChapter] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [mode, setMode]       = useState(() => localStorage.getItem('rawink_reader_mode') || '');
  const [curPage, setCurPage] = useState(0);
  const [uiHidden, setUiHidden] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const timer = useRef(null);
  const resumeTo = useRef(0);

  const rtl = comic?.reading_dir === 'rtl';

  /* ── Load comic + chapter pages + resume position ── */
  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null); setPages([]); setCurPage(0);
    window.scrollTo(0, 0);

    Promise.all([api.get(`/comics/${slug}`), api.get(`/comics/${slug}/chapters/${chapterId}/pages`)])
      .then(async ([comicRes, pagesRes]) => {
        if (!alive) return;
        const c = comicRes.data;
        const ch = c.chapters?.find(x => String(x.id) === String(chapterId)) || null;
        setComic(c); setPages(pagesRes.data); setChapter(ch);
        setMode(m => m || (c.reading_dir === 'vertical' ? 'scroll' : 'page'));

        if (user && c.id && ch) {
          api.post('/users/log-read', { comicId: c.id, chapterId: ch.id }).catch(() => {});
          try {
            const [{ data: prog }, { data: soc }] = await Promise.all([api.get(`/users/progress/${c.id}`), api.get(`/comics/${slug}/social`)]);
            if (!alive) return;
            setBookmarked(!!soc.bookmarked);
            if (prog && String(prog.chapter_id) === String(ch.id) && !prog.completed && prog.page_num > 1) {
              resumeTo.current = Math.min(prog.page_num - 1, pagesRes.data.length - 1);
              setCurPage(resumeTo.current);
            }
          } catch { /* resume is best-effort */ }
        }
      })
      .catch(err => alive && setError({ status: err.response?.status, message: errMsg(err, 'Could not load this chapter.') }))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [slug, chapterId, user?.id]);

  /* ── Save progress (debounced) ── */
  useEffect(() => {
    if (!user || !comic?.id || !chapter?.id || !pages.length) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api.post('/users/progress', {
        comicId: comic.id, chapterId: chapter.id, pageNum: curPage + 1, totalPages: pages.length,
        completed: curPage >= pages.length - 1,
      }).catch(() => {});
    }, 700);
    return () => clearTimeout(timer.current);
  }, [curPage, comic?.id, chapter?.id, pages.length, user]);

  const next = useCallback(() => setCurPage(p => Math.min(p + 1, pages.length - 1)), [pages.length]);
  const prev = useCallback(() => setCurPage(p => Math.max(p - 1, 0)), []);

  /* ── Scroll mode: track which page is on screen; resume scroll position ── */
  const pageEls = useRef([]);
  useEffect(() => {
    if (mode !== 'scroll' || !pages.length) return;
    if (resumeTo.current > 0) { pageEls.current[resumeTo.current]?.scrollIntoView(); resumeTo.current = 0; }
    const io = new IntersectionObserver(entries => {
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (hit) setCurPage(Number(hit.target.dataset.i));
    }, { threshold: [0.25, 0.6] });
    pageEls.current.forEach(el => el && io.observe(el));
    return () => io.disconnect();
  }, [mode, pages]);

  /* ── Fullscreen ── */
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenEnabled) return toast.info('Fullscreen is not supported in this browser.');
    if (document.fullscreenElement) document.exitFullscreen(); else rootRef.current?.requestFullscreen?.().catch(() => {});
  }, [toast]);
  useEffect(() => {
    const h = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);

  /* ── Keyboard ── */
  useEffect(() => {
    const h = e => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      if (e.key === 'h' || e.key === 'H') setUiHidden(v => !v);
      if (mode !== 'page') return;
      if (e.key === 'ArrowRight') (rtl ? prev : next)();
      if (e.key === 'ArrowLeft')  (rtl ? next : prev)();
      if (e.key === 'ArrowDown' || e.key === ' ') { e.preventDefault(); next(); }
      if (e.key === 'ArrowUp') prev();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [mode, next, prev, rtl, toggleFullscreen]);

  /* ── Preload upcoming pages in page mode ── */
  useEffect(() => {
    if (mode !== 'page') return;
    [1, 2].forEach(n => { const p = pages[curPage + n]; if (p) { const im = new Image(); im.src = imgUrl(p.image_url); } });
  }, [curPage, mode, pages]);

  const chooseMode = m => { setMode(m); localStorage.setItem('rawink_reader_mode', m); if (m === 'page') window.scrollTo(0, 0); };

  const toggleBookmark = async () => {
    if (!user) return toast.info('Log in to bookmark comics.');
    try {
      if (bookmarked) await api.delete(`/comics/${slug}/bookmark`); else await api.post(`/comics/${slug}/bookmark`);
      setBookmarked(b => !b);
      toast.success(bookmarked ? 'Bookmark removed' : 'Comic bookmarked');
    } catch (e) { toast.error(errMsg(e)); }
  };

  const chapters = comic?.chapters || [];
  const curIdx = chapters.findIndex(c => String(c.id) === String(chapterId));
  const prevChap = chapters[curIdx - 1];
  const nextChap = chapters[curIdx + 1];
  const pct = pages.length ? ((curPage + 1) / pages.length) * 100 : 0;

  if (loading) return <div className={styles.loadingPage}><div className={styles.spinner} /><p>Loading chapter…</p></div>;
  if (error) return (
    <div className={styles.errorPage}>
      <p>{error.status === 404 ? 'This chapter doesn’t exist or isn’t published.' : error.message}</p>
      <Link to={`/comics/${slug}`} className="btn ghost">← Back to comic</Link>
    </div>
  );

  const effectiveMode = mode || 'page';

  return (
    <div ref={rootRef} className={`${styles.reader} ${uiHidden ? styles.uiHidden : ''}`}>
      <div className={styles.progressTrack}><i style={{ width: `${pct}%` }} /></div>

      <div className={styles.topBar}>
        <Link to={`/comics/${slug}`} className={styles.backLink}>← {comic?.title}</Link>

        <select className={styles.chapterSelect} value={chapterId} aria-label="Select chapter"
          onChange={e => navigate(`/comics/${slug}/chapters/${e.target.value}`)}>
          {chapters.map(c => <option key={c.id} value={c.id}>Ch. {Number(c.chapter_num)}{c.title ? ` — ${c.title}` : ''}{!c.is_published ? ' (draft)' : ''}</option>)}
        </select>

        <div className={styles.controls}>
          <button className={`${styles.modeBtn} ${effectiveMode === 'scroll' ? styles.modeActive : ''}`} onClick={() => chooseMode('scroll')}>Scroll</button>
          <button className={`${styles.modeBtn} ${effectiveMode === 'page' ? styles.modeActive : ''}`} onClick={() => chooseMode('page')}>Pages</button>
          <button className={styles.hideBtn} onClick={toggleBookmark} aria-pressed={bookmarked} title="Bookmark">{bookmarked ? '★ Saved' : '☆ Save'}</button>
          <button className={styles.hideBtn} onClick={toggleFullscreen} title="Fullscreen (F)">{fullscreen ? 'Exit full' : 'Fullscreen'}</button>
          <button className={styles.hideBtn} onClick={() => setUiHidden(true)} title="Distraction-free (H)">Focus</button>
        </div>
      </div>

      {uiHidden && <button className={styles.showUi} onClick={() => setUiHidden(false)}>Show controls</button>}

      {pages.length === 0 ? (
        <div className={styles.emptyPages}><p>This chapter has no pages yet.</p></div>
      ) : effectiveMode === 'scroll' ? (
        <div className={styles.scrollView}>
          {pages.map((p, i) => (
            <img key={p.id} ref={el => (pageEls.current[i] = el)} data-i={i} src={imgUrl(p.image_url)} alt={`Page ${p.page_num}`}
              className={styles.scrollPage} loading={i < 2 ? 'eager' : 'lazy'} decoding="async" onClick={() => setUiHidden(h => !h)} />
          ))}
        </div>
      ) : (
        <div className={styles.pageView}>
          <img src={imgUrl(pages[curPage]?.image_url)} alt={`Page ${curPage + 1}`} className={styles.singlePage} decoding="async" />
          <div className={styles.zoneLeft}  onClick={rtl ? next : prev} aria-label={rtl ? 'Next page' : 'Previous page'} />
          <div className={styles.zoneMid}   onClick={() => setUiHidden(h => !h)} />
          <div className={styles.zoneRight} onClick={rtl ? prev : next} aria-label={rtl ? 'Previous page' : 'Next page'} />
          <div className={styles.pageCounter}>{curPage + 1} / {pages.length}</div>
        </div>
      )}

      <div className={styles.bottomBar}>
        <div className={styles.chapterNav}>
          {prevChap ? <Link to={`/comics/${slug}/chapters/${prevChap.id}`} className="btn ghost">← Ch.{Number(prevChap.chapter_num)}</Link> : <span />}
          <Link to={`/comics/${slug}`} className="btn ghost">Chapter list</Link>
          {nextChap ? <Link to={`/comics/${slug}/chapters/${nextChap.id}`} className="btn accent">Ch.{Number(nextChap.chapter_num)} →</Link>
                    : <Link to={`/comics/${slug}`} className="btn ghost">Finished</Link>}
        </div>
        {effectiveMode === 'page' && pages.length > 0 && (
          <div className={styles.pageControls}>
            <button className="btn ghost" onClick={prev} disabled={curPage === 0}>‹ Prev</button>
            <input type="range" className={styles.slider} min={1} max={pages.length} value={curPage + 1} onChange={e => setCurPage(Number(e.target.value) - 1)} aria-label="Page" />
            <span className={styles.pageLabel}>{curPage + 1} / {pages.length}</span>
            <button className="btn ghost" onClick={next} disabled={curPage === pages.length - 1}>Next ›</button>
          </div>
        )}
      </div>
    </div>
  );
}
