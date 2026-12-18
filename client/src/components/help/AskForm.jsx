import { useState } from 'react';
import { api } from '../../utils/api';

export function AskForm({ onDone }) {
  const [f, setF] = useState({ title: '', course: '', urgency: 'Normal', details: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await api('/help', 'POST', f);
      onDone();
    } catch (x) {
      setErr(x.message);
      setBusy(false);
    }
  };

  return (
    <form className="card eform" onSubmit={submit}>
      <label>Question<input maxLength={120} placeholder="How do I normalize a schema to 3NF?" value={f.title} onChange={set('title')} /></label>
      <label>Course code<input maxLength={20} placeholder="CSE 311" value={f.course} onChange={set('course')} /></label>
      <label>
        Urgency
        <select value={f.urgency} onChange={set('urgency')}>
          {['Low', 'Normal', 'Urgent'].map((u) => <option key={u}>{u}</option>)}
        </select>
      </label>
      <label>Details<textarea rows={4} maxLength={1000} placeholder="What have you tried?" value={f.details} onChange={set('details')} /></label>
      {err && <p className="err">{err}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Posting…' : 'Post question'}</button>
    </form>
  );
}
