// Tests for small helpers (src/utils/helpers.js).
const { pic, rxEsc, shownTo, noHiddenOriginals } = require('../../src/utils/helpers');

describe('Helpers: photos, search and hidden posts', () => {
  describe('pic(): photo upload check', () => {
    test('accepts a small PNG data URL', () => {
      const r = pic('data:image/png;base64,' + Buffer.from('fake image').toString('base64'));
      expect(r.type).toBe('image/png');
      expect(r.buf.toString()).toBe('fake image');
    });

    test('rejects other file types', () => {
      expect(pic('data:image/bmp;base64,AAAA')).toBeNull();
      expect(pic('data:text/html;base64,AAAA')).toBeNull();
    });

    test('rejects empty or missing input', () => {
      expect(pic('')).toBeNull();
      expect(pic(undefined)).toBeNull();
    });

    test('rejects photos over 1.5 MB', () => {
      const big = Buffer.alloc(2 * 1024 * 1024).toString('base64');
      expect(pic('data:image/jpeg;base64,' + big)).toBeNull();
    });
  });

  describe('rxEsc(): search escaping', () => {
    test('escapes regex characters so a search for "c++" works', () => {
      expect(new RegExp(rxEsc('c++')).test('I love c++')).toBe(true);
      expect(rxEsc('a.b*c')).toBe('a\\.b\\*c');
    });
  });

  describe('Hidden posts', () => {
    test('shownTo() lets the author still see their own post held for review', () => {
      expect(shownTo('u1')).toEqual({ $or: [{ flagged: { $ne: true } }, { author: 'u1', reviewed: { $ne: true } }] });
    });

    test('noHiddenOriginals() drops reposts of removed posts', () => {
      const posts = [{ _id: 1 }, { _id: 2, repostOf: { flagged: true } }, { _id: 3, repostOf: { flagged: false } }];
      expect(noHiddenOriginals(posts).map((p) => p._id)).toEqual([1, 3]);
    });
  });
});
