import { useState, useEffect, useRef } from 'react';
import { Ic } from '../ui/Icon';
import { Avatar } from '../ui/Avatar';
import { api } from '../../utils/api';
import { SkList } from '../ui/Skeleton';

// Bold the part of the text that matches what was typed.
const Mark = ({ text, q }) => {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (!q || i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
};

export function SearchBar({ open, autoFocus }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  const [show, setShow] = useState(false);
  const [hi, setHi] = useState(0); // highlighted row for the keyboard
  const box = useRef(null);
  const term = q.trim();

  useEffect(() => {
    setHi(0);
    if (!term) {
      setRes([]);
      return undefined;
    }
    setRes(null); // null = loading
    const t = setTimeout(
      () => api('/users/search?q=' + encodeURIComponent(term)).then(setRes).catch(() => setRes([])),
      250
    );
    return () => clearTimeout(t);
  }, [term]);

  // close when clicking anywhere else
  useEffect(() => {
    const off = (e) => box.current && !box.current.contains(e.target) && setShow(false);
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, []);

  const go = (u) => {
    open(u.username);
    setQ('');
    setShow(false);
  };

  const keys = (e) => {
    const list = res || [];
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter' && list[hi]) go(list[hi]);
    else if (e.key === 'Escape') setShow(false);
  };

  return (
    <div className="search" ref={box}>
      <div className="searchbox">
        <span className="chip">
          <Ic size={18}>
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </Ic>
        </span>
        <input
          type="search"
          placeholder="Search people..."
          aria-label="Search people"
          value={q}
          onChange={(e) => { setQ(e.target.value); setShow(true); }}
          onFocus={() => setShow(true)}
          autoFocus={autoFocus}
          onKeyDown={keys}
        />
        {q && (
          <button className="sr-clear" aria-label="Clear search" onClick={() => { setQ(''); setShow(false); }}>
            <Ic size={16} d="M18 6L6 18M6 6l12 12" />
          </button>
        )}
      </div>
      {term && show && (
        <div className="results" role="listbox" aria-label="People">
          <div className="sr-head">
            <span>People</span>
            {res && res.length > 0 && <span>{res.length}{res.length === 10 ? '+' : ''}</span>}
          </div>
          {res === null && <SkList n={2} />}
          {res && res.length === 0 && (
            <div className="sr-empty">No one found for “{term}”</div>
          )}
          {(res || []).map((u, i) => (
            <button
              key={u._id}
              role="option"
              aria-selected={i === hi}
              className={'sr-row' + (i === hi ? ' on' : '')}
              onMouseEnter={() => setHi(i)}
              onClick={() => go(u)}
            >
              <Avatar size={40} user={u} />
              <span className="sr-text">
                <b><Mark text={u.name} q={term} /></b>
                <span>
                  @<Mark text={u.username} q={term} />
                  {u.department ? ` · ${u.department}` : ''}
                </span>
              </span>
              {u.role && u.role !== 'student' && <span className={'sr-role ' + u.role}>{u.role}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
