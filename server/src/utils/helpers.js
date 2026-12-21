// A photo sent as a data URL. The app converts every other format (HEIC, TIFF, BMP...) to one of
// these before upload. max: post photos are compressed to 500 KB by the app (see client/src/utils/media.js).
const PHOTO_MAX = 500 * 1024;
const pic = (s, max = 1.5 * 1024 * 1024) => {
  const m = /^data:(image\/(?:jpeg|png|webp|gif|avif));base64,([A-Za-z0-9+/=]+)$/.exec(s || '');
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length > max ? null : { buf, type: m[1] };
};

const rxEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PUB = 'name username hasAvatar avatarV';

const PHOTO_ERR = 'Photo must be a JPEG, PNG, WebP, GIF or AVIF under 1.5 MB';
const POST_PHOTO_ERR = 'Post photos must be a JPEG, PNG, WebP, GIF or AVIF of 500 KB or less';

// Photos are stored in MongoDB. A link with ?v= (avatars, covers) changes whenever the photo
// changes, and post photos never change, so browsers may keep those for a year without asking again.
// Everything else is kept a day and then re-checked with its ETag (a quick "304 Not Modified").
const YEAR = 'public, max-age=31536000, immutable';
const sendPic = (Model, f, t, forever = false) => async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.sendStatus(404);
  const d = await Model.findById(req.params.id).select(`+${f} ${t}`).lean();
  if (!d || !d[f] || !d[f].length) return res.sendStatus(404);
  const raw = Buffer.isBuffer(d[f]) ? d[f] : d[f].buffer || d[f]; // lean() gives the raw BSON binary
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  res.set({ 'Content-Type': d[t], 'Cache-Control': forever || req.query.v ? YEAR : 'public, max-age=86400' }).send(buf);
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
  select: 'text hasImage imageType hasVideo videoW videoH videoDur author createdAt topics flagged', // never the photo or video bytes: the app loads /api/posts/:id/image and /video
  populate: { path: 'author', select: 'name username hasAvatar avatarV' }
});

// A post a moderator removed (flagged and reviewed) is gone for everyone.
// Posts held by the AI check (flagged, not reviewed yet) stay visible to their author.
const shownTo = (meId) => ({ $or: [{ flagged: { $ne: true } }, { author: meId, reviewed: { $ne: true } }] });
// Drops reposts whose original post was hidden or removed.
const noHiddenOriginals = (posts) => posts.filter((p) => !(p.repostOf && typeof p.repostOf === 'object' && p.repostOf.flagged));

module.exports = { shownTo, noHiddenOriginals, pic, PHOTO_MAX, rxEsc, PUB, PHOTO_ERR, POST_PHOTO_ERR, sendPic, notify, pop };