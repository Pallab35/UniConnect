// Video posts (src/routes/posts.js + src/utils/video.js): upload, post, stream, delete.
const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser, PNG } = require('../setup/factory');
const { Post, Notification } = require('../../src/models');
const { VIDEO_MAX } = require('../../src/utils/video');

useTestDb();
// GridFS collections are not Mongoose models, so the shared clean-up does not empty them
beforeEach(async () => {
  await Promise.all(['videos.files', 'videos.chunks'].map((c) => mongoose.connection.db.collection(c).deleteMany({})));
});

// a fake MP4: the right first bytes, then numbered bytes so ranges can be checked
const mp4 = (size = 4000) => {
  const b = Buffer.alloc(size);
  for (let i = 0; i < size; i++) b[i] = i % 251;
  Buffer.from([0, 0, 0, 0x18]).copy(b, 0);
  Buffer.from('ftypisom').copy(b, 4);
  return b;
};

const upload = (auth, buf = mp4(), type = 'video/mp4') =>
  request(app).post('/api/posts/videos').set(auth).set('Content-Type', type).send(buf);

const files = () => mongoose.connection.db.collection('videos.files');

// supertest gives binary bodies as a Buffer only when asked
const binary = (res, cb) => {
  res.setEncoding('binary');
  let d = '';
  res.on('data', (c) => { d += c; });
  res.on('end', () => cb(null, Buffer.from(d, 'binary')));
};

const videoPost = async (auth, extra = {}) => {
  const up = await upload(auth);
  return request(app).post('/api/posts').set(auth).send({ text: 'Our robot!', video: { id: up.body.id, width: 1920, height: 1080, duration: 12.5, poster: PNG }, ...extra });
};

