import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { imgUrl } from '../../utils/media';
import styles from './Navbar.module.css';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => { logout(); setMenuOpen(false); navigate('/'); };
  const closeMenu    = () => setMenuOpen(false);

  const linkClass = ({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`;

  return (
    <nav className={styles.nav}>
      <div className={styles.inner}>

        {/* Logo */}
        <Link to="/" className={styles.logo} onClick={closeMenu}>
          Raw<em>Ink</em>
        </Link>

        {/* Desktop links */}
        <div className={styles.links}>
          <NavLink to="/comics"  className={linkClass}>Comics</NavLink>
          <NavLink to="/servers" className={linkClass}>Community</NavLink>
          <NavLink to="/chat"    className={linkClass}>Chat</NavLink>
          {user && <NavLink to="/creator/dashboard" className={linkClass}>Dashboard</NavLink>}
        </div>

        {/* Desktop auth */}
        <div className={styles.auth}>
          {user ? (
            <div className={styles.userMenu}>
              <Link to={`/users/${user.username}`} className={styles.navAvatarLink} title="Your profile">
                <div className={styles.navAvatar}>
                  {imgUrl(user.avatar_url)
                    ? <img src={imgUrl(user.avatar_url)} alt={user.username} />
                    : <span>{user.username[0].toUpperCase()}</span>
                  }
                </div>
                <span className={styles.username}>{user.username}</span>
              </Link>
              <button className={`btn ghost ${styles.logoutBtn}`} onClick={handleLogout}>
                Log out
              </button>
            </div>
          ) : (
            <>
              <Link to="/login"    className={`btn ghost ${styles.loginBtn}`}>Log in</Link>
              <Link to="/register" className="btn accent">Sign up</Link>
            </>
          )}
        </div>

        {/* Hamburger — mobile only */}
        <button
          className={`${styles.hamburger} ${menuOpen ? styles.hamburgerOpen : ''}`}
          onClick={() => setMenuOpen(o => !o)}
          aria-label="Toggle menu"
        >
          <span /><span /><span />
        </button>
      </div>

      {/* Mobile drawer */}
      {menuOpen && (
        <>
          <div className={styles.backdrop} onClick={closeMenu} />
          <div className={styles.drawer}>
            <NavLink to="/comics"  className={linkClass} onClick={closeMenu}>Comics</NavLink>
            <NavLink to="/servers" className={linkClass} onClick={closeMenu}>Community</NavLink>
            <NavLink to="/chat"    className={linkClass} onClick={closeMenu}>Chat</NavLink>
            {user && <NavLink to="/creator/dashboard" className={linkClass} onClick={closeMenu}>Dashboard</NavLink>}

            <div className={styles.drawerDivider} />

            {user ? (
              <>
                <div className={styles.drawerUser}>
                  <div className={styles.navAvatar}>
                    {imgUrl(user.avatar_url)
                      ? <img src={imgUrl(user.avatar_url)} alt={user.username} />
                      : <span>{user.username[0].toUpperCase()}</span>
                    }
                  </div>
                  <span>Signed in as <strong>{user.username}</strong></span>
                </div>
                <button className={`btn ghost ${styles.drawerBtn}`} onClick={handleLogout}>Log out</button>
              </>
            ) : (
              <>
                <Link to="/login"    className={`btn ghost ${styles.drawerBtn}`}  onClick={closeMenu}>Log in</Link>
                <Link to="/register" className={`btn accent ${styles.drawerBtn}`} onClick={closeMenu}>Sign up</Link>
              </>
            )}
          </div>
        </>
      )}
    </nav>
  );
}
