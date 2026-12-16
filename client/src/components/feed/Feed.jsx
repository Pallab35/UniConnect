import { useState, useEffect } from "react";
import { Avatar } from "../ui/Avatar";
import { Ic } from "../ui/Icon";
import { Post } from "./Post";
import { SkPosts } from "../ui/Skeleton";
import { api, shrink } from "../../utils/api";

export function Feed({ me, open }) {
  const [posts, setPosts] = useState(null); // null = loading, false = failed
  const [txt, setTxt] = useState("");
  const [img, setImg] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api("/posts/feed").then(setPosts).catch(() => setPosts(false));
  }, []);

  const pick = async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      setImg(await shrink(f, 1000, 1000, false));
      setErr("");
    } catch (x) {
      setErr(x.message);
    }
  };

  const share = async () => {
    if (!txt.trim() && !img) return;
    try {
      const p = await api("/posts", "POST", { text: txt, image: img });
      setPosts((list) => [p, ...(list || [])]);
      setTxt("");
      setImg(null);
      setErr("");
    } catch (x) {
      setErr(x.message);
    }
  };

  return (
    <>
      <div className="card composer col">
        <div className="crow">
          <Avatar user={me} />
          <input
            maxLength={1000}
            placeholder="What's on your mind?"
            value={txt}
            onChange={(e) => setTxt(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && share()}
          />
          <label className="iconbtn" title="Add photo">
            <Ic size={22}>
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </Ic>
            <input
              className="sr"
              type="file"
              accept="image/*"
              aria-label="Add photo"
              onChange={pick}
            />
          </label>
          {(txt.trim() || img) && (
            <button className="primary" onClick={share}>
              Post
            </button>
          )}
        </div>
        {img && (
          <div className="thumb">
            <img src={img} alt="Selected photo" />
            <button className="link" onClick={() => setImg(null)}>
              Remove photo
            </button>
          </div>
        )}
        {err && <p className="err">{err}</p>}
      </div>
      {posts === null && <SkPosts />}
      {posts === false && <p className="err">Could not load the feed.</p>}
      {posts && posts.length === 0 && (
        <p className="mute">
          Nothing here yet. Share the first post or follow someone.
        </p>
      )}
      {(posts || []).map((p) => (
        <Post
          key={p._id}
          p={p}
          me={me}
          open={open}
          onDelete={(id) => setPosts(posts.filter((x) => x._id !== id))}
        />
      ))}
    </>
  );
}
