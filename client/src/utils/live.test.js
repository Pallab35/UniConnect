import { describe, test, expect, vi } from 'vitest';

vi.mock('../components/chat/socket', () => ({ getSocket: () => ({ on() {}, off() {} }) }));
const { activeText, activeShort } = await import('./live');

const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();

describe('"Active ..." status text in chat', () => {
  test('online people are "Active now"', () => {
    expect(activeText(true, minutesAgo(30))).toBe('Active now');
  });

  test.each([
    ['never', null, 'Offline'],
    ['seconds ago', 0, 'Active just now'],
    ['5 minutes ago', 5, 'Active 5m ago'],
    ['3 hours ago', 180, 'Active 3h ago'],
    ['3 days ago', 3 * 1440, 'Active 3d ago'],
    ['2 weeks ago', 14 * 1440, 'Active 2w ago'],
    ['3 months ago', 90 * 1440, 'Offline']
  ])('last active %s shows the right text', (_, m, text) => {
    expect(activeText(false, m === null ? null : minutesAgo(m))).toBe(text);
  });

  test('the small avatar badge uses short labels', () => {
    expect(activeShort(minutesAgo(5))).toBe('5m');
    expect(activeShort(minutesAgo(120))).toBe('2h');
    expect(activeShort(minutesAgo(2 * 1440))).toBe('2d');
    expect(activeShort(minutesAgo(30 * 1440))).toBe('');
    expect(activeShort(null)).toBe('');
  });
});
