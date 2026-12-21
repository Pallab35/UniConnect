// Sharing a post into a chat (src/routes/chat.js, "post" in a message).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, PNG } = require('../setup/factory');
const Connection = require('../../src/models/Connection');
const { Post } = require('../../src/models');

useTestDb();

const connected = async () => {
  const a = await makeUser();
  const b = await makeUser();
  await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
  const c = await Connection.findOne();
  await request(app).post(`/api/chat/${c._id}/accept`).set(b.auth);
  return { a, b, id: String(c._id) };
};

const send = (who, conn, body) => request(app).post(`/api/chat/${conn}/messages`).set(who.auth).send(body);

describe('Share a post to chat', () => {
  test('sends a card with the author, a short text and the post id', async () => {
    const { a, b, id } = await connected();
    const author = await makeUser({ name: 'Nusrat Jahan' });
    const p = await request(app).post('/api/posts').set(author.auth).send({ text: 'Robotics club meets Friday at 4', image: PNG });
    const res = await send(a, id, { post: p.body._id, text: 'Look at this!' });
    expect(res.status).toBe(200);
    expect(res.body.text).toBe('Look at this!');
    expect(res.body.share).toMatchObject({ post: p.body._id, name: 'Nusrat Jahan', username: author.user.username, text: 'Robotics club meets Friday at 4', hasImage: true, hasVideo: false });
    const seen = await request(app).get(`/api/chat/${id}/messages`).set(b.auth);
    expect(seen.body[0].share.post).toBe(p.body._id);
  });

  test('a post can be shared without a message', async () => {
    const { a, id } = await connected();
    const p = await request(app).post('/api/posts').set(a.auth).send({ text: 'hello' });
    const res = await send(a, id, { post: p.body._id });
    expect(res.status).toBe(200);
    expect(res.body.text).toBe('');
  });

  test('sharing a repost shares the original post', async () => {
    const { a, b, id } = await connected();
    const p = await request(app).post('/api/posts').set(b.auth).send({ text: 'original' });
    await request(app).post(`/api/posts/${p.body._id}/repost`).set(a.auth);
    const repost = await Post.findOne({ repostOf: p.body._id });
    const res = await send(a, id, { post: String(repost._id) });
    expect(res.body.share).toMatchObject({ post: p.body._id, text: 'original' });
  });

  test('long text is cut to 200 characters on the card', async () => {
    const { a, id } = await connected();
    const p = await request(app).post('/api/posts').set(a.auth).send({ text: 'x'.repeat(600) });
    expect((await send(a, id, { post: p.body._id })).body.share.text).toHaveLength(200);
  });

  test('a removed or unknown post cannot be shared (400)', async () => {
    const { a, id } = await connected();
    const p = await request(app).post('/api/posts').set(a.auth).send({ text: 'gone soon' });
    await Post.updateOne({ _id: p.body._id }, { flagged: true });
    expect((await send(a, id, { post: p.body._id })).status).toBe(400);
    expect((await send(a, id, { post: 'nope' })).status).toBe(400);
    expect((await send(a, id, { post: '507f1f77bcf86cd799439011' })).status).toBe(400);
  });

  test('only people in the chat can send into it', async () => {
    const { id } = await connected();
    const stranger = await makeUser();
    const p = await request(app).post('/api/posts').set(stranger.auth).send({ text: 'hi' });
    expect((await send(stranger, id, { post: p.body._id })).status).toBe(404);
  });
});
