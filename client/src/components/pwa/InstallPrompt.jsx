import { useEffect, useState } from 'react';
import { useInstall, installApp, showInstallHelp, platform } from '../../utils/install';

// "Install UniConnect" card.
// Android and desktop Chrome/Edge: uses the browser's own install dialog.
// iPhone/iPad Safari: there is no install dialog, so it shows how to use Share > Add to Home Screen.
// Hidden when already installed, and for 7 days after "Not now".
// "Download app" in the account menu also opens it, with the steps for this browser.
const SNOOZE = 7 * 24 * 3600 * 1000;
const snooze = () => { localStorage.installSnooze = Date.now() + SNOOZE; };
const isSnoozed = () => Number(localStorage.installSnooze || 0) > Date.now();

const STEPS = {
  ios: (
    <span>
      Tap <span className="pwa-share" aria-label="Share">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v13M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
      </span> Share, then <b>Add to Home Screen</b>.
    </span>
  ),
  android: <span>Open the browser menu (⋮), then tap <b>Install app</b> or <b>Add to Home screen</b>.</span>,
  'mac-safari': <span>In the menu bar, choose <b>File</b>, then <b>Add to Dock</b>.</span>,
  desktop: <span>Click the install icon in the address bar, or look for <b>Install</b> in the browser menu.</span>,
  other: <span>This browser cannot install apps. Open UniConnect in <b>Chrome</b> or <b>Edge</b> to download it.</span>,
};

export function InstallPrompt() {
  const { installed, canPrompt, help } = useInstall();
  const [snoozed, setSnoozed] = useState(isSnoozed);
  const [iosHint, setIosHint] = useState(false);

  // iOS: show the hint a moment after the page opens
  useEffect(() => {
    if (platform() !== 'ios') return undefined;
    const t = setTimeout(() => setIosHint(true), 1500);
    return () => clearTimeout(t);
  }, []);

  const later = () => {
    snooze();
    setSnoozed(true);
    showInstallHelp(false);
  };

  const install = async () => {
    if (!(await installApp())) {
      snooze();
      setSnoozed(true);
    }
  };

  if (installed || !(help || (!snoozed && (canPrompt || iosHint)))) return null;
  return (
    <div className="pwa-card" role="dialog" aria-label="Install UniConnect">
      <img src="/icon-192.png" alt="" width="48" height="48" />
      <div className="pwa-text">
        <b>Install UniConnect</b>
        {canPrompt ? <span>Open it from your home screen like an app, full screen and faster.</span> : STEPS[platform()]}
      </div>
      <div className="pwa-btns">
        {canPrompt && <button className="primary" onClick={install}>Install</button>}
        <button className="link" onClick={later}>{canPrompt ? 'Not now' : 'Got it'}</button>
      </div>
    </div>
  );
}
