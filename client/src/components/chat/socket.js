import { useEffect, useRef, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { api } from '../../utils/api';

const URL = import.meta.env.VITE_SOCKET_URL || (import.meta.env.DEV ? `http://${window.location.hostname}:5000` : '/');
let socket;

export const getSocket = () => {
  if (!socket) socket = io(URL, { auth: (cb) => cb({ token: localStorage.token }) });
  return socket;
};

export function useSocket(event, fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const s = getSocket();
    const h = (d) => ref.current(d);
    s.on(event, h);
    return () => s.off(event, h);
  }, [event]);
}

// connection list that stays up to date
export function useChats() {
  const [chats, setChats] = useState(null);
  const load = useCallback(() => api('/chat').then(setChats).catch(() => setChats((c) => c || [])), []);
  useEffect(() => { load(); }, [load]);
  useSocket('chat:changed', load);
  useSocket('message', load);
  useSocket('seen', load);
  useSocket('delivered', load);
  useSocket('presence', (d) =>
    setChats((l) => l && l.map((c) => (c.user._id === d.id ? { ...c, online: d.online, user: { ...c.user, lastActive: d.lastActive || c.user.lastActive } } : c)))
  );
  useSocket('connect', load);
  return [chats, load];
}
