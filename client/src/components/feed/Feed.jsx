import { useState, useEffect, useRef } from "react";
import { Avatar } from "../ui/Avatar";
import { Ic, ICON_PATHS } from "../ui/Icon";
import { Post } from "./Post";
import { SkPosts, SkRows } from "../ui/Skeleton";
import { SearchBar } from "../search/SearchBar";
import { api, early, uploadVideo } from "../../utils/api";
import { kindOf, preparePhoto, toDataUrl, posterFromPlayer, PHOTO_ACCEPT, VIDEO_ACCEPT } from "../../utils/media";
import { MediaWork, MediaPreview } from "./MediaBox";
import { useLive } from "../../utils/live";

const PHOTO = "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z";
const VIDEO = "M3 6h12v12H3zM15 10l6-3.5v11L15 14";
const TEAM = "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8";

const TABS = [
  ["you", "For you"],
  ["following", "Following"],
  ["popular", "Popular"],
  ["photos", "Media"]
];

const PAGE = 10; // posts drawn per step

const MONTH = (d) => new Date(d).toLocaleString(undefined, { month: "short" }).toUpperCase();
const daysTo = (d) => Math.max(0, Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5));
const hot = (p) => (p.likes?.length || 0) + 2 * (p.repostCount || 0) + (p.commentCount || 0);

