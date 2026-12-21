// Photos and videos are made small enough in the browser, before they are uploaded:
//   photos over 500 KB -> re-encoded at the SAME width and height until they are 500 KB or less
//   videos over 7 MB   -> re-encoded at the SAME width and height until they are 7 MB or less
// Formats a browser cannot show (HEIC, TIFF, MOV with HEVC, AVI, WMV...) are converted to
// formats every browser can show (WebP/JPEG photos, MP4 videos).
// The heavy video code (videoWork.js) and the converter for rare formats (ffmpegWork.js) are
// only downloaded the first time someone picks a file that needs them.

export const PHOTO_MAX = 500 * 1024; // 500 KB
export const VIDEO_MAX = 7 * 1024 * 1024; // 7 MB

// shown by every browser as they are, so a small one is uploaded untouched
export const WEB_PHOTOS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

const IMG_EXT = /\.(jpe?g|jfif|pjpeg|pjp|png|apng|webp|gif|avif|heic|heif|hif|bmp|dib|tiff?|ico|cur|svgz?|jxl|tga|ppm|pgm|pbm|pnm|pcx|qoi|jp2|j2k)$/i;
const VID_EXT = /\.(mp4|m4v|mov|qt|webm|mkv|avi|wmv|asf|flv|f4v|3gp|3g2|mpe?g|mpg|m2v|ts|mts|m2ts|ogv|vob|mxf|divx|xvid)$/i;
const MIME_BY_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', hif: 'image/heif', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', svg: 'image/svg+xml' };

// accept="" lists for the file pickers ("image/*" alone hides HEIC and some others on Windows)
export const PHOTO_ACCEPT = 'image/*,.heic,.heif,.hif,.avif,.webp,.jxl,.tif,.tiff,.bmp,.tga,.qoi';
export const VIDEO_ACCEPT = 'video/*,.mp4,.m4v,.mov,.webm,.mkv,.avi,.wmv,.flv,.3gp,.3g2,.mpg,.mpeg,.ts,.mts,.m2ts,.ogv,.vob,.mxf';

const ext = (name = '') => (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase() || '';

// 'image', 'video' or null. Some systems give HEIC, MKV and others no type, so the name is checked too.
export const kindOf = (file) => {
  const t = (file && file.type) || '';
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('video/')) return 'video';
  const n = (file && file.name) || '';
  if (IMG_EXT.test(n)) return 'image';
  if (VID_EXT.test(n)) return 'video';
  return null;
};

export const photoType = (file) => (file.type && file.type.startsWith('image/') ? file.type : MIME_BY_EXT[ext(file.name)] || '');

export const isHeic = (file) => /^image\/hei[cf]/.test(file.type || '') || /\.(heic|heif|hif)$/i.test(file.name || '');

