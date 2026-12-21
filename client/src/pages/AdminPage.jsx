import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api, { errMsg } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';
import { Skeleton, EmptyState, ErrorState } from '../components/common/States';
import { imgUrl } from '../utils/media';
import { timeAgo } from '../utils/time';
import styles from './AdminPage.module.css';

const ROLES = ['user', 'creator', 'moderator', 'admin', 'superadmin'];
const TABS = [['overview', 'Overview'], ['users', 'Users'], ['comics', 'Comics'], ['reports', 'Reports'], ['communities', 'Communities'], ['activity', 'Activity']];

function useFetch(url, deps = []) {
  const [state, set] = useState({ data: null, error: '', loading: true });
  const load = useCallback(() => {
    set(s => ({ ...s, loading: true, error: '' }));
    api.get(url).then(r => set({ data: r.data, error: '', loading: false })).catch(e => set({ data: null, error: errMsg(e), loading: false }));
  }, [url]); // eslint-disable-line
  useEffect(() => { load(); }, [load, ...deps]); // eslint-disable-line
  return { ...state, reload: load };
}

function Stat({ label, value, hint }) {
  return <div className={styles.stat}><span>{label}</span><b>{value ?? '—'}</b>{hint && <em>{hint}</em>}</div>;
}

function Overview() {
  const { data, error, loading, reload } = useFetch('/admin/stats');
  if (loading) return <div className={styles.stats}>{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} h={92} r={14} />)}</div>;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const t = data.totals;
  const max = Math.max(1, ...data.signups.map(s => s.n));
  return (
    <>
      <div className={styles.stats}>
        <Stat label="Total users" value={t.users} hint={`+${data.last7Days.users} this week`} />
        <Stat label="Creators" value={t.creators} />
        <Stat label="Comics" value={t.comics} hint={`+${data.last7Days.comics} this week`} />
        <Stat label="Chapters" value={t.chapters} hint={`${t.pages} pages`} />
        <Stat label="Total views" value={t.views.toLocaleString()} />
        <Stat label="Communities" value={t.servers} />
        <Stat label="Messages sent" value={t.messages.toLocaleString()} />
        <Stat label="Open reports" value={t.openReports} hint={t.openReports ? 'Needs review' : 'All clear'} />
      </div>
      <div className={styles.twoCol}>
        <div className={styles.panel}>
          <h3>Sign-ups, last 14 days</h3>
          {data.signups.length === 0 ? <p className={styles.muted}>No sign-ups in this period.</p> : (
            <div className={styles.bars}>{data.signups.map(s => <div key={s.day} title={`${new Date(s.day).toLocaleDateString()}: ${s.n}`}><i style={{ height: `${(s.n / max) * 100}%` }} /><span>{s.n}</span></div>)}</div>
          )}
          <h3 style={{ marginTop: 22 }}>Accounts by role</h3>
          <div className={styles.roleList}>{ROLES.map(r => <span key={r} className={`badge ${r}`}>{r} · {data.roles[r] || 0}</span>)}{data.roles.deactivated ? <span className="badge">deactivated · {data.roles.deactivated}</span> : null}</div>
        </div>
        <div className={styles.panel}>
          <h3>Top comics by views</h3>
          {data.topComics.length === 0 ? <p className={styles.muted}>No comics yet.</p> : (
            <ol className={styles.top}>{data.topComics.map(c => <li key={c.slug}><Link to={`/comics/${c.slug}`}>{c.title}</Link><span>{c.author}</span><b>{c.view_count.toLocaleString()}</b></li>)}</ol>
          )}
        </div>
      </div>
    </>
  );
}

