import { useEffect, useState, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import api, { errMsg } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { imgUrl } from '../utils/media';
import ComicCard from '../components/comics/ComicCard';
import { CardGridSkeleton, Skeleton, ErrorState, EmptyState } from '../components/common/States';
import { timeAgo } from '../utils/time';
import styles from './HomePage.module.css';

function Row({ title, to, children }) {
  const ref = useRef(null);
  const scroll = d => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className={styles.section}>
      <div className={styles.head}>
        <h2>{title}</h2>
        <div className={styles.headActions}>
          {to && <Link to={to}>View all</Link>}
          <button aria-label="Scroll left" onClick={() => scroll(-1)}>‹</button>
          <button aria-label="Scroll right" onClick={() => scroll(1)}>›</button>
        </div>
      </div>
      <div className={styles.row} ref={ref}>{children}</div>
    </section>
  );
}

function Hero({ items }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (items.length < 2 || paused) return;
    const t = setInterval(() => setI(n => (n + 1) % items.length), 7000);
    return () => clearInterval(t);
  }, [items.length, paused]);
  const c = items[i];
  if (!c) return null;
  const cover = imgUrl(c.cover_url);
  return (
    <section className={styles.hero} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {cover && <div className={styles.heroBg} key={c.id} style={{ backgroundImage: `url(${cover})` }} />}
      <div className={styles.heroShade} />
      <div className={styles.heroBody} key={`b${c.id}`}>
        <div className={styles.heroText}>
          <span className={styles.kicker}>Featured</span>
          <h1>{c.title}</h1>
          <div className={styles.heroMeta}>
            {c.avg_rating ? <span>★ {Number(c.avg_rating).toFixed(1)}</span> : null}
            <span>{c.chapter_count} chapter{c.chapter_count === 1 ? '' : 's'}</span>
            {c.genre && <span>{c.genre}</span>}
            <span>by {c.author}</span>
          </div>
          {c.description && <p>{c.description}</p>}
          <div className={styles.heroCta}>
            <Link className="btn accent" to={`/comics/${c.slug}`}>Read now</Link>
            <Link className="btn ghost" to={`/comics/${c.slug}`}>Details</Link>
          </div>
        </div>
        {cover && <img className={styles.heroCover} src={cover} alt="" />}
      </div>
      {items.length > 1 && (
        <div className={styles.dots}>
          {items.map((x, n) => <button key={x.id} aria-label={`Show ${x.title}`} className={n === i ? styles.dotOn : ''} onClick={() => setI(n)} />)}
        </div>
      )}
    </section>
  );
}

export default function HomePage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    api.get('/home').then(r => setData(r.data)).catch(e => setError(errMsg(e)));
  }, []);
  useEffect(() => { load(); }, [load, user?.id]);

  if (error) return <div className={styles.page}><ErrorState message={error} onRetry={load} /></div>;
  if (!data) return (
    <div className={styles.page}>
      <Skeleton h={340} r={20} style={{ marginBottom: 32 }} />
      <CardGridSkeleton count={6} />
    </div>
  );

  const empty = !data.latest.length;
  return (
    <div className={styles.page}>
      {empty ? (
        <EmptyState title="No comics published yet" text="Be the first — publish a comic from your creator dashboard." action={user ? 'Open dashboard' : 'Create an account'} to={user ? '/creator/dashboard' : '/register'} />
      ) : (
        <>
          <Hero items={data.featured} />

          {data.continueReading.length > 0 && (
            <Row title="Continue reading" to="/history">
              {data.continueReading.map(c => (
                <div className={styles.item} key={c.slug}>
                  <ComicCard comic={c} href={`/comics/${c.slug}/chapters/${c.chapter_id}`} progress={c} />
                </div>
              ))}
            </Row>
          )}

          <Row title="Trending now" to="/comics?sort=popular">{data.trending.map(c => <div className={styles.item} key={c.id}><ComicCard comic={c} /></div>)}</Row>

          {data.recommended.length > 0 && <Row title="Recommended for you">{data.recommended.map(c => <div className={styles.item} key={c.id}><ComicCard comic={c} /></div>)}</Row>}

          <Row title="Latest releases" to="/comics?sort=newest">{data.latest.map(c => <div className={styles.item} key={c.id}><ComicCard comic={c} /></div>)}</Row>

          {data.updatedChapters.length > 0 && (
            <section className={styles.section}>
              <div className={styles.head}><h2>Recently updated chapters</h2><div className={styles.headActions}><Link to="/comics?sort=updated">View all</Link></div></div>
              <div className={styles.updates}>
                {data.updatedChapters.map(u => (
                  <Link key={u.chapter_id} to={`/comics/${u.slug}/chapters/${u.chapter_id}`} className={styles.update}>
                    {u.cover_url ? <img src={imgUrl(u.cover_url)} alt="" loading="lazy" /> : <span className={styles.updatePh} />}
                    <div><b>{u.title}</b><span>Chapter {Number(u.chapter_num)}{u.chapter_title ? ` · ${u.chapter_title}` : ''}</span><em>{timeAgo(u.published_at)}</em></div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {data.genres.length > 0 && (
            <section className={styles.section}>
              <div className={styles.head}><h2>Browse by genre</h2></div>
              <div className={styles.genres}>
                {data.genres.map(g => <Link key={g.name} to={`/comics?genre=${encodeURIComponent(g.name)}`}>{g.name}<span>{g.count}</span></Link>)}
              </div>
            </section>
          )}

          <Row title="Most popular" to="/comics?sort=popular">{data.popular.map(c => <div className={styles.item} key={c.id}><ComicCard comic={c} /></div>)}</Row>

          {data.creators.length > 0 && (
            <section className={styles.section}>
              <div className={styles.head}><h2>Featured creators</h2></div>
              <div className={styles.creators}>
                {data.creators.map(c => (
                  <Link key={c.id} to={`/users/${c.username}`} className={styles.creator}>
                    {c.avatar_url ? <img src={imgUrl(c.avatar_url)} alt="" loading="lazy" /> : <span>{c.username[0].toUpperCase()}</span>}
                    <b>{c.display_name || c.username}</b>
                    <em>{c.comic_count} comic{c.comic_count === 1 ? '' : 's'} · {c.follower_count} follower{c.follower_count === 1 ? '' : 's'}</em>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {data.communities.length > 0 && (
        <section className={styles.section}>
          <div className={styles.head}><h2>Community highlights</h2><div className={styles.headActions}><Link to="/servers">Explore</Link></div></div>
          <div className={styles.communities}>
            {data.communities.map(s => (
              <Link key={s.id} to="/servers" className={styles.community}>
                <span className={styles.icon} style={{ background: s.icon_color }}>{s.icon_letter}</span>
                <div><b>{s.name}</b><em>{s.member_count} member{s.member_count === 1 ? '' : 's'} · {s.channel_count} channel{s.channel_count === 1 ? '' : 's'}</em>{s.description && <p>{s.description}</p>}</div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
