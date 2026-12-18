import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';
import { SkRows } from '../ui/Skeleton';
import { Avatar } from '../ui/Avatar';
import { Ic, ICON_PATHS } from '../ui/Icon';
import { SearchBar } from '../search/SearchBar';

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

const TABS = [
  ['all', 'All'],
  ['posts', 'Posts'],
  ['social', 'Follows'],
  ['lost', 'Lost & Found'],
  ['help', 'Help'],
  ['system', 'System']
];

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
  if (n.type === 'roleinvite') return `Role offered: ${n.inviteRole === 'moderator' ? 'Moderator' : 'Admin'}`;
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

const PREFS = 'ntPrefs';
const DEFAULTS = { unread: false, likes: true, follows: true, system: true };

function Toggle({ on, set, label }) {
  return (
    <label className="nf-toggle">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <span className="nf-switch" aria-hidden="true" />
      {label}
    </label>
  );
}

export function Notifications({ go, onUnread, setMe, open }) {
  const [ns, setNs] = useState(null); // null = loading, false = failed
  const [tab, setTab] = useState('all');
  const [err, setErr] = useState('');
  const [prefs, setPrefs] = useState(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage[PREFS] || '{}') };
    } catch {
      return DEFAULTS;
    }
  });
  const pref = (k) => (v) => setPrefs((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    localStorage[PREFS] = JSON.stringify(prefs);
  }, [prefs]);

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

  const all = ns || [];
  const unread = all.filter((n) => !n.read).map((n) => n._id);
  const passes = (n) =>
    (!prefs.unread || !n.read) &&
    (prefs.likes || !['like', 'commentreact', 'itemreact', 'helpreact'].includes(n.type)) &&
    (prefs.follows || n.type !== 'follow') &&
    (prefs.system || kind(n.type)[3] !== 'system' || n.type === 'roleinvite');
  const filtered = all.filter(passes);
  const count = (t) => filtered.filter((n) => t === 'all' || kind(n.type)[3] === t).length;
  const shown = filtered.filter((n) => tab === 'all' || kind(n.type)[3] === tab);

  // unread first under "New", then the rest grouped by day
  const groups = [];
  const add = (label, n) => {
    const g = groups.find((x) => x.label === label);
    g ? g.items.push(n) : groups.push({ label, items: [n] });
  };
  shown.filter((n) => !n.read).forEach((n) => add('New', n));
  shown.filter((n) => n.read).forEach((n) => add(dayKey(n.createdAt), n));

  const row = (n) => {
    const [msg, icon, color] = kind(n.type);
    const sub = subline(n);
    return (
      <div key={n._id} className={'nf-row' + (n.read ? '' : ' unread')}>
        <button className="nf-open" onClick={() => press(n)}>
          <span className={'nf-icon ' + color}>
            <Ic d={icon} size={18} />
          </span>
          <span className="nf-text">
            <span className="nf-line">
              {plain(n) || (
                <>
                  <b>{n.from?.name || 'Someone'}</b> {msg}
                </>
              )}
            </span>
            {sub && <span className="nf-sub">{sub}</span>}
          </span>
          <span className="nf-meta">
            <span className="nf-time">{ago(n.createdAt)}</span>
            {!n.read && <span className="nf-dot" aria-label="Unread" />}
          </span>
        </button>
        {n.type === 'roleinvite' && n.invite && (
          <div className="nf-actions">
            {n.answered ? (
              <span className="nf-done">{n.answered === 'accepted' ? 'Accepted' : n.answered === 'rejected' ? 'Declined' : 'No longer available'}</span>
            ) : (
              <>
                <button className="primary" onClick={() => answer(n, true)}>Accept</button>
                <button className="nf-ghost" onClick={() => answer(n, false)}>Decline</button>
              </>
            )}
          </div>
        )}
        <button className="nf-x" aria-label="Remove notification" title="Remove" onClick={() => remove(n._id)}>
          <Ic d={I.x} size={14} />
        </button>
      </div>
    );
  };

  return (
    <>
      <aside className="left">
        <SearchBar open={open} />
        <div className="card nf-side">
          <div className="nf-big">{unread.length}</div>
          <div className="mute">unread of {all.length} notifications</div>
        </div>
      </aside>

      <main>
        <div className="card nf-top">
          <h2>Notifications</h2>
          <button className="nf-pill" disabled={!unread.length} onClick={() => markRead(unread)}>
            <Ic d={I.check} size={14} /> Mark all as read
          </button>
        </div>
        <div className="card nf-tabs" role="tablist">
          {TABS.map(([k, t]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={'nf-tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {t}
              {count(k) > 0 && <span className="nf-n">{count(k)}</span>}
            </button>
          ))}
        </div>
        {err && <p className="err">{err}</p>}
        {ns === null && <SkRows />}
        {ns === false && <p className="err">Could not load notifications.</p>}
        {ns && shown.length === 0 && (
          <div className="card nf-empty">
            <span className="nf-icon blue"><Ic d={I.bell} size={20} /></span>
            <b>You're all caught up</b>
            <span className="mute">{prefs.unread ? 'No unread notifications here.' : 'Nothing here yet.'}</span>
          </div>
        )}
        {groups.length > 0 && (
          <div className="card nf-list">
            {groups.map((g) => (
              <section key={g.label}>
                <h3 className="nf-group">{g.label}</h3>
                {g.items.map(row)}
              </section>
            ))}
          </div>
        )}
      </main>

      <aside className="right">
        <div className="card">
          <h3>Filter</h3>
          <Toggle on={prefs.unread} set={pref('unread')} label="Unread only" />
          <Toggle on={prefs.likes} set={pref('likes')} label="Include likes and reactions" />
          <Toggle on={prefs.follows} set={pref('follows')} label="Include follows" />
          <Toggle on={prefs.system} set={pref('system')} label="Include system notices" />
        </div>
        <div className="card">
          <h3>Tip</h3>
          <p className="mute nf-tip">Click a notification to open it. Your filter choices are saved on this device.</p>
        </div>
      </aside>
    </>
  );
}
