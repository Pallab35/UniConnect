import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';

export function Notifications() {
  const [ns, setNs] = useState([]);

  useEffect(() => {
    api('/notifications').then((n) => {
      setNs(n);
      api('/notifications/read', 'POST');
    });
  }, []);

  const msg = {
    follow: 'started following you',
    like: 'liked your post',
    comment: 'commented on your post'
  };

  return (
    <>
      {ns.length === 0 && <p className="mute">No notifications yet.</p>}
      {ns.map((n) => (
        <div key={n._id} className="card">
          {!n.read && <span className="dot" />}
          <b>{n.from?.name}</b> {msg[n.type]}
          <span className="mute">· {ago(n.createdAt)}</span>
        </div>
      ))}
    </>
  );
}