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

  const X = <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>;
  const sentCount = Object.values(sent).filter((v) => v === 'sent').length;

  return (
    <dialog
      ref={box}
      className="lf-dialog sp-dialog"
      aria-label="Send post in a message"
      onClose={onClose}
      onClick={(e) => e.target === box.current && box.current.close()}
    >
      <span className="sp-grab" aria-hidden="true" />
      <div className="sp-head">
        <span className="sp-side" />
        <h3>Send to</h3>
        <span className="sp-side">
          {sentCount > 0 ? (
            <button type="button" className="sp-done" onClick={() => box.current.close()}>Done</button>
          ) : (
            <button type="button" className="sp-x" aria-label="Close" title="Close" onClick={() => box.current.close()}>{X}</button>
          )}
        </span>
      </div>
      <div className="sp-fields">
        <label className="sp-search">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5" /></svg>
          <input placeholder="Search" aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <input className="sp-note" placeholder="Add a message (optional)" aria-label="Add a message" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="sp-list">
        {chats === null && <p className="sp-empty">Loading…</p>}
        {chats && chats.length === 0 && <p className="sp-empty">Connect with someone in Messages first, then you can send them posts.</p>}
        {chats && chats.length > 0 && list.length === 0 && <p className="sp-empty">No one matches “{q}”.</p>}
        {list.map((c) => {
          const st = sent[c._id];
          const failed = st && st !== 'sending' && st !== 'sent';
          return (
            <div key={c._id} className="sp-row">
              <Avatar user={c.user} size={44} />
              <span className="sp-who">
                <b>{c.user.name}</b>
                {failed ? <span className="err">{st}</span> : <span className="mute">@{c.user.username}</span>}
              </span>
              <button
                type="button"
                className={'sp-send' + (st === 'sent' ? ' sent' : '')}
                disabled={st === 'sending' || st === 'sent'}
                onClick={() => send(c)}
                aria-label={`Send to ${c.user.name}`}
              >
                {st === 'sent' ? (
                  <>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
                    Sent
                  </>
                ) : st === 'sending' ? 'Sending…' : failed ? 'Retry' : 'Send'}
              </button>
            </div>
          );
        })}
      </div>
    </dialog>
  );
}
