import { useState } from 'react';
import { Avatar } from '../ui/Avatar';
import { Comments } from '../ui/Comments';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';

export function Question({ q, me, open, reload, expanded = false }) {
  const [show, setShow] = useState(expanded);
  const [err, setErr] = useState('');
  const asker = q.author?._id === me._id;

  const act = async (fn) => {
    setErr('');
    try {
      await fn();
      await reload();
    } catch (x) {
      setErr(x.message);
    }
  };

  // Shown under each top-level answer.
  const accept = (a) => {
    if (a.parent) return null;
    const best = q.accepted === a._id;
    return (
      <>
        {best && <span className="lf-status done">✓ Accepted</span>}
        {asker && a.author._id !== me._id && (
          <button type="button" className="link" onClick={() => act(() => api(`/help/${q._id}/accept`, 'POST', { answer: a._id }))}>
            {best ? 'Undo accept' : 'Accept answer'}
          </button>
        )}
      </>
    );
  };

  return (
    <article className="card post">
      <div className="head">
        <Avatar user={q.author} />
        <div className="sk-grow">
          <b>{q.title}</b>
          <div className="mute">
            <button className="who" onClick={() => open(q.author.username)}>{q.author.name}</button> · {ago(q.createdAt)}
          </div>
        </div>
        <span className={'lf-status' + (q.accepted ? ' done' : '')}>{q.accepted ? 'Resolved' : 'Open'}</span>
      </div>
      {q.details && <p>{q.details}</p>}
      {q.best && (
        <div className="hp-best">
          <b>✓ Accepted answer by {q.best.name}</b>
          <div>{q.best.text}</div>
        </div>
      )}
      <div className="actions">
        <span className="tag brandtag">{q.course}</span>
        <span className={'tag hp-' + q.urgency.toLowerCase()}>{q.urgency}</span>
        <span className="grow" />
        <span className="mute">{q.answerCount} answer{q.answerCount === 1 ? '' : 's'}</span>
        <button className={show ? 'on' : 'primary'} aria-expanded={show} onClick={() => setShow(!show)}>
          {show ? 'Hide' : q.accepted || asker ? 'View answers' : 'Answer'}
        </button>
        {(asker || me.role !== 'student') && (
          <button className="link danger" onClick={() => window.confirm('Delete this question?') && act(() => api('/help/' + q._id, 'DELETE'))}>
            Delete
          </button>
        )}
      </div>
      {err && <p className="err">{err}</p>}
      {show && (
        <Comments
          className="comments" url={`/help/${q._id}/answers`} commentUrl="/help/answers" me={me} open={open} onCount={reload}
          placeholder={asker ? 'Add more information' : 'Write an answer'} empty="No answers yet." maxLength={1000} extra={accept}
        />
      )}
    </article>
  );
}
