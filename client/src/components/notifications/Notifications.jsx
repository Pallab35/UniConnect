import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';
import { SkRows } from '../ui/Skeleton';
import { Avatar } from '../ui/Avatar';
import { Ic, ICON_PATHS } from '../ui/Icon';
import { SearchBar } from '../search/SearchBar';
import { useMine } from '../../utils/live';
import { PushToggle } from './PushToggle';

const I = {
  ...ICON_PATHS,
  user: 'M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  warn: 'M12 3l10 18H2zM12 10v4M12 17.5h.01',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01'
};

// For each type: what it says, its icon and colour, and which tab it belongs to.
const KIND = {
  follow: ['started following you', I.user, 'blue', 'social'],
  like: ['liked your post', I.heart, 'red', 'posts'],
  comment: ['commented on your post', I.chat, 'blue', 'posts'],
  repost: ['shared your post', I.repost, 'green', 'posts'],
  reply: ['replied to your comment', I.chat, 'blue', 'posts'],
  commentreact: ['reacted to your comment', I.smile, 'amber', 'posts'],
  claim: ['responded to your lost & found report', I.eye, 'blue', 'lost'],
  itemcomment: ['commented on your lost & found report', I.chat, 'blue', 'lost'],
  itemreply: ['replied to your lost & found comment', I.chat, 'blue', 'lost'],
  itemreact: ['reacted to your lost & found comment', I.smile, 'amber', 'lost'],
  helpanswer: ['answered your help request', I.help, 'violet', 'help'],
  helpreply: ['replied to your answer', I.chat, 'violet', 'help'],
  helpreact: ['reacted to your answer', I.smile, 'amber', 'help'],
  helpaccept: ['accepted your answer', I.check, 'green', 'help'],
  roleinvite: ['invited you to join the UniConnect team', I.invite, 'violet', 'system'],
  roleaccept: ['accepted your team invitation', I.check, 'green', 'system'],
  rolereject: ['declined your team invitation', I.x, 'red', 'system'],
  roleremoved: [null, I.shield, 'amber', 'system'],
  modapprove: [null, I.check, 'green', 'system'],
  modremove: [null, I.warn, 'red', 'system'],
  report: [null, I.flag, 'amber', 'system']
};
const kind = (t) => KIND[t] || ['sent you a notification', I.bell, 'blue', 'system'];


// Sentences that have no person's name in front (anonymous or from the system).
const plain = (n) => {
  const what = n.onComment ? 'comment' : 'post';
  if (n.type === 'report') return <>Your post or comment was <b>reported</b></>;
  if (n.type === 'modapprove') return <>A moderator <b>approved</b> your {what}</>;
  if (n.type === 'modremove') return <>Your {what} was <b>removed by a moderator</b></>;
  if (n.type === 'roleremoved') return <>Your <b>{n.onComment ? 'moderator' : 'admin'} role was removed</b>. You are now a student.</>;
  return null;
};

const subline = (n) => {
  if (n.type === 'modremove') return 'It broke the community guidelines';
  if (n.type === 'roleinvite') return `as ${n.inviteRole === 'moderator' ? 'a moderator' : 'an admin'}`;
  return n.preview ? `"${n.preview}"` : '';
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

const dayKey = (d) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'This week' : 'Earlier';
};

