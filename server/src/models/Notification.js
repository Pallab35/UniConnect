const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

module.exports = model('Notification', new Schema({
  user: id('User'),
  from: id('User'),
  type: { type: String, enum: ['follow', 'like', 'comment', 'repost', 'report'] },
  post: id('Post'),
  read: { type: Boolean, default: false },
}, { timestamps: true }));