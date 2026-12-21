// Profiles, profile editing, follow, people lists and "People you may know" (src/routes/users.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, PNG } = require('../setup/factory');
const { User, Notification } = require('../../src/models');
const Connection = require('../../src/models/Connection');

useTestDb();

describe('Users API', () => {
  describe('GET /api/users/search', () => {
    test('finds people by name or username, ignoring letter case', async () => {
      const { auth } = await makeUser({ name: 'Nusrat Jahan', username: 'nusrat' });
      await makeUser({ name: 'Tanvir Ahmed', username: 'tanvir' });
      const res = await request(app).get('/api/users/search?q=NUSRAT').set(auth);
      expect(res.body.map((u) => u.username)).toEqual(['nusrat']);
    });

    test('treats special characters as plain text', async () => {
      const { auth } = await makeUser();
      const res = await request(app).get('/api/users/search?q=.*').set(auth);
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });
  });

  describe('GET /api/users/:username', () => {
    test('shows a profile with posts, without email or password', async () => {
      const me = await makeUser();
      await makeUser({ username: 'sadia' });
      const res = await request(app).get('/api/users/sadia').set(me.auth);
      expect(res.status).toBe(200);
      expect(res.body.user.username).toBe('sadia');
      expect(res.body.user).not.toHaveProperty('email');
      expect(res.body.user).not.toHaveProperty('password');
      expect(res.body.posts).toEqual([]);
    });

    test('shows the connection count only on your own profile', async () => {
      const me = await makeUser({ username: 'me' });
      await makeUser({ username: 'other' });
      expect((await request(app).get('/api/users/me').set(me.auth)).body.connectionCount).toBe(0);
      expect((await request(app).get('/api/users/other').set(me.auth)).body.connectionCount).toBeUndefined();
    });

    test('returns 404 for an unknown username', async () => {
      const { auth } = await makeUser();
      expect((await request(app).get('/api/users/ghost').set(auth)).status).toBe(404);
    });
  });

  describe('PATCH /api/users/me (edit profile)', () => {
    test('saves profile fields and trims text', async () => {
      const { auth, id } = await makeUser();
      const res = await request(app).patch('/api/users/me').set(auth)
        .send({ name: '  New Name ', bio: 'CSE student', skills: ['React', ' Node ', ''], openToCollab: true });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ name: 'New Name', bio: 'CSE student', skills: ['React', 'Node'], openToCollab: true });
      expect((await User.findById(id)).bio).toBe('CSE student');
    });

    test('ignores an empty name', async () => {
      const { auth } = await makeUser({ name: 'Keep Me' });
      const res = await request(app).patch('/api/users/me').set(auth).send({ name: '   ' });
      expect(res.body.name).toBe('Keep Me');
    });

    test('keeps at most 12 skills', async () => {
      const { auth } = await makeUser();
      const skills = Array.from({ length: 20 }, (_, i) => `skill${i}`);
      const res = await request(app).patch('/api/users/me').set(auth).send({ skills });
      expect(res.body.skills).toHaveLength(12);
    });

    test('accepts a profile photo and can remove it again', async () => {
      const { auth, id } = await makeUser();
      expect((await request(app).patch('/api/users/me').set(auth).send({ avatar: PNG })).body.hasAvatar).toBe(true);
      const photo = await request(app).get(`/api/users/${id}/avatar`);
      expect(photo.status).toBe(200);
      expect(photo.headers['content-type']).toBe('image/png');
      expect((await request(app).patch('/api/users/me').set(auth).send({ avatar: null })).body.hasAvatar).toBe(false);
    });

    test('rejects a file that is not a JPEG, PNG, WebP, GIF or AVIF photo (400)', async () => {
      const { auth } = await makeUser();
      const res = await request(app).patch('/api/users/me').set(auth).send({ avatar: 'data:image/tiff;base64,AAAA' });
      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/users/:id/follow', () => {
    test('follows, notifies the person, and unfollows on the second call', async () => {
      const me = await makeUser();
      const them = await makeUser();
      const first = await request(app).post(`/api/users/${them.id}/follow`).set(me.auth);
      expect(first.body).toEqual({ following: true });
      expect((await User.findById(them.id)).followers.map(String)).toEqual([me.id]);
      expect(await Notification.countDocuments({ user: them.id, type: 'follow' })).toBe(1);

      const second = await request(app).post(`/api/users/${them.id}/follow`).set(me.auth);
      expect(second.body).toEqual({ following: false });
      expect((await User.findById(them.id)).followers).toHaveLength(0);
    });

    test('you cannot follow yourself (400)', async () => {
      const me = await makeUser();
      expect((await request(app).post(`/api/users/${me.id}/follow`).set(me.auth)).status).toBe(400);
    });
  });

  describe('followers, following and connections lists', () => {
    test('GET /:id/followers and /:id/following list people, newest first', async () => {
      const me = await makeUser();
      const a = await makeUser();
      const b = await makeUser();
      await request(app).post(`/api/users/${a.id}/follow`).set(me.auth);
      await request(app).post(`/api/users/${b.id}/follow`).set(me.auth);
      const following = await request(app).get(`/api/users/${me.id}/following`).set(me.auth);
      expect(following.body.map((u) => u._id)).toEqual([b.id, a.id]);
      const followers = await request(app).get(`/api/users/${a.id}/followers`).set(me.auth);
      expect(followers.body.map((u) => u._id)).toEqual([me.id]);
    });

    test('an invalid user id returns 404', async () => {
      const me = await makeUser();
      expect((await request(app).get('/api/users/not-an-id/followers').set(me.auth)).status).toBe(404);
    });

    test('connections are private: only the owner can see them', async () => {
      const me = await makeUser();
      const friend = await makeUser();
      await Connection.create({ key: 'k', from: me.id, to: friend.id, status: 'accepted' });
      const mine = await request(app).get(`/api/users/${me.id}/connections`).set(me.auth);
      expect(mine.body.map((u) => u._id)).toEqual([friend.id]);
      expect((await request(app).get(`/api/users/${me.id}/connections`).set(friend.auth)).status).toBe(403);
    });
  });

  describe('GET /api/users/suggestions (People you may know)', () => {
    test('ranks people with shared skills first and explains why', async () => {
      const me = await makeUser({ skills: ['React'] });
      await makeUser({ username: 'stranger' });
      await makeUser({ username: 'reactdev', skills: ['react'] });
      const res = await request(app).get('/api/users/suggestions').set(me.auth);
      expect(res.body[0]).toMatchObject({ username: 'reactdev', why: 'Shares react' });
      expect(res.body.map((u) => u.username)).not.toContain(me.user.username);
    });

    test('leaves out people you already follow', async () => {
      const me = await makeUser();
      const followed = await makeUser();
      await request(app).post(`/api/users/${followed.id}/follow`).set(me.auth);
      const res = await request(app).get('/api/users/suggestions').set(me.auth);
      expect(res.body.map((u) => u._id)).not.toContain(followed.id);
    });
  });
});
