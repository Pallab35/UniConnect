// Deleting things for real: when a post goes, its photo, video, comments, reposts and notifications
// go with it, and chat cards that shared it stop pointing at it. A post's photo and video poster are
// stored inside the post (so they go with it); its video is in GridFS (utils/video.js).
// Also a regular sweep for video files nothing uses any more.
const mongoose = require('mongoose');
const { Post, Comment, Notification } = require('../models');
const Message = require('../models/Message');
const video = require('./video');

const SWEEP_EVERY = 6 * 3600 * 1000; // 6 hours
const GRACE = 3600 * 1000; // a video claimed in the last hour may still be on its way into a post
const STALE = 24 * 3600 * 1000; // uploaded but never posted

// p: a post document loaded with .select('+video')
const removePost = async (p) => {
  const reposts = await Post.find({ repostOf: p._id }).select('_id');
  const ids = [p._id, ...reposts.map((r) => r._id)];
  const comments = await Comment.find({ post: { $in: ids } }).select('_id');
  await Promise.all([
    Post.deleteMany({ _id: { $in: ids } }),
    Comment.deleteMany({ post: { $in: ids } }),
    Notification.deleteMany({ $or: [{ post: { $in: ids } }, { comment: { $in: comments.map((c) => c._id) } }] }),
    p.video && video.remove(p.video),
    // removing a repost: the original no longer counts it
    p.repostOf && Post.updateOne({ _id: p.repostOf }, { $pull: { repostedBy: p.author } }),
    // a chat card that shared this post now says it was deleted (and no longer loads its picture)
    Message.updateMany({ 'share.post': p._id }, { $set: { 'share.gone': true, 'share.text': '', 'share.hasImage': false, 'share.hasVideo': false } }),
  ]);
};

// Removes video files no post uses: uploads never posted, files left behind by a post that is
// gone, and chunks without a file (an upload cut off half way).
const sweep = async () => {
  const db = mongoose.connection.db;
  const files = db.collection('videos.files');
  const now = Date.now();
  const used = new Set((await Post.find({ video: { $ne: null } }).select('+video').lean()).map((p) => String(p.video)));
  const all = await files.find({}).project({ _id: 1, uploadDate: 1, metadata: 1 }).toArray();
  const dead = all.filter((f) => {
    if (used.has(String(f._id))) return false;
    const age = now - new Date(f.uploadDate).getTime();
    return f.metadata && f.metadata.attached ? age > GRACE : age > STALE;
  });
  await Promise.all(dead.map((f) => video.remove(f._id)));
  const live = all.filter((f) => !dead.includes(f)).map((f) => f._id);
  // only chunks older than an hour: an upload still in progress has chunks but no file entry yet
  const before = mongoose.Types.ObjectId.createFromTime(Math.floor((now - GRACE) / 1000));
  const r = await db.collection('videos.chunks').deleteMany({ files_id: { $nin: live }, _id: { $lt: before } });
  return { files: dead.length, chunks: r.deletedCount || 0 };
};

const start = () => {
  const run = () => sweep()
    .then((r) => (r.files || r.chunks) && console.log(`[cleanup] removed ${r.files} unused video(s), ${r.chunks} stray chunk(s)`))
    .catch((e) => console.error('[cleanup]', e.message));
  mongoose.connection.once('open', run);
  if (mongoose.connection.readyState === 1) run();
  setInterval(run, SWEEP_EVERY).unref();
};

module.exports = { removePost, sweep, start };
