// Deleting for real (src/utils/cleanup.js): a deleted post takes its photo, video, comments,
// reposts and notifications with it; unsent chat files leave nothing behind; unused videos are swept.
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, PNG } = require('../setup/factory');
const Connection = require('../../src/models/Connection');
const Message = require('../../src/models/Message');
const { Post, Comment, Notification } = require('../../src/models');
const { sweep } = require('../../src/utils/cleanup');
const video = require('../../src/utils/video');

useTestDb();
const db = () => mongoose.connection.db;
const files = () => db().collection('videos.files');
const chunks = () => db().collection('videos.chunks');
beforeEach(async () => { await Promise.all([files().deleteMany({}), chunks().deleteMany({})]); });

const mp4 = (size = 3000) => { const b = Buffer.alloc(size, 7); Buffer.from([0, 0, 0, 0x18]).copy(b, 0); Buffer.from('ftypisom').copy(b, 4); return b; };
const upload = (auth) => request(app).post('/api/posts/videos').set(auth).set('Content-Type', 'video/mp4').send(mp4());
const connected = async (a, b) => {
  await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
  const c = await Connection.findOne();
  await request(app).post(`/api/chat/${c._id}/accept`).set(b.auth);
  return String(c._id);
};
const age = (id, ms) => files().updateOne({ _id: id }, { $set: { uploadDate: new Date(Date.now() - ms) } });

describe('Deleting a post removes everything that belongs to it', () => {
  test('photo, comments, reposts and their notifications are gone from the database', async () => {
    const author = await makeUser();
    const fan = await makeUser();
    const p = await request(app).post('/api/posts').set(author.auth).send({ text: 'Robot demo', image: PNG });
    await request(app).post(`/api/posts/${p.body._id}/comments`).set(fan.auth).send({ text: 'Nice!' });
    await request(app).post(`/api/posts/${p.body._id}/repost`).set(fan.auth);
    await request(app).post(`/api/posts/${p.body._id}/react`).set(fan.auth);
    expect(await Post.countDocuments()).toBe(2);
    expect(await Notification.countDocuments({ post: p.body._id })).toBeGreaterThan(0);

    expect((await request(app).delete(`/api/posts/${p.body._id}`).set(author.auth)).status).toBe(200);
    expect(await db().collection('posts').countDocuments()).toBe(0); // the photo lived inside the post
    expect(await Comment.countDocuments()).toBe(0);
    expect(await Notification.countDocuments()).toBe(0);
  });

  test('a video post removes its video file and all of its chunks', async () => {
    const { auth } = await makeUser();
    const up = await upload(auth);
    const p = await request(app).post('/api/posts').set(auth).send({ text: 'clip', video: { id: up.body.id, width: 640, height: 360, duration: 3, poster: PNG } });
    expect(await chunks().countDocuments()).toBeGreaterThan(0);
    await request(app).delete(`/api/posts/${p.body._id}`).set(auth);
    expect(await files().countDocuments()).toBe(0);
    expect(await chunks().countDocuments()).toBe(0);
  });

  test('an admin removing a post cleans up the same way', async () => {
    const author = await makeUser();
    const fan = await makeUser();
    const admin = await makeUser({ role: 'admin' });
    const p = await request(app).post('/api/posts').set(author.auth).send({ text: 'spam', image: PNG });
    await request(app).post(`/api/posts/${p.body._id}/comments`).set(fan.auth).send({ text: 'hmm' });
    await request(app).post(`/api/posts/${p.body._id}/repost`).set(fan.auth);
    expect((await request(app).delete(`/api/admin/posts/${p.body._id}`).set(admin.auth)).status).toBe(200);
    expect(await Post.countDocuments()).toBe(0);
    expect(await Comment.countDocuments()).toBe(0);
    expect(await Notification.countDocuments()).toBe(0);
  });

  test('deleting your repost takes you off the original', async () => {
    const author = await makeUser();
    const fan = await makeUser();
    const p = await request(app).post('/api/posts').set(author.auth).send({ text: 'original' });
    await request(app).post(`/api/posts/${p.body._id}/repost`).set(fan.auth);
    const rp = await Post.findOne({ repostOf: p.body._id });
    await request(app).delete(`/api/posts/${rp._id}`).set(fan.auth);
    const orig = await Post.findById(p.body._id);
    expect(orig.repostedBy).toHaveLength(0);
  });

  test('a chat card that shared the post now says it was deleted', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const conn = await connected(a, b);
    const p = await request(app).post('/api/posts').set(a.auth).send({ text: 'Look', image: PNG });
    await request(app).post(`/api/chat/${conn}/messages`).set(a.auth).send({ post: p.body._id });
    await request(app).delete(`/api/posts/${p.body._id}`).set(a.auth);
    const seen = await request(app).get(`/api/chat/${conn}/messages`).set(b.auth);
    expect(seen.body[0].share).toMatchObject({ gone: true, hasImage: false, hasVideo: false, text: '' });
  });
});

