const express = require('express');
const router = express.Router();
const { Notification } = require('../models');
const { auth, wrap, clean } = require('../middleware/auth');

router.get('/', auth, wrap(async (req, res) => {
  const { unread, limit } = req.query;
  const q = { user: req.user._id };
  if (unread === 'true') q.read = false;
  const items = await Notification.find(q).sort({ createdAt: -1 }).limit(Math.min(100, Math.max(1, Number(limit) || 50))).populate('from', 'name username hasAvatar avatarV')
    .populate('post', 'text hasImage hasVideo')
    .populate('item', 'title type')
    .populate('help', 'title course')
    .populate('invite', 'role status')
    .lean();
  // keep the plain ids the client navigates with, plus a short preview to show
  items.forEach((n) => {
    const snip = n.post?.text || (n.post?.hasVideo ? 'Video post' : n.post?.hasImage ? 'Photo post' : '') || n.item?.title || n.help?.title || '';
    n.preview = snip.length > 90 ? snip.slice(0, 90) + '…' : snip;
    if (n.invite) {
      n.inviteRole = n.invite.role;
      if (n.invite.status && n.invite.status !== 'pending') n.answered = n.invite.status;
    }
    ['post', 'item', 'help', 'invite'].forEach((k) => { if (n[k] && n[k]._id) n[k] = n[k]._id; });
  });
  res.json(items);
}));

router.post('/read', auth, wrap(async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'ids array required' });
  const valid = ids.map(String).filter((i) => /^[a-f0-9]{24}$/i.test(i)).slice(0, 500);
  await Notification.updateMany({ _id: { $in: valid }, user: req.user._id }, { $set: { read: true } });
  res.json({ ok: true });
}));

router.delete('/:id', auth, wrap(async (req, res) => {
  await Notification.deleteOne({ _id: req.params.id, user: req.user._id });
  res.json({ ok: true });
}));

module.exports = router;