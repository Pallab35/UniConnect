const jwt = require('jsonwebtoken');
const { User } = require('../models');

const auth = async (req, res, next) => {
  try {
    const { id } = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET);
    req.user = await User.findById(id);
    if (!req.user) throw 0;
    // any use of the app counts as activity (saved at most every 2 minutes)
    const last = req.user.lastActive ? req.user.lastActive.getTime() : 0;
    if (Date.now() - last > 120000) {
      req.user.lastActive = new Date();
      User.updateOne({ _id: req.user._id }, { lastActive: req.user.lastActive }).catch(() => {});
    }
    next();
  } catch {
    res.status(401).json({ error: 'Please log in' });
  }
};

const role = (...r) => (req, res, next) => (r.includes(req.user.role) ? next() : res.status(403).json({ error: 'Not allowed' }));

const wrap = (f) => (req, res) => f(req, res).catch((e) => res.status(e.code === 11000 ? 409 : 500).json({ error: e.code === 11000 ? 'Username or email already taken' : e.message }));

const token = (u) => jwt.sign({ id: u._id }, process.env.JWT_SECRET, { expiresIn: '7d' });

const clean = (u) => { const o = u.toObject(); delete o.password; delete o.avatar; delete o.cover; return o; };

module.exports = { auth, role, wrap, token, clean };