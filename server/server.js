require('dotenv').config();
const express = require('express'), cors = require('cors'), mongoose = require('mongoose');
const bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
const { User, Post, Comment, Notification, Event, Team } = require('./models');
const app = express(); app.use(cors()); app.use(express.json({ limit: '4mb' }));
const wrap = (f) => (req, res) => f(req, res).catch((e) => res.status(e.code === 11000 ? 409 : 500).json({ error: e.code === 11000 ? 'Username or email already taken' : e.message }));
const token = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const clean = (u) => { const o = u.toObject(); delete o.password; delete o.avatar; delete o.cover; return o; };

const auth = async (req, res, next) => {
  try {
    const { id } = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET);
    req.user = await User.findById(id); if (!req.user) throw 0; next();
  } catch { res.status(401).json({ error: 'Please log in' }); }
};
const role = (...r) => (req, res, next) => (r.includes(req.user.role) ? next() : res.status(403).json({ error: 'Not allowed' }));
const notify = (user, from, type, post) => String(user) !== String(from) && Notification.create({ user, from, type, post });

const pic = (s) => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(s || '');
  if (!m) return null; const buf = Buffer.from(m[2], 'base64');
  return buf.length > 1.5 * 1024 * 1024 ? null : { buf, type: m[1] };
};
const rxEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PUB = 'name username hasAvatar avatarV';
const PHOTO_ERR = 'Photo must be a JPEG, PNG or WebP under 1.5 MB';
const sendPic = (Model, f, t) => wrap(async (req, res) => {
  const d = await Model.findById(req.params.id).select(`+${f} ${t}`);
  if (!d || !d[f] || !d[f].length) return res.sendStatus(404);
  res.set({ 'Content-Type': d[t], 'Cache-Control': 'public, max-age=86400' }).send(d[f]);
});

// Auth
app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, username, email, password } = req.body;
  if (!name || !username || !email || !password || password.length < 6) return res.status(400).json({ error: 'All fields required; password min 6 chars' });
  const u = await User.create({ name, username, email, password: await bcrypt.hash(password, 10) });
  res.json({ token: token(u), user: clean(u) });
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  const { login, password } = req.body; const l = (login || '').toLowerCase();
  const u = await User.findOne({ $or: [{ email: l }, { username: l }] });
  if (!u || !(await bcrypt.compare(password || '', u.password))) return res.status(401).json({ error: 'Wrong email/username or password' });
  res.json({ token: token(u), user: clean(u) });
}));
app.get('/api/me', auth, (req, res) => res.json(clean(req.user)));

// Users
app.get('/api/search/users', auth, wrap(async (req, res) => {
  const q = (req.query.q || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!q) return res.json([]);
  const rx = new RegExp(q, 'i');
  res.json(await User.find({ $or: [{ name: rx }, { username: rx }] }).select('name username department').limit(10));
}));
app.get('/api/posts/:id/image', sendPic(Post, 'image', 'imageType'));
app.get('/api/users/:id/avatar', sendPic(User, 'avatar', 'avatarType'));
app.get('/api/users/:id/cover', sendPic(User, 'cover', 'coverType'));
app.get('/api/users/:username', auth, wrap(async (req, res) => {
  const u = await User.findOne({ username: req.params.username.toLowerCase() }).select('-password -email');
  if (!u) return res.status(404).json({ error: 'User not found' });
  res.json({ user: u, posts: await withCounts(await Post.find({ author: u._id }).sort('-createdAt').populate('author', 'name username')) });
}));
app.patch('/api/me', auth, wrap(async (req, res) => {
  const b = req.body, arr = (a) => (Array.isArray(a) ? a.map((x) => String(x).trim()).filter(Boolean).slice(0, 12) : undefined);
  for (const k of ['name', 'bio', 'department', 'location', 'education']) if (typeof b[k] === 'string' && (k !== 'name' || b[k].trim())) req.user[k] = b[k].trim();
  if (arr(b.skills)) req.user.skills = arr(b.skills);
  if (arr(b.interests)) req.user.interests = arr(b.interests);
  if (typeof b.openToCollab === 'boolean') req.user.openToCollab = b.openToCollab;
  for (const [k, flag] of [['avatar', 'hasAvatar'], ['cover', 'hasCover']]) {
    if (b[k] === null) { req.user[k] = undefined; req.user[k + 'Type'] = ''; req.user[flag] = false; req.user[k + 'V'] = (req.user[k + 'V'] || 0) + 1; }
    else if (typeof b[k] === 'string') {
      const p = pic(b[k]); if (!p) return res.status(400).json({ error: PHOTO_ERR });
      req.user[k] = p.buf; req.user[k + 'Type'] = p.type; req.user[flag] = true; req.user[k + 'V'] = (req.user[k + 'V'] || 0) + 1;
    }
  }
  await req.user.save(); res.json(clean(req.user));
}));
app.post('/api/users/:id/follow', auth, wrap(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target || String(target._id) === String(req.user._id)) return res.status(400).json({ error: 'Invalid user' });
  const on = req.user.following.some((i) => String(i) === String(target._id));
  if (on) { req.user.following.pull(target._id); target.followers.pull(req.user._id); }
  else { req.user.following.push(target._id); target.followers.push(req.user._id); await notify(target._id, req.user._id, 'follow'); }
  await Promise.all([req.user.save(), target.save()]); res.json({ following: !on });
}));

