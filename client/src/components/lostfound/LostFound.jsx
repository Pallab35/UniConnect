import { useLive } from '../../utils/live';
import { useState, useEffect, useCallback } from 'react';
import { SearchBar } from '../search/SearchBar';
import { Sk } from '../ui/Skeleton';
import { ItemCard } from './ItemCard';
import { ItemDetails } from './ItemDetails';
import { ReportForm, CATEGORIES } from './ReportForm';
import { api } from '../../utils/api';

const TABS = [['all', 'All items'], ['lost', 'Lost'], ['found', 'Found'], ['mine', 'My reports']];
const DATES = [['', 'Any time'], ['1', 'Last 24 hours'], ['7', 'Last 7 days'], ['30', 'Last 30 days']];

export function LostFound({ me, open, focus }) {
  const [items, setItems] = useState(null); // null = loading, false = failed
  const [tab, setTab] = useState('all');
  const [cat, setCat] = useState('');
  const [place, setPlace] = useState('');
  const [days, setDays] = useState('');
  const [form, setForm] = useState(false);
  const [selId, setSelId] = useState(focus || null);

  const load = useCallback(() => api('/lostfound').then(setItems).catch(() => setItems(false)), []);
  useLive((d) => d.area === 'lostfound', load);
  useEffect(() => {
    load();
  }, [load]);

  const all = items || [];
  const places = [...new Set(all.map((i) => i.location))].sort();
  const shown = all.filter(
    (i) =>
      (tab === 'all' || (tab === 'mine' ? i.mine : i.status === 'open' && i.type === tab)) &&
      (!cat || i.category === cat) &&
      (!place || i.location === place) &&
      (!days || Date.now() - new Date(i.date) <= days * 86400000)
  );
  const selected = all.find((i) => i._id === selId);
  const matches = all.filter((i) => i.match).sort((a, b) => b.match - a.match).slice(0, 5);

  return (
    <>
      <aside className="left">
        <SearchBar open={open} />
        <div className="card lf-filters">
          <h3>Filters</h3>
          <div className="sub">Category</div>
          <div className="tags">
            {['', ...CATEGORIES].map((c) => (
              <button key={c} className={'tag' + (cat === c ? ' brandtag' : '')} aria-pressed={cat === c} onClick={() => setCat(c)}>
                {c || 'All'}
              </button>
            ))}
          </div>
          <label className="sub">
            Location
            <select value={place} onChange={(e) => setPlace(e.target.value)}>
              <option value="">All campus</option>
              {places.map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
          <label className="sub">
            Date
            <select value={days} onChange={(e) => setDays(e.target.value)}>
              {DATES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
        </div>
      </aside>

      <main>
        <div className="card lf-top">
          <div>
            <h2>Smart Lost &amp; Found</h2>
            <div className="mute">Report an item or browse what others have found.</div>
          </div>
          <button className="primary" onClick={() => setForm(!form)}>
            {form ? 'Close' : '+ Report item'}
          </button>
        </div>
        {form && <ReportForm onDone={() => { setForm(false); setTab('mine'); load(); }} />}
        <div className="card lf-tabs">
          {TABS.map(([t, label]) => (
            <button key={t} className={tab === t ? 'primary' : ''} onClick={() => setTab(t)}>{label}</button>
          ))}
        </div>
        {items === null && (
          <div className="lf-grid" role="status" aria-label="Loading">
            {[0, 1, 2, 3].map((n) => (
              <div className="card lf-item" key={n}>
                <Sk h={130} r={0} />
                <div className="lf-body sk-lines"><Sk w="70%" /><Sk w="50%" /><Sk w="40%" h={26} r={999} /></div>
              </div>
            ))}
          </div>
        )}
        {items === false && <p className="err">Could not load items.</p>}
        {items && selId && !selected && <p className="mute">That report is no longer available.</p>}
        {items && shown.length === 0 && <p className="mute">No items to show.</p>}
        <div className="lf-grid">
          {shown.map((i) => <ItemCard key={i._id} item={i} open={open} reload={load} onView={() => setSelId(i._id)} />)}
        </div>
      </main>

      <aside className="right">
        <div className="card">
          <h3>Possible matches</h3>
          <p className="mute">Based on your open reports.</p>
          {matches.length === 0 && <p className="mute">No matches yet.</p>}
          {matches.map((i) => (
            <button
              key={i._id}
              className="lf-match"
              onClick={() => setSelId(i._id)}
            >
              <span>
                <b>{i.title}</b>
                <span className="mute">{i.location}</span>
              </span>
              <span className="tag brandtag">{i.match}%</span>
            </button>
          ))}
        </div>
        <div className="card">
          <h3>How it works</h3>
          <ol className="lf-how">
            <li>Post a photo and description</li>
            <li>UniConnect suggests likely matches</li>
            <li>Verify and arrange a handover</li>
          </ol>
        </div>
      </aside>

      {selected && <ItemDetails item={selected} me={me} open={open} reload={load} onClose={() => setSelId(null)} />}
    </>
  );
}
