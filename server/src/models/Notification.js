const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

const schema = new Schema({
  user: id('User'),
  from: id('User'),
  type: { type: String, enum: ['follow', 'like', 'comment', 'repost', 'report', 'claim', 'itemcomment', 'itemreply', 'itemreact', 'reply', 'commentreact', 'helpanswer', 'helpreply', 'helpreact', 'helpaccept', 'roleinvite', 'roleaccept', 'rolereject', 'modapprove', 'modremove', 'roleremoved'] },
  post: id('Post'),
  item: id('LostItem'),
  help: id('HelpRequest'),
  invite: id('RoleInvite'),
  onComment: { type: Boolean, default: false }, // moderation notice is about a comment
  read: { type: Boolean, default: false },
}, { timestamps: true });

// indexes keep the common lists fast as the database grows
schema.index({ user: 1, createdAt: -1 }); // my notifications, newest first

module.exports = model('Notification', schema);