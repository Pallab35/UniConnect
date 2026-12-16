import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { ago } from '../../utils/format';
import { SkRows } from '../ui/Skeleton';

export function Notifications() {
  const [ns, setNs] = useState(null); // null = loading, false = failed

  useEffect(() => {
    api('/notifications').then((n) => {
      setNs(n);
      const unreadIds = n.filter((x) => !x.read).map((x) => x._id);
      if (unreadIds.length) api('/notifications/read', 'POST', { ids: unreadIds }).catch(() => {});
    }).catch(() => setNs(false));
  }, []);

  const msg = {
    follow: 'started following you',
    like: 'liked your post',
    comment: 'commented on your post',
    reply: 'replied to your comment',
    commentreact: 'reacted to your comment',
    claim: 'responded to your lost & found report',
    itemcomment: 'commented on your lost & found report',
    itemreply: 'replied to your lost & found comment',
    itemreact: 'reacted to your lost & found comment'
  };

  return (
    <>
      {ns === null && <SkRows />}
      {ns === false && <p className="err">Could not load notifications.</p>}
      {ns && ns.length === 0 && <p className="mute">No notifications yet.</p>}
      {(ns || []).map((n) => (
        <div key={n._id} className="card">
          {!n.read && <span className="dot" />}
          <b>{n.from?.name}</b> {msg[n.type]}
          <span className="mute">· {ago(n.createdAt)}</span>
        </div>
      ))}
    </>
  );
}