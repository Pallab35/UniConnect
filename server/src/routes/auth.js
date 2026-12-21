const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const { User } = require('../models');
const { wrap, token, clean, BANNED } = require('../middleware/auth');

const gClient = new OAuth2Client();
const googleId = () => (process.env.GOOGLE_CLIENT_ID || '').trim();
const domains = () => (process.env.GOOGLE_ALLOWED_DOMAINS || '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);

const freeUsername = async (email) => {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20) || 'user';
  let name = base;
  while (await User.exists({ username: name })) name = base + Math.floor(1000 + Math.random() * 9000);
  return name;
};

// Password hashing: bcrypt, 12 rounds (about a quarter second per try, so guessing is slow).
// Older, weaker hashes are upgraded the next time that person logs in.
const ROUNDS = () => Math.min(15, Math.max(4, Number(process.env.BCRYPT_ROUNDS) || 12));
const hash = (pw) => bcrypt.hash(pw, ROUNDS());
// compared against when the account does not exist, so a wrong username takes as long as a wrong password
const DUMMY = bcrypt.hashSync('not-a-real-password', 10);

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const USERNAME = /^[a-z0-9_.]{3,30}$/;
// bcrypt only reads the first 72 bytes of a password
const pwProblem = (pw) =>
  typeof pw !== 'string' || pw.length < 8 ? 'Password must be at least 8 characters'
  : Buffer.byteLength(pw) > 72 ? 'Password can be at most 72 characters'
  : null;
const loginLimit = (req, res, next) => require('../security').limits().login(req, res, () => require('../security').limits().account(req, res, next));
const signupLimit = (req, res, next) => require('../security').limits().signup(req, res, next);

router.post('/register', signupLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  const username = typeof b.username === 'string' ? b.username.trim().toLowerCase() : '';
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (!name || !username || !email || !b.password) return res.status(400).json({ error: 'All fields required; password min 8 chars' });
  if (name.length > 80) return res.status(400).json({ error: 'Name can be at most 80 characters' });
  if (!USERNAME.test(username)) return res.status(400).json({ error: 'Username: 3 to 30 letters, numbers, dots or underscores' });
  if (email.length > 254 || !EMAIL.test(email)) return res.status(400).json({ error: 'Enter a valid email address' });
  const bad = pwProblem(b.password);
  if (bad) return res.status(400).json({ error: bad });
  const u = await User.create({ name, username, email, password: await hash(b.password) });
  res.json({ token: token(u), user: clean(u) });
}));

router.post('/login', loginLimit, wrap(async (req, res) => {
  const login = typeof req.body.login === 'string' ? req.body.login.trim().toLowerCase().slice(0, 254) : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const u = login && (await User.findOne({ $or: [{ email: login }, { username: login }] }));
  const ok = await bcrypt.compare(password, u ? u.password : DUMMY);
  if (!u || !ok || !password) return res.status(401).json({ error: 'Wrong email/username or password' });
  if (u.banned) return res.status(403).json({ error: BANNED, banned: true });
  if (bcrypt.getRounds(u.password) < ROUNDS()) {
    u.password = await hash(password);
    await User.updateOne({ _id: u._id }, { password: u.password });
  }
  res.json({ token: token(u), user: clean(u) });
}));

// The client needs the (public) Google client id to render the sign-in button.
router.get('/config', (req, res) => res.json({ googleClientId: googleId() }));

router.post('/google', loginLimit, wrap(async (req, res) => {
  if (!googleId()) return res.status(503).json({ error: 'Google sign-in is not configured' });
  let p;
  try {
    const t = await gClient.verifyIdToken({ idToken: String(req.body.credential || ''), audience: googleId() });
    p = t.getPayload();
  } catch {
    return res.status(401).json({ error: 'Google sign-in failed. Please try again.' });
  }
  if (!p || !p.email || !p.email_verified) return res.status(401).json({ error: 'Your Google email is not verified' });
  const email = p.email.toLowerCase();
  const allowed = domains();
  if (allowed.length && !allowed.some((d) => email.endsWith('@' + d))) {
    return res.status(403).json({ error: 'Please use your university Google account (@' + allowed.join(', @') + ')' });
  }

  let u = await User.findOne({ googleId: p.sub });
  if (!u) {
    u = await User.findOne({ email }).select('+googleId');
    if (u && u.googleId && u.googleId !== p.sub) return res.status(409).json({ error: 'This email is linked to another Google account' });
    if (u) {
      u.googleId = p.sub; // existing email/password account: link it
      await u.save();
    } else {
      u = await User.create({
        name: p.name || email.split('@')[0],
        username: await freeUsername(email),
        email,
        googleId: p.sub,
        password: await hash(crypto.randomBytes(32).toString('hex')) // unusable; they sign in with Google
      });
    }
  }
  if (u.banned) return res.status(403).json({ error: BANNED, banned: true });
  res.json({ token: token(u), user: clean(u) });
}));

// "Log out everywhere": every login token made before now stops working, on every device.
router.post('/logout-all', require('../middleware/auth').auth, wrap(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenV: 1 } });
  require('../socket').kick(req.user._id);
  res.json({ ok: true });
}));

router.get('/me', require('../middleware/auth').auth, (req, res) => res.json(clean(req.user)));

module.exports = router;