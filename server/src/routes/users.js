const express = require("express");
const router = express.Router();
const { User, Post } = require("../models");
const { auth, wrap, clean } = require("../middleware/auth");
const { pic, PUB, PHOTO_ERR, sendPic, notify } = require("../utils/helpers");

router.get(
  "/search",
  auth,
  wrap(async (req, res) => {
    const q = (req.query.q || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!q) return res.json([]);
    const rx = new RegExp(q, "i");
    res.json(
      await User.find({ $or: [{ name: rx }, { username: rx }] })
        .select("name username department")
        .limit(10),
    );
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
    }).select("-password -email");
    if (!u) return res.status(404).json({ error: "User not found" });
    const { withCounts, pop } = require("./posts");
    const { withCounts, pop } = require("./posts");
    const posts = await pop(Post.find({ author: u._id }).sort("-createdAt"));
    res.json({ user: u, posts: await withCounts(posts) });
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
            .map((x) => String(x).trim())
            .filter(Boolean)
            .slice(0, 12)
        : undefined;
    for (const k of ["name", "bio", "department", "location", "education"])
      if (typeof b[k] === "string" && (k !== "name" || b[k].trim()))
        req.user[k] = b[k].trim();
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
