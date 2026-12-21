import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../utils/api';
import { getSocket, useSocket } from '../chat/socket';
import { Avatar } from '../ui/Avatar';
import { startRing, stopRing, endTone } from './ring';
import './call.css';

// Voice and video calls. The sound and picture go straight between the two
// phones or computers (WebRTC, always encrypted); the server only rings the other
// person and passes the connection details between them (server/src/calls.js).
//
// Start a call from anywhere with:
//   window.dispatchEvent(new CustomEvent('call:start', { detail: { conn, user, video } }))

const ask = (ev, d) =>
  new Promise((r) => getSocket().timeout(10000).emit(ev, d, (err, res) => r(err ? { error: 'No connection. Check your internet.' } : res)));
const send = (id, data) => getSocket().emit('call:signal', { id, data });
export const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}`) + `:${String(s % 60).padStart(2, '0')}`;
const FALLBACK_ICE = [{ urls: 'stun:stun.l.google.com:19302' }];
const touch = () => window.matchMedia?.('(hover: none), (pointer: coarse)').matches;
const canShare = () => !!navigator.mediaDevices?.getDisplayMedia && !touch();

// How good the connection is, from round-trip time (seconds) and lost packets (0..1): 3 bars, 2 or 1
export const rate = ({ rtt = 0, loss = 0 }) => (rtt > 0.6 || loss > 0.08 ? 1 : rtt > 0.3 || loss > 0.03 ? 2 : 3);

// quick answers for a call you cannot take now
export const REPLIES = ["Can't talk now. I'll call you back.", 'In class right now, text me?', "I'm on my way.", 'Call me later please.'];

const I = {
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  video: 'M23 7l-7 5 7 5V7zM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8',
  flip: 'M20 7h-3l-2-3H9L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM9 13.5a3 3 0 0 1 5.2-2M15 12.5a3 3 0 0 1-5.2 2M14 9.5v2h-2M10 16.5v-2h2',
  screen: 'M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 21h8M12 17v4M12 14V8M9 11l3-3 3 3',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z',
  down: 'M6 9l6 6 6-6',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  close: 'M6 6l12 12M18 6L6 18',
  again: 'M1 4v6h6M3.5 15a9 9 0 1 0 2.1-9.4L1 10',
};
const Svg = ({ d, slash, size = 26 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
    {slash && <path d="M3 3l18 18" />}
  </svg>
);
const Bars = ({ n }) => (
  <span className={'call-bars q' + n} role="img" aria-label={['', 'Poor connection', 'Fair connection', 'Good connection'][n]}>
    <i /><i /><i />
  </span>
);
const Btn = ({ d, label, on, slash, tone = '', onClick, big, keyHint }) => (
  <button type="button" className={'call-btn' + (on ? ' is-on' : '') + (tone ? ' ' + tone : '') + (big ? ' big' : '')} aria-label={label} aria-pressed={on === undefined ? undefined : !!on} title={keyHint ? `${label} (${keyHint})` : label} onClick={onClick}>
    <Svg d={d} slash={slash} />
    <span>{label}</span>
  </button>
);

const mediaError = (x) => {
  if (!navigator.mediaDevices?.getUserMedia) return 'Calls need a secure (https) address.';
  if (x && (x.name === 'NotAllowedError' || x.name === 'SecurityError')) return 'Allow microphone access for UniConnect to make calls (the lock or camera icon in the address bar).';
  if (x && x.name === 'NotFoundError') return 'No microphone found. Plug one in (or a headset) and try again.';
  if (x && (x.name === 'NotReadableError' || x.name === 'AbortError' || x.name === 'TrackStartError'))
    return 'Your microphone is being used by another app or browser tab. Close it and try again.';
  return `Could not open the microphone${x && x.name ? ` (${x.name})` : ''}.`;
};
const camError = (x) =>
  x && (x.name === 'NotAllowedError' || x.name === 'SecurityError') ? 'Camera access is blocked for UniConnect, so they can hear you but not see you.'
    : x && (x.name === 'NotReadableError' || x.name === 'AbortError' || x.name === 'TrackStartError') ? 'Your camera is being used by another app or browser, so they can hear you but not see you.'
      : 'No camera found, so they can hear you but not see you.';

export function Call() {
  const [call, setCall] = useState(null); // { id, conn, user, video, role: 'out'|'in', phase, note, secs }
  const [, redraw] = useState(0);
  const [remoteV, setRemoteV] = useState(0); // bumped when their tracks change
  const [muted, setMuted] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screen, setScreen] = useState(false);
  const [them, setThem] = useState({ mic: true, cam: true, screen: false }); // what the other person says about their side
  const [cams, setCams] = useState(1);
  const [secs, setSecs] = useState(0);
  const [camNote, setCamNote] = useState('');
  const [quality, setQuality] = useState(3);
  const [mini, setMini] = useState(false); // shrunk to a floating bubble
  const [swap, setSwap] = useState(false); // my video big, theirs small
  const [idle, setIdle] = useState(false); // video call controls hidden until a tap
  const [replies, setReplies] = useState(false);
  const [own, setOwn] = useState('');
  const now = useRef(null); // the same as call, readable inside socket handlers
  const pc = useRef(null);
  const local = useRef(null); // my microphone (and camera) stream
  const remote = useRef(null); // their stream
  const screenTrack = useRef(null);
  const queue = useRef([]); // network candidates that arrived before the offer/answer
  const chain = useRef(Promise.resolve()); // handle set-up messages one at a time, in order
  const neg = useRef({ making: false, ignore: false, ready: false });
  const facing = useRef('user');
  const answerId = useRef(null); // "Answer" pressed on the notification
  const closer = useRef(null);
  const restartT = useRef(null);
  const idleT = useRef(null);
  const level = useRef(null); // the ring that grows while they talk
  const lock = useRef(null); // keeps the screen on during a call
  const selfPos = useRef({ x: 0, y: 0 });
  const miniPos = useRef({ x: 0, y: 0 });

  const set = (c) => { now.current = c; setCall(c); };
  const patch = (p) => now.current && set({ ...now.current, ...p });
  const videoTrack = () => local.current?.getVideoTracks()[0] || null;
  const tellState = (p = {}) => {
    const c = now.current;
    if (!c?.id || !pc.current) return;
    const t = videoTrack();
    send(c.id, { state: { mic: !!local.current?.getAudioTracks()[0]?.enabled, cam: !!(t && t.enabled && t.readyState === 'live') || !!screenTrack.current, screen: !!screenTrack.current, ...p } });
  };

  const cleanup = () => {
    stopRing();
    clearTimeout(closer.current);
    clearTimeout(restartT.current);
    clearTimeout(idleT.current);
    local.current?.getTracks().forEach((t) => t.stop());
    screenTrack.current?.stop();
    local.current = null;
    screenTrack.current = null;
    if (pc.current) {
      const p = pc.current;
      p.onicecandidate = p.ontrack = p.onconnectionstatechange = p.oniceconnectionstatechange = p.onnegotiationneeded = null;
      p.close();
    }
    pc.current = null;
    remote.current = null;
    queue.current = [];
    neg.current = { making: false, ignore: false, ready: false };
    lock.current?.release?.().catch(() => {});
    lock.current = null;
    setMuted(false);
    setCamOn(false);
    setScreen(false);
    setThem({ mic: true, cam: true, screen: false });
    setSecs(0);
    setCamNote('');
    setQuality(3);
    setMini(false);
    setSwap(false);
    setIdle(false);
    setReplies(false);
    setOwn('');
  };

  // stop everything and show a short summary (or close at once with no note)
  const finish = (note, again = true) => {
    const was = now.current;
    const lasted = secs;
    cleanup();
    if (!note || !was) return set(null);
    if (was.phase === 'live') endTone();
    set({ ...was, phase: 'ended', note, secs: was.phase === 'live' ? lasted : 0, again });
    closer.current = setTimeout(() => set(null), 6000);
    return undefined;
  };

  // microphone, plus the camera for a video call. A camera that cannot be used
  // (missing, blocked, or busy in another app) never stops the call: it goes ahead with sound.
  const media = async (video) => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(mediaError(null));
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    let s;
    try { s = await navigator.mediaDevices.getUserMedia({ audio, video: false }); } catch (x) { throw new Error(mediaError(x)); }
    local.current = s;
    if (video) await addCamera(false);
    return s;
  };

  const getCamera = async () => {
    const tries = [{ facingMode: facing.current, width: { ideal: 1280 }, height: { ideal: 720 } }, true];
    let first = null;
    for (const v of tries) {
      try { return (await navigator.mediaDevices.getUserMedia({ video: v })).getVideoTracks()[0]; } catch (x) {
        first = first || x;
        if (x.name === 'NotAllowedError' || x.name === 'SecurityError') break;
      }
    }
    throw first;
  };

  // turn the camera on (also in the middle of a voice call)
  const addCamera = async (live = true) => {
    facing.current = 'user';
    try {
      const t = await getCamera();
      local.current.addTrack(t);
      setCamOn(true);
      setCamNote('');
      navigator.mediaDevices.enumerateDevices().then((l) => setCams(l.filter((d) => d.kind === 'videoinput').length)).catch(() => {});
      const p = pc.current;
      if (p && live) {
        const free = p.getTransceivers().find((x) => x.receiver.track?.kind === 'video' && !x.sender.track && !x.stopped);
        if (free && !screenTrack.current) {
          await free.sender.replaceTrack(t);
          if (free.direction === 'recvonly') free.direction = 'sendrecv'; // asks the other side again
        } else if (!screenTrack.current) p.addTrack(t, local.current);
      }
      redraw((n) => n + 1);
      if (live) tellState();
      return true;
    } catch (x) {
      setCamNote(camError(x));
      return false;
    }
  };

  const makePeer = async (id) => {
    const { iceServers } = await api('/calls/ice').catch(() => ({ iceServers: FALLBACK_ICE }));
    const p = new RTCPeerConnection({ iceServers });
    local.current?.getTracks().forEach((t) => p.addTrack(t, local.current));
    // a video call from a computer with no working camera still receives their video
    const c = now.current;
    if (c && c.video && c.role === 'out' && !videoTrack()) p.addTransceiver('video', { direction: 'recvonly' });
    p.onicecandidate = (e) => e.candidate && send(id, { candidate: e.candidate.toJSON() });
    p.ontrack = (e) => {
      const s = remote.current || (remote.current = new MediaStream());
      if (!s.getTracks().includes(e.track)) s.addTrack(e.track);
      const bump = () => setRemoteV((v) => v + 1);
      e.track.onunmute = bump;
      e.track.onmute = bump;
      e.track.onended = () => { s.removeTrack(e.track); bump(); };
      bump();
    };
    // camera, screen sharing or a new network later in the call: offer again
    // ("perfect negotiation": the callee gives way if both offer at once)
    p.onnegotiationneeded = async () => {
      if (!neg.current.ready) return;
      try {
        neg.current.making = true;
        await p.setLocalDescription();
        send(id, { sdp: p.localDescription.toJSON ? p.localDescription.toJSON() : p.localDescription });
      } catch { /* the next change tries again */ } finally { neg.current.making = false; }
    };
    const watch = () => {
      const st = p.connectionState || p.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        clearTimeout(restartT.current);
        restartT.current = null;
        if (now.current?.phase !== 'live') { patch({ phase: 'live', note: '' }); tellState(); } else patch({ note: '' });
      } else if (st === 'disconnected' || st === 'failed') {
        patch({ note: 'Reconnecting...' });
        if (now.current?.role === 'out') p.restartIce?.(); // try a new network path
        if (!restartT.current) {
          restartT.current = setTimeout(() => {
            getSocket().emit('call:end', { id });
            finish('Call dropped. Check your internet.');
          }, 20000);
        }
      }
    };
    p.onconnectionstatechange = watch;
    p.oniceconnectionstatechange = () => !('connectionState' in p) && watch();
    pc.current = p;
    return p;
  };

  // offer, answer, network candidates and call state from the other side
  const onSignal = async ({ id, data }) => {
    const p = pc.current;
    if (now.current?.id !== id) return;
    if (data.state) { setThem((t) => ({ ...t, ...data.state })); return; }
    if (!p) return;
    try {
      if (data.sdp) {
        const polite = now.current.role === 'in';
        const collision = data.sdp.type === 'offer' && (neg.current.making || p.signalingState !== 'stable');
        neg.current.ignore = !polite && collision;
        if (neg.current.ignore) return;
        await p.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') {
          await p.setLocalDescription();
          send(id, { sdp: p.localDescription.toJSON ? p.localDescription.toJSON() : p.localDescription });
        }
        neg.current.ready = true;
        for (const c of queue.current.splice(0)) await p.addIceCandidate(c).catch(() => {});
      } else if (data.candidate) {
        if (p.remoteDescription) await p.addIceCandidate(data.candidate).catch(() => {});
        else queue.current.push(data.candidate);
      }
    } catch {
      /* a broken message is ignored; the connection check reports a failure */
    }
  };

  // ---------- calling someone ----------
  const start = async ({ conn, user, video }) => {
    if (now.current && now.current.phase !== 'ended') return;
    cleanup();
    set({ id: null, conn, user, video: !!video, role: 'out', phase: 'calling', note: '' });
    try { await media(video); } catch (x) { return finish(x.message, false); }
    if (!now.current || now.current.phase === 'ended') { local.current?.getTracks().forEach((t) => t.stop()); return undefined; }
    redraw((n) => n + 1);
    startRing('out');
    const r = await ask('call:start', { conn, video: !!video });
    if (!now.current || now.current.phase === 'ended') {
      if (r.id) getSocket().emit('call:end', { id: r.id }); // hung up while it was starting
      return undefined;
    }
    if (r.error) return finish(r.error, false);
    patch({ id: r.id });
    return undefined;
  };

  // ---------- answering ----------
  const accept = async (withVideo) => {
    const c = now.current;
    if (!c || c.role !== 'in' || c.phase !== 'ringing') return undefined;
    stopRing();
    setReplies(false);
    patch({ phase: 'connecting' });
    try { await media(withVideo === undefined ? c.video : withVideo); } catch (x) {
      getSocket().emit('call:decline', { id: c.id });
      return finish(x.message, false);
    }
    await makePeer(c.id); // ready before the offer arrives
    const r = await ask('call:accept', { id: c.id });
    if (r.error) return finish(r.error, false);
    return undefined;
  };

  const decline = () => {
    if (now.current?.id) getSocket().emit('call:decline', { id: now.current.id });
    finish(null);
  };

  // decline with a short message in the chat
  const reply = async (text) => {
    const c = now.current;
    const t = String(text || '').trim();
    if (!c || !t) return;
    decline();
    api(`/chat/${c.conn}/messages`, 'POST', { text: t }).catch(() => {});
  };

  const hangup = () => {
    const c = now.current;
    if (!c) return;
    if (c.phase === 'ended') return finish(null);
    if (c.id) getSocket().emit('call:end', { id: c.id });
    finish(c.phase === 'live' ? 'Call ended' : null);
    return undefined;
  };

  const ringing = (c) => {
    if (now.current && now.current.phase !== 'ended') return;
    cleanup();
    set({ ...c, user: c.from, role: 'in', phase: 'ringing', note: '' });
    getSocket().emit('call:ringing', { id: c.id });
    startRing('in');
    if (answerId.current === c.id) { answerId.current = null; setTimeout(() => accept(), 0); }
  };

  // a call may already be ringing when the app opens (opened from the notification)
  const checkPending = () => ask('call:pending').then((c) => c && !c.error && ringing(c));

  const openChat = (conn) => {
    set(null);
    sessionStorage.chatNow = conn;
    window.dispatchEvent(new Event('open-chat'));
    window.dispatchEvent(new CustomEvent('chat:pick', { detail: conn }));
  };

  useSocket('call:incoming', ringing);
  useSocket('connect', checkPending);
  useSocket('call:ringing', ({ id }) => now.current?.id === id && now.current.phase === 'calling' && patch({ phase: 'ringing' }));
  useSocket('call:accepted', async ({ id }) => {
    if (now.current?.id !== id || now.current.role !== 'out') return;
    stopRing();
    patch({ phase: 'connecting' });
    const p = await makePeer(id);
    neg.current.making = true;
    await p.setLocalDescription(await p.createOffer());
    neg.current.making = false;
    send(id, { sdp: p.localDescription.toJSON ? p.localDescription.toJSON() : p.localDescription });
  });
  useSocket('call:signal', (d) => { chain.current = chain.current.then(() => onSignal(d)); });
  useSocket('call:taken', ({ id, by }) => {
    // answered on another device or tab
    if (now.current?.id === id && by !== getSocket().id) finish(null);
  });
  useSocket('call:ended', ({ id, reason }) => {
    const c = now.current;
    if (!c || c.id !== id || c.phase === 'ended') return;
    const out = c.role === 'out';
    const name = c.user?.name?.split(' ')[0] || 'They';
    const text = reason === 'declined' ? (out ? `${name} can't talk right now` : null)
      : reason === 'missed' ? (out ? 'No answer' : 'Missed call')
        : reason === 'cancelled' ? (out ? null : 'Missed call')
          : 'Call ended';
    finish(text);
  });

  useEffect(() => {
    checkPending();
    const go = (e) => start(e.detail || {});
    const open = (e) => {
      const { id, answer } = e.detail || {};
      if (now.current?.id === id) { if (answer) accept(); return; }
      if (answer) answerId.current = id;
      checkPending();
    };
    window.addEventListener('call:start', go);
    window.addEventListener('call:open', open);
    return () => {
      window.removeEventListener('call:start', go);
      window.removeEventListener('call:open', open);
      cleanup();
    };
  }, []);

  const live = call?.phase === 'live';

  // call timer, connection quality and the "they are talking" ring
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    let last = null;
    const q = setInterval(async () => {
      const p = pc.current;
      if (!p) return;
      try {
        const st = await p.getStats();
        let rtt = 0;
        let lost = 0;
        let got = 0;
        st.forEach((r) => {
          if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') rtt = r.currentRoundTripTime || rtt;
          if (r.type === 'inbound-rtp' && r.kind === 'audio') { lost += r.packetsLost || 0; got += r.packetsReceived || 0; }
        });
        const loss = last && got - last.got + lost - last.lost > 0 ? (lost - last.lost) / (got - last.got + lost - last.lost) : 0;
        last = { got, lost };
        setQuality(rate({ rtt, loss }));
      } catch { /* stats are optional */ }
    }, 2000);
    // keep the screen on
    const wake = () => navigator.wakeLock?.request('screen').then((l) => { lock.current = l; }).catch(() => {});
    wake();
    const back = () => document.visibilityState === 'visible' && wake();
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(t); clearInterval(q); document.removeEventListener('visibilitychange', back); };
  }, [live]);

  // a ring around their picture that grows with their voice (voice calls)
  useEffect(() => {
    const s = remote.current;
    if (!live || !s || !s.getAudioTracks().length) return undefined;
    let ctx;
    let t;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      ctx.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(an);
      const buf = new Uint8Array(an.fftSize);
      t = setInterval(() => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) * (v - 128);
        const lvl = Math.min(1, Math.sqrt(sum / buf.length) / 30);
        if (level.current) level.current.style.setProperty('--lvl', lvl.toFixed(2));
      }, 100);
    } catch { /* no level ring */ }
    return () => { clearInterval(t); ctx?.close().catch(() => {}); };
  }, [live, remoteV]);

  // video calls: hide the controls a few seconds after the last tap
  const theirVideo = !!remote.current?.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted) && them.cam;
  const myVideo = camOn && !!videoTrack() && videoTrack().enabled;
  const anyVideo = theirVideo || myVideo || !!screenTrack.current;
  const poke = () => {
    setIdle(false);
    clearTimeout(idleT.current);
    if (live && theirVideo && !mini) idleT.current = setTimeout(() => setIdle(true), 4000);
  };
  useEffect(() => { poke(); return () => clearTimeout(idleT.current); }, [live, theirVideo, mini]);

  // the browser tab title shows the call
  useEffect(() => {
    if (!call || call.phase === 'ended') return undefined;
    const keep = document.title;
    document.title = call.role === 'in' && call.phase === 'ringing' ? `\u{1F4DE} ${call.user?.name} is calling` : `\u{1F4DE} ${call.user?.name || 'Call'}${live ? ' ' + clock(secs) : ''}`;
    return () => { document.title = keep; };
  }, [call?.phase, call?.user?.name, call?.role, live && Math.floor(secs / 5)]);

  // desktop keys: M mute, V camera, Enter answer, Esc minimise
  useEffect(() => {
    if (!call || call.phase === 'ended') return undefined;
    const key = (e) => {
      if (e.target.closest?.('input, textarea, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
      const c = now.current;
      if (c?.role === 'in' && c.phase === 'ringing') { if (e.key === 'Enter') accept(); return; }
      if (e.key === 'm' || e.key === 'M') toggleMute();
      else if (e.key === 'v' || e.key === 'V') toggleCam();
      else if (e.key === 'Escape' && c?.phase === 'live') setMini(true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const toggleMute = () => {
    const t = local.current?.getAudioTracks()[0];
    if (!t) return;
    t.enabled = !t.enabled;
    setMuted(!t.enabled);
    tellState({ mic: t.enabled });
  };
  const toggleCam = async () => {
    const t = videoTrack();
    if (!t) { if (local.current) await addCamera(!!pc.current); return; }
    t.enabled = !t.enabled;
    setCamOn(t.enabled);
    tellState({ cam: t.enabled || !!screenTrack.current });
  };
  // front / back camera on phones
  const flip = async () => {
    const old = videoTrack();
    if (!old) return;
    facing.current = facing.current === 'user' ? 'environment' : 'user';
    old.stop(); // phones can only open one camera at a time
    try {
      const t = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing.current } })).getVideoTracks()[0];
      local.current.removeTrack(old);
      local.current.addTrack(t);
      if (!screenTrack.current) await pc.current?.getSenders().find((x) => x.track === old || x.track?.kind === 'video')?.replaceTrack(t);
      setCamOn(true);
      redraw((n) => n + 1);
    } catch { /* keep going without video */ }
  };
  // share my screen instead of my camera (computers)
  const shareScreen = async () => {
    const p = pc.current;
    if (!p) return;
    if (screenTrack.current) return stopShare();
    try {
      const st = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false })).getVideoTracks()[0];
      screenTrack.current = st;
      st.onended = stopShare;
      const sender = p.getSenders().find((x) => x.track?.kind === 'video')
        || p.getTransceivers().find((x) => x.receiver.track?.kind === 'video' && !x.stopped)?.sender;
      if (sender) {
        await sender.replaceTrack(st);
        const tr = p.getTransceivers().find((x) => x.sender === sender);
        if (tr && tr.direction === 'recvonly') tr.direction = 'sendrecv';
      } else p.addTrack(st, local.current);
      setScreen(true);
      tellState({ screen: true, cam: true });
    } catch { /* cancelled the picker */ }
    return undefined;
  };
  const stopShare = async () => {
    const st = screenTrack.current;
    if (!st) return;
    screenTrack.current = null;
    st.onended = null;
    st.stop();
    const cam = videoTrack();
    await pc.current?.getSenders().find((x) => x.track === st)?.replaceTrack(cam && cam.enabled ? cam : null);
    setScreen(false);
    tellState({ screen: false });
  };

  const bind = (stream) => (el) => {
    if (el && stream && el.srcObject !== stream) {
      el.srcObject = stream;
      el.play?.().catch(() => {});
    }
  };

  // drag the floating bubble or my small video; it snaps to the nearest corner
  const dragger = (pos, onTap) => ({
    onPointerDown: (e) => {
      const el = e.currentTarget;
      const sx = e.clientX - pos.current.x;
      const sy = e.clientY - pos.current.y;
      const at = { x: e.clientX, y: e.clientY };
      let moved = false;
      el.setPointerCapture?.(e.pointerId);
      el.classList.add('dragging');
      const move = (ev) => {
        if (Math.abs(ev.clientX - at.x) + Math.abs(ev.clientY - at.y) > 6) moved = true;
        pos.current = { x: ev.clientX - sx, y: ev.clientY - sy };
        el.style.translate = `${pos.current.x}px ${pos.current.y}px`;
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        el.classList.remove('dragging');
        if (!moved) { pos.current = { ...pos.current }; onTap?.(); return; }
        // snap: keep it inside the screen, against the nearest side
        const r = el.getBoundingClientRect();
        const W = window.innerWidth;
        const H = window.innerHeight;
        const toLeft = r.left + r.width / 2 < W / 2;
        const dx = toLeft ? 12 - r.left : W - 12 - r.right;
        const dy = r.top < 60 ? 60 - r.top : r.bottom > H - 110 ? H - 110 - r.bottom : 0;
        pos.current = { x: pos.current.x + dx, y: pos.current.y + dy };
        el.style.translate = `${pos.current.x}px ${pos.current.y}px`;
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },
    style: { translate: `${pos.current.x}px ${pos.current.y}px` },
  });

  if (!call) return null;
  const { user, video, role, phase, note } = call;
  const name = user?.name || 'Someone';
  const first = name.split(' ')[0];
  const ringingIn = role === 'in' && phase === 'ringing';
  const ended = phase === 'ended';
  const pic = user?.hasAvatar ? `/api/users/${user._id}/avatar?v=${user.avatarV || 0}` : null;
  const hue = [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  const status = ended ? (call.secs ? `${note} \u00b7 ${clock(call.secs)}` : note)
    : live ? note || clock(secs)
      : phase === 'connecting' ? 'Connecting...'
        : role === 'in' ? `UniConnect ${video ? 'video' : 'voice'} call`
          : phase === 'ringing' ? 'Ringing...' : 'Calling...';
  const bigMine = swap || (!theirVideo && myVideo); // my video fills the screen
  const showMeSmall = myVideo && !bigMine && !ended;
  const fit = them.screen && !bigMine ? ' contain' : '';

  // ---------- minimised: a small floating bubble ----------
  if (mini && !ended) {
    return createPortal(
      <div className="call-mini" role="dialog" aria-label={`Call with ${name}, tap to open`} {...dragger(miniPos, () => setMini(false))}>
        {theirVideo ? <video className={'call-mini-v' + fit} ref={bind(remote.current)} autoPlay playsInline />
          : <span className="call-mini-av"><Avatar size={44} user={user} /></span>}
        {remote.current && !theirVideo && <audio ref={bind(remote.current)} autoPlay />}
        <span className="call-mini-t"><b>{first}</b><span>{live ? note || clock(secs) : status}</span></span>
        <span className="call-mini-btns">
          <button type="button" className={'call-mini-b' + (muted ? ' is-on' : '')} aria-label={muted ? 'Unmute' : 'Mute'} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); toggleMute(); }}><Svg d={I.mic} slash={muted} size={18} /></button>
          <button type="button" className="call-mini-b red" aria-label="End call" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); hangup(); }}><Svg d={I.phone} size={18} /></button>
        </span>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      className={'call ' + phase + (anyVideo && !ended ? ' is-video' : '') + (theirVideo ? ' has-remote' : '') + (idle ? ' idle' : '') + (ringingIn ? ' incoming' : '')}
      style={{ '--hue': hue }}
      role="dialog"
      aria-modal="true"
      aria-label={`Call with ${name}`}
      onPointerDown={poke}
    >
      {/* background: their photo, softly blurred, or a colour from their name */}
      <div className="call-bg" aria-hidden="true">{pic && <img src={pic} alt="" />}</div>

      {/* the big video: theirs, or mine while they have no video (or after a tap on mine) */}
      {!ended && bigMine && myVideo && (
        <video className={'call-big' + (facing.current === 'user' && !screenTrack.current ? ' mirror' : '')} ref={bind(local.current)} autoPlay playsInline muted onClick={() => theirVideo && setSwap(false)} />
      )}
      {!ended && !bigMine && theirVideo && <video className={'call-big' + fit} ref={bind(remote.current)} autoPlay playsInline />}
      {/* their sound: always playing, whichever video is big */}
      {remote.current && !(theirVideo && !bigMine) && <audio ref={bind(remote.current)} autoPlay />}
      {!ended && bigMine && theirVideo && (
        <video className={'call-self' + fit} ref={bind(remote.current)} autoPlay playsInline muted {...dragger(selfPos, () => setSwap(false))} />
      )}
      {showMeSmall && (
        <video
          className={'call-self' + (facing.current === 'user' && !screenTrack.current ? ' mirror' : '')}
          ref={bind(local.current)} autoPlay playsInline muted aria-label="Your video, tap to make it big"
          {...dragger(selfPos, () => theirVideo && setSwap(true))}
        />
      )}
      {screen && <div className="call-sharing" role="status">You are sharing your screen<button type="button" onClick={stopShare}>Stop</button></div>}

      {/* top bar: minimise, encrypted, connection quality */}
      <div className="call-top">
        {live ? <button type="button" className="call-round" aria-label="Minimise call" title="Minimise (Esc)" onClick={() => setMini(true)}><Svg d={I.down} size={22} /></button> : <span className="call-round ghost" />}
        <span className="call-lock"><Svg d={I.lock} size={13} />Encrypted</span>
        {live ? <Bars n={quality} /> : <span className="call-round ghost" />}
      </div>

      {/* who, and what is happening */}
      {!(live && anyVideo) || ended ? (
        <div className="call-who">
          <span className={'call-av' + (phase === 'ringing' || phase === 'calling' ? ' pulse' : '')}>
            {live && <i className="call-level" ref={level} aria-hidden="true" />}
            <Avatar size={128} user={user} />
          </span>
          <b className="call-name">{name}</b>
          <span className="call-status" role="status">{status}</span>
          {live && !them.mic && <span className="call-pill">{first} is muted</span>}
          {live && !theirVideo && video && remote.current && !them.cam && <span className="call-pill">{first}'s camera is off</span>}
        </div>
      ) : (
        <div className="call-who small">
          <b className="call-name">{name}</b>
          <span className="call-status" role="status">{status}</span>
          {!them.mic && <span className="call-pill">{first} is muted</span>}
        </div>
      )}

      {live && quality === 1 && !note && <div className="call-pill warn bottom">Poor connection</div>}
      {camNote && !ended && <div className="call-pill warn bottom" role="status">{camNote}</div>}

      {/* ---------- buttons ---------- */}
      {ringingIn && !replies && (
        <div className="call-incoming">
          <div className="call-row small">
            <Btn d={I.chat} label="Message" onClick={() => setReplies(true)} />
            {video && <Btn d={I.phone} label="Voice only" onClick={() => accept(false)} />}
          </div>
          <div className="call-row">
            <Btn d={I.phone} label="Decline" tone="red" big onClick={decline} />
            <Btn d={video ? I.video : I.phone} label="Accept" tone="green wiggle" big onClick={() => accept()} keyHint="Enter" />
          </div>
        </div>
      )}
      {ringingIn && replies && (
        <div className="call-replies" role="menu" aria-label="Reply with a message">
          {REPLIES.map((r) => <button type="button" role="menuitem" key={r} onClick={() => reply(r)}>{r}</button>)}
          <form onSubmit={(e) => { e.preventDefault(); reply(own); }}>
            <input value={own} maxLength={300} onChange={(e) => setOwn(e.target.value)} placeholder="Write your own..." aria-label="Write your own message" />
            <button type="submit" disabled={!own.trim()}>Send</button>
          </form>
          <button type="button" className="call-replies-x" onClick={() => setReplies(false)}>Cancel</button>
        </div>
      )}
      {!ringingIn && !ended && (
        <div className="call-bar">
          <Btn d={I.mic} label={muted ? 'Unmute' : 'Mute'} on={muted} slash={muted} onClick={toggleMute} keyHint="M" />
          <Btn d={I.video} label="Camera" on={myVideo} slash={!myVideo} onClick={toggleCam} keyHint="V" />
          {myVideo && cams > 1 && touch() && <Btn d={I.flip} label="Flip" onClick={flip} />}
          {live && canShare() && <Btn d={I.screen} label={screen ? 'Stop share' : 'Share'} on={screen} onClick={shareScreen} />}
          <Btn d={I.phone} label="End" tone="red" onClick={hangup} />
        </div>
      )}
      {ended && (
        <div className="call-end">
          {call.again && <Btn d={I.again} label="Call again" tone="green" onClick={() => start({ conn: call.conn, user, video })} />}
          <Btn d={I.chat} label="Message" onClick={() => openChat(call.conn)} />
          <Btn d={I.close} label="Close" onClick={() => finish(null)} />
        </div>
      )}
    </div>,
    document.body
  );
}
