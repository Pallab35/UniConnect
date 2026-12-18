import { useState, useEffect, useRef } from 'react';
import { api } from '../../utils/api';
import { getSocket, useSocket } from './socket';
import { Face } from './Chat';

// one tick = sent, two grey ticks = delivered, two blue ticks = seen
export const Ticks = ({ m }) => {
  const st = m.read ? 'seen' : m.delivered ? 'delivered' : 'sent';
  return <span className={'ch-tick ' + st} aria-label={st}>{st === 'sent' ? '\u2713' : '\u2713\u2713'}</span>;
};

export function Thread({ c, open, me, back, close }) {
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef(null);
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
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, typing]);
  useSocket('connect', load); // catch up after a reconnect
  useSocket('message', (m) => {
    if (m.conn !== c._id) return;
    add([m]);
    if (m.from !== me._id) { setTyping(false); read(); }
  });
  useSocket('delivered', (d) => d.conn === c._id && markMine({ delivered: true }));
  useSocket('seen', (d) => d.conn === c._id && markMine({ delivered: true, read: true }));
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

  const send = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    setErr('');
    clearTimeout(stop.current);
    signal(false);
    lastSent.current = 0;
    try { add([await api(`/chat/${c._id}/messages`, 'POST', { text: t })]); }
    catch (x) { setText(t); setErr(x.message); }
  };

  const lastMine = [...msgs].reverse().find((m) => m.from === me._id);

  return (
    <>
      <div className="ch-head ch-thead">
        <button className="ch-x" aria-label="Back to chats" onClick={back}>{'\u2190'}</button>
        <Face user={c.user} online={c.online} size={38} />
        <button className="ch-title ch-grow" onClick={() => open(c.user.username)}>
          <b>{c.user.name}</b>
          <span>{typing ? 'typing...' : c.online ? 'Active now' : 'Offline'}</span>
        </button>
        {close && <button className="ch-x" aria-label="Close messages" onClick={close}>{'\u00d7'}</button>}
      </div>
      <div className="ch-msgs">
        {msgs.length === 0 && <p className="ch-empty">Say hello to {c.user.name.split(' ')[0]}!</p>}
        {msgs.map((m) => (
          <div key={m._id} className={'ch-msg' + (m.from === me._id ? ' me' : '')}>
            {m.text}
            <small>
              {new Date(m.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              {m.from === me._id && <Ticks m={m} />}
            </small>
          </div>
        ))}
        {lastMine && <div className="ch-status">{lastMine.read ? 'Seen' : lastMine.delivered ? 'Delivered' : 'Sent'}</div>}
        {typing && <div className="ch-msg ch-dots" role="status" aria-label={`${c.user.name} is typing`}><i /><i /><i /></div>}
        <div ref={end} />
      </div>
      {err && <p className="ch-err">{err}</p>}
      <form className="ch-form" onSubmit={send}>
        <input autoFocus maxLength={1000} placeholder="Type a message" aria-label="Type a message" value={text} onChange={type} />
        <button className="ch-send" disabled={!text.trim()} aria-label="Send">{'\u27A4'}</button>
      </form>
    </>
  );
}
