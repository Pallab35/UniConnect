import { api } from '../../utils/api';

export function Rsvp({ e, onChange }) {
  const send = async (status) => {
    const r = await api(`/events/${e._id}/rsvp`, 'POST', { status: e.me === status ? 'none' : status });
    onChange({ ...e, ...r });
  };

  return (
    <div className="row">
      <button className={e.me === 'going' ? 'on' : ''} onClick={() => send('going')}>
        Going · {e.goingCount}
      </button>
      <button className={e.me === 'interested' ? 'on' : ''} onClick={() => send('interested')}>
        Interested · {e.interestedCount}
      </button>
    </div>
  );
}