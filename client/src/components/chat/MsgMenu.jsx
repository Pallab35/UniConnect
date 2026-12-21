import { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { EMOJIS } from './Attach';

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const COPY = 'M9 9h10v12H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1';
const UNDO = 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11';

// iOS-style message menu: the screen dims, the pressed bubble is lifted above it with a
// reaction bar on top and a list of actions below. Drawn on <body> so nothing clips it.
export function MsgMenu({ rect, mine, bubble, mineEmoji, onReact, onCopy, onUnsend, onClose }) {
  const stack = useRef(null);
  const [top, setTop] = useState(Math.max(12, rect.top - 60));
  const [leaving, setLeaving] = useState(false);
  const close = () => { setLeaving(true); setTimeout(onClose, 160); };
  const pickThen = (fn) => () => { close(); fn(); };

  // keep the whole menu on screen, as close to the bubble's own place as it fits
  useLayoutEffect(() => {
    const h = stack.current.offsetHeight;
    const vh = window.visualViewport?.height || window.innerHeight;
    setTop(Math.max(12, Math.min(rect.top - 60, vh - h - 12)));
  }, []);
  useEffect(() => {
    const key = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const side = mine ? { right: Math.max(8, window.innerWidth - rect.right) } : { left: Math.max(8, rect.left) };
  const acts = [onCopy && ['Copy', COPY, onCopy, ''], onUnsend && ['Unsend', UNDO, onUnsend, ' danger']].filter(Boolean);
  return createPortal(
    <div className={'ch-ctx' + (leaving ? ' out' : '')} onClick={close} onContextMenu={(e) => { e.preventDefault(); close(); }}>
      <div ref={stack} className={'ch-ctx-stack' + (mine ? ' me' : '')} style={{ top, ...side }} onClick={(e) => e.stopPropagation()}>
        <div className="ch-ctx-emoji" role="group" aria-label="React">
          {EMOJIS.map((em, i) => (
            <button key={em} type="button" className={mineEmoji === em ? 'on' : ''} style={{ '--i': i }} onClick={pickThen(() => onReact(em))} aria-label={`React ${em}`}>{em}</button>
          ))}
        </div>
        <div className="ch-ctx-bubble" style={{ width: rect.width }}>{bubble}</div>
        {acts.length > 0 && (
          <div className="ch-ctx-acts" role="menu">
            {acts.map(([label, d, fn, cls]) => (
              <button key={label} type="button" role="menuitem" className={'ch-ctx-act' + cls} onClick={pickThen(fn)}>
                <span>{label}</span><Icon d={d} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
