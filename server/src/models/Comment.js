const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

module.exports = model('Comment', new Schema({
  post: id('Post'),
  author: id('User'),
  text: { type: String, required: true, maxlength: 500 },
  parent: { ...id('Comment'), default: null }, // set on replies
  reactions: [{ _id: false, by: id('User'), emoji: { type: String, enum: ['👍', '❤️', '🙏', '😮'] } }],
}, { timestamps: true }));