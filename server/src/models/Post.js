const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

const schema = new Schema({
  author: id('User'),
  text: { type: String, default: '', maxlength: 1000 },
  editedAt: Date, // set when the author edits the post
  mediaV: { type: Number, default: 0 }, // goes up when the photo or video is replaced (fresh links)
  image: { type: Buffer, select: false },
  imageType: { type: String, default: '' },
  hasImage: { type: Boolean, default: false },
  // a video is kept in GridFS (utils/video.js); a post has a photo or a video, not both
  video: { type: Schema.Types.ObjectId, select: false },
  hasVideo: { type: Boolean, default: false },
  videoType: { type: String, default: '' },
  videoW: { type: Number, default: 0 },
  videoH: { type: Number, default: 0 },
  videoDur: { type: Number, default: 0 }, // seconds
  poster: { type: Buffer, select: false }, // first frame, shown before the video plays
  posterType: { type: String, default: '' },
  likes: [id('User')],
  reports: [{ by: id('User'), reason: { type: String, maxlength: 200 }, at: Date }],
  flagged: { type: Boolean, default: false },
  autoFlagged: { type: Boolean, default: false }, // hidden by the AI check, waiting for a moderator
  flagReason: { type: String, default: '' },
  flagScore: { type: Number, default: 0 }, // AI confidence, 0 to 1
  flagBy: { type: String, default: '' }, // 'gemini' or 'rules'
  reviewed: { type: Boolean, default: false }, // a moderator approved or removed it
  // latest AI result, kept even when the item is not hidden (shown in the review queue)
  aiVerdict: { type: String, default: '' }, // 'ok', 'spam' or 'inappropriate'
  aiScore: { type: Number, default: 0 }, // confidence, 0 to 1
  aiReason: { type: String, default: '' },
  aiBy: { type: String, default: '' }, // 'gemini' or 'rules'
  aiAt: Date,
  aiPending: { type: Boolean, default: false }, // Gemini was busy: check again later
  topics: { type: [String], default: [] }, // Gemini topic tags, used by feed ranking
  repostOf: id('Post'),
  repostedBy: [id('User')],
}, { timestamps: true });

// indexes keep the common lists fast as the database grows
schema.index({ author: 1, createdAt: -1 }); // profile and home feed
schema.index({ createdAt: -1 }); // newest posts (discover, badges)
schema.index({ repostOf: 1 }); // repost counts
schema.index({ likes: 1 }); // posts I liked (feed ranking)

module.exports = model('Post', schema);