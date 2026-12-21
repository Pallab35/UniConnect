const express = require('express');
const router = express.Router();
const { Event, Team, User } = require('../models');
const { auth, wrap, clean, role } = require('../middleware/auth');
const { pic, PUB, PHOTO_ERR, sendPic, notify } = require('../utils/helpers');
const { rxEsc } = require('../utils/helpers');

const evSummary = (e, uid) => {
  const o = e.toObject();
  const has = (a) => (a || []).some((i) => String(i) === String(uid));
  const r = {
    ...o,
    goingCount: (o.going || []).length,
    interestedCount: (o.interested || []).length,
    me: has(o.going) ? 'going' : has(o.interested) ? 'interested' : null
  };
  delete r.going;
  delete r.interested;
  delete r.image;
  return r;
};

router.get('/', auth, wrap(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const past = req.query.when === 'past';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const f = { date: past ? { $lt: today } : { $gte: today } };
  if (q) {
    const rx = new RegExp(rxEsc(q), 'i');
    f.$or = [{ title: rx }, { description: rx }, { location: rx }];
  }
  const evs = await Event.find(f).sort(past ? '-date' : 'date').limit(50).populate('createdBy', PUB);
  const counts = await Team.aggregate([
    { $match: { event: { $in: evs.map((e) => e._id) } } },
    { $group: { _id: '$event', n: { $sum: 1 } } }
  ]);
  const tc = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json(evs.map((e) => ({ ...evSummary(e, req.user._id), teamCount: tc[String(e._id)] || 0 })));
}));

router.post('/', auth, wrap(async (req, res) => {
  const b = req.body;
  const title = String(b.title || '').trim();
  const date = new Date(b.date);
  if (!title || isNaN(date)) return res.status(400).json({ error: 'A title and a valid date are required' });
  const img = b.image ? pic(b.image) : null;
  if (b.image && !img) return res.status(400).json({ error: PHOTO_ERR });
  const e = await Event.create({
    title,
    date,
    description: String(b.description || '').trim(),
    location: String(b.location || '').trim(),
    createdBy: req.user._id,
    ...(img && { image: img.buf, imageType: img.type, hasImage: true })
  });
  res.json({ ...evSummary(await Event.findById(e._id).populate('createdBy', PUB), req.user._id), teamCount: 0 });
}));

router.get('/:id/image', sendPic(Event, 'image', 'imageType'));

router.get('/:id', auth, wrap(async (req, res) => {
  const e = await Event.findById(req.params.id).populate('createdBy', PUB);
  if (!e) return res.sendStatus(404);
  const teams = await Team.find({ event: e._id }).sort('createdAt').populate('members', PUB);
  const users = await User.find({ _id: { $in: [...e.going, ...e.interested] } }).select(PUB);
  const byId = Object.fromEntries(users.map((u) => [String(u._id), u.toObject()]));
  const pick = (ids) => ids.map((i) => byId[String(i)]).filter(Boolean);
  res.json({
    event: evSummary(e, req.user._id),
    teams: teams.map((t) => t.toObject()),
    attendees: { going: pick(e.going), interested: pick(e.interested) }
  });
}));

router.post('/:id/rsvp', auth, wrap(async (req, res) => {
  const e = await Event.findById(req.params.id);
  if (!e) return res.sendStatus(404);
  const st = req.body.status;
  const uid = req.user._id;
  e.going.pull(uid);
  e.interested.pull(uid);
  if (st === 'going') e.going.push(uid);
  else if (st === 'interested') e.interested.push(uid);
  await e.save();
  res.json({ goingCount: e.going.length, interestedCount: e.interested.length, me: st === 'going' || st === 'interested' ? st : null });
}));

router.delete('/:id', auth, wrap(async (req, res) => {
  const e = await Event.findById(req.params.id);
  if (!e) return res.sendStatus(404);
  if (String(e.createdBy) !== String(req.user._id) && req.user.role === 'student') return res.status(403).json({ error: 'Not allowed' });
  await Promise.all([e.deleteOne(), Team.deleteMany({ event: e._id })]);
  res.json({ ok: true });
}));

module.exports = router;