// Posts
const pop = (q) => q.populate('author', 'name username hasAvatar avatarV').populate({
  path: 'repostOf',
  select: 'text hasImage image imageType author createdAt',
  populate: { path: 'author', select: 'name username hasAvatar avatarV' }
});
const withCounts = async (list, meId) => {
  const single = !Array.isArray(list), arr = single ? [list] : list;
  const out = await Promise.all(arr.map(async (p) => {
    const o = p.toObject();
    const isRepost = o.repostOf && typeof o.repostOf === 'object';
    const originalId = isRepost ? o.repostOf._id : o._id;
    const originalRepostedBy = isRepost ? (o.repostOf.repostedBy || []) : (o.repostedBy || []);
    // For repost posts, the "reposted" flag means the current user is the author of this repost
    const reposted = isRepost ? String(o.author) === String(meId) : originalRepostedBy.some((b) => String(b) === String(meId));
    return { ...o,
      commentCount: await Comment.countDocuments({ post: o._id }),
      repostCount: await Post.countDocuments({ repostOf: originalId }),
      reposted };
  }));
  return single ? out[0] : out;
};
app.get('/api/posts/feed', auth, wrap(async (req, res) => {
  const ids = [...req.user.following, req.user._id];
  const mine = await pop(Post.find({ author: { $in: ids }, flagged: false }).sort('-createdAt').limit(50));
  const reposts = await pop(Post.find({ repostOf: { $in: ids }, flagged: false }).sort('-createdAt').limit(50));
  const posts = mine.length > 3 ? [...mine, ...reposts] : await pop(Post.find({ flagged: false }).sort('-createdAt').limit(50));
  res.json(await withCounts(posts, req.user._id));
}));
app.post('/api/posts', auth, wrap(async (req, res) => {
  const text = (req.body.text || '').trim(), img = req.body.image ? pic(req.body.image) : null;
  if (req.body.image && !img) return res.status(400).json({ error: PHOTO_ERR });
  if (!text && !img) return res.status(400).json({ error: 'Write something or add a photo' });
  const p = await Post.create({ author: req.user._id, text, ...(img && { image: img.buf, imageType: img.type, hasImage: true }) });
  res.json(await withCounts(await pop(Post.findById(p._id))));
}));
app.delete('/api/posts/:id', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id); if (!p) return res.sendStatus(404);
  if (String(p.author) !== String(req.user._id) && req.user.role === 'student') return res.status(403).json({ error: 'Not allowed' });
  await Promise.all([p.deleteOne(), Comment.deleteMany({ post: p._id })]); res.json({ ok: true });
}));
app.post('/api/posts/:id/react', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id); if (!p) return res.sendStatus(404);
  const on = p.likes.some((i) => String(i) === String(req.user._id));
  on ? p.likes.pull(req.user._id) : (p.likes.push(req.user._id), await notify(p.author, req.user._id, 'like', p._id));
  await p.save(); res.json({ likes: p.likes.length, liked: !on });
}));
app.post('/api/posts/:id/repost', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id); if (!p) return res.sendStatus(404);
  const on = p.repostedBy && p.repostedBy.some((b) => String(b) === String(req.user._id));
  if (on) { p.repostedBy.pull(req.user._id); await Post.deleteMany({ repostOf: p._id, author: req.user._id }); }
  else {
    p.repostedBy.push(req.user._id);
    await Post.create({ author: req.user._id, repostOf: p._id, text: '' });
    await notify(p.author, req.user._id, 'repost', p._id);
  }
  await p.save(); res.json({ repostCount: p.repostedBy.length, reposted: !on });
}));
app.get('/api/posts/:id/comments', auth, wrap(async (req, res) => res.json(await Comment.find({ post: req.params.id }).sort('createdAt').populate('author', 'name username'))));
app.post('/api/posts/:id/comments', auth, wrap(async (req, res) => {
  const p = await Post.findById(req.params.id); if (!p || !req.body.text?.trim()) return res.status(400).json({ error: 'Invalid comment' });
  const c = await Comment.create({ post: p._id, author: req.user._id, text: req.body.text.trim() });
  await notify(p.author, req.user._id, 'comment', p._id); res.json(await c.populate('author', 'name username'));
}));
app.post('/api/posts/:id/report', auth, wrap(async (req, res) => {
  await Post.findByIdAndUpdate(req.params.id, { $push: { reports: { by: req.user._id, reason: req.body.reason || '' } } }); res.json({ ok: true });
}));

