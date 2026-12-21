const express = require('express');
const router = express.Router();
const { Post, Comment } = require('../models');
const { auth, wrap, clean } = require('../middleware/auth');
const { pic, PUB, PHOTO_ERR, notify, pop, sendPic, shownTo, noHiddenOriginals } = require('../utils/helpers');
const { screen } = require('../utils/screen');
const { rank } = require('../utils/rank');

// Adds commentCount, repostCount and "reposted" to each post. Two database queries for the
// whole list (it used to be two queries per post, so a feed of 50 posts made 100 queries).
const withCounts = async (list, meId) => {
  const single = !Array.isArray(list);
  const arr = (single ? [list] : list).map((p) => (p.toObject ? p.toObject() : p));
  const originalOf = (o) => (o.repostOf && typeof o.repostOf === 'object' ? o.repostOf._id : o._id);
  const [comments, reposts] = arr.length ? await Promise.all([
    Comment.aggregate([{ $match: { post: { $in: arr.map((o) => o._id) }, flagged: { $ne: true } } }, { $group: { _id: '$post', n: { $sum: 1 } } }]),
    Post.aggregate([{ $match: { repostOf: { $in: arr.map(originalOf) } } }, { $group: { _id: '$repostOf', n: { $sum: 1 } } }]),
  ]) : [[], []];
  const count = (rows) => new Map(rows.map((r) => [String(r._id), r.n]));
  const commentsBy = count(comments);
  const repostsBy = count(reposts);
  const out = arr.map((o) => {
    const isRepost = o.repostOf && typeof o.repostOf === 'object';
    const originalRepostedBy = isRepost ? (o.repostOf.repostedBy || []) : (o.repostedBy || []);
    const reposted = isRepost ? String(o.author) === String(meId) : originalRepostedBy.some((b) => String(b) === String(meId));
    return {
      ...o,
      commentCount: commentsBy.get(String(o._id)) || 0,
      repostCount: repostsBy.get(String(originalOf(o))) || 0,
      reposted
    };
  });
  return single ? out[0] : out;
};

router.get('/feed', auth, wrap(async (req, res) => {
  const me = req.user;
  const follow = [...me.following, me._id];
  const visible = shownTo(me._id); // you still see your own posts held by the AI check, but not removed ones
  const since = new Date(Date.now() - 14 * 864e5);
  const [network, discover, liked] = await Promise.all([
    pop(Post.find({ ...visible, author: { $in: follow } }).select('-reports').sort('-createdAt').limit(100)).lean(),
    pop(Post.find({ flagged: { $ne: true }, author: { $nin: follow }, createdAt: { $gte: since } }).select('-reports').sort('-createdAt').limit(100)).lean(),
    Post.find({ likes: me._id }).sort('-updatedAt').limit(40).select('topics').lean()
  ]);
  const ranked = rank(noHiddenOriginals([...network, ...discover]), me, liked);
  const out = await withCounts(ranked.map((r) => r.p), me._id);
  out.forEach((o, i) => { o.why = ranked[i].why; });
  res.json(out);
}));

router.post('/', auth, wrap(async (req, res) => {
  const text = (req.body.text || '').trim();
  const img = req.body.image ? pic(req.body.image) : null;
  if (req.body.image && !img) return res.status(400).json({ error: PHOTO_ERR });
  if (!text && !img) return res.status(400).json({ error: 'Write something or add a photo' });
  const p = await Post.create({ author: req.user._id, text, ...(img && { image: img.buf, imageType: img.type, hasImage: true }) });
  screen(Post, p, true);
  res.json(await withCounts(await pop(Post.findById(p._id))));
}));

// one post, for opening it from a notification
router.get('/:id', auth, wrap(async (req, res) => {
  const p = await pop(Post.findById(req.params.id));
  const mine = p && String(p.author && p.author._id) === String(req.user._id);
  const staff = req.user.role !== 'student';
  // removed by a moderator: gone for everyone but staff; held by AI: visible to its author and staff
  if (!p || (p.flagged && !staff && !(mine && !p.reviewed))) return res.sendStatus(404);
  res.json(await withCounts(p, req.user._id));
}));

