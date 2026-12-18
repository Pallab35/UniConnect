import { useState, useEffect } from "react";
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

  const mine = p.author._id === me._id || me.role !== "student";
  const isRepost = p.repostOf && typeof p.repostOf === 'object';
  const original = isRepost ? p.repostOf : null;

  return (
    <article className="card post">
      <div className="head">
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
        <span className="grow" />
        {!reported && p.author._id !== me._id && (
          <button
            className="link"
            onClick={async () => {
              await api(`/posts/${p._id}/report`, "POST", {});
              setReported(true);
            }}
          >
            Report
          </button>
        )}
        {reported && <span className="mute">Reported</span>}
        {mine && (
          <button
            className="link danger"
            onClick={async () => {
              await api("/posts/" + p._id, "DELETE");
              onDelete(p._id);
            }}
          >
            Delete
          </button>
        )}
      </div>
      {show && (
        <Comments className="comments" url={`/posts/${p._id}/comments`} commentUrl="/posts/comments" me={me} open={open} onCount={setCount} />
      )}
    </article>
  );
}
