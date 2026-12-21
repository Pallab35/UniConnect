// Turn notifications on or off for one device (src/utils/push.js sends them).
const router = require('express').Router();
const PushSub = require('../models/PushSub');
const { auth, wrap } = require('../middleware/auth');
const { publicKey } = require('../utils/push');

// the key the browser needs to subscribe; null means push is not set up on the server
router.get('/key', (req, res) => res.json({ key: publicKey() || null }));

// Only the real push services of Chrome/Android, Firefox, Safari/iPhone and Edge/Windows.
// Without this list, anyone could make the server send requests to any address they like.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
const pushHostOk = (endpoint) => {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
};
const MAX_DEVICES = 10;

router.post('/subscribe', auth, wrap(async (req, res) => {
  const s = req.body.subscription || {};
  const key = (k) => typeof k === 'string' && k.length > 0 && k.length <= 200;
  const ok = typeof s.endpoint === 'string' && s.endpoint.length <= 1000 && pushHostOk(s.endpoint) && s.keys && key(s.keys.p256dh) && key(s.keys.auth);
  if (!ok) return res.status(400).json({ error: 'Invalid subscription' });
  // the same device moves to whoever is logged in on it now
  await PushSub.findOneAndUpdate(
    { endpoint: s.endpoint },
    { user: req.user._id, keys: { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) }, device: String(req.body.device || '').slice(0, 40) },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );
  // at most 10 devices per person: the oldest are dropped
  const extra = await PushSub.find({ user: req.user._id }).sort('-updatedAt').skip(MAX_DEVICES).select('_id');
  if (extra.length) await PushSub.deleteMany({ _id: { $in: extra.map((x) => x._id) } });
  res.json({ ok: true });
}));

router.post('/unsubscribe', auth, wrap(async (req, res) => {
  if (typeof req.body.endpoint !== 'string') return res.status(400).json({ error: 'endpoint required' });
  await PushSub.deleteOne({ endpoint: req.body.endpoint, user: req.user._id });
  res.json({ ok: true });
}));

module.exports = router;
