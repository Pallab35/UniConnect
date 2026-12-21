const http = require('http');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const Connection = require('./models/Connection');
const Message = require('./models/Message');
const User = require('./models/User');
const calls = require('./calls');

let io;
const online = new Map(); // user id -> number of open tabs
const emit = (userId, event, data) => io?.to(String(userId)).emit(event, data);
const isOnline = (id) => online.has(String(id));
const broadcast = (event, data) => io?.emit(event, data);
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
    io = new Server(server, { cors: { origin: true } });
    io.use((s, next) => {
      try {
        s.userId = String(jwt.verify(s.handshake.auth.token, process.env.JWT_SECRET).id);
        next();
      } catch {
        next(new Error('Please log in'));
      }
    });
    calls.init(io, isActive);
    io.on('connection', async (s) => {
      const uid = s.userId;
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
          const c = await Connection.findOne({ _id: d.id, status: 'accepted', $or: [{ from: uid }, { to: uid }] });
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

module.exports = { install, emit, isOnline, isActive, broadcast };
