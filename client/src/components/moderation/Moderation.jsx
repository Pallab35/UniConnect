import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';
import { SkPosts, SkRows } from '../ui/Skeleton';
import { Avatar } from '../ui/Avatar';
import { Ic, ICON_PATHS } from '../ui/Icon';

// What kind of problem an item is, from the AI verdict ("spam: ...") or user reports.
const kindOf = (it) => {
  const v = (it.flagReason || '').split(':')[0];
  if (v === 'spam') return ['Spam', 'high'];
  if (v === 'inappropriate') return ['Inappropriate', 'high'];
  return ['Reported', 'med'];
};
const isAi = (it) => !!it.autoFlagged;
const reportsOf = (it) => (it.reports || []).length;

const FILTERS = [
  ['all', 'All', () => true],
  ['ai', 'AI flagged', isAi],
  ['reported', 'User reported', (it) => reportsOf(it) > 0]
];

const GUIDELINES = [
  ['Spam and scams', 'Ads, phishing links, fake giveaways and repeated promotion are removed.'],
  ['Harassment', 'Threats, insults and hate towards anyone are removed.'],
  ['Academic misconduct', 'Selling or sharing exam answers and assignments is not allowed.'],
  ['When unsure', 'Approve normal student life: questions, memes, complaints and club news are fine.']
];

function QueueItem({ it, open, decide }) {
  const [label, sev] = kindOf(it);
  const n = reportsOf(it);
  return (
    <div className="card md-item">
      <div className="md-head">
        <button className="md-who" onClick={() => it.author && open(it.author.username)}>
          <Avatar size={40} user={it.author} />
          <span className="ptext">
            <b>{it.author ? it.author.name : 'Deleted user'}</b>
            <span className="mute">
              {it.kind === 'comment' ? 'Commented' : 'Posted'} {ago(it.createdAt)} ago
            </span>
          </span>
        </button>
        <span className={'md-pill ' + sev}>{label}</span>
      </div>
      <p className="md-text">{it.text || <i className="mute">(image only)</i>}</p>
      <div className="md-foot">
        {isAi(it) && (
          <span className="md-chip" title={it.flagReason}>
            <Ic d={ICON_PATHS.spark} size={14} />
            {it.flagBy === 'rules' ? 'Rule check' : 'Gemini'}
            {it.flagScore ? ` confidence ${Math.round(it.flagScore * 100)}%` : ' flagged'}
          </span>
        )}
        {n > 0 && <span className="mute">{n} user report{n === 1 ? '' : 's'}</span>}
        {it.reviewed && <span className="mute">{it.flagged ? 'Removed' : 'Approved'}</span>}
        <span className="grow" />
        {(!it.reviewed || it.flagged) && (
          <button className="md-ok" onClick={() => decide(it, false)}>
            <Ic d={ICON_PATHS.check} size={14} /> {it.reviewed ? 'Restore' : 'Approve'}
          </button>
        )}
        {(!it.reviewed || !it.flagged) && (
          <button className="md-no" onClick={() => decide(it, true)}>
            <Ic d={ICON_PATHS.x} size={14} /> Remove
          </button>
        )}
      </div>
    </div>
  );
}

function Queue({ items, open, reload }) {
  const [filter, setFilter] = useState('all');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const pool = (items || []).filter((it) => !!it.reviewed === done);
  const shown = pool.filter(FILTERS.find((f) => f[0] === filter)[2]);

  const decide = async (it, flagged) => {
    try {
      await api(`/mod/${it.kind}s/${it._id}/flag`, 'POST', { flagged });
      setErr('');
      reload();
    } catch (x) {
      setErr(x.message);
    }
  };

  return (
    <>
      <div className="md-title">
        <div>
          <h2>{done ? 'Resolved' : 'Review queue'}</h2>
          <div className="mute">Posts and comments flagged by AI or reported by students.</div>
        </div>
        <div className="md-filters">
          {FILTERS.map(([k, t, f]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {t} ({pool.filter(f).length})
            </button>
          ))}
        </div>
      </div>
      <button className="link md-switch" onClick={() => setDone(!done)}>
        {done ? '← Back to the review queue' : 'Show resolved items →'}
      </button>
      {err && <p className="err">{err}</p>}
      {items === null && <SkPosts n={2} />}
      {items === false && <p className="err">Could not load the review queue.</p>}
      {items && shown.length === 0 && (
        <div className="card mute">{done ? 'Nothing resolved yet.' : 'Nothing to review. All clear!'}</div>
      )}
      {shown.map((it) => (
        <QueueItem key={it.kind + it._id} it={it} open={open} decide={decide} />
      ))}
    </>
  );
}

