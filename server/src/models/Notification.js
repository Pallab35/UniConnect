const m = require('mongoose');
const { Schema, model } = m;
const id = (ref) => ({ type: Schema.Types.ObjectId, ref });

module.exports = model('Notification', new Schema({
  user: id('User'),
  from: id('User'),
  type: { type: String, enum: ['follow', 'like', 'comment', 'repost', 'report', 'claim', 'itemcomment', 'itemreply', 'itemreact', 'reply', 'commentreact', 'helpanswer', 'helpreply', 'helpreact', 'helpaccept', 'roleinvite', 'roleaccept', 'rolereject'] },
  post: id('Post'),
  item: id('LostItem'),
  help: id('HelpRequest'),
  invite: id('RoleInvite'),
  read: { type: Boolean, default: false },
}, { timestamps: true }));