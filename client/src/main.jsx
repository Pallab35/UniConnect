import { createRoot } from 'react-dom/client'; import App from './App.jsx'; import './styles.css';
import './glass.css'; // Liquid Glass look, loaded after styles.css
import './responsive.css'; // phone and tablet layout, loaded last
// Stop two-finger pinch zoom on phones (iOS Safari ignores user-scalable=no, so block the gesture too)
const noPinch = (e) => e.preventDefault();
document.addEventListener('gesturestart', noPinch, { passive: false });
document.addEventListener('gesturechange', noPinch, { passive: false });
document.addEventListener('touchmove', (e) => e.touches.length > 1 && e.preventDefault(), { passive: false });

createRoot(document.getElementById('root')).render(<App />);