export const sizeText = (n = 0) => (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

// An animated GIF has more than one picture inside. Counts "image descriptor" blocks after
// "graphic control" blocks, which is enough to tell a moving GIF from a still one.
export const isAnimatedGif = (bytes) => {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let frames = 0;
  for (let i = 0; i < b.length - 9; i++) {
    if (b[i] === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 0x04 && b[i + 7] === 0x00 && b[i + 8] === 0x2c) {
      frames++;
      if (frames > 1) return true;
    }
  }
  return false;
};

// Finds the best quality (0 to 1) whose result still fits in max bytes, by halving the range
// each step. encode(q) must return a Blob (or anything with .size).
// Returns { blob, quality, fits }. When even the lowest quality is too big, fits is false.
export async function fitQuality(encode, max, { lo = 0.02, hi = 0.92, steps = 7 } = {}) {
  const top = await encode(hi);
  if (top.size <= max) return { blob: top, quality: hi, fits: true };
  const bottom = await encode(lo);
  if (bottom.size > max) return { blob: bottom, quality: lo, fits: false };
  let best = { blob: bottom, quality: lo };
  let a = lo;
  let b = hi;
  for (let i = 0; i < steps; i++) {
    const q = Math.round(((a + b) / 2) * 1000) / 1000;
    const blob = await encode(q);
    if (blob.size <= max) {
      best = { blob, quality: q };
      a = q;
    } else {
      b = q;
    }
  }
  return { ...best, fits: true };
}

// thrown when the person presses Cancel while a file is being converted
export const cancelled = () => Object.assign(new Error('Cancelled'), { cancelled: true });

// ---------- videos: how many bits per second fit in 7 MB ----------

export const MIN_VIDEO_BPS = 100_000; // below this a video is mostly smudges, so it is refused
const MAX_VIDEO_BPS = 16_000_000; // a short clip does not need more than this
const SAFETY = 0.94; // room for the MP4 index and for encoders that overshoot a little

// Audio gets less as videos get longer, so the picture keeps as much as possible.
export const audioBps = (seconds) => (seconds <= 120 ? 96_000 : seconds <= 300 ? 64_000 : 32_000);

// { video, audio } in bits per second for a video of this length, or null when it is too long to
// fit at a watchable quality. sourceBytes + reuse: a file that is already small only gets about as
// many bits as it had (reuse 1.3 = a bit more, because H.264 needs more than HEVC for the same
// picture), so converting it never blows it up to 7 MB for nothing.
export function planVideo(seconds, { max = VIDEO_MAX, hasAudio = true, sourceBytes = 0, reuse = 1.3 } = {}) {
  const d = Math.max(Number(seconds) || 0, 0.5);
  const audio = hasAudio ? audioBps(d) : 0;
  let video = Math.min(MAX_VIDEO_BPS, Math.floor((max * 8 * SAFETY) / d - audio));
  if (video < MIN_VIDEO_BPS) return null;
  if (sourceBytes) video = Math.min(video, Math.max(MIN_VIDEO_BPS * 4, Math.floor((sourceBytes * 8 * reuse) / d - audio)));
  return { video, audio };
}

// The longest video (in whole minutes) that still fits in 7 MB.
export const maxVideoMinutes = (max = VIDEO_MAX) => Math.floor((max * 8 * SAFETY) / (MIN_VIDEO_BPS + 32_000) / 60);

// Encodes, checks the size, and if it came out too big tries again with less, up to 3 times.
// encode(plan) returns a Blob. Throws if it cannot get under max. A result over 1.5 times the
// limit means the encoder ignores the requested bitrate (some software encoders do): that throws
// at once with e.ignored = true, so the caller can use another encoder instead of wasting passes.
export async function shrinkToFit(encode, plan, max = VIDEO_MAX, tries = 3) {
  let p = { ...plan };
  for (let i = 0; i < tries; i++) {
    const blob = await encode(p);
    if (blob.size <= max) return { blob, plan: p };
    if (blob.size > max * 1.5) throw Object.assign(new Error('This video could not be made small enough. Please trim it and try again.'), { ignored: true });
    const total = p.video + p.audio;
    const next = Math.floor(total * (max / blob.size) * 0.93) - p.audio;
    if (next < MIN_VIDEO_BPS) break;
    p = { ...p, video: next };
  }
  throw Object.assign(new Error('This video could not be made small enough. Please trim it and try again.'), { ignored: true });
}

// What a video needs: 'keep' (upload as it is), 'remux' (only repackage as MP4, no quality change)
// or 'transcode' (re-encode). info: { size, container, codec, audioCodec } as read by mediabunny.
const PLAYABLE_VIDEO = ['avc', 'vp8', 'vp9', 'av1'];
const PLAYABLE_AUDIO = ['aac', 'opus', 'mp3'];
export function videoAction({ size, container, codec, audioCodec }, max = VIDEO_MAX) {
  if (size > max || !PLAYABLE_VIDEO.includes(codec)) return 'transcode';
  if (audioCodec && !PLAYABLE_AUDIO.includes(audioCodec) && !(container === 'webm' && audioCodec === 'vorbis')) return 'transcode';
  if (container === 'mp4' && codec !== 'vp8') return 'keep';
  if (container === 'webm' && codec !== 'avc') return 'keep';
  return 'remux';
}

// ---------- photos (runs in the browser) ----------

const blobOf = (canvas, type, q) =>
  canvas.convertToBlob
    ? canvas.convertToBlob({ type, quality: q })
    : new Promise((ok) => canvas.toBlob(ok, type, q));

const makeCanvas = (w, h) => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

let webpOk;
const canWebp = async () => {
  if (webpOk === undefined) {
    try {
      const b = await blobOf(makeCanvas(2, 2), 'image/webp', 0.8);
      webpOk = !!b && b.type === 'image/webp';
    } catch {
      webpOk = false;
    }
  }
  return webpOk;
};

const loadImg = (blob) =>
  new Promise((ok, no) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => ok({ src: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('unreadable')); };
    img.src = url;
  });

const bitmap = async (blob) => {
  const b = await createImageBitmap(blob);
  return { src: b, width: b.width, height: b.height, close: () => b.close() };
};

// Opens any photo: what the browser can read itself, then HEIC with libheif, then everything else with ffmpeg.
async function decode(file) {
  try { return await bitmap(file); } catch { /* not readable this way */ }
  try { return await loadImg(file); } catch { /* not readable by the browser */ }
  if (isHeic(file)) {
    try {
      const { heicTo } = await import('heic-to');
      const b = await heicTo({ blob: file, type: 'bitmap' });
      return { src: b, width: b.width, height: b.height, close: () => b.close() };
    } catch { /* try ffmpeg below */ }
  }
  const { imageToPng } = await import('./ffmpegWork');
  return bitmap(await imageToPng(file));
}

