const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

const schema = new Schema({
  title: { type: String, required: true, maxlength: 120 },
  description: { type: String, default: '', maxlength: 1000 },
  date: { type: Date, required: true },
  location: { type: String, default: '', maxlength: 120 },
  createdBy: id('User'),
  interested: [id('User')],
  going: [id('User')],
  image: { type: Buffer, select: false },
  imageType: { type: String, default: '' },
  hasImage: { type: Boolean, default: false },
}, { timestamps: true });

// indexes keep the common lists fast as the database grows
schema.index({ date: 1 });

module.exports = model('Event', schema);