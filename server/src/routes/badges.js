// Counts of new things from other people since you last opened each section.
const express = require('express');
const router = express.Router();
const { User, Post, Event, LostItem, HelpRequest } = require('../models');
const { auth, wrap } = require('../middleware/auth');

const SECTIONS = ['feed', 'events', 'lost', 'help'];

router.get('/', auth, wrap(async (req, res) => {
  const uid = req.user._id;
  const seen = req.user.seen || {};

  // First visit: start counting from now, so old content is not shown as new.
  const first = SECTIONS.filter((s) => !seen[s]);
  if (first.length) await User.updateOne({ _id: uid }, Object.fromEntries(first.map((s) => ['seen.' + s, new Date()])));

  // Newer than your last visit and not yours.
  const fresh = (s, owner) => ({ createdAt: { $gt: seen[s] }, [owner]: { $ne: uid } });
  const count = async (s, run) => (seen[s] ? run() : 0);

  // Same rule as the feed: people you follow, or everyone while that list is still quiet.
  const posts = async () => {
    const ids = [...req.user.following, uid];
    const followed = (await Post.countDocuments({ author: { $in: ids }, flagged: false })) > 3;
    return Post.countDocuments({
      createdAt: { $gt: seen.feed },
      author: followed ? { $in: req.user.following } : { $ne: uid },
      flagged: false,
    });
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [feed, events, lost, help] = await Promise.all([
    count('feed', posts),
    count('events', () => Event.countDocuments({ ...fresh('events', 'createdBy'), date: { $gte: today } })),
    count('lost', () => LostItem.countDocuments({ ...fresh('lost', 'reporter'), status: 'open' })),
    count('help', () => HelpRequest.countDocuments(fresh('help', 'author'))),
  ]);
  res.json({ feed, events, lost, help });
}));

router.post('/:section', auth, wrap(async (req, res) => {
  const s = req.params.section;
  if (!SECTIONS.includes(s)) return res.status(400).json({ error: 'Unknown section' });
  await User.updateOne({ _id: req.user._id }, { ['seen.' + s]: new Date() });
  res.json({ ok: true });
}));

module.exports = router;
