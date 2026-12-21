import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { imgUrl } from '../../utils/media';
import api from '../../utils/api';
import AvatarLightbox from './AvatarLightbox';
import styles from './ProfileHeader.module.css';

function formatJoinDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

/**
 * Instagram-style header for the full profile page. Distinct from the
 * compact <UserCard> used in popovers/hover cards elsewhere — this is the
 * only place in the app that should render this layout.
 */
export default function ProfileHeader({ profile, onFollowersClick, onFollowingClick, onEdit }) {
  const { user: viewer } = useAuth();
  const navigate = useNavigate();
  const [messaging, setMessaging] = useState(false);

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [isFollowing, setIsFollowing] = useState(!!profile.isFollowing);
  const [followerCount, setFollowerCount] = useState(profile.followerCount ?? 0);
  const [followBusy, setFollowBusy] = useState(false);
  const [shareLabel, setShareLabel] = useState('Share Profile');

  const avatar = imgUrl(profile.avatar_url);
  const initials = (profile.display_name || profile.username)?.[0]?.toUpperCase() || '?';

  // This platform's per-user content is comics rather than generic posts —
  // "Waves" here means the user's own comics (published, plus drafts when
  // they're visible to the current viewer).
  const totalWaves = (profile.publishedComics?.length ?? 0) + (profile.draftComics?.length ?? 0);

  const canFollow = viewer && !profile.isOwner;

  const messageUser = async () => {
    if (messaging) return;
    setMessaging(true);
    try {
      const r = await api.post('/messages/conversations', { username: profile.username });
      navigate(`/messages/${r.data.conversationId}`);
    } catch {
      setMessaging(false);
    }
  };

  const toggleFollow = async () => {
    if (!canFollow || followBusy) return;
    setFollowBusy(true);
    const next = !isFollowing;
    setIsFollowing(next);
    setFollowerCount(c => c + (next ? 1 : -1));
    try {
      if (next) await api.post(`/users/${profile.username}/follow`);
      else await api.delete(`/users/${profile.username}/follow`);
    } catch {
      setIsFollowing(!next);
      setFollowerCount(c => c + (next ? -1 : 1));
    } finally {
      setFollowBusy(false);
    }
  };

  const shareProfile = async () => {
    const url = `${window.location.origin}/users/${profile.username}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareLabel('Link copied!');
    } catch {
      window.prompt('Copy this profile link:', url);
      return;
    }
    setTimeout(() => setShareLabel('Share Profile'), 2000);
  };

  return (
    <div className={styles.header}>
      <div
        className={`${styles.avatarWrap} ${avatar ? styles.clickable : ''}`}
        onDoubleClick={() => avatar && setLightboxOpen(true)}
        title={avatar ? 'Double-click to view photo' : undefined}
      >
        {avatar
          ? <img src={avatar} alt={profile.username} className={styles.avatarImg} />
          : <div className={styles.avatarInitials}>{initials}</div>
        }
      </div>

      <div className={styles.info}>
        <div className={styles.topRow}>
          <h1 className={styles.username}>{profile.username}</h1>
          {profile.role !== 'user' && (
            <span className={`badge ${profile.role} ${styles.roleBadge}`}>{profile.role}</span>
          )}

          <div className={styles.actions}>
            {profile.isOwner ? (
              <button className="btn ghost" onClick={onEdit}>Edit Profile</button>
            ) : canFollow ? (
              <button
                className={`btn ${isFollowing ? 'ghost' : 'accent'}`}
                onClick={toggleFollow}
                disabled={followBusy}
              >
                {isFollowing ? 'Following' : 'Follow'}
              </button>
            ) : null}
            {canFollow && (
              <button className="btn ghost" onClick={messageUser} disabled={messaging}>
                {messaging ? 'Opening…' : 'Message'}
              </button>
            )}
            <button className="btn ghost" onClick={shareProfile}>{shareLabel}</button>
          </div>
        </div>

        {profile.display_name && profile.display_name !== profile.username && (
          <div className={styles.displayName}>{profile.display_name}</div>
        )}

        <div className={styles.stats}>
          <span><strong>{totalWaves}</strong> Waves</span>
          <button className={styles.statBtn} onClick={onFollowersClick}>
            <strong>{followerCount}</strong> Followers
          </button>
          <button className={styles.statBtn} onClick={onFollowingClick}>
            <strong>{profile.followingCount ?? 0}</strong> Following
          </button>
        </div>

        {profile.bio && <p className={styles.bio}>{profile.bio}</p>}

        <div className={styles.metaRow}>
          <span>Joined {formatJoinDate(profile.created_at)}</span>
          <span>🔥 {profile.streak ?? 0} day streak</span>
          <span>📖 {profile.comicsReadCount ?? 0} comics read</span>
        </div>
      </div>

      {lightboxOpen && (
        <AvatarLightbox src={avatar} username={profile.username} onClose={() => setLightboxOpen(false)} />
      )}
    </div>
  );
}
