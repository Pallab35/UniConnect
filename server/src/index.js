// load server/.env no matter which folder the server is started from
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
require("dotenv").config(); // also a .env in the folder the server was started from
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const path = require("path");
const { User, Post, Comment, Notification, Event, Team } = require("./models");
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
const { auth, token, clean } = require("./middleware/auth");
const { PUB, sendPic } = require("./utils/helpers");

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

const MONGO = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/uniconnect";
mongoose
  .connect(MONGO)
  .then(() => console.log("MongoDB connected"))
  .catch((e) => console.error(e));

app.get("/api/me", auth, (req, res) => res.json(clean(req.user))); // never send the password hash or photo bytes
app.post("/api/me/update", auth, async (req, res) => {
  const allowed = ["name", "bio", "skills", "openToCollab", "social"];
  const updates = {};
  for (const k of allowed)
    if (req.body[k] !== undefined) updates[k] = req.body[k];
  const u = await User.findByIdAndUpdate(
    req.user._id,
    { $set: updates },
    { new: true, runValidators: true },
  ).select(PUB);
  res.json(u);
});
app.post("/api/me/avatar", auth, async (req, res) => {
  const u = await User.findByIdAndUpdate(
    req.user._id,
    { image: req.body.image, hasAvatar: true, avatarV: Date.now() },
    { new: true },
  ).select(PUB);
  res.json(u);
});
app.post("/api/me/cover", auth, async (req, res) => {
  const u = await User.findByIdAndUpdate(
    req.user._id,
    { cover: req.body.cover, hasCover: true, coverV: Date.now() },
    { new: true },
  ).select(PUB);
  res.json(u);
});

// Real time: after any change that succeeds, tell every open app what changed
// (area + id only, never content) so pages can refresh themselves.
const QUIET = new Set(["auth", "badges", "chat", "notifications", "me", "photo"]);
app.use("/api", (req, res, next) => {
  if (req.method === "GET") return next();
  res.on("finish", () => {
    if (res.statusCode >= 400) return;
    const parts = req.originalUrl.split("?")[0].split("/").filter(Boolean).slice(1); // drop "api"
    if (!parts.length || QUIET.has(parts[0])) return;
    const id = parts.find((p) => /^[a-f0-9]{24}$/i.test(p)) || null;
    require("./socket").broadcast("live", { area: parts[0], id, path: parts.join("/"), method: req.method, by: req.user ? String(req.user._id) : null });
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
require("./socket").install(app); // makes app.listen serve Socket.IO too
app.use("/api", moderationRoutes);
app.use("/api", require("./routes/admin"));

app.get("/api/search", auth, async (req, res) => {
  const { q, type, limit } = req.query;
  if (!q || q.length < 2) return res.json([]);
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
      .populate("author", PUB)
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
      .populate("author", PUB)
      .sort({ createdAt: -1 })
      .limit(lim),
  ]);
  res.json({ users, posts, events });
});

app.use("/uploads", express.static(path.join(__dirname, "..", "uploads")));
app.get("/api/photo/:collection/:id", async (req, res) =>
  sendPic(req, res, req.params.collection, req.params.id),
);

// Production: serve the built React app (client/dist) from this same server,
// so the site, the API and Socket.IO all live on one address.
const CLIENT = path.join(__dirname, "..", "..", "client", "dist");
if (require("fs").existsSync(path.join(CLIENT, "index.html"))) {
  app.use(express.static(CLIENT, {
    index: false,
    maxAge: "1h",
    // the service worker and app manifest must always be fresh so app updates reach installed phones
    setHeaders: (res, file) => /(sw\.js|manifest\.webmanifest)$/.test(file) && res.setHeader("Cache-Control", "no-cache"),
  }));
  app.get(/^\/(?!api\/|api$|uploads\/|socket\.io\/).*/, (req, res) => res.sendFile(path.join(CLIENT, "index.html")));
  console.log("Serving the client from client/dist");
}

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`API running on: http://localhost:${PORT}`);
  // prints "[AI] Gemini moderation: ACTIVE / OFF / NOT WORKING", then checks recent unchecked posts
  const screening = require("./utils/screen");
  const models = [[Post, true], [Comment, false]];
  screening.retryLoop(models); // re-checks posts Gemini was too busy for, every 2 minutes
  require("./utils/ai").startupCheck().then(() => screening.backfill(models)).catch((e) => console.error("[AI]", e.message));
});