function Users() {
  const { user: me, isAdmin, isSuperAdmin } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState(''); const [role, setRole] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1);
  const qs = `/admin/users?page=${page}&q=${encodeURIComponent(q)}&role=${role}&status=${status}`;
  const { data, error, loading, reload } = useFetch(qs);

  const act = async (fn, ok) => { try { await fn(); toast.success(ok); reload(); } catch (e) { toast.error(errMsg(e)); } };
  const roleOptions = ROLES.filter(r => isSuperAdmin() || ['user', 'creator', 'moderator'].includes(r));

  return (
    <div className={styles.panel}>
      <div className={styles.filters}>
        <input placeholder="Search username or email…" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
        <select value={role} onChange={e => { setRole(e.target.value); setPage(1); }}><option value="">All roles</option>{ROLES.map(r => <option key={r}>{r}</option>)}</select>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option><option value="active">Active</option><option value="inactive">Deactivated</option></select>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? <Skeleton h={240} r={12} /> : !data.users.length ? <EmptyState title="No users match" /> : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Comics</th><th>Joined</th>{isAdmin() && <th />}</tr></thead>
            <tbody>
              {data.users.map(u => (
                <tr key={u.id} className={!u.is_active ? styles.dim : ''}>
                  <td><div className={styles.who}>{u.avatar_url ? <img src={imgUrl(u.avatar_url)} alt="" /> : <span>{u.username[0].toUpperCase()}</span>}<div><Link to={`/users/${u.username}`}>{u.username}</Link><em>{u.email}</em></div></div></td>
                  <td>{isAdmin() && u.id !== me.id ? (
                    <select value={u.role} onChange={e => act(() => api.patch(`/admin/users/${u.id}/role`, { role: e.target.value }), `${u.username} is now ${e.target.value}`)}>
                      {roleOptions.includes(u.role) ? null : <option>{u.role}</option>}{roleOptions.map(r => <option key={r}>{r}</option>)}
                    </select>) : <span className={`badge ${u.role}`}>{u.role}</span>}</td>
                  <td>{u.is_active ? (u.is_verified ? 'Active' : 'Unverified') : 'Deactivated'}</td>
                  <td>{u.comic_count}</td>
                  <td>{new Date(u.created_at).toLocaleDateString()}</td>
                  {isAdmin() && <td className={styles.actions}>{u.id !== me.id && (<>
                    {!u.is_verified && <button className="btn ghost" onClick={() => act(() => api.post(`/admin/users/${u.id}/verify`), 'User verified')}>Verify</button>}
                    <button className="btn ghost" onClick={() => act(() => api.patch(`/admin/users/${u.id}/active`, { active: !u.is_active }), u.is_active ? 'Account deactivated' : 'Account reactivated')}>{u.is_active ? 'Deactivate' : 'Activate'}</button>
                    {isSuperAdmin() && <button className="btn danger" onClick={() => { if (window.confirm(`Permanently delete ${u.username} and all their content?`)) act(() => api.delete(`/admin/users/${u.id}`), 'User deleted'); }}>Delete</button>}
                  </>)}</td>}
                </tr>))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.pages > 1 && <Pager page={page} pages={data.pages} set={setPage} total={data.total} />}
    </div>
  );
}

function Pager({ page, pages, set, total }) {
  return <div className={styles.pager}><button className="btn ghost" disabled={page <= 1} onClick={() => set(page - 1)}>Previous</button><span>Page {page} of {pages} · {total} total</span><button className="btn ghost" disabled={page >= pages} onClick={() => set(page + 1)}>Next</button></div>;
}

function Comics() {
  const { isAdmin } = useAuth(); const toast = useToast();
  const [q, setQ] = useState(''); const [state, setState] = useState(''); const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(`/admin/comics?page=${page}&q=${encodeURIComponent(q)}&state=${state}`);
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); reload(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className={styles.panel}>
      <div className={styles.filters}>
        <input placeholder="Search title or author…" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
        <select value={state} onChange={e => { setState(e.target.value); setPage(1); }}><option value="">All</option><option value="published">Published</option><option value="draft">Draft</option><option value="hidden">Hidden by moderators</option></select>
      </div>
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? <Skeleton h={240} r={12} /> : !data.comics.length ? <EmptyState title="No comics found" /> : (
        <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>Comic</th><th>Status</th><th>Chapters</th><th>Views</th><th /></tr></thead>
          <tbody>{data.comics.map(c => (
            <tr key={c.id}>
              <td><div className={styles.who}>{c.cover_url ? <img className={styles.thumb} src={imgUrl(c.cover_url)} alt="" loading="lazy" /> : <span>{c.title[0]}</span>}<div><Link to={`/comics/${c.slug}`}>{c.title}</Link><em>by {c.author}</em></div></div></td>
              <td>{c.is_hidden ? <span className="badge superadmin">Hidden</span> : c.is_published ? 'Published' : 'Draft'}{c.is_featured ? ' · ★ Featured' : ''}</td>
              <td>{c.chapter_count}</td><td>{c.view_count.toLocaleString()}</td>
              <td className={styles.actions}>
                <button className="btn ghost" onClick={() => act(() => api.patch(`/admin/comics/${c.id}`, { is_hidden: !c.is_hidden }), c.is_hidden ? 'Comic restored' : 'Comic hidden')}>{c.is_hidden ? 'Restore' : 'Hide'}</button>
                {isAdmin() && <button className="btn ghost" onClick={() => act(() => api.patch(`/admin/comics/${c.id}`, { is_featured: !c.is_featured }), c.is_featured ? 'Unfeatured' : 'Featured on homepage')}>{c.is_featured ? 'Unfeature' : 'Feature'}</button>}
                {isAdmin() && <button className="btn danger" onClick={() => { if (window.confirm(`Delete "${c.title}" and all its chapters permanently?`)) act(() => api.delete(`/admin/comics/${c.id}`), 'Comic deleted'); }}>Delete</button>}
              </td></tr>))}</tbody></table></div>
      )}
      {data && data.pages > 1 && <Pager page={page} pages={data.pages} set={setPage} total={data.total} />}
    </div>
  );
}

