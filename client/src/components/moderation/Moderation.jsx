import { useLive } from '../../utils/live';
import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';

const since = (d) => (ago(d) === 'now' ? 'just now' : ago(d) + ' ago');
import { SkPosts, SkRows } from '../ui/Skeleton';
import { Avatar } from '../ui/Avatar';
import { Ic, ICON_PATHS } from '../ui/Icon';
import { PostVideo } from '../feed/Post';

const BAD = ['spam', 'inappropriate'];
// AI matched: Gemini (or the rule check) thinks it is spam/inappropriate with 50%+ confidence.
const aiMatched = (it) => BAD.includes(it.aiVerdict) && it.aiScore >= 0.5;
const pct = (n) => Math.round((n || 0) * 100) + '%';

// What kind of problem an item is, from the AI verdict or user reports.
const kindOf = (it) => {
  const v = aiMatched(it) ? it.aiVerdict : (it.flagReason || '').split(':')[0];
  if (v === 'spam') return ['Spam', 'high'];
  if (v === 'inappropriate') return ['Inappropriate', 'high'];
  return ['Reported', 'med'];
};
const isAi = (it) => !!it.autoFlagged || aiMatched(it);
const reportsOf = (it) => (it.reports || []).length;

const FILTERS = [
  ['all', 'All', () => true],
  ['ai', 'AI matched', isAi],
  ['reported', 'User reported', (it) => reportsOf(it) > 0]
];

const ROLE_HELP = [
  ['Student', 'Everyone starts here. Can post, comment, follow, chat, use Events, Lost & Found and Academic Help, and report posts.'],
  ['Moderator', 'Everything a student can do, plus the Moderator panel: review the queue and approve or remove reported or AI-flagged posts and comments.'],
  ['Admin', 'Everything a moderator can do, plus User stats and Admin invitations: invite users to become a moderator or admin. A role only changes after the user accepts.']
];

const GUIDELINES = [
  ['Spam and scams', 'Ads, phishing links, fake giveaways and repeated promotion are removed.'],
  ['Harassment', 'Threats, insults and hate towards anyone are removed.'],
  ['Academic misconduct', 'Selling or sharing exam answers and assignments is not allowed.'],
  ['When unsure', 'Approve normal student life: questions, memes, complaints and club news are fine.']
];

// The AI result for one item: "AI matched · Spam 92%" with Gemini's reason.
function AiResult({ it }) {
  const by = it.aiBy === 'rules' || (!it.aiBy && it.flagBy === 'rules') ? 'Rule check' : 'Gemini';
  if (aiMatched(it) || it.autoFlagged) {
    const verdict = it.aiVerdict || (it.flagReason || '').split(':')[0] || 'flagged';
    const score = it.aiScore || it.flagScore;
    const reason = it.aiReason || (it.flagReason || '').split(':').slice(1).join(':').trim();
    return (
      <div className={'md-ai ' + (it.autoFlagged ? 'hid' : '')}>
        <span className="md-ai-top">
          <Ic d={ICON_PATHS.spark} size={14} />
          <b>AI matched</b>
          <span className="md-ai-v">{verdict} {score ? pct(score) : ''}</span>
          <span className="mute">by {by}</span>
          {it.autoFlagged && !it.reviewed && <span className="md-ai-tag">Hidden from feed</span>}
        </span>
        {reason && <span className="md-ai-why">{reason}</span>}
      </div>
    );
  }
  if (it.aiAt) {
    return (
      <div className="md-ai ok">
        <span className="md-ai-top">
          <Ic d={ICON_PATHS.check} size={14} />
          <b>AI: looks fine</b>
          <span className="mute">by {by}{it.aiVerdict !== 'ok' && it.aiScore ? ` · ${it.aiVerdict} ${pct(it.aiScore)}` : ''}</span>
        </span>
        {it.aiReason && <span className="md-ai-why">{it.aiReason}</span>}
      </div>
    );
  }
  return null;
}

// Shows whether Gemini is really working, so a missing or broken key is easy to spot.
function AiStatus({ tick }) {
  const [s, setS] = useState(null);
  useEffect(() => {
    const load = () => api('/mod/ai-status').then(setS).catch(() => setS(null));
    load();
    const t = setInterval(load, 10000); // keeps it fresh after a server restart or key change
    return () => clearInterval(t);
  }, [tick]);
  if (!s) return null;
  const [cls, title, text] = !s.on
    ? ['off', 'Gemini is off', 'Add GEMINI_API_KEY to server/.env and restart the server. Until then the simple rule check is used.']
    : s.busy
      ? ['busy', 'Gemini is busy', "Google's servers are overloaded right now. The key works. Posts are checked by the rule check for now and re-checked by Gemini automatically every 2 minutes."]
      : s.ok === false
      ? ['bad', 'Gemini is not working', (s.error || 'Unknown error') + ' The simple rule check is used for now.']
      : s.ok
        ? ['good', 'Gemini is active', `Model ${s.model}. New posts, photos and comments are checked automatically.`]
        : ['', 'Checking Gemini...', 'Testing the key with Google. This takes a few seconds after the server starts.'];
  return (
    <div className={'card md-aistat ' + cls}>
      <span className="md-dot" />
      <span className="ptext">
        <b>{title}</b>
        <span className="mute">{text}</span>
      </span>
    </div>
  );
}

