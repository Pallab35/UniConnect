import { useState, useEffect, useCallback } from 'react';

const api = async (path, method = 'GET', body) => {
  const r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.token || '') }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Something went wrong'); return d;
};
const ago = (d) => { const m = Math.floor((Date.now() - new Date(d)) / 60000); return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd'; };

const shrink = (file, w, h, crop) => new Promise((ok, no) => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    let sw = img.width, sh = img.height, sx = 0, sy = 0, tw, th;
    if (crop) { tw = w; th = h; const r = Math.max(w / sw, h / sh), cw = w / r, ch = h / r; sx = (sw - cw) / 2; sy = (sh - ch) / 2; sw = cw; sh = ch; }
    else { const r = Math.min(1, w / sw, h / sh); tw = Math.round(sw * r); th = Math.round(sh * r); }
    const c = document.createElement('canvas'); c.width = tw; c.height = th;
    const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, tw, th); g.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
    URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.8));
  };
  img.onerror = () => no(new Error('Could not read that image'));
  img.src = url;
});

const Ic = ({ d, fill = 'none', size = 22, children }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill={fill} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d ? <path d={d} /> : children}</svg>
);
const P = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  heart: 'M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z',
};

const Avatar = ({ size = 44, user }) => user && user.hasAvatar
  ? <img className="avatar avimg" alt="" src={`/api/users/${user._id}/avatar?v=${user.avatarV || 0}`} style={{ width: size, height: size }} />
  : (
    <span className="avatar" style={{ width: size, height: size }}>
      <Ic size={size * 0.52} fill="currentColor"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0z" /></Ic>
    </span>
  );

function Logo() {
  return (
    <span className="brand">
      <svg viewBox="0 0 270 305" width="26" height="30" aria-hidden="true">
        <defs><linearGradient id="ucg" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="230" y2="0"><stop offset="0" stopColor="#1a7cff" /><stop offset="1" stopColor="#7b3dff" /></linearGradient></defs>
        <circle cx="45" cy="42" r="39" fill="#1a7cff" /><circle cx="225" cy="42" r="39" fill="#7b3dff" />
        <path d="M45 128V165A90 90 0 0 0 225 165V128" fill="none" stroke="url(#ucg)" strokeWidth="86" strokeLinecap="round" />
      </svg>
      <span><span style={{ color: '#1a7cff' }}>Uni</span>Connect</span>
    </span>
  );
}

