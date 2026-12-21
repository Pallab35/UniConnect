import { Rsvp } from './Rsvp';
import { when } from '../../utils/format';

export function EventCard({ e, onOpen, onChange }) {
  const d = new Date(e.date);
  return (
    <article className="card event">
      {e.hasImage && (
        <img className="evimg" loading="lazy" decoding="async" alt={`${e.title} photo`} src={`/api/events/${e._id}/image`} />
      )}
      <div className="evrow">
        <div className="dbadge">
          <b>{d.getDate()}</b>
          <span>{d.toLocaleString(undefined, { month: 'short' })}</span>
        </div>
        <div className="evinfo">
          <button className="who" onClick={() => onOpen(e._id)}>
            {e.title}
          </button>
          <div className="mute">
            {when(e.date)}{e.location && ' · ' + e.location}
          </div>
          {e.description && <p className="evdesc">{e.description}</p>}
        </div>
      </div>
      <div className="actions">
        <Rsvp e={e} onChange={onChange} />
        <span className="grow" />
        <button className="link" onClick={() => onOpen(e._id)}>
          {e.teamCount} team{e.teamCount === 1 ? '' : 's'} · View
        </button>
      </div>
    </article>
  );
}