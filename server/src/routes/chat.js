const router = require('express').Router();
const Connection = require('../models/Connection');
const Message = require('../models/Message');
const { User } = require('../models');
const { auth, wrap } = require('../middleware/auth');
const { PUB } = require('../utils/helpers');
const { emit, isOnline } = require('../socket');

router.use(auth);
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
  const list = await Connection.find({ $or: [{ from: uid }, { to: uid }] }).populate('from to', PUB);
  const out = await Promise.all(list.filter((c) => c.from && c.to).map(async (c) => {
    const [last, unread] = await Promise.all([
      Message.findOne({ conn: c._id }).sort('-createdAt'),
      Message.countDocuments({ conn: c._id, from: { $ne: uid }, read: false }),
    ]);
    return { _id: c._id, status: c.status, incoming: String(c.to._id) === String(uid), user: other(c, uid), online: isOnline(other(c, uid)._id), last, unread, at: last?.createdAt || c.updatedAt };
  }));
  res.json(out.sort((a, b) => b.at - a.at));
}));

router.post('/request/:userId', wrap(async (req, res) => {
  const me = String(req.user._id);
  const them = req.params.userId;
  if (them === me || !(await User.exists({ _id: them }))) return res.status(400).json({ error: 'Invalid user' });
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
  if (!text) return res.status(400).json({ error: 'Write a message first' });
  const to = other(c, req.user._id);
  const msg = await Message.create({ conn: c._id, from: req.user._id, text, delivered: isOnline(to) });
  [c.from, c.to].forEach((u) => emit(u, 'message', msg));
  res.json(msg);
}));

router.post('/:id/read', accepted(async (req, res, c) => {
  await Message.updateMany({ conn: c._id, from: { $ne: req.user._id }, read: false }, { read: true, delivered: true });
  emit(req.user._id, 'chat:changed');
  emit(other(c, req.user._id), 'seen', { conn: String(c._id) });
  res.json({ ok: true });
}));

module.exports = router;
