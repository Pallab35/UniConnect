// Video work in the browser with WebCodecs (the phone's or computer's own video chip, so it is fast).
// Downloaded only when someone picks a video. Formats WebCodecs cannot read (AVI, WMV, FLV, or
// HEVC on a computer without an HEVC decoder) go to ffmpegWork.js instead.
import {
  Input, Output, Conversion, Quality, ALL_FORMATS, BlobSource, BufferTarget, Mp4OutputFormat, CanvasSink,
  getFirstEncodableVideoCodec, getFirstEncodableAudioCodec,
} from 'mediabunny';
import { VIDEO_MAX, PHOTO_MAX, planVideo, shrinkToFit, videoAction, fitQuality, maxVideoMinutes, posterFromPlayer } from './media';

const CONTAINERS = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv' };

const open = (blob) => new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });

async function probe(file) {
  const input = open(file);
  const v = await input.getPrimaryVideoTrack();
  if (!v) throw new Error('There is no video in that file');
  const a = await input.getPrimaryAudioTrack();
  return {
    input, v, a,
    container: CONTAINERS[await input.getMimeType().catch(() => '')] || 'other',
    duration: await input.computeDuration(),
    width: await v.getDisplayWidth(),
    height: await v.getDisplayHeight(),
    codec: v.codec,
    audioCodec: a ? a.codec : null,
    canDecode: await v.canDecode(),
    audioOk: a ? await a.canDecode() : true,
  };
}

const mp4Out = () => new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });

// Runs one conversion. Throws "fallback" if WebCodecs cannot do it here, so ffmpeg is used instead.
async function run(input, video, audio, onProgress) {
  const output = mp4Out();
  const conv = await Conversion.init({ input, output, video, audio, showWarnings: false });
  const lost = conv.discardedTracks.filter((d) => d.reason !== 'discarded_by_user' && d.reason !== 'max_track_count_of_type_reached');
  if (!conv.isValid || lost.length) throw Object.assign(new Error('fallback'), { fallback: true });
  conv.onProgress = (p) => onProgress(Math.min(1, p));
  await conv.execute();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}

// The first frame as a picture, shown before the video plays (and checked by the AI moderation).
export async function posterOf(blob) {
  const input = open(blob);
  try {
    const v = await input.getPrimaryVideoTrack();
    const sink = new CanvasSink(v, { poolSize: 1 });
    const first = await sink.getCanvas(await v.getFirstTimestamp());
    if (!first) return null;
    const c = first.canvas;
    const enc = (q) => (c.convertToBlob ? c.convertToBlob({ type: 'image/jpeg', quality: q }) : new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)));
    const r = await fitQuality(enc, 200 * 1024, { lo: 0.3, hi: 0.85, steps: 4 });
    return r.fits && r.blob.size <= PHOTO_MAX ? r.blob : null;
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}

// Makes any video ready to post: { blob, type, width, height, duration, poster, note, before }.
// onProgress(0..1, text) reports what is happening.
export async function prepareVideo(file, onProgress = () => {}) {
  let info;
  try {
    if (typeof VideoDecoder === 'undefined' || typeof VideoEncoder === 'undefined') throw new Error('no WebCodecs');
    info = await probe(file);
  } catch {
    return (await import('./ffmpegWork')).prepareVideoFF(file, onProgress);
  }
  const { input, v, a, duration, width, height } = info;
  try {
    const action = videoAction({ size: file.size, container: info.container, codec: info.codec, audioCodec: info.audioCodec });
    let blob;
    let note = '';
    if (action === 'keep') {
      blob = file.type ? file : new Blob([file], { type: info.container === 'webm' ? 'video/webm' : 'video/mp4' });
    } else if (action === 'remux') {
      onProgress(0, 'Getting the video ready…');
      blob = await run(input, {}, a ? {} : undefined, (p) => onProgress(p, 'Getting the video ready…'));
      if (blob.size > VIDEO_MAX) throw Object.assign(new Error('fallback'), { fallback: true });
    } else {
      if (!info.canDecode || !info.audioOk) throw Object.assign(new Error('fallback'), { fallback: true });
      const plan = planVideo(duration, { hasAudio: !!a, sourceBytes: file.size });
      if (!plan) throw new Error(`This video is too long to fit in 7 MB. Please trim it to under ${maxVideoMinutes()} minutes.`);
      const vcodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height, bitrate: plan.video });
      const acodec = a ? await getFirstEncodableAudioCodec(['aac', 'opus'], { bitrate: plan.audio }) : null;
      if (!vcodec || (a && !acodec)) throw Object.assign(new Error('fallback'), { fallback: true });
      const label = file.size > VIDEO_MAX ? 'Making the video smaller…' : 'Converting the video…';
      let attempt = 0;
      // the phone's or computer's video chip honours the size asked for; if this one does not
      // (some software encoders), ffmpeg (which always does) takes over
      const r = await shrinkToFit(async (p) => {
        attempt++;
        const text = attempt > 1 ? 'Almost there, one more pass…' : label;
        onProgress(0, text);
        return run(
          input,
          // a second pass uses constant bitrate, which some encoders follow more closely
          { codec: vcodec, quality: new Quality({ bitrate: p.video, bitrateMode: attempt > 1 ? 'constant' : 'variable' }), forceTranscode: true },
          a ? { codec: acodec, quality: new Quality({ bitrate: p.audio }), forceTranscode: true } : undefined,
          (x) => onProgress(x, text),
        );
      }, plan, VIDEO_MAX, 2).catch((x) => { throw x.ignored ? Object.assign(x, { fallback: true }) : x; });
      blob = r.blob;
      if (r.plan.video < 400_000 && width * height >= 1280 * 720) {
        note = `This video is long for 7 MB at ${width}×${height}, so it may look soft or blocky in fast movement.`;
      }
    }
    onProgress(1, 'Making a preview picture…');
    const poster = (await posterOf(blob)) || (await posterFromPlayer(blob));
    return { blob, type: blob.type || 'video/mp4', width, height, duration, poster, note, before: file.size, kept: action === 'keep' };
  } catch (e) {
    if (!e.fallback) throw e;
    return (await import('./ffmpegWork')).prepareVideoFF(file, onProgress);
  } finally {
    input.dispose();
  }
}
