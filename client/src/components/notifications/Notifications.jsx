import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';
import { SkRows } from '../ui/Skeleton';
import { Avatar } from '../ui/Avatar';

const MSG = {
  follow: 'started following you',
  like: 'liked your post',
  comment: 'commented on your post',
  repost: 'shared your post',
  reply: 'replied to your comment',
  commentreact: 'reacted to your comment',
  claim: 'responded to your lost & found report',
  itemcomment: 'commented on your lost & found report',
  itemreply: 'replied to your lost & found comment',
  itemreact: 'reacted to your lost & found comment',
  helpanswer: 'answered your help request',
  helpreply: 'replied to your answer',
  helpreact: 'reacted to your answer',
  helpaccept: 'accepted your answer',
  roleinvite: 'invited you to join the UniConnect team',
  roleaccept: 'accepted your admin invitation',
  rolereject: 'declined your admin invitation'
};

const LOST = ['claim', 'itemcomment', 'itemreply', 'itemreact'];
const HELP = ['helpanswer', 'helpreply', 'helpreact', 'helpaccept'];

// Where a click on the notification should lead. Older notifications have no
// saved item or question, so they open the whole section.
const target = (n) => {
  if (n.type === 'modremove' || n.type.startsWith('role')) return null;
  if (n.type === 'follow') return n.from && { t: 'profile', username: n.from.username };
  if (LOST.includes(n.type)) return { t: 'lost', focus: n.item };
  if (HELP.includes(n.type)) return { t: 'help', focus: n.help };
  return n.post ? { t: 'post', id: n.post } : null;
};

export function Notifications({ go, onUnread, setMe }) {
  const [ns, setNs] = useState(null); // null = loading, false = failed
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/notifications').then(setNs).catch(() => setNs(false));
  }, []);

  useEffect(() => {
    if (ns) onUnread(ns.filter((n) => !n.read).length);
  }, [ns, onUnread]);

  const markRead = async (ids) => {
    if (!ids.length) return;
    setNs((list) => list.map((n) => (ids.includes(n._id) ? { ...n, read: true } : n)));
    try {
      await api('/notifications/read', 'POST', { ids });
    } catch (x) {
      setErr(x.message);
    }
  };

  const press = async (n) => {
    if (!n.read) await markRead([n._id]);
    const to = target(n);
    if (to) go(to);
  };

  const remove = async (id) => {
    try {
      await api('/notifications/' + id, 'DELETE');
      setNs((list) => list.filter((n) => n._id !== id));
    } catch (x) {
      setErr(x.message);
    }
  };

  // Admin invitation: accept or reject right here.
  const answer = async (n, yes) => {
    try {
      const r = await api(`/invites/${n.invite}/${yes ? 'accept' : 'reject'}`, 'POST');
      setNs((list) => list.map((x) => (x._id === n._id ? { ...x, read: true, answered: yes ? 'accepted' : 'rejected' } : x)));
      if (yes && setMe) setMe(r.me);
    } catch (x) {
      setErr(x.message);
    }
  };

  const unread = (ns || []).filter((n) => !n.read).map((n) => n._id);
  const shown = (ns || []).filter((n) => !onlyUnread || !n.read);

  return (
    <>
      <div className="card nt-top">
        <h2>Notifications</h2>
        <button className={!onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(false)}>All</button>
        <button className={onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(true)}>Unread ({unread.length})</button>
        <button className="link" disabled={!unread.length} onClick={() => markRead(unread)}>Mark all as read</button>
      </div>
      {err && <p className="err">{err}</p>}
      {ns === null && <SkRows />}
      {ns === false && <p className="err">Could not load notifications.</p>}
      {ns && shown.length === 0 && <p className="mute">{onlyUnread ? 'No unread notifications.' : 'No notifications yet.'}</p>}
      {shown.map((n) => (
        <div key={n._id} className={'card nt-row' + (n.read ? '' : ' unread')}>
          <button className="nt-open" onClick={() => press(n)}>
            <Avatar size={40} user={n.from} />
            <span className="nt-text">
              <span>
                {/* reports stay anonymous */}
                {n.type === 'report' ? 'Your post or comment was reported'
                  : n.type === 'modapprove' ? `A moderator reviewed your ${n.onComment ? 'comment' : 'post'} and approved it`
                  : n.type === 'roleremoved' ? `Your ${n.onComment ? 'moderator' : 'admin'} role was removed. You are now a student.`
                  : n.type === 'modremove' ? `A moderator removed your ${n.onComment ? 'comment' : 'post'} for breaking the community guidelines`
                  : <><b>{n.from?.name}</b> {MSG[n.type]}</>}
              </span>
              <span className="mute">{ago(n.createdAt)}</span>
            </span>
            {!n.read && <span className="dot" aria-label="Unread" />}
          </button>
          {n.type === 'roleinvite' && n.invite && (
            n.answered ? (
              <span className="mute">{n.answered === 'accepted' ? 'Accepted' : 'Rejected'}</span>
            ) : (
              <span className="row nt-invite">
                <button className="primary" onClick={() => answer(n, true)}>Accept</button>
                <button onClick={() => answer(n, false)}>Reject</button>
              </span>
            )
          )}
          <button className="link nt-x" aria-label="Remove notification" onClick={() => remove(n._id)}>✕</button>
        </div>
      ))}
    </>
  );
}