function Stats({ open }) {
  const [s, setS] = useState(null);
  useEffect(() => {
    api('/admin/stats').then(setS).catch(() => setS(false));
  }, []);
  if (s === null) return <SkRows n={3} />;
  if (s === false) return <p className="err">Could not load user stats.</p>;
  const tiles = [
    ['Total users', s.users.total],
    ['Students', s.users.student],
    ['Moderators', s.users.moderator],
    ['Admins', s.users.admin],
    ['New this week', s.users.newThisWeek],
    ['Open to collaborate', s.users.openToCollab]
  ];
  const content = [
    ['Posts', s.content.posts],
    ['Comments', s.content.comments],
    ['Events', s.content.events],
    ['Lost & Found reports', s.content.lost],
    ['Help requests', s.content.help],
    ['Waiting for review', s.pendingReview],
    ['Pending invitations', s.pendingInvites]
  ];
  return (
    <>
      <div className="md-title">
        <div>
          <h2>User stats</h2>
          <div className="mute">How many people use UniConnect and what they share.</div>
        </div>
      </div>
      <div className="md-tiles">
        {tiles.map(([t, n]) => (
          <div key={t} className="card md-tile">
            <b>{n}</b>
            <span className="mute">{t}</span>
          </div>
        ))}
      </div>
      <div className="card">
        <h3 className="side">Content</h3>
        {content.map(([t, n]) => (
          <div key={t} className="md-line">
            <span>{t}</span>
            <b>{n}</b>
          </div>
        ))}
      </div>
      <div className="card">
        <h3 className="side">Newest members</h3>
        {s.recent.map((u) => (
          <button key={u._id} className="md-user" onClick={() => open(u.username)}>
            <Avatar size={34} user={u} />
            <span className="ptext grow">
              <b>{u.name}</b>
              <span className="mute">@{u.username} · joined {ago(u.createdAt)} ago</span>
            </span>
            <span className={'md-role ' + u.role}>{u.role}</span>
          </button>
        ))}
      </div>
    </>
  );
}

const STATUS = { pending: ['Waiting', 'med'], accepted: ['Accepted', 'low'], rejected: ['Rejected', 'high'], cancelled: ['Cancelled', ''] };

