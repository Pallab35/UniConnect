const express = require('express');
const router = express.Router();
const { User, Post, Comment, Event, LostItem, HelpRequest, RoleInvite, Notification } = require('../models');
const { auth, wrap, role, clean } = require('../middleware/auth');
const { rxEsc, notify } = require('../utils/helpers');

const admin = [auth, role('admin')];
const CARD = 'name username role department hasAvatar avatarV banned';
const WEEK = 7 * 86400000;

// Counts for the admin panel's user stats section.
router.get('/admin/stats', ...admin, wrap(async (req, res) => {
  const week = new Date(Date.now() - WEEK);
  const pendingQ = { $or: [{ 'reports.0': { $exists: true } }, { flagged: true }], reviewed: { $ne: true } };
  const [roles, newThisWeek, openToCollab, posts, comments, events, lost, help, pendingPosts, pendingComments, invites, recent] = await Promise.all([
    User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
    User.countDocuments({ createdAt: { $gte: week } }),
    User.countDocuments({ openToCollab: true }),
    Post.countDocuments(),
    Comment.countDocuments(),
    Event.countDocuments(),
    LostItem.countDocuments(),
    HelpRequest.countDocuments(),
    Post.countDocuments(pendingQ),
    Comment.countDocuments(pendingQ),
    RoleInvite.countDocuments({ status: 'pending' }),
    User.find().select(CARD + ' createdAt').sort('-createdAt').limit(6)
  ]);
  const byRole = { student: 0, moderator: 0, admin: 0 };
  roles.forEach((r) => { byRole[r._id || 'student'] = r.n; });
  res.json({
    users: { total: Object.values(byRole).reduce((a, b) => a + b, 0), ...byRole, newThisWeek, openToCollab },
    content: { posts, comments, events, lost, help },
    pendingReview: pendingPosts + pendingComments,
    pendingInvites: invites,
    recent
  });
}));

// Find people to invite.
router.get('/admin/users', ...admin, wrap(async (req, res) => {
  // With no search text, list the newest students so there is always someone to invite.
  // ?role=student|moderator|admin|all narrows the list (default: students).
  const q = String(req.query.q || '').trim();
  const r = String(req.query.role || '');
  const find = {};
  if (['moderator', 'admin'].includes(r)) find.role = r;
  else if (r !== 'all') find.role = { $nin: ['admin', 'moderator'] };
  if (q) {
    const rx = new RegExp(rxEsc(q), 'i');
    find.$or = [{ name: rx }, { username: rx }, { email: rx }, { department: rx }];
    if (!r) delete find.role; // a plain search looks through everyone
  }
  res.json(await User.find(find).select(CARD + ' createdAt').sort('-createdAt').limit(30));
}));

router.get('/admin/invites', ...admin, wrap(async (req, res) => {
  res.json(await RoleInvite.find().populate('to', CARD).populate('from', 'name username').sort('-createdAt').limit(50));
}));

router.post('/admin/invites', ...admin, wrap(async (req, res) => {
  const r = req.body.role === 'moderator' ? 'moderator' : 'admin';
  const u = await User.findById(String(req.body.userId || '')).catch(() => null);
  if (!u) return res.status(404).json({ error: 'User not found' });
  if (u.banned) return res.status(400).json({ error: `${u.name} is suspended` });
  if (u.role === r) return res.status(400).json({ error: `${u.name} is already ${r === 'admin' ? 'an admin' : 'a moderator'}` });
  if (await RoleInvite.exists({ to: u._id, status: 'pending' })) {
    return res.status(409).json({ error: `${u.name} already has a pending invitation` });
  }
  const inv = await RoleInvite.create({ from: req.user._id, to: u._id, role: r });
  await notify(u._id, req.user._id, 'roleinvite', undefined, { invite: inv._id });
  res.json(await inv.populate('to', CARD));
}));

