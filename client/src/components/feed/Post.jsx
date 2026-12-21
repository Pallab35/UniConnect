import { useState, useEffect, useRef } from "react";
import { Avatar } from "../ui/Avatar";
import { Ic, ICON_PATHS } from "../ui/Icon";
import { Comments } from "../ui/Comments";
import { api } from "../../utils/api";
import { ago } from "../../utils/format";
import { useLive } from "../../utils/live";
import { useExit } from "../../utils/exit";
import { SharePost } from "./SharePost";
import { EditPost, mediaV } from "./EditPost";

const SEND = "M22 2L11 13M22 2l-7 20-4-9-9-4z";

// A post's video: plays in place, streams in pieces, starts with its first frame as a picture.
export function PostVideo({ post }) {
  const ratio = post.videoW && post.videoH ? `${post.videoW} / ${post.videoH}` : undefined;
  return (
    <video
      className="pimg pvid"
      controls
      playsInline
      preload="metadata"
      poster={`/api/posts/${post._id}/poster${mediaV(post)}`}
      src={`/api/posts/${post._id}/video${mediaV(post)}`}
      style={ratio && { aspectRatio: ratio }}
      aria-label="Post video"
      onClick={(e) => e.stopPropagation()}
    />
  );
}

export function Post({ p: given, me, open, onDelete, onEdit, showComments = false }) {
  const [p, setP] = useState(given); // changes when its author edits it
  useEffect(() => setP(given), [given]);
  const [editing, setEditing] = useState(false);
  const [likes, setLikes] = useState(p.likes.length);
  const [liked, setLiked] = useState(p.likes.includes(me._id));
  const [show, setShow] = useState(showComments);
  const [count, setCount] = useState(p.commentCount || 0);
  const [reported, setReported] = useState(false);
  const [reposts, setReposts] = useState(p.repostCount || 0);
  const [reposted, setReposted] = useState(p.reposted || false);

  // someone liked, commented or shared this post: refresh the numbers
  useLive((d) => d.area === "posts" && d.id === p._id && d.method !== "DELETE", () =>
    api(`/posts/${p._id}`).then((n) => {
      setLikes(n.likes.length);
      setLiked(n.likes.includes(me._id));
      setCount(n.commentCount || 0);
      setReposts(n.repostCount || 0);
      if (n.editedAt !== p.editedAt) setP((o) => ({ ...o, text: n.text, editedAt: n.editedAt, hasImage: n.hasImage, hasVideo: n.hasVideo, mediaV: n.mediaV, videoW: n.videoW, videoH: n.videoH }));
    }).catch(() => {})
  );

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


  const own = p.author._id === me._id;
  const staff = me.role !== "student";
  const [menu, setMenu] = useState(false);
  const [showMenu, closingMenu] = useExit(menu); // the menu shrinks back into the ⋯ button when it closes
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

  const isRepost = p.repostOf && typeof p.repostOf === 'object';
  const original = isRepost ? p.repostOf : null;
  const content = (
    <>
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
              className="pimg pclick"
              onClick={() => !showComments && setPop(true)}
              alt="Post photo"
              loading="lazy"
              decoding="async"
              src={`/api/posts/${original._id}/image${mediaV(original)}`}
            />
          )}
          {original.hasVideo && <PostVideo post={original} />}
        </div>
      ) : (
        <>
          {p.text && <p>{p.text}</p>}
          {p.hasImage && (
            <img
              className="pimg pclick"
              onClick={() => !showComments && setPop(true)}
              alt="Post photo"
              loading="lazy"
              decoding="async"
              src={`/api/posts/${p._id}/image${mediaV(p)}`}
            />
          )}
          {p.hasVideo && <PostVideo post={p} />}
        </>
      )}
    </>
  );

  // Comments open in a modal like Lost & Found, except on the single-post page.
  const modal = useRef(null);
  const [pop, setPop] = useState(false);
  const [sharing, setSharing] = useState(false);
  useEffect(() => {
    if (pop && modal.current && !modal.current.open) modal.current.showModal();
  }, [pop]);
  const toggle = () => (showComments ? setShow(!show) : setPop(true));

  if (gone && !gone.startsWith("Error")) {
    return <article className="card post mute">{gone}</article>;
  }

  return (
    <article className="card post">
      <div className="head">
        <div className="pmenu" ref={box}>
          <button className="pmenu-btn" aria-label="Post options" aria-expanded={menu} onClick={() => { setMenu(!menu); setAsk(null); }}>
            <Ic size={20} fill="currentColor"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></Ic>
          </button>
          {showMenu && (
            <div className={"pmenu-list card" + (closingMenu ? " closing" : "")} role="menu" aria-hidden={closingMenu || undefined}>
              {own && !isRepost && (
                <button role="menuitem" className="pmi" onClick={() => { setMenu(false); setAsk(null); setEditing(true); }}>
                  Edit post
                </button>
              )}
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
            {p.editedAt && <span className="p-edited" title={`Edited ${ago(p.editedAt)}`}> · Edited</span>}
            {isRepost && <span> · Reposted from @{original.author.username}</span>}
            {p.flagged ? <span> · Under review by a moderator</span> : p.why && <span> · {p.why}</span>}
          </div>
        </div>
      </div>
      {content}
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
          className={"act" + (show || pop ? " open" : "")}
          onClick={toggle}
          aria-label={`Comments (${count})`}
          aria-expanded={show || pop}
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
        <button className="act send" onClick={() => setSharing(true)} aria-label="Send in a message" title="Send in a message">
          <Ic d={SEND} size={18} />
        </button>
        {reported && <span className="mute grow-left">Reported</span>}
        {gone && <span className="err grow-left">{gone}</span>}
      </div>
      {sharing && <SharePost post={p} onClose={() => setSharing(false)} />}
      {editing && <EditPost post={p} onClose={() => setEditing(false)} onSaved={(n) => { setP((o) => ({ ...o, ...n })); setEditing(false); onEdit?.(n); }} />}
      {pop && (
        <dialog
          ref={modal}
          className="lf-dialog pd-dialog"
          aria-label={`Post by ${p.author.name}`}
          onClose={() => setPop(false)}
          onClick={(e) => e.target === modal.current && modal.current.close()}
        >
          <button className="lf-close" onClick={() => modal.current.close()}>Close</button>
          <div className="pd-body">
            <div className="head">
              <Avatar user={p.author} />
              <div>
                <button className="who" onClick={() => { modal.current.close(); open(p.author.username); }}>
                  {p.author.name}
                </button>
                <div className="mute">
                  @{p.author.username} · {ago(p.createdAt)}
                  {isRepost && <span> · Reposted from @{original.author.username}</span>}
                </div>
              </div>
            </div>
            {content}
            <div className="actions">
              <button className={"act like" + (liked ? " liked" : "")} onClick={react} aria-label={`Like (${likes})`} aria-pressed={liked}>
                <Ic d={ICON_PATHS.heart} size={18} fill={liked ? "currentColor" : "none"} />
                <span className="cnt">{likes}</span>
              </button>
              <span className="act open" aria-label={`Comments (${count})`}>
                <Ic d={ICON_PATHS.chat} size={18} />
                <span className="cnt">{count}</span>
              </span>
              <button className={"act repost" + (reposted ? " reposted" : "")} onClick={reshare} aria-label={`Repost (${reposts})`} aria-pressed={reposted}>
                <Ic d={ICON_PATHS.repost} size={18} />
                <span className="cnt">{reposts}</span>
              </button>
            </div>
          </div>
          <Comments className="lf-comments" title="Comments" url={`/posts/${p._id}/comments`} commentUrl="/posts/comments" me={me} open={open} onCount={setCount} />
        </dialog>
      )}
      {show && (
        <Comments className="comments" url={`/posts/${p._id}/comments`} commentUrl="/posts/comments" me={me} open={open} onCount={setCount} />
      )}
    </article>
  );
}
