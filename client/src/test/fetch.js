// A fake fetch() for tests: answers each API call with the reply you give it.
import { vi } from 'vitest';

export const mockApi = (handler) => {
  const fetch = vi.fn(async (url, opts = {}) => {
    const path = url.replace(/^\/api/, '');
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    const r = (await handler(path, opts.method || 'GET', body)) ?? {};
    const status = r.status || 200;
    return { ok: status < 400, status, json: async () => r.body ?? {} };
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
