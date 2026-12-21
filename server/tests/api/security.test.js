// Security checks: safe headers, which sites may use the API, login tokens, banned accounts,
// database-query tricks (NoSQL injection), upload checks, push addresses, private profile
// fields, reports and error messages (src/security.js, src/middleware/auth.js and the routes).
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { io: connect } = require('socket.io-client');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, photo, photoBytes } = require('../setup/factory');
const { User, Post } = require('../../src/models');
const Connection = require('../../src/models/Connection');
const PushSub = require('../../src/models/PushSub');
const security = require('../../src/security');

useTestDb();

const SECRET = () => process.env.JWT_SECRET;
const register = (body) => request(app).post('/api/auth/register').send({ name: 'Sam Student', username: 'sam', email: 'sam@uni.edu', password: 'long-enough-1', ...body });

describe('Security', () => {
  describe('HTTP headers', () => {
    test('every answer carries the safety headers and does not name the server software', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(res.headers['permissions-policy']).toMatch(/geolocation=\(\)/);
      const csp = res.headers['content-security-policy'];
      expect(csp).toMatch(/default-src 'self'/);
      expect(csp).toMatch(/object-src 'none'/);
      expect(csp).toMatch(/frame-ancestors 'none'/);
      expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/); // no injected inline script can run
    });

    test('only the exact inline script of index.html is allowed, by its fingerprint', () => {
      const fs = require('fs');
      const os = require('os');
      const path = require('path');
      const f = path.join(os.tmpdir(), `uc-index-${process.pid}.html`);
      fs.writeFileSync(f, '<html><script>window.a=1</script><script type="module" src="/x.js"></script></html>');
      const hashes = security.inlineHashes(f);
      fs.unlinkSync(f);
      const want = require('crypto').createHash('sha256').update('window.a=1').digest('base64');
      expect(hashes).toEqual([`'sha256-${want}'`]);
    });
  });

  describe('which websites may use the API (CORS)', () => {
    test('another website gets no permission to read answers', async () => {
      const res = await request(app).get('/api/health').set('Origin', 'https://evil.example');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    test('the app itself, the local development page and CLIENT_ORIGIN are allowed', async () => {
      const self = await request(app).get('/api/health').set('Host', 'uniconnect.test').set('Origin', 'https://uniconnect.test');
      expect(self.headers['access-control-allow-origin']).toBe('https://uniconnect.test');
      const dev = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
      expect(dev.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      process.env.CLIENT_ORIGIN = 'https://front.example';
      const extra = await request(app).get('/api/health').set('Origin', 'https://front.example');
      delete process.env.CLIENT_ORIGIN;
      expect(extra.headers['access-control-allow-origin']).toBe('https://front.example');
    });

    test('in production a localhost page is not allowed', () => {
      process.env.NODE_ENV = 'production';
      const ok = security.originAllowed('http://localhost:5173');
      delete process.env.NODE_ENV;
      expect(ok).toBe(false);
    });
  });

  describe('login secret', () => {
    const quiet = { error: () => {}, warn: () => {} };
    afterEach(() => { process.env.JWT_SECRET = 'test-secret-for-the-unit-tests-only-0123456789'; delete process.env.NODE_ENV; });

    test('the server refuses to start without a secret, or with the example one in production', () => {
      process.env.JWT_SECRET = '';
      expect(security.checkSecrets(quiet)).toBe(false);
      process.env.JWT_SECRET = 'change_me';
      process.env.NODE_ENV = 'production';
      expect(security.checkSecrets(quiet)).toBe(false);
      process.env.JWT_SECRET = 'x'.repeat(48);
      expect(security.checkSecrets(quiet)).toBe(true);
    });
  });

  describe('login tokens', () => {
    test('a token signed with another secret, with no signature, or expired is refused', async () => {
      const { user } = await makeUser();
      const forged = jwt.sign({ id: String(user._id), v: 0 }, 'guessed-secret');
      const none = jwt.sign({ id: String(user._id), v: 0 }, null, { algorithm: 'none' });
      const old = jwt.sign({ id: String(user._id), v: 0, exp: Math.floor(Date.now() / 1000) - 10 }, SECRET());
      for (const t of [forged, none, old, 'garbage']) {
        expect((await request(app).get('/api/me').set('Authorization', `Bearer ${t}`)).status).toBe(401);
      }
    });

    test('the "Decline call" key from a notification cannot be used as a login', async () => {
      const { user } = await makeUser();
      const key = jwt.sign({ typ: 'decline', call: 'c1', u: String(user._id), id: String(user._id) }, SECRET());
      expect((await request(app).get('/api/me').set('Authorization', `Bearer ${key}`)).status).toBe(401);
    });

    test('"log out everywhere" makes every older token stop working', async () => {
      const me = await makeUser();
      expect((await request(app).post('/api/auth/logout-all').set(me.auth)).status).toBe(200);
      expect((await request(app).get('/api/me').set(me.auth)).status).toBe(401);
      const fresh = require('../../src/middleware/auth').token(await User.findById(me.id));
      expect((await request(app).get('/api/me').set('Authorization', `Bearer ${fresh}`)).status).toBe(200);
    });
  });

  describe('accounts and passwords', () => {
    test('passwords need 8 characters and at most 72 bytes', async () => {
      expect((await register({ password: 'short12' })).status).toBe(400);
      expect((await register({ password: 'x'.repeat(73) })).status).toBe(400);
      expect((await register({})).status).toBe(200);
    });

    test('odd usernames and emails are refused', async () => {
      expect((await register({ username: 'a b' })).status).toBe(400);
      expect((await register({ username: '<script>' })).status).toBe(400);
      expect((await register({ email: 'not-an-email' })).status).toBe(400);
    });

    test('nobody can make themselves an admin or banned-proof when signing up', async () => {
      const res = await register({ role: 'admin', tokenV: 99, banned: false });
      const u = await User.findById(res.body.user._id);
      expect(u.role).toBe('student');
      expect(u.tokenV).toBe(0);
      expect(res.body.user).not.toHaveProperty('tokenV');
    });

    test('a wrong username and a wrong password give the same answer', async () => {
      await register({});
      const a = await request(app).post('/api/auth/login').send({ login: 'nobody', password: 'long-enough-1' });
      const b = await request(app).post('/api/auth/login').send({ login: 'sam', password: 'wrong-password' });
      expect([a.status, b.status]).toEqual([401, 401]);
      expect(a.body).toEqual(b.body);
    });
  });

  describe('database query tricks (NoSQL injection)', () => {
    test('logging in with {"$ne": null} instead of a name and password does not work', async () => {
      await register({});
      const res = await request(app).post('/api/auth/login').send({ login: { $ne: null }, password: { $ne: null } });
      expect(res.status).toBe(401);
      expect(res.body).not.toHaveProperty('token');
    });

    test('operators hidden in request data are removed before any route sees them', () => {
      const body = { a: 'x', $where: 'sleep(1000)', nested: { $gt: '' , ok: 1 }, list: [{ $ne: 1, b: 2 }], 'x.y': 1 };
      security.scrub(body);
      expect(body).toEqual({ a: 'x', nested: { ok: 1 }, list: [{ b: 2 }] });
    });

    test('search and lists with objects in the address do not crash or match everything', async () => {
      const me = await makeUser();
      await Post.create({ author: me.id, text: 'hello world' });
      for (const p of ['/api/search?q[$ne]=zz', '/api/users/search?q[$regex]=.*', '/api/events?q[$ne]=1', '/api/notifications?limit=999999']) {
        const res = await request(app).get(p).set(me.auth);
        expect(res.status).toBe(200);
      }
      const res = await request(app).get('/api/search?q[$ne]=zz').set(me.auth);
      expect(res.body).toEqual([]);
    });

    test('a malformed id is a plain 404, not a database error', async () => {
      const me = await makeUser();
      const res = await request(app).get('/api/posts/not-an-id').set(me.auth);
      expect(res.status).toBe(404);
      expect(JSON.stringify(res.body)).not.toMatch(/Cast|ObjectId|mongo/i);
    });

    test('broken JSON gets a short answer without a stack trace', async () => {
      const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"login": ');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'The request could not be read' });
    });
  });

  describe('suspended (banned) accounts', () => {
    const ban = (admin, id) => request(app).post(`/api/admin/users/${id}/ban`).set(admin.auth).send({ reason: 'spam' });

    test('only admins can suspend, and not other staff or themselves', async () => {
      const admin = await makeUser({ role: 'admin' });
      const mod = await makeUser({ role: 'moderator' });
      const student = await makeUser();
      expect((await ban(mod, student.id)).status).toBe(403);
      expect((await ban(admin, admin.id)).status).toBe(400);
      expect((await ban(admin, mod.id)).status).toBe(400);
    });

    test('a suspended person is logged out everywhere, cannot log in and cannot be messaged', async () => {
      const admin = await makeUser({ role: 'admin' });
      await register({});
      const sam = await User.findOne({ username: 'sam' });
      const samAuth = { Authorization: `Bearer ${require('../../src/middleware/auth').token(sam)}` };
      await PushSub.create({ user: sam._id, endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'k', auth: 'a' } });
      expect((await ban(admin, sam.id)).status).toBe(200);

      const old = await request(app).get('/api/me').set(samAuth); // their open app learns why
      expect(old.status).toBe(403);
      expect(old.body.banned).toBe(true);
      const login = await request(app).post('/api/auth/login').send({ login: 'sam', password: 'long-enough-1' });
      expect(login.status).toBe(403);
      expect(login.body.banned).toBe(true);
      expect(await PushSub.countDocuments({ user: sam._id })).toBe(0);
      const other = await makeUser();
      expect((await request(app).post(`/api/chat/request/${sam.id}`).set(other.auth)).status).toBe(400);

      // a token made after the ban is refused too
      const t = require('../../src/middleware/auth').token(await User.findById(sam.id));
      const me = await request(app).get('/api/me').set('Authorization', `Bearer ${t}`);
      expect(me.status).toBe(403);
      expect(me.body.banned).toBe(true);

      expect((await request(app).post(`/api/admin/users/${sam.id}/unban`).set(admin.auth)).status).toBe(200);
      expect((await request(app).get('/api/me').set(samAuth)).status).toBe(401); // tokens from before the ban stay dead
      expect((await request(app).post('/api/auth/login').send({ login: 'sam', password: 'long-enough-1' })).status).toBe(200);
    });
  });

  describe('uploads', () => {
    test('a web page or script renamed to .png is refused', async () => {
      const me = await makeUser();
      const fake = 'data:image/png;base64,' + Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
      expect((await request(app).post('/api/posts').set(me.auth).send({ image: fake })).status).toBe(400);
      expect((await request(app).patch('/api/users/me').set(me.auth).send({ avatar: fake })).status).toBe(400);
      expect((await request(app).post('/api/posts').set(me.auth).send({ image: photo('png') })).status).toBe(200);
    });

    test('a photo of one type sent as another is refused', async () => {
      const me = await makeUser();
      const gifAsJpeg = 'data:image/jpeg;base64,' + photoBytes('gif').toString('base64');
      expect((await request(app).post('/api/posts').set(me.auth).send({ image: gifAsJpeg })).status).toBe(400);
    });

    test('photos are sent with headers that stop a browser running them', async () => {
      const me = await makeUser();
      const p = await request(app).post('/api/posts').set(me.auth).send({ image: photo('png') });
      const img = await request(app).get(`/api/posts/${p.body._id}/image`);
      expect(img.headers['content-type']).toBe('image/png');
      expect(img.headers['x-content-type-options']).toBe('nosniff');
      expect(img.headers['content-security-policy']).toMatch(/sandbox/);
    });

    test('photos of a post a moderator removed are no longer sent', async () => {
      const me = await makeUser();
      const p = await request(app).post('/api/posts').set(me.auth).send({ image: photo('png') });
      await Post.updateOne({ _id: p.body._id }, { flagged: true, reviewed: true });
      expect((await request(app).get(`/api/posts/${p.body._id}/image`)).status).toBe(404);
      expect((await request(app).get(`/api/posts/${p.body._id}/comments`).set(me.auth)).status).toBe(404);
    });

    test('chat: a program renamed to .pdf is refused and file names lose folder parts', async () => {
      const a = await makeUser();
      const b = await makeUser();
      const c = await Connection.create({ key: [a.id, b.id].sort().join('_'), from: a.id, to: b.id, status: 'accepted' });
      const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(30, 1)]).toString('base64');
      const bad = await request(app).post(`/api/chat/${c._id}/messages`).set(a.auth).send({ file: { name: 'x.pdf', data: 'data:application/pdf;base64,' + exe } });
      expect(bad.status).toBe(400);
      const pdf = Buffer.from('%PDF-1.7 hello').toString('base64');
      const ok = await request(app).post(`/api/chat/${c._id}/messages`).set(a.auth).send({ file: { name: '../../etc/pass\u202Ewd.pdf', data: 'data:application/pdf;base64,' + pdf } });
      expect(ok.status).toBe(200);
      expect(ok.body.file.name).not.toMatch(/[/\\\u202E]/);
      const dl = await request(app).get(`/api/chat/${c._id}/messages/${ok.body._id}/file`).set(b.auth);
      expect(dl.headers['content-disposition']).toMatch(/^attachment/);
      expect(dl.headers['content-security-policy']).toMatch(/sandbox/);
    });
  });

  describe('push notifications', () => {
    test('only real push services are accepted (no requests to internal addresses)', async () => {
      const me = await makeUser();
      const keys = { p256dh: 'p', auth: 'a' };
      for (const endpoint of ['https://169.254.169.254/latest/meta-data', 'https://localhost/x', 'https://evil.example/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x']) {
        expect((await request(app).post('/api/push/subscribe').set(me.auth).send({ subscription: { endpoint, keys } })).status).toBe(400);
      }
      for (const endpoint of ['https://fcm.googleapis.com/fcm/send/abc', 'https://web.push.apple.com/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://wns2-par02p.notify.windows.com/w/?token=abc']) {
        expect((await request(app).post('/api/push/subscribe').set(me.auth).send({ subscription: { endpoint, keys } })).status).toBe(200);
      }
    });

    test('a person keeps at most 10 devices', async () => {
      const me = await makeUser();
      for (let i = 0; i < 12; i++) {
        await request(app).post('/api/push/subscribe').set(me.auth).send({ subscription: { endpoint: `https://fcm.googleapis.com/fcm/send/d${i}`, keys: { p256dh: 'p', auth: 'a' } } });
      }
      expect(await PushSub.countDocuments({ user: me.id })).toBe(10);
    });
  });

  describe('privacy', () => {
    test("someone else's profile does not show their email, last visits or account security fields", async () => {
      const me = await makeUser();
      const them = await makeUser({ seen: { feed: new Date() }, lastActive: new Date() });
      const res = await request(app).get(`/api/users/${them.user.username}`).set(me.auth);
      for (const k of ['email', 'password', 'seen', 'lastActive', 'tokenV', 'googleId']) expect(res.body.user).not.toHaveProperty(k);
    });

    test('reporting the same post twice counts once', async () => {
      const me = await makeUser();
      const author = await makeUser();
      const p = await Post.create({ author: author.id, text: 'hello' });
      await request(app).post(`/api/reports/post/${p._id}`).set(me.auth).send({ reason: 'x' });
      await request(app).post(`/api/reports/post/${p._id}`).set(me.auth).send({ reason: 'x' });
      await request(app).post(`/api/posts/${p._id}/report`).set(me.auth).send({ reason: 'y'.repeat(5000) });
      const saved = await Post.findById(p._id);
      expect(saved.reports).toHaveLength(1);
    });
  });

  describe('editing posts and unsending messages', () => {
    test('only the author can edit a post, and a disguised photo is refused there too', async () => {
      const me = await makeUser();
      const other = await makeUser();
      const p = await request(app).post('/api/posts').set(me.auth).send({ text: 'mine' });
      expect((await request(app).patch(`/api/posts/${p.body._id}`).set(other.auth).send({ text: 'hacked' })).status).toBe(403);
      const fake = 'data:image/png;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64');
      expect((await request(app).patch(`/api/posts/${p.body._id}`).set(me.auth).send({ text: 'x', image: fake })).status).toBe(400);
      expect((await request(app).patch(`/api/posts/${p.body._id}`).set(me.auth).send({ text: { $ne: '' } })).status).toBe(200);
      expect((await Post.findById(p.body._id)).text).toBe('mine'); // an object is not text: kept as it was
    });

    test('only the sender can unsend, and an unsent message takes no reactions', async () => {
      const a = await makeUser();
      const b = await makeUser();
      const c = await Connection.create({ key: [a.id, b.id].sort().join('_'), from: a.id, to: b.id, status: 'accepted' });
      const m = await request(app).post(`/api/chat/${c._id}/messages`).set(a.auth).send({ text: 'oops' });
      expect((await request(app).delete(`/api/chat/${c._id}/messages/${m.body._id}`).set(b.auth)).status).toBe(403);
      const outsider = await makeUser();
      expect((await request(app).delete(`/api/chat/${c._id}/messages/${m.body._id}`).set(outsider.auth)).status).toBe(404);
      expect((await request(app).delete(`/api/chat/${c._id}/messages/${m.body._id}`).set(a.auth)).status).toBe(200);
      expect((await request(app).post(`/api/chat/${c._id}/messages/${m.body._id}/react`).set(b.auth).send({ emoji: '\u{1F44D}' })).status).toBe(404);
    });
  });

  describe('live updates (Socket.IO)', () => {
    let server;
    let url;
    const open = [];
    beforeAll((done) => { server = app.listen(0, () => { url = `http://localhost:${server.address().port}`; done(); }); });
    afterAll((done) => { server.close(done); });
    afterEach(() => open.splice(0).forEach((s) => s.close()));
    const sock = (token) => new Promise((resolve, reject) => {
      const s = connect(url, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
      open.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });

    test('a bad token or a suspended account cannot connect', async () => {
      await expect(sock('garbage')).rejects.toThrow(/log in/);
      const banned = await makeUser({ banned: true });
      await expect(sock(banned.auth.Authorization.slice(7))).rejects.toThrow(/suspended/);
    });

    test('reports reach moderators only, and never say who reported', async () => {
      const mod = await makeUser({ role: 'moderator' });
      const student = await makeUser();
      const reporter = await makeUser();
      const ms = await sock(mod.auth.Authorization.slice(7));
      const ss = await sock(student.auth.Authorization.slice(7));
      const seenByStudent = [];
      ss.on('live', (d) => seenByStudent.push(d));
      const got = new Promise((r) => ms.on('live', (d) => d.area === 'reports' && r(d)));
      const p = await Post.create({ author: student.id, text: 'x' });
      await request(app).post(`/api/reports/post/${p._id}`).set(reporter.auth).send({ reason: 'spam' });
      const d = await got;
      expect(d.by).toBeNull();
      await new Promise((r) => setTimeout(r, 100));
      expect(seenByStudent.filter((x) => x.area === 'reports')).toHaveLength(0);
    });

    test('a suspended person is disconnected right away', async () => {
      const admin = await makeUser({ role: 'admin' });
      const sam = await makeUser();
      const s = await sock(sam.auth.Authorization.slice(7));
      const gone = new Promise((r) => s.on('disconnect', r));
      await request(app).post(`/api/admin/users/${sam.id}/ban`).set(admin.auth).send({});
      await gone;
      expect(s.connected).toBe(false);
    });
  });
});
