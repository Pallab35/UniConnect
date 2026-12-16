const express = require('express');
const router = express.Router();
const { Post, Comment } = require('../models');
const { auth, wrap, clean } = require('../middleware/auth');
const { pic, PHOTO_ERR, notify, pop, sendPic } = require('../utils/helpers');

const withCounts = async (list, meId) => {
  const single = !Array.isArray(list);
  const arr = single ? [list] : list;
  const out = await Promise.all(arr.map(async (p) => {
    const o = p.toObject();
    const isRepost = o.repostOf && typeof o.repostOf === 'object';
    const originalId = isRepost ? o.repostOf._id : o._id;
    const originalRepostedBy = isRepost ? (o.repostOf.repostedBy || []) : (o.repostedBy || []);
    const reposted = isRepost ? String(o.author) === String(meId) : originalRepostedBy.some((b) => String(b) === String(meId));
    return {
      ...o,
      commentCount: await Comment.countDocuments({ post: o._id }),
      repostCount: await Post.countDocuments({ repostOf: originalId }),
      reposted
    };
  }));
  return single ? out[0] : out;
};

router.get('/feed', auth, wrap(async (req, res) => {
  const ids = [...req.user.following, req.user._id];
  const mine = await pop(Post.find({ author: { $in: ids }, flagged: false }).sort('-createdAt').limit(50));
  const reposts = await pop(Post.find({ repostOf: { $in: ids }, flagged: false }).sort('-createdAt').limit(50));
  const posts = mine.length > 3 ? [...mine, ...reposts] : await pop(Post.find({ flagged: false }).sort('-createdAt').limit(50));
  res.json(await withCounts(posts, req.user._id));
}));

router.post('/', auth, wrap(async (req, res) => {
  const text = (req.body.text || '').trim();
  const img = req.body.image ? pic(req.body.image) : null;
  if (req.body.image && !img) return res.status(400).json({ error: PHOTO_ERR });
  if (!text && !img) return res.status(400).json({ error: 'Write something or add a photo' });
  const p = await Post.create({ author: req.user._id, text, ...(img && { image: img.buf, imageType: img.type, hasImage: true }) });
  res.json(await withCounts(await pop(Post.findById(p._id))));
}));

router.get('/:id/image', sendPic(Post, 'image', 'imageType'));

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

router.get('/:id/comments', auth, wrap(async (req, res) => res.json(await Comment.find({ post: req.params.id }).sort('createdAt').populate('author', 'name username'))));

router.post('/:id/comments', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id);
  if (!p || !req.body.text?.trim()) return res.status(400).json({ error: 'Invalid comment' });
  const c = await Comment.create({ post: p._id, author: req.user._id, text: req.body.text.trim() });
  await notify(p.author, req.user._id, 'comment', p._id);
  res.json(await c.populate('author', 'name username'));
}));

router.post('/:id/report', auth, wrap(async (req, res) => {
  await Post.findByIdAndUpdate(req.params.id, { $push: { reports: { by: req.user._id, reason: req.body.reason || '' } } });
  res.json({ ok: true });
}));

module.exports = router;
module.exports.withCounts = withCounts;
module.exports.pop = pop;