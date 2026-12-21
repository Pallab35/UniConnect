const router = require('express').Router();
const Connection = require('../models/Connection');
const Message = require('../models/Message');
const { User, Post } = require('../models');
const { auth, wrap } = require('../middleware/auth');
const { PUB } = require('../utils/helpers');
const { emit, isOnline, isActive } = require('../socket');
const push = require('../utils/push');

router.use(auth);

const FILE_MAX = 1024 * 1024;
const IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const FILE_TYPES = [...IMAGES, 'application/pdf', 'text/plain', 'text/csv', 'application/zip', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'];
const EMOJIS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}'];
const { sniff } = require('../utils/helpers');
// the first bytes must match the type the file claims to be (a renamed program or web page is refused)
const fileOk = (buf, type) => {
  if (IMAGES.includes(type)) return sniff(buf, type);
  if (type === 'application/pdf') return buf.toString('latin1', 0, 5) === '%PDF-';
  if (/openxmlformats|zip/.test(type)) return buf.toString('latin1', 0, 4) === 'PK\x03\x04';
  if (/msword|ms-excel|ms-powerpoint/.test(type)) return buf.toString('hex', 0, 8) === 'd0cf11e0a1b11ae1';
  return !buf.includes(0); // text and CSV: no binary data
};
// a file name with no folders, control characters or tricks like "photo.jpg\u202Eexe"
const safeName = (n) => String(n || 'file').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim().slice(0, 120) || 'file';
const pub = (m) => { const o = m.toObject(); delete o.data; return o; };
const other = (c, me) => (String(c.from._id || c.from) === String(me) ? c.to : c.from);
const changed = (c) => [c.from, c.to].forEach((u) => emit(u, 'chat:changed'));

// loads a connection only if the current user is part of it
const mine = (fn) => wrap(async (req, res) => {
  const uid = req.user._id;
  const c = await Connection.findOne({ _id: req.params.id, $or: [{ from: uid }, { to: uid }] });
  if (!c) return res.status(404).json({ error: 'Connection not found' });
  return fn(req, res, c);
});
const accepted = (fn) => mine((req, res, c) =>
  c.status === 'accepted' ? fn(req, res, c) : res.status(403).json({ error: 'Not connected yet' }));

router.get('/', wrap(async (req, res) => {
  const uid = req.user._id;
  const list = await Connection.find({ $or: [{ from: uid }, { to: uid }] }).populate('from to', PUB + ' lastActive');
  const out = await Promise.all(list.filter((c) => c.from && c.to).map(async (c) => {
    const them = other(c, uid);
    const [last, unread, theirLast] = await Promise.all([
      Message.findOne({ conn: c._id }).sort('-createdAt'),
      Message.countDocuments({ conn: c._id, from: { $ne: uid }, read: false }),
      Message.findOne({ conn: c._id, from: them._id }).sort('-createdAt').select('createdAt'),
    ]);
    // people who have not opened the app since last-active tracking started have no
    // lastActive yet: fall back to the last message they sent
    const user = them.toObject ? them.toObject() : { ...them };
    const times = [user.lastActive, theirLast?.createdAt].filter(Boolean).map((d) => new Date(d).getTime());
    user.lastActive = times.length ? new Date(Math.max(...times)) : null;
    return { _id: c._id, status: c.status, incoming: String(c.to._id) === String(uid), user, online: isOnline(them._id), last, unread, at: last?.createdAt || c.updatedAt };
  }));
  res.json(out.sort((a, b) => b.at - a.at));
}));

router.post('/request/:userId', wrap(async (req, res) => {
  const me = String(req.user._id);
  const them = req.params.userId;
  if (!/^[a-f0-9]{24}$/i.test(them) || them === me || !(await User.exists({ _id: them, banned: { $ne: true } }))) return res.status(400).json({ error: 'Invalid user' });
  const key = [me, them].sort().join('_');
  const c = (await Connection.findOne({ key })) || (await Connection.create({ key, from: me, to: them }));
  changed(c);
  res.json({ ok: true });
}));

router.post('/:id/accept', mine(async (req, res, c) => {
  if (String(c.to) !== String(req.user._id)) return res.status(403).json({ error: 'Not allowed' });
  c.status = 'accepted';
  await c.save();
  changed(c);
  res.json({ ok: true });
}));

// decline, cancel or disconnect
router.delete('/:id', mine(async (req, res, c) => {
  await Promise.all([c.deleteOne(), Message.deleteMany({ conn: c._id })]);
  changed(c);
  res.json({ ok: true });
}));

router.get('/:id/messages', accepted(async (req, res, c) => {
  const list = await Message.find({ conn: c._id }).sort('-createdAt').limit(100);
  res.json(list.reverse());
}));

