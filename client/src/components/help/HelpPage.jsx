import { useLive } from '../../utils/live';
import { useState, useEffect, useCallback } from 'react';
import { SearchBar } from '../search/SearchBar';
import { SkRows } from '../ui/Skeleton';
import { Avatar } from '../ui/Avatar';
import { AskForm } from './AskForm';
import { Question } from './Question';
import { api } from '../../utils/api';

const TABS = [['open', 'Open'], ['resolved', 'Resolved'], ['mine', 'My requests'], ['answered', 'My answers']];

export function HelpPage({ me, open, focus }) {
  const [data, setData] = useState(null); // null = loading, false = failed
  const [tab, setTab] = useState('open');
  const [course, setCourse] = useState('');
  const [only, setOnly] = useState(focus || null); // one question, opened from a notification
  const [form, setForm] = useState(false);

  const load = useCallback(() => api('/help').then(setData).catch(() => setData((d) => d || false)), []);
  useLive((d) => d.area === 'help', load);
  useEffect(() => {
    load();
  }, [load]);

  const items = data?.items || [];
  const counts = items.reduce((c, r) => ({ ...c, [r.course]: (c[r.course] || 0) + 1 }), {});
  const shown = items.filter(
    (r) => only ? r._id === only :
      (!course || r.course === course) &&
      { open: !r.accepted, resolved: !!r.accepted, mine: r.author?._id === me._id, answered: r.answeredByMe }[tab]
  );

  return (
    <>
      <aside className="left">
        <SearchBar open={open} />
        <div className="card">
          <h3 className="side">Courses</h3>
          {[['', items.length], ...Object.entries(counts).sort()].map(([c, n]) => (
            <button key={c} className={'hp-course' + (course === c ? ' on' : '')} aria-pressed={course === c} onClick={() => { setOnly(null); setCourse(c); }}>
              <span>{c || 'All courses'}</span>
              <span className="tag">{n}</span>
            </button>
          ))}
        </div>
      </aside>

      <main>
        <div className="card lf-top">
          <div>
            <h2>Academic Help</h2>
            <div className="mute">Ask a question and get answers from peers and seniors.</div>
          </div>
          <button className="primary" onClick={() => setForm(!form)}>{form ? 'Close' : '+ Ask a question'}</button>
        </div>
        {form && <AskForm onDone={() => { setForm(false); setOnly(null); setTab('open'); setCourse(''); load(); }} />}
        {only ? (
          <button className="link" onClick={() => setOnly(null)}>← All questions</button>
        ) : (
          <div className="card lf-tabs">
            {TABS.map(([t, label]) => (
              <button key={t} className={tab === t ? 'primary' : ''} onClick={() => setTab(t)}>{label}</button>
            ))}
          </div>
        )}
        {data === null && <SkRows n={3} />}
        {data === false && <p className="err">Could not load questions.</p>}
        {data && shown.length === 0 && <p className="mute">{only ? 'This question is no longer available.' : 'No questions here yet.'}</p>}
        {shown.map((r) => <Question key={r._id} q={r} me={me} open={open} reload={load} expanded={r._id === only} />)}
      </main>

      <aside className="right">
        <div className="card">
          <h3>Top helpers this week</h3>
          {!data?.top?.length && <p className="mute">No accepted answers yet this week.</p>}
          {data?.top?.map((h, i) => (
            <button key={h.user._id} className="lf-match" onClick={() => open(h.user.username)}>
              <span className="row">
                <Avatar size={32} user={h.user} />
                <span className="hp-helper">
                  <b>{h.user.name}</b>
                  <span className="mute">{h.count} accepted answer{h.count === 1 ? '' : 's'}</span>
                </span>
              </span>
              <span className="tag">#{i + 1}</span>
            </button>
          ))}
        </div>
        <div className="card">
          <h3>Your stats</h3>
          <div className="hp-stats">
            {[['Answers given', data?.stats?.given], ['Accepted', data?.stats?.accepted], ['Open requests', data?.stats?.open]].map(([t, n]) => (
              <div key={t}><b>{n ?? 0}</b><span className="mute">{t}</span></div>
            ))}
          </div>
        </div>
      </aside>
    </>
  );
}
