const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { auth } = require('../middleware/auth');
const { decline, iceServers } = require('../calls');

// the servers the browsers use to find a way to connect to each other
router.get('/ice', auth, (req, res) => res.json({ iceServers: iceServers() }));

// "Decline" pressed on the incoming-call notification (the app may be closed,
// so it sends the key that came with the notification instead of a login)
router.post('/:id/decline', (req, res) => {
  try {
    const k = jwt.verify(String(req.body.key || ''), process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (k.typ !== 'decline' || k.call !== req.params.id) throw 0;
    res.json({ ok: decline(req.params.id, k.u) });
  } catch {
    res.status(401).json({ error: 'This call can no longer be declined' });
  }
});

module.exports = router;
