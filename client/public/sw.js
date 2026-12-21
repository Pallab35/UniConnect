// UniConnect service worker: makes the app installable and opens fast.
// Pages: network first (fresh app). If the server is slow (asleep on the free plan, or a weak
// signal) the cached copy is shown after 3 seconds instead, and offline too.
// Built files (/assets/*, icons): cache first (their names change on every build).
// API calls, photos from the API and live updates always go to the network.
const CACHE = 'uniconnect-v3';
const SHELL = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/socket.io') || url.pathname.startsWith('/uploads')) return;

  if (req.mode === 'navigate') {
    const net = fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('/', copy));
      }
      return res;
    });
    const slow = new Promise((ok) => setTimeout(ok, 3000)).then(() => caches.match('/'));
    e.respondWith(
      Promise.race([net.catch(() => caches.match('/')), slow.then((hit) => hit || net)])
        .then((res) => res || net)
        .catch(() => caches.match('/'))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest)$/.test(url.pathname))) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
    )
  );
});

// ---------- Push notifications (sent by server/src/utils/push.js) ----------
// kind: 'chat' | 'notice' | 'call' (incoming call, rings) | 'missed'
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const call = d.kind === 'call';
  const opts = {
    body: d.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag, // a newer message in the same chat alerts again
    data: { url: d.url || '/', call: d.call, key: d.key, kind: d.kind },
    timestamp: Date.now(),
  };
  if (call) {
    // stays on screen until answered or declined; buttons work on Android and desktop
    opts.requireInteraction = true;
    opts.vibrate = [500, 250, 500, 250, 500, 250, 500];
    opts.actions = [
      { action: 'answer', title: d.video ? 'Answer video' : 'Answer' },
      { action: 'decline', title: 'Decline' },
    ];
  } else {
    opts.vibrate = [120, 60, 120];
  }
  e.waitUntil(self.registration.showNotification(d.title || 'UniConnect', opts));
});

self.addEventListener('notificationclick', (e) => {
  const n = e.notification;
  const d = n.data || {};
  n.close();
  if (e.action === 'decline' && d.call) {
    e.waitUntil(fetch(`/api/calls/${d.call}/decline`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: d.key }),
    }).catch(() => {}));
    return;
  }
  const url = d.call && e.action === 'answer' ? `${d.url}&answer=1` : d.url || '/';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = all.find((c) => new URL(c.url).origin === location.origin);
    if (open) {
      // the app is already open: bring it to the front and tell it what to show
      open.postMessage({ type: 'open', url });
      return open.focus().catch(() => {});
    }
    return self.clients.openWindow(url);
  })());
});
