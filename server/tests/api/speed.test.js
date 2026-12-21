// Speed features: compression, browser caching of photos, and the light endpoints used on start-up.
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, PNG } = require('../setup/factory');
const { Post, Comment } = require('../../src/models');

useTestDb();

describe('Speed', () => {
  test('GET /api/health answers without a login', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  test('large JSON answers are compressed when the browser accepts it', async () => {
    const { auth, id } = await makeUser();
    await Post.insertMany(Array.from({ length: 30 }, (_, i) => ({ author: id, text: 'A longer post about the course project, number ' + i })));
    const res = await request(app).get('/api/posts/feed').set(auth).set('Accept-Encoding', 'gzip');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.body).toHaveLength(30);
  });

  test('a post photo may be kept by the browser for a year', async () => {
    const { auth } = await makeUser();
    const p = await request(app).post('/api/posts').set(auth).send({ image: PNG });
    const img = await request(app).get(`/api/posts/${p.body._id}/image`);
    expect(img.status).toBe(200);
    expect(img.headers['cache-control']).toContain('immutable');
    expect(img.headers.etag).toBeTruthy();
  });

  test('a photo link with a bad id is a 404, not an error', async () => {
    expect((await request(app).get('/api/posts/not-an-id/image')).status).toBe(404);
  });

  test('the feed never carries photo bytes, even for shared posts', async () => {
    const { auth, id } = await makeUser();
    const original = await request(app).post('/api/posts').set(auth).send({ text: 'with photo', image: PNG });
    await Post.create({ author: id, repostOf: original.body._id });
    const feed = await request(app).get('/api/posts/feed').set(auth);
    const shared = feed.body.find((p) => p.repostOf);
    expect(shared.repostOf.hasImage).toBe(true);
    expect(shared.repostOf.image).toBeUndefined();
    expect(feed.body.every((p) => p.image === undefined && p.reports === undefined)).toBe(true);
  });

  test('comment and repost counts are right for every post in the feed', async () => {
    const { auth, id } = await makeUser();
    const [a, b] = await Post.insertMany([{ author: id, text: 'a' }, { author: id, text: 'b' }]);
    await Comment.insertMany([{ post: a._id, author: id, text: '1' }, { post: a._id, author: id, text: '2' }, { post: b._id, author: id, text: '3' }, { post: b._id, author: id, text: 'hidden', flagged: true }]);
    await Post.create({ author: id, repostOf: a._id });
    const feed = (await request(app).get('/api/posts/feed').set(auth)).body;
    const byText = (t) => feed.find((p) => p.text === t);
    expect(byText('a')).toMatchObject({ commentCount: 2, repostCount: 1 });
    expect(byText('b')).toMatchObject({ commentCount: 1, repostCount: 0 });
  });

  test('GET /api/users/:username?summary=1 gives the numbers without the posts', async () => {
    const { auth, id, user } = await makeUser();
    await Post.insertMany([{ author: id, text: 'one' }, { author: id, text: 'two' }]);
    const res = await request(app).get(`/api/users/${user.username}?summary=1`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.postCount).toBe(2);
    expect(res.body.posts).toBeUndefined();
    expect(Array.isArray(res.body.user.followers)).toBe(true);
  });
});
