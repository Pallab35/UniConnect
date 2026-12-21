const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const { User, Post } = require("../models");
const Connection = require("../models/Connection");
const { auth, wrap, clean } = require("../middleware/auth");
const { pic, PUB, PHOTO_ERR, sendPic, notify } = require("../utils/helpers");

router.get(
  "/search",
  auth,
  wrap(async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!q) return res.json([]);
    const rx = new RegExp(q, "i");
    res.json(
      await User.find({ $or: [{ name: rx }, { username: rx }] })
        .select("name username department role hasAvatar avatarV")
        .limit(10),
    );
  }),
);

const PEOPLE = PUB + " department";
const MAX_PEOPLE = 200; // newest first; keeps the lists small

const people = async (ids) => {
  const take = ids.slice(-MAX_PEOPLE).reverse();
  const users = await User.find({ _id: { $in: take } }).select(PEOPLE);
  const by = Object.fromEntries(users.map((u) => [String(u._id), u]));
  return take.map((i) => by[String(i)]).filter(Boolean);
};

for (const kind of ["followers", "following"]) {
  router.get(
    `/:id/${kind}`,
    auth,
    wrap(async (req, res) => {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "User not found" });
      const u = await User.findById(req.params.id).select(kind);
      if (!u) return res.status(404).json({ error: "User not found" });
      res.json(await people(u[kind]));
    }),
  );
}

router.get(
  "/:id/connections",
  auth,
  wrap(async (req, res) => {
    const id = req.params.id;
    // Private: only the owner can see their own connections (admins and moderators cannot either).
    if (String(id) !== String(req.user._id)) return res.status(403).json({ error: "Only you can see your connections" });
    const list = await Connection.find({ status: "accepted", $or: [{ from: id }, { to: id }] })
      .sort("-updatedAt")
      .limit(MAX_PEOPLE)
      .populate("from to", PEOPLE);
    res.json(list.filter((c) => c.from && c.to).map((c) => (String(c.from._id) === String(id) ? c.to : c.from)));
  }),
);

// "People you may know" for the home feed: same department, shared skills or
// interests, and people your follows follow. Excludes you and people you follow.
router.get(
  "/suggestions",
  auth,
  wrap(async (req, res) => {
    const me = req.user;
    const skip = [me._id, ...me.following];
    const mine = new Set([...(me.skills || []), ...(me.interests || [])].map((x) => x.toLowerCase()));
    const followed = new Set(me.following.map(String));
    const pool = await User.find({ _id: { $nin: skip } })
      .select(PUB + " department skills interests followers")
      .sort("-createdAt")
      .limit(200);
    const out = pool
      .map((u) => {
        const shared = [...(u.skills || []), ...(u.interests || [])].filter((x) => mine.has(x.toLowerCase()));
        const mutual = (u.followers || []).filter((f) => followed.has(String(f))).length;
        const sameDept = me.department && u.department && me.department.toLowerCase() === u.department.toLowerCase();
        const score = shared.length * 3 + mutual * 2 + (sameDept ? 2 : 0);
        const why = shared.length
          ? `Shares ${shared.slice(0, 2).join(", ")}`
          : mutual
            ? `${mutual} mutual connection${mutual === 1 ? "" : "s"}`
            : sameDept
              ? `Also in ${u.department}`
              : "New on UniConnect";
        return { _id: u._id, name: u.name, username: u.username, hasAvatar: u.hasAvatar, avatarV: u.avatarV, why, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    res.json(out);
  }),
);

router.get("/:id/avatar", sendPic(User, "avatar", "avatarType"));
router.get("/:id/cover", sendPic(User, "cover", "coverType"));

router.get(
  "/:username",
  auth,
  wrap(async (req, res) => {
    const u = await User.findOne({
      username: req.params.username.toLowerCase(),
    }).select("-password -email -seen -lastActive -tokenV -banReason -bannedAt"); // private: last visits and account security
    if (!u) return res.status(404).json({ error: "User not found" });
    // ?summary=1 (home page side card): just the numbers, without loading every post
    if (req.query.summary) {
      const postCount = await Post.countDocuments({ author: u._id, ...require("../utils/helpers").shownTo(req.user._id) });
      return res.json({ user: { _id: u._id, followers: u.followers, following: u.following }, postCount });
    }
    const { withCounts, pop } = require("./posts");

    const { shownTo, noHiddenOriginals } = require("../utils/helpers");
    // removed posts are hidden for everyone, the owner and staff included
    const posts = noHiddenOriginals(await pop(Post.find({ author: u._id, ...shownTo(req.user._id) }).sort("-createdAt")));
    const self = String(u._id) === String(req.user._id);
    const connectionCount = self
      ? await Connection.countDocuments({ status: "accepted", $or: [{ from: u._id }, { to: u._id }] })
      : undefined; // the number is private too
    res.json({ user: u, posts: await withCounts(posts), connectionCount });
  }),
);

router.patch(
  "/me",
  auth,
  wrap(async (req, res) => {
    const b = req.body;
    const arr = (a) =>
      Array.isArray(a)
        ? a
            .map((x) => String(x).trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 12)
        : undefined;
    const MAX = { name: 80, bio: 500, department: 100, location: 100, education: 150 };
    for (const k of Object.keys(MAX))
      if (typeof b[k] === "string" && (k !== "name" || b[k].trim()))
        req.user[k] = b[k].trim().slice(0, MAX[k]);
    if (arr(b.skills)) req.user.skills = arr(b.skills);
    if (arr(b.interests)) req.user.interests = arr(b.interests);
    if (typeof b.openToCollab === "boolean")
      req.user.openToCollab = b.openToCollab;
    for (const [k, flag] of [
      ["avatar", "hasAvatar"],
      ["cover", "hasCover"],
    ]) {
      if (b[k] === null) {
        req.user[k] = undefined;
        req.user[k + "Type"] = "";
        req.user[flag] = false;
        req.user[k + "V"] = (req.user[k + "V"] || 0) + 1;
      } else if (typeof b[k] === "string") {
        const p = pic(b[k]);
        if (!p) return res.status(400).json({ error: PHOTO_ERR });
        req.user[k] = p.buf;
        req.user[k + "Type"] = p.type;
        req.user[flag] = true;
        req.user[k + "V"] = (req.user[k + "V"] || 0) + 1;
      }
    }
    await req.user.save();
    res.json(clean(req.user));
  }),
);

router.post(
  "/:id/follow",
  auth,
  wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "Invalid user" });
    const target = await User.findById(req.params.id);
    if (!target || String(target._id) === String(req.user._id))
      return res.status(400).json({ error: "Invalid user" });
    const on = req.user.following.some((i) => String(i) === String(target._id));
    if (on) {
      req.user.following.pull(target._id);
      target.followers.pull(req.user._id);
    } else {
      req.user.following.push(target._id);
      target.followers.push(req.user._id);
      await notify(target._id, req.user._id, "follow");
    }
    await Promise.all([req.user.save(), target.save()]);
    res.json({ following: !on });
  }),
);

module.exports = router;
