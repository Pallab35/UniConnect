import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { SkPosts } from '../ui/Skeleton';

export function Moderation() {
  const [items, setItems] = useState(null); // null = loading, false = failed
  const load = () => api('/mod/reports').then(setItems).catch(() => setItems(false));

  useEffect(() => {
    load();
  }, []);

  const flag = async (it, flagged) => {
    await api(`/mod/${it.kind}s/${it._id}/flag`, 'POST', { flagged });
    load();
  };

  return (
    <>
      {items === null && <SkPosts n={2} />}
      {items === false && <p className="err">Could not load reports.</p>}
      {items && items.length === 0 && <p className="mute">Nothing to review.</p>}
      {(items || []).map((it) => (
        <div key={it.kind + it._id} className="card">
          <b>{it.author ? it.author.name : 'Deleted user'}</b>{' '}
          <span className="mute">
            {it.kind}
            {it.reports && it.reports.length > 0 ? ` · ${it.reports.length} report(s)` : ''}
            {it.flagged ? ' · hidden' : ''}
          </span>
          {it.autoFlagged && it.flagReason && <p className="mute">Flagged by AI: {it.flagReason}</p>}
          <p>{it.text}</p>
          <div className="row">
            {!it.flagged && (
              <button className="danger" onClick={() => flag(it, true)}>
                Hide {it.kind}
              </button>
            )}
            <button onClick={() => flag(it, false)}>{it.flagged ? 'Restore' : 'Dismiss reports'}</button>
          </div>
        </div>
      ))}
    </>
  );
}
