// Voice and video calls. The audio and video go straight between the two browsers
// (WebRTC); this file only passes the set-up messages between them over Socket.IO
// and keeps track of who is ringing whom.
//
// Client events:   call:start {conn, video}   call:accept {id}   call:decline {id}
//                  call:end {id}   call:signal {id, data}   call:pending
//                  call:ringing {id} (callee's device shows the call)
// Server events:   call:incoming   call:ringing   call:accepted   call:taken   call:signal   call:ended
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const Connection = require('./models/Connection');
const Message = require('./models/Message');
const User = require('./models/User');
const push = require('./utils/push');

// unanswered calls stop ringing after 40 seconds (CALL_RING_MS changes it, used by the tests)
const ringMs = () => Number(process.env.CALL_RING_MS) || 40000;
const calls = new Map(); // call id -> call
const busy = new Map(); // user id -> call id

let io = null;
let isActive = () => false;
const toUser = (uid, ev, d) => io?.to(String(uid)).emit(ev, d);
const toSock = (sid, ev, d) => sid && io?.to(sid).emit(ev, d);
const pub = (u) => u && { _id: String(u._id), name: u.name, username: u.username, hasAvatar: u.hasAvatar, avatarV: u.avatarV };
const view = (c) => ({ id: c.id, conn: c.conn, video: c.video, from: c.caller, state: c.state });
const kind = (c) => (c.video ? 'video call' : 'voice call');
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// a short-lived key put in the push, so "Decline" on the notification works without logging in
const declineKey = (c) => jwt.sign({ typ: 'decline', call: c.id, u: c.to }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: Math.ceil(ringMs() / 1000) + 20 });

async function finish(c, reason) {
  if (!calls.has(c.id)) return;
  clearTimeout(c.timer);
  calls.delete(c.id);
  if (busy.get(c.from) === c.id) busy.delete(c.from);
  if (busy.get(c.to) === c.id) busy.delete(c.to);
  [c.from, c.to].forEach((u) => toUser(u, 'call:ended', { id: c.id, reason }));

  // leave a line in the chat, like "Missed video call" or "Voice call 2:05"
  const secs = c.liveAt ? Math.round((Date.now() - c.liveAt) / 1000) : 0;
  const missed = !c.liveAt;
  const text = missed
    ? `${reason === 'declined' ? 'Declined' : 'Missed'} ${kind(c)}`
    : `${c.video ? 'Video' : 'Voice'} call ${clock(secs)}`;
  try {
    const msg = await Message.create({ conn: c.conn, from: c.from, text, delivered: true, call: { video: c.video, secs, missed } });
    const out = msg.toObject();
    delete out.data;
    [c.from, c.to].forEach((u) => toUser(u, 'message', out));
  } catch {}
  if (missed && reason !== 'declined') {
    // same tag as the ringing notification, so it turns into "Missed call"
    push.send(c.to, {
      kind: 'missed', title: c.caller.name, body: `Missed ${kind(c)}`, url: `/?chat=${c.conn}`, tag: `call-${c.id}`,
    }).catch(() => {});
  }
}

const decline = (id, uid) => {
  const c = calls.get(id);
  if (!c || c.state !== 'ringing' || String(uid) !== c.to) return false;
  finish(c, 'declined');
  return true;
};

