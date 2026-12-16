export function Logo() {
  return (
    <span className="brand">
      <svg viewBox="0 0 270 305" width="26" height="30" aria-hidden="true">
        <defs>
          <linearGradient id="ucg" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="230" y2="0">
            <stop offset="0" stopColor="#1a7cff" />
            <stop offset="1" stopColor="#7b3dff" />
          </linearGradient>
        </defs>
        <circle cx="45" cy="42" r="39" fill="#1a7cff" />
        <circle cx="225" cy="42" r="39" fill="#7b3dff" />
        <path d="M45 128V165A90 90 0 0 0 225 165V128" fill="none" stroke="url(#ucg)" strokeWidth="86" strokeLinecap="round" />
      </svg>
      <span><span style={{ color: '#1a7cff' }}>Uni</span>Connect</span>
    </span>
  );
}