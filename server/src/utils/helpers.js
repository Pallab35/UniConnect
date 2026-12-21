const pic = (s) => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(s || '');
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length > 1.5 * 1024 * 1024 ? null : { buf, type: m[1] };
};

const rxEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PUB = 'name username hasAvatar avatarV';

const PHOTO_ERR = 'Photo must be a JPEG, PNG or WebP under 1.5 MB';

const sendPic = (Model, f, t) => async (req, res) => {
  const d = await Model.findById(req.params.id).select(`+${f} ${t}`);
  if (!d || !d[f] || !d[f].length) return res.sendStatus(404);
  res.set({ 'Content-Type': d[t], 'Cache-Control': 'public, max-age=86400' }).send(d[f]);
};

const notify = async (user, from, type, post, extra) => {
  if (String(user) !== String(from)) {
    const { Notification } = require('../models');
    await Notification.create({ user, from, type, post, ...extra });
    const socket = require('../socket');
    socket.emit(user, 'notify', { type });
    // away from the app: also send it to their phone or computer (if they turned notifications on)
    if (!socket.isActive(user)) {
      const push = require('./push');
      const { User } = require('../models');
      User.findById(from).select('name').then((f) => push.send(user, {
        kind: 'notice', title: 'UniConnect', body: push.noticeText(type, f && f.name, extra && extra.onComment),
        url: '/?go=notes', tag: 'notice-' + type,
      })).catch(() => {});
    }
  }
};

const pop = (q) => q.populate('author', 'name username hasAvatar avatarV').populate({
  path: 'repostOf',
  select: 'text hasImage image imageType author createdAt topics flagged',
  populate: { path: 'author', select: 'name username hasAvatar avatarV' }
});

// A post a moderator removed (flagged and reviewed) is gone for everyone.
// Posts held by the AI check (flagged, not reviewed yet) stay visible to their author.
const shownTo = (meId) => ({ $or: [{ flagged: { $ne: true } }, { author: meId, reviewed: { $ne: true } }] });
// Drops reposts whose original post was hidden or removed.
const noHiddenOriginals = (posts) => posts.filter((p) => !(p.repostOf && typeof p.repostOf === 'object' && p.repostOf.flagged));

module.exports = { shownTo, noHiddenOriginals, pic, rxEsc, PUB, PHOTO_ERR, sendPic, notify, pop };