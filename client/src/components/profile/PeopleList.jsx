import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../ui/Avatar';
import { api } from '../../utils/api';

export function PeopleList({ title, url, empty, me, setMe, open, onClose, onFollow }) {
  const ref = useRef(null);
  const [people, setPeople] = useState(null);

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  useEffect(() => {
    api(url).then(setPeople).catch(() => setPeople(false));
  }, [url]);

  const toggle = async (u) => {
    try {
      const r = await api(`/users/${u._id}/follow`, 'POST');
      setMe({ ...me, following: r.following ? [...me.following, u._id] : me.following.filter((i) => i !== u._id) });
      onFollow();
    } catch {
      /* leave the button as it was */
    }
  };

  return (
    <dialog
      ref={ref}
      className="lf-dialog"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="plist-top">
        <h2>{title}</h2>
        <button className="link" onClick={onClose}>
          Close
        </button>
      </div>
      {people === null && <p className="mute plist-msg">Loading…</p>}
      {people === false && <p className="err plist-msg">Could not load this list.</p>}
      {people && people.length === 0 && <p className="mute plist-msg">{empty}</p>}
      {people && people.length > 0 && (
        <ul className="plist">
          {people.map((u) => {
            const following = me.following.includes(u._id);
            return (
              <li key={u._id} className="prow">
                <button className="prow-who" onClick={() => open(u.username)}>
                  <Avatar size={40} user={u} />
                  <span className="ptext">
                    <b>{u.name}</b>
                    <span className="mute">
                      @{u.username}
                      {u.department && ' · ' + u.department}
                    </span>
                  </span>
                </button>
                {u._id !== me._id && (
                  <button className={following ? 'on' : 'primary'} onClick={() => toggle(u)}>
                    {following ? 'Following' : 'Follow'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </dialog>
  );
}
