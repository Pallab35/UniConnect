import { describe, test, expect } from 'vitest';
import { parseInfo, timeDone } from './ffmpegWork';

// what ffmpeg prints about a file, as read by the converter for rare formats
const AVI = `Input #0, avi, from '/in1/old.avi':
  Duration: 00:01:05.50, start: 0.000000, bitrate: 3500 kb/s
  Stream #0:0: Video: mpeg4 (Simple Profile) (FMP4 / 0x34504D46), yuv420p, 640x480 [SAR 1:1 DAR 4:3], 3300 kb/s, 25 fps
  Stream #0:1: Audio: mp3 (U[0][0][0] / 0x0055), 44100 Hz, stereo, fltp, 128 kb/s`;

describe('parseInfo(): length, size and sound from ffmpeg', () => {
  test('reads an AVI with sound', () => {
    expect(parseInfo(AVI)).toEqual({ duration: 65.5, width: 640, height: 480, hasVideo: true, hasAudio: true });
  });

  test('a phone video filmed upright (rotated 90°) swaps width and height', () => {
    const t = `  Duration: 00:00:10.00, start: 0.0
  Stream #0:0[0x1](und): Video: hevc (Main) (hvc1 / 0x31637668), yuv420p(tv), 1920x1080, 9000 kb/s, 30 fps
      displaymatrix: rotation of -90.00 degrees`;
    expect(parseInfo(t)).toMatchObject({ width: 1080, height: 1920, hasAudio: false, duration: 10 });
  });

  test('a file without a picture', () => {
    expect(parseInfo('  Duration: 00:00:03.00\n  Stream #0:0: Audio: aac, 44100 Hz')).toMatchObject({ hasVideo: false, hasAudio: true });
  });
});

describe('timeDone(): progress from ffmpeg\'s own report', () => {
  test('reads the time already converted', () => {
    expect(timeDone('frame=  300 fps= 12 q=28.0 size=  1024kB time=00:01:02.50 bitrate=1342.2kbits/s speed=0.5x')).toBe(62.5);
  });
  test('other lines give nothing', () => {
    expect(timeDone('Stream mapping:')).toBeNull();
  });
});
