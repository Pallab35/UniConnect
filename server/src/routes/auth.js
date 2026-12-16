const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { User } = require('../models');
const { wrap, token, clean } = require('../middleware/auth');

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

router.get('/me', require('../middleware/auth').auth, (req, res) => res.json(clean(req.user)));

module.exports = router;