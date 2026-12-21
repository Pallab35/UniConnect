// The Express app: every API route. index.js connects to MongoDB and starts it;
// the tests load this file directly.
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const compression = require("compression");
const path = require("path");
const { User, Post, Event } = require("./models");
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const postRoutes = require("./routes/posts");
const eventRoutes = require("./routes/events");
const teamRoutes = require("./routes/teams");
const lostFoundRoutes = require("./routes/lostfound");
const helpRoutes = require("./routes/help");
const badgeRoutes = require("./routes/badges");
const notificationRoutes = require("./routes/notifications");
const moderationRoutes = require("./routes/moderation");
const { auth, wrap, clean } = require("./middleware/auth");
const { PUB } = require("./utils/helpers");
const security = require("./security");

const CLIENT = path.join(__dirname, "..", "..", "client", "dist");

const app = express();
app.disable("x-powered-by");
// The live site sits behind the host's proxies, which pass on the visitor's real address (used by the
// rate limits). Render has 3 in front of the app; TRUST_PROXY changes the number (0 = none).
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? (process.env.RENDER ? 3 : security.PROD() ? 1 : 0)));
// ?a[b]=c stays the plain text "a[b]" instead of becoming an object a database query could misread
app.set("query parser", "simple");
app.use(security.headers(path.join(CLIENT, "index.html")));
app.use(security.permissions);
// gzip/brotli every text response (pages, scripts, styles, JSON): about 4 times fewer bytes to download.
// Photos are already compressed, so they are sent as they are.
// The video converter (a 31 MB .wasm file, see client/src/utils/ffmpegWork.js) is sent as it is:
// squeezing it on every download would keep the small free server busy for many seconds.
app.use(compression({ threshold: 1024, filter: (req, res) => !/\.wasm$/.test(req.path) && compression.filter(req, res) }));
app.use(cors(security.corsOptions));
// tiny, no database: for an uptime monitor that keeps the free server awake (see README)
app.get("/api/health", (req, res) => res.set("Cache-Control", "no-store").json({ ok: true }));
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());
app.use(security.sanitize);
// request limits: password guessing, sign-up floods and scripts sending thousands of requests
const limits = security.limits();
app.use("/api/auth", limits.auth);
app.use("/api", limits.writes, limits.reads);

app.get("/api/me", auth, (req, res) => res.json(clean(req.user))); // never send the password hash or photo bytes
// Real time: after any change that succeeds, tell every open app what changed
// (area + id only, never content) so pages can refresh themselves.
const STAFF_AREAS = new Set(["mod", "reports", "admin", "invites"]);
const QUIET = new Set(["auth", "badges", "chat", "notifications", "me", "photo", "push", "calls"]);
app.use("/api", (req, res, next) => {
  if (req.method === "GET") return next();
  res.on("finish", () => {
    if (res.statusCode >= 400) return;
    const parts = req.originalUrl.split("?")[0].split("/").filter(Boolean).slice(1); // drop "api"
    if (!parts.length || QUIET.has(parts[0])) return;
    const id = parts.find((p) => /^[a-f0-9]{24}$/i.test(p)) || null;
    const socket = require("./socket");
    // reports and moderation only go to moderators and admins, and never say who reported
    if (STAFF_AREAS.has(parts[0]) || /(^|\/)report(\/|$)/.test(parts.join("/"))) {
      return socket.toStaff("live", { area: parts[0], id, path: parts.join("/"), method: req.method, by: null });
    }
    socket.broadcast("live", { area: parts[0], id, path: parts.join("/"), method: req.method, by: req.user ? String(req.user._id) : null });
  });
  next();
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/posts", postRoutes);
app.use("/api/events", eventRoutes);
app.use("/api", teamRoutes); // its paths already start with /events/:id/teams and /teams/...
app.use("/api/lostfound", lostFoundRoutes);
app.use("/api/help", helpRoutes);
app.use("/api/badges", badgeRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/chat", require("./routes/chat"));
app.use("/api/push", require("./routes/push"));
app.use("/api/calls", require("./routes/calls"));
require("./socket").install(app); // makes app.listen serve Socket.IO too
app.use("/api", moderationRoutes);
app.use("/api", require("./routes/admin"));

app.get("/api/search", auth, wrap(async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const { type, limit } = req.query;
  if (q.length < 2) return res.json([]);
  const r = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const lim = Math.min(Number(limit) || 10, 20);
  if (type === "users") {
    const users = await User.find({ $or: [{ name: r }, { username: r }] })
      .select(PUB)
      .limit(lim);
    return res.json(users);
  }
  if (type === "posts") {
    const posts = await Post.find({ text: r, flagged: { $ne: true } })
      .populate("author", PUB)
      .sort({ createdAt: -1 })
      .limit(lim);
    return res.json(posts);
  }
  if (type === "events") {
    const events = await Event.find({ $or: [{ title: r }, { description: r }] })
      .populate("createdBy", PUB)
      .sort({ createdAt: -1 })
      .limit(lim);
    return res.json(events);
  }
  const [users, posts, events] = await Promise.all([
    User.find({ $or: [{ name: r }, { username: r }] })
      .select(PUB)
      .limit(lim),
    Post.find({ text: r, flagged: { $ne: true } })
      .populate("author", PUB)
      .sort({ createdAt: -1 })
      .limit(lim),
    Event.find({ $or: [{ title: r }, { description: r }] })
      .populate("createdBy", PUB)
      .sort({ createdAt: -1 })
      .limit(lim),
  ]);
  res.json({ users, posts, events });
}));

// The Android app (APK) opens this site full screen, without a browser address bar, only when the site
// lists the app here: its package name and the fingerprint of the key the APK is signed with.
app.get("/.well-known/assetlinks.json", (req, res) => res.json([{
  relation: ["delegate_permission/common.handle_all_urls"],
  target: {
    namespace: "android_app",
    package_name: "com.yeasinmd.uniconnect",
    sha256_cert_fingerprints: ["2C:B2:DD:B5:3B:17:1D:C6:4B:70:93:4F:E0:20:84:D5:36:EF:FC:E9:39:39:17:33:C0:0C:A2:F3:69:E8:FC:71"],
  },
}]));

// Production: serve the built React app (client/dist) from this same server,
// so the site, the API and Socket.IO all live on one address.
if (require("fs").existsSync(path.join(CLIENT, "index.html"))) {
  app.use(express.static(CLIENT, {
    index: false,
    setHeaders: (res, file) => {
      if (/[\\/]assets[\\/]/.test(file)) {
        // built files have a fingerprint in their name, so they can be kept for a year
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        // the page, service worker and app manifest are re-checked each time so updates reach phones quickly
        res.setHeader("Cache-Control", /(sw\.js|manifest\.webmanifest|\.html)$/.test(file) ? "no-cache" : "public, max-age=86400");
      }
    },
  }));
  app.get(/^\/(?!api\/|api$|uploads\/|socket\.io\/).*/, (req, res) =>
    res.set("Cache-Control", "no-cache").sendFile(path.join(CLIENT, "index.html")));
  console.log("Serving the client from client/dist");
}

// unknown API paths and anything that went wrong: a short JSON answer, never a stack trace
app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));
app.use(security.errors);

module.exports = app;