// Events and teams
const evSummary = (e, uid) => {
  const o = e.toObject(), has = (a) => (a || []).some((i) => String(i) === String(uid));
  const r = { ...o, goingCount: (o.going || []).length, interestedCount: (o.interested || []).length, me: has(o.going) ? 'going' : has(o.interested) ? 'interested' : null };
  delete r.going; delete r.interested; delete r.image; return r;
};
app.get('/api/events', auth, wrap(async (req, res) => {
  const q = (req.query.q || '').trim(), past = req.query.when === 'past';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const f = { date: past ? { $lt: today } : { $gte: today } };
  if (q) { const rx = new RegExp(rxEsc(q), 'i'); f.$or = [{ title: rx }, { description: rx }, { location: rx }]; }
  const evs = await Event.find(f).sort(past ? '-date' : 'date').limit(50).populate('createdBy', PUB);
  const counts = await Team.aggregate([{ $match: { event: { $in: evs.map((e) => e._id) } } }, { $group: { _id: '$event', n: { $sum: 1 } } }]);
  const tc = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json(evs.map((e) => ({ ...evSummary(e, req.user._id), teamCount: tc[String(e._id)] || 0 })));
}));
app.post('/api/events', auth, wrap(async (req, res) => {
  const b = req.body, title = (b.title || '').trim(), date = new Date(b.date);
  if (!title || isNaN(date)) return res.status(400).json({ error: 'A title and a valid date are required' });
  const img = b.image ? pic(b.image) : null;
  if (b.image && !img) return res.status(400).json({ error: PHOTO_ERR });
  const e = await Event.create({ title, date, description: (b.description || '').trim(), location: (b.location || '').trim(), createdBy: req.user._id, ...(img && { image: img.buf, imageType: img.type, hasImage: true }) });
  res.json({ ...evSummary(await Event.findById(e._id).populate('createdBy', PUB), req.user._id), teamCount: 0 });
}));
app.get('/api/events/:id/image', sendPic(Event, 'image', 'imageType'));
app.get('/api/events/:id', auth, wrap(async (req, res) => {
  const e = await Event.findById(req.params.id).populate('createdBy', PUB);
  if (!e) return res.sendStatus(404);
  const teams = await Team.find({ event: e._id }).sort('createdAt').populate('members', PUB);
  res.json({ event: evSummary(e, req.user._id), teams: teams.map((t) => t.toObject()) });
}));
app.post('/api/events/:id/rsvp', auth, wrap(async (req, res) => {
  const e = await Event.findById(req.params.id); if (!e) return res.sendStatus(404);
  const st = req.body.status, uid = req.user._id;
  e.going.pull(uid); e.interested.pull(uid);
  if (st === 'going') e.going.push(uid); else if (st === 'interested') e.interested.push(uid);
  await e.save();
  res.json({ goingCount: e.going.length, interestedCount: e.interested.length, me: st === 'going' || st === 'interested' ? st : null });
}));
app.delete('/api/events/:id', auth, wrap(async (req, res) => {
  const e = await Event.findById(req.params.id); if (!e) return res.sendStatus(404);
  if (String(e.createdBy) !== String(req.user._id) && req.user.role === 'student') return res.status(403).json({ error: 'Not allowed' });
  await Promise.all([e.deleteOne(), Team.deleteMany({ event: e._id })]); res.json({ ok: true });
}));
const teamOut = async (id) => (await Team.findById(id).populate('members', PUB)).toObject();
app.post('/api/events/:id/teams', auth, wrap(async (req, res) => {
  const e = await Event.findById(req.params.id); if (!e) return res.sendStatus(404);
  const name = (req.body.name || '').trim(); if (!name) return res.status(400).json({ error: 'Give your team a name' });
  if (await Team.findOne({ event: e._id, members: req.user._id })) return res.status(409).json({ error: 'You are already in a team for this event' });
  const skills = (Array.isArray(req.body.skillsNeeded) ? req.body.skillsNeeded : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 10);
  const t = await Team.create({ name: name.slice(0, 60), event: e._id, members: [req.user._id], skillsNeeded: skills });
  res.json(await teamOut(t._id));
}));
app.post('/api/teams/:id/join', auth, wrap(async (req, res) => {
  const t = await Team.findById(req.params.id); if (!t) return res.sendStatus(404);
  if (await Team.findOne({ event: t.event, members: req.user._id })) return res.status(409).json({ error: 'You are already in a team for this event' });
  t.members.push(req.user._id); await t.save(); res.json(await teamOut(t._id));
}));
app.post('/api/teams/:id/leave', auth, wrap(async (req, res) => {
  const t = await Team.findById(req.params.id); if (!t) return res.sendStatus(404);
  t.members.pull(req.user._id);
  if (!t.members.length) { await t.deleteOne(); return res.json({ deleted: true }); }
  await t.save(); res.json(await teamOut(t._id));
}));
app.delete('/api/teams/:id', auth, wrap(async (req, res) => {
  const t = await Team.findById(req.params.id); if (!t) return res.sendStatus(404);
  if (String(t.members[0]) !== String(req.user._id) && req.user.role === 'student') return res.status(403).json({ error: 'Only the team leader can delete the team' });
  await t.deleteOne(); res.json({ ok: true });
}));
app.get('/api/teams/:id/suggestions', auth, wrap(async (req, res) => {
  const t = await Team.findById(req.params.id); if (!t) return res.sendStatus(404);
  if (!t.skillsNeeded.length) return res.json([]);
  const rxs = t.skillsNeeded.map((x) => new RegExp('^' + rxEsc(x) + '$', 'i'));
  const users = await User.find({ _id: { $nin: t.members }, skills: { $in: rxs } }).select('name username skills openToCollab hasAvatar avatarV').limit(20);
  res.json(users.map((u) => ({ ...u.toObject(), matches: u.skills.filter((k) => rxs.some((r) => r.test(k))) }))
    .sort((a, b) => b.matches.length - a.matches.length || Number(b.openToCollab) - Number(a.openToCollab)).slice(0, 8));
}));

