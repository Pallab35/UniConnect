import { useState, useEffect, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { Ic, ICON_PATHS } from '../ui/Icon';
import { useChats } from './socket';
import './chat.css';
import './chat2.css'; // chat styles stay in the main stylesheet, in their usual order

// the chat window's code is downloaded the first time it opens
const Chat = lazy(() => import('./Chat').then((m) => ({ default: m.Chat })));

// Floating Messenger-style button with a chat window. It is drawn straight
// onto the page, so it stays in the corner on every screen.
export function ChatTab({ me, open }) {
  const [chats] = useChats();
  const [show, setShow] = useState(false);
  const n = (chats || []).reduce((s, c) => s + c.unread + (c.status === 'pending' && c.incoming ? 1 : 0), 0);

  useEffect(() => {
    const h = () => setShow(true);
    window.addEventListener('open-chat', h);
    return () => window.removeEventListener('open-chat', h);
  }, []);

  return createPortal(
    <>
      {show && (
        <div className="ch-panel" role="dialog" aria-label="Messages">
          <Suspense fallback={null}>
            <Chat me={me} close={() => setShow(false)} open={(u) => { setShow(false); open(u); }} />
          </Suspense>
        </div>
      )}
      <button className={'ch-fab' + (show ? ' on' : '')} aria-label={n ? `Messages, ${n} new` : 'Messages'} onClick={() => setShow(!show)}>
        {show ? <span className="ch-fabx">{'\u00d7'}</span> : <Ic d={ICON_PATHS.chat} size={28} fill="currentColor" />}
        {n > 0 && !show && <span className="ch-fabn">{n > 99 ? '99+' : n}</span>}
      </button>
    </>,
    document.body
  );
}
