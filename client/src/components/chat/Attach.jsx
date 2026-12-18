import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { shrink } from '../../utils/api';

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

// Photos are shrunk first; other files must be 1 MB or less.
export async function prepare(file) {
  if (file.type.startsWith('image/')) {
    const data = await shrink(file, 1200, 1200, false);
    return { name: file.name.replace(/\.\w+$/, '') + '.jpg', data, image: true, size: Math.round(data.length * 0.75) };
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
