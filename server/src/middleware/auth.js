const jwt = require('jsonwebtoken');
const { User } = require('../models');

// Login tokens: signed with JWT_SECRET (HS256 only, so a token cannot pick a weaker method),
// last 7 days, and carry the account's token version. Raising the version (ban, "log out
// everywhere") makes every older token stop working at once.
const SIGN = { algorithm: 'HS256', expiresIn: '7d' };
const VERIFY = { algorithms: ['HS256'] };

// Reads a login token: returns { id, v } or null. Other signed keys (like the call "Decline" key) are refused.
const readToken = (t) => {
  try {
    const p = jwt.verify(String(t || ''), process.env.JWT_SECRET, VERIFY);
    if (!p || typeof p.id !== 'string' || !/^[a-f0-9]{24}$/i.test(p.id) || p.typ) return null;
    return { id: p.id, v: Number(p.v) || 0 };
  } catch {
    return null;
  }
};

const BANNED = 'Your account has been suspended. Contact the UniConnect team if you think this is a mistake.';

// Loads the logged-in person for a token, or explains why not: { user } or { status, error }.
const userFor = async (t) => {
  const p = readToken(t);
  if (!p) return { status: 401, error: 'Please log in' };
  const user = await User.findById(p.id);
  if (!user) return { status: 401, error: 'Please log in' };
  if (user.banned) return { status: 403, error: BANNED, banned: true }; // first, so the app can say why
  if ((user.tokenV || 0) !== p.v) return { status: 401, error: 'Please log in' };
  return { user };
};

const auth = async (req, res, next) => {
  let r;
  try {
    r = await userFor((req.headers.authorization || '').replace(/^Bearer /, ''));
  } catch {
    r = { status: 401, error: 'Please log in' };
  }
  if (!r.user) return res.status(r.status).json({ error: r.error, ...(r.banned && { banned: true }) });
  req.user = r.user;
  // any use of the app counts as activity (saved at most every 2 minutes)
  const last = req.user.lastActive ? req.user.lastActive.getTime() : 0;
  if (Date.now() - last > 120000) {
    req.user.lastActive = new Date();
    User.updateOne({ _id: req.user._id }, { lastActive: req.user.lastActive }).catch(() => {});
  }
  next();
};

const role = (...r) => (req, res, next) => (r.includes(req.user.role) ? next() : res.status(403).json({ error: 'Not allowed' }));

// Runs an async route. Database errors are never sent to the browser as they are.
const wrap = (f) => (req, res) => f(req, res).catch((e) => {
  if (res.headersSent) return res.end();
  if (e && e.code === 11000) return res.status(409).json({ error: 'Username or email already taken' });
  if (e && e.name === 'CastError') return res.status(404).json({ error: 'Not found' }); // a malformed id
  if (e && e.name === 'ValidationError') {
    const first = Object.values(e.errors || {})[0];
    const tooLong = first && first.kind === 'maxlength';
    return res.status(400).json({ error: tooLong ? 'That text is too long' : 'Some of the details are not valid' });
  }
  console.error('[Error]', req.method, String(req.originalUrl || '').split('?')[0], e && e.stack ? e.stack : e);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const token = (u) => jwt.sign({ id: String(u._id), v: u.tokenV || 0 }, process.env.JWT_SECRET, SIGN);

// What a person may see about their own account: never the password hash, photo bytes or private keys.
const clean = (u) => {
  const o = u.toObject ? u.toObject() : { ...u };
  for (const k of ['password', 'avatar', 'cover', 'googleId', 'tokenV', '__v']) delete o[k];
  return o;
};

module.exports = { auth, role, wrap, token, clean, readToken, userFor, BANNED };
