const http = require('http');
const { Server } = require('socket.io');
const Connection = require('./models/Connection');
const Message = require('./models/Message');
const User = require('./models/User');
const calls = require('./calls');
const { userFor } = require('./middleware/auth');
const { originAllowed } = require('./security');

let io;
const online = new Map(); // user id -> number of open tabs
const emit = (userId, event, data) => io?.to(String(userId)).emit(event, data);
const isOnline = (id) => online.has(String(id));
const broadcast = (event, data) => io?.emit(event, data);
// moderators and admins only (the review queue and admin panel refresh themselves)
const STAFF = 'staff';
const toStaff = (event, data) => io?.to(STAFF).emit(event, data);
const setStaff = (uid, on) => { if (io) io.in(String(uid))[on ? 'socketsJoin' : 'socketsLeave'](STAFF); };
// closes every open app of this person (banned, or logged out everywhere)
const kick = (uid) => io?.in(String(uid)).disconnectSockets(true);
const seen = (uid) => User.updateOne({ _id: uid }, { lastActive: new Date() }).catch(() => {});
const friends = (uid) => Connection.find({ status: 'accepted', $or: [{ from: uid }, { to: uid }] });
const otherOf = (c, uid) => (String(c.from) === uid ? c.to : c.from);
// true while the person has the app open and on screen in at least one tab or device
// (then they see things in the app, so no push notification is sent)
const isActive = (id) => {
  const room = io?.sockets.adapter.rooms.get(String(id));
  return !!room && [...room].some((sid) => io.sockets.sockets.get(sid)?.visible);
};

function install(app) {
  app.listen = (...args) => {
    const server = http.createServer(app);
    io = new Server(server, {
      cors: { origin: (o, cb) => cb(null, originAllowed(o)) },
      maxHttpBufferSize: 256 * 1024, // call set-up messages are small; nothing big goes over the socket
    });
    io.use(async (s, next) => {
      try {
        const r = await userFor(s.handshake.auth && s.handshake.auth.token);
        if (!r.user) return next(new Error(r.error));
        s.userId = String(r.user._id);
        s.staff = r.user.role !== 'student';
        next();
      } catch {
        next(new Error('Please log in'));
      }
    });
    calls.init(io, isActive);
    io.on('connection', async (s) => {
      const uid = s.userId;
      // a script sending hundreds of messages a second is disconnected
      let count = 0;
      let since = Date.now();
      s.use((packet, go) => {
        if (Date.now() - since > 10000) { since = Date.now(); count = 0; }
        if (++count > 300) return s.disconnect(true);
        go();
      });
      if (s.staff) s.join(STAFF);
      s.visible = s.handshake.auth.visible !== false;
      s.on('visible', (v) => { s.visible = !!v; });
      calls.attach(s);
      s.join(uid);
      const n = online.get(uid) || 0;
      online.set(uid, n + 1);
      seen(uid);
      if (n === 0) {
        try {
          const cs = await friends(uid);
          cs.forEach((c) => emit(otherOf(c, uid), 'presence', { id: uid, online: true }));
          // messages sent while this user was away are now delivered
          const todo = { conn: { $in: cs.map((c) => c._id) }, from: { $ne: uid }, delivered: false };
          const pending = (await Message.find(todo).distinct('conn')).map(String);
          if (pending.length) {
            await Message.updateMany(todo, { delivered: true });
            cs.filter((c) => pending.includes(String(c._id))).forEach((c) => emit(otherOf(c, uid), 'delivered', { conn: String(c._id) }));
          }
        } catch {}
      }
      s.on('typing', async (d) => {
        try {
          if (!d || !/^[a-f0-9]{24}$/i.test(String(d.id))) return;
          const c = await Connection.findOne({ _id: String(d.id), status: 'accepted', $or: [{ from: uid }, { to: uid }] });
          if (c) emit(otherOf(c, uid), 'typing', { id: d.id, on: !!d.on });
        } catch {}
      });
      s.on('disconnect', async () => {
        const left = (online.get(uid) || 1) - 1;
        if (left > 0) return online.set(uid, left);
        online.delete(uid);
        const lastActive = new Date();
        seen(uid);
        try {
          (await friends(uid)).forEach((c) => emit(otherOf(c, uid), 'presence', { id: uid, online: false, lastActive }));
        } catch {}
      });
    });
    return server.listen(...args);
  };
}

module.exports = { install, emit, isOnline, isActive, broadcast, toStaff, setStaff, kick };
