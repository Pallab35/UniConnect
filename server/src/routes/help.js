const express = require('express');
const router = express.Router();
const { HelpRequest, HelpAnswer } = require('../models');
const { auth, wrap } = require('../middleware/auth');
const { PUB, notify } = require('../utils/helpers');

const same = (a, b) => String(a?._id || a) === String(b);
const staff = (u) => u.role !== 'student';
const WEEK = 7 * 86400000;

// Everything the page needs: questions, this week's top helpers and your own numbers.
router.get('/', auth, wrap(async (req, res) => {
  const uid = req.user._id;
  const list = await HelpRequest.find({}).sort('-createdAt').limit(200).populate('author', PUB);
  const answers = await HelpAnswer.find({ request: { $in: list.map((r) => r._id) }, parent: null }).populate('author', PUB);
  const byId = new Map(answers.map((a) => [String(a._id), a]));
  const helpers = new Map();
  let accepted = 0;

  const items = list.map((r) => {
    const mine = answers.filter((a) => same(a.request, r._id));
    const best = r.accepted && byId.get(String(r.accepted));
    if (best?.author) {
      if (same(best.author, uid)) accepted++;
      if (Date.now() - r.acceptedAt <= WEEK) {
        const key = String(best.author._id);
        const h = helpers.get(key) || { user: best.author, count: 0 };
        h.count++;
        helpers.set(key, h);
      }
    }
    return {
      ...r.toObject(),
      answerCount: mine.length,
      answeredByMe: mine.some((a) => same(a.author, uid)),
      best: best ? { name: best.author?.name, text: best.text } : null,
    };
  });

  res.json({
    items,
    top: [...helpers.values()].sort((a, b) => b.count - a.count).slice(0, 3),
    stats: {
      given: answers.filter((a) => same(a.author, uid)).length,
      accepted,
      open: items.filter((r) => !r.accepted && same(r.author, uid)).length,
    },
  });
}));

router.post('/', auth, wrap(async (req, res) => {
  const b = req.body;
  const title = String(b.title || '').trim();
  const course = String(b.course || '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!title || !course || course.length > 20 || !HelpRequest.URGENCY.includes(b.urgency))
    return res.status(400).json({ error: 'A question, course code and urgency are required' });
  const r = await HelpRequest.create({ title, course, urgency: b.urgency, details: String(b.details || '').trim(), author: req.user._id });
  res.json({ id: r._id });
}));

router.delete('/:id', auth, wrap(async (req, res) => {
  const r = await HelpRequest.findById(req.params.id);
  if (!r) return res.sendStatus(404);
  if (!same(r.author, req.user._id) && !staff(req.user)) return res.status(403).json({ error: 'Not allowed' });
  await Promise.all([r.deleteOne(), HelpAnswer.deleteMany({ request: r._id })]);
  res.json({ ok: true });
}));

router.get('/:id/answers', auth, wrap(async (req, res) => {
  res.json(await HelpAnswer.find({ request: req.params.id }).sort('createdAt').populate('author', PUB));
}));

router.post('/:id/answers', auth, wrap(async (req, res) => {
  const r = await HelpRequest.findById(req.params.id);
  if (!r) return res.sendStatus(404);
  const text = String(req.body.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Write an answer first' });
  let parent = null;
  if (req.body.parent) {
    parent = await HelpAnswer.findById(req.body.parent);
    if (!parent || !same(parent.request, r._id)) return res.status(400).json({ error: 'That answer no longer exists' });
  }
  const a = await HelpAnswer.create({ request: r._id, author: req.user._id, text, parent: parent ? parent.parent || parent._id : null });
  if (parent) await notify(parent.author, req.user._id, 'helpreply', undefined, { help: r._id });
  if (!parent || !same(parent.author, r.author)) await notify(r.author, req.user._id, 'helpanswer', undefined, { help: r._id });
  res.json({ id: a._id });
}));

// The asker picks the best answer. Sending the same answer again undoes it.
router.post('/:id/accept', auth, wrap(async (req, res) => {
  const r = await HelpRequest.findById(req.params.id);
  if (!r) return res.sendStatus(404);
  if (!same(r.author, req.user._id)) return res.status(403).json({ error: 'Only the asker can accept an answer' });
  const a = await HelpAnswer.findById(req.body.answer);
  if (!a || !same(a.request, r._id) || a.parent) return res.status(400).json({ error: 'Pick an answer to this question' });
  if (same(a.author, req.user._id)) return res.status(400).json({ error: 'You cannot accept your own answer' });
  const undo = same(r.accepted, a._id);
  r.accepted = undo ? null : a._id;
  r.acceptedAt = undo ? undefined : new Date();
  await r.save();
  if (!undo) await notify(a.author, req.user._id, 'helpaccept', undefined, { help: r._id });
  res.json({ ok: true });
}));

router.post('/answers/:aid/react', auth, wrap(async (req, res) => {
  const { emoji } = req.body;
  if (!HelpAnswer.EMOJIS.includes(emoji)) return res.status(400).json({ error: 'Unknown reaction' });
  const a = await HelpAnswer.findById(req.params.aid);
  if (!a) return res.sendStatus(404);
  const mine = a.reactions.find((x) => same(x.by, req.user._id));
  const remove = mine?.emoji === emoji;
  a.reactions = a.reactions.filter((x) => !same(x.by, req.user._id));
  if (!remove) a.reactions.push({ by: req.user._id, emoji });
  await a.save();
  if (!remove && !mine) await notify(a.author, req.user._id, 'helpreact', undefined, { help: a.request });
  res.json({ ok: true });
}));

router.delete('/answers/:aid', auth, wrap(async (req, res) => {
  const a = await HelpAnswer.findById(req.params.aid);
  if (!a) return res.sendStatus(404);
  if (!same(a.author, req.user._id) && !staff(req.user)) return res.status(403).json({ error: 'Not allowed' });
  await HelpRequest.updateOne({ _id: a.request, accepted: a._id }, { accepted: null, $unset: { acceptedAt: 1 } });
  await HelpAnswer.deleteMany({ $or: [{ _id: a._id }, { parent: a._id }] });
  res.json({ ok: true });
}));

module.exports = router;