router.get('/:id/image', sendPic(Post, 'image', 'imageType', true)); // a post's photo never changes

router.delete('/:id', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id);
  if (!p) return res.sendStatus(404);
  if (String(p.author) !== String(req.user._id) && req.user.role === 'student') return res.status(403).json({ error: 'Not allowed' });
  await Promise.all([p.deleteOne(), Comment.deleteMany({ post: p._id })]);
  res.json({ ok: true });
}));

router.post('/:id/react', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id);
  if (!p) return res.sendStatus(404);
  const on = p.likes.some((i) => String(i) === String(req.user._id));
  on ? p.likes.pull(req.user._id) : (p.likes.push(req.user._id), await notify(p.author, req.user._id, 'like', p._id));
  await p.save();
  res.json({ likes: p.likes.length, liked: !on });
}));

router.post('/:id/repost', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id);
  if (!p) return res.sendStatus(404);
  const on = p.repostedBy && p.repostedBy.some((b) => String(b) === String(req.user._id));
  if (on) {
    p.repostedBy.pull(req.user._id);
    await Post.deleteMany({ repostOf: p._id, author: req.user._id });
  } else {
    p.repostedBy.push(req.user._id);
    await Post.create({ author: req.user._id, repostOf: p._id, text: '' });
    await notify(p.author, req.user._id, 'repost', p._id);
  }
  await p.save();
  res.json({ repostCount: p.repostedBy.length, reposted: !on });
}));

router.get('/:id/comments', auth, wrap(async (req, res) => {
  const f = { post: req.params.id, ...shownTo(req.user._id) };
  res.json(await Comment.find(f).sort('createdAt').populate('author', PUB));
}));

router.post('/:id/comments', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id);
  const text = String(req.body.text || '').trim().slice(0, 500);
  if (!p || !text) return res.status(400).json({ error: 'Invalid comment' });
  let parent = null;
  if (req.body.parent) {
    parent = await Comment.findById(req.body.parent);
    if (!parent || String(parent.post) !== String(p._id)) return res.status(400).json({ error: 'That comment no longer exists' });
  }
  // A reply to a reply stays in the same thread.
  const c = await Comment.create({ post: p._id, author: req.user._id, text, parent: parent ? parent.parent || parent._id : null });
  screen(Comment, c, false);
  if (parent) await notify(parent.author, req.user._id, 'reply', p._id);
  if (!parent || String(parent.author) !== String(p.author)) await notify(p.author, req.user._id, 'comment', p._id);
  res.json({ id: c._id });
}));

router.post('/comments/:cid/react', auth, wrap(async (req, res) => {
  const { emoji } = req.body;
  if (!['👍', '❤️', '🙏', '😮'].includes(emoji)) return res.status(400).json({ error: 'Unknown reaction' });
  const c = await Comment.findById(req.params.cid);
  if (!c) return res.sendStatus(404);
  const mine = c.reactions.find((x) => String(x.by) === String(req.user._id));
  const remove = mine?.emoji === emoji;
  c.reactions = c.reactions.filter((x) => String(x.by) !== String(req.user._id));
  if (!remove) c.reactions.push({ by: req.user._id, emoji });
  await c.save();
  if (!remove && !mine) await notify(c.author, req.user._id, 'commentreact', c.post);
  res.json({ ok: true });
}));

router.delete('/comments/:cid', auth, wrap(async (req, res) => {
  const c = await Comment.findById(req.params.cid);
  if (!c) return res.sendStatus(404);
  if (String(c.author) !== String(req.user._id) && req.user.role === 'student') return res.status(403).json({ error: 'Not allowed' });
  await Comment.deleteMany({ $or: [{ _id: c._id }, { parent: c._id }] });
  res.json({ ok: true });
}));

router.post('/:id/report', auth, wrap(async (req, res) => {
  const p = await Post.findByIdAndUpdate(req.params.id, { $push: { reports: { by: req.user._id, reason: req.body.reason || '' } }, $set: { reviewed: false } });
  if (p && !p.aiAt) screen(Post, p, false); // reported but never checked: ask the AI too
  res.json({ ok: true });
}));

module.exports = router;
module.exports.withCounts = withCounts;
module.exports.pop = pop;