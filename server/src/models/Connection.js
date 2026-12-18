const { Schema, model } = require('mongoose');
const user = { type: Schema.Types.ObjectId, ref: 'User', required: true };

module.exports = model('Connection', new Schema({
  key: { type: String, required: true, unique: true }, // one per pair of users
  from: user,
  to: user,
  status: { type: String, enum: ['pending', 'accepted'], default: 'pending' },
}, { timestamps: true }));
