/**
 * End-to-end API test. Runs the real Express app against a real MySQL/MariaDB database.
 *
 *   DB_NAME=rawink_test npm test
 *
 * SAFETY: refuses to run unless DB_NAME ends with "_test" — it creates users/comics
 * and must never touch your real data. The database is created + migrated automatically
 * and wiped (tables truncated) at the start of every run.
 */
process.env.AUTO_MIGRATE = 'true';
const config = require('../config/env');
if (!/_test$/.test(config.db.name)) {
  console.error(`Refusing to run: DB_NAME is "${config.db.name}". Use a throw-away database, e.g. DB_NAME=rawink_test npm test`);
  process.exit(2);
}
const assert = require('assert');
const path = require('path');
const fs = require('fs');

let passed = 0, failed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✔', name); }
  catch (e) { failed++; failures.push(name); console.log('  ✘', name, '\n     ', e.message.split('\n')[0]); }
}

// 1×1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const mysql = require('mysql2/promise');
  const c = await mysql.createConnection({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password });
  await c.query(`DROP DATABASE IF EXISTS \`${config.db.name}\``);   // test DB only (guarded above)
  await c.end();

  const emails = [];
  const origLog = console.log;
  console.log = (...a) => {
    const t = a.join(' ');
    if (/DEV EMAIL|──────|\/(reset-password|verify-email)\/|^(To:|Subject:|Hi |Someone|If you|$)/.test(t)) { emails.push(t); return; }
    if (/^(🚀|✅|❌|👑|\s+Frontend)/.test(t)) return;
    origLog(...a);
  };
  const { app, start } = require('../index');
  const http = require('http');
  // start() calls app.listen on the configured port; use an ephemeral port instead.
  const origListen = app.listen.bind(app);
  let server;
  app.listen = (_p, cb) => { server = origListen(0, cb); return server; };
  await start();
  await new Promise(r => setTimeout(r, 300));
  const BASE = `http://127.0.0.1:${server.address().port}`;

  const call = async (method, url, { token, json, form } = {}) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let body;
    if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    if (form) body = form;
    const res = await fetch(BASE + url, { method, headers, body });
    let data = null; try { data = await res.json(); } catch {}
    return { status: res.status, data };
  };
  const png = (name = 'x.png') => new Blob([PNG], { type: 'image/png' });

  console.log(`\nRawInk API tests → ${config.db.name}\n`);

  let admin, creator, reader, mod;
  const reg = async (u) => (await call('POST', '/api/auth/register', { json: { username: u, email: `${u}@test.io`, password: 'password123' } }));

  await test('health endpoint reports database up', async () => {
    const r = await call('GET', '/api/health'); assert.equal(r.status, 200); assert.equal(r.data.database, 'up');
  });
  await test('first registered account becomes superadmin', async () => {
    const r = await reg('boss'); assert.equal(r.status, 201); assert.equal(r.data.user.role, 'superadmin'); admin = r.data;
  });
  await test('second account is a regular user', async () => {
    const r = await reg('maya'); assert.equal(r.status, 201); assert.equal(r.data.user.role, 'user'); creator = r.data;
    reader = (await reg('reader1')).data; mod = (await reg('modmo')).data;
  });
  await test('duplicate email/username rejected', async () => { assert.equal((await reg('maya')).status, 409); });
  await test('weak password rejected', async () => {
    const r = await call('POST', '/api/auth/register', { json: { username: 'weak', email: 'w@test.io', password: '123' } }); assert.equal(r.status, 400);
  });
  await test('login works / wrong password fails', async () => {
    const ok = await call('POST', '/api/auth/login', { json: { email: 'maya@test.io', password: 'password123' } });
    assert.equal(ok.status, 200); assert.ok(ok.data.token);
    const bad = await call('POST', '/api/auth/login', { json: { email: 'maya@test.io', password: 'nope' } }); assert.equal(bad.status, 401);
  });
  await test('/auth/me returns profile and survives a fresh request (session persistence)', async () => {
    const r = await call('GET', '/api/auth/me', { token: creator.token }); assert.equal(r.status, 200); assert.equal(r.data.username, 'maya');
  });
  await test('protected route without token → 401; garbage token → 401', async () => {
    assert.equal((await call('GET', '/api/auth/me')).status, 401);
    assert.equal((await call('GET', '/api/auth/me', { token: 'abc.def.ghi' })).status, 401);
  });
  await test('normal user cannot reach admin API (403), staff can', async () => {
    assert.equal((await call('GET', '/api/admin/stats', { token: reader.token })).status, 403);
    assert.equal((await call('GET', '/api/admin/stats', { token: admin.token })).status, 200);
  });

  let slug, chapterId;
  await test('creator: create comic with cover upload (multipart)', async () => {
    const f = new FormData(); f.append('title', 'Night Shift'); f.append('genre', 'Horror, Mystery'); f.append('description', 'A test comic'); f.append('cover', png(), 'cover.png');
    const r = await call('POST', '/api/comics', { token: creator.token, form: f }); assert.equal(r.status, 201, JSON.stringify(r.data)); slug = r.data.slug;
    const me = await call('GET', '/api/auth/me', { token: creator.token }); assert.equal(me.data.role, 'creator');
  });
  await test('draft comic is not publicly visible', async () => {
    assert.equal((await call('GET', `/api/comics/${slug}`)).status, 404);
    const own = await call('GET', `/api/comics/${slug}`, { token: creator.token }); assert.equal(own.status, 200);
  });
  await test('creator: add chapter, upload pages, publish', async () => {
    const ch = await call('POST', `/api/comics/${slug}/chapters`, { token: creator.token, json: { chapter_num: 1, title: 'Pilot' } }); assert.equal(ch.status, 201); chapterId = ch.data.id;
    const early = await call('PATCH', `/api/comics/${slug}/chapters/${chapterId}/publish`, { token: creator.token, json: { publish: true } });
    assert.equal(early.status, 400, 'publishing an empty chapter must be refused');
    const f = new FormData(); f.append('pages', png(), '1.png'); f.append('pages', png(), '2.png'); f.append('pages', png(), '3.png');
    const up = await call('POST', `/api/comics/${slug}/chapters/${chapterId}/pages`, { token: creator.token, form: f }); assert.equal(up.status, 201); assert.equal(up.data.pages.length, 3);
    const pub = await call('PATCH', `/api/comics/${slug}/chapters/${chapterId}/publish`, { token: creator.token, json: { publish: true } }); assert.equal(pub.status, 200);
  });
  await test('uploaded image is actually served from /uploads', async () => {
    const pages = await call('GET', `/api/comics/${slug}/chapters/${chapterId}/pages`); assert.equal(pages.data.length, 3);
    const img = await fetch(BASE + pages.data[0].image_url); assert.equal(img.status, 200); assert.match(img.headers.get('content-type'), /image\/png/);
  });
  await test('non-image upload (svg / html) rejected', async () => {
    const f = new FormData(); f.append('pages', new Blob(['<svg onload=alert(1)>'], { type: 'image/svg+xml' }), 'x.svg');
    const r = await call('POST', `/api/comics/${slug}/chapters/${chapterId}/pages`, { token: creator.token, form: f }); assert.equal(r.status, 400);
  });
  await test('other users cannot edit or delete the comic (403)', async () => {
    assert.equal((await call('PATCH', `/api/comics/${slug}`, { token: reader.token, json: { title: 'hack' } })).status, 403);
    assert.equal((await call('DELETE', `/api/comics/${slug}`, { token: reader.token })).status, 403);
  });
  await test('public browse, search, filters, detail', async () => {
    const list = await call('GET', '/api/comics'); assert.equal(list.data.total, 1);
    assert.equal((await call('GET', '/api/comics?q=night')).data.total, 1);
    assert.equal((await call('GET', '/api/comics?q=zzzz')).data.total, 0);
    assert.equal((await call('GET', '/api/comics?genre=Horror')).data.total, 1);
    assert.equal((await call('GET', '/api/comics?style=manhwa')).data.total, 0);
    const d = await call('GET', `/api/comics/${slug}`); assert.equal(d.status, 200); assert.equal(d.data.chapters.length, 1);
  });
  await test('bookmark, like, rating, comment', async () => {
    assert.equal((await call('POST', `/api/comics/${slug}/bookmark`, { token: reader.token })).status, 200);
    assert.equal((await call('GET', `/api/comics/${slug}/social`, { token: reader.token })).data.bookmarked, true);
    assert.equal((await call('POST', `/api/comics/${slug}/like`, { token: reader.token })).status, 200);
    assert.equal((await call('POST', `/api/comics/${slug}/ratings`, { token: reader.token, json: { rating: 5, review: 'Great' } })).status, 201);
    assert.equal((await call('POST', `/api/comics/${slug}/ratings`, { token: creator.token, json: { rating: 5 } })).status, 400);
    assert.equal((await call('POST', `/api/comics/${slug}/comments`, { token: reader.token, json: { body: 'Nice!' } })).status, 201);
    assert.equal((await call('GET', `/api/comics/${slug}/comments`)).data.length, 1);
  });
  await test('creator receives notification for the comment; mark read', async () => {
    const n = await call('GET', '/api/notifications', { token: creator.token }); assert.ok(n.data.unread >= 1);
    assert.equal((await call('POST', '/api/notifications/read-all', { token: creator.token })).status, 200);
    assert.equal((await call('GET', '/api/notifications/unread-count', { token: creator.token })).data.unread, 0);
  });
  await test('reading progress, history and continue-reading', async () => {
    const comicId = (await call('GET', `/api/comics/${slug}`)).data.id;
    assert.equal((await call('POST', '/api/users/log-read', { token: reader.token, json: { comicId, chapterId } })).status, 200);
    const pr = await call('POST', '/api/users/progress', { token: reader.token, json: { comicId, chapterId, pageNum: 2, totalPages: 3 } });
    assert.equal(pr.status, 200, JSON.stringify(pr.data));
    const cont = await call('GET', '/api/users/continue-reading', { token: reader.token });
    assert.equal(cont.data.length, 1); assert.equal(cont.data[0].page_num, 2);
    const hist = await call('GET', '/api/users/history', { token: reader.token }); assert.equal(hist.status, 200);
    assert.ok(JSON.stringify(hist.data).includes('Night Shift'), 'history missing the comic');
    assert.equal((await call('POST', '/api/users/progress', { token: reader.token, json: { comicId: 999999, chapterId: 999999 } })).status, 404, 'bogus ids must 404, not 500');
  });
  await test('bookmarks list for user', async () => {
    const r = await call('GET', '/api/users/bookmarks', { token: reader.token }); assert.equal(r.status, 200); assert.ok(JSON.stringify(r.data).includes('Night Shift'));
  });
  await test('homepage aggregate returns real data', async () => {
    const r = await call('GET', '/api/home', { token: reader.token }); assert.equal(r.status, 200);
    assert.equal(r.data.latest.length, 1); assert.equal(r.data.updatedChapters.length, 1); assert.equal(r.data.creators.length, 1);
    assert.ok(r.data.genres.some(g => g.name === 'Horror'));
  });

  await test('admin: promote to moderator, moderator can hide comic but not change roles', async () => {
    const users = await call('GET', '/api/admin/users?q=modmo', { token: admin.token });
    const id = users.data.users[0].id;
    assert.equal((await call('PATCH', `/api/admin/users/${id}/role`, { token: admin.token, json: { role: 'moderator' } })).status, 200);
    assert.equal((await call('GET', '/api/admin/stats', { token: mod.token })).status, 200, 'role change must apply without re-login');
    assert.equal((await call('PATCH', `/api/admin/users/${id}/role`, { token: mod.token, json: { role: 'admin' } })).status, 403);
    const cl = await call('GET', '/api/admin/comics', { token: mod.token });
    assert.equal((await call('PATCH', `/api/admin/comics/${cl.data.comics[0].id}`, { token: mod.token, json: { is_hidden: true } })).status, 200);
    assert.equal((await call('GET', `/api/comics/${slug}`)).status, 404, 'hidden comic must disappear from public');
    assert.equal((await call('PATCH', `/api/admin/comics/${cl.data.comics[0].id}`, { token: mod.token, json: { is_hidden: false } })).status, 200);
  });
  await test('admin: cannot demote/delete yourself; stats come from DB', async () => {
    const me = await call('GET', '/api/auth/me', { token: admin.token });
    assert.equal((await call('PATCH', `/api/admin/users/${me.data.id}/role`, { token: admin.token, json: { role: 'user' } })).status, 400);
    const s = await call('GET', '/api/admin/stats', { token: admin.token });
    assert.equal(s.data.totals.users, 4); assert.equal(s.data.totals.comics, 1); assert.equal(s.data.totals.chapters, 1); assert.equal(s.data.totals.creators, 1);
  });
  await test('reports: submit, duplicate blocked, staff resolves', async () => {
    const cl = await call('GET', '/api/admin/comics', { token: admin.token }); const cid = cl.data.comics[0].id;
    const r = await call('POST', '/api/reports', { token: reader.token, json: { target_type: 'comic', target_id: cid, reason: 'spam' } }); assert.equal(r.status, 201);
    assert.equal((await call('POST', '/api/reports', { token: reader.token, json: { target_type: 'comic', target_id: cid, reason: 'spam' } })).status, 409);
    const list = await call('GET', '/api/admin/reports', { token: mod.token }); assert.equal(list.data.length, 1); assert.equal(list.data[0].target_label, 'Night Shift');
    assert.equal((await call('PATCH', `/api/admin/reports/${list.data[0].id}`, { token: mod.token, json: { status: 'resolved', note: 'ok' } })).status, 200);
    assert.equal((await call('GET', '/api/admin/reports', { token: mod.token })).data.length, 0);
  });
  await test('deactivated account is locked out immediately (existing token + login)', async () => {
    const u = (await call('GET', '/api/admin/users?q=reader1', { token: admin.token })).data.users[0];
    assert.equal((await call('PATCH', `/api/admin/users/${u.id}/active`, { token: admin.token, json: { active: false } })).status, 200);
    assert.equal((await call('GET', '/api/auth/me', { token: reader.token })).status, 403);
    assert.equal((await call('POST', '/api/auth/login', { json: { email: 'reader1@test.io', password: 'password123' } })).status, 403);
    assert.equal((await call('PATCH', `/api/admin/users/${u.id}/active`, { token: admin.token, json: { active: true } })).status, 200);
    assert.equal((await call('GET', '/api/auth/me', { token: reader.token })).status, 200);
  });

  await test('forgot + reset password end to end (token from email)', async () => {
    emails.length = 0;
    assert.equal((await call('POST', '/api/auth/forgot-password', { json: { email: 'maya@test.io' } })).status, 200);
    const m = emails.join('\n').match(/reset-password\/([a-f0-9]{64})/); assert.ok(m, 'reset link not emitted');
    assert.equal((await call('GET', `/api/auth/reset-password/${m[1]}`)).data.valid, true);
    assert.equal((await call('POST', `/api/auth/reset-password/${m[1]}`, { json: { password: 'newpassword99' } })).status, 200);
    assert.equal((await call('POST', `/api/auth/reset-password/${m[1]}`, { json: { password: 'again123456' } })).status, 400, 'token is single-use');
    assert.equal((await call('POST', '/api/auth/login', { json: { email: 'maya@test.io', password: 'newpassword99' } })).status, 200);
    const unknown = await call('POST', '/api/auth/forgot-password', { json: { email: 'nobody@test.io' } }); assert.equal(unknown.status, 200, 'must not reveal unknown emails');
  });
  await test('avatar upload', async () => {
    const f = new FormData(); f.append('avatar', png(), 'a.png');
    const r = await call('POST', '/api/auth/avatar', { token: creator.token, form: f }); assert.equal(r.status, 200); assert.match(r.data.avatar_url, /^\/uploads\/avatars\//);
  });
  await test('profile settings (bio, display name) and public profile', async () => {
    assert.equal((await call('PATCH', '/api/users/me/settings', { token: creator.token, json: { bio: 'Hello', displayName: 'Maya M' } })).status, 200);
    const p = await call('GET', '/api/users/maya/profile'); assert.equal(p.status, 200);
  });
  await test('user search', async () => {
    const r = await call('GET', '/api/users/search?q=may'); assert.equal(r.status, 200); assert.ok(JSON.stringify(r.data).includes('maya'));
  });

  let convId;
  await test('direct messages: start, send text + image, read, unread count', async () => {
    const maya = (await call('GET', '/api/auth/me', { token: creator.token })).data;
    const c = await call('POST', '/api/messages/conversations', { token: reader.token, json: { username: maya.username } });
    assert.equal(c.status, 200, JSON.stringify(c.data)); convId = c.data.conversationId;
    assert.ok(convId, 'conversation id missing: ' + JSON.stringify(c.data));
    const f = new FormData(); f.append('body', 'hi maya'); f.append('images', png(), 'm.png');
    const s = await call('POST', `/api/messages/conversations/${convId}/messages`, { token: reader.token, form: f }); assert.equal(s.status, 201, JSON.stringify(s.data));
    assert.equal((await call('GET', '/api/messages/unread-count', { token: creator.token })).data.count, 1);
    const msgs = await call('GET', `/api/messages/conversations/${convId}/messages`, { token: creator.token }); assert.equal(msgs.status, 200);
    assert.equal((await call('POST', `/api/messages/conversations/${convId}/read`, { token: creator.token })).status, 200);
    assert.equal((await call('GET', '/api/messages/unread-count', { token: creator.token })).data.count, 0);
    assert.equal((await call('GET', `/api/messages/conversations/${convId}`, { token: boss(admin) })).status, 404, 'outsiders cannot read a DM (not even staff)');
  });
  function boss(a) { return a.token; }

  let wave;
  await test('community: create wave, join, post message, delete channel permissions', async () => {
    const w = await call('POST', '/api/servers', { token: creator.token, json: { name: 'Horror Fans', description: 'scary', is_public: true } });
    assert.equal(w.status, 201, JSON.stringify(w.data)); wave = w.data.slug || w.data.server?.slug;
    assert.ok(wave);
    assert.equal((await call('POST', `/api/servers/${wave}/join`, { token: reader.token })).status, 200);
    const det = await call('GET', `/api/servers/${wave}`, { token: reader.token }); assert.equal(det.status, 200);
    const ch = det.data.channels[0];
    const m = await call('POST', `/api/servers/${wave}/channels/${ch.id}/messages`, { token: reader.token, json: { content: 'hello wave' } }); assert.equal(m.status, 201, JSON.stringify(m.data));
    assert.equal((await call('GET', `/api/servers/${wave}/channels/${ch.id}/messages`, { token: reader.token })).data.length, 1);
    assert.equal((await call('POST', `/api/servers/${wave}/channels`, { token: reader.token, json: { name: 'x' } })).status, 403, 'members cannot create channels');
  });

  await test('creator deletes own comic', async () => {
    assert.equal((await call('DELETE', `/api/comics/${slug}`, { token: creator.token })).status, 200);
    assert.equal((await call('GET', '/api/comics')).data.total, 0);
  });
  await test('unknown API route → JSON 404', async () => { const r = await call('GET', '/api/nope'); assert.equal(r.status, 404); });

  server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) { console.log('Failed:', failures.join(' | ')); process.exit(1); }
  process.exit(0);
})().catch(e => { console.error('Test harness crashed:', e); process.exit(1); });
