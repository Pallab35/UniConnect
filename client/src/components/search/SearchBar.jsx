import { useState, useEffect } from 'react';
import { Ic } from '../ui/Icon';
import { api } from '../../utils/api';
import { SkList } from '../ui/Skeleton';

export function SearchBar({ open }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);

  useEffect(() => {
    if (!q.trim()) {
      setRes([]);
      return;
    }
    setRes(null); // null = loading
    const t = setTimeout(
      () => api('/users/search?q=' + encodeURIComponent(q)).then(setRes).catch(() => setRes([])),
      250
    );
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="search">
      <div className="searchbox">
        <span className="chip">
          <Ic size={18}>
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </Ic>
        </span>
        <input
          placeholder="Search UniConnect..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {q.trim() && (
        <div className="results card">
          {res === null && <SkList n={2} />}
          {res && res.length === 0 && <span className="mute">No students found</span>}
          {(res || []).map((u) => (
            <button
              key={u._id}
              className="link"
              onClick={() => {
                open(u.username);
                setQ('');
              }}
            >
              {u.name}{' '}
              <span className="mute">@{u.username}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}