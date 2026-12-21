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
  call: { type: { video: Boolean, secs: Number, missed: Boolean }, default: undefined }, // a call log line in the chat
}, { timestamps: true });

// indexes keep the common lists fast as the database grows
schema.index({ conn: 1, createdAt: -1 }); // newest messages of a chat

module.exports = model('Message', schema);
