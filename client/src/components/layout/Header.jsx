import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { Logo } from '../ui/Logo';
import { Avatar } from '../ui/Avatar';
import { ChatTab } from '../chat/ChatTab';
import { forgetDevice } from '../../utils/push';
import { Ic, ICON_PATHS } from '../ui/Icon';
import { SearchBar } from '../search/SearchBar';
import { InstallItem } from '../pwa/InstallItem';
import { Copyright } from '../ui/Copyright';
import { useExit } from '../../utils/exit';
import { api } from '../../utils/api';

export function Header({ me, theme, setTheme, view, setView, setMenu, menu, unread, badges, onVisit, open }) {
  const go = (t) => { setView({ t }); setMenu(false); onVisit(); };
  // The account menu is drawn on the page body (not inside the blurred top bar),
  // so its own frosted-glass blur works. It lines up under the avatar button.
  const avRef = useRef(null);
  const [searching, setSearching] = useState(false); // phone/tablet: search opens from the top bar
  useEffect(() => {
    if (!searching) return undefined;
    const esc = (e) => e.key === 'Escape' && setSearching(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [searching]);
  useEffect(() => setSearching(false), [view]);
  const [pos, setPos] = useState(null);
  const [showMenu, closingMenu] = useExit(menu); // the menu shrinks back into the button when it closes
  useEffect(() => {
    if (!menu) return undefined;
    const place = () => {
      const r = avRef.current?.getBoundingClientRect();
      if (r) setPos({ top: r.bottom + 10, right: Math.max(8, window.innerWidth - r.right) });
    };
    place();
    const off = (e) => !e.target.closest('.acct, .avbtn') && setMenu(false);
    const esc = (e) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('resize', place);
    document.addEventListener('mousedown', off);
    document.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('mousedown', off);
      document.removeEventListener('keydown', esc);
    };
  }, [menu, setMenu]);
  // Phone tab bar: one highlight that glides from the old tab to the new one.
  // It is measured from the active tab, so it fits any screen width.
  const navRef = useRef(null);
  const [pill, setPill] = useState({ on: false, slide: false, x: 0, y: 0, w: 0, h: 0, hop: 0 });
  useLayoutEffect(() => {
    const place = (slide) => {
      const a = navRef.current?.querySelector('.tab.active');
      if (!a) return setPill((p) => ({ ...p, on: false }));
      setPill((p) => {
        const moved = slide && p.on && p.x !== a.offsetLeft; // hop: the highlight stretches like a drop while it moves
        return { on: true, slide: slide && p.on, x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight, hop: p.hop + (moved ? 1 : 0) };
      });
    };
    place(true);
    const resize = () => place(false);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [view.t]);
  // short: the label under the icon in the phone tab bar
  const tab = (t, label, icon, short = label) => {
    const n = t === 'notes' ? unread : badges[t] || 0;
    return (
    <button
      className={'tab' + (view.t === t || (t === 'events' && view.t === 'event') ? ' active' : '')}
      title={label}
      data-short={short}
      aria-label={n ? `${label}, ${n} new` : label}
      onClick={() => go(t)}
    >
      <Ic d={icon} size={26} />
      {n > 0 && <span className="badge">{n > 99 ? '99+' : n}</span>}
    </button>
    );
  };

  return (
    <header className="top">
      <div className="topin">
        <button className="logobtn" aria-label="Go to feed" onClick={() => go('feed')}>
          <Logo />
        </button>
        <nav className="tabs" ref={navRef}>
          <span
            className={'tabs-pill' + (pill.on ? ' on' : '') + (pill.slide ? ' slide' : '') + (pill.hop ? (pill.hop % 2 ? ' hop-a' : ' hop-b') : '')}
            aria-hidden="true"
            style={{ width: pill.w, height: pill.h, transform: `translate(${pill.x}px, ${pill.y}px)` }}
          />
          {tab('feed', 'Home', ICON_PATHS.home)}
          {tab('events', 'Events', ICON_PATHS.cal)}
          {tab('lost', 'Lost & Found', ICON_PATHS.lost, 'Lost')}
          {tab('help', 'Academic Help', ICON_PATHS.help, 'Help')}
          <ChatTab me={me} open={open} />
          {tab('notes', 'Alerts', ICON_PATHS.bell)}
        </nav>
        <div className="menu">
          <button
            className={'tbtn srchbtn' + (searching ? ' on' : '')}
            aria-label="Search people"
            aria-expanded={searching}
            title="Search people"
            onClick={() => setSearching(!searching)}
          >
            <Ic size={22}>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </Ic>
          </button>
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
          <button ref={avRef} className="avbtn" aria-label="Account menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <Avatar size={40} user={me} />
          </button>
          {showMenu && pos && createPortal(
            <div className={'drop acct' + (closingMenu ? ' closing' : '')} role="menu" aria-hidden={closingMenu || undefined} style={{ top: pos.top, right: pos.right }}>
              <button className="acct-me" role="menuitem" onClick={() => { open(me.username); setMenu(false); }}>
                <Avatar size={40} user={me} />
                <span className="acct-who">
                  <b>{me.name}</b>
                  <span>View your profile</span>
                </span>
              </button>
              {me.role !== 'student' && (
                <button className={'acct-item' + (view.t === 'mod' ? ' on' : '')} role="menuitem" onClick={() => go('mod')}>
                  <Ic d={ICON_PATHS.shield} size={18} />
                  {me.role === 'admin' ? 'Admin panel' : 'Moderator panel'}
                </button>
              )}
              <InstallItem onPick={() => setMenu(false)} />
              <hr className="acct-line" />
              <button className="acct-item out" role="menuitem" onClick={async () => { await forgetDevice(); localStorage.removeItem('token'); window.location.reload(); }}>
                <Ic d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" size={18} />
                Log out
              </button>
              <button className="acct-item out" role="menuitem" onClick={async () => {
                // every device signed in to this account is logged out, this one included
                try { await api('/auth/logout-all', 'POST'); } catch { /* already logged out */ }
                await forgetDevice(); localStorage.removeItem('token'); window.location.reload();
              }}>
                <Ic d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" size={18} />
                Log out on all devices
              </button>
              <hr className="acct-line" />
              <Copyright className="acct-copy" />
            </div>,
            document.body
          )}
        </div>
      </div>
      {searching && createPortal(
        <div className="msearch-wrap" onMouseDown={(e) => e.target === e.currentTarget && setSearching(false)}>
          <div className="msearch">
            <SearchBar open={(u) => { setSearching(false); open(u); }} autoFocus />
            <button className="link msearch-x" onClick={() => setSearching(false)}>Cancel</button>
          </div>
        </div>,
        document.body
      )}
    </header>
  );
}