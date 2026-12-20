import { describe, test, expect } from 'vitest';
import { api, list } from './api';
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
