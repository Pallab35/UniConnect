import { useState, useEffect, useCallback } from 'react';
import { Avatar } from '../ui/Avatar';
import { Ic } from '../ui/Icon';
import { Post } from '../feed/Post';
import { About } from './About';
import { PeopleList } from './PeopleList';
import { ConnectButton } from '../chat/ConnectButton';
import { SkProfile } from '../ui/Skeleton';
import { api, shrink, list as toList } from '../../utils/api'; // `list` is also the people-list state below

export function Profile({ username, me, setMe, open, onUser }) {
  const [d, setD] = useState(null);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({});
  const [perr, setPerr] = useState('');
  const [failed, setFailed] = useState(false);
  const [list, setList] = useState(null); // 'followers' | 'following' | 'connections'

  const load = useCallback(() => api('/users/' + username).then((x) => { setD(x); onUser(x.user); }).catch(() => { setFailed(true); onUser(false); }), [username, onUser]);

  useEffect(() => {
    load();
    return () => onUser(null);
  }, [load, onUser]);

  if (!d) return failed ? <p className="err">Could not load this profile.</p> : <SkProfile />;

  const u = d.user;
  const self = u._id === me._id;
  const following = me.following.includes(u._id);

  const follow = async () => {
    const r = await api(`/users/${u._id}/follow`, 'POST');
    setMe({ ...me, following: r.following ? [...me.following, u._id] : me.following.filter((i) => i !== u._id) });
    load();
  };

  const startEdit = () => {
    setF({
      name: u.name,
      department: u.department || '',
      bio: u.bio || '',
      location: u.location || '',
      education: u.education || '',
      skills: (u.skills || []).join(', '),
      interests: (u.interests || []).join(', '),
      openToCollab: !!u.openToCollab
    });
    setEdit(true);
  };

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const pickPhoto = (k, w, h) => async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      setF({ ...f, [k]: await shrink(file, w, h, true) });
      setPerr('');
    } catch (x) {
      setPerr(x.message);
    }
  };

  const save = async () => {
    try {
      setMe(await api('/users/me', 'PATCH', { ...f, skills: toList(f.skills), interests: toList(f.interests) }));
      setEdit(false);
      setPerr('');
      load();
    } catch (x) {
      setPerr(x.message);
    }
  };

  return (
    <>
      <div className="card pcard">
        <div
          className="cover"
          style={
            u.hasCover
              ? {
                  backgroundImage: `url(/api/users/${u._id}/cover?v=${u.coverV || 0})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center'
                }
              : undefined
          }
        />
        <div className="pbody">
          <span className="ring">
            <Avatar size={112} user={u} />
          </span>
          <div className="ptop">
            <div>
              <h2>{u.name}</h2>
              <div className="mute">
                @{u.username}{u.department && ' · ' + u.department}
              </div>
            </div>
            {self ? (
              <button className="outline" onClick={startEdit}>
                Edit profile
              </button>
            ) : (
              <button className={following ? 'on' : 'primary'} onClick={follow}>
                {following ? 'Following' : 'Follow'}
              </button>
            )}
          </div>
          {!self && <ConnectButton userId={u._id} />}
          {u.bio && <p className="bio">{u.bio}</p>}
          <div className="pstats">
            <span>
              <b>{d.posts.length}</b> Posts
            </span>
            <button className="link stat" onClick={() => setList('followers')}>
              <b>{u.followers.length}</b> Followers
            </button>
            <button className="link stat" onClick={() => setList('following')}>
              <b>{u.following.length}</b> Following
            </button>
            {self && (
              <button className="link stat" onClick={() => setList('connections')}>
                <b>{d.connectionCount || 0}</b> Connections
              </button>
            )}
            {u.openToCollab && <span className="collab">Open to collaborate</span>}
          </div>
        </div>
      </div>
      {/* phones and tablets: About sits right under the profile card (on wide screens it is in the left column) */}
      <div className="about-inline">
        <About u={u} />
      </div>
      {list && (
        <PeopleList
          key={list + u._id}
          title={{ followers: 'Followers', following: 'Following', connections: 'Connections' }[list]}
          url={`/users/${u._id}/${list}`}
          empty={
            {
              followers: 'No followers yet.',
              following: 'Not following anyone yet.',
              connections: 'No connections yet.'
            }[list]
          }
          me={me}
          setMe={setMe}
          open={(name) => {
            setList(null);
            open(name);
          }}
          onClose={() => setList(null)}
          onFollow={load}
        />
      )}
      {edit && (
        <div className="card eform">
          <label>
            Profile photo
            <input type="file" accept="image/*" onChange={pickPhoto('avatar', 256, 256)} />
          </label>
          {f.avatar && (
            <img
              className="avatar avimg"
              alt="New profile photo"
              src={f.avatar}
              style={{ width: 64, height: 64, marginBottom: 12 }}
            />
          )}
          {u.hasAvatar && f.avatar !== null && (
            <button type="button" className="link" onClick={() => setF({ ...f, avatar: null })}>
              Remove profile photo
            </button>
          )}
          <label>
            Cover photo
            <input type="file" accept="image/*" onChange={pickPhoto('cover', 1200, 400)} />
          </label>
          {f.cover && <img className="coverprev" alt="New cover photo" src={f.cover} />}
          {u.hasCover && f.cover !== null && (
            <button type="button" className="link" onClick={() => setF({ ...f, cover: null })}>
              Remove cover photo
            </button>
          )}
          {perr && <p className="err">{perr}</p>}
          <label>
            Name
            <input maxLength={80} value={f.name} onChange={set('name')} />
          </label>
          <label>
            Department
            <input maxLength={100} placeholder="Computer Science & Engineering" value={f.department} onChange={set('department')} />
          </label>
          <label>
            Bio
            <textarea rows={2} maxLength={500} value={f.bio} onChange={set('bio')} />
          </label>
          <label>
            Education
            <input maxLength={150} placeholder="B.Sc. in CSE, 7th semester" value={f.education} onChange={set('education')} />
          </label>
          <label>
            Location
            <input maxLength={100} placeholder="Dhaka, Bangladesh" value={f.location} onChange={set('location')} />
          </label>
          <label>
            Skills (separate with commas)
            <input placeholder="React, Node.js, MongoDB" value={f.skills} onChange={set('skills')} />
          </label>
          <label>
            Interests (separate with commas)
            <input placeholder="Hackathons, Photography" value={f.interests} onChange={set('interests')} />
          </label>
          <label className="chk">
            <input type="checkbox" checked={f.openToCollab} onChange={set('openToCollab')} />
            Open to collaborate
          </label>
          <div className="row">
            <button className="primary" onClick={save}>
              Save changes
            </button>
            <button onClick={() => setEdit(false)}>Cancel</button>
          </div>
        </div>
      )}
      {d.posts.map((p) => (
        <Post key={p._id} p={p} me={me} open={open} onDelete={load} />
      ))}
    </>
  );
}