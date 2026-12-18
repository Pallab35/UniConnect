import { useState } from 'react';
import { Avatar } from '../ui/Avatar';
import { api } from '../../utils/api';
import { useChats } from './socket';
import { Thread, Ticks } from './Thread';
import './chat.css';

export const Face = ({ user, online, size = 44 }) => (
  <span className="ch-av"><Avatar size={size} user={user} />{online && <i className="ch-dot" aria-label="Active now" />}</span>
);

export function Chat({ me, open, close }) {
  const [chats, load] = useChats();
  const [sel, setSel] = useState(() => sessionStorage.chat || null);
  const pick = (id) => { sessionStorage.chat = id || ''; setSel(id); };
  const act = async (path, method = 'POST') => {
    try { await api(path, method); } catch (x) { window.alert(x.message); }
    load();
  };

  const current = (chats || []).find((c) => c._id === sel && c.status === 'accepted');
  if (current) return <Thread key={current._id} c={current} me={me} open={open} back={() => pick(null)} close={close} />;

  const requests = (chats || []).filter((c) => c.status === 'pending' && c.incoming);
  const friends = (chats || []).filter((c) => c.status === 'accepted');
  const active = friends.filter((c) => c.online);

  return (
    <>
      <div className="ch-head">
        <b>Messages</b>
        {close && <button className="ch-x" aria-label="Close messages" onClick={close}>{'\u00d7'}</button>}
      </div>
      <div className="ch-body">
        {!chats && <p className="ch-empty">Loading...</p>}
        {active.length > 0 && (
          <>
            <div className="ch-label">Active now</div>
            <div className="ch-active">
              {active.map((c) => (
                <button key={c._id} className="ch-story" onClick={() => pick(c._id)}>
                  <Face user={c.user} online size={48} />
                  <span>{c.user.name.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {requests.length > 0 && <div className="ch-label">Requests</div>}
        {requests.map((c) => (
          <div key={c._id} className="ch-row">
            <Face user={c.user} online={c.online} />
            <button className="ch-name ch-grow" onClick={() => open(c.user.username)}>{c.user.name}</button>
            <button className="ch-btn" onClick={() => act(`/chat/${c._id}/accept`)}>Accept</button>
            <button className="ch-btn alt" onClick={() => act('/chat/' + c._id, 'DELETE')}>Decline</button>
          </div>
        ))}
        {chats && friends.length > 0 && <div className="ch-label">Chats</div>}
        {friends.map((c) => {
          const mine = c.last && c.last.from === me._id;
          return (
            <button key={c._id} className="ch-row ch-item" onClick={() => pick(c._id)}>
              <Face user={c.user} online={c.online} />
              <span className="ch-grow">
                <b>{c.user.name}</b>
                <span className={'ch-prev' + (c.unread ? ' new' : '')}>{mine && <>{'You: '}</>}{c.last ? c.last.text || (c.last.hasFile ? (c.last.file.type.startsWith('image/') ? '\u{1F4F7} Photo' : '\u{1F4CE} ' + c.last.file.name) : '') : 'Say hello'}</span>
              </span>
              {mine && <Ticks m={c.last} />}
              {c.unread > 0 && <span className="ch-count">{c.unread}</span>}
            </button>
          );
        })}
        {chats && friends.length === 0 && requests.length === 0 && (
          <p className="ch-empty">No chats yet.<br />Open a profile and press <b>Connect to chat</b>.</p>
        )}
      </div>
    </>
  );
}