export function Feed({ me, open, go }) {
  const [posts, setPosts] = useState(null); // null = loading, false = failed
  const [txt, setTxt] = useState("");
  const [media, setMedia] = useState(null); // the photo or video ready to post
  const [work, setWork] = useState(null); // { text, pct } while a file is converted or uploaded
  const job = useRef(0);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("you");
  const [stats, setStats] = useState(null);
  const [events, setEvents] = useState(null);
  const [people, setPeople] = useState(null);
  const [help, setHelp] = useState(null);
  const [followed, setFollowed] = useState({});
  const [fresh, setFresh] = useState(0); // new posts by others since the feed loaded
  // draw the first posts at once and the rest as you scroll near them, so the page appears sooner
  const [upTo, setUpTo] = useState(() => (typeof IntersectionObserver === "undefined" ? Infinity : PAGE));
  const moreRef = useRef(null);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setUpTo((n) => n + PAGE), { rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  });

  const loadFeed = (first) => (first ? early : api)("/posts/feed").then((l) => { setPosts(l); setFresh(0); }).catch(() => setPosts((p) => p || false));
  useLive((d) => d.area === "posts" && d.path === "posts" && d.method === "POST" && d.by !== me._id, (_, all) => setFresh((n) => n + all.length));
  useLive((d) => d.area === "posts" && d.method === "DELETE" && d.id, (_, all) => {
    const gone = new Set(all.map((d) => d.id));
    setPosts((l) => l && l.filter((p) => !gone.has(p._id)));
  });
  useLive((d) => d.area === "events" || d.area === "teams", () => api("/events").then((l) => setEvents(l.slice(0, 3))).catch(() => {}));
  useLive((d) => d.area === "help", () => api("/help").then((d) => setHelp((d.items || []).filter((r) => !r.accepted).slice(0, 3))).catch(() => {}));

  useEffect(() => {
    loadFeed(true);
    api("/users/" + me.username + "?summary=1").then((d) => setStats({ posts: d.postCount, followers: d.user.followers.length, following: d.user.following.length })).catch(() => {});
    api("/events").then((l) => setEvents(l.slice(0, 3))).catch(() => setEvents([]));
    api("/users/suggestions").then(setPeople).catch(() => setPeople([]));
    api("/help").then((d) => setHelp((d.items || []).filter((r) => !r.accepted).slice(0, 3))).catch(() => setHelp([]));
  }, [me.username]);

  // a fresh preview link for each picked file, freed when it is replaced or removed
  useEffect(() => () => media && URL.revokeObjectURL(media.url), [media]);
  useEffect(() => () => work && work.thumb && work.thumbUrl && URL.revokeObjectURL(work.thumb), [work && work.thumb]);
  const stopper = useRef(null); // AbortController of the conversion or upload running now
  const clearMedia = () => {
    job.current++; // a file still being converted is dropped
    if (stopper.current) stopper.current.abort(); // and the work on it stops
    stopper.current = null;
    setMedia(null);
    setWork(null);
  };

  // Any photo or video: converted and compressed in the browser first (see utils/media.js)
  const pick = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    const k = kindOf(f);
    if (!k) return setErr("That file is not a photo or a video");
    clearMedia();
    const mine = job.current;
    const live = () => mine === job.current;
    const ctl = new AbortController();
    stopper.current = ctl;
    const base = { name: f.name, before: f.size };
    // later = only if the card is still showing (a picture that arrives after the work is done is dropped)
    const update = (w, later) => live() && setWork((old) => (later && !old ? old : { ...base, ...(old || {}), ...w }));
    setErr("");
    try {
      let r = null;
      let kind = k;
      if (k === "image") {
        update({ kind: "image", text: "Getting the photo ready…", pct: null, thumb: URL.createObjectURL(f), thumbUrl: true });
        r = await preparePhoto(f, (t) => update({ text: t }));
        if (r.toVideo) kind = "video"; // a big moving GIF is posted as a short video so it keeps moving
      }
      if (kind === "video") {
        update({ kind: "video", text: "Reading the video…", pct: 0 });
        // a small picture of the video for the progress card (when this browser can play the file)
        posterFromPlayer(f, 5000).then((b) => b && update({ thumb: URL.createObjectURL(b), thumbUrl: true }, true));
        const { prepareVideo } = await import("../../utils/videoWork");
        r = await prepareVideo(f, (pct, text) => update({ text, pct }), ctl.signal);
      }
      if (live()) setMedia({ ...r, kind, url: URL.createObjectURL(r.blob) });
    } catch (x) {
      if (live() && !x.cancelled) setErr(x.message || "That file could not be opened");
    } finally {
      if (live()) {
        setWork(null);
        stopper.current = null;
      }
    }
  };

  const share = async () => {
    if (work || (!txt.trim() && !media)) return;
    const ctl = new AbortController();
    stopper.current = ctl;
    try {
      const body = { text: txt };
      if (media && media.kind === "image") body.image = await toDataUrl(media.blob);
      if (media && media.kind === "video") {
        const card = { kind: "video", upload: true, size: media.blob.size, thumb: media.poster ? URL.createObjectURL(media.poster) : null, thumbUrl: true, text: "Uploading the video…" };
        setWork({ ...card, pct: 0 });
        const up = await uploadVideo(media.blob, (pct) => setWork((w) => w && { ...w, pct }), ctl.signal);
        body.video = {
          id: up.id, width: media.width, height: media.height, duration: media.duration,
          ...(media.poster && { poster: await toDataUrl(media.poster) })
        };
      }
      const p = await api("/posts", "POST", body);
      setPosts((list) => [p, ...(list || [])]);
      setTxt("");
      setMedia(null);
      setErr("");
      setTab("you");
      setStats((s) => s && { ...s, posts: s.posts + 1 });
    } catch (x) {
      if (!x.cancelled) setErr(x.message);
    } finally {
      stopper.current = null;
      setWork(null);
    }
  };

  // Cancel while uploading keeps the video so it can be posted again; while converting it drops it
  const cancelWork = () => {
    if (work && work.upload) {
      if (stopper.current) stopper.current.abort();
      return;
    }
    clearMedia();
  };

  const follow = async (u) => {
    try {
      const d = await api(`/users/${u._id}/follow`, "POST");
      setFollowed((f) => ({ ...f, [u._id]: d.following }));
      setStats((s) => s && { ...s, following: s.following + (d.following ? 1 : -1) });
    } catch (x) {
      setErr(x.message);
    }
  };

  const mineOrFollowed = (p) => p.author._id === me._id || (me.following || []).some((id) => String(id) === String(p.author._id)) || followed[p.author._id];
  const list = (posts || []).filter((p) =>
    tab === "following" ? mineOrFollowed(p) : tab === "photos" ? p.hasImage || p.hasVideo || p.repostOf?.hasImage || p.repostOf?.hasVideo : true
  );
  const shown = tab === "popular" ? [...list].sort((a, b) => hot(b) - hot(a)) : list;
  const drawn = shown.slice(0, upTo);
  const next = events && events[0];

  // short names for the phone, where the five actions share one row
  const SHORT = { "Lost & Found": "Lost", "Ask for help": "Help" };
  const label = (t) => (
    <>
      <span className="hf-long">{t}</span>
      {SHORT[t] && <span className="hf-short" aria-hidden="true">{SHORT[t]}</span>}
    </>
  );
  const quick = [
    ["Photo", PHOTO, null, PHOTO_ACCEPT],
    ["Video", VIDEO, null, VIDEO_ACCEPT],
    ["Event", ICON_PATHS.cal, "events"],
    ["Lost & Found", ICON_PATHS.lost, "lost"],
    ["Ask for help", ICON_PATHS.help, "help"]
  ];

  return (
    <>
      <aside className="left hf-left">
        <SearchBar open={open} />
        <div className="card hf-me hf-wide">
          <button className="hf-who" onClick={() => open(me.username)}>
            <Avatar user={me} size={48} />
            <span className="ptext">
              <b>{me.name}</b>
              <span className="mute">{me.department || "@" + me.username}</span>
            </span>
          </button>
          <div className="hf-stats">
            {[["Posts", stats?.posts], ["Followers", stats?.followers], ["Following", stats?.following]].map(([t, n]) => (
              <button key={t} className="hf-stat" onClick={() => open(me.username)}>
                <b>{n ?? "–"}</b>
                <span className="mute">{t}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="card hf-nav hf-wide">
          {[
            ["My profile", ICON_PATHS.home, () => open(me.username)],
            ["Events", ICON_PATHS.cal, () => go("events")],
            ["Lost & Found", ICON_PATHS.lost, () => go("lost")],
            ["Academic Help", ICON_PATHS.help, () => go("help")],
            ["Messages", ICON_PATHS.chat, () => go("chat")]
          ].map(([t, d, f]) => (
            <button key={t} className="hf-link" onClick={f}>
              <Ic d={d} size={20} />
              {t}
            </button>
          ))}
        </div>
      </aside>

      <main className="hf-main">
        <div className="card composer col hf-composer">
          <div className="crow">
            <Avatar user={me} />
            <input
              maxLength={1000}
              placeholder={`What's on your mind, ${me.name.split(" ")[0]}?`}
              value={txt}
              onChange={(e) => setTxt(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && share()}
            />
            {(txt.trim() || media) && (
              <button className="primary" onClick={share} disabled={!!work}>
                Post
              </button>
            )}
          </div>
          {media && !work && <MediaPreview media={media} onRemove={clearMedia} />}
          {work && <MediaWork work={work} onCancel={cancelWork} />}
          <div className="hf-quick">
            {quick.map(([t, d, to, accept]) =>
              to ? (
                <button key={t} className="hf-chip" aria-label={t} onClick={() => go(to)}>
                  <Ic d={d} size={16} />
                  {label(t)}
                </button>
              ) : (
                <label key={t} className="hf-chip">
                  <Ic d={d} size={16} />
                  {label(t)}
                  <input className="sr" type="file" accept={accept} aria-label={"Add " + t.toLowerCase()} onChange={pick} disabled={!!work} />
                </label>
              )
            )}
          </div>
          {err && <p className="err">{err}</p>}
        </div>

        <div className="card hf-tabs" role="tablist">
          {TABS.map(([k, t]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {t}
            </button>
          ))}
        </div>

        {fresh > 0 && (
          <button className="hf-fresh" onClick={() => { loadFeed(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
            {fresh} new post{fresh === 1 ? "" : "s"} · Show
          </button>
        )}
        {posts === null && <SkPosts />}
        {posts === false && <p className="err">Could not load the feed.</p>}
        {posts && shown.length === 0 && (
          <div className="card hf-empty">
            <b>{tab === "following" ? "No posts from people you follow yet" : tab === "photos" ? "No photo or video posts yet" : "Nothing here yet"}</b>
            <span className="mute">Share the first post or follow someone from People you may know.</span>
          </div>
        )}
        {drawn.map((p) => (
          <Post key={p._id} p={p} me={me} open={open} onDelete={(id) => setPosts((l) => l.filter((x) => x._id !== id))} />
        ))}
        {drawn.length < shown.length && <div ref={moreRef} style={{ height: 1 }} aria-hidden="true" />}
      </main>

      <aside className="right hf-right">
        {next && (
          <div className="card hf-hero">
            <b>{next.title}</b>
            <span>{daysTo(next.date) === 0 ? "Today" : `In ${daysTo(next.date)} day${daysTo(next.date) === 1 ? "" : "s"}`}{next.teamCount ? ` · ${next.teamCount} team${next.teamCount === 1 ? "" : "s"} forming` : ""}</span>
            <button className="hf-cta" onClick={() => go({ t: "event", id: next._id })}>{next.teamCount ? "Find a team" : "View event"}</button>
          </div>
        )}
        <div className="card">
          <h3>Upcoming events</h3>
          {events === null && <SkRows n={2} />}
          {events && events.length === 0 && <p className="mute">No upcoming events.</p>}
          {(events || []).map((e) => (
            <button key={e._id} className="hf-ev" onClick={() => go({ t: "event", id: e._id })}>
              <span className="hf-date">
                <small>{MONTH(e.date)}</small>
                {new Date(e.date).getDate()}
              </span>
              <span className="ptext">
                <b>{e.title}</b>
                <span className="mute">{e.goingCount} going</span>
              </span>
            </button>
          ))}
        </div>
        <div className="card">
          <h3>People you may know</h3>
          {people === null && <SkRows n={2} />}
          {people && people.length === 0 && <p className="mute">No suggestions right now.</p>}
          {(people || []).map((u) => (
            <div key={u._id} className="hf-person">
              <button className="hf-who" onClick={() => open(u.username)}>
                <Avatar user={u} size={38} />
                <span className="ptext">
                  <b>{u.name}</b>
                  <span className="mute">{u.why}</span>
                </span>
              </button>
              <button className={"hf-follow" + (followed[u._id] ? " on" : "")} onClick={() => follow(u)}>
                {followed[u._id] ? "Following" : "Follow"}
              </button>
            </div>
          ))}
        </div>
        <div className="card">
          <h3>Open help requests</h3>
          {help === null && <SkRows n={2} />}
          {help && help.length === 0 && <p className="mute">No open questions. Nice!</p>}
          {(help || []).map((r) => (
            <button key={r._id} className="hf-help" onClick={() => go({ t: "help", focus: r._id })}>
              <span className="hf-bullet" />
              <span>{r.title}</span>
            </button>
          ))}
        </div>
      </aside>
    </>
  );
}
