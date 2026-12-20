// Posts, the home feed, likes, reposts, comments and reports (src/routes/posts.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, PNG } = require('../setup/factory');
const { Post, Comment, Notification } = require('../../src/models');

useTestDb();

const post = (auth, body) => request(app).post('/api/posts').set(auth).send(body);

describe('Posts API', () => {
  describe('POST /api/posts', () => {
    test('creates a text post', async () => {
      const { auth, id } = await makeUser();
      const res = await post(auth, { text: '  Anyone up for the hackathon?  ' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ text: 'Anyone up for the hackathon?', commentCount: 0, repostCount: 0 });
      expect(res.body.author._id).toBe(id);
    });

    test('creates a photo post', async () => {
      const { auth } = await makeUser();
      const res = await post(auth, { image: PNG });
      expect(res.body.hasImage).toBe(true);
      const img = await request(app).get(`/api/posts/${res.body._id}/image`);
      expect(img.headers['content-type']).toBe('image/png');
    });

    test('rejects an empty post (400)', async () => {
      const { auth } = await makeUser();
      expect((await post(auth, { text: '   ' })).status).toBe(400);
    });

    test('rejects a photo in the wrong format (400)', async () => {
      const { auth } = await makeUser();
      expect((await post(auth, { text: 'hi', image: 'data:image/gif;base64,AAAA' })).status).toBe(400);
    });

    test('needs a login (401)', async () => {
      expect((await request(app).post('/api/posts').send({ text: 'hi' })).status).toBe(401);
    });
  });

  describe('GET /api/posts/feed', () => {
    test('shows your posts and posts from people you follow', async () => {
      const me = await makeUser();
      const friend = await makeUser();
      await request(app).post(`/api/users/${friend.id}/follow`).set(me.auth);
      await post(me.auth, { text: 'my post' });
      await post(friend.auth, { text: 'friend post' });
      const res = await request(app).get('/api/posts/feed').set(me.auth);
      expect(res.body.map((p) => p.text).sort()).toEqual(['friend post', 'my post']);
    });

    test('hides posts a moderator removed', async () => {
      const me = await makeUser();
      const other = await makeUser();
      await Post.create({ author: other.id, text: 'removed', flagged: true, reviewed: true });
      const res = await request(app).get('/api/posts/feed').set(me.auth);
      expect(res.body).toEqual([]);
    });

    test('labels posts from strangers as suggestions', async () => {
      const me = await makeUser();
      const other = await makeUser();
      await post(other.auth, { text: 'hello campus' });
      const res = await request(app).get('/api/posts/feed').set(me.auth);
      expect(res.body[0].why).toMatch(/^Suggested/);
    });
  });

  describe('GET /api/posts/:id', () => {
    test('opens one post', async () => {
      const { auth } = await makeUser();
      const created = await post(auth, { text: 'open me' });
      const res = await request(app).get(`/api/posts/${created.body._id}`).set(auth);
      expect(res.body.text).toBe('open me');
    });

    test('a removed post is 404 for students but visible to moderators', async () => {
      const student = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const p = await Post.create({ author: student.id, text: 'bad', flagged: true, reviewed: true });
      expect((await request(app).get(`/api/posts/${p._id}`).set(student.auth)).status).toBe(404);
      expect((await request(app).get(`/api/posts/${p._id}`).set(mod.auth)).status).toBe(200);
    });
  });

  describe('likes and reposts', () => {
    test('POST /:id/react likes, notifies the author, and unlikes on the second call', async () => {
      const author = await makeUser();
      const fan = await makeUser();
      const { body } = await post(author.auth, { text: 'like me' });
      expect((await request(app).post(`/api/posts/${body._id}/react`).set(fan.auth)).body).toEqual({ likes: 1, liked: true });
      expect(await Notification.countDocuments({ user: author.id, type: 'like' })).toBe(1);
      expect((await request(app).post(`/api/posts/${body._id}/react`).set(fan.auth)).body).toEqual({ likes: 0, liked: false });
    });

    test('POST /:id/repost shares a post and undoes it on the second call', async () => {
      const author = await makeUser();
      const fan = await makeUser();
      const { body } = await post(author.auth, { text: 'share me' });
      expect((await request(app).post(`/api/posts/${body._id}/repost`).set(fan.auth)).body).toEqual({ repostCount: 1, reposted: true });
      expect(await Post.countDocuments({ repostOf: body._id, author: fan.id })).toBe(1);
      expect((await request(app).post(`/api/posts/${body._id}/repost`).set(fan.auth)).body).toEqual({ repostCount: 0, reposted: false });
      expect(await Post.countDocuments({ repostOf: body._id })).toBe(0);
    });

    test('liking a post that does not exist returns 404', async () => {
      const { auth } = await makeUser();
      expect((await request(app).post('/api/posts/64b000000000000000000000/react').set(auth)).status).toBe(404);
    });
  });

  describe('comments', () => {
    test('adds a comment, lists it and notifies the post author', async () => {
      const author = await makeUser();
      const other = await makeUser();
      const { body } = await post(author.auth, { text: 'question' });
      const c = await request(app).post(`/api/posts/${body._id}/comments`).set(other.auth).send({ text: 'answer' });
      expect(c.status).toBe(200);
      const list = await request(app).get(`/api/posts/${body._id}/comments`).set(author.auth);
      expect(list.body.map((x) => x.text)).toEqual(['answer']);
      expect(await Notification.countDocuments({ user: author.id, type: 'comment' })).toBe(1);
    });

    test('a reply to a reply stays in the same thread', async () => {
      const { auth, user } = await makeUser();
      const p = await Post.create({ author: user._id, text: 'p' });
      const top = await request(app).post(`/api/posts/${p._id}/comments`).set(auth).send({ text: 'top' });
      const reply = await request(app).post(`/api/posts/${p._id}/comments`).set(auth).send({ text: 'reply', parent: top.body.id });
      const deeper = await request(app).post(`/api/posts/${p._id}/comments`).set(auth).send({ text: 'deeper', parent: reply.body.id });
      expect(String((await Comment.findById(deeper.body.id)).parent)).toBe(top.body.id);
    });

    test('rejects an empty comment (400)', async () => {
      const { auth, user } = await makeUser();
      const p = await Post.create({ author: user._id, text: 'p' });
      expect((await request(app).post(`/api/posts/${p._id}/comments`).set(auth).send({ text: ' ' })).status).toBe(400);
    });

    test('emoji reactions: only the 4 allowed emojis, same emoji again removes it', async () => {
      const { auth, user } = await makeUser();
      const p = await Post.create({ author: user._id, text: 'p' });
      const c = await Comment.create({ post: p._id, author: user._id, text: 'c' });
      expect((await request(app).post(`/api/posts/comments/${c._id}/react`).set(auth).send({ emoji: '💩' })).status).toBe(400);
      await request(app).post(`/api/posts/comments/${c._id}/react`).set(auth).send({ emoji: '👍' });
      expect((await Comment.findById(c._id)).reactions).toHaveLength(1);
      await request(app).post(`/api/posts/comments/${c._id}/react`).set(auth).send({ emoji: '👍' });
      expect((await Comment.findById(c._id)).reactions).toHaveLength(0);
    });

    test('deleting a comment also deletes its replies; others cannot delete it (403)', async () => {
      const author = await makeUser();
      const other = await makeUser();
      const p = await Post.create({ author: author.id, text: 'p' });
      const c = await Comment.create({ post: p._id, author: author.id, text: 'c' });
      await Comment.create({ post: p._id, author: other.id, text: 'r', parent: c._id });
      expect((await request(app).delete(`/api/posts/comments/${c._id}`).set(other.auth)).status).toBe(403);
      expect((await request(app).delete(`/api/posts/comments/${c._id}`).set(author.auth)).status).toBe(200);
      expect(await Comment.countDocuments()).toBe(0);
    });
  });

  describe('DELETE /api/posts/:id', () => {
    test('the author can delete their post and its comments', async () => {
      const { auth, user } = await makeUser();
      const p = await Post.create({ author: user._id, text: 'p' });
      await Comment.create({ post: p._id, author: user._id, text: 'c' });
      expect((await request(app).delete(`/api/posts/${p._id}`).set(auth)).body).toEqual({ ok: true });
      expect(await Post.countDocuments()).toBe(0);
      expect(await Comment.countDocuments()).toBe(0);
    });

    test('another student cannot delete it (403), a moderator can', async () => {
      const author = await makeUser();
      const other = await makeUser();
      const mod = await makeUser({ role: 'moderator' });
      const p = await Post.create({ author: author.id, text: 'p' });
      expect((await request(app).delete(`/api/posts/${p._id}`).set(other.auth)).status).toBe(403);
      expect((await request(app).delete(`/api/posts/${p._id}`).set(mod.auth)).status).toBe(200);
    });
  });

  describe('POST /api/posts/:id/report', () => {
    test('saves the report and sends the post back for review', async () => {
      const author = await makeUser();
      const reporter = await makeUser();
      const p = await Post.create({ author: author.id, text: 'p', reviewed: true });
      await request(app).post(`/api/posts/${p._id}/report`).set(reporter.auth).send({ reason: 'spam' });
      const saved = await Post.findById(p._id);
      expect(saved.reports.map((r) => r.reason)).toEqual(['spam']);
      expect(saved.reviewed).toBe(false);
    });
  });
});
