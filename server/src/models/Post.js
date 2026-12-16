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
  repostOf: id('Post'),
  repostedBy: [id('User')],
}, { timestamps: true }));