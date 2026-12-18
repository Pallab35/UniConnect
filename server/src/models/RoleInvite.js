const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

// An admin asks a user to take on a staff role. The user accepts or rejects it.
module.exports = model('RoleInvite', new Schema({
  from: id('User'),
  to: id('User'),
  role: { type: String, enum: ['admin', 'moderator'], default: 'admin' },
  status: { type: String, enum: ['pending', 'accepted', 'rejected', 'cancelled'], default: 'pending' },
}, { timestamps: true }));