router.post('/:id/messages', accepted(async (req, res, c) => {
  const text = String(req.body.text || '').trim().slice(0, 1000);
  let file = null;
  if (req.body.file) {
    const data = typeof req.body.file.data === 'string' ? req.body.file.data : '';
    if (data.length > Math.ceil(FILE_MAX / 3) * 4 + 300) return res.status(400).json({ error: 'Files can be up to 1 MB' });
    const m = /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!m || !FILE_TYPES.includes(m[1])) return res.status(400).json({ error: 'This file type is not allowed' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > FILE_MAX) return res.status(400).json({ error: 'Files can be up to 1 MB' });
    if (!fileOk(buf, m[1])) return res.status(400).json({ error: 'This file does not look like what its type says' });
    file = { buf, type: m[1], name: safeName(req.body.file.name) };
  }
  // sharing a post: anyone who can see the post can send it (a repost shares the original)
  let share = null;
  if (req.body.post) {
    let p = /^[a-f0-9]{24}$/i.test(String(req.body.post)) && await Post.findById(req.body.post).populate('author', 'name username');
    if (p && p.repostOf) p = await Post.findById(p.repostOf).populate('author', 'name username');
    if (!p || !p.author || p.flagged) return res.status(400).json({ error: 'That post is no longer available' });
    share = { post: p._id, name: p.author.name, username: p.author.username, text: String(p.text || '').slice(0, 200), hasImage: !!p.hasImage, hasVideo: !!p.hasVideo };
  }
  if (!text && !file && !share) return res.status(400).json({ error: 'Write a message or add a file' });
  const to = other(c, req.user._id);
  const msg = await Message.create({
    conn: c._id, from: req.user._id, text, delivered: isOnline(to),
    ...(file && { hasFile: true, file: { name: file.name, type: file.type, size: file.buf.length }, data: file.buf }),
    ...(share && { share }),
  });
  const out = pub(msg);
  [c.from, c.to].forEach((u) => emit(u, 'message', out));
  if (!isActive(to)) {
    const body = text || (share ? `Shared a post by ${share.name}` : file ? (IMAGES.includes(file.type) ? 'Sent a photo' : `Sent a file: ${file.name}`) : '');
    push.send(to, { kind: 'chat', title: req.user.name, body: body.slice(0, 140), url: `/?chat=${c._id}`, tag: `chat-${c._id}` }).catch(() => {});
  }
  res.json(out);
}));

// photos and files are private: only the two people in the chat can open them
router.get('/:id/messages/:mid/file', accepted(async (req, res, c) => {
  const m = await Message.findOne({ _id: req.params.mid, conn: c._id }).select('+data');
  if (!m || !m.data) return res.sendStatus(404);
  const inline = IMAGES.includes(m.file.type);
  res.set({
    'Content-Type': m.file.type,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", // a file can never run as a page on this site
    'Cache-Control': 'private, max-age=3600',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(safeName(m.file.name))}`,
  }).send(m.data);
}));

router.post('/:id/messages/:mid/react', accepted(async (req, res, c) => {
  const { emoji } = req.body;
  if (!EMOJIS.includes(emoji)) return res.status(400).json({ error: 'Unknown reaction' });
  const m = await Message.findOne({ _id: req.params.mid, conn: c._id });
  if (!m || m.unsent) return res.sendStatus(404); // an unsent message cannot get reactions
  const mineNow = m.reactions.find((x) => String(x.by) === String(req.user._id));
  const remove = mineNow?.emoji === emoji; // the same emoji again takes it back
  m.reactions = m.reactions.filter((x) => String(x.by) !== String(req.user._id));
  if (!remove) m.reactions.push({ by: req.user._id, emoji });
  await m.save();
  const d = { conn: String(c._id), id: String(m._id), reactions: m.reactions };
  [c.from, c.to].forEach((u) => emit(u, 'reaction', d));
  res.json(d);
}));

// unsend: only the sender can take a message back. It stays as a "message unsent" line for both people,
// with its text, file, shared post and reactions removed, and both screens update straight away.
router.delete('/:id/messages/:mid', accepted(async (req, res, c) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.mid)) return res.sendStatus(404);
  const m = await Message.findOne({ _id: req.params.mid, conn: c._id });
  if (!m) return res.sendStatus(404);
  if (String(m.from) !== String(req.user._id)) return res.status(403).json({ error: 'You can only unsend your own messages' });
  if (m.call) return res.status(400).json({ error: 'Call history cannot be unsent' });
  if (!m.unsent) {
    await Message.updateOne({ _id: m._id }, {
      $set: { unsent: true, text: '', hasFile: false, reactions: [] },
      $unset: { file: 1, data: 1, share: 1 },
    });
  }
  const d = { conn: String(c._id), id: String(m._id) };
  [c.from, c.to].forEach((u) => emit(u, 'unsend', d));
  changed(c); // the chat list preview changes too
  res.json({ ok: true, ...d });
}));

router.post('/:id/read', accepted(async (req, res, c) => {
  await Message.updateMany({ conn: c._id, from: { $ne: req.user._id }, read: false }, { read: true, delivered: true });
  emit(req.user._id, 'chat:changed');
  emit(other(c, req.user._id), 'seen', { conn: String(c._id) });
  res.json({ ok: true });
}));

module.exports = router;
