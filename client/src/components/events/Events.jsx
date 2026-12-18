import { useLive } from '../../utils/live';
import { useState, useEffect, useCallback } from 'react';
import { Ic } from '../ui/Icon';
import { EventCard } from './EventCard';
import { SkEvents } from '../ui/Skeleton';
import { api, shrink } from '../../utils/api';

export function Events({ openEvent }) {
  const blank = { title: '', description: '', location: '', date: '' };
  const [list, setList] = useState(null); // null = loading, false = failed
  const [q, setQ] = useState('');
  const [past, setPast] = useState(false);
  const [form, setForm] = useState(false);
  const [f, setF] = useState(blank);
  const [img, setImg] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(() =>
    api(`/events?when=${past ? 'past' : 'upcoming'}&q=${encodeURIComponent(q)}`)
      .then(setList)
      .catch(() => setList(false)),
    [q, past]
  );

  useLive((d) => d.area === 'events' || d.area === 'teams', load);
  useEffect(() => {
    setList(null);
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      setImg(await shrink(file, 1000, 500, true));
      setErr('');
    } catch (x) {
      setErr(x.message);
    }
  };

  const create = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      await api('/events', 'POST', { ...f, date: f.date ? new Date(f.date).toISOString() : '', image: img });
      setF(blank);
      setImg(null);
      setForm(false);
      setPast(false);
      load();
    } catch (x) {
      setErr(x.message);
    }
  };

  return (
    <>
      <div className="card evctrl">
        <input placeholder="Search events" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={!past ? 'on' : ''} onClick={() => setPast(false)}>
          Upcoming
        </button>
        <button className={past ? 'on' : ''} onClick={() => setPast(true)}>
          Past
        </button>
        <button className="primary" onClick={() => setForm(!form)}>
          {form ? 'Close' : 'Create event'}
        </button>
      </div>
      {form && (
        <form className="card eform" onSubmit={create}>
          <label>
            Title
            <input value={f.title} maxLength={120} onChange={set('title')} />
          </label>
          <label>
            Date and time
            <input type="datetime-local" value={f.date} onChange={set('date')} />
          </label>
          <label>
            Location
            <input placeholder="Auditorium, Room 301..." value={f.location} onChange={set('location')} />
          </label>
          <label>
            Description
            <textarea rows={3} maxLength={1000} value={f.description} onChange={set('description')} />
          </label>
          <label>
            Cover photo
            <input type="file" accept="image/*" onChange={pick} />
          </label>
          {img && <img className="coverprev" alt="Selected cover" src={img} />}
          {err && <p className="err">{err}</p>}
          <button className="primary">Publish event</button>
        </form>
      )}
      {list === null && <SkEvents />}
      {list === false && <p className="err">Could not load events.</p>}
      {list && list.length === 0 && (
        <p className="mute">{past ? 'No past events.' : 'No upcoming events yet. Create the first one.'}</p>
      )}
      {(list || []).map((e) => (
        <EventCard
          key={e._id}
          e={e}
          onOpen={openEvent}
          onChange={(ev) => setList((l) => l.map((x) => (x._id === ev._id ? ev : x)))}
        />
      ))}
    </>
  );
}