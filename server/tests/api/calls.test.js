// Voice and video calls: ringing, answering, passing WebRTC set-up messages, ending,
// and ringing by push notification when the person is away (src/calls.js, src/routes/calls.js).
const request = require('supertest');
const { io: connect } = require('socket.io-client');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const Connection = require('../../src/models/Connection');
const Message = require('../../src/models/Message');
const PushSub = require('../../src/models/PushSub');
const push = require('../../src/utils/push');

useTestDb();

let server;
let url;
const open = [];
beforeAll((done) => {
  process.env.CALL_RING_MS = '400';
  server = app.listen(0, () => {
    url = `http://localhost:${server.address().port}`;
    done();
  });
});
afterAll((done) => {
  delete process.env.CALL_RING_MS;
  server.close(done);
});
afterEach(() => {
  open.splice(0).forEach((s) => s.close());
  jest.restoreAllMocks();
});

// a logged-in socket; visible: false is an app open in the background
const socket = (u, visible = true) =>
  new Promise((resolve, reject) => {
    const s = connect(url, { auth: { token: u.auth.Authorization.slice(7), visible }, transports: ['websocket'], forceNew: true });
    open.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
const next = (s, ev) => new Promise((r) => s.once(ev, r));
const ask = (s, ev, d) => new Promise((r) => s.emit(ev, d, r));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

const connected = async () => {
  const a = await makeUser({ name: 'Caller Person' });
  const b = await makeUser({ name: 'Callee Person' });
  await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
  const c = await Connection.findOne();
  await request(app).post(`/api/chat/${c._id}/accept`).set(b.auth);
  return { a, b, conn: String(c._id) };
};

describe('Calls', () => {
  describe('GET /api/calls/ice', () => {
    test('gives public STUN servers', async () => {
      const a = await makeUser();
      const res = await request(app).get('/api/calls/ice').set(a.auth);
      expect(res.status).toBe(200);
      expect(res.body.iceServers[0].urls[0]).toMatch(/^stun:/);
      expect(res.body.iceServers).toHaveLength(1);
    });

    test('adds a TURN server when one is set in .env', async () => {
      const a = await makeUser();
      Object.assign(process.env, { TURN_URL: 'turn:turn.example.com:3478, turns:turn.example.com:443', TURN_USERNAME: 'u', TURN_CREDENTIAL: 'p' });
      const res = await request(app).get('/api/calls/ice').set(a.auth);
      ['TURN_URL', 'TURN_USERNAME', 'TURN_CREDENTIAL'].forEach((k) => delete process.env[k]);
      expect(res.body.iceServers[1]).toEqual({ urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:443'], username: 'u', credential: 'p' });
    });

    test('needs a login (401)', async () => {
      expect((await request(app).get('/api/calls/ice')).status).toBe(401);
    });
  });

  describe('ringing and answering', () => {
    test('a full video call: ring, answer, signals passed both ways, hang up, call logged in the chat', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      const sb = await socket(b);
      const ring = next(sb, 'call:incoming');
      const started = await ask(sa, 'call:start', { conn, video: true });
      expect(started.id).toBeTruthy();
      const inc = await ring;
      expect(inc).toMatchObject({ id: started.id, conn, video: true, state: 'ringing', from: { name: 'Caller Person', _id: a.id } });

      const accepted = next(sa, 'call:accepted');
      const ok = await ask(sb, 'call:accept', { id: started.id });
      expect(ok.ok).toBe(true);
      await accepted;

      const offer = next(sb, 'call:signal');
      sa.emit('call:signal', { id: started.id, data: { sdp: { type: 'offer', sdp: 'v=0' } } });
      expect((await offer).data.sdp.type).toBe('offer');
      const answer = next(sa, 'call:signal');
      sb.emit('call:signal', { id: started.id, data: { candidate: { candidate: 'c1' } } });
      expect((await answer).data.candidate.candidate).toBe('c1');

      const endedA = next(sa, 'call:ended');
      const endedB = next(sb, 'call:ended');
      sb.emit('call:end', { id: started.id });
      expect((await endedA).reason).toBe('ended');
      expect((await endedB).reason).toBe('ended');
      await pause(50);
      const log = await Message.findOne({ conn });
      expect(log.text).toMatch(/^Video call 0:0\d$/);
      expect(log.call.missed).toBe(false);
    });

    test('the caller hears "Ringing" once the callee\'s device shows the call, only once', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      const sb = await socket(b);
      const { id } = await ask(sa, 'call:start', { conn, video: false });
      const rang = jest.fn();
      sa.on('call:ringing', rang);
      sb.emit('call:ringing', { id });
      sb.emit('call:ringing', { id });
      sa.emit('call:ringing', { id }); // the caller cannot fake it
      await pause(100);
      expect(rang).toHaveBeenCalledTimes(1);
      expect(rang.mock.calls[0][0]).toEqual({ id });
    });

    test('call state (muted, camera off) passes to the other person during a call', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      const sb = await socket(b);
      const { id } = await ask(sa, 'call:start', { conn, video: true });
      await ask(sb, 'call:accept', { id });
      const got = next(sa, 'call:signal');
      sb.emit('call:signal', { id, data: { state: { mic: false, cam: true, screen: false } } });
      expect((await got).data.state).toEqual({ mic: false, cam: true, screen: false });
    });

    test('declining tells the caller and logs a declined call', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      const sb = await socket(b);
      const ring = next(sb, 'call:incoming');
      const { id } = await ask(sa, 'call:start', { conn, video: false });
      await ring;
      const ended = next(sa, 'call:ended');
      sb.emit('call:decline', { id });
      expect((await ended).reason).toBe('declined');
      await pause(50);
      expect((await Message.findOne({ conn })).text).toBe('Declined voice call');
    });

    test('nobody answers: the call stops ringing and is logged as missed', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      await socket(b);
      const ended = next(sa, 'call:ended');
      await ask(sa, 'call:start', { conn, video: false });
      expect((await ended).reason).toBe('missed');
      await pause(50);
      expect((await Message.findOne({ conn })).text).toBe('Missed voice call');
    });

    test('the caller hanging up before an answer cancels it for the callee', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      const sb = await socket(b);
      const { id } = await ask(sa, 'call:start', { conn });
      const ended = next(sb, 'call:ended');
      sa.emit('call:end', { id });
      expect((await ended).reason).toBe('cancelled');
    });

    test('answering on one device stops the ringing on the other ones', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      const phone = await socket(b);
      const laptop = await socket(b);
      const { id } = await ask(sa, 'call:start', { conn });
      const taken = next(laptop, 'call:taken');
      await ask(phone, 'call:accept', { id });
      expect((await taken).by).toBe(phone.id);
      // the call can only be answered once
      expect((await ask(laptop, 'call:accept', { id })).error).toBeTruthy();
    });

    test('closing the app during a call ends it for the other person', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      const sb = await socket(b);
      const { id } = await ask(sa, 'call:start', { conn });
      await ask(sb, 'call:accept', { id });
      const ended = next(sb, 'call:ended');
      sa.close();
      expect((await ended).reason).toBe('ended');
    });

    test('opening the app while a call is ringing finds that call', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      const { id } = await ask(sa, 'call:start', { conn, video: true });
      const sb = await socket(b);
      expect(await ask(sb, 'call:pending')).toMatchObject({ id, video: true });
      expect(await ask(sa, 'call:pending')).toBeNull(); // the caller has no incoming call
    });
  });

  describe('who can call', () => {
    test('only people who are connected', async () => {
      const a = await makeUser();
      const b = await makeUser();
      await request(app).post(`/api/chat/request/${b.id}`).set(a.auth); // still pending
      const c = await Connection.findOne();
      const sa = await socket(a);
      expect((await ask(sa, 'call:start', { conn: String(c._id) })).error).toMatch(/connected/);
      expect((await ask(sa, 'call:start', { conn: 'not-an-id' })).error).toBeTruthy();
    });

    test('a person already in a call is busy', async () => {
      const { a, b, conn } = await connected();
      const sa = await socket(a);
      await socket(b);
      await ask(sa, 'call:start', { conn });
      const sb = await socket(b);
      expect((await ask(sb, 'call:start', { conn })).error).toMatch(/call/);
    });

    test('signals from someone outside the call are not passed on', async () => {
      const { a, b, conn } = await connected();
      const stranger = await makeUser();
      const sa = await socket(a);
      const sb = await socket(b);
      const sx = await socket(stranger);
      const { id } = await ask(sa, 'call:start', { conn });
      await ask(sb, 'call:accept', { id });
      const got = jest.fn();
      sb.on('call:signal', got);
      sa.on('call:signal', got);
      sx.emit('call:signal', { id, data: { sdp: 'bad' } });
      sx.emit('call:end', { id });
      await pause(100);
      expect(got).not.toHaveBeenCalled();
      expect((await ask(sb, 'call:accept', { id })).error).toBeTruthy(); // still live, not ended by the stranger
    });
  });

  describe('ringing by push notification', () => {
    let sent;
    beforeEach(() => {
      const k = push.webpush.generateVAPIDKeys();
      process.env.VAPID_PUBLIC_KEY = k.publicKey;
      process.env.VAPID_PRIVATE_KEY = k.privateKey;
      sent = jest.spyOn(push.webpush, 'sendNotification').mockResolvedValue({ statusCode: 201 });
    });
    afterEach(() => {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
    });
    const subscribe = (u) => PushSub.create({ user: u.user._id, endpoint: 'https://push.example.com/' + u.id, keys: { p256dh: 'k', auth: 'a' } });
    const payloads = () => sent.mock.calls.map((c) => JSON.parse(c[1]));

    test('the app is closed: the callee gets an incoming call notification that opens the call', async () => {
      const { a, b, conn } = await connected();
      await subscribe(b);
      const sa = await socket(a);
      const { id } = await ask(sa, 'call:start', { conn, video: true });
      await pause(50);
      expect(payloads()[0]).toMatchObject({ kind: 'call', title: 'Caller Person', body: 'Incoming video call', url: `/?call=${id}`, tag: `call-${id}`, call: id });
      expect(sent.mock.calls[0][2]).toMatchObject({ urgency: 'high' });
    });

    test('the app is in the background: still rings by notification', async () => {
      const { a, b, conn } = await connected();
      await subscribe(b);
      const sa = await socket(a);
      await socket(b, false);
      await ask(sa, 'call:start', { conn });
      await pause(50);
      expect(payloads()[0].kind).toBe('call');
    });

    test('the app is open on screen: no notification, it rings in the app', async () => {
      const { a, b, conn } = await connected();
      await subscribe(b);
      const sa = await socket(a);
      await socket(b, true);
      await ask(sa, 'call:start', { conn });
      await pause(50);
      expect(sent).not.toHaveBeenCalled();
    });

    test('an unanswered call turns the notification into "Missed call"', async () => {
      const { a, b, conn } = await connected();
      await subscribe(b);
      const sa = await socket(a);
      const ended = next(sa, 'call:ended');
      const { id } = await ask(sa, 'call:start', { conn });
      await ended;
      await pause(50);
      expect(payloads()[1]).toMatchObject({ kind: 'missed', body: 'Missed voice call', tag: `call-${id}`, url: `/?chat=${conn}` });
    });

    test('"Decline" on the notification ends the call using the key it came with', async () => {
      const { a, b, conn } = await connected();
      await subscribe(b);
      const sa = await socket(a);
      const { id } = await ask(sa, 'call:start', { conn });
      await pause(50);
      const { key } = payloads()[0];
      expect((await request(app).post(`/api/calls/${id}/decline`).send({ key: 'wrong' })).status).toBe(401);
      expect((await request(app).post('/api/calls/other-call/decline').send({ key })).status).toBe(401);
      const ended = next(sa, 'call:ended');
      const res = await request(app).post(`/api/calls/${id}/decline`).send({ key });
      expect(res.body.ok).toBe(true);
      expect((await ended).reason).toBe('declined');
    });
  });
});
