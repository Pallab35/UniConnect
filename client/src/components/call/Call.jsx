import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../utils/api';
import { getSocket, useSocket } from '../chat/socket';
import { Avatar } from '../ui/Avatar';
import { startRing, stopRing, endTone } from './ring';
import './call.css';

// Voice and video calls. The sound and picture go straight between the two
// phones or computers (WebRTC); the server only rings the other person and passes
// the connection details between them (server/src/calls.js).
//
// Start a call from anywhere with:
//   window.dispatchEvent(new CustomEvent('call:start', { detail: { conn, user, video } }))

const ask = (ev, d) =>
  new Promise((r) => getSocket().timeout(10000).emit(ev, d, (err, res) => r(err ? { error: 'No connection. Check your internet.' } : res)));
const send = (id, data) => getSocket().emit('call:signal', { id, data });
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const FALLBACK_ICE = [{ urls: 'stun:stun.l.google.com:19302' }];

const I = {
  phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
  video: 'M23 7l-7 5 7 5V7zM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  mic: 'M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8',
  flip: 'M20 7h-3l-2-3H9L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM9 13.5a3 3 0 0 1 5.2-2M15 12.5a3 3 0 0 1-5.2 2M14 9.5v2h-2M10 16.5v-2h2',
};
const Svg = ({ d, slash }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
    {slash && <path d="M2 2l20 20" />}
  </svg>
);

const mediaError = (x, video) => {
  if (!navigator.mediaDevices?.getUserMedia) return 'Calls need a secure (https) address.';
  if (x && (x.name === 'NotAllowedError' || x.name === 'SecurityError'))
    return `Allow ${video ? 'camera and microphone' : 'microphone'} access for UniConnect to make calls.`;
  if (x && x.name === 'NotFoundError') return 'No microphone found. Plug one in (or a headset) and try again.';
  if (x && (x.name === 'NotReadableError' || x.name === 'AbortError' || x.name === 'TrackStartError'))
    return 'Your microphone is being used by another app or browser tab. Close it and try again.';
  return `Could not open the microphone${x && x.name ? ` (${x.name})` : ''}.`;
};

