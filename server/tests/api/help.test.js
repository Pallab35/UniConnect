// Academic Help: questions, answers, accepting the best answer and stats (src/routes/help.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const { HelpRequest, HelpAnswer, Notification } = require('../../src/models');

useTestDb();

const ask = (auth, body = {}) => request(app).post('/api/help').set(auth).send({ title: 'How do I use useEffect?', course: 'cse 327', urgency: 'Normal', ...body });
const answer = (auth, id, body) => request(app).post(`/api/help/${id}/answers`).set(auth).send(body);

describe('Academic Help API', () => {
  describe('POST /api/help', () => {
    test('posts a question and cleans up the course code', async () => {
      const { auth } = await makeUser();
      const res = await ask(auth, { course: '  cse   327 ' });
      expect(res.status).toBe(200);
      expect((await HelpRequest.findById(res.body.id)).course).toBe('CSE 327');
    });

    test('needs a title, course and a valid urgency (400)', async () => {
      const { auth } = await makeUser();
      expect((await ask(auth, { title: '' })).status).toBe(400);
      expect((await ask(auth, { urgency: 'Panic' })).status).toBe(400);
      expect((await ask(auth, { course: 'X'.repeat(21) })).status).toBe(400);
    });
  });

  describe('answers', () => {
    test('answering notifies the asker and shows in the list', async () => {
      const asker = await makeUser();
      const helper = await makeUser();
      const q = await ask(asker.auth);
      expect((await answer(helper.auth, q.body.id, { text: 'Use a dependency array' })).status).toBe(200);
      const list = await request(app).get(`/api/help/${q.body.id}/answers`).set(asker.auth);
      expect(list.body.map((a) => a.text)).toEqual(['Use a dependency array']);
      expect(await Notification.countDocuments({ user: asker.id, type: 'helpanswer' })).toBe(1);
    });

    test('rejects an empty answer (400)', async () => {
      const { auth } = await makeUser();
      const q = await ask(auth);
      expect((await answer(auth, q.body.id, { text: ' ' })).status).toBe(400);
    });

    test('reacting with the same emoji twice removes the reaction', async () => {
      const asker = await makeUser();
      const q = await ask(asker.auth);
      const a = await answer(asker.auth, q.body.id, { text: 'x' });
      const react = () => request(app).post(`/api/help/answers/${a.body.id}/react`).set(asker.auth).send({ emoji: '🙏' });
      await react();
      expect((await HelpAnswer.findById(a.body.id)).reactions).toHaveLength(1);
      await react();
      expect((await HelpAnswer.findById(a.body.id)).reactions).toHaveLength(0);
    });
  });

  describe('POST /api/help/:id/accept', () => {
    test('the asker accepts the best answer, and sending it again undoes it', async () => {
      const asker = await makeUser();
      const helper = await makeUser();
      const q = await ask(asker.auth);
      const a = await answer(helper.auth, q.body.id, { text: 'good answer' });
      await request(app).post(`/api/help/${q.body.id}/accept`).set(asker.auth).send({ answer: a.body.id });
      expect(String((await HelpRequest.findById(q.body.id)).accepted)).toBe(a.body.id);
      expect(await Notification.countDocuments({ user: helper.id, type: 'helpaccept' })).toBe(1);
      await request(app).post(`/api/help/${q.body.id}/accept`).set(asker.auth).send({ answer: a.body.id });
      expect((await HelpRequest.findById(q.body.id)).accepted).toBeNull();
    });

    test('only the asker can accept (403), and not their own answer (400)', async () => {
      const asker = await makeUser();
      const helper = await makeUser();
      const q = await ask(asker.auth);
      const theirs = await answer(helper.auth, q.body.id, { text: 'a' });
      const own = await answer(asker.auth, q.body.id, { text: 'b' });
      expect((await request(app).post(`/api/help/${q.body.id}/accept`).set(helper.auth).send({ answer: theirs.body.id })).status).toBe(403);
      expect((await request(app).post(`/api/help/${q.body.id}/accept`).set(asker.auth).send({ answer: own.body.id })).status).toBe(400);
    });

    test('deleting the accepted answer marks the question unresolved again', async () => {
      const asker = await makeUser();
      const helper = await makeUser();
      const q = await ask(asker.auth);
      const a = await answer(helper.auth, q.body.id, { text: 'a' });
      await request(app).post(`/api/help/${q.body.id}/accept`).set(asker.auth).send({ answer: a.body.id });
      await request(app).delete(`/api/help/answers/${a.body.id}`).set(helper.auth);
      expect((await HelpRequest.findById(q.body.id)).accepted).toBeNull();
    });
  });

  describe('GET /api/help (page data)', () => {
    test('returns questions, this week\'s top helpers and your own stats', async () => {
      const asker = await makeUser();
      const helper = await makeUser({ name: 'Top Helper' });
      const q = await ask(asker.auth);
      await ask(asker.auth, { title: 'Still open' });
      const a = await answer(helper.auth, q.body.id, { text: 'a' });
      await request(app).post(`/api/help/${q.body.id}/accept`).set(asker.auth).send({ answer: a.body.id });

      const mine = await request(app).get('/api/help').set(asker.auth);
      expect(mine.body.items).toHaveLength(2);
      expect(mine.body.stats).toEqual({ given: 0, accepted: 0, open: 1 });
      expect(mine.body.top.map((h) => [h.user.name, h.count])).toEqual([['Top Helper', 1]]);

      const theirs = await request(app).get('/api/help').set(helper.auth);
      expect(theirs.body.stats).toMatchObject({ given: 1, accepted: 1 });
    });
  });

  describe('DELETE /api/help/:id', () => {
    test('the asker can delete the question with its answers; others cannot (403)', async () => {
      const asker = await makeUser();
      const other = await makeUser();
      const q = await ask(asker.auth);
      await answer(other.auth, q.body.id, { text: 'a' });
      expect((await request(app).delete(`/api/help/${q.body.id}`).set(other.auth)).status).toBe(403);
      expect((await request(app).delete(`/api/help/${q.body.id}`).set(asker.auth)).status).toBe(200);
      expect(await HelpAnswer.countDocuments()).toBe(0);
    });
  });
});
