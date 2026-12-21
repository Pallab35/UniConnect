import { sizeText } from '../../utils/media';

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const X = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

const FILM = 'M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4';
const PIC = 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01';

// While a photo or video is being converted, compressed or uploaded: a small picture of it, what is
// happening, the size it starts from and the size it is heading for, a progress bar and Cancel.
export function MediaWork({ work, onCancel }) {
  const pct = work.pct == null ? null : Math.max(0, Math.min(1, work.pct));
  const limit = work.kind === 'video' ? 7 * 1024 * 1024 : 500 * 1024;
  const sub = work.upload
    ? `${sizeText(work.size)} · sending to UniConnect`
    : [work.name, work.before && `${sizeText(work.before)}${work.before > limit ? ` → under ${sizeText(limit)}` : ''}`].filter(Boolean).join(' · ');
  return (
    <div className="mw" role="status" aria-live="polite">
      <span className="mw-thumb">
        {work.thumb ? <img src={work.thumb} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : (
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={work.kind === 'video' ? FILM : PIC} />
          </svg>
        )}
        {work.kind === 'video' && work.thumb && <i aria-hidden="true">{'\u25B6'}</i>}
      </span>
      <span className="mw-body">
        <span className="mw-top">
          <b>{work.text}</b>
          {pct != null && <span className="mw-pct">{Math.round(pct * 100)}%</span>}
        </span>
        <span className="mw-sub">{sub}</span>
        <span className={'mw-bar' + (pct == null ? ' busy' : '')}>
          <span style={pct == null ? undefined : { width: `${pct * 100}%` }} />
        </span>
      </span>
      <button type="button" className="mw-x" onClick={onCancel} aria-label="Cancel" title="Cancel">
        <X />
      </button>
    </div>
  );
}

// The photo or video, ready to post: shown big, with its size, what compression did, and a remove button.
export function MediaPreview({ media, onRemove }) {
  const shrunk = media.before && media.before > media.blob.size;
  const changed = media.before && media.before !== media.blob.size;
  return (
    <div className="mp">
      <div className="mp-media">
        {media.kind === 'image' ? (
          <img src={media.url} alt="Selected photo" />
        ) : (
          <video src={media.url} controls playsInline muted aria-label="Selected video" />
        )}
        <button type="button" className="mp-x" onClick={onRemove} aria-label={`Remove ${media.kind === 'image' ? 'photo' : 'video'}`} title="Remove">
          <X />
        </button>
        {(media.width || media.duration) && (
          <span className="mp-badge">
            {[media.width && media.height ? `${media.width}×${media.height}` : '', media.kind === 'video' && media.duration ? clock(media.duration) : ''].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
      <div className="mp-info">
        <span className={'mp-size' + (shrunk ? ' ok' : '')}>
          {shrunk && (
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
          )}
          {changed ? `${sizeText(media.before)} → ${sizeText(media.blob.size)}` : sizeText(media.blob.size)}
        </span>
        <span className="mute">{shrunk ? 'Compressed, same resolution' : media.kept ? 'Original file' : 'Converted to play everywhere, same resolution'}</span>
      </div>
      {media.note && <p className="mp-note">{media.note}</p>}
    </div>
  );
}
