import { useEffect, useState } from 'react';

// "Install UniConnect" card.
// Android and desktop Chrome/Edge: uses the browser's own install dialog.
// iPhone/iPad Safari: there is no install dialog, so it shows how to use Share > Add to Home Screen.
// Hidden when already installed, and for 7 days after "Not now".
const SNOOZE = 7 * 24 * 3600 * 1000;
const installed = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const snoozed = () => Number(localStorage.installSnooze || 0) > Date.now();
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function InstallPrompt() {
  const [evt, setEvt] = useState(null); // the saved beforeinstallprompt event
  const [ios, setIos] = useState(false);

  useEffect(() => {
    if (installed() || snoozed()) return undefined;
    const save = (e) => {
      e.preventDefault(); // keep it for our own button
      setEvt(e);
    };
    const done = () => {
      setEvt(null);
      setIos(false);
    };
    window.addEventListener('beforeinstallprompt', save);
    window.addEventListener('appinstalled', done);
    // iOS: show the hint a moment after the page opens
    const t = isIos() ? setTimeout(() => setIos(true), 1500) : null;
    return () => {
      window.removeEventListener('beforeinstallprompt', save);
      window.removeEventListener('appinstalled', done);
      clearTimeout(t);
    };
  }, []);

  const later = () => {
    localStorage.installSnooze = Date.now() + SNOOZE;
    setEvt(null);
    setIos(false);
  };

  const install = async () => {
    if (!evt) return;
    evt.prompt();
    const { outcome } = await evt.userChoice.catch(() => ({}));
    if (outcome !== 'accepted') localStorage.installSnooze = Date.now() + SNOOZE;
    setEvt(null);
  };

  if (!evt && !ios) return null;
  return (
    <div className="pwa-card" role="dialog" aria-label="Install UniConnect">
      <img src="/icon-192.png" alt="" width="48" height="48" />
      <div className="pwa-text">
        <b>Install UniConnect</b>
        {ios ? (
          <span>
            Tap <span className="pwa-share" aria-label="Share">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
            </span> Share, then <b>Add to Home Screen</b>.
          </span>
        ) : (
          <span>Open it from your home screen like an app, full screen and faster.</span>
        )}
      </div>
      <div className="pwa-btns">
        {!ios && <button className="primary" onClick={install}>Install</button>}
        <button className="link" onClick={later}>{ios ? 'Got it' : 'Not now'}</button>
      </div>
    </div>
  );
}
