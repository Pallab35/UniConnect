import { useState } from 'react';
import { Avatar } from '../ui/Avatar';
import { SkList } from '../ui/Skeleton';
import { api } from '../../utils/api';

export function TeamCard({ t, me, myTeam, open, act }) {
  const [sug, setSug] = useState(null);
  const [finding, setFinding] = useState(false);

  const find = async () => {
    setFinding(true);
    try {
      setSug(await api(`/teams/${t._id}/suggestions`));
    } catch {
      setSug(false);
    }
    setFinding(false);
  };
  const inTeam = t.members.some((m) => m._id === me._id);
  const leader = t.members[0] && t.members[0]._id === me._id;

  return (
    <div className="card team">
      <div className="row">
        <h3>{t.name}</h3>
        <span className="grow" />
        <span className="mute">{t.members.length} member{t.members.length === 1 ? '' : 's'}</span>
      </div>
      {t.skillsNeeded.length > 0 && (
        <div className="tags">
          <span className="mute">Needs:</span>
          {t.skillsNeeded.map((s) => (
            <span key={s} className="tag brandtag">{s}</span>
          ))}
        </div>
      )}
      <div className="members">
        {t.members.map((m) => (
          <button key={m._id} className="who mem" onClick={() => open(m.username)}>
            <Avatar size={28} user={m} />
            {m.name}
          </button>
        ))}
      </div>
      <div className="row">
        {inTeam ? (
          <button onClick={() => act(() => api(`/teams/${t._id}/leave`, 'POST'))}>
            Leave team
          </button>
        ) : !myTeam && (
          <button className="primary" onClick={() => act(() => api(`/teams/${t._id}/join`, 'POST'))}>
            Join team
          </button>
        )}
        {(leader || me.role !== 'student') && (
          <button className="link danger" onClick={() => act(() => api('/teams/' + t._id, 'DELETE'))}>
            Delete team
          </button>
        )}
        {t.skillsNeeded.length > 0 && (
          <button className="link" onClick={find}>
            Find teammates
          </button>
        )}
      </div>
      {finding && <div className="sug"><SkList n={3} /></div>}
      {!finding && sug === false && <p className="err">Could not load suggestions.</p>}
      {!finding && sug && (
        <div className="sug">
          {sug.length === 0 && <p className="mute">No students with matching skills yet.</p>}
          {sug.map((u) => (
            <button key={u._id} className="who mem" onClick={() => open(u.username)}>
              <Avatar size={28} user={u} />
              {u.name}{' '}
              <span className="mute">{u.matches.join(', ')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}