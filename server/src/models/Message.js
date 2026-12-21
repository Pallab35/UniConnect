const { Schema, model } = require('mongoose');
const id = (ref) => ({ type: Schema.Types.ObjectId, ref, required: true });

const schema = new Schema({
  conn: { ...id('Connection'), index: true },
  from: id('User'),
  text: { type: String, default: '', maxlength: 1000 },
  hasFile: { type: Boolean, default: false },
  file: { name: String, type: { type: String }, size: Number }, // a field called "type" must be declared like this
  data: { type: Buffer, select: false },
  reactions: [{ _id: false, by: { type: Schema.Types.ObjectId, ref: 'User' }, emoji: String }],
  delivered: { type: Boolean, default: false },
  read: { type: Boolean, default: false },
  // a post shared from the feed: a small copy for the card, the post opens when tapped
  share: {
    type: new Schema({ post: { type: Schema.Types.ObjectId, ref: 'Post' }, name: String, username: String, text: String, hasImage: Boolean, hasVideo: Boolean, gone: Boolean }, { _id: false }), // gone: the post was deleted
    default: undefined,
  },
  call: { type: { video: Boolean, secs: Number, missed: Boolean }, default: undefined }, // a call log line in the chat
  unsent: { type: Boolean, default: false }, // the sender took it back: its text, file and reactions are gone
}, { timestamps: true });

// indexes keep the common lists fast as the database grows
schema.index({ conn: 1, createdAt: -1 }); // newest messages of a chat

module.exports = model('Message', schema);
