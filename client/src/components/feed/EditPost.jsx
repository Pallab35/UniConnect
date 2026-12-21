import { useState, useEffect, useRef } from "react";
import { api } from "../../utils/api";
import { PHOTO_ACCEPT, VIDEO_ACCEPT } from "../../utils/media";
import { Ic } from "../ui/Icon";
import { MediaWork, MediaPreview } from "./MediaBox";
import { useMedia } from "./useMedia";

const PHOTO = "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z";
const VIDEO = "M3 6h12v12H3zM15 10l6-3.5v11L15 14";
const X = "M18 6 6 18M6 6l12 12";
export const mediaV = (p) => (p.mediaV ? `?v=${p.mediaV}` : "");

// Edit your own post: change the text, keep / replace / remove its photo or video.
// A new photo or video goes through the same compression as a new post.
export function EditPost({ post, onSaved, onClose }) {
  const box = useRef(null);
  const [text, setText] = useState(post.text || "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [dropOld, setDropOld] = useState(false); // the current photo or video was removed
  const { media, setMedia, work, pick, clearMedia, fields, done, cancelWork } = useMedia(setErr);

  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal?.();
  }, []);

  const hadMedia = post.hasImage || post.hasVideo;
  const showOld = hadMedia && !dropOld && !media && !work;
  const empty = !text.trim() && !media && !showOld;
  const changed = text.trim() !== (post.text || "").trim() || !!media || dropOld;

  const save = async () => {
    if (busy || work || empty || !changed) return;
    setBusy(true);
    setErr("");
    try {
      const body = { text, ...(await fields()) };
      if (!media && dropOld) body.removeMedia = true;
      const p = await api(`/posts/${post._id}`, "PATCH", body);
      setMedia(null);
      onSaved(p);
    } catch (x) {
      if (!x.cancelled) setErr(x.message);
    } finally {
      done();
      setBusy(false);
    }
  };
  const choose = (e) => { setDropOld(true); pick(e); };

  return (
    <dialog ref={box} className="lf-dialog ep" aria-label="Edit post" onClose={onClose} onCancel={(e) => { if (work) e.preventDefault(); }}
      onClick={(e) => e.target === box.current && !busy && box.current.close()}>
      <div className="ep-bar">
        <button type="button" className="ep-cancel" onClick={() => { cancelWork(); box.current.close(); }} disabled={busy && !work}>Cancel</button>
        <b>Edit post</b>
        <button type="button" className="ep-save" onClick={save} disabled={busy || !!work || empty || !changed}>{busy ? "Saving…" : "Save"}</button>
      </div>
      <textarea
        className="ep-text"
        aria-label="Post text"
        maxLength={1000}
        rows={4}
        value={text}
        placeholder="What's on your mind?"
        onChange={(e) => setText(e.target.value)}
        autoFocus
      />
      {showOld && (
        <div className="ep-old">
          {post.hasImage
            ? <img src={`/api/posts/${post._id}/image${mediaV(post)}`} alt="Current photo" />
            : <img src={`/api/posts/${post._id}/poster${mediaV(post)}`} alt="Current video" />}
          {post.hasVideo && <i aria-hidden="true">{"\u25B6"}</i>}
          <button type="button" className="mp-x" onClick={() => setDropOld(true)} aria-label={post.hasImage ? "Remove photo" : "Remove video"} title="Remove">
            <Ic d={X} size={16} />
          </button>
        </div>
      )}
      {media && !work && <MediaPreview media={media} onRemove={clearMedia} />}
      {work && <MediaWork work={work} onCancel={cancelWork} />}
      <div className="ep-add">
        <label className={"ep-chip" + (work ? " off" : "")}>
          <Ic d={PHOTO} size={18} />{hadMedia || media ? "Replace with photo" : "Add photo"}
          <input className="sr" type="file" accept={PHOTO_ACCEPT} aria-label="Add photo" onChange={choose} disabled={!!work || busy} />
        </label>
        <label className={"ep-chip" + (work ? " off" : "")}>
          <Ic d={VIDEO} size={18} />{hadMedia || media ? "Replace with video" : "Add video"}
          <input className="sr" type="file" accept={VIDEO_ACCEPT} aria-label="Add video" onChange={choose} disabled={!!work || busy} />
        </label>
      </div>
      {err && <p className="err">{err}</p>}
    </dialog>
  );
}
