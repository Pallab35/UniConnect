const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

const EMOJIS = ['👍', '❤️', '🙏', '😮'];

const LostComment = model('LostComment', new Schema({
  item: { ...id('LostItem'), index: true },
  author: id('User'),
  parent: { ...id('LostComment'), default: null }, // set on replies
  text: { type: String, required: true, maxlength: 500 },
  reactions: [{ _id: false, by: id('User'), emoji: { type: String, enum: EMOJIS } }],
}, { timestamps: true }));

LostComment.EMOJIS = EMOJIS;
module.exports = LostComment;
