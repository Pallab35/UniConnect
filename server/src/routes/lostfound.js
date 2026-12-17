const express = require('express');
const router = express.Router();
const { LostItem, LostComment } = require('../models');
const { auth, wrap } = require('../middleware/auth');
const { pic, PUB, PHOTO_ERR, sendPic, notify } = require('../utils/helpers');
const { score, MIN_MATCH } = require('../utils/match');

const same = (a, b) => String(a?._id || a) === String(b);
const staff = (u) => u.role !== 'student';

// Claim messages can hold contact details, so only the reporter sees them.
const out = (item, uid, mine = []) => {
  const o = item.toObject();
  delete o.image;
  const own = same(o.reporter, uid);
  const claimed = (o.claims || []).some((c) => same(c.by, uid));
  o.claims = own ? o.claims : [];
  const best = own || o.status !== 'open' ? 0 : Math.max(0, ...mine.map((m) => score(m, o)));
  return { ...o, mine: own, claimed, match: best >= MIN_MATCH ? best : 0 };
};

const find = (q) => LostItem.find(q).sort('-createdAt').limit(200).populate('reporter', PUB).populate('claims.by', PUB);

router.get('/', auth, wrap(async (req, res) => {
  const uid = req.user._id;
  const [items, mine] = await Promise.all([
    find({}),
    LostItem.find({ reporter: uid, status: 'open' }),
  ]);
  const counts = await LostComment.aggregate([
    { $match: { item: { $in: items.map((i) => i._id) } } },
    { $group: { _id: '$item', n: { $sum: 1 } } },
  ]);
  const n = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json(items.map((i) => ({ ...out(i, uid, mine), commentCount: n[String(i._id)] || 0 })));
}));

router.post('/', auth, wrap(async (req, res) => {
  const b = req.body;
  const title = String(b.title || '').trim();
  const location = String(b.location || '').trim();
  const date = new Date(b.date);
  if (!['lost', 'found'].includes(b.type) || !LostItem.CATEGORIES.includes(b.category) || !title || !location || isNaN(date))
    return res.status(400).json({ error: 'Item name, category, location and date are required' });
  if (date > Date.now() + 5 * 60000) return res.status(400).json({ error: 'The date cannot be in the future' });
  const img = b.image ? pic(b.image) : null;
  if (b.image && !img) return res.status(400).json({ error: PHOTO_ERR });
  const item = await LostItem.create({
    type: b.type,
    category: b.category,
    title,
    location,
    date,
    description: String(b.description || '').trim(),
    reporter: req.user._id,
    ...(img && { image: img.buf, imageType: img.type, hasImage: true }),
  });
  res.json({ id: item._id });
}));

router.get('/:id/image', sendPic(LostItem, 'image', 'imageType'));

router.post('/:id/claim', auth, wrap(async (req, res) => {
  const item = await LostItem.findById(req.params.id);
  if (!item) return res.sendStatus(404);
  const message = String(req.body.message || '').trim().slice(0, 300);
  if (same(item.reporter, req.user._id) || item.status !== 'open') return res.status(400).json({ error: 'You cannot respond to this report' });
  if (!message) return res.status(400).json({ error: 'Write a short message' });
  if (item.claims.some((c) => same(c.by, req.user._id))) return res.status(409).json({ error: 'You already responded' });
  item.claims.push({ by: req.user._id, message });
  await item.save();
  await notify(item.reporter, req.user._id, 'claim', undefined, { item: item._id });
  res.json({ ok: true });
}));

router.post('/:id/returned', auth, wrap(async (req, res) => {
  const item = await LostItem.findById(req.params.id);
  if (!item) return res.sendStatus(404);
  if (!same(item.reporter, req.user._id) && !staff(req.user)) return res.status(403).json({ error: 'Not allowed' });
  item.status = 'returned';
  await item.save();
  res.json({ ok: true });
}));

router.delete('/:id', auth, wrap(async (req, res) => {
  const item = await LostItem.findById(req.params.id);
  if (!item) return res.sendStatus(404);
  if (!same(item.reporter, req.user._id) && !staff(req.user)) return res.status(403).json({ error: 'Not allowed' });
  await Promise.all([item.deleteOne(), LostComment.deleteMany({ item: item._id })]);
  res.json({ ok: true });
}));

// Public comments, one level of replies, and emoji reactions.
router.get('/:id/comments', auth, wrap(async (req, res) => {
  res.json(await LostComment.find({ item: req.params.id }).sort('createdAt').populate('author', PUB));
}));

router.post('/:id/comments', auth, wrap(async (req, res) => {
  const item = await LostItem.findById(req.params.id);
  if (!item) return res.sendStatus(404);
  const text = String(req.body.text || '').trim().slice(0, 500);
  if (!text) return res.status(400).json({ error: 'Write a comment first' });
  let parent = null;
  if (req.body.parent) {
    parent = await LostComment.findById(req.body.parent);
    if (!parent || !same(parent.item, item._id)) return res.status(400).json({ error: 'That comment no longer exists' });
  }
  // A reply to a reply stays in the same thread.
  const c = await LostComment.create({ item: item._id, author: req.user._id, text, parent: parent ? parent.parent || parent._id : null });
  if (parent) await notify(parent.author, req.user._id, 'itemreply', undefined, { item: item._id });
  if (!parent || !same(parent.author, item.reporter)) await notify(item.reporter, req.user._id, 'itemcomment', undefined, { item: item._id });
  res.json({ id: c._id });
}));

router.post('/comments/:cid/react', auth, wrap(async (req, res) => {
  const { emoji } = req.body;
  if (!LostComment.EMOJIS.includes(emoji)) return res.status(400).json({ error: 'Unknown reaction' });
  const c = await LostComment.findById(req.params.cid);
  if (!c) return res.sendStatus(404);
  const mine = c.reactions.find((x) => same(x.by, req.user._id));
  const remove = mine?.emoji === emoji;
  c.reactions = c.reactions.filter((x) => !same(x.by, req.user._id));
  if (!remove) c.reactions.push({ by: req.user._id, emoji });
  await c.save();
  if (!remove && !mine) await notify(c.author, req.user._id, 'itemreact', undefined, { item: c.item });
  res.json({ ok: true });
}));

router.delete('/comments/:cid', auth, wrap(async (req, res) => {
  const c = await LostComment.findById(req.params.cid);
  if (!c) return res.sendStatus(404);
  if (!same(c.author, req.user._id) && !staff(req.user)) return res.status(403).json({ error: 'Not allowed' });
  await LostComment.deleteMany({ $or: [{ _id: c._id }, { parent: c._id }] });
  res.json({ ok: true });
}));

module.exports = router;
