import { Ic } from '../ui/Icon';

const P2 = {
  book: 'M4 4h12a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM4 17a3 3 0 0 1 3-3h12',
  pin: 'M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
};

export function About({ u }) {
  const joined = u.createdAt && 'Joined ' + new Date(u.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const rows = [[u.education, P2.book], [u.location, P2.pin], [joined, P2.cal]].filter((r) => r[0]);

  return (
    <div className="card about">
      <h3>About</h3>
      {rows.length === 0 && <p className="mute">No details added yet.</p>}
      {rows.map(([t, d]) => (
        <div key={t} className="arow">
          <Ic d={d} size={20} />
          {t}
        </div>
      ))}
      {u.skills?.length > 0 && (
        <>
          <div className="sub">Skills</div>
          <div className="tags">
            {u.skills.map((s) => (
              <span key={s} className="tag brandtag">{s}</span>
            ))}
          </div>
        </>
      )}
      {u.interests?.length > 0 && (
        <>
          <div className="sub">Interests</div>
          <div className="tags">
            {u.interests.map((s) => (
              <span key={s} className="tag">{s}</span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}