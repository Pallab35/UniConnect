const { Schema, model } = require('mongoose');
const user = { type: Schema.Types.ObjectId, ref: 'User', required: true };

const schema = new Schema({
  key: { type: String, required: true, unique: true }, // one per pair of users
  from: user,
  to: user,
  status: { type: String, enum: ['pending', 'accepted'], default: 'pending' },
}, { timestamps: true });

// indexes keep the common lists fast as the database grows
schema.index({ from: 1 });
schema.index({ to: 1 });

module.exports = model('Connection', schema);
