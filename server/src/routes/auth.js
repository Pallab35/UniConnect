const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const { User } = require('../models');
const { wrap, token, clean } = require('../middleware/auth');

const gClient = new OAuth2Client();
const googleId = () => (process.env.GOOGLE_CLIENT_ID || '').trim();
const domains = () => (process.env.GOOGLE_ALLOWED_DOMAINS || '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);

const freeUsername = async (email) => {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20) || 'user';
  let name = base;
  while (await User.exists({ username: name })) name = base + Math.floor(1000 + Math.random() * 9000);
  return name;
};

router.post('/register', wrap(async (req, res) => {
  const { name, username, email, password } = req.body;
  if (!name || !username || !email || !password || password.length < 6) return res.status(400).json({ error: 'All fields required; password min 6 chars' });
  const u = await User.create({ name, username, email, password: await bcrypt.hash(password, 10) });
  res.json({ token: token(u), user: clean(u) });
}));

router.post('/login', wrap(async (req, res) => {
  const { login, password } = req.body;
  const l = (login || '').toLowerCase();
  const u = await User.findOne({ $or: [{ email: l }, { username: l }] });
  if (!u || !(await bcrypt.compare(password || '', u.password))) return res.status(401).json({ error: 'Wrong email/username or password' });
  res.json({ token: token(u), user: clean(u) });
}));

// The client needs the (public) Google client id to render the sign-in button.
router.get('/config', (req, res) => res.json({ googleClientId: googleId() }));

router.post('/google', wrap(async (req, res) => {
  if (!googleId()) return res.status(503).json({ error: 'Google sign-in is not configured' });
  let p;
  try {
    const t = await gClient.verifyIdToken({ idToken: req.body.credential || '', audience: googleId() });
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
        password: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10) // unusable; they sign in with Google
      });
    }
  }
  res.json({ token: token(u), user: clean(u) });
}));

router.get('/me', require('../middleware/auth').auth, (req, res) => res.json(clean(req.user)));

module.exports = router;