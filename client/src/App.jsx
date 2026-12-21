import { useState, useEffect, lazy, Suspense } from 'react';
import { api, early } from './utils/api';
import { Feed } from './components/feed/Feed';
import { SearchBar } from './components/search/SearchBar';
import { About } from './components/profile/About';
import { Header } from './components/layout/Header';
import { SkApp, SkAbout, SkPosts } from './components/ui/Skeleton';
import { useLive, useMine } from './utils/live';
import { Call } from './components/call/Call';
import { syncPush, installed } from './utils/push';

// Pages other than Home are downloaded the first time they are opened, so the app starts
// with a smaller download. Each one shows the usual loading shapes for that moment.
const loaders = [];
const page = (load, name) => {
  loaders.push(load);
  return lazy(() => load().then((m) => ({ default: m[name] })));
};
// once the home page is up and the phone is idle, fetch the other pages quietly so opening them is instant
const preloadPages = () => loaders.forEach((load) => load().catch(() => {}));
const Auth = lazy(() => import('./components/auth/Auth').then((m) => ({ default: m.Auth })));
const Profile = page(() => import('./components/profile/Profile'), 'Profile');
const Events = page(() => import('./components/events/Events'), 'Events');
const EventPage = page(() => import('./components/events/EventPage'), 'EventPage');
const Notifications = page(() => import('./components/notifications/Notifications'), 'Notifications');
const Moderation = page(() => import('./components/moderation/Moderation'), 'Moderation');
const SinglePost = page(() => import('./components/feed/SinglePost'), 'SinglePost');
const HelpPage = page(() => import('./components/help/HelpPage'), 'HelpPage');
const Chat = page(() => import('./components/chat/Chat'), 'Chat');
const LostFound = page(() => import('./components/lostfound/LostFound'), 'LostFound');
const PushToggle = page(() => import('./components/notifications/PushToggle'), 'PushToggle');

// Keeps the icon counts and my role fresh as things happen (mounted only when logged in).
function LiveSync({ refresh, setMe }) {
  useMine('notify', refresh);
  useMine('me', () => api('/me').then(setMe).catch(() => {}));
  useLive((d) => ['posts', 'events', 'lostfound', 'help', 'teams'].includes(d.area) && d.method === 'POST', refresh, 800);
  return null;
}

