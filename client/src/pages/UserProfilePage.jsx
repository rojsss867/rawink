import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../utils/api';
import { imgUrl } from '../utils/media';
import ProfileHeader from '../components/user/ProfileHeader';
import EditProfileModal from '../components/user/EditProfileModal';
import styles from './UserProfilePage.module.css';

export default function UserProfilePage() {
  const { username } = useParams();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editOpen, setEditOpen] = useState(false);

  // Followers / Following list modal
  const [listMode, setListMode] = useState(null); // 'followers' | 'following' | null
  const [listUsers, setListUsers] = useState([]);
  const [listLoading, setListLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    api.get(`/users/${username}/profile`)
      .then(r => setProfile(r.data))
      .catch(() => setError('User not found.'))
      .finally(() => setLoading(false));
  }, [username]);

  const openList = (mode) => {
    setListMode(mode);
    setListLoading(true);
    api.get(`/users/${username}/${mode}`)
      .then(r => setListUsers(r.data))
      .catch(() => setListUsers([]))
      .finally(() => setListLoading(false));
  };
  const closeList = () => { setListMode(null); setListUsers([]); };

  const handleProfileSaved = (patch) => {
    setProfile(p => ({ ...p, ...patch }));
  };

  if (loading) {
    return <div className={styles.page}><p className={styles.status}>Loading profile...</p></div>;
  }

  if (error) {
    return (
      <div className={styles.page}>
        <p className={styles.status}>{error}</p>
        <Link to="/comics" className="btn ghost">Back to Comics</Link>
      </div>
    );
  }

  const showDrafts = profile.isOwner || profile.showDraftsOnProfile;

  return (
    <div className={styles.page}>
      <ProfileHeader
        profile={profile}
        onFollowersClick={() => openList('followers')}
        onFollowingClick={() => openList('following')}
        onEdit={() => setEditOpen(true)}
      />

      {profile.publishedComics?.length > 0 && (
        <div className={styles.grid}>
          <h2 className={styles.gridTitle}>Waves</h2>
          <div className={styles.comicGrid}>
            {profile.publishedComics.map(c => (
              <Link key={c.id} to={`/comics/${c.slug}`} className={styles.comicTile}>
                {c.cover_url
                  ? <img src={imgUrl(c.cover_url)} alt={c.title} className={styles.cover} />
                  : <div className={styles.coverPlaceholder} />
                }
                <div className={styles.comicMeta}>
                  <span className={styles.comicTitle}>{c.title}</span>
                  <span className={styles.comicViews}>{c.view_count?.toLocaleString() ?? 0} views</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {showDrafts && profile.draftComics?.length > 0 && (
        <div className={styles.grid}>
          <h2 className={styles.gridTitle}>Upcoming</h2>
          <div className={styles.comicGrid}>
            {profile.draftComics.map(c => (
              <div key={c.id} className={`${styles.comicTile} ${styles.draftTile}`}>
                {c.cover_url
                  ? <img src={imgUrl(c.cover_url)} alt={c.title} className={styles.cover} />
                  : <div className={styles.coverPlaceholder} />
                }
                <div className={styles.comicMeta}>
                  <span className={styles.comicTitle}>{c.title}</span>
                </div>
                <span className={styles.draftBadge}>Draft</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {!profile.publishedComics?.length && !(showDrafts && profile.draftComics?.length) && (
        <p className={styles.status}>
          {profile.isOwner ? "You haven't published any Waves yet." : `${profile.username} hasn't published any Waves yet.`}
        </p>
      )}

      {listMode && (
        <div className={styles.modalOverlay} onClick={closeList}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>{listMode === 'followers' ? 'Followers' : 'Following'}</h3>
              <button className={styles.modalClose} onClick={closeList}>x</button>
            </div>
            <div className={styles.modalBody}>
              {listLoading && <p className={styles.status}>Loading...</p>}
              {!listLoading && listUsers.length === 0 && (
                <p className={styles.status}>
                  {listMode === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
                </p>
              )}
              {listUsers.map(u => {
                const avatar = imgUrl(u.avatar_url);
                return (
                  <Link key={u.id} to={`/users/${u.username}`} className={styles.listRow} onClick={closeList}>
                    <div className={styles.listAvatar}>
                      {avatar
                        ? <img src={avatar} alt={u.username} />
                        : <span>{u.username[0].toUpperCase()}</span>
                      }
                    </div>
                    <div className={styles.listInfo}>
                      <span className={styles.listName}>{u.display_name || u.username}</span>
                      <span className={styles.listRole}>{u.role}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {editOpen && (
        <EditProfileModal
          profile={profile}
          onClose={() => setEditOpen(false)}
          onSaved={handleProfileSaved}
        />
      )}
    </div>
  );
}