const FEATS = [
  ['Skill-based matching', 'Find teammates with the skills your project needs.', <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20a6.5 6.5 0 0 0-4-6" /></>],
  ['Campus events & teams', 'Discover events and form teams in one tap.', <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />],
  ['Academic help', 'Ask course questions and get verified answers.', <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" /></>],
  ['Smart lost & found', 'AI-assisted matching to get your things back.', <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>],
];

function Auth({ onAuth }) {
  const [reg, setReg] = useState(false), [f, setF] = useState({}), [err, setErr] = useState(''), [show, setShow] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const switchTo = (r) => { setReg(r); setErr(''); };
  const go = async (e) => { e.preventDefault(); setErr(''); try { const d = await api(reg ? '/auth/register' : '/auth/login', 'POST', f); localStorage.token = d.token; onAuth(d.user); } catch (x) { setErr(x.message); } };
  return (
    <div className="authpage">
      <section className="hero">
        <span className="pill"><Logo /></span>
        <h1>Your campus, connected.</h1>
        <p className="lead">A social network built only for university students – share, collaborate and stay in the loop.</p>
        <ul className="feats">{FEATS.map(([t, d, icon]) => <li key={t}><span className="ficon"><Ic size={22}>{icon}</Ic></span><div><b>{t}</b><span>{d}</span></div></li>)}</ul>
      </section>
      <section className="formside">
        <form className="authcard" onSubmit={go}>
          <div className="seg">
            <button type="button" className={!reg ? 'on' : ''} onClick={() => switchTo(false)}>Log in</button>
            <button type="button" className={reg ? 'on' : ''} onClick={() => switchTo(true)}>Sign up</button>
          </div>
          <h2>{reg ? 'Create your account' : 'Welcome back'}</h2>
          <p className="mute">{reg ? 'Join your university community.' : 'Log in with your university account.'}</p>
          {reg && <>
            <label>Full name<input placeholder="Your full name" onChange={set('name')} /></label>
            <label>Username<input placeholder="Pick a username" onChange={set('username')} /></label>
            <label>University email<input type="email" placeholder="you@university.edu" onChange={set('email')} /></label>
          </>}
          {!reg && <label>Email or username<input placeholder="you@university.edu" onChange={set('login')} /></label>}
          <label>Password
            <div className="pw">
              <input type={show ? 'text' : 'password'} placeholder={reg ? 'At least 6 characters' : 'Enter your password'} onChange={set('password')} />
              <button type="button" className="eye" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
                <Ic size={20}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Ic>
              </button>
            </div>
          </label>
          {err && <p className="err">{err}</p>}
          <button className="primary">{reg ? 'Create account' : 'Log in'}</button>
          <div className="or">or</div>
          <button type="button" className="google" disabled title="Google sign-in is coming soon"><b>G</b> Continue with Google</button>
          <p className="mute swap">{reg ? 'Already have an account? ' : 'New to UniConnect? '}<button type="button" className="link" onClick={() => switchTo(!reg)}>{reg ? 'Log in' : 'Create an account'}</button></p>
        </form>
      </section>
    </div>
  );
}

function SearchBar({ open }) {
  const [q, setQ] = useState(''), [res, setRes] = useState([]);
  useEffect(() => {
    if (!q.trim()) { setRes([]); return; }
    const t = setTimeout(() => api('/search/users?q=' + encodeURIComponent(q)).then(setRes).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="search">
      <div className="searchbox">
        <span className="chip"><Ic size={18}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Ic></span>
        <input placeholder="Search UniConnect..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {q.trim() && <div className="results card">
        {res.length === 0 && <span className="mute">No students found</span>}
        {res.map((u) => <button key={u._id} className="link" onClick={() => { open(u.username); setQ(''); }}>{u.name} <span className="mute">@{u.username}</span></button>)}
      </div>}
    </div>
  );
}

function Post({ p, me, open, onDelete }) {
  const [likes, setLikes] = useState(p.likes.length), [liked, setLiked] = useState(p.likes.includes(me._id));
  const [show, setShow] = useState(false), [cs, setCs] = useState([]), [txt, setTxt] = useState(''), [reported, setReported] = useState(false);
  const react = async () => { const d = await api(`/posts/${p._id}/react`, 'POST'); setLikes(d.likes); setLiked(d.liked); };
  const toggle = async () => { if (!show) setCs(await api(`/posts/${p._id}/comments`)); setShow(!show); };
  const send = async (e) => { e.preventDefault(); if (!txt.trim()) return; const c = await api(`/posts/${p._id}/comments`, 'POST', { text: txt }); setCs([...cs, c]); setTxt(''); };
  const mine = p.author._id === me._id || me.role !== 'student';
  return (
    <article className="card post">
      <div className="head">
        <Avatar user={p.author} />
        <div><button className="who" onClick={() => open(p.author.username)}>{p.author.name}</button><div className="mute">@{p.author.username} · {ago(p.createdAt)}</div></div>
      </div>
      {p.text && <p>{p.text}</p>}
      {p.hasImage && <img className="pimg" alt="Post photo" src={`/api/posts/${p._id}/image`} />}
      <div className="actions">
        <button className={'act' + (liked ? ' liked' : '')} onClick={react} aria-label="Like"><Ic d={P.heart} fill={liked ? 'currentColor' : 'none'} /> {likes}</button>
        <button className="act" onClick={toggle} aria-label="Comments"><Ic d={P.chat} /> Comments</button>
        <span className="grow" />
        {!reported && p.author._id !== me._id && <button className="link" onClick={async () => { await api(`/posts/${p._id}/report`, 'POST', {}); setReported(true); }}>Report</button>}
        {reported && <span className="mute">Reported</span>}
        {mine && <button className="link danger" onClick={async () => { await api('/posts/' + p._id, 'DELETE'); onDelete(p._id); }}>Delete</button>}
      </div>
      {show && <div className="comments">
        {cs.map((c) => <p key={c._id} className="mute" style={{ margin: '4px 0' }}><b style={{ color: 'var(--ink)' }}>{c.author.name}</b> {c.text}</p>)}
        <form className="row" onSubmit={send} style={{ marginTop: 8 }}><input placeholder="Write a comment" value={txt} onChange={(e) => setTxt(e.target.value)} /><button>Comment</button></form>
      </div>}
    </article>
  );
}

function Feed({ me, open }) {
  const [posts, setPosts] = useState([]), [txt, setTxt] = useState(''), [img, setImg] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api('/posts/feed').then(setPosts); }, []);
  const pick = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { setImg(await shrink(f, 1000, 1000, false)); setErr(''); } catch (x) { setErr(x.message); } };
  const share = async () => {
    if (!txt.trim() && !img) return;
    try { const p = await api('/posts', 'POST', { text: txt, image: img }); setPosts([p, ...posts]); setTxt(''); setImg(null); setErr(''); } catch (x) { setErr(x.message); }
  };
  return <>
    <div className="card composer col">
      <div className="crow">
        <Avatar user={me} />
        <input maxLength={1000} placeholder="What's on your mind?" value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && share()} />
        <label className="iconbtn" title="Add photo"><Ic size={22}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></Ic><input className="sr" type="file" accept="image/*" aria-label="Add photo" onChange={pick} /></label>
        {(txt.trim() || img) && <button className="primary" onClick={share}>Post</button>}
      </div>
      {img && <div className="thumb"><img src={img} alt="Selected photo" /><button className="link" onClick={() => setImg(null)}>Remove photo</button></div>}
      {err && <p className="err">{err}</p>}
    </div>
    {posts.length === 0 && <p className="mute">Nothing here yet. Share the first post or follow someone.</p>}
    {posts.map((p) => <Post key={p._id} p={p} me={me} open={open} onDelete={(id) => setPosts(posts.filter((x) => x._id !== id))} />)}
  </>;
}

