const express = require('express');
const router = express.Router();
const { Team, User, Event } = require('../models');
const { auth, wrap, clean, role } = require('../middleware/auth');
const { PUB, rxEsc } = require('../utils/helpers');

const teamOut = async (id) => (await Team.findById(id).populate('members', PUB)).toObject();

// the teams I am in
router.get('/teams', auth, wrap(async (req, res) => {
  const teams = await Team.find({ members: req.user._id }).populate('event', 'title date location').populate('members', PUB).sort({ createdAt: -1 });
  res.json(teams);
}));

router.post('/events/:id/teams', auth, wrap(async (req, res) => {
  const e = await Event.findById(req.params.id);
  if (!e) return res.status(404).json({ error: 'This event no longer exists' });
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Give your team a name' });
  if (await Team.findOne({ event: e._id, members: req.user._id })) return res.status(409).json({ error: 'You are already in a team for this event' });
  const skills = (Array.isArray(req.body.skillsNeeded) ? req.body.skillsNeeded : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 10);
  const t = await Team.create({ name: name.slice(0, 60), event: e._id, members: [req.user._id], skillsNeeded: skills });
  res.json(await teamOut(t._id));
}));

router.post('/teams/:id/join', auth, wrap(async (req, res) => {
  const t = await Team.findById(req.params.id);
  if (!t) return res.status(404).json({ error: 'This team no longer exists' });
  if (await Team.findOne({ event: t.event, members: req.user._id })) return res.status(409).json({ error: 'You are already in a team for this event' });
  t.members.push(req.user._id);
  await t.save();
  res.json(await teamOut(t._id));
}));

router.post('/teams/:id/leave', auth, wrap(async (req, res) => {
  const t = await Team.findById(req.params.id);
  if (!t) return res.status(404).json({ error: 'This team no longer exists' });
  t.members.pull(req.user._id);
  if (!t.members.length) {
    await t.deleteOne();
    return res.json({ deleted: true });
  }
  await t.save();
  res.json(await teamOut(t._id));
}));

router.delete('/teams/:id', auth, wrap(async (req, res) => {
  const t = await Team.findById(req.params.id);
  if (!t) return res.status(404).json({ error: 'This team no longer exists' });
  if (String(t.members[0]) !== String(req.user._id) && req.user.role === 'student') return res.status(403).json({ error: 'Only the team leader can delete the team' });
  await t.deleteOne();
  res.json({ ok: true });
}));

router.get('/teams/:id/suggestions', auth, wrap(async (req, res) => {
  const t = await Team.findById(req.params.id);
  if (!t) return res.status(404).json({ error: 'This team no longer exists' });
  if (!t.skillsNeeded.length) return res.json([]);
  const rxs = t.skillsNeeded.map((x) => new RegExp('^' + rxEsc(x) + '$', 'i'));
  const users = await User.find({ _id: { $nin: t.members }, skills: { $in: rxs } }).select('name username skills openToCollab hasAvatar avatarV').limit(20);
  res.json(users.map((u) => ({
    ...u.toObject(),
    matches: u.skills.filter((k) => rxs.some((r) => r.test(k)))
  })).sort((a, b) => b.matches.length - a.matches.length || Number(b.openToCollab) - Number(a.openToCollab)).slice(0, 8));
}));

module.exports = router;