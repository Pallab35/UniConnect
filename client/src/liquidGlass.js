// Liquid Glass (iOS 27 style) helpers. Started once from main.jsx; the look itself is in liquid-glass.css.
// 1. Lens: the glass bends what is behind it near its edges, like a real lens.
//    Only Chrome and Edge can use an SVG filter as a backdrop filter, so other browsers keep plain frosted glass.
// 2. Light: the bright edge of the glass follows the mouse or finger, like light moving over glass.
// 3. Tab bar: on phones it shrinks while you scroll down and comes back when you scroll up, like iOS.

const NS = 'http://www.w3.org/2000/svg';

// Displacement map: grey in the middle (no bending), ramps at the edges.
// edgeX / edgeY say how far in from each side the bending reaches, as a share of the width / height.
const lensMap = (edgeX, edgeY) => {
  const a = edgeX.toFixed(3), b = (1 - edgeX).toFixed(3), c = edgeY.toFixed(3), d = (1 - edgeY).toFixed(3);
  return 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="${NS}" width="100" height="100" preserveAspectRatio="none"><defs>` +
    `<linearGradient id="x" x1="0" x2="1"><stop offset="0" stop-color="#000"/><stop offset="${a}" stop-color="#800000"/><stop offset="${b}" stop-color="#800000"/><stop offset="1" stop-color="#f00"/></linearGradient>` +
    `<linearGradient id="y" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000"/><stop offset="${c}" stop-color="#008000"/><stop offset="${d}" stop-color="#008000"/><stop offset="1" stop-color="#0f0"/></linearGradient>` +
    `</defs><rect width="100" height="100" fill="url(#x)"/><rect width="100" height="100" fill="url(#y)" style="mix-blend-mode:screen"/></svg>`
  );
};

// one lens per shape: long bars, the floating tab bar, and menus / boxes
const LENSES = [
  ['lg-lens-bar', 0.03, 0.4, 0.03],
  ['lg-lens-pill', 0.09, 0.42, 0.08],
  ['lg-lens-box', 0.12, 0.1, 0.06],
];

const addLenses = () => {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = '<defs>' + LENSES.map(([id, ex, ey, strength]) =>
    `<filter id="${id}" x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB">` +
    `<feImage href="${lensMap(ex, ey)}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="map" scale="${strength}" xChannelSelector="R" yChannelSelector="G"/>` +
    '</filter>').join('') + '</defs>';
  document.body.appendChild(svg);
};

// Chrome and Edge on a computer or Android. Safari, Firefox and every iPhone browser use WebKit or Gecko, which cannot.
const lensWorks = () => {
  const ua = navigator.userAgent;
  return /Chrome\/|Edg\//.test(ua) && !/CriOS|EdgiOS|FxiOS|Firefox/.test(ua) && CSS.supports?.('backdrop-filter', 'url(#a)') && strong();
};

// The lens is redrawn on every scroll frame, which low-end phones cannot keep up with.
// They (and Data Saver) keep the plain frosted glass, which looks almost the same and scrolls smoothly.
const strong = () => {
  const n = navigator;
  return !(n.connection && n.connection.saveData) && (n.deviceMemory || 8) >= 4 && (n.hardwareConcurrency || 8) >= 4;
};

const GLASS = '.tabs, .top, .drop, .results, .pmenu-list, .ch-fab, .primary, .tbtn, .avbtn';

export function startLiquidGlass() {
  const root = document.documentElement;
  if (lensWorks()) { addLenses(); root.classList.add('lg-lens'); }

  // the highlight follows the pointer over glass (one update per frame)
  let frame = 0;
  let last = null;
  document.addEventListener('pointermove', (e) => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const el = e.target instanceof Element ? e.target.closest(GLASS) : null;
      if (last && last !== el) { last.style.removeProperty('--lg-x'); last.style.removeProperty('--lg-y'); }
      last = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--lg-x', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
      el.style.setProperty('--lg-y', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
    });
  }, { passive: true });

  // phone tab bar shrinks while scrolling down
  let y = window.scrollY;
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const now = window.scrollY;
      if (Math.abs(now - y) < 8) return;
      root.classList.toggle('lg-mini', now > y && now > 80);
      y = now;
    });
  }, { passive: true });
}
