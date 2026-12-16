const express = require('express');
const router = express.Router();
const { Notification } = require('../models');
const { auth, wrap, clean } = require('../middleware/auth');

router.get('/', auth, wrap(async (req, res) => {
  const { unread, limit } = req.query;
  const q = { user: req.user._id };
  if (unread === 'true') q.read = false;
  const items = await Notification.find(q).sort({ createdAt: -1 }).limit(Number(limit) || 50).populate('from', 'name username hasAvatar avatarV');
  res.json(items);
}));

router.post('/read', auth, wrap(async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'ids array required' });
  await Notification.updateMany({ _id: { $in: ids }, user: req.user._id }, { $set: { read: true } });
  res.json({ ok: true });
}));

router.delete('/:id', auth, wrap(async (req, res) => {
  await Notification.deleteOne({ _id: req.params.id, user: req.user._id });
  res.json({ ok: true });
}));

module.exports = router;