const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

module.exports = model('User', new Schema({
  name: { type: String, required: true },
  username: { type: String, required: true, unique: true, lowercase: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  googleId: { type: String, unique: true, sparse: true, select: false },
  role: { type: String, enum: ['student', 'moderator', 'admin'], default: 'student' },
  bio: { type: String, default: '' },
  department: { type: String, default: '' },
  location: { type: String, default: '' },
  education: { type: String, default: '' },
  skills: { type: [String], default: [] },
  interests: { type: [String], default: [] },
  openToCollab: { type: Boolean, default: false },
  avatar: { type: Buffer, select: false },
  avatarType: { type: String, default: '' },
  hasAvatar: { type: Boolean, default: false },
  avatarV: { type: Number, default: 0 },
  cover: { type: Buffer, select: false },
  coverType: { type: String, default: '' },
  hasCover: { type: Boolean, default: false },
  coverV: { type: Number, default: 0 },
  lastActive: Date, // last time the app was open, for "Active 5m ago"
  seen: { feed: Date, events: Date, lost: Date, help: Date }, // last visit, for the icon counts
  // security: raising tokenV logs the account out everywhere; banned accounts cannot log in or use the app
  tokenV: { type: Number, default: 0 },
  banned: { type: Boolean, default: false },
  bannedAt: Date,
  banReason: { type: String, default: '', maxlength: 300 },
  following: [id('User')],
  followers: [id('User')],
}, { timestamps: true }));