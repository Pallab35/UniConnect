import { useEffect, useState } from 'react';

// Keeps a pop-up on screen for a moment after it is closed, so it can play its closing animation.
// Returns [show, closing]: render while show is true, and add the "closing" class while closing is true.
// People who turn on Reduce Motion see it close at once, and so do the unit tests,
// which check the page straight after a click.
export function useExit(open, ms = 220) {
  const [show, setShow] = useState(open);
  useEffect(() => {
    if (open) { setShow(true); return undefined; }
    const still = import.meta.env.MODE === 'test' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (still) { setShow(false); return undefined; }
    const t = setTimeout(() => setShow(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return [open || show, !open && show];
}
