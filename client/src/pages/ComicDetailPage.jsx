import { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import { HeartIcon, BookmarkIcon, PlayIcon, SkipForwardIcon, StarIcon } from '../components/common/Icons';
import UserPopover from '../components/user/UserPopover';
import ShareComicModal from '../components/comics/ShareComicModal';
import ReportButton from '../components/common/ReportButton';
import styles from './ComicDetailPage.module.css';

const API_BASE = import.meta.env.VITE_UPLOADS_URL || '';
function imgUrl(url) {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${API_BASE}${url}`;
}

export default function ComicDetailPage() {
  const { slug } = useParams();
  const { user }  = useAuth();
  const navigate  = useNavigate();

  const [comic,      setComic]      = useState(null);
  const [social,     setSocial]     = useState({ liked: false, bookmarked: false });
  const [comments,   setComments]   = useState([]);
  const [newComment, setNewComment] = useState('');
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState('');
  const [posting,    setPosting]    = useState(false);
  const [shareMode,  setShareMode]  = useState(null); // 'share' | 'recommend' | null

  // Ratings & reviews
  const [ratingData, setRatingData] = useState({ reviews: [], average: 0, count: 0, page: 1, pages: 1 });
  const [ratingSort,  setRatingSort]  = useState('newest');
  const [ratingPage,  setRatingPage]  = useState(1);
  const [myRating,    setMyRating]    = useState(null);   // { rating, review } | null
  const [draftStars,  setDraftStars]  = useState(0);
  const [draftReview, setDraftReview] = useState('');
  const [hoverStar,   setHoverStar]   = useState(0);
  const [savingRating, setSavingRating] = useState(false);

  useEffect(() => {
    setLoading(true);
    api.get(`/comics/${slug}`)
      .then(r => { setComic(r.data); })
      .catch(() => setError('Comic not found.'))
      .finally(() => setLoading(false));

    api.get(`/comics/${slug}/comments`).then(r => setComments(r.data)).catch(() => {});

    if (user) {
      api.get(`/comics/${slug}/social`).then(r => setSocial(r.data)).catch(() => {});
      api.get(`/comics/${slug}/ratings/mine`).then(r => {
        if (r.data) {
          setMyRating(r.data);
          setDraftStars(r.data.rating);
          setDraftReview(r.data.review || '');
        }
      }).catch(() => {});
    }
  }, [slug, user]);

  const fetchRatings = useCallback(() => {
    api.get(`/comics/${slug}/ratings`, { params: { sort: ratingSort, page: ratingPage } })
      .then(r => setRatingData(r.data))
      .catch(() => {});
  }, [slug, ratingSort, ratingPage]);

  useEffect(() => { fetchRatings(); }, [fetchRatings]);

  const submitRating = async () => {
    if (!user) { navigate('/login'); return; }
    if (!draftStars) return;
    setSavingRating(true);
    try {
      await api.post(`/comics/${slug}/ratings`, { rating: draftStars, review: draftReview });
      setMyRating({ rating: draftStars, review: draftReview });
      fetchRatings();
      api.get(`/comics/${slug}`).then(r => setComic(r.data)).catch(() => {});
    } catch (err) {
      alert(err.response?.data?.error || 'Could not save your rating.');
    } finally { setSavingRating(false); }
  };

  const deleteRating = async () => {
    if (!confirm('Remove your rating and review?')) return;
    setSavingRating(true);
    try {
      await api.delete(`/comics/${slug}/ratings`);
      setMyRating(null);
      setDraftStars(0);
      setDraftReview('');
      fetchRatings();
      api.get(`/comics/${slug}`).then(r => setComic(r.data)).catch(() => {});
    } catch {} finally { setSavingRating(false); }
  };

  const toggleLike = async () => {
    if (!user) { navigate('/login'); return; }
    const wasLiked = social.liked;
    setSocial(s => ({ ...s, liked: !s.liked }));
    setComic(c => ({ ...c, like_count: c.like_count + (wasLiked ? -1 : 1) }));
    try {
      if (wasLiked) await api.delete(`/comics/${slug}/like`);
      else          await api.post(`/comics/${slug}/like`);
    } catch {
      setSocial(s => ({ ...s, liked: wasLiked }));
      setComic(c => ({ ...c, like_count: c.like_count + (wasLiked ? 1 : -1) }));
    }
  };

  const toggleBookmark = async () => {
    if (!user) { navigate('/login'); return; }
    const was = social.bookmarked;
    setSocial(s => ({ ...s, bookmarked: !s.bookmarked }));
    setComic(c => ({ ...c, bookmark_count: c.bookmark_count + (was ? -1 : 1) }));
    try {
      if (was) await api.delete(`/comics/${slug}/bookmark`);
      else     await api.post(`/comics/${slug}/bookmark`);
    } catch {
      setSocial(s => ({ ...s, bookmarked: was }));
      setComic(c => ({ ...c, bookmark_count: c.bookmark_count + (was ? 1 : -1) }));
    }
  };

  const postComment = async () => {
    if (!newComment.trim() || posting) return;
    setPosting(true);
    try {
      await api.post(`/comics/${slug}/comments`, { body: newComment.trim() });
      const r = await api.get(`/comics/${slug}/comments`);
      setComments(r.data);
      setNewComment('');
    } catch {} finally { setPosting(false); }
  };

  if (loading) return <div className={styles.loadingPage}><div className={styles.spinner} /></div>;
  if (error)   return <div className={styles.errorPage}><p>{error}</p><Link to="/comics" className="btn ghost">← Back to Comics</Link></div>;

  const isOwner      = user && user.id === comic.user_id;
  const firstChapter = comic.chapters?.[0];
  const lastChapter  = comic.chapters?.[comic.chapters.length - 1];

  return (
    <div className={styles.page}>
      <div className={styles.breadcrumb}>
        <Link to="/comics">Comics</Link>
        <span>›</span>
        <span>{comic.title}</span>
      </div>

      {/* Draft banner for owner */}
      {isOwner && !comic.is_published && (
        <div className={styles.draftBanner}>
          This comic is not published yet — only you can see it.
          <Link to="/creator/dashboard" className={styles.draftLink}>Go to Dashboard</Link>
        </div>
      )}

      <div className={styles.hero}>
        <div className={styles.coverWrap}>
          {comic.cover_url
            ? <img src={imgUrl(comic.cover_url)} alt={comic.title} className={styles.cover} />
            : <div className={styles.noCover}>{comic.title[0]}</div>}
        </div>

        <div className={styles.info}>
          <div className={styles.badges}>
            <span className={`${styles.badge} ${styles[comic.status]}`}>{comic.status}</span>
            <span className={styles.badge}>{comic.style?.replace('_', ' ')}</span>
            {comic.is_mature && <span className={`${styles.badge} ${styles.mature}`}>18+</span>}
          </div>

          <h1 className={styles.title}>{comic.title}</h1>
          <p className={styles.author}>
            by <Link to={`/users/${comic.author}`} className={styles.authorLink}>{comic.author}</Link>
          </p>

          {comic.genre && <p className={styles.genre}>{comic.genre}</p>}
          {comic.description && <p className={styles.description}>{comic.description}</p>}

          <div className={styles.stats}>
            <span className={styles.stat}>{comic.view_count?.toLocaleString()} views</span>
            <span className={styles.stat}>{comic.like_count} likes</span>
            <span className={styles.stat}>{comic.bookmark_count} saves</span>
            <span className={styles.stat}>{comic.chapters?.length} chapters</span>
            {comic.rating_count > 0 && (
              <span className={styles.stat}>
                <StarIcon size={13} filled /> {parseFloat(comic.avg_rating).toFixed(1)} ({comic.rating_count})
              </span>
            )}
          </div>

          <div className={styles.actions}>
            {firstChapter && (
              <Link
                to={`/comics/${slug}/chapters/${firstChapter.id}`}
                className={`btn accent ${styles.readBtn}`}
              ><PlayIcon size={16} /> Start Reading</Link>
            )}
            {lastChapter && lastChapter.id !== firstChapter?.id && (
              <Link
                to={`/comics/${slug}/chapters/${lastChapter.id}`}
                className={`btn ghost ${styles.readBtn}`}
              ><SkipForwardIcon size={16} /> Latest Chapter</Link>
            )}
            <button
              className={`${styles.iconBtn} ${social.liked ? styles.liked : ''}`}
              onClick={toggleLike}
              title={social.liked ? 'Unlike' : 'Like'}
            >
              <HeartIcon size={17} filled={social.liked} />
              {social.liked ? 'Liked' : 'Like'}
            </button>
            <button
              className={`${styles.iconBtn} ${social.bookmarked ? styles.bookmarked : ''}`}
              onClick={toggleBookmark}
              title={social.bookmarked ? 'Remove bookmark' : 'Bookmark'}
            >
              <BookmarkIcon size={17} filled={social.bookmarked} />
              {social.bookmarked ? 'Saved' : 'Save'}
            </button>
            <button className={styles.iconBtn} onClick={() => user ? setShareMode('share') : navigate('/login')} title="Share">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/><line x1="15.4" y1="6.5" x2="8.6" y2="10.5"/></svg>
              Share
            </button>
            <button className={styles.iconBtn} onClick={() => user ? setShareMode('recommend') : navigate('/login')} title="Recommend">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"/><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>
              Recommend
            </button>
            {comic && !isOwner && <ReportButton type="comic" id={comic.id} className={styles.iconBtn}>Report</ReportButton>}
          </div>
        </div>
      </div>

      {shareMode && (
        <ShareComicModal
          comic={{ id: comic.id, title: comic.title, author: comic.author, cover_url: comic.cover_url }}
          mode={shareMode}
          onClose={() => setShareMode(null)}
        />
      )}

      <div className={styles.sections}>
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Chapters ({comic.chapters?.length})</h2>
          {!comic.chapters?.length ? (
            <p className={styles.emptyMsg}>No chapters published yet.</p>
          ) : (
            <div className={styles.chapterList}>
              {comic.chapters.map(ch => (
                <Link
                  key={ch.id}
                  to={`/comics/${slug}/chapters/${ch.id}`}
                  className={styles.chapterRow}
                >
                  <span className={styles.chNum}>Ch.{ch.chapter_num}</span>
                  <span className={styles.chTitle}>{ch.title || `Chapter ${ch.chapter_num}`}</span>
                  <span className={styles.chMeta}>
                    {ch.page_count} pages · {timeAgo(ch.created_at)}
                  </span>
                  {isOwner && !ch.is_published && (
                    <span className={styles.draftTag}>Draft</span>
                  )}
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Ratings & Reviews</h2>

          <div className={styles.ratingSummary}>
            <div className={styles.ratingAvgBlock}>
              <span className={styles.ratingAvgNum}>{ratingData.average?.toFixed(1) || '0.0'}</span>
              <div className={styles.ratingStarsRow}>
                {[1,2,3,4,5].map(n => (
                  <StarIcon key={n} size={16} filled={n <= Math.round(ratingData.average || 0)} />
                ))}
              </div>
              <span className={styles.ratingCountLbl}>{ratingData.count} rating{ratingData.count !== 1 ? 's' : ''}</span>
            </div>
          </div>

          {user ? (
            <div className={styles.myRatingBox}>
              <p className={styles.myRatingLabel}>
                {myRating ? 'Your rating' : 'Rate this comic'}
              </p>
              <div className={styles.starPicker}>
                {[1,2,3,4,5].map(n => (
                  <button
                    key={n}
                    type="button"
                    className={`${styles.starBtn} ${n <= (hoverStar || draftStars) ? styles.starBtnActive : ''}`}
                    onMouseEnter={() => setHoverStar(n)}
                    onMouseLeave={() => setHoverStar(0)}
                    onClick={() => setDraftStars(n)}
                    aria-label={`${n} star${n > 1 ? 's' : ''}`}
                  >
                    <StarIcon size={22} filled={n <= (hoverStar || draftStars)} />
                  </button>
                ))}
              </div>
              <textarea
                className={styles.reviewTextarea}
                placeholder="Write an optional review…"
                value={draftReview}
                onChange={e => setDraftReview(e.target.value)}
                rows={3}
              />
              <div className={styles.myRatingActions}>
                <button
                  className="btn accent"
                  onClick={submitRating}
                  disabled={!draftStars || savingRating}
                >{savingRating ? 'Saving…' : myRating ? 'Update Rating' : 'Submit Rating'}</button>
                {myRating && (
                  <button className="btn ghost" onClick={deleteRating} disabled={savingRating}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className={styles.loginPrompt}>
              <Link to="/login" className={styles.loginLink}>Log in</Link> to rate this comic.
            </p>
          )}

          <div className={styles.sortRow}>
            <button
              className={`${styles.sortBtn} ${ratingSort === 'newest' ? styles.sortActive : ''}`}
              onClick={() => { setRatingSort('newest'); setRatingPage(1); }}
            >Newest</button>
            <button
              className={`${styles.sortBtn} ${ratingSort === 'highest' ? styles.sortActive : ''}`}
              onClick={() => { setRatingSort('highest'); setRatingPage(1); }}
            >Highest Rated</button>
            <button
              className={`${styles.sortBtn} ${ratingSort === 'lowest' ? styles.sortActive : ''}`}
              onClick={() => { setRatingSort('lowest'); setRatingPage(1); }}
            >Lowest Rated</button>
          </div>

          {ratingData.reviews.length === 0 ? (
            <p className={styles.emptyMsg}>No reviews yet — be the first to rate this comic.</p>
          ) : (
            <div className={styles.reviewList}>
              {ratingData.reviews.map(r => (
                <div key={r.id} className={styles.reviewCard}>
                  <UserPopover username={r.username}>
                    <div className={styles.commentAvatar}>
                      {r.avatar_url
                        ? <img src={imgUrl(r.avatar_url)} alt={r.username} />
                        : r.username[0].toUpperCase()
                      }
                    </div>
                  </UserPopover>
                  <div className={styles.reviewBody}>
                    <div className={styles.reviewMeta}>
                      <UserPopover username={r.username}>
                        <strong className={styles.clickableName}>{r.username}</strong>
                      </UserPopover>
                      <span className={styles.reviewStars}>
                        {[1,2,3,4,5].map(n => <StarIcon key={n} size={12} filled={n <= r.rating} />)}
                      </span>
                      <span className={styles.reviewTime}>{timeAgo(r.created_at)}</span>
                    </div>
                    {r.review && <p className={styles.reviewText}>{r.review}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {ratingData.pages > 1 && (
            <div className={styles.ratingPagination}>
              <button className="btn ghost" disabled={ratingPage <= 1} onClick={() => setRatingPage(p => p - 1)}>← Prev</button>
              <span className={styles.ratingPageInfo}>Page {ratingPage} of {ratingData.pages}</span>
              <button className="btn ghost" disabled={ratingPage >= ratingData.pages} onClick={() => setRatingPage(p => p + 1)}>Next →</button>
            </div>
          )}
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Comments ({comments.length})</h2>

          {user ? (
            <div className={styles.commentForm}>
              <div className={styles.commentAvatar}>{user.username[0].toUpperCase()}</div>
              <div className={styles.commentInputWrap}>
                <textarea
                  className={styles.commentInput}
                  placeholder="Write a comment…"
                  value={newComment}
                  onChange={e => setNewComment(e.target.value)}
                  rows={3}
                />
                <button
                  className="btn accent"
                  onClick={postComment}
                  disabled={!newComment.trim() || posting}
                >{posting ? 'Posting…' : 'Post'}</button>
              </div>
            </div>
          ) : (
            <p className={styles.loginPrompt}>
              <Link to="/login" className={styles.loginLink}>Log in</Link> to leave a comment.
            </p>
          )}

          <div className={styles.commentList}>
            {comments.map(c => (
              <div key={c.id} className={styles.comment}>
                <UserPopover username={c.username}>
                  <div className={styles.commentAvatar}>
                    {c.avatar_url
                      ? <img src={imgUrl(c.avatar_url)} alt={c.username} />
                      : c.username[0].toUpperCase()
                    }
                  </div>
                </UserPopover>
                <div className={styles.commentBody}>
                  <div className={styles.commentMeta}>
                    <UserPopover username={c.username}>
                      <strong className={styles.clickableName}>{c.username}</strong>
                    </UserPopover>
                    <span className={styles.commentTime}>{timeAgo(c.created_at)}</span>
                  </div>
                  <p className={styles.commentText}>{c.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr)) / 1000;
  if (diff < 60)      return 'just now';
  if (diff < 3600)    return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400)   return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}
