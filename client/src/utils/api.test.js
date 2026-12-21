import { describe, test, expect } from 'vitest';
import { api, early, list } from './api';
import { mockApi } from '../test/fetch';

describe('api() helper', () => {
  test('calls /api with the login token and returns the JSON', async () => {
    localStorage.token = 'abc';
    const fetch = mockApi(() => ({ body: { ok: true } }));
    expect(await api('/posts/feed')).toEqual({ ok: true });
    const [url, opts] = fetch.mock.calls[0];
    expect(url).toBe('/api/posts/feed');
    expect(opts.method).toBe('GET');
    expect(opts.headers.Authorization).toBe('Bearer abc');
  });

  test('sends a JSON body for POST requests', async () => {
    const fetch = mockApi(() => ({}));
    await api('/posts', 'POST', { text: 'hi' });
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{"text":"hi"}' });
  });

  test('throws the server\'s error message when the request fails', async () => {
    mockApi(() => ({ status: 401, body: { error: 'Please log in' } }));
    await expect(api('/me')).rejects.toThrow('Please log in');
  });

  test('a suspended account or a login that no longer works is signed out', async () => {
    localStorage.token = 'abc';
    mockApi(() => ({ status: 403, body: { error: 'Your account has been suspended.', banned: true } }));
    await expect(api('/posts/feed')).rejects.toMatchObject({ banned: true, status: 403 });
    expect(localStorage.token).toBeUndefined();
    expect(sessionStorage.signedOut).toBe('Your account has been suspended.');
    delete sessionStorage.signedOut;

    localStorage.token = 'abc';
    mockApi(() => ({ status: 401, body: { error: 'Please log in' } }));
    await expect(api('/chat')).rejects.toThrow('Please log in');
    expect(localStorage.token).toBeUndefined();
  });

  test('a wrong password on the login page keeps you where you are', async () => {
    localStorage.token = 'abc';
    mockApi(() => ({ status: 401, body: { error: 'Wrong email/username or password' } }));
    await expect(api('/auth/login', 'POST', {})).rejects.toThrow('Wrong email');
    expect(localStorage.token).toBe('abc');
  });

  test('throws a general message when the server gives no reason', async () => {
    mockApi(() => ({ status: 500 }));
    await expect(api('/me')).rejects.toThrow('Something went wrong');
  });
});

describe('list() helper', () => {
  test('turns "React, Node,, " into a clean list', () => {
    expect(list('React, Node,, ')).toEqual(['React', 'Node']);
    expect(list('')).toEqual([]);
    expect(list(undefined)).toEqual([]);
  });
});

describe('early() helper', () => {
  const answer = (ok, body) => Promise.resolve({ ok, json: async () => body });

  test('uses the answer index.html already started loading', async () => {
    const fetch = mockApi(() => ({ body: 'from network' }));
    window.__early = { '/me': { at: Date.now(), res: answer(true, { name: 'Ana' }) } };
    expect(await early('/me')).toEqual({ name: 'Ana' });
    expect(fetch).not.toHaveBeenCalled();
    expect(window.__early['/me']).toBeUndefined(); // used once only
  });

  test('asks again when the early answer failed or is old', async () => {
    const fetch = mockApi(() => ({ body: { fresh: true } }));
    window.__early = { '/me': { at: Date.now(), res: answer(false, {}) }, '/posts/feed': { at: Date.now() - 60000, res: answer(true, []) } };
    expect(await early('/me')).toEqual({ fresh: true });
    expect(await early('/posts/feed')).toEqual({ fresh: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('works like api() when nothing was started', async () => {
    delete window.__early;
    mockApi(() => ({ body: [1, 2] }));
    expect(await early('/posts/feed')).toEqual([1, 2]);
  });
});
