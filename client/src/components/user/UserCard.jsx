import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../utils/api';
import { imgUrl } from '../../utils/media';
import AvatarLightbox from './AvatarLightbox';
import styles from './UserCard.module.css';

/**
 * profile shape (from GET /api/users/:username/profile):
 * { username, avatar_url, role, streak, comicsReadCount,
 *   followerCount, followingCount, isFollowing,
 *   publishedComics: [], draftComics: [], showDraftsOnProfile, isOwner }
 *
 * compact: smaller layout for popovers/hover cards
 * linkToProfile: wraps the card in a link to the full profile page
 * onFollowersClick / onFollowingClick: optional — makes those stats clickable (e.g. to open a list modal)
 */
export default function UserCard({ profile, compact = false, linkToProfile = false, onFollowersClick, onFollowingClick }) {
  const { user: viewer } = useAuth();
  const cardRef = useRef(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [isFollowing, setIsFollowing] = useState(!!profile?.isFollowing);
  const [followerCount, setFollowerCount] = useState(profile?.followerCount ?? 0);
  const [followBusy, setFollowBusy] = useState(false);

  if (!profile) return null;

  const handleMouseMove = (e) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;  // 0 - 1
    const py = (e.clientY - rect.top) / rect.height;  // 0 - 1
    const rotateY = (px - 0.5) * 14; // left/right tilt
    const rotateX = (0.5 - py) * 14; // up/down tilt
    setTilt({ x: rotateX, y: rotateY });
  };

  const resetTilt = () => setTilt({ x: 0, y: 0 });

  const initials = profile.username?.[0]?.toUpperCase() || '?';
  const avatar = imgUrl(profile.avatar_url);

  const isOwnProfile = viewer && viewer.username === profile.username;
  const canFollow = viewer && !isOwnProfile;

  const toggleFollow = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canFollow || followBusy) return;
    setFollowBusy(true);
    const next = !isFollowing;
    setIsFollowing(next);
    setFollowerCount(c => c + (next ? 1 : -1));
    try {
      if (next) await api.post(`/users/${profile.username}/follow`);
      else await api.delete(`/users/${profile.username}/follow`);
    } catch {
      // revert on failure
      setIsFollowing(!next);
      setFollowerCount(c => c + (next ? -1 : 1));
    } finally {
      setFollowBusy(false);
    }
  };

  const inner = (
    <div
      ref={cardRef}
      className={`${styles.card} ${compact ? styles.compact : ''}`}
      style={{
        transform: `perspective(800px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={resetTilt}
    >
      <div className={styles.shine} style={{
        background: `radial-gradient(circle at ${50 + tilt.y * 3}% ${50 - tilt.x * 3}%, rgba(255,255,255,0.16), transparent 55%)`,
      }} />

      <div className={styles.header}>
        <div
          className={`${styles.avatarWrap} ${avatar ? styles.avatarClickable : ''}`}
          onDoubleClick={(e) => {
            if (!avatar) return;
            e.preventDefault();
            e.stopPropagation();
            setLightboxOpen(true);
          }}
          title={avatar ? 'Double-click to view photo' : undefined}
        >
          {avatar
            ? <img src={avatar} alt={profile.username} className={styles.avatarImg} />
            : <div className={styles.avatarInitials}>{initials}</div>
          }
        </div>
        <div className={styles.identity}>
          <span className={styles.username}>{profile.username}</span>
          <span className={styles.role}>{profile.role}</span>
        </div>
        {canFollow && (
          <button
            className={`${styles.followBtn} ${isFollowing ? styles.following : ''}`}
            onClick={toggleFollow}
            disabled={followBusy}
          >
            {isFollowing ? 'Following' : 'Follow'}
          </button>
        )}
      </div>

      {profile.bio && (
        <p className={styles.bio}>{profile.bio}</p>
      )}

      <div className={styles.stats}>
        <div className={styles.stat}>
          <span className={styles.statValue}>{profile.publishedComics?.length ?? 0}</span>
          <span className={styles.statLabel}>published</span>
        </div>
        <div className={styles.statDivider} />
        <div
          className={`${styles.stat} ${onFollowersClick ? styles.statClickable : ''}`}
          onClick={onFollowersClick ? (e) => { e.preventDefault(); e.stopPropagation(); onFollowersClick(); } : undefined}
        >
          <span className={styles.statValue}>{followerCount}</span>
          <span className={styles.statLabel}>followers</span>
        </div>
        <div className={styles.statDivider} />
        <div
          className={`${styles.stat} ${onFollowingClick ? styles.statClickable : ''}`}
          onClick={onFollowingClick ? (e) => { e.preventDefault(); e.stopPropagation(); onFollowingClick(); } : undefined}
        >
          <span className={styles.statValue}>{profile.followingCount ?? 0}</span>
          <span className={styles.statLabel}>following</span>
        </div>
      </div>

      <div className={styles.subStats}>
        <span>🔥 {profile.streak ?? 0} day streak</span>
        <span>📖 {profile.comicsReadCount ?? 0} comics read</span>
      </div>

      {!compact && profile.publishedComics?.length > 0 && (
        <div className={styles.section}>
          <span className={styles.sectionLabel}>Published</span>
          <div className={styles.comicChips}>
            {profile.publishedComics.slice(0, 6).map(c => (
              <span key={c.id} className={styles.chip}>{c.title}</span>
            ))}
          </div>
        </div>
      )}

      {!compact && profile.draftComics?.length > 0 && (
        <div className={styles.section}>
          <span className={styles.sectionLabel}>Upcoming</span>
          <div className={styles.comicChips}>
            {profile.draftComics.slice(0, 6).map(c => (
              <span key={c.id} className={`${styles.chip} ${styles.chipDraft}`}>{c.title}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  if (linkToProfile) {
    return (
      <>
        <Link
          to={`/users/${profile.username}`}
          className={styles.cardLink}
          onClick={(e) => { if (lightboxOpen) e.preventDefault(); }}
        >
          {inner}
        </Link>
        {lightboxOpen && (
          <AvatarLightbox src={avatar} username={profile.username} onClose={() => setLightboxOpen(false)} />
        )}
      </>
    );
  }
  return (
    <>
      {inner}
      {lightboxOpen && (
        <AvatarLightbox src={avatar} username={profile.username} onClose={() => setLightboxOpen(false)} />
      )}
    </>
  );
}
