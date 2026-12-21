import { useEffect, useState } from 'react';
import { pushState, enablePush, disablePush } from '../../utils/push';

// "Notifications on this device" switch. compact = the one-time card shown after login.
const TEXT = {
  on: ['Notifications are on', 'Messages, calls and activity arrive on this device even when UniConnect is closed.'],
  off: ['Get notifications on this device', 'Messages, calls and activity, even when UniConnect is closed.'],
  blocked: ['Notifications are blocked', 'Allow notifications for UniConnect in your browser or phone settings, then reopen the app.'],
  'ios-install': ['Notifications on iPhone', 'Add UniConnect to your Home Screen (Share, then Add to Home Screen), open it from there, and turn them on here.'],
  unsupported: ['Notifications', 'This browser cannot show notifications. Install the app or use Chrome, Edge or Safari.'],
};

export function PushToggle({ compact = false, onDone }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let live = true;
    pushState().then((s) => live && setSt(s)).catch(() => live && setSt('unsupported'));
    return () => { live = false; };
  }, []);

  const flip = async () => {
    setBusy(true);
    setErr('');
    try { setSt(await (st === 'on' ? disablePush() : enablePush())); if (compact) onDone?.(); }
    catch (x) { setErr(x.message); pushState().then(setSt).catch(() => {}); }
    setBusy(false);
  };

  if (!st || st === 'server-off') return null;
  if (compact && st !== 'off') return null;
  const [title, sub] = TEXT[st] || TEXT.unsupported;

  if (compact) {
    return (
      <div className="pwa-card push-card" role="dialog" aria-label="Turn on notifications">
        <span className="push-bell" aria-hidden="true">{'\u{1F514}'}</span>
        <div className="pwa-text">
          <b>Turn on notifications?</b>
          <span>Know when someone messages or calls you, even when the app is closed.</span>
          {err && <span className="push-err">{err}</span>}
        </div>
        <div className="pwa-btns">
          <button className="primary" disabled={busy} onClick={flip}>Turn on</button>
          <button className="link" onClick={onDone}>Not now</button>
        </div>
      </div>
    );
  }

  return (
    <div className={'push-row' + (st === 'on' ? ' is-on' : '')}>
      <span className="push-bell" aria-hidden="true">{st === 'on' ? '\u{1F514}' : '\u{1F515}'}</span>
      <div className="push-text">
        <b>{title}</b>
        <span>{sub}</span>
        {err && <span className="push-err">{err}</span>}
      </div>
      {(st === 'on' || st === 'off') && (
        <button className={st === 'on' ? 'nf-ghost' : 'primary'} disabled={busy} onClick={flip}>
          {st === 'on' ? 'Turn off' : 'Turn on'}
        </button>
      )}
    </div>
  );
}
