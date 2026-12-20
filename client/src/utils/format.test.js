import { describe, test, expect } from 'vitest';
import { ago, when } from './format';

const minutesAgo = (m) => new Date(Date.now() - m * 60000);

describe('ago() short time labels', () => {
  test.each([
    [0, 'now'],
    [5, '5m'],
    [90, '1h'],
    [60 * 30, '1d']
  ])('%i minutes ago shows "%s"', (m, label) => {
    expect(ago(minutesAgo(m))).toBe(label);
  });
});

describe('when() event dates', () => {
  test('shows weekday, month, day and time', () => {
    const text = when('2026-12-24T15:30:00');
    expect(text).toMatch(/Thu/);
    expect(text).toMatch(/Dec/);
    expect(text).toMatch(/24/);
    expect(text).toMatch(/30/);
  });
});
