import { useState, useEffect, useRef, Fragment } from 'react';
import { api } from '../../utils/api';
import { getSocket, useSocket } from './socket';
import { Face } from './Chat';
import { prepare, sizeText, ChatImg, FileCard, SharedPost } from './Attach';
import { activeText } from '../../utils/live';
import { PHOTO_ACCEPT } from '../../utils/media';
import { MsgMenu } from './MsgMenu';
import './chat2.css';

// one tick = sent, two grey ticks = delivered, two blue ticks = seen
const PHONE = 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z';
const CAMERA = 'M23 7l-7 5 7 5V7zM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z';
const CallIcon = ({ d, size = 21 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export const Ticks = ({ m }) => {
  const st = m.read ? 'seen' : m.delivered ? 'delivered' : 'sent';
  return <span className={'ch-tick ' + st} aria-label={st}>{st === 'sent' ? '\u2713' : '\u2713\u2713'}</span>;
};

const dayLabel = (d) => {
  const t = new Date(d);
  const now = new Date();
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (t.toDateString() === now.toDateString()) return 'Today';
  if (t.toDateString() === yest.toDateString()) return 'Yesterday';
  return t.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};

export function Thread({ c, open, me, back, close }) {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [err, setErr] = useState('');
  const [pending, setPending] = useState(null); // photo or file waiting to be sent
  const [pick, setPick] = useState(null); // { id, rect }: message whose menu is open
  const [busy, setBusy] = useState(false);
  const stop = useRef(null);
  const hide = useRef(null);
  const lastSent = useRef(0);

  const add = (list) => setMsgs((old) =>
    [...new Map([...old, ...list].map((m) => [m._id, m])).values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  const read = () => api(`/chat/${c._id}/read`, 'POST').catch(() => {});
  const load = () => api(`/chat/${c._id}/messages`).then((l) => { setMsgs(l); read(); }).catch((x) => setErr(x.message));
  const signal = (on) => getSocket().emit('typing', { id: c._id, on });
  const markMine = (patch) => setMsgs((l) => l.map((m) => (m.from === me._id ? { ...m, ...patch } : m)));

  useEffect(() => {
    load();
    return () => {
      clearTimeout(stop.current);
      clearTimeout(hide.current);
      signal(false);
    };
  }, []);
  // Keep the newest message in view by scrolling only the message list. (scrollIntoView also scrolled
  // the whole page on phones, which pushed the chat's header off the top of the screen.)
  const box = useRef(null);
  const stick = useRef(true); // true while the list is at the bottom
  const toEnd = () => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; };
  useEffect(toEnd, [msgs, typing]);
  useEffect(() => {
    const b = box.current;
    if (!b) return undefined;
    if (b.closest('.ch-page')) window.scrollTo(0, 0); // messages page: show the chat from its top
    // photos load after the text: stay at the bottom while they grow the list
    const grew = () => stick.current && toEnd();
    b.addEventListener('load', grew, true);
    // the keyboard opening makes the list shorter: keep the newest message in view
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(grew) : null;
    ro?.observe(b);
    return () => { b.removeEventListener('load', grew, true); ro?.disconnect(); };
  }, []);
  const onScroll = () => { const b = box.current; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; };
  useSocket('connect', load); // catch up after a reconnect
  useSocket('message', (m) => {
    if (m.conn !== c._id) return;
    add([m]);
    if (m.from !== me._id) { setTyping(false); read(); }
  });
  useSocket('delivered', (d) => d.conn === c._id && markMine({ delivered: true }));
  useSocket('seen', (d) => d.conn === c._id && markMine({ delivered: true, read: true }));
  useSocket('reaction', (d) => d.conn === c._id && setMsgs((l) => l.map((m) => (m._id === d.id ? { ...m, reactions: d.reactions } : m))));
  // the sender took a message back: keep its place, drop what it said
  const gone = { unsent: true, text: '', hasFile: false, file: undefined, share: undefined, reactions: [] };
  useSocket('unsend', (d) => d.conn === c._id && setMsgs((l) => l.map((m) => (m._id === d.id ? { ...m, ...gone } : m))));
  useSocket('typing', (d) => {
    if (d.id !== c._id) return;
    setTyping(d.on);
    clearTimeout(hide.current);
    if (d.on) hide.current = setTimeout(() => setTyping(false), 3000);
  });

  const type = (e) => {
    setText(e.target.value);
    if (Date.now() - lastSent.current > 1500) { signal(true); lastSent.current = Date.now(); }
    clearTimeout(stop.current);
    stop.current = setTimeout(() => { signal(false); lastSent.current = 0; }, 2000);
  };

  const choose = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { setPending(await prepare(f)); setErr(''); } catch (x) { setErr(x.message); }
  };

  const react = (m, emoji) => {
    api(`/chat/${c._id}/messages/${m._id}/react`, 'POST', { emoji }).catch((x) => setErr(x.message));
  };

  const unsend = (m) => {
    setPick(null);
    const before = msgs;
    setMsgs((l) => l.map((x) => (x._id === m._id ? { ...x, ...gone } : x)));
    api(`/chat/${c._id}/messages/${m._id}`, 'DELETE').catch((x) => { setMsgs(before); setErr(x.message); });
  };

  // long-press a bubble (phones) or right-click it (desktop) to open its menu
  const hold = useRef(null);
  const held = useRef(false); // the press became a long-press: don't also treat it as a tap
  const openMenu = (m, el) => {
    held.current = true;
    if (navigator.vibrate) navigator.vibrate(8); // a light tap, like iOS
    setPick({ id: m._id, rect: el.getBoundingClientRect() });
  };
  const menuFor = (m) => (m.unsent ? {} : {
    onContextMenu: (e) => { e.preventDefault(); openMenu(m, e.currentTarget); },
    onTouchStart: (e) => { const el = e.currentTarget; held.current = false; clearTimeout(hold.current); hold.current = setTimeout(() => openMenu(m, el), 420); },
    onTouchMove: () => clearTimeout(hold.current),
    onTouchEnd: (e) => { clearTimeout(hold.current); if (held.current) e.preventDefault(); },
  });
  const time = (m) => new Date(m.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const bubbleClass = (m, mine) => 'ch-msg' + (mine ? ' me' : '') + (m.hasFile || m.share ? ' media' : '') + (m.share && !m.hasFile && !m.text ? ' share-only' : '');
  const content = (m, mine) => (
    <>
      {m.share && <SharedPost s={m.share} close={close} />}
      {m.hasFile && (m.file.type.startsWith('image/') ? <ChatImg conn={c._id} m={m} /> : <FileCard conn={c._id} m={m} />)}
      {m.text && <span className="ch-cap">{m.text}</span>}
      <small>{time(m)}{mine && <Ticks m={m} />}</small>
    </>
  );
  const picked = pick && msgs.find((m) => m._id === pick.id && !m.unsent);

  const send = async (e) => {
    e.preventDefault();
    const t = text.trim();
    const att = pending;
    if ((!t && !att) || busy) return;
    setText('');
    setPending(null);
    setBusy(true);
    setErr('');
    clearTimeout(stop.current);
    signal(false);
    lastSent.current = 0;
    try { add([await api(`/chat/${c._id}/messages`, 'POST', { text: t, file: att && { name: att.name, data: att.data } })]); }
    catch (x) { setText(t); setPending(att); setErr(x.message); }
    setBusy(false);
  };

  const lastMine = [...msgs].reverse().find((m) => m.from === me._id && !m.call);
  const call = (video) => window.dispatchEvent(new CustomEvent('call:start', { detail: { conn: c._id, user: c.user, video } }));

  return (
    <>
      <div className="ch-head ch-thead">
        <button className="ch-back" aria-label="Back to chats" title="Back to chats" onClick={back}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 5l-7 7 7 7" /></svg></button>
        <Face user={c.user} online={c.online} size={38} />
        <button className="ch-title ch-grow" onClick={() => open(c.user.username)}>
          <b>{c.user.name}</b>
          <span>{typing ? 'typing...' : activeText(c.online, c.user.lastActive)}</span>
        </button>
        <button className="ch-callbtn" aria-label={`Voice call ${c.user.name}`} title="Voice call" onClick={() => call(false)}><CallIcon d={PHONE} /></button>
        <button className="ch-callbtn" aria-label={`Video call ${c.user.name}`} title="Video call" onClick={() => call(true)}><CallIcon d={CAMERA} /></button>
        {close && <button className="ch-x" aria-label="Close messages" onClick={close}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>}
      </div>
      <div className="ch-msgs" ref={box} onScroll={onScroll} onClick={() => setPick(null)}>
        {msgs.length === 0 && <p className="ch-empty">Say hello to {c.user.name.split(' ')[0]}!</p>}
        {msgs.map((m, i) => {
          const newDay = i === 0 || new Date(msgs[i - 1].createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          const mine = m.from === me._id;
          const groups = (m.reactions || []).reduce((g, r) => ({ ...g, [r.emoji]: [...(g[r.emoji] || []), r.by] }), {});
          return (
            <Fragment key={m._id}>
            {newDay && <div className="ch-day">{dayLabel(m.createdAt)}</div>}
            <div className={'ch-wrap' + (mine ? ' me' : '')}>
              <div className="ch-line">
                {m.call ? (
                  <button type="button" className={'ch-msg ch-callmsg' + (mine ? ' me' : '') + (m.call.missed ? ' missed' : '')} title="Call again" onClick={() => call(m.call.video)}>
                    <span className="ch-callic"><CallIcon d={m.call.video ? CAMERA : PHONE} size={18} /></span>
                    <span className="ch-callt">
                      <b>{m.call.missed ? (mine ? `${m.call.video ? 'Video' : 'Voice'} call, no answer` : m.text) : m.text}</b>
                      <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · Tap to call back</span>
                    </span>
                  </button>
                ) : m.unsent ? (
                <div className={'ch-msg unsent' + (mine ? ' me' : '')}>
                  <span className="ch-cap">{mine ? 'You unsent a message' : `${c.user.name.split(' ')[0]} unsent a message`}</span>
                </div>
                ) : (
                <div className={bubbleClass(m, mine) + (pick?.id === m._id ? ' lifted' : '')} {...menuFor(m)}>
                  {content(m, mine)}
                </div>
                )}
                {!m.unsent && <button type="button" className="ch-rbtn" aria-label="Message options" title="React or unsend" onClick={(e) => { e.stopPropagation(); const b = e.currentTarget.parentElement.querySelector('.ch-msg'); if (b) openMenu(m, b); }}>{'☺'}</button>}
              </div>
              {!m.unsent && Object.keys(groups).length > 0 && (
                <div className="ch-reacts">
                  {Object.entries(groups).map(([em, by]) => (
                    <button key={em} type="button" className={by.includes(me._id) ? 'on' : ''} onClick={(e) => { e.stopPropagation(); react(m, em); }}>
                      {em}{by.length > 1 && ' ' + by.length}
                    </button>
                  ))}
                </div>
              )}
            </div>
            </Fragment>
          );
        })}
        {lastMine && <div className="ch-status">{lastMine.read ? 'Seen' : lastMine.delivered ? 'Delivered' : 'Sent'}</div>}
        {typing && <div className="ch-msg ch-dots" role="status" aria-label={`${c.user.name} is typing`}><i /><i /><i /></div>}
      </div>
      {picked && (() => {
        const mine = picked.from === me._id;
        return (
          <MsgMenu
            key={picked._id}
            rect={pick.rect}
            mine={mine}
            bubble={<div className={bubbleClass(picked, mine)}>{content(picked, mine)}</div>}
            mineEmoji={(picked.reactions || []).find((r) => r.by === me._id)?.emoji}
            onReact={(em) => react(picked, em)}
            onCopy={picked.text && !picked.call ? () => navigator.clipboard?.writeText(picked.text).catch(() => {}) : null}
            onUnsend={mine && !picked.call ? () => unsend(picked) : null}
            onClose={() => setPick(null)}
          />
        );
      })()}
      {err && <p className="ch-err">{err}</p>}
      {pending && (
        <div className="ch-pending">
          {pending.image ? <img src={pending.data} alt="Selected" /> : <span className="ch-ficon">{'\u{1F4C4}'}</span>}
          <span className="ch-grow"><b>{pending.name}</b><span>{sizeText(pending.size)}</span></span>
          <button type="button" aria-label="Remove attachment" onClick={() => setPending(null)}>{'\u00d7'}</button>
        </div>
      )}
      {/* one row, like iMessage: photo, file, the message box and a round send button */}
      <form className="ch-form" onSubmit={send}>
        <label className="ch-icon" title="Send a photo">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></svg>
          <input className="ch-hide" type="file" aria-label="Send a photo" accept={PHOTO_ACCEPT} onChange={choose} />
        </label>
        <label className="ch-icon" title="Send a file (up to 1 MB)">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" /></svg>
          <input className="ch-hide" type="file" aria-label="Send a file, up to 1 MB" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip" onChange={choose} />
        </label>
        <input autoFocus maxLength={1000} placeholder="Message" aria-label="Type a message" value={text} onChange={type} enterKeyHint="send" />
        <button className="ch-send" disabled={(!text.trim() && !pending) || busy} aria-label="Send" title="Send">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        </button>
      </form>
    </>
  );
}
