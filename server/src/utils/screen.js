// AI screening for posts and comments. Runs in the background after something is saved
// (or reported, or a moderator asks for a re-check). Every result is stored on the item:
//   aiVerdict/aiScore/aiReason/aiBy  -> shown in the review queue
//   score >= MATCH_AT (0.5)          -> listed in the queue as "AI matched"
//   score >= FLAG_AT  (0.7)          -> also hidden from the feed until a moderator decides
const { analyze, status, FLAG_AT, MATCH_AT } = require('./ai');
const { ruleCheck } = require('./rules');

async function screen(Model, doc, withTopics) {
  try {
    const isPost = Model.modelName === 'Post';
    let image = null;
    if (isPost && doc.hasImage) {
      const d = doc.image && doc.image.length ? doc : await Model.findById(doc._id).select('+image imageType');
      if (d && d.image) image = { buf: d.image, type: d.imageType };
    }
    const ai = await analyze(doc.text, image);
    const a = ai || ruleCheck(doc.text) || { verdict: 'ok', confidence: 0, reason: '', topics: [] };
    const by = ai ? 'gemini' : 'rules';
    const set = { aiVerdict: a.verdict, aiScore: a.confidence, aiReason: String(a.reason || '').slice(0, 250), aiBy: by, aiAt: new Date() };
    if (withTopics && a.topics && a.topics.length) set.topics = a.topics;
    const bad = a.verdict !== 'ok';
    const matched = bad && a.confidence >= MATCH_AT;
    if (bad && a.confidence >= FLAG_AT && !doc.reviewed) {
      Object.assign(set, { flagged: true, autoFlagged: true, flagReason: `${a.verdict}: ${a.reason}`.slice(0, 250), flagScore: a.confidence, flagBy: by });
    }
    await Model.updateOne({ _id: doc._id }, { $set: set });
    const what = isPost ? 'post' : 'comment';
    if (matched) console.log(`[AI] ${by === 'gemini' ? 'Gemini' : 'Rule check'} matched ${what} ${doc._id}: ${a.verdict} ${Math.round(a.confidence * 100)}%${set.flagged ? ' (hidden for review)' : ''}`);
    require('../socket').broadcast('live', { area: 'mod', id: String(doc._id), path: 'mod/ai', method: 'POST', by: null });
    return set;
  } catch (e) {
    console.error('[AI] Screening failed:', e.message);
    return null;
  }
}

// After the server starts and Gemini works: check recent posts/comments that were never
// checked (for example ones posted while the key was missing), slowly, to respect free quota.
async function backfill(models, max = 30) {
  if (!status.ok) return;
  const week = new Date(Date.now() - 7 * 864e5);
  for (const [Model, withTopics] of models) {
    const list = await Model.find({ aiAt: { $exists: false }, reviewed: { $ne: true }, createdAt: { $gte: week } }).sort('-createdAt').limit(max);
    for (const d of list) {
      await screen(Model, d, withTopics);
      if (!status.ok) return; // quota hit or key problem: stop
      await new Promise((r) => setTimeout(r, 4000));
    }
    if (list.length) console.log(`[AI] Checked ${list.length} older ${Model.modelName.toLowerCase()}(s) that had no AI result yet.`);
  }
}

module.exports = { screen, backfill };
