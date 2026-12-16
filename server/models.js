const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });
module.exports = {
  Event: model('Event', new Schema({
    title: { type: String, required: true, maxlength: 120 }, description: { type: String, default: '', maxlength: 1000 },
    date: { type: Date, required: true }, location: { type: String, default: '', maxlength: 120 },
    createdBy: id('User'), interested: [id('User')], going: [id('User')],
    image: { type: Buffer, select: false }, imageType: { type: String, default: '' }, hasImage: { type: Boolean, default: false },
  }, { timestamps: true })),
  Team: model('Team', new Schema({
    name: { type: String, required: true, maxlength: 60 }, event: id('Event'),
    members: [id('User')], skillsNeeded: { type: [String], default: [] },
  }, { timestamps: true })),
  User: model('User', new Schema({
    name: { type: String, required: true }, username: { type: String, required: true, unique: true, lowercase: true },
    email: { type: String, required: true, unique: true, lowercase: true }, password: { type: String, required: true },
    role: { type: String, enum: ['student', 'moderator', 'admin'], default: 'student' },
    bio: { type: String, default: '' }, department: { type: String, default: '' },
    location: { type: String, default: '' }, education: { type: String, default: '' },
    skills: { type: [String], default: [] }, interests: { type: [String], default: [] }, openToCollab: { type: Boolean, default: false },
    avatar: { type: Buffer, select: false }, avatarType: { type: String, default: '' }, hasAvatar: { type: Boolean, default: false }, avatarV: { type: Number, default: 0 },
    cover: { type: Buffer, select: false }, coverType: { type: String, default: '' }, hasCover: { type: Boolean, default: false }, coverV: { type: Number, default: 0 },
    following: [id('User')], followers: [id('User')],
  }, { timestamps: true })),
  Post: model('Post', new Schema({
    author: id('User'), text: { type: String, default: '', maxlength: 1000 },
    image: { type: Buffer, select: false }, imageType: { type: String, default: '' }, hasImage: { type: Boolean, default: false },
    likes: [id('User')], reports: [{ by: id('User'), reason: String }], flagged: { type: Boolean, default: false },
    repostOf: id('Post'), repostedBy: [id('User')],
  }, { timestamps: true })),
  Comment: model('Comment', new Schema({ post: id('Post'), author: id('User'), text: { type: String, required: true, maxlength: 500 } }, { timestamps: true })),
  Notification: model('Notification', new Schema({
    user: id('User'), from: id('User'), type: { type: String, enum: ['follow', 'like', 'comment', 'repost'] }, post: id('Post'), read: { type: Boolean, default: false },
  }, { timestamps: true })),
};
