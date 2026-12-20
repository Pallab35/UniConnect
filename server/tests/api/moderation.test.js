// Review queue: reports, approving/removing posts and the spam check (src/routes/moderation.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const { Post, Comment, Notification } = require('../../src/models');

useTestDb();

describe('Moderation API', () => {
  describe('who can use the review queue', () => {
    test('students get 403, moderators and admins get the queue', async () => {
      const student = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const admin = await makeUser({ role: 'admin' });
      expect((await request(app).get('/api/mod/reports').set(student.auth)).status).toBe(403);
      expect((await request(app).get('/api/mod/reports').set(mod.auth)).status).toBe(200);
      expect((await request(app).get('/api/mod/reports').set(admin.auth)).status).toBe(200);
    });
  });

  describe('reporting', () => {
    test('a reported post shows up in the queue and its author is told', async () => {
      const author = await makeUser();
      const reporter = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const p = await Post.create({ author: author.id, text: 'Normal post' });
      await request(app).post(`/api/reports/post/${p._id}`).set(reporter.auth).send({ reason: 'Off topic' });
      const queue = await request(app).get('/api/mod/reports').set(mod.auth);
      expect(queue.body.map((x) => [x.kind, x.text])).toEqual([['post', 'Normal post']]);
      expect(queue.body[0].reports[0].reason).toBe('Off topic');
      expect(await Notification.countDocuments({ user: author.id, type: 'report' })).toBe(1);
    });

    test('a reported comment shows up in the queue too', async () => {
      const author = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const p = await Post.create({ author: author.id, text: 'p' });
      const c = await Comment.create({ post: p._id, author: author.id, text: 'rude comment' });
      await request(app).post(`/api/reports/comment/${c._id}`).set(mod.auth).send({ reason: 'Rude' });
      const queue = await request(app).get('/api/mod/reports').set(mod.auth);
      expect(queue.body.map((x) => x.kind)).toEqual(['comment']);
    });

    test('reporting a post that does not exist returns 404', async () => {
      const me = await makeUser();
      expect((await request(app).post('/api/reports/post/64b000000000000000000000').set(me.auth)).status).toBe(404);
    });
  });

  describe('moderator decisions', () => {
    test('removing a post hides it and notifies the author', async () => {
      const author = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const p = await Post.create({ author: author.id, text: 'bad', reports: [{ by: mod.id, reason: 'spam' }] });
      await request(app).post(`/api/mod/posts/${p._id}/flag`).set(mod.auth).send({ flagged: true });
      expect(await Post.findById(p._id)).toMatchObject({ flagged: true, reviewed: true });
      expect(await Notification.countDocuments({ user: author.id, type: 'modremove' })).toBe(1);
    });

    test('approving a post clears its reports and notifies the author', async () => {
      const author = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const p = await Post.create({ author: author.id, text: 'fine', flagged: true, reports: [{ by: mod.id, reason: 'spam' }] });
      await request(app).post(`/api/mod/posts/${p._id}/flag`).set(mod.auth).send({ flagged: false });
      const saved = await Post.findById(p._id);
      expect(saved).toMatchObject({ flagged: false, reviewed: true });
      expect(saved.reports).toHaveLength(0);
      expect(await Notification.countDocuments({ user: author.id, type: 'modapprove' })).toBe(1);
    });

    test('students cannot make decisions (403)', async () => {
      const student = await makeUser();
      const p = await Post.create({ author: student.id, text: 'x' });
      expect((await request(app).post(`/api/mod/posts/${p._id}/flag`).set(student.auth).send({ flagged: true })).status).toBe(403);
    });
  });

  describe('spam check', () => {
    test('GET /mod/ai-status reports Gemini as off when no key is set', async () => {
      const mod = await makeUser({ role: 'moderator' });
      const res = await request(app).get('/api/mod/ai-status').set(mod.auth);
      expect(res.body.on).toBe(false);
    });

    test('"Check again" on a scam post uses the rule check and hides it', async () => {
      const author = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const p = await Post.create({ author: author.id, text: 'Congratulations you won a FREE iPhone! Claim your prize at bit.ly/xyz' });
      const res = await request(app).post(`/api/mod/posts/${p._id}/ai-check`).set(mod.auth);
      expect(res.body).toMatchObject({ aiVerdict: 'spam', aiBy: 'rules', flagged: true });
      expect((await Post.findById(p._id)).flagged).toBe(true);
    });

    test('"Check again" on a normal comment finds nothing wrong', async () => {
      const author = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const p = await Post.create({ author: author.id, text: 'p' });
      const c = await Comment.create({ post: p._id, author: author.id, text: 'See you at the seminar tomorrow' });
      const res = await request(app).post(`/api/mod/comments/${c._id}/ai-check`).set(mod.auth);
      expect(res.body.aiVerdict).toBe('ok');
      expect(res.body.flagged).toBeUndefined();
    });
  });

  describe('admin tools', () => {
    test('GET /admin/reports lists reported posts and comments (admins only)', async () => {
      const admin = await makeUser({ role: 'admin' });
      const mod = await makeUser({ role: 'moderator' });
      await Post.create({ author: admin.id, text: 'r', reports: [{ by: mod.id, reason: 'x' }] });
      expect((await request(app).get('/api/admin/reports').set(mod.auth)).status).toBe(403);
      const res = await request(app).get('/api/admin/reports').set(admin.auth);
      expect(res.body.posts).toHaveLength(1);
      expect(res.body.comments).toHaveLength(0);
    });

    test('DELETE /admin/posts/:id deletes the post with its comments', async () => {
      const admin = await makeUser({ role: 'admin' });
      const p = await Post.create({ author: admin.id, text: 'p' });
      await Comment.create({ post: p._id, author: admin.id, text: 'c' });
      expect((await request(app).delete(`/api/admin/posts/${p._id}`).set(admin.auth)).status).toBe(200);
      expect(await Post.countDocuments()).toBe(0);
      expect(await Comment.countDocuments()).toBe(0);
    });
  });
});
