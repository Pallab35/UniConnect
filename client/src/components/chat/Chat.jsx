import { useState, useEffect } from 'react';
import { Avatar } from '../ui/Avatar';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';
import { useChats } from './socket';
import { Thread, Ticks } from './Thread';
import { activeText, activeShort } from '../../utils/live';
import './chat.css';

// avatar with a green dot when online, or a small "5m" badge if they were here recently
export const Face = ({ user, online, size = 44 }) => {
  const recent = !online && activeShort(user?.lastActive);
  return (
    <span className="ch-av">
      <Avatar size={size} user={user} />
      {online && <i className="ch-dot" aria-label="Active now" />}
      {recent && <i className="ch-ago" aria-label={activeText(false, user.lastActive)}>{recent}</i>}
    </span>
  );
};

const preview = (m) =>
  (m.unsent ? 'Message unsent' : '') ||
  (m.call ? (m.call.video ? '\u{1F3A5} ' : '\u{1F4DE} ') + m.text : '') ||
  m.text || (m.share ? '\u{1F517} Shared a post' : '') || (m.hasFile ? (m.file.type.startsWith('image/') ? '\u{1F4F7} Photo' : '\u{1F4CE} ' + m.file.name) : '');

export function Chat({ me, open, close }) {
  const [chats, load] = useChats();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60000); // keep "5m ago" current
    return () => clearInterval(t);
  }, []);
  // phones open on the chat list; wider screens reopen the last conversation
  // (a tapped message notification opens its chat straight away)
  const [sel, setSel] = useState(() => {
    const now = sessionStorage.chatNow;
    if (now) { delete sessionStorage.chatNow; return now; }
    return window.matchMedia('(max-width: 760px)').matches ? null : sessionStorage.chat || null;
  });
  const pick = (id) => { sessionStorage.chat = id || ''; setSel(id); };
  useEffect(() => {
    const h = (e) => { delete sessionStorage.chatNow; pick(e.detail); };
    window.addEventListener('chat:pick', h);
    return () => window.removeEventListener('chat:pick', h);
  }, []);
  const act = async (path, method = 'POST') => {
    try { await api(path, method); } catch (x) { window.alert(x.message); }
    load();
  };

  const current = (chats || []).find((c) => c._id === sel && c.status === 'accepted');
  if (current) return <Thread key={current._id} c={current} me={me} open={open} back={() => pick(null)} close={close} />;

  const requests = (chats || []).filter((c) => c.status === 'pending' && c.incoming);
  const friends = (chats || []).filter((c) => c.status === 'accepted');
  // everyone you can chat with: online first, then most recently active
  const seenAt = (c) => (c.user.lastActive ? new Date(c.user.lastActive).getTime() : 0);
  const people = [...friends].sort((a, b) => Number(b.online) - Number(a.online) || seenAt(b) - seenAt(a));
  const onlineCount = people.filter((c) => c.online).length;
  const short = (c) => {
    if (c.online) return 'Active';
    const t = activeText(false, c.user.lastActive);
    return t === 'Offline' ? 'Offline' : t.replace('Active ', '').replace(' ago', ' ago').replace('just now', 'now');
  };

  return (
    <>
      <div className="ch-head">
        <b>Messages</b>
        {close && <button className="ch-x" aria-label="Close messages" title="Close" onClick={close}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>}
      </div>
      <div className="ch-body">
        {!chats && <p className="ch-empty">Loading...</p>}

        {requests.length > 0 && <div className="ch-label">Chat requests</div>}
        {requests.map((c) => (
          <div key={c._id} className="ch-req">
            <Face user={c.user} online={c.online} />
            <div className="ch-grow">
              <button className="ch-name" onClick={() => open(c.user.username)}>{c.user.name}</button>
              <span className="ch-sub">wants to chat with you</span>
              <div className="ch-reqbtns">
                <button className="ch-btn" onClick={() => act(`/chat/${c._id}/accept`)}>Accept</button>
                <button className="ch-btn alt" onClick={() => act('/chat/' + c._id, 'DELETE')}>Decline</button>
              </div>
            </div>
          </div>
        ))}

        {people.length > 0 && (
          <>
            <div className="ch-label">{onlineCount ? `Active now (${onlineCount})` : 'Nobody is active right now'}</div>
            <div className="ch-active">
              {people.map((c) => (
                <button key={c._id} className={'ch-story' + (c.online ? ' is-on' : '')} onClick={() => pick(c._id)} title={activeText(c.online, c.user.lastActive)}>
                  <Face user={c.user} online={c.online} size={48} />
                  <span className="ch-sname">{c.user.name.split(' ')[0]}</span>
                  {!c.online && <span className="ch-swhen">{short(c)}</span>}
                </button>
              ))}
            </div>
          </>
        )}

        {friends.length > 0 && <div className="ch-label">Your chats</div>}
        {friends.map((c) => {
          const mine = c.last && c.last.from === me._id;
          return (
            <button key={c._id} className="ch-row ch-item" onClick={() => pick(c._id)}>
              <Face user={c.user} online={c.online} />
              <span className="ch-grow">
                <span className="ch-top">
                  <b>{c.user.name}</b>
                  <span className="ch-time">{mine && <Ticks m={c.last} />} {c.last ? ago(c.last.createdAt) : ''}</span>
                </span>
                <span className={'ch-prev' + (c.unread ? ' new' : '')}>{c.last ? (mine ? 'You: ' : '') + preview(c.last) : 'Say hello'}</span>
              </span>
              {c.unread > 0 && <span className="ch-count">{c.unread}</span>}
            </button>
          );
        })}

        {chats && friends.length === 0 && requests.length === 0 && (
          <div className="ch-empty">
            <b>No chats yet</b>
            <ol>
              <li>Open a person's profile</li>
              <li>Press "Connect to chat"</li>
              <li>You can chat once they accept</li>
            </ol>
          </div>
        )}
      </div>
    </>
  );
}
