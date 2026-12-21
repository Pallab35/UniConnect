const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

const schema = new Schema({
  post: id('Post'),
  author: id('User'),
  text: { type: String, required: true, maxlength: 500 },
  reports: [{ by: id('User'), reason: { type: String, maxlength: 200 }, at: Date }],
  flagged: { type: Boolean, default: false },
  autoFlagged: { type: Boolean, default: false },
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
  parent: { ...id('Comment'), default: null }, // set on replies
  reactions: [{ _id: false, by: id('User'), emoji: { type: String, enum: ['👍', '❤️', '🙏', '😮'] } }],
}, { timestamps: true });

// indexes keep the common lists fast as the database grows
schema.index({ post: 1, createdAt: 1 }); // comments of a post, and comment counts

module.exports = model('Comment', schema);