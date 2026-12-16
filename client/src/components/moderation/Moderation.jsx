import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { SkPosts } from '../ui/Skeleton';

export function Moderation() {
  const [ps, setPs] = useState(null); // null = loading, false = failed
  const load = () => api('/mod/reports').then(setPs).catch(() => setPs(false));

  useEffect(() => {
    load();
  }, []);

  const flag = async (id, flagged) => {
    await api(`/mod/posts/${id}/flag`, 'POST', { flagged });
    load();
  };

  return (
    <>
      {ps === null && <SkPosts n={2} />}
      {ps === false && <p className="err">Could not load reports.</p>}
      {ps && ps.length === 0 && <p className="mute">No reported posts.</p>}
      {(ps || []).map((p) => (
        <div key={p._id} className="card">
          <b>{p.author.name}</b>{' '}
          <span className="mute">
            {p.reports.length} report(s){p.flagged ? ' · hidden' : ''}
          </span>
          <p>{p.text}</p>
          <div className="row">
            <button className="danger" onClick={() => flag(p._id, true)}>
              Hide post
            </button>
            <button onClick={() => flag(p._id, false)}>Dismiss reports</button>
          </div>
        </div>
      ))}
    </>
  );
}