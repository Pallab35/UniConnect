import { useState, useEffect, useCallback } from 'react';
import { Avatar } from './Avatar';
import { SkList } from './Skeleton';
import { useLive } from '../../utils/live';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';

const EMOJIS = ['👍', '❤️', '🙏', '😮'];

function Write({ placeholder, onSend, autoFocus, maxLength }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await onSend(text)) setText('');
    setBusy(false);
  };
  return (
    <form className="row lf-write" onSubmit={send}>
      <input autoFocus={autoFocus} maxLength={maxLength} aria-label={placeholder} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <button disabled={busy}>Send</button>
    </form>
  );
}

// url: where this item's comments live. commentUrl: base for reacting to or deleting one comment.
export function Comments({ url, commentUrl, me, open, onCount, title, hint, className, placeholder = 'Write a comment', empty = 'No comments yet.', maxLength = 500, extra }) {
  const [list, setList] = useState(null); // null = loading
  const [replyTo, setReplyTo] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api(url);
      setList(d);
      return d;
    } catch {
      setList((l) => l || []);
      setErr('Could not load comments.');
    }
  }, [url]);
  useEffect(() => {
    load();
  }, [load]);
  // live: reload when someone comments here, or reacts to / deletes a comment in this section
  const [, area, own] = url.split('/');
  useLive((d) => d.area === area && d.by !== me._id && (d.id === own || d.path.includes('comments/')), load);

  const act = async (fn, countChanged) => {
    setErr('');
    try {
      await fn();
      const d = await load();
      if (countChanged && d) onCount(d.length);
      return true;
    } catch (x) {
      setErr(x.message);
      return false;
    }
  };

  const send = (parent) => async (text) => {
    const ok = await act(() => api(url, 'POST', { text, parent }), true);
    if (ok) setReplyTo(null);
    return ok;
  };

  const render = (c) => (
    <div className="lf-comment">
      <Avatar size={30} user={c.author} />
      <div className="sk-grow">
        <div className="lf-bubble">
          <button className="who" onClick={() => open(c.author.username)}>{c.author.name}</button>
          <span className="mute"> · {ago(c.createdAt)}</span>
          <div>{c.text}</div>
          {c.flagged && <div className="mute">Under review by a moderator</div>}
        </div>
        <div className="lf-react">
          {EMOJIS.map((emoji) => {
            const n = c.reactions.filter((r) => r.emoji === emoji).length;
            const on = c.reactions.some((r) => r.emoji === emoji && r.by === me._id);
            return (
              <button key={emoji} className={on ? 'on' : ''} aria-pressed={on} aria-label={`React ${emoji}`}
                onClick={() => act(() => api(`${commentUrl}/${c._id}/react`, 'POST', { emoji }))}>
                {emoji}{n > 0 && ' ' + n}
              </button>
            );
          })}
          {extra?.(c)}
          <button className="link" onClick={() => setReplyTo(replyTo === c._id ? null : c._id)}>Reply</button>
          {(c.author._id === me._id || me.role !== 'student') && (
            <button className="link danger" onClick={() => window.confirm('Delete this comment?') && act(() => api(`${commentUrl}/${c._id}`, 'DELETE'), true)}>
              Delete
            </button>
          )}
        </div>
        {replyTo === c._id && <Write autoFocus maxLength={maxLength} placeholder={`Reply to ${c.author.name}`} onSend={send(c._id)} />}
      </div>
    </div>
  );

  return (
    <section className={className}>
      {title && <h3>{title}</h3>}
      {hint && <p className="mute">{hint}</p>}
      {list === null && <SkList n={2} />}
      {list && list.length === 0 && <p className="mute">{empty}</p>}
      {(list || []).filter((c) => !c.parent).map((c) => (
        <div key={c._id}>
          {render(c)}
          <div className="lf-replies">
            {list.filter((r) => r.parent === c._id).map((r) => <div key={r._id}>{render(r)}</div>)}
          </div>
        </div>
      ))}
      {err && <p className="err">{err}</p>}
      <Write maxLength={maxLength} placeholder={placeholder} onSend={send(null)} />
    </section>
  );
}
