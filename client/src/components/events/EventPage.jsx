import { useLive } from '../../utils/live';
import { useState, useEffect, useCallback } from 'react';
import { Ic } from '../ui/Icon';
import { Avatar } from '../ui/Avatar';
import { TeamCard } from './TeamCard';
import { Rsvp } from './Rsvp';
import { SkEventPage } from '../ui/Skeleton';
import { api, list } from '../../utils/api';
import { when } from '../../utils/format';

export function EventPage({ id, me, open, back }) {
  const [d, setD] = useState(null);
  const [tf, setTf] = useState({ name: '', skills: '' });
  const [err, setErr] = useState('');
  const [teamErr, setTeamErr] = useState(''); // shown next to the teams, not at the top
  const [formErr, setFormErr] = useState(''); // shown inside the "Create team" form
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => api('/events/' + id).then(setD).catch(() => setD(false)), [id]);

  useLive((d) => d.area === 'events' || d.area === 'teams', load);
  useEffect(() => {
    load();
  }, [load]);

  if (d === false)
    return (
      <>
        <button className="link" onClick={back}>
          ← Events
        </button>
        <p className="mute">This event no longer exists.</p>
      </>
    );

  if (!d)
    return (
      <>
        <button className="link" onClick={back}>
          ← Events
        </button>
        <SkEventPage />
      </>
    );

  const e = d.event;
  const att = d.attendees || { going: [], interested: [] };
  const myTeam = d.teams.find((t) => t.members.some((m) => m._id === me._id));

  // join / leave / delete a team
  const act = async (fn) => {
    setTeamErr('');
    try {
      await fn();
      load();
    } catch (x) {
      setTeamErr(x.message);
    }
  };

  const createTeam = async (ev) => {
    ev.preventDefault();
    if (!tf.name.trim()) return setFormErr('Give your team a name');
    setFormErr('');
    setSaving(true);
    try {
      await api(`/events/${id}/teams`, 'POST', { name: tf.name.trim(), skillsNeeded: list(tf.skills) });
      setTf({ name: '', skills: '' });
      load();
    } catch (x) {
      setFormErr(x.message);
    }
    setSaving(false);
  };

  const del = async () => {
    try {
      await api('/events/' + id, 'DELETE');
      back();
    } catch (x) {
      setErr(x.message);
    }
  };

  return (
    <>
      <button className="link" onClick={back}>
        ← Events
      </button>
      <div className="card event">
        {e.hasImage && (
          <img className="evimg" decoding="async" alt={`${e.title} photo`} src={`/api/events/${e._id}/image`} />
        )}
        <h2>{e.title}</h2>
        <div className="mute">
          {when(e.date)}{e.location && ' · ' + e.location}
        </div>
        {e.description && <p className="evdesc">{e.description}</p>}
        <div className="mute">
          Posted by{' '}
          <button className="who" onClick={() => open(e.createdBy.username)}>
            {e.createdBy.name}
          </button>
        </div>
        <div className="actions">
          <Rsvp e={e} onChange={(ev) => {
              setD({ ...d, event: ev });
              load();
            }}
          />
          <span className="grow" />
          {(e.createdBy._id === me._id || me.role !== 'student') && (
            <button className="link danger" onClick={del}>
              Delete event
            </button>
          )}
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {[
        ['Going', att.going],
        ['Interested', att.interested]
      ].map(([label, users]) => (
        <div key={label} className="card attendees">
          <h3>
            {label} · {users.length}
          </h3>
          {users.length === 0 ? (
            <p className="mute">No one yet.</p>
          ) : (
            <div className="members">
              {users.map((u) => (
                <button key={u._id} className="who mem" onClick={() => open(u.username)}>
                  <Avatar size={28} user={u} />
                  {u.name}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <h3 className="sect">Teams</h3>
      {teamErr && <p className="err">{teamErr}</p>}
      {d.teams.length === 0 && <p className="mute">No teams yet. Start one below.</p>}
      {d.teams.map((t) => (
        <TeamCard key={t._id} t={t} me={me} myTeam={myTeam} open={open} act={act} />
      ))}
      {myTeam ? (
        <p className="mute">
          You are in the team &quot;{myTeam.name}&quot;. Leave it to join or create another team for this event.
        </p>
      ) : (
        <form className="card eform" onSubmit={createTeam}>
          <label>
            Team name
            <input
              value={tf.name}
              maxLength={60}
              onChange={(ev) => setTf({ ...tf, name: ev.target.value })}
            />
          </label>
          <label>
            Skills you need (separate with commas)
            <input
              placeholder="React, UI design"
              value={tf.skills}
              onChange={(ev) => setTf({ ...tf, skills: ev.target.value })}
            />
          </label>
          {formErr && <p className="err">{formErr}</p>}
          <button className="primary" disabled={saving}>{saving ? 'Creating...' : 'Create team'}</button>
        </form>
      )}
    </>
  );
}