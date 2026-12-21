// AI screening for posts and comments. Runs in the background after something is saved
// (or reported, or a moderator asks for a re-check). Every result is stored on the item:
//   aiVerdict/aiScore/aiReason/aiBy  -> shown in the review queue
//   score >= MATCH_AT (0.5)          -> listed in the queue as "AI matched"
//   score >= FLAG_AT  (0.7)          -> also hidden from the feed until a moderator decides
const { analyze, status, KEY, FLAG_AT, MATCH_AT } = require('./ai');
const { ruleCheck } = require('./rules');

async function screen(Model, doc, withTopics) {
  try {
    const isPost = Model.modelName === 'Post';
    let image = null;
    if (isPost && doc.hasImage) {
      const d = doc.image && doc.image.length ? doc : await Model.findById(doc._id).select('+image imageType');
      if (d && d.image) image = { buf: d.image, type: d.imageType };
    } else if (isPost && doc.hasVideo) {
      // videos: the AI looks at the preview picture (first frame)
      const d = doc.poster && doc.poster.length ? doc : await Model.findById(doc._id).select('+poster posterType');
      if (d && d.poster && d.poster.length) image = { buf: d.poster, type: d.posterType || 'image/jpeg' };
    }
    const ai = await analyze(doc.text, image);
    const a = ai || ruleCheck(doc.text) || { verdict: 'ok', confidence: 0, reason: '', topics: [] };
    const by = ai ? 'gemini' : 'rules';
    // aiPending: Gemini is set up but did not answer (busy, timeout); retried every 2 minutes
    const set = { aiVerdict: a.verdict, aiScore: a.confidence, aiReason: String(a.reason || '').slice(0, 250), aiBy: by, aiAt: new Date(), aiPending: !ai && !!KEY() && status.ok !== false };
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

// Every 2 minutes: re-check posts/comments Gemini could not answer for (Google busy),
// and re-test Gemini if it is not working yet. Stops at the first failure to save quota.
let running = false;
function retryLoop(models) {
  setInterval(async () => {
    if (running || !KEY() || status.ok === false) return;
    running = true;
    try {
      let done = 0;
      for (const [Model, withTopics] of models) {
        const list = await Model.find({ $or: [{ aiPending: true }, { aiAt: { $exists: false }, createdAt: { $gte: new Date(Date.now() - 7 * 864e5) } }] }).select('+image').sort('-createdAt').limit(10);
        for (const d of list) {
          const r = await screen(Model, d, withTopics);
          if (!r || r.aiPending) return;
          done++;
          await new Promise((w) => setTimeout(w, 3000));
        }
      }
      if (done) console.log(`[AI] Re-checked ${done} item(s) with Gemini.`);
      else if (!status.ok && (await analyze('Is anyone going to the hackathon this weekend?'))) console.log(`[AI] Gemini moderation: ACTIVE again (model ${status.model}).`);
    } catch (e) {
      console.error('[AI] Re-check failed:', e.message);
    } finally {
      running = false;
    }
  }, 2 * 60 * 1000);
}

module.exports = { screen, backfill, retryLoop };
