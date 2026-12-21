import { describe, test, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import pkg from '../../../package.json';

// each test starts like a fresh page load
let mod, removeListeners;
async function open({ standalone = false, related } = {}) {
  removeListeners?.();
  const added = [];
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, o) => {
    if (/install/.test(type)) added.push([type, fn]);
    add(type, fn, o);
  });
  removeListeners = () => added.forEach(([type, fn]) => window.removeEventListener(type, fn));
  vi.stubGlobal('matchMedia', () => ({ matches: standalone }));
  navigator.getInstalledRelatedApps = related && (async () => related);
  vi.resetModules();
  mod = await import('../../utils/install');
  const { InstallItem } = await import('./InstallItem');
  const { InstallPrompt } = await import('./InstallPrompt');
  mod.trackInstall();
  const onPick = vi.fn();
  render(<><InstallItem onPick={onPick} /><InstallPrompt /></>);
  await act(async () => {});
  return onPick;
}
const offer = async (outcome) => {
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(), userChoice: Promise.resolve({ outcome }) });
  await act(async () => { window.dispatchEvent(e); });
  return e;
};
const download = () => screen.queryByRole('button', { name: 'Download app' }) || screen.queryByRole('menuitem', { name: 'Download app' });
const version = () => screen.queryByText(`Version ${pkg.version}`);

describe('Download app in the account menu', () => {
  beforeEach(() => localStorage.clear());

  test('opens the browser install dialog and shows the version after installing', async () => {
    const onPick = await open();
    const e = await offer('accepted');
    await userEvent.click(download());
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalled();
    await act(async () => { window.dispatchEvent(new Event('appinstalled')); });
    expect(version()).toBeInTheDocument();
    expect(download()).toBeNull();
  });

  test('stays in the menu when the install dialog is cancelled', async () => {
    await open();
    await offer('dismissed');
    await userEvent.click(download());
    expect(download()).toBeInTheDocument();
    expect(version()).toBeNull();
  });

  test('still works after "Not now" on the card', async () => {
    localStorage.installSnooze = Date.now() + 1e6;
    await open();
    const e = await offer('accepted');
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(download());
    expect(e.prompt).toHaveBeenCalled();
  });

  test('shows the steps when the browser has no install dialog', async () => {
    await open();
    await userEvent.click(download());
    expect(screen.getByRole('dialog', { name: 'Install UniConnect' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('inside the installed app it shows the version', async () => {
    await open({ standalone: true });
    expect(version()).toBeInTheDocument();
    expect(download()).toBeNull();
  });

  test('a browser tab also knows when the app is installed', async () => {
    await open({ related: [{ platform: 'webapp' }] });
    await waitFor(() => expect(version()).toBeInTheDocument());
  });

  test('comes back after the app is removed from the device', async () => {
    localStorage.setItem('appInstalled', '1');
    await open({ related: [] });
    expect(version()).toBeInTheDocument();
    await offer('dismissed');
    expect(download()).toBeInTheDocument();
  });

  test('picks the right steps for each device', async () => {
    await open();
    const { platform } = mod;
    expect(platform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1')).toBe('ios');
    expect(platform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15', 5)).toBe('ios');
    expect(platform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15', 0)).toBe('mac-safari');
    expect(platform('Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0.0.0 Mobile Safari/537.36')).toBe('android');
    expect(platform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0 Safari/537.36')).toBe('desktop');
    expect(platform('Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0')).toBe('other');
  });
});
