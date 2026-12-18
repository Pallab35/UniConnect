const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

const EMOJIS = ['👍', '❤️', '🙏', '😮'];

const HelpAnswer = model('HelpAnswer', new Schema({
  request: { ...id('HelpRequest'), index: true },
  author: id('User'),
  parent: { ...id('HelpAnswer'), default: null }, // set on replies to an answer
  text: { type: String, required: true, maxlength: 1000 },
  reactions: [{ _id: false, by: id('User'), emoji: { type: String, enum: EMOJIS } }],
}, { timestamps: true }));

HelpAnswer.EMOJIS = EMOJIS;
module.exports = HelpAnswer;