// set up the call events for one connected socket
function attach(s) {
  const uid = s.userId;
  const reply = (ack, d) => typeof ack === 'function' && ack(d);
  const get = (d) => calls.get(String(d && d.id));

  s.on('call:start', async (d, ack) => {
    try {
      if (!d || !/^[a-f0-9]{24}$/i.test(String(d.conn))) return reply(ack, { error: 'You can only call people you are connected with' });
      const conn = await Connection.findOne({ _id: String(d.conn), status: 'accepted', $or: [{ from: uid }, { to: uid }] });
      if (!conn) return reply(ack, { error: 'You can only call people you are connected with' });
      const to = String(conn.from) === uid ? String(conn.to) : String(conn.from);
      if (busy.has(uid)) return reply(ack, { error: 'You are already in a call' });
      if (busy.has(to)) return reply(ack, { error: 'They are on another call' });
      const me = await User.findById(uid).select('name username hasAvatar avatarV');
      const c = {
        id: crypto.randomUUID(), conn: String(conn._id), from: uid, to, video: !!(d && d.video),
        caller: pub(me), state: 'ringing', fromSock: s.id, toSock: null, liveAt: 0,
      };
      calls.set(c.id, c);
      busy.set(uid, c.id);
      busy.set(to, c.id);
      c.timer = setTimeout(() => finish(c, 'missed'), ringMs());
      toUser(to, 'call:incoming', view(c));
      // not looking at the app: ring the phone or computer with a notification
      if (!isActive(to)) {
        push.send(to, {
          kind: 'call', title: c.caller.name, body: `Incoming ${kind(c)}`, url: `/?call=${c.id}`, tag: `call-${c.id}`,
          call: c.id, video: c.video, key: declineKey(c),
        }, { ttl: Math.round(ringMs() / 1000), urgency: 'high' }).catch(() => {});
      }
      reply(ack, { id: c.id });
    } catch (e) {
      reply(ack, { error: 'Could not start the call' });
    }
  });

  s.on('call:accept', (d, ack) => {
    const c = get(d);
    if (!c || c.state !== 'ringing' || c.to !== uid) return reply(ack, { error: 'This call has ended' });
    clearTimeout(c.timer);
    c.state = 'live';
    c.toSock = s.id;
    c.liveAt = Date.now();
    toUser(uid, 'call:taken', { id: c.id, by: s.id }); // other open tabs and devices stop ringing
    toSock(c.fromSock, 'call:accepted', { id: c.id });
    reply(ack, { ok: true, call: view(c) });
  });

  // the callee's phone or computer is showing the call: the caller sees "Ringing" instead of "Calling"
  s.on('call:ringing', (d) => {
    const c = get(d);
    if (!c || c.state !== 'ringing' || c.to !== uid || c.rang) return;
    c.rang = true;
    toSock(c.fromSock, 'call:ringing', { id: c.id });
  });

  s.on('call:decline', (d) => { decline(String(d && d.id), uid); });

  s.on('call:end', (d) => {
    const c = get(d);
    if (!c || (c.from !== uid && c.to !== uid)) return;
    finish(c, c.state === 'ringing' ? (c.from === uid ? 'cancelled' : 'declined') : 'ended');
  });

  // offer / answer / network candidates, passed to the other person's open call screen only
  s.on('call:signal', (d) => {
    const c = get(d);
    if (!c || c.state !== 'live') return;
    const peer = s.id === c.fromSock ? c.toSock : s.id === c.toSock ? c.fromSock : null;
    if (!peer || !d.data || typeof d.data !== 'object') return;
    toSock(peer, 'call:signal', { id: c.id, data: d.data });
  });

  // a call still ringing for me (after opening the app from the notification)
  s.on('call:pending', (d, ack) => {
    const c = [...calls.values()].find((x) => x.to === uid && x.state === 'ringing');
    reply(ack, c ? view(c) : null);
  });

  s.on('disconnect', () => {
    for (const c of calls.values()) {
      if (s.id === c.fromSock) finish(c, c.state === 'ringing' ? 'cancelled' : 'ended');
      else if (s.id === c.toSock) finish(c, 'ended');
    }
  });
}

const init = (server, active) => { io = server; isActive = active; };

// STUN finds each phone's public address; TURN (optional) relays the call when
// two networks will not connect directly (some mobile data and campus Wi-Fi).
const iceServers = () => {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URL) {
    list.push({
      urls: process.env.TURN_URL.split(',').map((u) => u.trim()).filter(Boolean),
      username: process.env.TURN_USERNAME || undefined,
      credential: process.env.TURN_CREDENTIAL || undefined,
    });
  }
  return list;
};

module.exports = { init, attach, decline, iceServers, calls };
