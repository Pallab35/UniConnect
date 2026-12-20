// Notifications: list, unread filter, mark as read, delete (src/routes/notifications.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const { Notification, Post } = require('../../src/models');

useTestDb();

describe('Notifications API', () => {
  test('GET /api/notifications lists your notifications, newest first, with a preview', async () => {
    const me = await makeUser();
    const other = await makeUser({ name: 'Liker' });
    const p = await Post.create({ author: me.id, text: 'My first post on UniConnect' });
    await Notification.create({ user: me.id, from: other.id, type: 'follow' });
    await Notification.create({ user: me.id, from: other.id, type: 'like', post: p._id });
    const res = await request(app).get('/api/notifications').set(me.auth);
    expect(res.body.map((n) => n.type)).toEqual(['like', 'follow']);
    expect(res.body[0]).toMatchObject({ preview: 'My first post on UniConnect', post: String(p._id) });
    expect(res.body[0].from.name).toBe('Liker');
  });

  test('never shows someone else\'s notifications', async () => {
    const me = await makeUser();
    const other = await makeUser();
    await Notification.create({ user: other.id, from: me.id, type: 'follow' });
    expect((await request(app).get('/api/notifications').set(me.auth)).body).toEqual([]);
  });

  test('?unread=true shows only unread ones', async () => {
    const me = await makeUser();
    const other = await makeUser();
    await Notification.create({ user: me.id, from: other.id, type: 'follow', read: true });
    await Notification.create({ user: me.id, from: other.id, type: 'like' });
    const res = await request(app).get('/api/notifications?unread=true').set(me.auth);
    expect(res.body.map((n) => n.type)).toEqual(['like']);
  });

  test('POST /read marks notifications as read', async () => {
    const me = await makeUser();
    const other = await makeUser();
    const n = await Notification.create({ user: me.id, from: other.id, type: 'follow' });
    expect((await request(app).post('/api/notifications/read').set(me.auth).send({ ids: [n._id] })).status).toBe(200);
    expect((await Notification.findById(n._id)).read).toBe(true);
  });

  test('POST /read needs a list of ids (400)', async () => {
    const me = await makeUser();
    expect((await request(app).post('/api/notifications/read').set(me.auth).send({ ids: [] })).status).toBe(400);
  });

  test('DELETE /:id removes only your own notification', async () => {
    const me = await makeUser();
    const other = await makeUser();
    const mine = await Notification.create({ user: me.id, from: other.id, type: 'follow' });
    const theirs = await Notification.create({ user: other.id, from: me.id, type: 'follow' });
    await request(app).delete(`/api/notifications/${mine._id}`).set(me.auth);
    await request(app).delete(`/api/notifications/${theirs._id}`).set(me.auth);
    expect(await Notification.exists({ _id: mine._id })).toBeNull();
    expect(await Notification.exists({ _id: theirs._id })).not.toBeNull();
  });
});
