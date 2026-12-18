import { useState, useEffect, useRef } from "react";
import { Avatar } from "../ui/Avatar";
import { Ic, ICON_PATHS } from "../ui/Icon";
import { Comments } from "../ui/Comments";
import { api } from "../../utils/api";
import { ago } from "../../utils/format";

export function Post({ p, me, open, onDelete, showComments = false }) {
  const [likes, setLikes] = useState(p.likes.length);
  const [liked, setLiked] = useState(p.likes.includes(me._id));
  const [show, setShow] = useState(showComments);
  const [count, setCount] = useState(p.commentCount || 0);
  const [reported, setReported] = useState(false);
  const [reposts, setReposts] = useState(p.repostCount || 0);
  const [reposted, setReposted] = useState(p.reposted || false);

  const reshare = async () => {
    const d = await api(`/posts/${p._id}/repost`, "POST");
    setReposts(d.repostCount);
    setReposted(d.reposted);
  };

  const react = async () => {
    const d = await api(`/posts/${p._id}/react`, "POST");
    setLikes(d.likes);
    setLiked(d.liked);
  };

  const toggle = () => setShow(!show);

  const own = p.author._id === me._id;
  const staff = me.role !== "student";
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState(null); // 'delete' | 'remove' while waiting for a second click
  const [gone, setGone] = useState("");
  const box = useRef(null);

  // close the ⋯ menu on an outside click or Escape
  useEffect(() => {
    if (!menu) return undefined;
    const off = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !box.current?.contains(e.target)) {
        setMenu(false);
        setAsk(null);
      }
    };
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", off);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", off);
    };
  }, [menu]);

  const run = async (what) => {
    if (ask !== what) return setAsk(what); // first click asks, second click does it
    try {
      if (what === "delete") {
        await api("/posts/" + p._id, "DELETE");
        onDelete(p._id);
      } else if (what === "remove") {
        // moderation remove: hidden for everyone, author notified, can be restored from Resolved
        await api(`/mod/posts/${p._id}/flag`, "POST", { flagged: true });
        setGone("Removed by moderation. You can restore it from the review panel.");
      } else if (what === "report") {
        await api(`/posts/${p._id}/report`, "POST", {});
        setReported(true);
      }
    } catch (x) {
      setGone("Error: " + x.message);
    }
    setMenu(false);
    setAsk(null);
  };

  if (gone && !gone.startsWith("Error")) {
    return <article className="card post mute">{gone}</article>;
  }
  const isRepost = p.repostOf && typeof p.repostOf === 'object';
  const original = isRepost ? p.repostOf : null;

  return (
    <article className="card post">
      <div className="head">
        <div className="pmenu" ref={box}>
          <button className="pmenu-btn" aria-label="Post options" aria-expanded={menu} onClick={() => { setMenu(!menu); setAsk(null); }}>
            <Ic size={20} fill="currentColor"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></Ic>
          </button>
          {menu && (
            <div className="pmenu-list card" role="menu">
              {own && (
                <button role="menuitem" className="pmi danger" onClick={() => run("delete")}>
                  {ask === "delete" ? "Click again to delete" : "Delete post"}
                </button>
              )}
              {!own && staff && (
                <button role="menuitem" className="pmi danger" onClick={() => run("remove")}>
                  {ask === "remove" ? "Click again to remove" : "Remove post (moderation)"}
                </button>
              )}
              {!own && (
                <button role="menuitem" className="pmi" disabled={reported} onClick={() => run("report")}>
                  {reported ? "Reported" : ask === "report" ? "Click again to report" : "Report post"}
                </button>
              )}
              <button role="menuitem" className="pmi" onClick={() => { navigator.clipboard?.writeText(p.text || ""); setMenu(false); }} disabled={!p.text}>
                Copy text
              </button>
            </div>
          )}
        </div>
        <Avatar user={p.author} />
        <div>
          <button className="who" onClick={() => open(p.author.username)}>
            {p.author.name}
          </button>
          <div className="mute">
            @{p.author.username} · {ago(p.createdAt)}
            {isRepost && <span> · Reposted from @{original.author.username}</span>}
            {p.flagged ? <span> · Under review by a moderator</span> : p.why && <span> · {p.why}</span>}
          </div>
        </div>
      </div>
      {isRepost ? (
        <div className="reposted-content">
          <div className="repost-head">
            <Avatar user={original.author} size={32} />
            <div>
              <button className="who" onClick={() => open(original.author.username)}>
                {original.author.name}
              </button>
              <div className="mute">@{original.author.username} · {ago(original.createdAt)}</div>
            </div>
          </div>
          {original.text && <p>{original.text}</p>}
          {original.hasImage && (
            <img
              className="pimg"
              alt="Post photo"
              src={`/api/posts/${original._id}/image`}
            />
          )}
        </div>
      ) : (
        <>
          {p.text && <p>{p.text}</p>}
          {p.hasImage && (
            <img
              className="pimg"
              alt="Post photo"
              src={`/api/posts/${p._id}/image`}
            />
          )}
        </>
      )}
      <div className="actions">
        <button
          className={"act like" + (liked ? " liked" : "")}
          onClick={react}
          aria-label={`Like (${likes})`}
          aria-pressed={liked}
        >
          <Ic d={ICON_PATHS.heart} size={18} fill={liked ? "currentColor" : "none"} />
          <span className="cnt">{likes}</span>
        </button>
        <button
          className={"act" + (show ? " open" : "")}
          onClick={toggle}
          aria-label={`Comments (${count})`}
          aria-expanded={show}
        >
          <Ic d={ICON_PATHS.chat} size={18} />
          <span className="cnt">{count}</span>
        </button>
        <button
          className={"act repost" + (reposted ? " reposted" : "")}
          onClick={reshare}
          aria-label={`Repost (${reposts})`}
          aria-pressed={reposted}
        >
          <Ic d={ICON_PATHS.repost} size={18} />
          <span className="cnt">{reposts}</span>
        </button>
        {reported && <span className="mute grow-left">Reported</span>}
        {gone && <span className="err grow-left">{gone}</span>}
      </div>
      {show && (
        <Comments className="comments" url={`/posts/${p._id}/comments`} commentUrl="/posts/comments" me={me} open={open} onCount={setCount} />
      )}
    </article>
  );
}