export default function App() {
  const [me, setMe] = useState(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState({ t: 'feed' });
  const [menu, setMenu] = useState(false);
  const [prof, setProf] = useState(null);
  const [unread, setUnread] = useState(0);
  const [badges, setBadges] = useState({});
  const [visit, setVisit] = useState(0); // bumped on each tab press, so the page reloads
  const [theme, setTheme] = useState(() =>
    localStorage.theme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  );

  useEffect(() => {
    localStorage.token
      ? early('/me')
          .then(setMe)
          .catch((e) => {
            delete localStorage.token;
            if (e.banned) sessionStorage.signedOut = e.message; // shown on the login page
          })
          .finally(() => setReady(true))
      : setReady(true);
  }, []);

  // keep the icon counts fresh while the app is open
  useEffect(() => {
    if (!me) return;
    const t = setInterval(() => {
      api('/badges').then(setBadges).catch(() => {});
      api('/notifications')
        .then((n) => setUnread(n.filter((x) => !x.read).length))
        .catch(() => {});
    }, 60000); // backup only: live updates arrive through the socket
    return () => clearInterval(t);
  }, [me]);

  // opening a section marks it as seen
  useEffect(() => {
    if (!me) return;
    const section = view.t === 'event' ? 'events' : view.t;
    const marked = ['feed', 'events', 'lost', 'help'].includes(section)
      ? api('/badges/' + section, 'POST').catch(() => {})
      : Promise.resolve();
    marked.then(() => api('/badges')).then(setBadges).catch(() => {});
  }, [me, view.t, visit]);

  useEffect(() => {
    if (!me) return;
    if (view.t === 'notes') return; // the notifications page reports the count
    api('/notifications')
      .then((n) => setUnread(n.filter((x) => !x.read).length))
      .catch(() => {});
  }, [me, view.t]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // the phone status bar and installed-app title bar follow the chosen theme
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.removeAttribute('media');
      m.content = theme === 'dark' ? '#1c1c1e' : '#f9f9fb';
    });
    document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute('content', theme === 'dark' ? 'black' : 'default');
    localStorage.theme = theme;
  }, [theme]);

  // browser tab title for each page, with the unread notification count in front
  useEffect(() => {
    const names = {
      feed: 'Home',
      events: 'Events',
      event: 'Event',
      lost: 'Lost & Found',
      help: 'Academic Help',
      notes: 'Notifications',
      chat: 'Messages',
      post: 'Post',
      mod: me && me.role === 'admin' ? 'Admin panel' : 'Moderator panel'
    };
    const page = !ready
      ? ''
      : !me
        ? 'Log in'
        : view.t === 'profile'
          ? prof && prof.username === view.username
            ? prof.name
            : '@' + view.username
          : names[view.t] || '';
    const count = me && unread > 0 ? `(${unread > 99 ? '99+' : unread}) ` : '';
    document.title = count + (page ? page + ' · UniConnect' : 'UniConnect');
  }, [ready, me, view, prof, unread]);

  // Links from push notifications: /?chat=<id>, /?go=notes, /?call=<id>[&answer=1].
  // They arrive in the address when the app opens, or as a message from the
  // service worker when the app was already open.
  useEffect(() => {
    if (!me) return undefined;
    syncPush();
    const route = (href) => {
      const q = new URL(href, window.location.origin).searchParams;
      if (q.get('chat')) {
        sessionStorage.chatNow = q.get('chat');
        window.dispatchEvent(new Event('open-chat'));
        window.dispatchEvent(new CustomEvent('chat:pick', { detail: q.get('chat') }));
      } else if (q.get('go') === 'notes') setView({ t: 'notes' });
      if (q.get('call')) window.dispatchEvent(new CustomEvent('call:open', { detail: { id: q.get('call'), answer: q.get('answer') === '1' } }));
    };
    if (window.location.search) {
      route(window.location.href);
      window.history.replaceState(null, '', window.location.pathname);
    }
    const fromWorker = (e) => e.data && e.data.type === 'open' && route(e.data.url);
    navigator.serviceWorker?.addEventListener('message', fromWorker);
    return () => navigator.serviceWorker?.removeEventListener('message', fromWorker);
  }, [me]);

  // a post shared in Messages was tapped: open it, and "Back" returns to where you were
  useEffect(() => {
    const h = (e) => setView((v) => ({ t: 'post', id: e.detail, from: v.t === 'post' ? v.from : v }));
    window.addEventListener('post:open', h);
    return () => window.removeEventListener('post:open', h);
  }, []);

  useEffect(() => {
    if (!me) return undefined;
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
    const t = setTimeout(() => idle(preloadPages), 2500);
    return () => clearTimeout(t);
  }, [me]);

  // installed app: offer notifications once, a few seconds after opening
  const [askPush, setAskPush] = useState(false);
  useEffect(() => {
    if (!me || localStorage.pushAsked || !installed()) return undefined;
    const t = setTimeout(() => setAskPush(true), 3000);
    return () => clearTimeout(t);
  }, [me]);

  if (!ready) return <SkApp />;
  if (!me) return <Suspense fallback={<SkApp />}><Auth onAuth={setMe} /></Suspense>;

  const open = (username) => {
    setView({ t: 'profile', username });
    setMenu(false);
  };

  return (
    <>
      <Call />
      {askPush && <Suspense fallback={null}><PushToggle compact onDone={() => { localStorage.pushAsked = '1'; setAskPush(false); }} /></Suspense>}
      <LiveSync
        setMe={setMe}
        refresh={() => {
          api('/badges').then(setBadges).catch(() => {});
          api('/notifications').then((n) => setUnread(n.filter((x) => !x.read).length)).catch(() => {});
        }}
      />
      <Header
        me={me}
        theme={theme}
        setTheme={setTheme}
        view={view}
        setView={setView}
        setMenu={setMenu}
        menu={menu}
        unread={unread}
        badges={badges}
        onVisit={() => setVisit((v) => v + 1)}
        open={open}
      />
      <div className="grid" key={visit}>
        <Suspense fallback={<main><SkPosts n={2} /></main>}>
        {view.t === 'mod' && me.role !== 'student' ? (
          <Moderation me={me} open={open} />
        ) : view.t === 'feed' ? (
          <Feed me={me} open={open} go={(to) => setView(typeof to === 'string' ? { t: to } : to)} />
        ) : view.t === 'notes' ? (
          <Notifications go={setView} onUnread={setUnread} setMe={setMe} open={open} />
        ) : view.t === 'lost' ? (
          <LostFound me={me} open={open} focus={view.focus} />
        ) : view.t === 'help' ? (
          <HelpPage key={view.focus || 'all'} me={me} open={open} focus={view.focus} />
        ) : (
          <>
            <aside className="left">
              <SearchBar open={open} />
              {view.t === 'profile' && (prof ? <About u={prof} /> : prof === null && <SkAbout />)}
            </aside>
            <main>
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
          {view.t === 'post' && (
            <SinglePost key={view.id} id={view.id} me={me} open={open} from={view.from && view.from.t} back={() => setView(view.from || { t: 'notes' })} />
          )}
              {view.t === 'chat' && (
                <div className="ch-panel ch-page">
                  <Chat me={me} open={open} />
                </div>
              )}
            </main>
          </>
        )}
        </Suspense>
      </div>
    </>
  );
}