export function Call() {
  const [call, setCall] = useState(null); // { id, conn, user, video, role: 'out'|'in', phase, note }
  const [remote, setRemote] = useState(null);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [cams, setCams] = useState(1);
  const [secs, setSecs] = useState(0);
  const [camNote, setCamNote] = useState('');
  const [, redraw] = useState(0);
  const now = useRef(null); // the same as call, readable inside socket handlers
  const pc = useRef(null);
  const local = useRef(null);
  const queue = useRef([]); // network candidates that arrived before the offer/answer
  const chain = useRef(Promise.resolve()); // handle set-up messages one at a time, in order
  const facing = useRef('user');
  const answerId = useRef(null); // "Answer" pressed on the notification
  const closer = useRef(null);

  const set = (c) => { now.current = c; setCall(c); };
  const patch = (p) => now.current && set({ ...now.current, ...p });

  const cleanup = () => {
    stopRing();
    clearTimeout(closer.current);
    local.current?.getTracks().forEach((t) => t.stop());
    local.current = null;
    if (pc.current) { pc.current.onicecandidate = pc.current.ontrack = pc.current.onconnectionstatechange = null; pc.current.close(); }
    pc.current = null;
    queue.current = [];
    setRemote(null);
    setMuted(false);
    setCamOff(false);
    setSecs(0);
    setCamNote('');
  };

  // stop everything and show a short message (or close at once with no message)
  const finish = (note) => {
    const was = now.current;
    cleanup();
    if (!note || !was) return set(null);
    if (was.phase === 'live') endTone();
    set({ ...was, phase: 'ended', note });
    closer.current = setTimeout(() => set(null), 2200);
  };

  // Camera and microphone. For a video call, if the camera cannot be used (no camera,
  // or another app / browser tab / browser on this computer is using it) the call
  // still goes ahead with sound only from this side, and says so.
  const media = async (video) => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error(mediaError(null, video));
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    const tries = video
      ? [{ audio, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }, { audio, video: true }, { audio, video: false }]
      : [{ audio, video: false }];
    let first = null;
    for (const c of tries) {
      try {
        const s = await navigator.mediaDevices.getUserMedia(c);
        local.current = s;
        facing.current = 'user';
        if (video && !s.getVideoTracks().length) {
          const busy = first && (first.name === 'NotReadableError' || first.name === 'AbortError' || first.name === 'TrackStartError');
          setCamNote(busy ? 'Your camera is being used by another app or browser, so they hear you but cannot see you.' : 'No camera found, so they hear you but cannot see you.');
        }
        if (video) navigator.mediaDevices.enumerateDevices().then((l) => setCams(l.filter((d) => d.kind === 'videoinput').length)).catch(() => {});
        return s;
      } catch (x) {
        first = first || x;
        if (x.name === 'NotAllowedError' || x.name === 'SecurityError') break; // asking again will not help
      }
    }
    throw new Error(mediaError(first, video));
  };

  const makePeer = async (id) => {
    const { iceServers } = await api('/calls/ice').catch(() => ({ iceServers: FALLBACK_ICE }));
    const p = new RTCPeerConnection({ iceServers });
    local.current?.getTracks().forEach((t) => p.addTrack(t, local.current));
    // video call from a computer with no working camera: still receive their video
    const c = now.current;
    if (c && c.video && c.role === 'out' && !local.current?.getVideoTracks().length) p.addTransceiver('video', { direction: 'recvonly' });
    p.onicecandidate = (e) => e.candidate && send(id, { candidate: e.candidate.toJSON() });
    p.ontrack = (e) => setRemote(e.streams[0] || new MediaStream([e.track]));
    const watch = () => {
      const st = p.connectionState || p.iceConnectionState;
      if (st === 'connected' || st === 'completed') { if (now.current?.phase !== 'live') patch({ phase: 'live', note: '' }); else patch({ note: '' }); }
      else if (st === 'disconnected') patch({ note: 'Reconnecting...' });
      else if (st === 'failed') { getSocket().emit('call:end', { id }); finish('Could not connect. Try again, or switch to Wi-Fi.'); }
    };
    p.onconnectionstatechange = watch;
    p.oniceconnectionstatechange = () => !('connectionState' in p) && watch();
    pc.current = p;
    return p;
  };

  // offer, answer and network candidates from the other side
  const onSignal = async ({ id, data }) => {
    const p = pc.current;
    if (!p || now.current?.id !== id) return;
    try {
      if (data.sdp) {
        await p.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') {
          await p.setLocalDescription(await p.createAnswer());
          send(id, { sdp: p.localDescription.toJSON ? p.localDescription.toJSON() : p.localDescription });
        }
        for (const c of queue.current.splice(0)) await p.addIceCandidate(c).catch(() => {});
      } else if (data.candidate) {
        if (p.remoteDescription) await p.addIceCandidate(data.candidate).catch(() => {});
        else queue.current.push(data.candidate);
      }
    } catch {
      /* a broken message is ignored; the connection check above reports a failure */
    }
  };

  // ---------- calling someone ----------
  const start = async ({ conn, user, video }) => {
    if (now.current) return;
    set({ id: null, conn, user, video: !!video, role: 'out', phase: 'calling', note: '' });
    try { await media(video); } catch (x) { return finish(x.message); }
    if (!now.current) { local.current?.getTracks().forEach((t) => t.stop()); return undefined; }
    redraw((n) => n + 1);
    startRing('out');
    const r = await ask('call:start', { conn, video: !!video });
    if (!now.current || now.current.phase === 'ended') {
      if (r.id) getSocket().emit('call:end', { id: r.id }); // hung up while it was starting
      return undefined;
    }
    if (r.error) return finish(r.error);
    patch({ id: r.id, phase: 'ringing' });
    return undefined;
  };

  // ---------- answering ----------
  const accept = async () => {
    const c = now.current;
    if (!c || c.role !== 'in' || c.phase !== 'ringing') return;
    stopRing();
    patch({ phase: 'connecting' });
    try { await media(c.video); } catch (x) {
      getSocket().emit('call:decline', { id: c.id });
      return finish(x.message);
    }
    await makePeer(c.id); // ready before the offer arrives
    const r = await ask('call:accept', { id: c.id });
    if (r.error) return finish(r.error);
    return undefined;
  };

  const decline = () => {
    if (now.current?.id) getSocket().emit('call:decline', { id: now.current.id });
    finish(null);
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
    if (now.current) return;
    set({ ...c, user: c.from, role: 'in', phase: 'ringing', note: '' });
    startRing('in');
    if (answerId.current === c.id) { answerId.current = null; setTimeout(accept, 0); }
  };

  // a call may already be ringing when the app opens (opened from the notification)
  const checkPending = () => ask('call:pending').then((c) => c && !c.error && ringing(c));

  useSocket('call:incoming', ringing);
  useSocket('connect', checkPending);
  useSocket('call:accepted', async ({ id }) => {
    if (now.current?.id !== id || now.current.role !== 'out') return;
    stopRing();
    patch({ phase: 'connecting' });
    const p = await makePeer(id);
    await p.setLocalDescription(await p.createOffer());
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
    const text = reason === 'declined' ? (out ? `${name} is not available` : null)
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

  // call timer
  useEffect(() => {
    if (call?.phase !== 'live') return undefined;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [call?.phase]);

  // the browser tab title shows the call
  useEffect(() => {
    if (!call || call.phase === 'ended') return undefined;
    const keep = document.title;
    document.title = call.role === 'in' && call.phase === 'ringing' ? `\u{1F4DE} ${call.user?.name} is calling` : `\u{1F4DE} ${call.user?.name || 'Call'}`;
    return () => { document.title = keep; };
  }, [call?.phase, call?.user?.name, call?.role]);

  const toggleMute = () => {
    const t = local.current?.getAudioTracks()[0];
    if (!t) return;
    t.enabled = !t.enabled;
    setMuted(!t.enabled);
  };
  const toggleCam = () => {
    const t = local.current?.getVideoTracks()[0];
    if (!t) return;
    t.enabled = !t.enabled;
    setCamOff(!t.enabled);
  };
  // front / back camera on phones
  const flip = async () => {
    const old = local.current?.getVideoTracks()[0];
    if (!old) return;
    facing.current = facing.current === 'user' ? 'environment' : 'user';
    old.stop(); // phones can only open one camera at a time
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing.current } });
      const t = s.getVideoTracks()[0];
      local.current.removeTrack(old);
      local.current.addTrack(t);
      await pc.current?.getSenders().find((x) => x.track?.kind === 'video')?.replaceTrack(t);
      setCamOff(false);
      redraw((n) => n + 1);
    } catch { /* keep going without video */ }
  };

  const bind = (stream) => (el) => {
    if (el && stream && el.srcObject !== stream) {
      el.srcObject = stream;
      el.play?.().catch(() => {});
    }
  };

  if (!call) return null;
  const { user, video, role, phase, note } = call;
  const name = user?.name || 'Someone';
  const showVideo = video && phase !== 'ended';
  const hasCam = !!local.current?.getVideoTracks().length;
  const seeThem = showVideo && remote && remote.getVideoTracks().length > 0; // they may have no camera
  const status = phase === 'ended' ? note
    : phase === 'live' ? note || clock(secs)
      : phase === 'connecting' ? 'Connecting...'
        : role === 'in' ? `Incoming ${video ? 'video' : 'voice'} call`
          : phase === 'ringing' ? 'Ringing...' : 'Calling...';

  return createPortal(
    <div className={'call' + (showVideo ? ' is-video' : '') + (seeThem ? ' has-remote' : '') + ' ' + phase} role="dialog" aria-modal="true" aria-label={`Call with ${name}`}>
      {seeThem && <video className="call-remote" ref={bind(remote)} autoPlay playsInline />}
      {remote && !seeThem && <audio ref={bind(remote)} autoPlay />}
      {showVideo && hasCam && (
        <video className={'call-self' + (seeThem ? '' : ' full') + (facing.current === 'user' ? ' mirror' : '') + (camOff ? ' off' : '')} ref={bind(local.current)} autoPlay playsInline muted />
      )}

      {!(seeThem && phase === 'live') && (
        <div className="call-who">
          <span className={'call-av' + (phase === 'ringing' || phase === 'calling' ? ' pulse' : '')}><Avatar size={112} user={user} /></span>
          <b>{name}</b>
          <span className="call-status" role="status">{status}</span>
        </div>
      )}
      {seeThem && phase === 'live' && (
        <div className="call-top"><b>{name}</b><span>{status}</span></div>
      )}

      {camNote && phase !== 'ended' && <div className="call-note" role="status">{camNote}</div>}
      {phase !== 'ended' && (
        <div className="call-bar">
          {role === 'in' && phase === 'ringing' ? (
            <>
              <button className="call-btn red" aria-label="Decline" onClick={decline}><Svg d={I.phone} /><span>Decline</span></button>
              <button className="call-btn green wiggle" aria-label="Accept" onClick={accept}><Svg d={video ? I.video : I.phone} /><span>Accept</span></button>
            </>
          ) : (
            <>
              <button className={'call-btn' + (muted ? ' on' : '')} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} onClick={toggleMute}><Svg d={I.mic} slash={muted} /><span>{muted ? 'Unmute' : 'Mute'}</span></button>
              {video && hasCam && <button className={'call-btn' + (camOff ? ' on' : '')} aria-label={camOff ? 'Turn camera on' : 'Turn camera off'} aria-pressed={camOff} onClick={toggleCam}><Svg d={I.video} slash={camOff} /><span>Camera</span></button>}
              {video && hasCam && cams > 1 && <button className="call-btn" aria-label="Switch camera" onClick={flip}><Svg d={I.flip} /><span>Flip</span></button>}
              <button className="call-btn red" aria-label="End call" onClick={hangup}><Svg d={I.phone} /><span>End</span></button>
            </>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
