// The login stopped working (suspended, or "log out everywhere"): forget it and show the login page
// with the reason. Wrong passwords on the login page itself are not a reason to sign out.
const LOGIN_PAGES = /^\/auth\/(login|register|google)/;
export const signOut = (msg) => {
  delete localStorage.token;
  try { sessionStorage.signedOut = msg || ''; } catch { /* private mode */ }
  if (import.meta.env.MODE !== 'test') window.location.reload();
};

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
  if (!r.ok) {
    if (localStorage.token && !LOGIN_PAGES.test(path) && (d.banned || r.status === 401)) signOut(d.banned ? d.error : '');
    throw Object.assign(new Error(d.error || 'Something went wrong'), { status: r.status, banned: !!d.banned });
  }
  return d;
};

// Uploads a ready (already compressed) video file as it is, not as JSON. Returns { id, size }.
// onProgress(0..1) follows the upload, which can take a while on a slow connection.
export const uploadVideo = (blob, onProgress = () => {}, signal) =>
  new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/posts/videos');
    x.setRequestHeader('Content-Type', blob.type || 'video/mp4');
    x.setRequestHeader('Authorization', 'Bearer ' + (localStorage.token || ''));
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      let d = {};
      try { d = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300) ok(d);
      else no(new Error(d.error || 'The video could not be uploaded'));
    };
    x.onerror = () => no(new Error('The video could not be uploaded. Check your connection and try again.'));
    x.onabort = () => no(Object.assign(new Error('Cancelled'), { cancelled: true }));
    if (signal) signal.addEventListener('abort', () => x.abort(), { once: true });
    x.send(blob);
  });

// index.html starts the first requests (/me and the home feed) while the app's code is still
// downloading. early(path) uses that answer if it is still fresh, otherwise it asks again.
export const early = (path) => {
  const box = typeof window !== 'undefined' && window.__early;
  const hit = box && box[path];
  if (!hit) return api(path);
  delete box[path];
  if (Date.now() - hit.at > 30000) return api(path);
  return hit.res
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('retry'))))
    .catch(() => api(path)); // anything odd: ask again the normal way, which reports errors properly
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