function QueueItem({ it, open, decide, recheck }) {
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
              {it.kind === 'comment' ? 'Commented' : 'Posted'} {since(it.createdAt)}
            </span>
          </span>
        </button>
        <span className={'md-pill ' + sev}>{label}</span>
      </div>
      {it.text && <p className="md-text">{it.text}</p>}
      {it.kind === 'post' && it.hasImage && (
        <img className="pimg md-img" alt="Post photo" loading="lazy" src={`/api/posts/${it._id}/image`} />
      )}
      {it.kind === 'post' && it.hasVideo && <PostVideo post={it} />}
      {it.repostOf && typeof it.repostOf === 'object' && (
        <div className="md-repost">
          <span className="mute">Shared a post by {it.repostOf.author ? it.repostOf.author.name : 'a deleted user'}</span>
          {it.repostOf.text && <p className="md-text">{it.repostOf.text}</p>}
          {it.repostOf.hasImage && (
            <img className="pimg md-img" alt="Shared post photo" loading="lazy" src={`/api/posts/${it.repostOf._id}/image`} />
          )}
          {it.repostOf.hasVideo && <PostVideo post={it.repostOf} />}
        </div>
      )}
      {!it.text && !it.hasImage && !it.hasVideo && !it.repostOf && <p className="md-text mute">(no text)</p>}
      <AiResult it={it} />
      <div className="md-foot">
        {n > 0 && <span className="mute">{n} user report{n === 1 ? '' : 's'}</span>}
        {it.reviewed && <span className="mute">{it.flagged ? 'Removed' : 'Approved'}</span>}
        <span className="grow" />
        <button className="md-recheck" disabled={it.checking} onClick={() => recheck(it)} title="Run the AI check again">
          <Ic d={ICON_PATHS.spark} size={14} /> {it.checking ? 'Checking...' : it.aiAt ? 'Re-check' : 'Check with AI'}
        </button>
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
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const pool = (items || []).filter(
    (it) =>
      !!it.reviewed === done &&
      (!needle ||
        [it.text, it.author?.name, it.author?.username, it.flagReason, it.aiReason, it.aiVerdict].some((t) => (t || '').toLowerCase().includes(needle)))
  );
  const shown = pool.filter(FILTERS.find((f) => f[0] === filter)[2]);

  const [checking, setChecking] = useState({});
  const [tick, setTick] = useState(0);
  const recheck = async (it) => {
    setChecking((c) => ({ ...c, [it._id]: true }));
    try {
      await api(`/mod/${it.kind}s/${it._id}/ai-check`, 'POST');
      setErr('');
    } catch (x) {
      setErr(x.message);
    }
    setChecking((c) => ({ ...c, [it._id]: false }));
    setTick((t) => t + 1);
    reload();
  };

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
          <div className="mute">Posts and comments matched by AI or reported by students.</div>
        </div>
        <div className="md-filters">
          {FILTERS.map(([k, t, f]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {t} ({pool.filter(f).length})
            </button>
          ))}
        </div>
      </div>
      <AiStatus tick={tick + (items ? items.length : 0)} />
      <input className="md-find md-search" type="search" placeholder="Search by author, username or text" value={q} onChange={(e) => setQ(e.target.value)} />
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
        <QueueItem key={it.kind + it._id} it={{ ...it, checking: checking[it._id] }} open={open} decide={decide} recheck={recheck} />
      ))}
    </>
  );
}

const ROLES = [['all', 'All'], ['student', 'Students'], ['moderator', 'Moderators'], ['admin', 'Admins']];

