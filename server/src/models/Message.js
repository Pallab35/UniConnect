const { Schema, model } = require('mongoose');
const id = (ref) => ({ type: Schema.Types.ObjectId, ref, required: true });

module.exports = model('Message', new Schema({
  conn: { ...id('Connection'), index: true },
  from: id('User'),
  text: { type: String, required: true, maxlength: 1000 },
  delivered: { type: Boolean, default: false },
  read: { type: Boolean, default: false },
}, { timestamps: true }));
