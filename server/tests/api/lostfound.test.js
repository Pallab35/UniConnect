// Lost & Found: reports, matching, claims, returned items and comments (src/routes/lostfound.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, daysFromNow } = require('../setup/factory');
const { LostItem, LostComment, Notification } = require('../../src/models');

useTestDb();

const phone = { type: 'lost', category: 'Phone', title: 'Black Samsung phone', location: 'Library', date: daysFromNow(-1), description: 'Cracked screen' };
const report = (auth, body) => request(app).post('/api/lostfound').set(auth).send(body);

describe('Lost & Found API', () => {
  describe('POST /api/lostfound', () => {
    test('reports a lost item', async () => {
      const { auth } = await makeUser();
      const res = await report(auth, phone);
      expect(res.status).toBe(200);
      expect(await LostItem.countDocuments({ title: 'Black Samsung phone', status: 'open' })).toBe(1);
    });

    test('needs type, category, title, location and date (400)', async () => {
      const { auth } = await makeUser();
      expect((await report(auth, { ...phone, category: 'Laptop' })).status).toBe(400);
      expect((await report(auth, { ...phone, location: '' })).status).toBe(400);
      expect((await report(auth, { ...phone, type: 'stolen' })).status).toBe(400);
    });

    test('rejects a date in the future (400)', async () => {
      const { auth } = await makeUser();
      const res = await report(auth, { ...phone, date: daysFromNow(2) });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('The date cannot be in the future');
    });
  });

  describe('GET /api/lostfound', () => {
    test('shows a likely match when someone finds what you lost', async () => {
      const loser = await makeUser();
      const finder = await makeUser();
      await report(loser.auth, phone);
      await report(finder.auth, { ...phone, type: 'found', title: 'Found Samsung phone', date: daysFromNow(0) });
      const res = await request(app).get('/api/lostfound').set(loser.auth);
      const found = res.body.find((i) => i.type === 'found');
      expect(found.match).toBeGreaterThanOrEqual(50);
      expect(res.body.find((i) => i.type === 'lost').mine).toBe(true);
    });
  });

  describe('POST /api/lostfound/:id/claim', () => {
    test('sends a claim to the reporter, who is the only one who sees the message', async () => {
      const reporter = await makeUser();
      const claimer = await makeUser();
      const other = await makeUser();
      const { body } = await report(reporter.auth, { ...phone, type: 'found' });
      const res = await request(app).post(`/api/lostfound/${body.id}/claim`).set(claimer.auth).send({ message: 'It is mine, call 017...' });
      expect(res.status).toBe(200);
      expect(await Notification.countDocuments({ user: reporter.id, type: 'claim' })).toBe(1);

      const asReporter = (await request(app).get('/api/lostfound').set(reporter.auth)).body[0];
      const asOther = (await request(app).get('/api/lostfound').set(other.auth)).body[0];
      expect(asReporter.claims).toHaveLength(1);
      expect(asOther.claims).toEqual([]);
    });

    test('you cannot claim your own report (400) or claim twice (409)', async () => {
      const reporter = await makeUser();
      const claimer = await makeUser();
      const { body } = await report(reporter.auth, phone);
      const claim = (auth) => request(app).post(`/api/lostfound/${body.id}/claim`).set(auth).send({ message: 'hi' });
      expect((await claim(reporter.auth)).status).toBe(400);
      expect((await claim(claimer.auth)).status).toBe(200);
      expect((await claim(claimer.auth)).status).toBe(409);
    });
  });

  describe('marking returned and deleting', () => {
    test('the reporter can mark the item returned; other students cannot (403)', async () => {
      const reporter = await makeUser();
      const other = await makeUser();
      const { body } = await report(reporter.auth, phone);
      expect((await request(app).post(`/api/lostfound/${body.id}/returned`).set(other.auth)).status).toBe(403);
      expect((await request(app).post(`/api/lostfound/${body.id}/returned`).set(reporter.auth)).status).toBe(200);
      expect((await LostItem.findById(body.id)).status).toBe('returned');
    });

    test('deleting a report also deletes its comments', async () => {
      const reporter = await makeUser();
      const { body } = await report(reporter.auth, phone);
      await request(app).post(`/api/lostfound/${body.id}/comments`).set(reporter.auth).send({ text: 'still missing' });
      expect((await request(app).delete(`/api/lostfound/${body.id}`).set(reporter.auth)).status).toBe(200);
      expect(await LostItem.countDocuments()).toBe(0);
      expect(await LostComment.countDocuments()).toBe(0);
    });
  });

  describe('comments and reactions', () => {
    test('adds a comment, notifies the reporter and lists it', async () => {
      const reporter = await makeUser();
      const other = await makeUser();
      const { body } = await report(reporter.auth, phone);
      await request(app).post(`/api/lostfound/${body.id}/comments`).set(other.auth).send({ text: 'I saw one at the cafe' });
      const list = await request(app).get(`/api/lostfound/${body.id}/comments`).set(reporter.auth);
      expect(list.body.map((c) => c.text)).toEqual(['I saw one at the cafe']);
      expect(await Notification.countDocuments({ user: reporter.id, type: 'itemcomment' })).toBe(1);
    });

    test('rejects an empty comment (400) and an unknown emoji (400)', async () => {
      const { auth } = await makeUser();
      const { body } = await report(auth, phone);
      expect((await request(app).post(`/api/lostfound/${body.id}/comments`).set(auth).send({ text: '' })).status).toBe(400);
      const c = await request(app).post(`/api/lostfound/${body.id}/comments`).set(auth).send({ text: 'x' });
      expect((await request(app).post(`/api/lostfound/comments/${c.body.id}/react`).set(auth).send({ emoji: '🔥' })).status).toBe(400);
      expect((await request(app).post(`/api/lostfound/comments/${c.body.id}/react`).set(auth).send({ emoji: '👍' })).status).toBe(200);
    });

    test('only the author or staff can delete a comment', async () => {
      const author = await makeUser();
      const other = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const { body } = await report(author.auth, phone);
      const c = await request(app).post(`/api/lostfound/${body.id}/comments`).set(author.auth).send({ text: 'x' });
      expect((await request(app).delete(`/api/lostfound/comments/${c.body.id}`).set(other.auth)).status).toBe(403);
      expect((await request(app).delete(`/api/lostfound/comments/${c.body.id}`).set(mod.auth)).status).toBe(200);
    });
  });
});
