const { Schema, model } = require('mongoose');

// One browser or installed app that agreed to get notifications (Web Push).
// A person can have several: laptop, phone, tablet.
module.exports = model('PushSub', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
  device: { type: String, default: '' }, // short label from the browser, e.g. "iPhone"
}, { timestamps: true }));
