// Ringing sounds made in the browser (no sound files): a two-tone ring for
// incoming calls (plus vibration on Android) and a soft ringback while calling out.
let ctx = null;
let timer = null;

const tone = (freqs, start, len, vol) => {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(vol, start + 0.03);
  g.gain.setValueAtTime(vol, start + len - 0.05);
  g.gain.linearRampToValueAtTime(0, start + len);
  g.connect(ctx.destination);
  freqs.forEach((f) => {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    o.connect(g);
    o.start(start);
    o.stop(start + len);
  });
};

export function startRing(kind) {
  stopRing();
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume?.().catch(() => {});
  } catch {
    ctx = null;
  }
  const play = () => {
    if (kind === 'in') navigator.vibrate?.([400, 200, 400]);
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    if (kind === 'in') {
      tone([660, 880], t, 0.4, 0.18);
      tone([660, 880], t + 0.6, 0.4, 0.18);
    } else {
      tone([440, 480], t, 1.2, 0.06);
    }
  };
  play();
  timer = setInterval(play, kind === 'in' ? 2500 : 3500);
}

export function stopRing() {
  clearInterval(timer);
  timer = null;
  try { navigator.vibrate?.(0); } catch { /* not supported */ }
}

// a short "call ended" beep
export function endTone() {
  if (!ctx) return;
  try { tone([480], ctx.currentTime + 0.02, 0.25, 0.08); tone([380], ctx.currentTime + 0.32, 0.3, 0.08); } catch { /* ignore */ }
}
