import { describe, test, expect, vi } from 'vitest';
import {
  PHOTO_MAX, VIDEO_MAX, kindOf, photoType, isHeic, isAnimatedGif, fitQuality, planVideo, shrinkToFit,
  videoAction, maxVideoMinutes, MIN_VIDEO_BPS, audioBps, sizeText, preparePhoto, toDataUrl
} from './media';

const file = (name, type = '', size = 10) => new File([new Uint8Array(size)], name, { type });
const blob = (size) => ({ size });

describe('Photo and video limits', () => {
  test('photos 500 KB, videos 7 MB', () => {
    expect(PHOTO_MAX).toBe(500 * 1024);
    expect(VIDEO_MAX).toBe(7 * 1024 * 1024);
  });
});

describe('kindOf(): photo or video, by type or by name', () => {
  test('by the type the system gives', () => {
    expect(kindOf(file('a.bin', 'image/heic'))).toBe('image');
    expect(kindOf(file('a.bin', 'video/quicktime'))).toBe('video');
  });

  test('by the name when there is no type (HEIC, MKV, AVI on Windows)', () => {
    expect(kindOf(file('IMG_0001.HEIC'))).toBe('image');
    expect(kindOf(file('scan.tiff'))).toBe('image');
    expect(kindOf(file('clip.mkv'))).toBe('video');
    expect(kindOf(file('old.AVI'))).toBe('video');
    expect(kindOf(file('trip.mts'))).toBe('video');
  });

  test('other files are neither', () => {
    expect(kindOf(file('notes.pdf', 'application/pdf'))).toBeNull();
    expect(kindOf(file('readme'))).toBeNull();
  });
});

describe('photoType() and isHeic()', () => {
  test('uses the given type, else guesses from the name', () => {
    expect(photoType(file('a.jpg', 'image/png'))).toBe('image/png');
    expect(photoType(file('a.JPEG'))).toBe('image/jpeg');
    expect(photoType(file('a.avif'))).toBe('image/avif');
    expect(photoType(file('a.xyz'))).toBe('');
  });

  test('HEIC and HEIF from iPhones are recognised', () => {
    expect(isHeic(file('IMG_1.HEIC'))).toBe(true);
    expect(isHeic(file('x', 'image/heif'))).toBe(true);
    expect(isHeic(file('x.jpg', 'image/jpeg'))).toBe(false);
  });
});

describe('isAnimatedGif()', () => {
  const frame = [0x21, 0xf9, 0x04, 0, 0, 0, 0, 0x00, 0x2c, 1, 2, 3];
  test('two pictures = moving', () => {
    expect(isAnimatedGif(new Uint8Array([...'GIF89a'].map((c) => c.charCodeAt(0)).concat(frame, frame)))).toBe(true);
  });
  test('one picture = still', () => {
    expect(isAnimatedGif(new Uint8Array(frame))).toBe(false);
    expect(isAnimatedGif(new Uint8Array(0))).toBe(false);
  });
});

describe('fitQuality(): the best quality that still fits', () => {
  // a fake encoder: size grows with quality
  const encoder = (k) => vi.fn(async (q) => blob(Math.round(q * k)));

  test('keeps the top quality when it already fits', async () => {
    const enc = encoder(100);
    const r = await fitQuality(enc, 1000);
    expect(r).toMatchObject({ quality: 0.92, fits: true });
    expect(enc).toHaveBeenCalledTimes(1);
  });

  test('finds a quality whose result is just under the limit', async () => {
    const r = await fitQuality(encoder(1_000_000), 500_000);
    expect(r.fits).toBe(true);
    expect(r.blob.size).toBeLessThanOrEqual(500_000);
    expect(r.quality).toBeGreaterThan(0.45); // close to the best possible 0.5
  });

  test('says when even the lowest quality is too big', async () => {
    const r = await fitQuality(encoder(100_000_000), 500_000);
    expect(r).toMatchObject({ fits: false, quality: 0.02 });
  });
});

describe('planVideo(): bits per second that fit in 7 MB', () => {
  const bytes = (p, s) => ((p.video + p.audio) * s) / 8;

  test('a 1 minute video fits with room to spare', () => {
    const p = planVideo(60);
    expect(p.audio).toBe(96_000);
    expect(bytes(p, 60)).toBeLessThan(VIDEO_MAX);
    expect(bytes(p, 60)).toBeGreaterThan(VIDEO_MAX * 0.9);
  });

  test('longer videos give less to the sound', () => {
    expect(audioBps(60)).toBe(96_000);
    expect(audioBps(200)).toBe(64_000);
    expect(audioBps(400)).toBe(32_000);
    expect(planVideo(400).audio).toBe(32_000);
  });

  test('no sound: all bits go to the picture', () => {
    expect(planVideo(60, { hasAudio: false })).toMatchObject({ audio: 0 });
  });

  test('a short clip is capped at 16 Mbps', () => {
    expect(planVideo(2).video).toBe(16_000_000);
  });

  test('too long to look watchable: null', () => {
    expect(planVideo(60 * 60)).toBeNull();
    expect(planVideo(maxVideoMinutes() * 60)).not.toBeNull();
  });

  test('a small file is not blown up to 7 MB when it is converted', () => {
    const p = planVideo(8, { sourceBytes: 1_000_000 });
    expect(bytes(p, 8)).toBeLessThan(1_000_000 * 1.4);
  });

  test('maxVideoMinutes() matches the smallest allowed bitrate', () => {
    expect(maxVideoMinutes()).toBe(6);
    expect(MIN_VIDEO_BPS).toBe(100_000);
  });
});

