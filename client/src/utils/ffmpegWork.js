// The converter for formats the browser cannot read itself (AVI, WMV, FLV, MPEG, HEVC on some
// computers, TIFF and other rare photo formats, and big moving GIFs). It is ffmpeg built for the
// browser (about 31 MB, downloaded once, the first time it is needed, then kept by the browser).
// It is slower than the browser's own video chip, so it is only used when that cannot be.
import { FFmpeg } from '@ffmpeg/ffmpeg';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';
import { VIDEO_MAX, planVideo, shrinkToFit, maxVideoMinutes, posterFromPlayer, cancelled } from './media';

let ff = null;
let logs = [];
let lastLog = 0;
let onTime = () => {};

// "time=00:01:02.50" in ffmpeg's own report -> seconds done. (ffmpeg.wasm's "progress" event is not
// reliable: it can say 100% long before the end, so the bar is worked out from this instead.)
export const timeDone = (line) => {
  const m = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
};

async function load(onProgress) {
  if (ff) return ff;
  onProgress(0, 'Getting the video converter ready (first time only)…');
  const f = new FFmpeg();
  f.on('log', ({ message }) => {
    lastLog = Date.now();
    logs.push(message);
    if (logs.length > 400) logs = logs.slice(-200);
    const t = timeDone(message);
    if (t !== null) onTime(t);
  });
  await f.load({ coreURL, wasmURL });
  ff = f;
  return ff;
}

// Stops the converter: on Cancel, or when it has said nothing for a minute (stuck).
// It is loaded again (from the browser's cache) next time.
const STALL_MS = 60000;
const stop = () => {
  if (ff) ff.terminate();
  ff = null;
};
function guarded(promise, signal) {
  lastLog = Date.now();
  let timer;
  const watch = new Promise((_, no) => {
    timer = setInterval(() => {
      if (signal && signal.aborted) { stop(); no(cancelled()); }
      else if (Date.now() - lastLog > STALL_MS) { stop(); no(new Error('Converting this video stopped responding. Please try again, or try a shorter clip.')); }
    }, 500);
  });
  promise.catch(() => {}); // after stop() it rejects: already handled by watch
  return Promise.race([promise, watch]).finally(() => clearInterval(timer));
}

// The file is read straight from disk (WORKERFS), so big videos are not copied into memory first.
async function withInput(f, file, work) {
  const dir = '/in' + Date.now();
  await f.createDir(dir);
  await f.mount('WORKERFS', { files: [file] }, dir);
  try {
    return await work(`${dir}/${file.name}`);
  } finally {
    await f.unmount(dir).catch(() => {});
    await f.deleteDir(dir).catch(() => {});
  }
}

// Reads length, size and whether there is sound from ffmpeg's description of the file.
export function parseInfo(text) {
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  const vline = (text.match(/Stream #\d+:\d+[^\n]*Video:[^\n]*/) || [''])[0];
  const size = /, (\d{2,5})x(\d{2,5})[,\s[]/.exec(vline);
  const rot = /rotate\s*:\s*(-?\d+)|rotation of (-?\d+(?:\.\d+)?)/.exec(text);
  let width = size ? Number(size[1]) : 0;
  let height = size ? Number(size[2]) : 0;
  const deg = rot ? Math.abs(Number(rot[1] || rot[2])) % 180 : 0;
  if (deg === 90) [width, height] = [height, width];
  return {
    duration: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0,
    width,
    height,
    hasVideo: !!vline,
    hasAudio: /Stream #\d+:\d+[^\n]*Audio:/.test(text),
  };
}

async function info(f, path) {
  logs = [];
  await f.exec(['-hide_banner', '-i', path]).catch(() => {}); // no output file: ffmpeg only describes the input
  return parseInfo(logs.join('\n'));
}

const remove = (f, ...names) => Promise.all(names.map((n) => f.deleteFile(n).catch(() => {})));

// Any photo -> PNG (lossless), which the app then compresses like every other photo.
export async function imageToPng(file) {
  const f = await load(() => {});
  return withInput(f, file, async (path) => {
    const code = await f.exec(['-hide_banner', '-y', '-i', path, '-frames:v', '1', 'photo.png']);
    if (code !== 0) throw new Error('This photo format could not be opened. Please try a JPEG, PNG or HEIC photo.');
    const data = await f.readFile('photo.png');
    await remove(f, 'photo.png');
    return new Blob([data], { type: 'image/png' });
  });
}

export async function prepareVideoFF(file, onProgress = () => {}, signal) {
  const f = await load(onProgress);
  if (signal && signal.aborted) throw cancelled();
  return withInput(f, file, async (path) => {
    const meta = await info(f, path);
    if (!meta.hasVideo) throw new Error('This video format could not be opened. Please try an MP4 or MOV video.');
    // GIFs store pictures very wastefully: a video needs only a small part of their size
    const gif = /\.gif$/i.test(file.name) || file.type === 'image/gif';
    const plan = planVideo(meta.duration, { hasAudio: meta.hasAudio, sourceBytes: file.size, reuse: gif ? 0.3 : 1.3 });
    if (!plan) throw new Error(`This video is too long to fit in 7 MB. Please trim it to under ${maxVideoMinutes()} minutes.`);
    const label = file.size > VIDEO_MAX ? 'Making the video smaller…' : 'Converting the video…';
    let attempt = 0;
    const { blob } = await shrinkToFit(async (p) => {
      attempt++;
      const text = attempt > 1 ? 'Almost there, one more pass…' : label;
      onTime = (t) => onProgress(Math.min(0.99, meta.duration ? t / meta.duration : 0), text);
      onProgress(0, text);
      const code = await guarded(f.exec([
        '-hide_banner', '-y', '-i', path,
        '-map', '0:v:0', '-map', '0:a:0?',
        // same size; H.264 needs even numbers, so an odd width or height loses at most 1 pixel
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
        '-b:v', String(p.video), '-maxrate', String(Math.round(p.video * 1.3)), '-bufsize', String(p.video * 2),
        ...(meta.hasAudio ? ['-c:a', 'aac', '-b:a', String(p.audio), '-ac', '2'] : ['-an']),
        '-movflags', '+faststart', 'out.mp4',
      ]), signal);
      if (code !== 0) throw new Error('This video could not be converted. Please try an MP4 or MOV video.');
      const data = await f.readFile('out.mp4');
      return new Blob([data], { type: 'video/mp4' });
    }, plan);
    onTime = () => {};
    onProgress(1, 'Making a preview picture…');
    const poster = await posterFromPlayer(blob); // the browser plays the new MP4 itself
    return { blob, type: 'video/mp4', width: meta.width, height: meta.height, duration: meta.duration, poster, note: '', before: file.size };
  });
}