// true if any pixel is see-through (checked on a small copy, which is quick)
const hasAlpha = (img) => {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  g.drawImage(img.src, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
};

// iPhones and iPads cannot draw pictures over about 16.7 million pixels
const CANVAS_MAX_PIXELS = 16_777_216;

// Returns { blob, type, width, height, note, before }. Or { toVideo: true } for a big moving GIF
// in a post, which becomes a short video so it keeps moving. still: true uses its first picture instead.
export async function preparePhoto(file, onStatus = () => {}, { still = false } = {}) {
  const type = photoType(file);
  if (file.size <= PHOTO_MAX && WEB_PHOTOS.includes(type)) return { blob: file.type === type ? file : new Blob([file], { type }), type, before: file.size, kept: true };
  if (!still && type === 'image/gif' && isAnimatedGif(new Uint8Array(await bytesOf(file)))) return { toVideo: true };

  onStatus(isHeic(file) || !WEB_PHOTOS.includes(type) ? 'Converting the photo…' : 'Making the photo smaller…');
  const img = await decode(file);
  try {
    let w = img.width;
    let h = img.height;
    let note = '';
    if (w * h > CANVAS_MAX_PIXELS && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
      const s = Math.sqrt(CANVAS_MAX_PIXELS / (w * h));
      w = Math.floor(w * s);
      h = Math.floor(h * s);
      note = `This phone's browser can only handle ${Math.round(CANVAS_MAX_PIXELS / 1e6)} megapixels, so the photo is ${w}×${h}.`;
    }
    const alpha = hasAlpha(img);
    // WebP keeps more detail than JPEG at the same size (and keeps see-through parts), JPEG works everywhere
    const out = (await canWebp()) && w <= 16383 && h <= 16383 ? 'image/webp' : 'image/jpeg';
    const draw = (cw, ch) => {
      const c = makeCanvas(cw, ch);
      const g = c.getContext('2d');
      if (out === 'image/jpeg' || !alpha) {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, cw, ch);
      }
      g.imageSmoothingQuality = 'high';
      g.drawImage(img.src, 0, 0, cw, ch);
      return c;
    };
    const fits = async (cw, ch) => {
      try {
        const c = draw(cw, ch);
        return await fitQuality(async (q) => {
          const b = await blobOf(c, out, q);
          if (!b) throw new Error('too big to draw');
          return b;
        }, PHOTO_MAX);
      } catch {
        return { fits: false, blob: { size: PHOTO_MAX * 4 } }; // the browser could not draw it this big
      }
    };
    let r = await fits(w, h);
    // Only for extremely detailed, very large photos: even the lowest quality is over 500 KB
    // at full size, so the size goes down a little at a time until it fits.
    while (!r.fits && w > 64) {
      const s = Math.max(0.5, Math.sqrt(PHOTO_MAX / r.blob.size) * 0.95);
      w = Math.floor(w * s);
      h = Math.floor(h * s);
      r = await fits(w, h);
      note = `This photo has too much detail for 500 KB at full size, so it is ${w}×${h}.`;
    }
    return { blob: r.blob, type: out, width: w, height: h, quality: r.quality, note, before: file.size };
  } finally {
    img.close();
  }
}

// The first frame of a video as a JPEG of 200 KB or less, taken with the browser's own player.
// null if the browser cannot play it (the post then simply has no preview picture).
export const posterFromPlayer = (blob, wait = 10000) =>
  new Promise((ok) => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      ok(r);
    };
    const t = setTimeout(() => finish(null), wait);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onerror = () => finish(null);
    v.onloadeddata = () => { v.currentTime = Math.min(0.1, (v.duration || 1) / 2); };
    v.onseeked = async () => {
      try {
        const c = makeCanvas(v.videoWidth, v.videoHeight);
        c.getContext('2d').drawImage(v, 0, 0, v.videoWidth, v.videoHeight);
        const r = await fitQuality((q) => blobOf(c, 'image/jpeg', q), 200 * 1024, { lo: 0.3, hi: 0.85, steps: 4 });
        finish(r.fits ? r.blob : null);
      } catch {
        finish(null);
      }
    };
    v.src = url;
  });

const bytesOf = (blob) =>
  blob.arrayBuffer
    ? blob.arrayBuffer()
    : new Promise((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = () => no(new Error('Could not read that file'));
      r.readAsArrayBuffer(blob);
    });

export const toDataUrl = (blob) =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(new Error('Could not read that file'));
    r.readAsDataURL(blob);
  });
