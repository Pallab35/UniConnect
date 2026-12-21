import { useState, useEffect, useRef } from 'react';
import { Avatar } from '../ui/Avatar';
import { api } from '../../utils/api';

// "Send" on a post: pick people you chat with and send them the post as a card in Messages.
// Tapping the card opens the post.
export function SharePost({ post, onClose }) {
  const box = useRef(null);
  const [chats, setChats] = useState(null); // null = loading
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState({}); // chat id -> 'sending' | 'sent' | error text

  useEffect(() => {
    if (box.current && !box.current.open) box.current.showModal();
    api('/chat').then((l) => setChats(l.filter((c) => c.status === 'accepted'))).catch(() => setChats([]));
  }, []);

  const send = async (c) => {
    setSent((s) => ({ ...s, [c._id]: 'sending' }));
    try {
      await api(`/chat/${c._id}/messages`, 'POST', { post: post._id, text: note.trim() });
      setSent((s) => ({ ...s, [c._id]: 'sent' }));
    } catch (x) {
      setSent((s) => ({ ...s, [c._id]: x.message }));
    }
  };

  const term = q.trim().toLowerCase();
  const list = (chats || []).filter((c) => !term || c.user.name.toLowerCase().includes(term) || c.user.username.toLowerCase().includes(term));

  return (
    <dialog
      ref={box}
      className="lf-dialog sp-dialog"
      aria-label="Send post in a message"
      onClose={onClose}
      onClick={(e) => e.target === box.current && box.current.close()}
    >
      <button className="lf-close" onClick={() => box.current.close()}>Close</button>
      <h3>Send in a message</h3>
      <input placeholder="Search people" aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
      <input placeholder="Add a message (optional)" aria-label="Add a message" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="sp-list">
        {chats === null && <p className="mute">Loading…</p>}
        {chats && chats.length === 0 && <p className="mute">Connect with someone in Messages first, then you can send them posts.</p>}
        {chats && chats.length > 0 && list.length === 0 && <p className="mute">No one matches “{q}”.</p>}
        {list.map((c) => {
          const s = sent[c._id];
          return (
            <div key={c._id} className="sp-row">
              <Avatar user={c.user} size={40} />
              <span className="ptext">
                <b>{c.user.name}</b>
                <span className="mute">{s && s !== 'sending' && s !== 'sent' ? <span className="err">{s}</span> : '@' + c.user.username}</span>
              </span>
              <button className={s === 'sent' ? '' : 'primary'} disabled={s === 'sending' || s === 'sent'} onClick={() => send(c)} aria-label={`Send to ${c.user.name}`}>
                {s === 'sent' ? 'Sent' : s === 'sending' ? 'Sending…' : 'Send'}
              </button>
            </div>
          );
        })}
      </div>
    </dialog>
  );
}
