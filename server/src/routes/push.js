// Turn notifications on or off for one device (src/utils/push.js sends them).
const router = require('express').Router();
const PushSub = require('../models/PushSub');
const { auth, wrap } = require('../middleware/auth');
const { publicKey } = require('../utils/push');

// the key the browser needs to subscribe; null means push is not set up on the server
router.get('/key', (req, res) => res.json({ key: publicKey() || null }));

router.post('/subscribe', auth, wrap(async (req, res) => {
  const s = req.body.subscription || {};
  const ok = typeof s.endpoint === 'string' && /^https:\/\//.test(s.endpoint) && s.keys && s.keys.p256dh && s.keys.auth;
  if (!ok) return res.status(400).json({ error: 'Invalid subscription' });
  // the same device moves to whoever is logged in on it now
  await PushSub.findOneAndUpdate(
    { endpoint: s.endpoint },
    { user: req.user._id, keys: { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) }, device: String(req.body.device || '').slice(0, 40) },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.json({ ok: true });
}));

router.post('/unsubscribe', auth, wrap(async (req, res) => {
  if (typeof req.body.endpoint !== 'string') return res.status(400).json({ error: 'endpoint required' });
  await PushSub.deleteOne({ endpoint: req.body.endpoint, user: req.user._id });
  res.json({ ok: true });
}));

module.exports = router;
