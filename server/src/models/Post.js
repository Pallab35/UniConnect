const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

module.exports = model('Post', new Schema({
  author: id('User'),
  text: { type: String, default: '', maxlength: 1000 },
  image: { type: Buffer, select: false },
  imageType: { type: String, default: '' },
  hasImage: { type: Boolean, default: false },
  likes: [id('User')],
  reports: [{ by: id('User'), reason: String }],
  flagged: { type: Boolean, default: false },
  autoFlagged: { type: Boolean, default: false }, // hidden by the AI check, waiting for a moderator
  flagReason: { type: String, default: '' },
  topics: { type: [String], default: [] }, // Gemini topic tags, used by feed ranking
  repostOf: id('Post'),
  repostedBy: [id('User')],
}, { timestamps: true }));