describe('Video posts', () => {
  describe('POST /api/posts/videos (upload)', () => {
    test('stores an MP4 and returns its id', async () => {
      const { auth, id } = await makeUser();
      const res = await upload(auth);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ size: 4000 });
      const f = await files().findOne({ _id: new mongoose.Types.ObjectId(res.body.id) });
      expect(f.metadata).toEqual({ owner: id, type: 'video/mp4', attached: false });
    });

    test('accepts WebM too', async () => {
      const { auth } = await makeUser();
      const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(100)]);
      expect((await upload(auth, webm, 'video/webm')).status).toBe(200);
    });

    test('refuses other types and files that are not really videos (400)', async () => {
      const { auth } = await makeUser();
      expect((await upload(auth, mp4(), 'video/quicktime')).status).toBe(400);
      expect((await upload(auth, Buffer.from('<html>hello there</html>'), 'video/mp4')).status).toBe(400);
      const res = await upload(auth, mp4(), 'application/octet-stream');
      expect(res.body.error).toMatch(/MP4 or WebM/);
    });

    test('refuses videos over 7 MB (413)', async () => {
      const { auth } = await makeUser();
      const res = await upload(auth, mp4(VIDEO_MAX + 1));
      expect(res.status).toBe(413);
      expect(res.body.error).toBe('Videos can be up to 7 MB');
      expect(await files().countDocuments()).toBe(0);
    });

    test('accepts exactly 7 MB', async () => {
      const { auth } = await makeUser();
      expect((await upload(auth, mp4(VIDEO_MAX))).status).toBe(200);
    });

    test('needs a login (401)', async () => {
      expect((await request(app).post('/api/posts/videos').set('Content-Type', 'video/mp4').send(mp4())).status).toBe(401);
    });

    test('removes uploads from more than a day ago that were never posted', async () => {
      const { auth } = await makeUser();
      const old = await upload(auth);
      await files().updateOne({ _id: new mongoose.Types.ObjectId(old.body.id) }, { $set: { uploadDate: new Date(Date.now() - 2 * 864e5) } });
      await upload(auth);
      expect(await files().countDocuments()).toBe(1);
      expect(await files().findOne({ _id: new mongoose.Types.ObjectId(old.body.id) })).toBeNull();
    });
  });

  describe('POST /api/posts with a video', () => {
    test('creates a video post with its size, length and preview picture', async () => {
      const { auth } = await makeUser();
      const res = await videoPost(auth);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ text: 'Our robot!', hasVideo: true, hasImage: false, videoW: 1920, videoH: 1080, videoDur: 12.5, videoType: 'video/mp4' });
      expect(res.body.video).toBeUndefined(); // the file id stays on the server
      const poster = await request(app).get(`/api/posts/${res.body._id}/poster`);
      expect(poster.headers['content-type']).toBe('image/png');
    });

    test('a video post without text works', async () => {
      const { auth } = await makeUser();
      const up = await upload(auth);
      const res = await request(app).post('/api/posts').set(auth).send({ video: { id: up.body.id } });
      expect(res.status).toBe(200);
      expect(res.body.hasVideo).toBe(true);
    });

    test('an upload can be used only once, and only by the person who uploaded it', async () => {
      const a = await makeUser();
      const b = await makeUser();
      const up = await upload(a.auth);
      const stolen = await request(app).post('/api/posts').set(b.auth).send({ video: { id: up.body.id } });
      expect(stolen.status).toBe(400);
      expect((await request(app).post('/api/posts').set(a.auth).send({ video: { id: up.body.id } })).status).toBe(200);
      expect((await request(app).post('/api/posts').set(a.auth).send({ video: { id: up.body.id } })).status).toBe(400);
    });

    test('refuses an unknown upload id (400)', async () => {
      const { auth } = await makeUser();
      const res = await request(app).post('/api/posts').set(auth).send({ video: { id: 'nope' } });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/add the video again/);
    });

    test('refuses a photo and a video in the same post (400)', async () => {
      const { auth } = await makeUser();
      expect((await videoPost(auth, { image: PNG })).status).toBe(400);
    });

    test('refuses a preview picture that is not a photo (400)', async () => {
      const { auth } = await makeUser();
      const up = await upload(auth);
      const res = await request(app).post('/api/posts').set(auth).send({ video: { id: up.body.id, poster: 'data:text/html;base64,AAAA' } });
      expect(res.status).toBe(400);
    });

    test('shows "Video post" in notifications', async () => {
      const a = await makeUser();
      const b = await makeUser();
      const up = await upload(a.auth);
      const p = await request(app).post('/api/posts').set(a.auth).send({ video: { id: up.body.id } });
      await request(app).post(`/api/posts/${p.body._id}/react`).set(b.auth);
      const n = await request(app).get('/api/notifications').set(a.auth);
      expect(n.body[0].preview).toBe('Video post');
    });

    test('a repost carries the video details of the original', async () => {
      const a = await makeUser();
      const b = await makeUser({});
      const p = await videoPost(a.auth);
      await request(app).post(`/api/posts/${p.body._id}/repost`).set(b.auth);
      await request(app).post(`/api/users/${a.id}/follow`).set(b.auth);
      const feed = await request(app).get('/api/posts/feed').set(b.auth);
      const repost = feed.body.find((x) => x.repostOf);
      expect(repost.repostOf).toMatchObject({ hasVideo: true, videoW: 1920, videoH: 1080 });
    });
  });

  describe('GET /api/posts/:id/video (playing)', () => {
    test('sends the whole video with its type, size and long caching', async () => {
      const { auth } = await makeUser();
      const p = await videoPost(auth);
      const res = await request(app).get(`/api/posts/${p.body._id}/video`).buffer(true).parse(binary);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('video/mp4');
      expect(res.headers['accept-ranges']).toBe('bytes');
      expect(res.headers['content-length']).toBe('4000');
      expect(res.headers['cache-control']).toMatch(/immutable/);
      expect(Buffer.compare(res.body, mp4())).toBe(0);
    });

    test('sends only the part asked for (206), as browsers do when seeking', async () => {
      const { auth } = await makeUser();
      const p = await videoPost(auth);
      const res = await request(app).get(`/api/posts/${p.body._id}/video`).set('Range', 'bytes=1000-1099').buffer(true).parse(binary);
      expect(res.status).toBe(206);
      expect(res.headers['content-range']).toBe('bytes 1000-1099/4000');
      expect(res.headers['content-length']).toBe('100');
      expect(Buffer.compare(res.body, mp4().subarray(1000, 1100))).toBe(0);
    });

    test('works across GridFS chunk borders and to the end of the file', async () => {
      const { auth } = await makeUser();
      const big = mp4(600 * 1024); // GridFS keeps 255 KB pieces
      const up = await upload(auth, big);
      const p = await request(app).post('/api/posts').set(auth).send({ video: { id: up.body.id } });
      const res = await request(app).get(`/api/posts/${p.body._id}/video`).set('Range', 'bytes=261000-').buffer(true).parse(binary);
      expect(res.status).toBe(206);
      expect(Buffer.compare(res.body, big.subarray(261000))).toBe(0);
    });

    test('a range past the end is refused (416)', async () => {
      const { auth } = await makeUser();
      const p = await videoPost(auth);
      const res = await request(app).get(`/api/posts/${p.body._id}/video`).set('Range', 'bytes=5000-');
      expect(res.status).toBe(416);
      expect(res.headers['content-range']).toBe('bytes */4000');
    });

    test('404 for a post without a video or a bad id', async () => {
      const { auth } = await makeUser();
      const p = await request(app).post('/api/posts').set(auth).send({ text: 'just text' });
      expect((await request(app).get(`/api/posts/${p.body._id}/video`)).status).toBe(404);
      expect((await request(app).get('/api/posts/nope/video')).status).toBe(404);
      expect((await request(app).get(`/api/posts/${p.body._id}/poster`)).status).toBe(404);
    });
  });

  describe('Deleting', () => {
    test('deleting the post deletes its video file', async () => {
      const { auth } = await makeUser();
      const p = await videoPost(auth);
      expect(await files().countDocuments()).toBe(1);
      expect((await request(app).delete(`/api/posts/${p.body._id}`).set(auth)).status).toBe(200);
      expect(await files().countDocuments()).toBe(0);
      expect(await mongoose.connection.db.collection('videos.chunks').countDocuments()).toBe(0);
    });

    test('an admin removing the post also deletes its video', async () => {
      const { auth } = await makeUser();
      const admin = await makeUser({ role: 'admin' });
      const p = await videoPost(auth);
      expect((await request(app).delete(`/api/admin/posts/${p.body._id}`).set(admin.auth)).status).toBe(200);
      expect(await files().countDocuments()).toBe(0);
      expect(await Post.countDocuments()).toBe(0);
      expect(await Notification.countDocuments({ post: p.body._id })).toBe(0);
    });
  });
});

describe('Post photos are 500 KB at most', () => {
  test('a 500 KB photo is accepted', async () => {
    const { auth } = await makeUser();
    const img = 'data:image/jpeg;base64,' + Buffer.alloc(500 * 1024).toString('base64');
    expect((await request(app).post('/api/posts').set(auth).send({ image: img })).status).toBe(200);
  });

  test('a bigger photo is refused (400)', async () => {
    const { auth } = await makeUser();
    const img = 'data:image/jpeg;base64,' + Buffer.alloc(500 * 1024 + 1).toString('base64');
    const res = await request(app).post('/api/posts').set(auth).send({ image: img });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/500 KB/);
  });

  test('GIF and AVIF photos are accepted now', async () => {
    const { auth } = await makeUser();
    for (const t of ['gif', 'avif']) {
      const res = await request(app).post('/api/posts').set(auth).send({ image: `data:image/${t};base64,` + Buffer.from('x').toString('base64') });
      expect(res.status).toBe(200);
      const img = await request(app).get(`/api/posts/${res.body._id}/image`);
      expect(img.headers['content-type']).toBe('image/' + t);
    }
  });
});
