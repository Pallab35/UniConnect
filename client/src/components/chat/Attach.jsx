import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { kindOf, preparePhoto, toDataUrl } from '../../utils/media';

export const EMOJIS = ['\u{1F44D}', '\u2764\uFE0F', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}'];
export const MAX_FILE = 1024 * 1024;

export const sizeText = (n = 0) => (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

// files are private, so they are fetched with the login token
export const fetchBlob = async (path) => {
  const r = await fetch('/api' + path, { headers: { Authorization: 'Bearer ' + (localStorage.token || '') } });
  if (!r.ok) throw new Error('Could not load the file');
  return r.blob();
};

const readData = (file) =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(new Error('Could not read that file'));
    r.readAsDataURL(file);
  });

// Photos keep their full size and are compressed to 500 KB or less (any format, HEIC too);
// other files must be 1 MB or less.
const EXT = { 'image/webp': '.webp', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/avif': '.avif' };
export async function prepare(file) {
  if (kindOf(file) === 'image') {
    const r = await preparePhoto(file, undefined, { still: true });
    const name = r.kept ? file.name : file.name.replace(/\.\w+$/, '') + (EXT[r.type] || '.jpg');
    return { name, data: await toDataUrl(r.blob), image: true, size: r.blob.size };
  }
  if (file.size > MAX_FILE) throw new Error('Files can be up to 1 MB');
  return { name: file.name, data: await readData(file), image: false, size: file.size };
}

export function ChatImg({ conn, m }) {
  const [src, setSrc] = useState(null);
  const [big, setBig] = useState(false);
  const [fail, setFail] = useState(false);

  useEffect(() => {
    let url;
    let alive = true;
    fetchBlob(`/chat/${conn}/messages/${m._id}/file`)
      .then((b) => { if (alive) { url = URL.createObjectURL(b); setSrc(url); } })
      .catch(() => alive && setFail(true));
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [conn, m._id]);

  if (fail) return <span className="ch-fail">Photo unavailable</span>;
  if (!src) return <span className="ch-imgph" />;
  return (
    <>
      <img className="ch-img" src={src} alt={m.file.name} onClick={() => setBig(true)} />
      {big && createPortal(
        <div className="ch-light" role="dialog" aria-label="Photo" onClick={() => setBig(false)}>
          <img src={src} alt={m.file.name} />
          <button aria-label="Close photo">{'\u00d7'}</button>
        </div>,
        document.body
      )}
    </>
  );
}

export function FileCard({ conn, m }) {
  const [err, setErr] = useState('');
  const download = async () => {
    setErr('');
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await fetchBlob(`/chat/${conn}/messages/${m._id}/file`));
      a.download = m.file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (x) {
      setErr(x.message);
    }
  };
  return (
    <button type="button" className="ch-file" onClick={download} title="Download">
      <span className="ch-ficon">{'\u{1F4C4}'}</span>
      <span className="ch-fname"><b>{m.file.name}</b><span>{err || sizeText(m.file.size)}</span></span>
      <span aria-hidden="true">{'\u2193'}</span>
    </button>
  );
}

// A post someone shared from the feed. Tapping it opens the post (App.jsx listens for "post:open").
export function SharedPost({ s, close }) {
  const [pic, setPic] = useState(s.hasImage || s.hasVideo);
  const openPost = () => {
    window.dispatchEvent(new CustomEvent('post:open', { detail: s.post }));
    if (close) close(); // the chat pop-up closes so the post can be seen
  };
  if (s.gone) return <span className="ch-share gone">This post was deleted</span>;
  return (
    <button type="button" className="ch-share" onClick={openPost} aria-label={`Open post by ${s.name}`}>
      {pic && (
        <span className="ch-share-pic">
          <img alt="" loading="lazy" src={`/api/posts/${s.post}/${s.hasVideo ? 'poster' : 'image'}`} onError={() => setPic(false)} />
          {s.hasVideo && <i aria-hidden="true">{'\u25B6'}</i>}
        </span>
      )}
      <span className="ch-share-body">
        <b>{s.name}</b>
        <span className="ch-share-user">@{s.username}</span>
        <span className="ch-share-text">{s.text || (s.hasVideo ? 'Video post' : s.hasImage ? 'Photo post' : 'Post')}</span>
      </span>
    </button>
  );
}
