import { useState, useEffect } from 'react';
import { Ic } from '../ui/Icon';
import { api } from '../../utils/api';

export function SearchBar({ open }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);

  useEffect(() => {
    if (!q.trim()) {
      setRes([]);
      return;
    }
    const t = setTimeout(
      () => api('/search/users?q=' + encodeURIComponent(q)).then(setRes).catch(() => {}),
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
          {res.length === 0 && <span className="mute">No students found</span>}
          {res.map((u) => (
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