const P2 = {
  book: 'M4 4h12a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM4 17a3 3 0 0 1 3-3h12',
  pin: 'M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
};
const list = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);

function About({ u }) {
  const joined = u.createdAt && 'Joined ' + new Date(u.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const rows = [[u.education, P2.book], [u.location, P2.pin], [joined, P2.cal]].filter((r) => r[0]);
  return (
    <div className="card about">
      <h3>About</h3>
      {rows.length === 0 && <p className="mute">No details added yet.</p>}
      {rows.map(([t, d]) => <div key={t} className="arow"><Ic d={d} size={20} /> {t}</div>)}
      {u.skills?.length > 0 && <><div className="sub">Skills</div><div className="tags">{u.skills.map((s) => <span key={s} className="tag brandtag">{s}</span>)}</div></>}
      {u.interests?.length > 0 && <><div className="sub">Interests</div><div className="tags">{u.interests.map((s) => <span key={s} className="tag">{s}</span>)}</div></>}
    </div>
  );
}

function Profile({ username, me, setMe, open, onUser }) {
  const [d, setD] = useState(null), [edit, setEdit] = useState(false), [f, setF] = useState({}), [perr, setPerr] = useState('');
  const load = useCallback(() => api('/users/' + username).then((x) => { setD(x); onUser(x.user); }), [username, onUser]);
  useEffect(() => { load(); return () => onUser(null); }, [load, onUser]);
  if (!d) return null;
  const u = d.user, self = u._id === me._id, following = me.following.includes(u._id);
  const follow = async () => { const r = await api(`/users/${u._id}/follow`, 'POST'); setMe({ ...me, following: r.following ? [...me.following, u._id] : me.following.filter((i) => i !== u._id) }); load(); };
  const startEdit = () => { setF({ name: u.name, department: u.department || '', bio: u.bio || '', location: u.location || '', education: u.education || '', skills: (u.skills || []).join(', '), interests: (u.interests || []).join(', '), openToCollab: !!u.openToCollab }); setEdit(true); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const pickPhoto = (k, w, h) => async (e) => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; try { setF({ ...f, [k]: await shrink(file, w, h, true) }); setPerr(''); } catch (x) { setPerr(x.message); } };
  const save = async () => { try { setMe(await api('/me', 'PATCH', { ...f, skills: list(f.skills), interests: list(f.interests) })); setEdit(false); setPerr(''); load(); } catch (x) { setPerr(x.message); } };
  return <>
    <div className="card pcard">
      <div className="cover" style={u.hasCover ? { backgroundImage: `url(/api/users/${u._id}/cover?v=${u.coverV || 0})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined} />
      <div className="pbody">
        <span className="ring"><Avatar size={112} user={u} /></span>
        <div className="ptop">
          <div><h2>{u.name}</h2><div className="mute">@{u.username}{u.department && ' · ' + u.department}</div></div>
          {self ? <button className="outline" onClick={startEdit}>Edit profile</button> : <button className={following ? 'on' : 'primary'} onClick={follow}>{following ? 'Following' : 'Follow'}</button>}
        </div>
        {u.bio && <p className="bio">{u.bio}</p>}
        <div className="pstats">
          <span><b>{d.posts.length}</b> Posts</span><span><b>{u.followers.length}</b> Followers</span><span><b>{u.following.length}</b> Following</span>
          {u.openToCollab && <span className="collab">Open to collaborate</span>}
        </div>
      </div>
    </div>
    {edit && <div className="card eform">
      <label>Profile photo<input type="file" accept="image/*" onChange={pickPhoto('avatar', 256, 256)} /></label>
      {f.avatar && <img className="avatar avimg" alt="New profile photo" src={f.avatar} style={{ width: 64, height: 64, marginBottom: 12 }} />}
      {u.hasAvatar && f.avatar !== null && <button type="button" className="link" onClick={() => setF({ ...f, avatar: null })}>Remove profile photo</button>}
      <label>Cover photo<input type="file" accept="image/*" onChange={pickPhoto('cover', 1200, 400)} /></label>
      {f.cover && <img className="coverprev" alt="New cover photo" src={f.cover} />}
      {u.hasCover && f.cover !== null && <button type="button" className="link" onClick={() => setF({ ...f, cover: null })}>Remove cover photo</button>}
      {perr && <p className="err">{perr}</p>}
      <label>Name<input value={f.name} onChange={set('name')} /></label>
      <label>Department<input placeholder="Computer Science & Engineering" value={f.department} onChange={set('department')} /></label>
      <label>Bio<textarea rows={2} value={f.bio} onChange={set('bio')} /></label>
      <label>Education<input placeholder="B.Sc. in CSE, 7th semester" value={f.education} onChange={set('education')} /></label>
      <label>Location<input placeholder="Dhaka, Bangladesh" value={f.location} onChange={set('location')} /></label>
      <label>Skills (separate with commas)<input placeholder="React, Node.js, MongoDB" value={f.skills} onChange={set('skills')} /></label>
      <label>Interests (separate with commas)<input placeholder="Hackathons, Photography" value={f.interests} onChange={set('interests')} /></label>
      <label className="chk"><input type="checkbox" checked={f.openToCollab} onChange={set('openToCollab')} /> Open to collaborate</label>
      <div className="row"><button className="primary" onClick={save}>Save changes</button><button onClick={() => setEdit(false)}>Cancel</button></div>
    </div>}
    {d.posts.map((p) => <Post key={p._id} p={p} me={me} open={open} onDelete={load} />)}
  </>;
}

const when = (d) => new Date(d).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Rsvp({ e, onChange }) {
  const send = async (status) => { const r = await api(`/events/${e._id}/rsvp`, 'POST', { status: e.me === status ? 'none' : status }); onChange({ ...e, ...r }); };
  return (
    <div className="row">
      <button className={e.me === 'going' ? 'on' : ''} onClick={() => send('going')}>Going · {e.goingCount}</button>
      <button className={e.me === 'interested' ? 'on' : ''} onClick={() => send('interested')}>Interested · {e.interestedCount}</button>
    </div>
  );
}

function EventCard({ e, onOpen, onChange }) {
  const d = new Date(e.date);
  return (
    <article className="card event">
      {e.hasImage && <img className="evimg" alt={`${e.title} photo`} src={`/api/events/${e._id}/image`} />}
      <div className="evrow">
        <div className="dbadge"><b>{d.getDate()}</b><span>{d.toLocaleString(undefined, { month: 'short' })}</span></div>
        <div className="evinfo">
          <button className="who" onClick={() => onOpen(e._id)}>{e.title}</button>
          <div className="mute">{when(e.date)}{e.location && ' · ' + e.location}</div>
          {e.description && <p className="evdesc">{e.description}</p>}
        </div>
      </div>
      <div className="actions">
        <Rsvp e={e} onChange={onChange} /><span className="grow" />
        <button className="link" onClick={() => onOpen(e._id)}>{e.teamCount} team{e.teamCount === 1 ? '' : 's'} · View</button>
      </div>
    </article>
  );
}

function Events({ openEvent }) {
  const blank = { title: '', description: '', location: '', date: '' };
  const [list, setList] = useState([]), [q, setQ] = useState(''), [past, setPast] = useState(false), [form, setForm] = useState(false), [f, setF] = useState(blank), [img, setImg] = useState(null), [err, setErr] = useState('');
  const load = useCallback(() => api(`/events?when=${past ? 'past' : 'upcoming'}&q=${encodeURIComponent(q)}`).then(setList).catch(() => {}), [q, past]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pick = async (e) => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; try { setImg(await shrink(file, 1000, 500, true)); setErr(''); } catch (x) { setErr(x.message); } };
  const create = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/events', 'POST', { ...f, date: f.date ? new Date(f.date).toISOString() : '', image: img }); setF(blank); setImg(null); setForm(false); setPast(false); load(); } catch (x) { setErr(x.message); }
  };
  return <>
    <div className="card evctrl">
      <input placeholder="Search events" value={q} onChange={(e) => setQ(e.target.value)} />
      <button className={!past ? 'on' : ''} onClick={() => setPast(false)}>Upcoming</button>
      <button className={past ? 'on' : ''} onClick={() => setPast(true)}>Past</button>
      <button className="primary" onClick={() => setForm(!form)}>{form ? 'Close' : 'Create event'}</button>
    </div>
    {form && <form className="card eform" onSubmit={create}>
      <label>Title<input value={f.title} maxLength={120} onChange={set('title')} /></label>
      <label>Date and time<input type="datetime-local" value={f.date} onChange={set('date')} /></label>
      <label>Location<input placeholder="Auditorium, Room 301..." value={f.location} onChange={set('location')} /></label>
      <label>Description<textarea rows={3} maxLength={1000} value={f.description} onChange={set('description')} /></label>
      <label>Cover photo<input type="file" accept="image/*" onChange={pick} /></label>
      {img && <img className="coverprev" alt="Selected cover" src={img} />}
      {err && <p className="err">{err}</p>}
      <button className="primary">Publish event</button>
    </form>}
    {list.length === 0 && <p className="mute">{past ? 'No past events.' : 'No upcoming events yet. Create the first one.'}</p>}
    {list.map((e) => <EventCard key={e._id} e={e} onOpen={openEvent} onChange={(ev) => setList((l) => l.map((x) => (x._id === ev._id ? ev : x)))} />)}
  </>;
}

function TeamCard({ t, me, myTeam, open, act }) {
  const [sug, setSug] = useState(null);
  const inTeam = t.members.some((m) => m._id === me._id), leader = t.members[0] && t.members[0]._id === me._id;
  return (
    <div className="card team">
      <div className="row"><h3>{t.name}</h3><span className="grow" /><span className="mute">{t.members.length} member{t.members.length === 1 ? '' : 's'}</span></div>
      {t.skillsNeeded.length > 0 && <div className="tags"><span className="mute">Needs:</span>{t.skillsNeeded.map((s) => <span key={s} className="tag brandtag">{s}</span>)}</div>}
      <div className="members">{t.members.map((m) => <button key={m._id} className="who mem" onClick={() => open(m.username)}><Avatar size={28} user={m} /> {m.name}</button>)}</div>
      <div className="row">
        {inTeam ? <button onClick={() => act(() => api(`/teams/${t._id}/leave`, 'POST'))}>Leave team</button> : !myTeam && <button className="primary" onClick={() => act(() => api(`/teams/${t._id}/join`, 'POST'))}>Join team</button>}
        {(leader || me.role !== 'student') && <button className="link danger" onClick={() => act(() => api('/teams/' + t._id, 'DELETE'))}>Delete team</button>}
        {t.skillsNeeded.length > 0 && <button className="link" onClick={async () => setSug(await api(`/teams/${t._id}/suggestions`))}>Find teammates</button>}
      </div>
      {sug && <div className="sug">
        {sug.length === 0 && <p className="mute">No students with matching skills yet.</p>}
        {sug.map((u) => <button key={u._id} className="who mem" onClick={() => open(u.username)}><Avatar size={28} user={u} /> {u.name} <span className="mute">{u.matches.join(', ')}</span></button>)}
      </div>}
    </div>
  );
}

function EventPage({ id, me, open, back }) {
  const [d, setD] = useState(null), [tf, setTf] = useState({ name: '', skills: '' }), [err, setErr] = useState('');
  const load = useCallback(() => api('/events/' + id).then(setD).catch(() => setD(false)), [id]);
  useEffect(() => { load(); }, [load]);
  if (d === false) return <><button className="link" onClick={back}>← Events</button><p className="mute">This event no longer exists.</p></>;
  if (!d) return null;
  const e = d.event, myTeam = d.teams.find((t) => t.members.some((m) => m._id === me._id));
  const act = async (fn) => { setErr(''); try { await fn(); load(); } catch (x) { setErr(x.message); } };
  const createTeam = (ev) => { ev.preventDefault(); act(async () => { await api(`/events/${id}/teams`, 'POST', { name: tf.name, skillsNeeded: list(tf.skills) }); setTf({ name: '', skills: '' }); }); };
  const del = async () => { try { await api('/events/' + id, 'DELETE'); back(); } catch (x) { setErr(x.message); } };
  return <>
    <button className="link" onClick={back}>← Events</button>
    <div className="card event">
      {e.hasImage && <img className="evimg" alt={`${e.title} photo`} src={`/api/events/${e._id}/image`} />}
      <h2>{e.title}</h2>
      <div className="mute">{when(e.date)}{e.location && ' · ' + e.location}</div>
      {e.description && <p className="evdesc">{e.description}</p>}
      <div className="mute">Posted by <button className="who" onClick={() => open(e.createdBy.username)}>{e.createdBy.name}</button></div>
      <div className="actions">
        <Rsvp e={e} onChange={(ev) => setD({ ...d, event: ev })} /><span className="grow" />
        {(e.createdBy._id === me._id || me.role !== 'student') && <button className="link danger" onClick={del}>Delete event</button>}
      </div>
    </div>
    {err && <p className="err">{err}</p>}
    <h3 className="sect">Teams</h3>
    {d.teams.length === 0 && <p className="mute">No teams yet. Start one below.</p>}
    {d.teams.map((t) => <TeamCard key={t._id} t={t} me={me} myTeam={myTeam} open={open} act={act} />)}
    {myTeam ? <p className="mute">You are in the team “{myTeam.name}”. Leave it to join or create another team for this event.</p> : (
      <form className="card eform" onSubmit={createTeam}>
        <label>Team name<input value={tf.name} maxLength={60} onChange={(ev) => setTf({ ...tf, name: ev.target.value })} /></label>
        <label>Skills you need (separate with commas)<input placeholder="React, UI design" value={tf.skills} onChange={(ev) => setTf({ ...tf, skills: ev.target.value })} /></label>
        <button className="primary">Create team</button>
      </form>
    )}
  </>;
}

function Notifications() {
  const [ns, setNs] = useState([]);
  useEffect(() => { api('/notifications').then((n) => { setNs(n); api('/notifications/read', 'POST'); }); }, []);
  const msg = { follow: 'started following you', like: 'liked your post', comment: 'commented on your post' };
  return <>{ns.length === 0 && <p className="mute">No notifications yet.</p>}{ns.map((n) => <div key={n._id} className="card">{!n.read && <span className="dot" />} <b>{n.from?.name}</b> {msg[n.type]} <span className="mute">· {ago(n.createdAt)}</span></div>)}</>;
}

function Moderation() {
  const [ps, setPs] = useState([]), load = () => api('/mod/reports').then(setPs);
  useEffect(() => { load(); }, []);
  const flag = async (id, flagged) => { await api(`/mod/posts/${id}/flag`, 'POST', { flagged }); load(); };
  return <>{ps.length === 0 && <p className="mute">No reported posts.</p>}{ps.map((p) => <div key={p._id} className="card">
    <b>{p.author.name}</b> <span className="mute">{p.reports.length} report(s){p.flagged ? ' · hidden' : ''}</span><p>{p.text}</p>
    <div className="row"><button className="danger" onClick={() => flag(p._id, true)}>Hide post</button><button onClick={() => flag(p._id, false)}>Dismiss reports</button></div></div>)}</>;
}

export default function App() {
  const [me, setMe] = useState(null), [ready, setReady] = useState(false), [view, setView] = useState({ t: 'feed' }), [menu, setMenu] = useState(false), [prof, setProf] = useState(null), [unread, setUnread] = useState(0), [theme, setTheme] = useState(() => localStorage.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => { localStorage.token ? api('/me').then(setMe).catch(() => delete localStorage.token).finally(() => setReady(true)) : setReady(true); }, []);
  useEffect(() => {
    if (!me) return;
    if (view.t === 'notes') { setUnread(0); return; }
    api('/notifications').then((n) => setUnread(n.filter((x) => !x.read).length)).catch(() => {});
  }, [me, view.t]);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.theme = theme; }, [theme]);
  if (!ready) return null; if (!me) return <Auth onAuth={setMe} />;
  const open = (username) => { setView({ t: 'profile', username }); setMenu(false); };
  const tab = (t, label, icon) => <button className={'tab' + (view.t === t || (t === 'events' && view.t === 'event') ? ' active' : '')} title={label} aria-label={label} onClick={() => setView({ t })}><Ic d={icon} size={26} />{t === 'notes' && unread > 0 && <span className="badge">{unread}</span>}</button>;
  return <>
    <header className="top"><div className="topin">
      <button className="logobtn" aria-label="Go to feed" onClick={() => { setView({ t: 'feed' }); setMenu(false); }}><Logo /></button>
      <nav className="tabs">{tab('feed', 'Home', P.home)}{tab('events', 'Events', P2.cal)}{tab('notes', 'Alerts', P.bell)}{me.role !== 'student' && tab('mod', 'Moderate', P.shield)}</nav>
      <div className="menu">
        <button className="tbtn" aria-label="Switch theme" title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Ic size={22}>{theme === 'dark' ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />}</Ic></button>
        <button className="avbtn" aria-label="Account menu" onClick={() => setMenu(!menu)}><Avatar size={40} user={me} /></button>
        {menu && <div className="drop card">
          <button className="link" onClick={() => open(me.username)}>View profile</button>
          <button className="link danger" onClick={() => { delete localStorage.token; setMe(null); }}>Log out</button>
        </div>}
      </div>
    </div></header>
    <div className="grid">
      <aside className="left"><SearchBar open={open} />{view.t === 'profile' && prof && <About u={prof} />}</aside>
      <main>
        {view.t === 'feed' && <Feed me={me} open={open} />}
        {view.t === 'profile' && <Profile key={view.username} username={view.username} me={me} setMe={setMe} open={open} onUser={setProf} />}
        {view.t === 'events' && <Events openEvent={(id) => setView({ t: 'event', id })} />}
        {view.t === 'event' && <EventPage key={view.id} id={view.id} me={me} open={open} back={() => setView({ t: 'events' })} />}
        {view.t === 'notes' && <Notifications />}
        {view.t === 'mod' && <Moderation />}
      </main>
    </div>
  </>;
}