describe('Unsending a chat file', () => {
  test('the file bytes are removed from the database, not only hidden', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const conn = await connected(a, b);
    const m = await request(app).post(`/api/chat/${conn}/messages`).set(a.auth).send({ text: '', file: { name: 'pic.png', data: PNG } });
    expect((await db().collection('messages').findOne({ _id: new mongoose.Types.ObjectId(m.body._id) })).data).toBeTruthy();
    await request(app).delete(`/api/chat/${conn}/messages/${m.body._id}`).set(a.auth);
    const raw = await db().collection('messages').findOne({ _id: new mongoose.Types.ObjectId(m.body._id) });
    expect(raw.data).toBeUndefined();
    expect(raw.file).toBeUndefined();
  });

  test('deleting the whole chat removes its messages and their files', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const conn = await connected(a, b);
    await request(app).post(`/api/chat/${conn}/messages`).set(a.auth).send({ text: '', file: { name: 'pic.png', data: PNG } });
    await request(app).delete(`/api/chat/${conn}`).set(a.auth);
    expect(await Message.countDocuments()).toBe(0);
  });
});

describe('Sweeping unused videos', () => {
  test('removes old uploads never posted and files whose post is gone; keeps the rest', async () => {
    const { auth, id } = await makeUser();
    const used = await upload(auth);
    await request(app).post('/api/posts').set(auth).send({ text: 'kept', video: { id: used.body.id, width: 1, height: 1, duration: 1, poster: PNG } });
    const fresh = await upload(auth); // still being posted: kept
    const old = new mongoose.Types.ObjectId(await video.save(mp4(), 'video/mp4', id));
    await age(old, 2 * 864e5);
    const orphan = new mongoose.Types.ObjectId(await video.save(mp4(), 'video/mp4', id));
    await files().updateOne({ _id: orphan }, { $set: { 'metadata.attached': true, uploadDate: new Date(Date.now() - 2 * 3600e3) } });
    const hoursAgo = (h) => mongoose.Types.ObjectId.createFromTime(Math.floor(Date.now() / 1000) - h * 3600);
    await chunks().insertOne({ _id: hoursAgo(2), files_id: new mongoose.Types.ObjectId(), n: 0, data: Buffer.from('x') }); // stray piece
    const uploading = new mongoose.Types.ObjectId(); // an upload still in progress: chunks, no file entry yet
    await chunks().insertOne({ files_id: uploading, n: 0, data: Buffer.from('y') });

    const r = await sweep();
    expect(r).toEqual({ files: 2, chunks: 1 });
    const left = (await files().find().toArray()).map((f) => String(f._id)).sort();
    expect(left).toEqual([used.body.id, fresh.body.id].map(String).sort());
    expect(await chunks().countDocuments({ files_id: { $nin: [...left.map((x) => new mongoose.Types.ObjectId(x)), uploading] } })).toBe(0);
    expect(await chunks().countDocuments({ files_id: uploading })).toBe(1);
  });
});
