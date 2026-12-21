// Post videos. The app makes every video 7 MB or smaller before it uploads it (see
// client/src/utils/media.js), so the server only checks, stores and streams them.
// Videos are kept in MongoDB GridFS (collection "videos.files" / "videos.chunks"), not inside the
// post itself: a MongoDB document can hold at most 16 MB, and GridFS lets the browser fetch a
// video in pieces (needed to play and seek, and Safari will not play a video without it).
const mongoose = require('mongoose');

const VIDEO_MAX = 7 * 1024 * 1024; // 7 MB
const VIDEO_TYPES = ['video/mp4', 'video/webm'];
const VIDEO_ERR = 'Videos must be MP4 or WebM and 7 MB or smaller';
const STALE = 24 * 3600 * 1000; // uploaded but never posted: removed after a day

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'videos' });
const files = () => mongoose.connection.db.collection('videos.files');
const oid = (id) => (/^[a-f0-9]{24}$/i.test(String(id || '')) ? new mongoose.Types.ObjectId(String(id)) : null);

// Checks the first bytes, so a renamed file of another kind is refused.
const looksLike = (buf, type) => {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  if (type === 'video/mp4') return buf.toString('latin1', 4, 8) === 'ftyp';
  if (type === 'video/webm') return buf.readUInt32BE(0) === 0x1a45dfa3;
  return false;
};

const save = (buf, type, owner) =>
  new Promise((ok, no) => {
    const up = bucket().openUploadStream('post-video', { metadata: { owner: String(owner), type, attached: false } });
    up.once('finish', () => ok(up.id));
    up.once('error', no);
    up.end(buf);
  });

// Marks an upload as used by a post. Only its owner can use it, and only once.
const claim = async (id, owner) => {
  const _id = oid(id);
  if (!_id) return null;
  const r = await files().findOneAndUpdate(
    { _id, 'metadata.owner': String(owner), 'metadata.attached': false },
    { $set: { 'metadata.attached': true } },
    { returnDocument: 'after' },
  );
  return r && (r.value !== undefined ? r.value : r); // the driver returns the document (v6) or { value } (older)
};

const remove = async (id) => {
  const _id = oid(id);
  if (!_id) return;
  await bucket().delete(_id).catch(() => {}); // already gone is fine
};

// Uploads that were never posted (the person closed the page) are cleaned up on their next upload.
const sweep = async (owner) => {
  const old = await files().find({ 'metadata.owner': String(owner), 'metadata.attached': false, uploadDate: { $lt: new Date(Date.now() - STALE) } }).project({ _id: 1 }).toArray();
  await Promise.all(old.map((f) => remove(f._id)));
  return old.length;
};

// "bytes=0-1023", "bytes=500-" or "bytes=-500" -> { start, end } (end included), or null if not satisfiable
const parseRange = (header, size) => {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start;
  let end;
  if (m[1] === '') {
    const n = Number(m[2]);
    if (!n) return null;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return null;
  return { start, end };
};

// Sends a video, the whole file or the part the browser asked for (HTTP Range, "206 Partial Content").
// Post videos never change, so browsers may keep them for a year.
const stream = async (req, res, id) => {
  const _id = oid(id);
  const f = _id && (await files().findOne({ _id }));
  if (!f) return res.sendStatus(404);
  const size = f.length;
  res.set({
    'Content-Type': (f.metadata && f.metadata.type) || 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
    ETag: `"${f._id}"`,
  });
  let start = 0;
  let end = size - 1;
  if (req.headers.range) {
    const r = parseRange(req.headers.range, size);
    if (!r) return res.status(416).set('Content-Range', `bytes */${size}`).end();
    ({ start, end } = r);
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.set('Content-Length', String(end - start + 1));
  if (req.method === 'HEAD' || size === 0) return res.end();
  const s = bucket().openDownloadStream(_id, { start, end: end + 1 }); // GridFS end is not included
  s.on('error', () => (res.headersSent ? res.destroy() : res.sendStatus(404)));
  s.pipe(res);
};

module.exports = { VIDEO_MAX, VIDEO_TYPES, VIDEO_ERR, looksLike, save, claim, remove, sweep, parseRange, stream, oid };
