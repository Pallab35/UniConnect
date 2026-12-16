import { useState, useEffect } from 'react';
import { api } from './utils/api';
import { Auth } from './components/auth/Auth';
import { Feed } from './components/feed/Feed';
import { Profile } from './components/profile/Profile';
import { About } from './components/profile/About';
import { SearchBar } from './components/search/SearchBar';
import { Events } from './components/events/Events';
import { EventPage } from './components/events/EventPage';
import { Notifications } from './components/notifications/Notifications';
import { Moderation } from './components/moderation/Moderation';
import { Header } from './components/layout/Header';
import { LostFound } from './components/lostfound/LostFound';
import { SkApp, SkAbout } from './components/ui/Skeleton';

export default function App() {
  const [me, setMe] = useState(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState({ t: 'feed' });
  const [menu, setMenu] = useState(false);
  const [prof, setProf] = useState(null);
  const [unread, setUnread] = useState(0);
  const [theme, setTheme] = useState(() =>
    localStorage.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  );

  useEffect(() => {
    localStorage.token
      ? api('/me')
          .then(setMe)
          .catch(() => delete localStorage.token)
          .finally(() => setReady(true))
      : setReady(true);
  }, []);

  useEffect(() => {
    if (!me) return;
    if (view.t === 'notes') {
      setUnread(0);
      return;
    }
    api('/notifications')
      .then((n) => setUnread(n.filter((x) => !x.read).length))
      .catch(() => {});
  }, [me, view.t]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.theme = theme;
  }, [theme]);

  if (!ready) return <SkApp />;
  if (!me) return <Auth onAuth={setMe} />;

  const open = (username) => {
    setView({ t: 'profile', username });
    setMenu(false);
  };

  return (
    <>
      <Header
        me={me}
        theme={theme}
        setTheme={setTheme}
        view={view}
        setView={setView}
        setMenu={setMenu}
        menu={menu}
        unread={unread}
        open={open}
      />
      <div className="grid">
        {view.t === 'lost' ? (
          <LostFound me={me} open={open} />
        ) : (
          <>
            <aside className="left">
              <SearchBar open={open} />
              {view.t === 'profile' && (prof ? <About u={prof} /> : prof === null && <SkAbout />)}
            </aside>
            <main>
              {view.t === 'feed' && <Feed me={me} open={open} />}
              {view.t === 'profile' && (
                <Profile
                  key={view.username}
                  username={view.username}
                  me={me}
                  setMe={setMe}
                  open={open}
                  onUser={setProf}
                />
              )}
              {view.t === 'events' && <Events openEvent={(id) => setView({ t: 'event', id })} />}
              {view.t === 'event' && (
                <EventPage
                  key={view.id}
                  id={view.id}
                  me={me}
                  open={open}
                  back={() => setView({ t: 'events' })}
                />
              )}
              {view.t === 'notes' && <Notifications />}
              {view.t === 'mod' && <Moderation />}
            </main>
          </>
        )}
      </div>
    </>
  );
}