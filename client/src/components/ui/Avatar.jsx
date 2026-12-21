import { Ic } from './Icon';

export const Avatar = ({ size = 44, user }) => user && user.hasAvatar
  ? <img className="avatar avimg" alt="" loading="lazy" decoding="async" width={size} height={size} src={`/api/users/${user._id}/avatar?v=${user.avatarV || 0}`} style={{ width: size, height: size }} />
  : (
    <span className="avatar" style={{ width: size, height: size }}>
      <Ic size={size * 0.52} fill="currentColor"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0z" /></Ic>
    </span>
  );