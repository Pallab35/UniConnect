const express = require('express');
const router = express.Router();
const { Post, Comment, User, Team, Notification } = require('../models');
const { auth, wrap, clean, role } = require('../middleware/auth');
const { PUB, pic, notify } = require('../utils/helpers');
const { screen } = require('../utils/screen');
const { getStatus, MATCH_AT } = require('../utils/ai');
const { remove: removeVideo } = require('../utils/video');

// Moderator queue: reported posts plus anything the AI check held back.
const AUTHOR = 'name username hasAvatar avatarV';
const staff = [auth, role('moderator', 'admin')];

// reported, hidden, or matched by the AI check (spam/inappropriate with at least 50% confidence)
const IN_QUEUE = () => ({ $or: [{ 'reports.0': { $exists: true } }, { flagged: true }, { aiVerdict: { $in: ['spam', 'inappropriate'] }, aiScore: { $gte: MATCH_AT } }] });

router.get('/mod/reports', ...staff, wrap(async (req, res) => {
  const [posts, comments] = await Promise.all([
    Post.find(IN_QUEUE()).populate('author', AUTHOR)
      .populate({ path: 'repostOf', select: 'text hasImage hasVideo author', populate: { path: 'author', select: AUTHOR } })
      .sort('-updatedAt').limit(100),
    Comment.find(IN_QUEUE()).populate('author', AUTHOR).sort('-updatedAt').limit(100)
  ]);
  const tag = (kind) => (d) => ({ ...d.toObject(), kind });
  res.json([...posts.map(tag('post')), ...comments.map(tag('comment'))].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)));
}));

// Is Gemini working? Shown at the top of the review queue.
router.get('/mod/ai-status', ...staff, (req, res) => res.json(getStatus()));

// "Check with AI" button: runs the AI check again on one post or comment.
router.post('/mod/:kind/:id/ai-check', ...staff, wrap(async (req, res) => {
  const Model = req.params.kind === 'posts' ? Post : req.params.kind === 'comments' ? Comment : null;
  if (!Model) return res.sendStatus(404);
  const d = await Model.findById(req.params.id).select('+image');
  if (!d) return res.sendStatus(404);
  const r = await screen(Model, d, Model === Post);
  if (!r) return res.status(500).json({ error: 'AI check failed' });
  res.json({ ...r, ai: getStatus() });
}));

// flagged: true removes (hides) it; false approves it and clears its reports.
// Either way it counts as reviewed until someone reports it again.
const setFlag = (Model, clearReports) => wrap(async (req, res) => {
  const set = req.body.flagged
    ? { flagged: true, reviewed: true }
    : { flagged: false, reviewed: true, autoFlagged: false, flagReason: '', flagScore: 0, flagBy: '', ...(clearReports && { reports: [] }) };
  const d = await Model.findByIdAndUpdate(req.params.id, { $set: set });
  if (!d) return res.sendStatus(404);
  // tell the author what the moderator decided (only when it changes something)
  const was = d.reviewed ? (d.flagged ? 'removed' : 'approved') : null;
  const now = req.body.flagged ? 'removed' : 'approved';
  if (d.author && was !== now) {
    const isPost = Model.modelName === 'Post';
    await notify(d.author, req.user._id, now === 'removed' ? 'modremove' : 'modapprove', isPost ? d._id : d.post, { onComment: !isPost });
  }
  res.json({ ok: true });
});
router.post('/mod/posts/:id/flag', ...staff, setFlag(Post, true));
router.post('/mod/comments/:id/flag', ...staff, setFlag(Comment, false));

router.post('/reports/post/:id', auth, wrap(async (req, res) => {
  const { reason } = req.body;
  const p = await Post.findById(req.params.id);
  if (!p) return res.sendStatus(404);
  if (!p.reports) p.reports = [];
  p.reports.push({ by: req.user._id, reason: String(reason || '').slice(0, 200), at: new Date() });
  p.reviewed = false;
  await p.save();
  if (!p.aiAt) screen(Post, p, false); // reported but never checked: ask the AI too
  if (req.user.role !== 'admin' && p.author) {
    await notify(p.author, req.user._id, 'report', p._id);
  }
  res.json({ ok: true });
}));

router.post('/reports/comment/:id', auth, wrap(async (req, res) => {
  const { reason } = req.body;
  const c = await Comment.findById(req.params.id);
  if (!c) return res.sendStatus(404);
  if (!c.reports) c.reports = [];
  c.reports.push({ by: req.user._id, reason: String(reason || '').slice(0, 200), at: new Date() });
  c.reviewed = false;
  await c.save();
  if (!c.aiAt) screen(Comment, c, false);
  if (req.user.role !== 'admin' && c.author) {
    await notify(c.author, req.user._id, 'report', c._id);
  }
  res.json({ ok: true });
}));

router.get('/admin/reports', auth, role('admin'), wrap(async (req, res) => {
  const posts = await Post.find({ 'reports.0': { $exists: true } }).populate('author', 'name username hasAvatar avatarV').populate('reports.by', 'name username').sort({ 'reports.0.at': -1 }).limit(100);
  const comments = await Comment.find({ 'reports.0': { $exists: true } }).populate('author', 'name username hasAvatar avatarV').populate('reports.by', 'name username').sort({ 'reports.0.at': -1 }).limit(100);
  res.json({ posts, comments });
}));

router.post('/admin/posts/:id/hide', auth, role('admin'), wrap(async (req, res) => {
  const p = await Post.findByIdAndUpdate(req.params.id, { hidden: true }, { new: true });
  if (!p) return res.sendStatus(404);
  await Notification.deleteMany({ post: p._id });
  res.json(p);
}));

router.post('/admin/comments/:id/hide', auth, role('admin'), wrap(async (req, res) => {
  const c = await Comment.findByIdAndUpdate(req.params.id, { hidden: true }, { new: true });
  if (!c) return res.sendStatus(404);
  await Notification.deleteMany({ comment: c._id });
  res.json(c);
}));

router.delete('/admin/posts/:id', auth, role('admin'), wrap(async (req, res) => {
  const p = await Post.findByIdAndDelete(req.params.id).select('+video');
  if (!p) return res.sendStatus(404);
  if (p.video) await removeVideo(p.video);
  await Comment.deleteMany({ post: p._id });
  await Notification.deleteMany({ post: p._id });
  res.json({ ok: true });
}));

router.post('/admin/users/:id/ban', auth, role('admin'), wrap(async (req, res) => {
  const { reason, expires } = req.body;
  const u = await User.findByIdAndUpdate(req.params.id, { banned: true, banReason: reason, banExpires: expires ? new Date(expires) : null }, { new: true }).select(PUB);
  if (!u) return res.sendStatus(404);
  res.json(u);
}));

router.post('/admin/users/:id/unban', auth, role('admin'), wrap(async (req, res) => {
  const u = await User.findByIdAndUpdate(req.params.id, { $unset: { banned: 1, banReason: 1, banExpires: 1 } }, { new: true }).select(PUB);
  if (!u) return res.sendStatus(404);
  res.json(u);
}));

module.exports = router;