import { useEffect, useRef, useState } from 'react';
import { api } from '../../utils/api';

const SRC = 'https://accounts.google.com/gsi/client';

const loadGsi = () =>
  window.google?.accounts?.id
    ? Promise.resolve()
    : new Promise((ok, no) => {
        let s = document.querySelector(`script[src="${SRC}"]`);
        if (!s) {
          s = document.createElement('script');
          s.src = SRC;
          s.async = true;
          document.head.appendChild(s);
        }
        s.addEventListener('load', ok);
        s.addEventListener('error', no);
      });

export function GoogleButton({ onAuth, onError }) {
  const box = useRef(null);
  const [cid, setCid] = useState('');

  useEffect(() => {
    api('/auth/config').then((d) => setCid(d.googleClientId || '')).catch(() => setCid(''));
  }, []);

  useEffect(() => {
    if (!cid) return undefined;
    let dead = false;
    loadGsi()
      .then(() => {
        if (dead || !box.current) return;
        window.google.accounts.id.initialize({
          client_id: cid,
          callback: async ({ credential }) => {
            try {
              const d = await api('/auth/google', 'POST', { credential });
              localStorage.token = d.token;
              onAuth(d.user);
            } catch (x) {
              onError(x.message);
            }
          }
        });
        window.google.accounts.id.renderButton(box.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: Math.min(400, Math.max(200, box.current.offsetWidth))
        });
      })
      .catch(() => onError('Could not load Google sign-in'));
    return () => {
      dead = true;
    };
  }, [cid]);

  if (!cid) return null; // not configured: hide the button and its divider

  return (
    <>
      <div className="or">or</div>
      <div ref={box} style={{ display: 'flex', justifyContent: 'center', minHeight: 44 }} />
    </>
  );
}
