// Editing a post (PATCH /api/posts/:id). Only its author can, and not a repost or a post a
// moderator removed. The text can change, and the photo or video can be kept, replaced or removed.
// A replaced video's file is deleted; the photo lives inside the post, so it is simply overwritten.
// The AI check runs again on the new content, and chat cards that shared the post are updated.
const { Post } = require('../models');
const Message = require('../models/Message');
const { pic, PHOTO_MAX, POST_PHOTO_ERR } = require('./helpers');
const video = require('./video');
const { screen } = require('./screen');

const num = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
const fail = (status, error) => ({ status, error });

// body: { text, image?, video?: { id, width, height, duration, poster }, removeMedia? }
// returns { post } or { status, error }
async function editPost(id, user, body = {}) {
  if (!/^[a-f0-9]{24}$/i.test(String(id))) return fail(404);
  const p = await Post.findById(id).select('+video');
  if (!p) return fail(404);
  if (String(p.author) !== String(user._id)) return fail(403, 'Only the person who posted this can edit it');
  if (p.repostOf) return fail(400, 'A repost cannot be edited');
  if (p.flagged && p.reviewed) return fail(403, 'This post was removed by a moderator');

  const text = typeof body.text === 'string' ? body.text.trim() : p.text;
  if (text.length > 1000) return fail(400, 'Posts can be up to 1000 characters');
  const img = body.image ? pic(body.image, PHOTO_MAX) : null;
  if (body.image && !img) return fail(400, POST_PHOTO_ERR);
  const v = body.video;
  if (v && img) return fail(400, 'A post can have a photo or a video, not both');
  let poster = null;
  let vid = null;
  if (v) {
    poster = v.poster ? pic(v.poster, PHOTO_MAX) : null;
    if (v.poster && !poster) return fail(400, 'The video preview picture could not be read');
  }
  const newMedia = !!(img || v || body.removeMedia);
  if (!text && (newMedia ? !(img || v) : !(p.hasImage || p.hasVideo))) return fail(400, 'Write something or add a photo or video');
  if (v) {
    vid = await video.claim(v.id, user._id);
    if (!vid) return fail(400, 'That video upload was not found. Please add the video again.');
  }

  const set = { text, editedAt: new Date() };
  const unset = { aiAt: 1 }; // checked again below
  // new content gets a fresh AI check: an earlier approval or automatic hold no longer applies
  Object.assign(set, { reviewed: false, flagged: false, autoFlagged: false, flagReason: '', flagScore: 0, aiVerdict: '', aiScore: 0, aiReason: '' });
  if (newMedia) {
    set.mediaV = (p.mediaV || 0) + 1; // new picture links, so no browser shows the old cached one
    set.hasImage = !!img;
    set.hasVideo = !!vid;
    if (img) Object.assign(set, { image: img.buf, imageType: img.type });
    else Object.assign(unset, { image: 1, imageType: 1 });
    if (vid) {
      Object.assign(set, { video: vid._id, videoType: vid.metadata.type, videoW: num(v.width, 10000), videoH: num(v.height, 10000), videoDur: num(v.duration, 24 * 3600) });
      if (poster) Object.assign(set, { poster: poster.buf, posterType: poster.type });
      else Object.assign(unset, { poster: 1, posterType: 1 });
    } else {
      Object.assign(set, { videoType: '', videoW: 0, videoH: 0, videoDur: 0 });
      Object.assign(unset, { video: 1, poster: 1, posterType: 1 });
    }
  }
  await Post.updateOne({ _id: p._id }, { $set: set, $unset: unset });
  if (newMedia && p.video && String(p.video) !== String(vid && vid._id)) await video.remove(p.video);

  const fresh = await Post.findById(p._id);
  await Message.updateMany({ 'share.post': p._id }, {
    $set: { 'share.text': text.slice(0, 200), 'share.hasImage': !!fresh.hasImage, 'share.hasVideo': !!fresh.hasVideo },
  });
  screen(Post, fresh, true); // in the background, like a new post
  return { post: fresh };
}

module.exports = { editPost };
