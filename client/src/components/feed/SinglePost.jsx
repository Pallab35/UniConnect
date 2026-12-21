import { useState, useEffect } from 'react';
import { api } from '../../utils/api';
import { SkPosts } from '../ui/Skeleton';
import { Post } from './Post';

const BACK = { notes: 'Notifications', feed: 'Home', chat: 'Messages', events: 'Events', event: 'Event', lost: 'Lost & Found', help: 'Academic Help', profile: 'Profile', mod: 'Review queue' };

export function SinglePost({ id, me, open, back, from = 'notes' }) {
  const [p, setP] = useState(null); // null = loading, false = gone

  useEffect(() => {
    api('/posts/' + id).then(setP).catch(() => setP(false));
  }, [id]);

  return (
    <>
      <button className="link" onClick={back}>← {BACK[from] || 'Back'}</button>
      {p === null && <SkPosts n={1} />}
      {p === false && <p className="mute">This post is no longer available.</p>}
      {p && <Post p={p} me={me} open={open} onDelete={back} showComments />}
    </>
  );
}
