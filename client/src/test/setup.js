// Runs before every client test file.
import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// Make sure localStorage and sessionStorage always work, whatever Node version runs the tests
const memoryStorage = () => {
  let data = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    clear: () => { data = {}; },
    key: (i) => Object.keys(data)[i] ?? null,
    get length() { return Object.keys(data).length; }
  };
};
for (const name of ['localStorage', 'sessionStorage']) {
  let works = false;
  try { works = !!globalThis[name] && typeof globalThis[name].clear === 'function'; } catch { /* not available */ }
  if (!works) {
    const store = memoryStorage();
    // the app reads and writes it like an object (localStorage.token), so keep keys as properties too
    const proxy = new Proxy(store, {
      get: (t, k) => (k in t ? t[k] : t.getItem(k) ?? undefined),
      set: (t, k, v) => { t.setItem(k, v); return true; },
      deleteProperty: (t, k) => { t.removeItem(k); return true; }
    });
    Object.defineProperty(globalThis, name, { value: proxy, configurable: true, writable: true });
  }
}

afterEach(() => {
  cleanup(); // remove what the last test rendered
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

// jsdom has no <dialog> pop-up support yet: add the two methods the app uses
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event('close')); };
}
