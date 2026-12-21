// Editing a post (PATCH /api/posts/:id, src/utils/editPost.js)
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, PNG, photoBytes } = require('../setup/factory');
const Connection = require('../../src/models/Connection');
const { Post } = require('../../src/models');

useTestDb();
const files = () => mongoose.connection.db.collection('videos.files');
const chunks = () => mongoose.connection.db.collection('videos.chunks');
beforeEach(async () => { await Promise.all([files().deleteMany({}), chunks().deleteMany({})]); });

// a second, different PNG (starts with the real PNG bytes, which the server checks)
const PNG2_BYTES = Buffer.concat([photoBytes('png', 8), Buffer.from('another test image')]);
const PNG2 = 'data:image/png;base64,' + PNG2_BYTES.toString('base64');
const mp4 = () => { const b = Buffer.alloc(3000, 3); Buffer.from([0, 0, 0, 0x18]).copy(b, 0); Buffer.from('ftypisom').copy(b, 4); return b; };
const upload = (auth) => request(app).post('/api/posts/videos').set(auth).set('Content-Type', 'video/mp4').send(mp4());
const vid = async (auth) => ({ id: (await upload(auth)).body.id, width: 640, height: 360, duration: 4, poster: PNG });
const post = (auth, body) => request(app).post('/api/posts').set(auth).send(body);
const edit = (auth, id, body) => request(app).patch(`/api/posts/${id}`).set(auth).send(body);
const raw = (id) => Post.findById(id).select('+image +video +poster').lean();

