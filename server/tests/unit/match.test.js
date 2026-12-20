// Tests for the Lost & Found matcher (src/utils/match.js).
const { score, MIN_MATCH } = require('../../src/utils/match');

const lost = {
  type: 'lost',
  category: 'Electronics',
  title: 'Black Samsung phone',
  description: 'Samsung Galaxy with a cracked screen',
  location: 'Library second floor',
  date: '2026-12-10'
};

describe('Lost & Found: automatic matching', () => {
  describe('score()', () => {
    test('two reports of the same type never match', () => {
      expect(score(lost, { ...lost })).toBe(0);
    });

    test('a matching "found" report scores above MIN_MATCH', () => {
      const found = { ...lost, type: 'found', title: 'Found Samsung phone', date: '2026-12-11' };
      expect(score(lost, found)).toBeGreaterThanOrEqual(MIN_MATCH);
    });

    test('order of the two reports does not matter', () => {
      const found = { ...lost, type: 'found', date: '2026-12-11' };
      expect(score(lost, found)).toBe(score(found, lost));
    });

    test('an item found days before it was lost scores 0', () => {
      const found = { ...lost, type: 'found', date: '2026-12-01' };
      expect(score(lost, found)).toBe(0);
    });

    test('unrelated items score below MIN_MATCH', () => {
      const found = { type: 'found', category: 'Books', title: 'Calculus textbook', description: 'Blue cover', location: 'Cafeteria', date: '2026-12-11' };
      expect(score(lost, found)).toBeLessThan(MIN_MATCH);
    });

    test('score is never above 99', () => {
      const found = { ...lost, type: 'found', date: '2026-12-10' };
      expect(score(lost, found)).toBeLessThanOrEqual(99);
    });
  });
});
