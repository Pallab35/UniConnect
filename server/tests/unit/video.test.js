// Tests for the video helpers (src/utils/video.js) that need no database.
const { looksLike, parseRange, oid, VIDEO_MAX } = require('../../src/utils/video');

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(20)]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(20)]);

describe('Video helpers', () => {
  test('the size limit is 7 MB', () => {
    expect(VIDEO_MAX).toBe(7 * 1024 * 1024);
  });

  describe('looksLike(): checks the first bytes of the file', () => {
    test('accepts a real MP4 and a real WebM start', () => {
      expect(looksLike(MP4, 'video/mp4')).toBe(true);
      expect(looksLike(WEBM, 'video/webm')).toBe(true);
    });

    test('refuses a file that does not match its type', () => {
      expect(looksLike(WEBM, 'video/mp4')).toBe(false);
      expect(looksLike(MP4, 'video/webm')).toBe(false);
      expect(looksLike(Buffer.from('<html>not a video</html>'), 'video/mp4')).toBe(false);
      expect(looksLike(MP4, 'video/avi')).toBe(false);
    });

    test('refuses tiny or missing data', () => {
      expect(looksLike(Buffer.from('ftyp'), 'video/mp4')).toBe(false);
      expect(looksLike(undefined, 'video/mp4')).toBe(false);
      expect(looksLike('ftypisom1234', 'video/mp4')).toBe(false);
    });
  });

  describe('parseRange(): HTTP Range header for playing and seeking', () => {
    test('a start and an end (both included)', () => {
      expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
    });

    test('from a byte to the end', () => {
      expect(parseRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 });
    });

    test('the last N bytes', () => {
      expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
      expect(parseRange('bytes=-5000', 1000)).toEqual({ start: 0, end: 999 });
    });

    test('an end past the file is cut to the file size', () => {
      expect(parseRange('bytes=500-99999', 1000)).toEqual({ start: 500, end: 999 });
    });

    test('ranges that cannot be served', () => {
      expect(parseRange('bytes=1000-', 1000)).toBeNull();
      expect(parseRange('bytes=50-10', 1000)).toBeNull();
      expect(parseRange('bytes=-0', 1000)).toBeNull();
      expect(parseRange('bytes=-', 1000)).toBeNull();
      expect(parseRange('items=0-5', 1000)).toBeNull();
      expect(parseRange('', 1000)).toBeNull();
    });
  });

  test('oid() only accepts real ids', () => {
    expect(String(oid('507f1f77bcf86cd799439011'))).toBe('507f1f77bcf86cd799439011');
    expect(oid('nope')).toBeNull();
    expect(oid(undefined)).toBeNull();
  });
});
