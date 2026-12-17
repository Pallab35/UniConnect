import { useState } from 'react';
import { Logo } from '../ui/Logo';
import { Avatar } from '../ui/Avatar';
import { Ic, ICON_PATHS } from '../ui/Icon';

export function Header({ me, theme, setTheme, view, setView, setMenu, menu, unread, open }) {
  const tab = (t, label, icon) => (
    <button
      className={'tab' + (view.t === t || (t === 'events' && view.t === 'event') ? ' active' : '')}
      title={label}
      aria-label={label}
      onClick={() => { setView({ t }); setMenu(false); }}
    >
      <Ic d={icon} size={26} />
      {t === 'notes' && unread > 0 && <span className="badge">{unread}</span>}
    </button>
  );

  return (
    <header className="top">
      <div className="topin">
        <button className="logobtn" aria-label="Go to feed" onClick={() => { setView({ t: 'feed' }); setMenu(false); }}>
          <Logo />
        </button>
        <nav className="tabs">
          {tab('feed', 'Home', ICON_PATHS.home)}
          {tab('events', 'Events', ICON_PATHS.cal)}
          {tab('lost', 'Lost & Found', ICON_PATHS.lost)}
          {tab('help', 'Academic Help', ICON_PATHS.help)}
          {tab('notes', 'Alerts', ICON_PATHS.bell)}
          {me.role !== 'student' && tab('mod', 'Moderate', ICON_PATHS.shield)}
        </nav>
        <div className="menu">
          <button
            className="tbtn"
            aria-label="Switch theme"
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            <Ic size={22}>
              {theme === 'dark' ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </>
              ) : (
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
              )}
            </Ic>
          </button>
          <button className="avbtn" aria-label="Account menu" onClick={() => setMenu(!menu)}>
            <Avatar size={40} user={me} />
          </button>
          {menu && (
            <div className="drop card">
              <button className="link" onClick={() => { open(me.username); setMenu(false); }}>
                View profile
              </button>
              <button className="link danger" onClick={() => { localStorage.removeItem('token'); window.location.reload(); }}>
                Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}