function Reports() {
  const toast = useToast();
  const [status, setStatus] = useState('open');
  const { data, error, loading, reload } = useFetch(`/admin/reports?status=${status}`);
  const resolve = async (id, st) => {
    const note = st === 'resolved' ? window.prompt('Optional note for the record:') : null;
    if (note === null && st === 'resolved') { /* cancelled prompt still allowed to resolve without note */ }
    try { await api.patch(`/admin/reports/${id}`, { status: st, note: note || undefined }); toast.success(`Report ${st}`); reload(); } catch (e) { toast.error(errMsg(e)); }
  };
  const link = r => r.target_type === 'comic' && r.target_ref ? `/comics/${r.target_ref}` : r.target_type === 'user' && r.target_ref ? `/users/${r.target_ref}` : r.target_type === 'comment' && r.target_ref ? `/comics/${r.target_ref}` : null;
  return (
    <div className={styles.panel}>
      <div className={styles.filters}>{['open', 'resolved', 'dismissed'].map(s => <button key={s} className={`btn ${status === s ? 'accent' : 'ghost'}`} onClick={() => setStatus(s)}>{s}</button>)}</div>
      {error ? <ErrorState message={error} onRetry={reload} /> : loading && !data ? <Skeleton h={160} r={12} /> : !data.length ? <EmptyState title={`No ${status} reports`} text="Reports submitted by users appear here." /> : (
        <div className={styles.reports}>{data.map(r => (
          <div key={r.id} className={styles.report}>
            <div className={styles.reportTop}><span className="badge">{r.target_type}</span><b>{r.reason}</b><em>{timeAgo(r.created_at)} · by {r.reporter}</em></div>
            <p>{r.target_label ? (link(r) ? <Link to={link(r)}>{r.target_label}</Link> : r.target_label) : <i>(content no longer exists)</i>}</p>
            {r.details && <p className={styles.muted}>“{r.details}”</p>}
            {r.resolution_note && <p className={styles.muted}>Note: {r.resolution_note}{r.resolved_by_name ? ` — ${r.resolved_by_name}` : ''}</p>}
            <div className={styles.actions}>
              {r.status === 'open' ? (<><button className="btn accent" onClick={() => resolve(r.id, 'resolved')}>Resolve</button><button className="btn ghost" onClick={() => resolve(r.id, 'dismissed')}>Dismiss</button></>)
                : <button className="btn ghost" onClick={() => resolve(r.id, 'open')}>Reopen</button>}
            </div>
          </div>))}</div>
      )}
    </div>
  );
}

function Communities() {
  const { isAdmin } = useAuth(); const toast = useToast();
  const { data, error, loading, reload } = useFetch('/admin/servers');
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading) return <Skeleton h={200} r={12} />;
  if (!data.length) return <EmptyState title="No communities yet" />;
  return (
    <div className={styles.panel}><div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th>Community</th><th>Owner</th><th>Members</th><th>Channels</th><th>Visibility</th>{isAdmin() && <th />}</tr></thead>
      <tbody>{data.map(s => <tr key={s.id}><td>{s.name}</td><td>{s.owner}</td><td>{s.member_count}</td><td>{s.channel_count}</td><td>{s.is_public ? 'Public' : 'Private'}</td>
        {isAdmin() && <td className={styles.actions}><button className="btn danger" onClick={async () => { if (!window.confirm(`Delete community "${s.name}" and all its messages?`)) return; try { await api.delete(`/admin/servers/${s.id}`); toast.success('Community deleted'); reload(); } catch (e) { toast.error(errMsg(e)); } }}>Delete</button></td>}</tr>)}</tbody></table></div></div>
  );
}

function Activity() {
  const { data, error, loading, reload } = useFetch('/admin/activity?limit=60');
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading) return <Skeleton h={200} r={12} />;
  if (!data.length) return <EmptyState title="No activity yet" />;
  return <div className={styles.panel}><ul className={styles.feed}>{data.map(a => <li key={a.id}><span className="badge">{a.action}</span><p>{a.summary || `${a.target_type || ''} #${a.target_id || ''}`}</p><em>{a.actor || 'system'} · {timeAgo(a.created_at)}</em></li>)}</ul></div>;
}

export default function AdminPage() {
  const [tab, setTab] = useState(() => window.location.hash.slice(1) || 'overview');
  useEffect(() => { window.location.hash = tab; }, [tab]);
  const View = { overview: Overview, users: Users, comics: Comics, reports: Reports, communities: Communities, activity: Activity }[tab] || Overview;
  return (
    <div className={styles.page}>
      <header className={styles.header}><h1>Admin dashboard</h1><p>Platform overview and moderation. All figures are live from the database.</p></header>
      <nav className={styles.tabs}>{TABS.map(([k, l]) => <button key={k} className={tab === k ? styles.on : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
      <View />
    </div>
  );
}
