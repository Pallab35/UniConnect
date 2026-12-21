// Push notifications: turning them on/off per device, and what gets sent (src/routes/push.js, src/utils/push.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const PushSub = require('../../src/models/PushSub');
const Connection = require('../../src/models/Connection');
const push = require('../../src/utils/push');

useTestDb();

const sub = (n = 1) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } });
const waitFor = async (fn) => {
  for (let i = 0; i < 50 && !fn(); i++) await new Promise((r) => setTimeout(r, 10));
};

let sent;
beforeAll(() => {
  const k = push.webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = k.publicKey;
  process.env.VAPID_PRIVATE_KEY = k.privateKey;
});
afterAll(() => {
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
});
beforeEach(() => {
  sent = jest.spyOn(push.webpush, 'sendNotification').mockResolvedValue({ statusCode: 201 });
});
afterEach(() => jest.restoreAllMocks());

const payloads = () => sent.mock.calls.map((c) => JSON.parse(c[1]));

describe('Push API', () => {
  describe('GET /api/push/key', () => {
    test('gives the public VAPID key when push is set up', async () => {
      const res = await request(app).get('/api/push/key');
      expect(res.status).toBe(200);
      expect(res.body.key).toBe(process.env.VAPID_PUBLIC_KEY);
    });

    test('gives null when the server has no VAPID keys', async () => {
      const keep = process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PUBLIC_KEY;
      const res = await request(app).get('/api/push/key');
      process.env.VAPID_PUBLIC_KEY = keep;
      expect(res.body.key).toBeNull();
    });
  });

  describe('POST /api/push/subscribe', () => {
    test('saves the device for the logged-in user', async () => {
      const a = await makeUser();
      const res = await request(app).post('/api/push/subscribe').set(a.auth).send({ subscription: sub(), device: 'iPhone' });
      expect(res.status).toBe(200);
      const all = await PushSub.find();
      expect(all).toHaveLength(1);
      expect(String(all[0].user)).toBe(a.id);
      expect(all[0].device).toBe('iPhone');
    });

    test('the same device subscribing again is not saved twice, and moves to the new user', async () => {
      const a = await makeUser();
      const b = await makeUser();
      await request(app).post('/api/push/subscribe').set(a.auth).send({ subscription: sub() });
      await request(app).post('/api/push/subscribe').set(b.auth).send({ subscription: sub() });
      const all = await PushSub.find();
      expect(all).toHaveLength(1);
      expect(String(all[0].user)).toBe(b.id);
    });

    test('rejects a broken subscription (400)', async () => {
      const a = await makeUser();
      expect((await request(app).post('/api/push/subscribe').set(a.auth).send({})).status).toBe(400);
      expect((await request(app).post('/api/push/subscribe').set(a.auth).send({ subscription: { endpoint: 'http://not-https', keys: sub().keys } })).status).toBe(400);
      expect((await request(app).post('/api/push/subscribe').set(a.auth).send({ subscription: { endpoint: sub().endpoint } })).status).toBe(400);
    });

    test('needs a login (401)', async () => {
      expect((await request(app).post('/api/push/subscribe').send({ subscription: sub() })).status).toBe(401);
    });
  });

  describe('POST /api/push/unsubscribe', () => {
    test('removes my device', async () => {
      const a = await makeUser();
      await request(app).post('/api/push/subscribe').set(a.auth).send({ subscription: sub() });
      const res = await request(app).post('/api/push/unsubscribe').set(a.auth).send({ endpoint: sub().endpoint });
      expect(res.status).toBe(200);
      expect(await PushSub.countDocuments()).toBe(0);
    });

    test("cannot remove someone else's device", async () => {
      const a = await makeUser();
      const b = await makeUser();
      await request(app).post('/api/push/subscribe').set(a.auth).send({ subscription: sub() });
      await request(app).post('/api/push/unsubscribe').set(b.auth).send({ endpoint: sub().endpoint });
      expect(await PushSub.countDocuments()).toBe(1);
    });

    test('needs an endpoint (400)', async () => {
      const a = await makeUser();
      expect((await request(app).post('/api/push/unsubscribe').set(a.auth).send({})).status).toBe(400);
    });
  });

  describe('sending', () => {
    test('a new follower is pushed to every device of the person followed', async () => {
      const a = await makeUser({ name: 'Rafi Ahmed' });
      const b = await makeUser();
      await request(app).post('/api/push/subscribe').set(b.auth).send({ subscription: sub(1) });
      await request(app).post('/api/push/subscribe').set(b.auth).send({ subscription: sub(2) });
      await request(app).post(`/api/users/${b.id}/follow`).set(a.auth);
      await waitFor(() => sent.mock.calls.length === 2);
      expect(sent).toHaveBeenCalledTimes(2);
      expect(payloads()[0]).toMatchObject({ kind: 'notice', body: 'Rafi Ahmed started following you', url: '/?go=notes' });
    });

    test('a chat message is pushed with the sender name and opens that chat', async () => {
      const a = await makeUser({ name: 'Nadia Islam' });
      const b = await makeUser();
      await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
      const c = await Connection.findOne();
      await request(app).post(`/api/chat/${c._id}/accept`).set(b.auth);
      await request(app).post('/api/push/subscribe').set(b.auth).send({ subscription: sub() });
      await request(app).post(`/api/chat/${c._id}/messages`).set(a.auth).send({ text: 'See you at the lab' });
      await waitFor(() => sent.mock.calls.length === 1);
      expect(payloads()[0]).toEqual({ kind: 'chat', title: 'Nadia Islam', body: 'See you at the lab', url: `/?chat=${c._id}`, tag: `chat-${c._id}` });
    });

    test('a device the push service says is gone (410) is removed', async () => {
      const b = await makeUser();
      await request(app).post('/api/push/subscribe').set(b.auth).send({ subscription: sub() });
      sent.mockRejectedValue(Object.assign(new Error('Gone'), { statusCode: 410 }));
      expect(await push.send(b.id, { title: 'x' })).toBe(0);
      expect(await PushSub.countDocuments()).toBe(0);
    });

    test('other push errors keep the device', async () => {
      const b = await makeUser();
      await request(app).post('/api/push/subscribe').set(b.auth).send({ subscription: sub() });
      sent.mockRejectedValue(Object.assign(new Error('Busy'), { statusCode: 503 }));
      expect(await push.send(b.id, { title: 'x' })).toBe(0);
      expect(await PushSub.countDocuments()).toBe(1);
    });

    test('nothing is sent when the server has no VAPID keys', async () => {
      const b = await makeUser();
      await request(app).post('/api/push/subscribe').set(b.auth).send({ subscription: sub() });
      const keep = process.env.VAPID_PRIVATE_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
      const n = await push.send(b.id, { title: 'x' });
      process.env.VAPID_PRIVATE_KEY = keep;
      expect(n).toBe(0);
      expect(sent).not.toHaveBeenCalled();
    });
  });

  describe('notification text', () => {
    test.each([
      ['like', false, 'Mim liked your post'],
      ['helpaccept', false, 'Mim accepted your answer'],
      ['modremove', true, 'Your comment was removed by a moderator'],
      ['modapprove', false, 'A moderator approved your post'],
      ['roleremoved', true, 'Your moderator role was removed'],
      ['report', false, 'Your post or comment was reported'],
      ['something-new', false, 'Mim sent you a notification'],
    ])('%s', (type, onComment, text) => {
      expect(push.noticeText(type, 'Mim', onComment)).toBe(text);
    });
  });
});