export function Notifications({ go, onUnread, setMe, open }) {
  const [ns, setNs] = useState(null); // null = loading, false = failed
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [err, setErr] = useState('');
  const [limit, setLimit] = useState(15); // "See previous notifications" shows more
  const [menu, setMenu] = useState(null); // id of the row whose ⋯ menu is open

  useEffect(() => {
    if (!menu) return undefined;
    const off = (e) => !e.target.closest('.nf-more') && setMenu(null);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [menu]);

  useEffect(() => {
    api('/notifications').then(setNs).catch(() => setNs(false));
  }, []);
  useMine('notify', () => api('/notifications').then(setNs).catch(() => {}));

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

  const all = ns || [];
  const unread = all.filter((n) => !n.read).map((n) => n._id);
  const list = all.filter((n) => !onlyUnread || !n.read);
  const shown = list.slice(0, limit);
  const groups = [
    ['Today', shown.filter((n) => dayKey(n.createdAt) === 'Today')],
    ['Earlier', shown.filter((n) => dayKey(n.createdAt) !== 'Today')]
  ].filter(([, items]) => items.length);

  const row = (n) => {
    const [msg, icon, color] = kind(n.type);
    const sub = subline(n);
    const system = !n.from || ['report', 'modapprove', 'modremove', 'roleremoved'].includes(n.type);
    return (
      <div key={n._id} className={'nf-row' + (n.read ? '' : ' unread')}>
        <div className="nf-main">
          <button className="nf-open" onClick={() => press(n)}>
            <span className="nf-av">
              {system ? (
                <span className={'nf-icon ' + color}><Ic d={icon} size={22} /></span>
              ) : (
                <Avatar size={52} user={n.from} />
              )}
              {!system && (
                <span className={'nf-badge ' + color}><Ic d={icon} size={12} /></span>
              )}
            </span>
            <span className="nf-text">
              {plain(n) || (
                <>
                  <b>{n.from?.name || 'Someone'}</b> {msg}
                </>
              )}
              {sub && <span className="nf-sub">{' '}{sub}</span>}
              <span className={'nf-time' + (n.read ? '' : ' new')}> · {ago(n.createdAt)}</span>
            </span>
          </button>
          {n.type === 'roleinvite' && n.invite && (
            <div className="nf-actions">
              {n.answered ? (
                <span className="nf-done">{n.answered === 'accepted' ? 'You accepted this invitation' : n.answered === 'rejected' ? 'You declined this invitation' : 'This invitation is no longer available'}</span>
              ) : (
                <>
                  <button className="primary" onClick={() => answer(n, true)}>Accept</button>
                  <button className="nf-ghost" onClick={() => answer(n, false)}>Decline</button>
                </>
              )}
            </div>
          )}
        </div>
        <div className="nf-more">
          {!n.read && <span className="nf-dot" aria-label="Unread" />}
          <button className="nf-dots" aria-label="Notification options" aria-expanded={menu === n._id} onClick={() => setMenu(menu === n._id ? null : n._id)}>
            <Ic size={18} fill="currentColor"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></Ic>
          </button>
          {menu === n._id && (
            <div className="nf-menu card" role="menu">
              {!n.read && (
                <button role="menuitem" className="nf-mi" onClick={() => { markRead([n._id]); setMenu(null); }}>
                  <Ic d={I.check} size={16} /> Mark as read
                </button>
              )}
              <button role="menuitem" className="nf-mi danger" onClick={() => { remove(n._id); setMenu(null); }}>
                <Ic d={I.x} size={16} /> Remove this notification
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className="left">
        <SearchBar open={open} />
      </aside>

      <main>
        <div className="card nf-box">
          <div className="nf-top">
            <h2>Notifications</h2>
            <button className="link" disabled={!unread.length} onClick={() => markRead(unread)}>
              Mark all as read
            </button>
          </div>
          <PushToggle />
          <div className="nf-filter">
            <button className={!onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(false)}>All</button>
            <button className={onlyUnread ? 'on' : ''} onClick={() => setOnlyUnread(true)}>
              Unread{unread.length ? ` (${unread.length})` : ''}
            </button>
          </div>
          {err && <p className="err">{err}</p>}
          {ns === null && <SkRows />}
          {ns === false && <p className="err">Could not load notifications.</p>}
          {ns && list.length === 0 && (
            <div className="nf-empty">
              <span className="nf-icon blue"><Ic d={I.bell} size={22} /></span>
              <b>You're all caught up</b>
              <span className="mute">{onlyUnread ? 'No unread notifications.' : 'No notifications yet.'}</span>
            </div>
          )}
          {groups.map(([label, items]) => (
            <section key={label}>
              <h3 className="nf-group">{label}</h3>
              {items.map(row)}
            </section>
          ))}
          {list.length > limit && (
            <button className="nf-prev" onClick={() => setLimit((l) => l + 15)}>See previous notifications</button>
          )}
        </div>
      </main>
    </>
  );
}
