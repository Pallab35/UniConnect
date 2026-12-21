// Follows the part of the screen that is really visible (it gets smaller when the phone keyboard opens).
// --vv-h / --vv-top: height and top of the visible area, used by the full-screen chat so its header
// stays on top and the message box sits right on the keyboard.
// html.kb-open: the keyboard is open (the floating tab bar and chat button step aside).
export function trackViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  let tallest = vv.height;
  let width = vv.width;
  const set = () => {
    if (vv.width !== width) { width = vv.width; tallest = vv.height; } // turned the phone
    tallest = Math.max(tallest, vv.height);
    root.style.setProperty('--vv-h', `${Math.round(vv.height)}px`);
    root.style.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`);
    root.classList.toggle('kb-open', vv.height < tallest * 0.75);
  };
  set();
  vv.addEventListener('resize', set);
  vv.addEventListener('scroll', set);
}
