// Routes defined in src/app.js: site-wide search and quick profile updates.
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, daysFromNow } = require('../setup/factory');
const { Post, Event } = require('../../src/models');

useTestDb();

describe('App-wide API', () => {
  test('the Android app is listed, so its APK opens the site full screen', async () => {
    const res = await request(app).get('/.well-known/assetlinks.json');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body[0].target.package_name).toBe('com.yeasinmd.uniconnect');
    expect(res.body[0].target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  describe('GET /api/search', () => {
    test('finds people, posts and events in one search', async () => {
      const me = await makeUser({ name: 'Robotics Fan', username: 'robofan' });
      await Post.create({ author: me.id, text: 'Robotics club meets today' });
      await Event.create({ title: 'Robotics fair', date: daysFromNow(3), createdBy: me.id });
      const res = await request(app).get('/api/search?q=robotics').set(me.auth);
      expect(res.body.users.map((u) => u.username)).toEqual(['robofan']);
      expect(res.body.posts.map((p) => p.text)).toEqual(['Robotics club meets today']);
      expect(res.body.events.map((e) => e.title)).toEqual(['Robotics fair']);
    });

    test('?type=posts searches only posts and skips removed ones', async () => {
      const me = await makeUser();
      await Post.create({ author: me.id, text: 'exam tips' });
      await Post.create({ author: me.id, text: 'exam spam', flagged: true });
      const res = await request(app).get('/api/search?q=exam&type=posts').set(me.auth);
      expect(res.body.map((p) => p.text)).toEqual(['exam tips']);
    });

    test('?type=events searches only events', async () => {
      const me = await makeUser();
      await Event.create({ title: 'Career fair', date: daysFromNow(3), createdBy: me.id });
      const res = await request(app).get('/api/search?q=career&type=events').set(me.auth);
      expect(res.body.map((e) => e.title)).toEqual(['Career fair']);
      expect(res.body[0].createdBy._id).toBe(me.id);
    });

    test('a search shorter than 2 letters returns nothing', async () => {
      const me = await makeUser();
      expect((await request(app).get('/api/search?q=a').set(me.auth)).body).toEqual([]);
    });
  });

  describe('old profile routes', () => {
    test('/api/me/update, /api/me/avatar and /api/me/cover are gone (the app uses PATCH /api/users/me)', async () => {
      const me = await makeUser({ role: 'student' });
      for (const p of ['/api/me/update', '/api/me/avatar', '/api/me/cover']) {
        expect((await request(app).post(p).set(me.auth).send({ name: 'Updated', role: 'admin' })).status).toBe(404);
      }
      expect((await request(app).get('/api/me').set(me.auth)).body.role).toBe('student');
    });
  });

  describe('unknown routes', () => {
    test('an API path that does not exist returns 404', async () => {
      expect((await request(app).get('/api/does-not-exist')).status).toBe(404);
    });
  });
});
