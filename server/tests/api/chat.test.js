// Connections and private chat: requests, messages, files, reactions, read receipts, unsend (src/routes/chat.js).
const request = require('supertest');
const app = require('../../src/app');
const { useTestDb } = require('../setup/db');
const { makeUser } = require('../setup/factory');
const Connection = require('../../src/models/Connection');
const Message = require('../../src/models/Message');

useTestDb();

// a file of this type and size; a PDF starts like a real one (the server checks the first bytes)
const file = (type, bytes) => {
  const buf = Buffer.alloc(bytes, 1);
  if (type === 'application/pdf') buf.write('%PDF-', 0, 'latin1');
  return { name: 'notes', data: `data:${type};base64,` + buf.toString('base64') };
};

// two students who are connected, plus the connection id
const connected = async () => {
  const a = await makeUser();
  const b = await makeUser();
  await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
  const c = await Connection.findOne();
  await request(app).post(`/api/chat/${c._id}/accept`).set(b.auth);
  return { a, b, id: String(c._id) };
};

describe('Chat API', () => {
  describe('connection requests', () => {
    test('sending a request creates one pending connection, even if sent twice', async () => {
      const a = await makeUser();
      const b = await makeUser();
      await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
      await request(app).post(`/api/chat/request/${a.id}`).set(b.auth);
      const all = await Connection.find();
      expect(all).toHaveLength(1);
      expect(all[0].status).toBe('pending');
    });

    test('you cannot connect with yourself (400)', async () => {
      const a = await makeUser();
      expect((await request(app).post(`/api/chat/request/${a.id}`).set(a.auth)).status).toBe(400);
    });

    test('only the person who received the request can accept it (403)', async () => {
      const a = await makeUser();
      const b = await makeUser();
      await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
      const c = await Connection.findOne();
      expect((await request(app).post(`/api/chat/${c._id}/accept`).set(a.auth)).status).toBe(403);
      expect((await request(app).post(`/api/chat/${c._id}/accept`).set(b.auth)).status).toBe(200);
    });

    test('a stranger cannot see someone else\'s connection (404)', async () => {
      const { id } = await connected();
      const stranger = await makeUser();
      expect((await request(app).get(`/api/chat/${id}/messages`).set(stranger.auth)).status).toBe(404);
    });
  });

  describe('messages', () => {
    test('you cannot message someone before they accept (403)', async () => {
      const a = await makeUser();
      const b = await makeUser();
      await request(app).post(`/api/chat/request/${b.id}`).set(a.auth);
      const c = await Connection.findOne();
      expect((await request(app).post(`/api/chat/${c._id}/messages`).set(a.auth).send({ text: 'hi' })).status).toBe(403);
    });

    test('sends and lists text messages in order', async () => {
      const { a, b, id } = await connected();
      await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'Hi!' });
      await request(app).post(`/api/chat/${id}/messages`).set(b.auth).send({ text: 'Hello' });
      const res = await request(app).get(`/api/chat/${id}/messages`).set(a.auth);
      expect(res.body.map((m) => m.text)).toEqual(['Hi!', 'Hello']);
    });

    test('rejects an empty message (400)', async () => {
      const { a, id } = await connected();
      expect((await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: '  ' })).status).toBe(400);
    });

    test('the chat list shows the last message and the unread count', async () => {
      const { a, b, id } = await connected();
      await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'one' });
      await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'two' });
      const [chat] = (await request(app).get('/api/chat').set(b.auth)).body;
      expect(chat).toMatchObject({ status: 'accepted', unread: 2, incoming: true });
      expect(chat.last.text).toBe('two');
    });

    test('POST /:id/read marks the other person\'s messages as read', async () => {
      const { a, b, id } = await connected();
      await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'one' });
      await request(app).post(`/api/chat/${id}/read`).set(b.auth);
      expect(await Message.countDocuments({ read: false })).toBe(0);
    });
  });

  describe('files', () => {
    test('sends a PDF and only the two people in the chat can download it', async () => {
      const { a, b, id } = await connected();
      const sent = await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ file: file('application/pdf', 100) });
      expect(sent.body).toMatchObject({ hasFile: true, file: { type: 'application/pdf', size: 100 } });
      expect(sent.body).not.toHaveProperty('data');
      const dl = await request(app).get(`/api/chat/${id}/messages/${sent.body._id}/file`).set(b.auth);
      expect(dl.status).toBe(200);
      expect(dl.headers['content-disposition']).toMatch(/^attachment/);
      const stranger = await makeUser();
      expect((await request(app).get(`/api/chat/${id}/messages/${sent.body._id}/file`).set(stranger.auth)).status).toBe(404);
    });

    test('rejects files that are not allowed (400) or bigger than 1 MB (400)', async () => {
      const { a, id } = await connected();
      const exe = await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ file: file('application/x-msdownload', 10) });
      expect(exe.status).toBe(400);
      const big = await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ file: file('application/pdf', 1024 * 1024 + 1) });
      expect(big.body.error).toBe('Files can be up to 1 MB');
    });
  });

  describe('reactions and disconnecting', () => {
    test('reacts to a message; the same emoji again takes it back', async () => {
      const { a, b, id } = await connected();
      const m = await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'hi' });
      const react = (emoji) => request(app).post(`/api/chat/${id}/messages/${m.body._id}/react`).set(b.auth).send({ emoji });
      expect((await react('👍')).body.reactions).toHaveLength(1);
      expect((await react('👍')).body.reactions).toHaveLength(0);
      expect((await react('🍕')).status).toBe(400);
    });

    test('disconnecting deletes the connection and all its messages', async () => {
      const { a, id } = await connected();
      await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'bye' });
      await request(app).delete(`/api/chat/${id}`).set(a.auth);
      expect(await Connection.countDocuments()).toBe(0);
      expect(await Message.countDocuments()).toBe(0);
    });
  });

  describe('unsend', () => {
    const unsend = (id, mid, who) => request(app).delete(`/api/chat/${id}/messages/${mid}`).set(who.auth);

    test('the sender can unsend: text, file and reactions are removed for both people', async () => {
      const { a, b, id } = await connected();
      const m = await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'oops', file: file('application/pdf', 10) });
      await request(app).post(`/api/chat/${id}/messages/${m.body._id}/react`).set(b.auth).send({ emoji: '👍' });
      const res = await unsend(id, m.body._id, a);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ ok: true, conn: id, id: m.body._id });
      const saved = await Message.findById(m.body._id).select('+data');
      expect(saved).toMatchObject({ unsent: true, text: '', hasFile: false });
      expect(saved.data).toBeUndefined();
      expect(saved.reactions).toHaveLength(0);
      const seen = await request(app).get(`/api/chat/${id}/messages`).set(b.auth);
      expect(seen.body[0]).toMatchObject({ unsent: true, text: '' });
      expect((await request(app).get(`/api/chat/${id}/messages/${m.body._id}/file`).set(b.auth)).status).toBe(404);
    });

    test('only the sender can unsend (403), and strangers cannot even see it (404)', async () => {
      const { a, b, id } = await connected();
      const m = await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'mine' });
      expect((await unsend(id, m.body._id, b)).status).toBe(403);
      const stranger = await makeUser();
      expect((await unsend(id, m.body._id, stranger)).status).toBe(404);
      expect((await Message.findById(m.body._id)).text).toBe('mine');
    });

    test('unknown or malformed message ids are 404, and unsending twice is fine', async () => {
      const { a, id } = await connected();
      expect((await unsend(id, '0123456789abcdef01234567', a)).status).toBe(404);
      expect((await unsend(id, 'not-an-id', a)).status).toBe(404);
      const m = await request(app).post(`/api/chat/${id}/messages`).set(a.auth).send({ text: 'twice' });
      expect((await unsend(id, m.body._id, a)).status).toBe(200);
      expect((await unsend(id, m.body._id, a)).status).toBe(200);
    });

    test('call history lines cannot be unsent (400)', async () => {
      const { a, id } = await connected();
      const call = await Message.create({ conn: id, from: a.id, text: 'Voice call', call: { video: false, secs: 5 } });
      expect((await unsend(id, call._id, a)).status).toBe(400);
    });
  });
});
