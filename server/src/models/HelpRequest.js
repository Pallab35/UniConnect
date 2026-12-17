const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

const URGENCY = ['Low', 'Normal', 'Urgent'];

const HelpRequest = model('HelpRequest', new Schema({
  title: { type: String, required: true, maxlength: 120 },
  details: { type: String, default: '', maxlength: 1000 },
  course: { type: String, required: true, maxlength: 20 },
  urgency: { type: String, enum: URGENCY, default: 'Normal' },
  author: id('User'),
  accepted: { ...id('HelpAnswer'), default: null }, // set = resolved
  acceptedAt: Date,
}, { timestamps: true }));

HelpRequest.URGENCY = URGENCY;
module.exports = HelpRequest;
