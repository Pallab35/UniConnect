import { createRoot } from 'react-dom/client'; import App from './App.jsx'; import './styles.css';
import './glass.css'; // Liquid Glass look, loaded after styles.css
import './responsive.css'; // phone and tablet layout
import './motion.css'; // iOS-style spring motion
import './ios.css'; // native iOS look: system colours and font, Liquid Glass bars and menus
import './liquid-glass.css'; // Liquid Glass lens, light and motion
import './media.css'; // video posts, photo/video picking and sending posts in messages
import { startLiquidGlass } from './liquidGlass';
import { trackViewport } from './utils/viewport';
import { trackInstall } from './utils/install';
import { InstallPrompt } from './components/pwa/InstallPrompt';
// Stop two-finger pinch zoom on phones (iOS Safari ignores user-scalable=no, so block the gesture too)
const noPinch = (e) => e.preventDefault();
document.addEventListener('gesturestart', noPinch, { passive: false });
document.addEventListener('gesturechange', noPinch, { passive: false });
document.addEventListener('touchmove', (e) => e.touches.length > 1 && e.preventDefault(), { passive: false });

// While a pop-up (<dialog>) is open, pin the page so it cannot scroll behind it (needed on iPhone).
let pinnedAt = null;
const pin = () => {
  const open = !!document.querySelector('dialog[open]');
  const b = document.body.style;
  if (open && pinnedAt === null) {
    pinnedAt = window.scrollY;
    Object.assign(b, { position: 'fixed', top: `-${pinnedAt}px`, left: '0', right: '0', width: '100%' });
  } else if (!open && pinnedAt !== null) {
    Object.assign(b, { position: '', top: '', left: '', right: '', width: '' });
    window.scrollTo(0, pinnedAt);
    pinnedAt = null;
  }
};
new MutationObserver(pin).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'], childList: true });

startLiquidGlass();
trackViewport();
trackInstall();

createRoot(document.getElementById('root')).render(
  <>
    <App />
    <InstallPrompt />
  </>
);

// Installable app (PWA): register the service worker in the built site only
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
