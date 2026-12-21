import { useSyncExternalStore } from 'react';

// Installing UniConnect as an app (PWA). Shared by the account menu and the "Install UniConnect" card.
export const APP_VERSION = __APP_VERSION__; // "version" in client/package.json, filled in by vite.config.js

const standalone = () => !!window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

// Which "how to install" steps to show when the browser has no install dialog of its own
export function platform(ua = navigator.userAgent, touch = navigator.maxTouchPoints || 0) {
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && touch > 1)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  if (/macintosh/i.test(ua) && /version\/[\d.]+ safari/i.test(ua)) return 'mac-safari';
  if (/chrome|edg\//i.test(ua)) return 'desktop';
  return 'other'; // desktop Firefox and others cannot install web apps
}

let evt = null; // the saved beforeinstallprompt event: the app can be installed right now
let related = false; // the browser says the app is on this device
let state = { installed: false, canPrompt: false, help: false };
const subs = new Set();

function update(help = state.help) {
  const installed = standalone() || related || (!evt && !!localStorage.appInstalled);
  state = { installed, canPrompt: !!evt, help: help && !installed };
  subs.forEach((f) => f());
}

// Chrome and Edge can say if the app is installed, even from a normal browser tab
async function askBrowser() {
  try {
    related = (await navigator.getInstalledRelatedApps?.() || []).length > 0;
  } catch {
    related = false;
  }
  update();
}

// Runs once at start-up, before React: the browser sends beforeinstallprompt only once, and early
export function trackInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep it for our own buttons
    evt = e;
    localStorage.removeItem('appInstalled'); // it can be installed, so it was removed from this device
    update();
    askBrowser();
  });
  window.addEventListener('appinstalled', () => {
    evt = null;
    localStorage.setItem('appInstalled', '1');
    update();
  });
  if (standalone()) localStorage.setItem('appInstalled', '1');
  update();
  askBrowser();
}

export const showInstallHelp = (on) => update(on);

// Opens the browser's install dialog, or our own steps when there is none. Resolves to true if accepted.
export async function installApp() {
  if (!evt) {
    showInstallHelp(true);
    return false;
  }
  const e = evt;
  evt = null; // each event can be used only once
  update();
  try {
    e.prompt();
    return (await e.userChoice).outcome === 'accepted'; // appinstalled follows when it is done
  } catch {
    return false;
  }
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useInstall = () => useSyncExternalStore(subscribe, () => state);