// Notifications
app.get('/api/notifications', auth, wrap(async (req, res) => res.json(await Notification.find({ user: req.user._id }).sort('-createdAt').limit(50).populate('from', 'name username'))));
app.post('/api/notifications/read', auth, wrap(async (req, res) => { await Notification.updateMany({ user: req.user._id }, { read: true }); res.json({ ok: true }); }));

// Moderation & admin
app.get('/api/mod/reports', auth, role('moderator', 'admin'), wrap(async (req, res) => res.json(await pop(Post.find({ 'reports.0': { $exists: true } }).sort('-updatedAt')))));
app.post('/api/mod/posts/:id/flag', auth, role('moderator', 'admin'), wrap(async (req, res) => { const p = await Post.findByIdAndUpdate(req.params.id, { flagged: !!req.body.flagged, ...(!req.body.flagged && { reports: [] }) }, { new: true }); res.json(p); }));
app.get('/api/admin/stats', auth, role('admin'), wrap(async (req, res) => res.json({ users: await User.countDocuments(), posts: await Post.countDocuments(), comments: await Comment.countDocuments(), flagged: await Post.countDocuments({ flagged: true }) })));
app.patch('/api/admin/users/:id/role', auth, role('admin'), wrap(async (req, res) => res.json(clean(await User.findByIdAndUpdate(req.params.id, { role: req.body.role }, { new: true })))));

mongoose.connect(process.env.MONGO_URI).then(() => app.listen(process.env.PORT || 5000, () => console.log('API running'))).catch((e) => { console.error(e.message); process.exit(1); });
