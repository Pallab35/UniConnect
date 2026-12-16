export const api = async (path, method = 'GET', body) => {
  const r = await fetch('/api' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (localStorage.token || '')
    },
    body: body && JSON.stringify(body)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Something went wrong');
  return d;
};

export const shrink = (file, w, h, crop) =>
  new Promise((ok, no) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let sw = img.width;
      let sh = img.height;
      let sx = 0;
      let sy = 0;
      let tw;
      let th;
      if (crop) {
        tw = w;
        th = h;
        const r = Math.max(w / sw, h / sh);
        const cw = w / r;
        const ch = h / r;
        sx = (sw - cw) / 2;
        sy = (sh - ch) / 2;
        sw = cw;
        sh = ch;
      } else {
        const r = Math.min(1, w / sw, h / sh);
        tw = Math.round(sw * r);
        th = Math.round(sh * r);
      }
      const c = document.createElement('canvas');
      c.width = tw;
      c.height = th;
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, tw, th);
      g.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => no(new Error('Could not read that image'));
    img.src = url;
  });

export const list = (s) => (s || '').split(',').map((x) => x.trim()).filter(Boolean);