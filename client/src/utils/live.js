import { useEffect, useRef } from 'react';
import { getSocket } from '../components/chat/socket';

// Calls fn when the server says something changed. `match` picks the updates
// you care about, e.g. (d) => d.area === 'events'. Bursts are merged so a page
// reloads at most once every `wait` ms.
export function useLive(match, fn, wait = 400) {
  const ref = useRef({ match, fn });
  ref.current = { match, fn };
  useEffect(() => {
    const s = getSocket();
    let t = null;
    let hits = [];
    const h = (d) => {
      if (!ref.current.match(d)) return;
      hits.push(d);
      clearTimeout(t);
      t = setTimeout(() => {
        const all = hits;
        hits = [];
        ref.current.fn(all[all.length - 1], all);
      }, wait);
    };
    s.on('live', h);
    return () => {
      clearTimeout(t);
      s.off('live', h);
    };
  }, [wait]);
}

// Same idea for events sent only to me: 'notify' and 'me'.
export function useMine(event, fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const s = getSocket();
    const h = (d) => ref.current(d);
    s.on(event, h);
    return () => s.off(event, h);
  }, [event]);
}

export const activeText = (online, lastActive) => {
  if (online) return 'Active now';
  if (!lastActive) return 'Offline';
  const m = Math.floor((Date.now() - new Date(lastActive)) / 60000);
  if (m < 1) return 'Active just now';
  if (m < 60) return `Active ${m}m ago`;
  if (m < 1440) return `Active ${Math.floor(m / 60)}h ago`;
  const d = Math.floor(m / 1440);
  return d < 7 ? `Active ${d}d ago` : d < 60 ? `Active ${Math.floor(d / 7)}w ago` : 'Offline';
};

// short form for the small badge on an avatar: "5m", "3h"
export const activeShort = (lastActive) => {
  if (!lastActive) return '';
  const m = Math.floor((Date.now() - new Date(lastActive)) / 60000);
  return m < 60 ? `${Math.max(1, m)}m` : m < 1440 ? `${Math.floor(m / 60)}h` : m < 7 * 1440 ? `${Math.floor(m / 1440)}d` : '';
};