describe('shrinkToFit(): encode again with less if the result is too big', () => {
  test('first try fits', async () => {
    const enc = vi.fn(async () => blob(5_000_000));
    const r = await shrinkToFit(enc, { video: 1_000_000, audio: 96_000 });
    expect(enc).toHaveBeenCalledTimes(1);
    expect(r.blob.size).toBe(5_000_000);
  });

  test('a little too big: tries again with a lower bitrate', async () => {
    const enc = vi.fn(async (p) => blob(p.video > 900_000 ? VIDEO_MAX + 300_000 : 6_000_000));
    const r = await shrinkToFit(enc, { video: 1_000_000, audio: 96_000 });
    expect(enc).toHaveBeenCalledTimes(2);
    expect(r.plan.video).toBeLessThan(1_000_000);
  });

  test('far too big: the encoder ignores the bitrate, so it stops at once', async () => {
    const enc = vi.fn(async () => blob(VIDEO_MAX * 3));
    await expect(shrinkToFit(enc, { video: 1_000_000, audio: 96_000 })).rejects.toMatchObject({ ignored: true });
    expect(enc).toHaveBeenCalledTimes(1);
  });

  test('gives up after the allowed number of tries', async () => {
    const enc = vi.fn(async () => blob(VIDEO_MAX + 100_000));
    await expect(shrinkToFit(enc, { video: 5_000_000, audio: 96_000 }, VIDEO_MAX, 2)).rejects.toThrow(/small enough/);
    expect(enc).toHaveBeenCalledTimes(2);
  });
});

describe('videoAction(): keep, repackage or re-encode', () => {
  const MB = 1024 * 1024;
  test('a small MP4 or WebM that plays everywhere is kept as it is', () => {
    expect(videoAction({ size: 3 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac' })).toBe('keep');
    expect(videoAction({ size: 3 * MB, container: 'webm', codec: 'vp9', audioCodec: 'opus' })).toBe('keep');
  });

  test('a small MOV or MKV with normal video is only repackaged (no quality change)', () => {
    expect(videoAction({ size: 3 * MB, container: 'mov', codec: 'avc', audioCodec: 'aac' })).toBe('remux');
    expect(videoAction({ size: 3 * MB, container: 'mkv', codec: 'vp9', audioCodec: 'opus' })).toBe('remux');
  });

  test('over 7 MB, or HEVC (iPhone) that many browsers cannot play: re-encoded', () => {
    expect(videoAction({ size: 8 * MB, container: 'mp4', codec: 'avc', audioCodec: 'aac' })).toBe('transcode');
    expect(videoAction({ size: 2 * MB, container: 'mov', codec: 'hevc', audioCodec: 'aac' })).toBe('transcode');
    expect(videoAction({ size: 2 * MB, container: 'mp4', codec: 'avc', audioCodec: 'pcm-s16' })).toBe('transcode');
  });
});

describe('sizeText()', () => {
  test('bytes, KB and MB', () => {
    expect(sizeText(500)).toBe('500 B');
    expect(sizeText(480 * 1024)).toBe('480 KB');
    expect(sizeText(6.6 * 1024 * 1024)).toBe('6.6 MB');
  });
});

describe('preparePhoto()', () => {
  test('a small photo in a normal format is uploaded untouched', async () => {
    const f = file('cat.png', 'image/png', 1000);
    const r = await preparePhoto(f);
    expect(r).toMatchObject({ kept: true, type: 'image/png', before: 1000 });
    expect(r.blob).toBe(f);
  });

  test('a file with no type gets its type from the name', async () => {
    const r = await preparePhoto(file('pic.webp', '', 1000));
    expect(r.blob.type).toBe('image/webp');
  });

  test('a big moving GIF in a post becomes a video', async () => {
    const frame = [0x21, 0xf9, 0x04, 0, 0, 0, 0, 0x00, 0x2c, 1, 2, 3];
    const bytes = new Uint8Array(PHOTO_MAX + 100);
    bytes.set([...frame, ...frame], 20);
    const gif = new File([bytes], 'fun.gif', { type: 'image/gif' });
    expect(await preparePhoto(gif)).toEqual({ toVideo: true });
  });
});

test('toDataUrl() reads a file as a data URL', async () => {
  expect(await toDataUrl(new Blob(['hi'], { type: 'text/plain' }))).toBe('data:text/plain;base64,aGk=');
});
