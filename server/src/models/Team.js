const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

module.exports = model('Team', new Schema({
  name: { type: String, required: true, maxlength: 60 },
  event: id('Event'),
  members: [id('User')],
  skillsNeeded: { type: [String], default: [] },
}, { timestamps: true }));