function Invites({ open, onChange }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [role, setRole] = useState('admin');
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState(['', '']);

  const load = () => api('/admin/invites').then(setList).catch(() => setList(false));
  useEffect(() => {
    load();
  }, []);

  // empty search lists the newest students; typing searches everyone
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setTimeout(
      () => api('/admin/users?q=' + encodeURIComponent(q.trim())).then(setFound).catch(() => setFound([])),
      q.trim() ? 250 : 0
    );
    return () => clearTimeout(t);
  }, [q, tick]);
  const pendingFor = new Set((list || []).filter((i) => i.status === 'pending' && i.to).map((i) => i.to._id));

  const send = async (u) => {
    try {
      await api('/admin/invites', 'POST', { userId: u._id, role });
      setMsg(['ok', `Invitation sent to ${u.name}. They can accept or reject it from their notifications.`]);
      setQ('');
      setTick((n) => n + 1);
      load();
      onChange();
    } catch (x) {
      setMsg(['err', x.message]);
    }
  };

  const cancel = async (inv) => {
    try {
      await api('/admin/invites/' + inv._id, 'DELETE');
      load();
      onChange();
    } catch (x) {
      setMsg(['err', x.message]);
    }
  };

  return (
    <>
      <div className="md-title">
        <div>
          <h2>Admin invitations</h2>
          <div className="mute">Invite someone to help run UniConnect. Their role changes only after they accept.</div>
        </div>
      </div>
      <div className="card">
        <div className="row md-invite">
          <input className="grow" placeholder="Search by name, username or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role to offer">
            <option value="admin">as Admin</option>
            <option value="moderator">as Moderator</option>
          </select>
        </div>
        {msg[1] && <p className={msg[0] === 'err' ? 'err' : 'md-okmsg'}>{msg[1]}</p>}
        <p className="mute md-hint">{q.trim() ? `Results for "${q.trim()}"` : 'Newest students'}</p>
        {found.length === 0 && <p className="mute">No users found.</p>}
        {found.map((u) => (
          <div key={u._id} className="md-user">
            <Avatar size={34} user={u} />
            <span className="ptext grow">
              <b>{u.name}</b>
              <span className="mute">@{u.username}{u.department ? ' · ' + u.department : ''}</span>
            </span>
            <span className={'md-role ' + u.role}>{u.role}</span>
            {pendingFor.has(u._id) ? (
              <span className="md-pill med">Invited</span>
            ) : (
              <button className="primary" disabled={u.role === role} onClick={() => send(u)}>
                Invite
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="card">
        <h3 className="side">Sent invitations</h3>
        {list === null && <SkRows n={2} />}
        {list === false && <p className="err">Could not load invitations.</p>}
        {list && list.length === 0 && <p className="mute">No invitations sent yet.</p>}
        {(list || []).map((inv) => (
          <div key={inv._id} className="md-user">
            <button className="md-who grow" onClick={() => inv.to && open(inv.to.username)}>
              <Avatar size={34} user={inv.to} />
              <span className="ptext">
                <b>{inv.to ? inv.to.name : 'Deleted user'}</b>
                <span className="mute">
                  as {inv.role} · by {inv.from ? inv.from.name : 'unknown'} · {ago(inv.createdAt)} ago
                </span>
              </span>
            </button>
            <span className={'md-pill ' + STATUS[inv.status][1]}>{STATUS[inv.status][0]}</span>
            {inv.status === 'pending' && (
              <button className="link danger" onClick={() => cancel(inv)}>
                Cancel
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

export function Moderation({ me, open }) {
  const isAdmin = me.role === 'admin';
  const [items, setItems] = useState(null); // null = loading, false = failed
  const [sec, setSec] = useState('queue');
  const [invites, setInvites] = useState(0);
  const load = () => api('/mod/reports').then(setItems).catch(() => setItems(false));
  const loadInvites = () => {
    if (!isAdmin) return;
    api('/admin/invites')
      .then((l) => setInvites(l.filter((i) => i.status === 'pending').length))
      .catch(() => {});
  };

  useEffect(() => {
    load();
    loadInvites();
  }, []);

  const all = items || [];
  const pending = all.filter((it) => !it.reviewed);
  const resolved = all.filter((it) => it.reviewed);
  const nav = [
    ['queue', 'Review queue', ICON_PATHS.flag, pending.length],
    ...(isAdmin
      ? [
          ['stats', 'User stats', ICON_PATHS.users, 0],
          ['invites', 'Admin invitations', ICON_PATHS.invite, invites]
        ]
      : []),
    ['rules', 'Guidelines', ICON_PATHS.shield, 0]
  ];
  const sevs = [
    ['Spam', 'high'],
    ['Inappropriate', 'high'],
    ['Reported', 'med']
  ];

  return (
    <>
      <aside className="left">
        <div className="card md-nav">
          <span className="md-badge">{isAdmin ? 'Admin' : 'Moderator'}</span>
          {nav.map(([k, t, d, n]) => (
            <button key={k} className={'md-navbtn' + (sec === k ? ' on' : '')} aria-pressed={sec === k} onClick={() => setSec(k)}>
              <Ic d={d} size={20} />
              <span className="grow">{t}</span>
              {n > 0 && <span className="md-count">{n}</span>}
            </button>
          ))}
        </div>
      </aside>

      <main>
        {sec === 'queue' && <Queue items={items} open={open} reload={load} />}
        {sec === 'stats' && isAdmin && <Stats open={open} />}
        {sec === 'invites' && isAdmin && <Invites open={open} onChange={loadInvites} />}
        {sec === 'rules' && (
          <>
            <div className="md-title">
              <div>
                <h2>Guidelines</h2>
                <div className="mute">What to approve and what to remove.</div>
              </div>
            </div>
            {GUIDELINES.map(([t, d]) => (
              <div key={t} className="card">
                <b>{t}</b>
                <p className="mute">{d}</p>
              </div>
            ))}
          </>
        )}
      </main>

      <aside className="right">
        <div className="card">
          <h3>Overview</h3>
          {[
            ['Pending', pending.length],
            ['Resolved', resolved.length],
            ['AI flagged', pending.filter(isAi).length]
          ].map(([t, n]) => (
            <div key={t} className="md-line">
              <span className="mute">{t}</span>
              <b>{n}</b>
            </div>
          ))}
        </div>
        <div className="card">
          <h3>Severity</h3>
          {sevs.map(([t, c]) => (
            <div key={t} className="md-line">
              <span className={'md-pill ' + c}>{t}</span>
              <b>{pending.filter((it) => kindOf(it)[0] === t).length}</b>
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}
