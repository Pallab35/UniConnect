import { useState } from 'react';
import { api } from '../../utils/api';
import { preparePhoto, toDataUrl, PHOTO_ACCEPT } from '../../utils/media';

export const CATEGORIES = ['ID card', 'Wallet', 'Phone', 'Keys', 'Bag', 'Other'];

export function ReportForm({ onDone }) {
  const [f, setF] = useState({ type: 'lost', category: 'Other', title: '', location: '', date: '', description: '' });
  const [img, setImg] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      // full size, compressed to 500 KB or less; any photo format (HEIC too)
      const r = await preparePhoto(file, undefined, { still: true });
      setImg(await toDataUrl(r.blob));
      setErr('');
    } catch (x) {
      setErr(x.message);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('/lostfound', 'POST', { ...f, date: f.date ? new Date(f.date).toISOString() : '', image: img });
      onDone();
    } catch (x) {
      setErr(x.message);
      setBusy(false);
    }
  };

  return (
    <form className="card eform" onSubmit={submit}>
      <label>
        I have
        <select value={f.type} onChange={set('type')}>
          <option value="lost">Lost an item</option>
          <option value="found">Found an item</option>
        </select>
      </label>
      <label>Item name<input maxLength={80} placeholder="Black leather wallet" value={f.title} onChange={set('title')} /></label>
      <label>
        Category
        <select value={f.category} onChange={set('category')}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label>Location<input maxLength={80} placeholder="Library, Block C" value={f.location} onChange={set('location')} /></label>
      <label>Date and time<input type="datetime-local" value={f.date} onChange={set('date')} /></label>
      <label>Description<textarea rows={3} maxLength={500} placeholder="Colour, brand, marks" value={f.description} onChange={set('description')} /></label>
      <label>Photo (cover any ID or card numbers)<input type="file" accept={PHOTO_ACCEPT} onChange={pick} /></label>
      {img && <img className="coverprev" alt="Selected item" src={img} />}
      {err && <p className="err">{err}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Posting…' : 'Post report'}</button>
    </form>
  );
}