function UserSearch({ open }) {
  const [q, setQ] = useState('');
  const [r, setR] = useState('all');
  const [list, setList] = useState(null);
  useEffect(() => {
    const t = setTimeout(
      () => api(`/admin/users?role=${r}&q=${encodeURIComponent(q.trim())}`).then(setList).catch(() => setList(false)),
      q.trim() ? 250 : 0
    );
    return () => clearTimeout(t);
  }, [q, r]);
  return (
    <div className="card">
      <h3 className="side">Find users</h3>
      <input className="md-find" type="search" placeholder="Search by name, username, email or department" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="md-filters md-roles">
        {ROLES.map(([k, t]) => (
          <button key={k} className={r === k ? 'on' : ''} onClick={() => setR(k)}>{t}</button>
        ))}
      </div>
      {list === null && <SkRows n={2} />}
      {list === false && <p className="err">Could not load users.</p>}
      {list && list.length === 0 && <p className="mute">No users found.</p>}
      {(list || []).map((u) => (
        <button key={u._id} className="md-user" onClick={() => open(u.username)}>
          <Avatar size={34} user={u} />
          <span className="ptext grow">
            <b>{u.name}</b>
            <span className="mute">@{u.username}{u.department ? ' · ' + u.department : ''}</span>
          </span>
          <span className={'md-role ' + (u.role || 'student')}>{u.role || 'student'}</span>
        </button>
      ))}
    </div>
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
      <UserSearch open={open} />
      <div className="card">
        <h3 className="side">Newest members</h3>
        {s.recent.map((u) => (
          <button key={u._id} className="md-user" onClick={() => open(u.username)}>
            <Avatar size={34} user={u} />
            <span className="ptext grow">
              <b>{u.name}</b>
              <span className="mute">@{u.username} · joined {since(u.createdAt)}</span>
            </span>
            <span className={'md-role ' + u.role}>{u.role}</span>
          </button>
        ))}
      </div>
    </>
  );
}

const STATUS = { pending: ['Waiting', 'med'], accepted: ['Accepted', 'low'], rejected: ['Rejected', 'high'], cancelled: ['Cancelled', ''] };