describe('Edit post', () => {
  test('the author can change the text; the post is marked edited', async () => {
    const { auth } = await makeUser();
    const p = await post(auth, { text: 'Hackathon on Fridy', image: PNG });
    const r = await edit(auth, p.body._id, { text: 'Hackathon on Friday' });
    expect(r.status).toBe(200);
    expect(r.body.text).toBe('Hackathon on Friday');
    expect(r.body.editedAt).toBeTruthy();
    expect(r.body.hasImage).toBe(true); // the photo is kept
    expect(r.body.mediaV).toBe(0);
  });

  test('nobody else can edit it, not even an admin', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const admin = await makeUser({ role: 'admin' });
    const p = await post(a.auth, { text: 'mine' });
    expect((await edit(b.auth, p.body._id, { text: 'hacked' })).status).toBe(403);
    expect((await edit(admin.auth, p.body._id, { text: 'hacked' })).status).toBe(403);
    expect((await Post.findById(p.body._id)).text).toBe('mine');
  });

  test('needs sign-in; unknown and malformed ids are 404', async () => {
    const { auth } = await makeUser();
    const p = await post(auth, { text: 'x' });
    expect((await request(app).patch(`/api/posts/${p.body._id}`).send({ text: 'y' })).status).toBe(401);
    expect((await edit(auth, new mongoose.Types.ObjectId(), { text: 'y' })).status).toBe(404);
    expect((await edit(auth, 'nope', { text: 'y' })).status).toBe(404);
  });

  test('replace the photo: new bytes and a new picture link version', async () => {
    const { auth } = await makeUser();
    const p = await post(auth, { text: 'pic', image: PNG });
    const r = await edit(auth, p.body._id, { text: 'pic', image: PNG2 });
    expect(r.body.mediaV).toBe(1);
    expect(Buffer.from((await raw(p.body._id)).image.buffer).equals(PNG2_BYTES)).toBe(true);
  });

  test('remove the photo', async () => {
    const { auth } = await makeUser();
    const p = await post(auth, { text: 'pic', image: PNG });
    const r = await edit(auth, p.body._id, { text: 'no pic now', removeMedia: true });
    expect(r.body.hasImage).toBe(false);
    expect((await raw(p.body._id)).image).toBeUndefined();
    expect((await request(app).get(`/api/posts/${p.body._id}/image`)).status).toBe(404);
  });

  test('swap the photo for a video, then remove the video: its file is deleted', async () => {
    const { auth } = await makeUser();
    const p = await post(auth, { text: 'clip', image: PNG });
    const r = await edit(auth, p.body._id, { text: 'clip', video: await vid(auth) });
    expect(r.status).toBe(200);
    expect(r.body.hasVideo).toBe(true);
    expect(r.body.hasImage).toBe(false);
    expect((await raw(p.body._id)).image).toBeUndefined();
    expect(await files().countDocuments()).toBe(1);
    await edit(auth, p.body._id, { text: 'clip', removeMedia: true });
    expect(await files().countDocuments()).toBe(0);
    expect(await chunks().countDocuments()).toBe(0);
  });

  test('replacing a video deletes the old video file', async () => {
    const { auth } = await makeUser();
    const p = await post(auth, { text: 'v1', video: await vid(auth) });
    const old = (await raw(p.body._id)).video;
    await edit(auth, p.body._id, { text: 'v2', video: await vid(auth) });
    const left = await files().find().toArray();
    expect(left).toHaveLength(1);
    expect(String(left[0]._id)).not.toBe(String(old));
  });

  test("someone else's video upload cannot be used", async () => {
    const a = await makeUser();
    const b = await makeUser();
    const p = await post(a.auth, { text: 'x' });
    expect((await edit(a.auth, p.body._id, { text: 'x', video: await vid(b.auth) })).status).toBe(400);
  });

  test('refuses an empty post, a photo and video together, too much text, and reposts', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const p = await post(a.auth, { text: 'only text' });
    expect((await edit(a.auth, p.body._id, { text: '' })).status).toBe(400);
    expect((await edit(a.auth, p.body._id, { text: 'x', image: PNG, video: { id: 'x' } })).status).toBe(400);
    expect((await edit(a.auth, p.body._id, { text: 'y'.repeat(1001) })).status).toBe(400);
    expect((await edit(a.auth, p.body._id, { text: 'x', image: 'data:text/plain;base64,aGk=' })).status).toBe(400);
    await request(app).post(`/api/posts/${p.body._id}/repost`).set(b.auth);
    const rp = await Post.findOne({ repostOf: p.body._id });
    expect((await edit(b.auth, rp._id, { text: 'x' })).status).toBe(400);
  });

  test('a post removed by a moderator cannot be edited back', async () => {
    const { auth } = await makeUser();
    const p = await post(auth, { text: 'bad' });
    await Post.updateOne({ _id: p.body._id }, { flagged: true, reviewed: true });
    expect((await edit(auth, p.body._id, { text: 'fine now' })).status).toBe(403);
  });

  test('the edited text is checked again by the AI / rule check', async () => {
    const { auth } = await makeUser();
    const p = await post(auth, { text: 'Study group at 5' });
    await Post.updateOne({ _id: p.body._id }, { reviewed: true }); // a moderator approved the old text
    await edit(auth, p.body._id, { text: 'FREE MONEY!!! click http://spam.example http://spam.example buy now crypto giveaway' });
    let d;
    for (let i = 0; i < 40; i++) { d = await Post.findById(p.body._id); if (d.aiAt) break; await new Promise((r) => setTimeout(r, 25)); }
    expect(d.aiAt).toBeTruthy(); // checked again
    expect(d.reviewed).toBe(false); // the old approval does not cover the new text
  });

  test('chat cards that shared the post show the new text', async () => {
    const a = await makeUser();
    const b = await makeUser();
    await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
    const c = await Connection.findOne();
    await request(app).post(`/api/chat/${c._id}/accept`).set(b.auth);
    const p = await post(a.auth, { text: 'old', image: PNG });
    await request(app).post(`/api/chat/${c._id}/messages`).set(a.auth).send({ post: p.body._id });
    await edit(a.auth, p.body._id, { text: 'new words', removeMedia: true });
    const seen = await request(app).get(`/api/chat/${c._id}/messages`).set(b.auth);
    expect(seen.body[0].share).toMatchObject({ text: 'new words', hasImage: false });
  });
});
