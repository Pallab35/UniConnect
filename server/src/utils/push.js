// Web Push: sends notifications to the installed app (or browser) even when it is closed.
// Needs VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in server/.env (run `npm run vapid` once).
// Without them push is simply off and everything else keeps working.
const webpush = require('web-push');
const PushSub = require('../models/PushSub');

let ready = null; // the public key once web-push is set up
const setup = () => {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (ready = null);
  if (ready === pub) return ready;
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@uniconnect.app', pub, priv);
    ready = pub;
  } catch (e) {
    console.error('[Push] VAPID keys are not valid:', e.message);
    ready = null;
  }
  return ready;
};

const publicKey = () => setup();

// payload: { title, body, url, tag, kind, ... } read by client/public/sw.js
async function send(userId, payload, opts = {}) {
  if (!setup()) return 0;
  const subs = await PushSub.find({ user: userId });
  const body = JSON.stringify(payload);
  const results = await Promise.all(subs.map((s) =>
    webpush
      .sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, { TTL: opts.ttl ?? 3600, urgency: opts.urgency || 'normal' })
      .then(() => 1)
      .catch(async (e) => {
        // 404/410: the person turned notifications off or uninstalled the app
        if (e.statusCode === 404 || e.statusCode === 410) await PushSub.deleteOne({ _id: s._id }).catch(() => {});
        return 0;
      })
  ));
  return results.reduce((a, b) => a + b, 0);
}

// What a notification says on the lock screen (matches the Notifications page)
const SAYS = {
  follow: 'started following you', like: 'liked your post', comment: 'commented on your post', repost: 'shared your post',
  reply: 'replied to your comment', commentreact: 'reacted to your comment', claim: 'responded to your lost & found report',
  itemcomment: 'commented on your lost & found report', itemreply: 'replied to your lost & found comment',
  itemreact: 'reacted to your lost & found comment', helpanswer: 'answered your help request', helpreply: 'replied to your answer',
  helpreact: 'reacted to your answer', helpaccept: 'accepted your answer', roleinvite: 'invited you to join the UniConnect team',
  roleaccept: 'accepted your team invitation', rolereject: 'declined your team invitation',
};
const noticeText = (type, name, onComment) => {
  const what = onComment ? 'comment' : 'post';
  if (type === 'report') return 'Your post or comment was reported';
  if (type === 'modapprove') return `A moderator approved your ${what}`;
  if (type === 'modremove') return `Your ${what} was removed by a moderator`;
  if (type === 'roleremoved') return `Your ${onComment ? 'moderator' : 'admin'} role was removed`;
  return `${name || 'Someone'} ${SAYS[type] || 'sent you a notification'}`;
};

module.exports = { send, publicKey, noticeText, webpush };