function Invites({ open, onChange, me }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [role, setRole] = useState('admin');
  const [list, setList] = useState(null);
  const [msg, setMsg] = useState(['', '']);
  const [confirm, setConfirm] = useState(null); // user picked, waiting for "Send invitation"
  const [demote, setDemote] = useState(null); // staff member picked, waiting for "Remove role"
  const [suspend, setSuspend] = useState(null); // student picked, waiting for "Suspend"
  const [team, setTeam] = useState([]);
  const loadTeam = () =>
    Promise.all([api('/admin/users?role=admin'), api('/admin/users?role=moderator')])
      .then(([a, m]) => setTeam([...a, ...m]))
      .catch(() => setTeam([]));
  useEffect(() => {
    loadTeam();
  }, []);

  const removeRole = async (u) => {
    try {
      await api(`/admin/users/${u._id}/remove-role`, 'POST');
      setDemote(null);
      setMsg(['ok', `${u.name} is now a student.`]);
      setTick((n) => n + 1);
      loadTeam();
      onChange();
    } catch (x) {
      setMsg(['err', x.message]);
    }
  };

  // suspend: logged out everywhere, cannot log in, cannot be messaged; lift: back to normal
  const setBan = async (u, on) => {
    try {
      await api(`/admin/users/${u._id}/${on ? 'ban' : 'unban'}`, 'POST', on ? { reason: suspend?.reason || '' } : undefined);
      setSuspend(null);
      setMsg(['ok', on ? `${u.name} is suspended and has been logged out.` : `${u.name} can use UniConnect again.`]);
      setTick((n) => n + 1);
      onChange();
    } catch (x) {
      setMsg(['err', x.message]);
    }
  };

  const suspendBox = suspend && (
    <div className="md-confirm danger-box">
      <b>Suspend {suspend.name}?</b>
      <p className="mute">
        They are logged out on every device straight away and cannot log in, send messages or get notifications
        until you lift the suspension. Their posts stay up; remove any that break the rules from the review queue.
      </p>
      <input className="md-find" placeholder="Reason (only admins see it)" maxLength={300} value={suspend.reason || ''}
        onChange={(e) => setSuspend({ ...suspend, reason: e.target.value })} />
      <div className="row">
        <button className="md-no" onClick={() => setBan(suspend, true)}>Suspend</button>
        <button onClick={() => setSuspend(null)}>Cancel</button>
      </div>
    </div>
  );

  const staffRow = (u, where) =>
    u._id === me._id ? (
      <span className="mute">You</span>
    ) : (
      <button className="link danger" onClick={() => { setMsg(['', '']); setConfirm(null); setDemote({ ...u, where }); }}>
        Remove role
      </button>
    );

  const demoteBox = (where) => demote && demote.where === where && (
    <div className="md-confirm danger-box">
      <b>Remove {demote.name}'s {demote.role} role?</b>
      <p className="mute">
        They go back to being a student straight away and lose access to the {demote.role === 'admin' ? 'Admin' : 'Moderator'} panel.
        They get a notification. You can invite them again later.
      </p>
      <div className="row">
        <button className="md-no" onClick={() => removeRole(demote)}>Remove role</button>
        <button onClick={() => setDemote(null)}>Cancel</button>
      </div>
    </div>
  );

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
      setConfirm(null);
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
        <h3 className="side">How roles work</h3>
        {ROLE_HELP.map(([t, d]) => (
          <div key={t} className="md-rolehelp">
            <span className={'md-role ' + t.toLowerCase()}>{t}</span>
            <p className="mute">{d}</p>
          </div>
        ))}
      </div>
      <div className="card">
        <h3 className="side">Search and invite</h3>
        <input
          className="md-find"
          type="search"
          placeholder="Search by name, username, email or department"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="md-filters md-roles" role="group" aria-label="Role to offer">
          <span className="mute">Invite as</span>
          {[['admin', 'Admin'], ['moderator', 'Moderator']].map(([k, t]) => (
            <button key={k} className={role === k ? 'on' : ''} onClick={() => { setRole(k); setConfirm(null); }}>{t}</button>
          ))}
        </div>
        {msg[1] && <p className={msg[0] === 'err' ? 'err' : 'md-okmsg'}>{msg[1]}</p>}
        {confirm && (
          <div className="md-confirm">
            <b>Invite {confirm.name} as {role === 'admin' ? 'an Admin' : 'a Moderator'}?</b>
            <p className="mute">{ROLE_HELP.find(([t]) => t.toLowerCase() === role)[1]}</p>
            <p className="mute">
              {confirm.name} is now {confirm.role === 'admin' ? 'an admin' : confirm.role === 'moderator' ? 'a moderator' : 'a student'}.
              They get a notification and their role changes only if they accept.
            </p>
            <div className="row">
              <button className="primary" onClick={() => send(confirm)}>Send invitation</button>
              <button onClick={() => setConfirm(null)}>Cancel</button>
            </div>
          </div>
        )}
        {demoteBox('search')}
        {suspendBox}
        <p className="mute md-hint">{q.trim() ? `Results for "${q.trim()}" (all roles)` : 'Newest students. Search to find anyone.'}</p>
        {found.length === 0 && <p className="mute">No users found.</p>}
        {found.map((u) => (
          <div key={u._id} className="md-user">
            <Avatar size={34} user={u} />
            <span className="ptext grow">
              <b>{u.name}</b>
              <span className="mute">@{u.username}{u.department ? ' · ' + u.department : ''}</span>
            </span>
            <span className={'md-role ' + u.role}>{u.role}</span>
            {['admin', 'moderator'].includes(u.role) && staffRow(u, 'search')}
            {u.role === 'student' && u._id !== me._id && (u.banned ? (
              <>
                <span className="md-pill high">Suspended</span>
                <button className="link" onClick={() => setBan(u, false)}>Lift</button>
              </>
            ) : (
              <button className="link danger" onClick={() => { setMsg(['', '']); setConfirm(null); setSuspend(u); }}>Suspend</button>
            ))}
            {u.banned ? null : pendingFor.has(u._id) ? (
              <span className="md-pill med">Invited</span>
            ) : (
              <button className="primary" disabled={u.role === role} onClick={() => { setMsg(['', '']); setConfirm(u); }}>
                Invite
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="card">
        <h3 className="side">Current team</h3>
        <p className="mute md-hint">Admins and moderators. Remove a role to make someone a student again.</p>
        {demoteBox('team')}
        {team.length === 0 && <p className="mute">No admins or moderators found.</p>}
        {team.map((u) => (
          <div key={u._id} className="md-user">
            <button className="md-who grow" onClick={() => open(u.username)}>
              <Avatar size={34} user={u} />
              <span className="ptext">
                <b>{u.name}</b>
                <span className="mute">@{u.username}</span>
              </span>
            </button>
            <span className={'md-role ' + u.role}>{u.role}</span>
            {staffRow(u, 'team')}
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
                  as {inv.role} · by {inv.from ? inv.from.name : 'unknown'} · {since(inv.createdAt)}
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
  // reports, AI flags, decisions by other staff and invitation answers show up live
  useLive((d) => ['mod', 'reports', 'admin', 'invites'].includes(d.area) || (d.area === 'posts' && /report|comments$/.test(d.path)), () => {
    load();
    loadInvites();
  }, 800);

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
        {sec === 'invites' && isAdmin && <Invites open={open} onChange={loadInvites} me={me} />}
        {sec === 'rules' && (
          <>
            <div className="md-title">
              <div>
                <h2>Guidelines</h2>
                <div className="mute">Who can do what, and what to approve or remove.</div>
              </div>
            </div>
            <div className="card">
              <h3 className="side">How roles work</h3>
              {ROLE_HELP.map(([t, d]) => (
                <div key={t} className="md-rolehelp">
                  <span className={'md-role ' + t.toLowerCase()}>{t}</span>
                  <p className="mute">{d}</p>
                </div>
              ))}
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
            ['AI matched', pending.filter(isAi).length]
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
