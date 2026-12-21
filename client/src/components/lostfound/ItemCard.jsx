import { useState } from 'react';
import { api } from '../../utils/api';
import { when } from '../../utils/format';

// Pending until handed over: a found item is then "Delivered", a lost one "Returned".
export const statusOf = (i) => (i.status === 'open' ? 'Pending' : i.type === 'found' ? 'Delivered' : 'Returned');

export function ItemCard({ item: i, open, reload, onView, detail }) {
  const [writing, setWriting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const found = i.type === 'found';

  const act = async (fn) => {
    setErr('');
    try {
      await fn();
      setWriting(false);
      reload();
    } catch (x) {
      setErr(x.message);
    }
  };

  const claim = (e) => {
    e.preventDefault();
    act(() => api(`/lostfound/${i._id}/claim`, 'POST', { message: msg }));
  };

  return (
    <article
      className={detail ? 'lf-item lf-detail' : 'card lf-item lf-click'}
      onClick={(e) => !detail && !e.target.closest('button, form, textarea') && onView()}
    >
      <div className="lf-photo">
        {i.hasImage ? <img alt={i.title} loading="lazy" decoding="async" src={`/api/lostfound/${i._id}/image`} /> : <span className="mute">No photo</span>}
        <span className={'lf-badge ' + i.type}>{found ? 'Found' : 'Lost'}</span>
        {i.match > 0 && <span className="lf-badge score">{i.match}% match</span>}
      </div>
      <div className="lf-body">
        {detail ? <h2>{i.title}</h2> : <button className="who" onClick={onView}>{i.title}</button>}
        <div><span className={'lf-status' + (i.status === 'open' ? '' : ' done')}>{statusOf(i)}</span></div>
        <div className="mute">{i.location}</div>
        <div className="mute">{when(i.date)}</div>
        {detail && <p>{i.description || 'No description added.'}</p>}
        {detail && <div className="mute">Reported {when(i.createdAt)}</div>}
        <div className="mute">
          By <button className="who" onClick={() => open(i.reporter.username)}>{i.reporter.name}</button>
        </div>
        <div className="lf-actions">
          <span className="tag">{i.category}</span>
          {!i.mine && !i.claimed && i.status === 'open' && (
            <button className="primary" onClick={() => setWriting(!writing)}>
              {found ? 'This is mine' : 'I found this'}
            </button>
          )}
          {!detail && i.mine && i.claims.length > 0 && (
            <button className="link" onClick={onView}>{i.claims.length} message{i.claims.length === 1 ? '' : 's'}</button>
          )}
          {!i.mine && i.claimed && <span className="mute">Message sent</span>}
        </div>
        {!detail && (
          <button className="link lf-count" onClick={onView}>
            {i.commentCount ? `${i.commentCount} comment${i.commentCount === 1 ? '' : 's'}` : 'Add a comment'}
          </button>
        )}
        {writing && (
          <form onSubmit={claim}>
            <textarea
              rows={3}
              maxLength={300}
              value={msg}
              onChange={(e) => setMsg(e.target.value)}
              placeholder={found ? 'Describe a detail only the owner would know, and how to reach you' : 'Say where you have it and how to reach you'}
            />
            <button className="primary">Send to reporter</button>
          </form>
        )}
        {detail && i.mine && i.claims.map((c) => (
          <div key={c._id} className="lf-claim">
            <button className="who" onClick={() => open(c.by.username)}>{c.by.name}</button>
            <div>{c.message}</div>
          </div>
        ))}
        {detail && i.mine && (
          <div className="lf-actions">
            {i.status === 'open' && (
              <button onClick={() => act(() => api(`/lostfound/${i._id}/returned`, 'POST'))}>{found ? 'Mark delivered' : 'Mark returned'}</button>
            )}
            <button className="link danger" onClick={() => window.confirm('Delete this report?') && act(() => api('/lostfound/' + i._id, 'DELETE'))}>
              Delete
            </button>
          </div>
        )}
        {err && <p className="err">{err}</p>}
      </div>
    </article>
  );
}