router.delete('/admin/invites/:id', ...admin, wrap(async (req, res) => {
  const inv = await RoleInvite.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { status: 'cancelled' });
  if (!inv) return res.status(404).json({ error: 'No pending invitation found' });
  await Notification.deleteMany({ invite: inv._id, type: 'roleinvite' });
  res.json({ ok: true });
}));

// Take a staff role away (back to student). Roles are removed right away, no acceptance needed.
router.post('/admin/users/:id/remove-role', ...admin, wrap(async (req, res) => {
  const u = await User.findById(req.params.id).catch(() => null);
  if (!u) return res.status(404).json({ error: 'User not found' });
  if (String(u._id) === String(req.user._id)) return res.status(400).json({ error: "You can't remove your own admin role" });
  if (!['admin', 'moderator'].includes(u.role)) return res.status(400).json({ error: `${u.name} is already a student` });
  const was = u.role;
  u.role = 'student';
  await u.save();
  require('../socket').emit(u._id, 'me', {});
  require('../socket').setStaff(u._id, false); // stops getting the review queue's live updates
  await RoleInvite.updateMany({ to: u._id, status: 'pending' }, { status: 'cancelled' });
  await notify(u._id, req.user._id, 'roleremoved', undefined, { onComment: was === 'moderator' });
  res.json({ ok: true, user: { _id: u._id, role: u.role } });
}));

// Suspend an account: they are logged out everywhere right away, cannot log in again,
// cannot be messaged and get no notifications until an admin lifts it. Staff must lose their role first.
router.post('/admin/users/:id/ban', ...admin, wrap(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found' });
  if (String(u._id) === String(req.user._id)) return res.status(400).json({ error: "You can't suspend yourself" });
  if (u.role !== 'student') return res.status(400).json({ error: `Remove ${u.name}'s ${u.role} role first` });
  u.banned = true;
  u.bannedAt = new Date();
  u.banReason = String(req.body.reason || '').trim().slice(0, 300);
  u.tokenV = (u.tokenV || 0) + 1; // every login token they have stops working
  await u.save();
  require('../socket').kick(u._id);
  await require('../models/PushSub').deleteMany({ user: u._id });
  res.json({ ok: true, user: { _id: u._id, banned: true } });
}));

router.post('/admin/users/:id/unban', ...admin, wrap(async (req, res) => {
  const u = await User.findByIdAndUpdate(req.params.id, { banned: false, $unset: { bannedAt: 1 }, banReason: '' }, { returnDocument: 'after' });
  if (!u) return res.status(404).json({ error: 'User not found' });
  res.json({ ok: true, user: { _id: u._id, banned: false } });
}));

// The invited user's side.
router.get('/invites/mine', auth, wrap(async (req, res) => {
  res.json(await RoleInvite.find({ to: req.user._id, status: 'pending' }).populate('from', 'name username hasAvatar avatarV').sort('-createdAt'));
}));

router.post('/invites/:id/:answer(accept|reject)', auth, wrap(async (req, res) => {
  const inv = await RoleInvite.findOne({ _id: req.params.id, to: req.user._id }).catch(() => null);
  if (!inv) return res.status(404).json({ error: 'Invitation not found' });
  if (inv.status !== 'pending') return res.status(400).json({ error: `This invitation was already ${inv.status}` });
  const yes = req.params.answer === 'accept';
  inv.status = yes ? 'accepted' : 'rejected';
  await inv.save();
  // never demote an admin who accepts a moderator invitation
  if (yes && !(req.user.role === 'admin' && inv.role === 'moderator')) {
    req.user.role = inv.role;
    await req.user.save();
    require('../socket').emit(req.user._id, 'me', {});
    require('../socket').setStaff(req.user._id, true);
  }
  await Notification.updateMany({ invite: inv._id, user: req.user._id }, { read: true });
  await notify(inv.from, req.user._id, yes ? 'roleaccept' : 'rolereject', undefined, { invite: inv._id });
  res.json({ invite: inv, me: clean(req.user) });
}));

module.exports = router;
