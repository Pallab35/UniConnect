import { useState, useEffect, useRef } from "react";
import { uploadVideo } from "../../utils/api";
import { kindOf, preparePhoto, toDataUrl, posterFromPlayer } from "../../utils/media";

// A photo or video picked for a post: converted and compressed in the browser first
// (see utils/media.js), then turned into the API fields. Used by the composer and by Edit post.
export function useMedia(setErr) {
  const [media, setMedia] = useState(null); // the photo or video ready to post
  const [work, setWork] = useState(null); // { text, pct } while a file is converted or uploaded
  const job = useRef(0);
  const stopper = useRef(null); // AbortController of the conversion or upload running now

  // a fresh preview link for each picked file, freed when it is replaced or removed
  useEffect(() => () => media && URL.revokeObjectURL(media.url), [media]);
  useEffect(() => () => work && work.thumb && work.thumbUrl && URL.revokeObjectURL(work.thumb), [work && work.thumb]);

  const clearMedia = () => {
    job.current++; // a file still being converted is dropped
    if (stopper.current) stopper.current.abort(); // and the work on it stops
    stopper.current = null;
    setMedia(null);
    setWork(null);
  };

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

  // { image } or { video } for the API; a video is uploaded first, with a progress card
  const fields = async () => {
    const ctl = new AbortController();
    stopper.current = ctl;
    if (media && media.kind === "image") return { image: await toDataUrl(media.blob) };
    if (media && media.kind === "video") {
      const card = { kind: "video", upload: true, size: media.blob.size, thumb: media.poster ? URL.createObjectURL(media.poster) : null, thumbUrl: true, text: "Uploading the video…" };
      setWork({ ...card, pct: 0 });
      const up = await uploadVideo(media.blob, (pct) => setWork((w) => w && { ...w, pct }), ctl.signal);
      return {
        video: {
          id: up.id, width: media.width, height: media.height, duration: media.duration,
          ...(media.poster && { poster: await toDataUrl(media.poster) })
        }
      };
    }
    return {};
  };
  const done = () => {
    stopper.current = null;
    setWork(null);
  };

  // Cancel while uploading keeps the video so it can be posted again; while converting it drops it
  const cancelWork = () => {
    if (work && work.upload) {
      if (stopper.current) stopper.current.abort();
      return;
    }
    clearMedia();
  };

  return { media, setMedia, work, pick, clearMedia, fields, done, cancelWork };
}
