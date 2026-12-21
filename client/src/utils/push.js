import { api } from './api';

// Push notifications for this device (works in the installed app and in desktop browsers).
// iPhone and iPad only allow them in the app added to the Home Screen (iOS 16.4 or newer).

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const installed = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const device = () => {
  const ua = navigator.userAgent;
  if (/iphone/i.test(ua)) return 'iPhone';
  if (/ipad/i.test(ua) || isIos()) return 'iPad';
  if (/android/i.test(ua)) return 'Android';
  if (/windows/i.test(ua)) return 'Windows';
  if (/mac/i.test(ua)) return 'Mac';
  return 'Browser';
};

// the service worker, or null if it is not running (dev server, very old browser)
const worker = () =>
  Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 4000))]);

const keyBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

// What the notifications switch should show:
// 'on' | 'off' | 'blocked' | 'ios-install' (iPhone in Safari, not added to Home Screen)
// | 'unsupported' | 'server-off' (no VAPID keys on the server)
export async function pushState() {
  if (isIos() && !installed()) return 'ios-install';
  if (!supported()) return 'unsupported';
  const { key } = await api('/push/key').catch(() => ({}));
  if (!key) return 'server-off';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await worker();
  if (!reg) return 'unsupported';
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

// Must be called from a tap or click (iPhone and Safari only ask then).
export async function enablePush() {
  const { key } = await api('/push/key');
  if (!key) throw new Error('Notifications are not set up on the server yet');
  const ok = await Notification.requestPermission();
  if (ok !== 'granted') throw new Error(ok === 'denied' ? 'Notifications are blocked for UniConnect in your settings' : 'Notifications were not allowed');
  const reg = await worker();
  if (!reg) throw new Error('Notifications work in the installed app');
  let sub = await reg.pushManager.getSubscription();
  // a subscription made with an old server key cannot be used any more
  if (sub && sub.options?.applicationServerKey) {
    const old = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (old !== key.replace(/=+$/, '')) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await api('/push/subscribe', 'POST', { subscription: sub.toJSON(), device: device() });
  return 'on';
}

export async function disablePush() {
  const reg = await worker();
  const sub = reg && (await reg.pushManager.getSubscription());
  if (sub) {
    await api('/push/unsubscribe', 'POST', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  return 'off';
}

// On every app start: if this device already allowed notifications, make sure the
// server knows it belongs to whoever is logged in now. Never asks for anything.
export async function syncPush() {
  try {
    if (!supported() || Notification.permission !== 'granted' || (isIos() && !installed())) return;
    await enablePush();
  } catch {}
}

// Log out: stop sending this person's notifications to this device
export async function forgetDevice() {
  try {
    if (!supported()) return;
    const reg = await navigator.serviceWorker.getRegistration(); // no waiting when there is none
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) await api('/push/unsubscribe', 'POST', { endpoint: sub.endpoint });
  } catch {}
}
