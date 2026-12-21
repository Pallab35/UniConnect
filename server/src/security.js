// Security settings for the whole server: safe HTTP headers (Content Security Policy and friends),
// which websites may call the API (CORS), limits on how fast someone can send requests, and
// clean-up of request data so it cannot be used to change a database query.
// Nothing here makes the app unbreakable, but each part closes a common way in.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const jwt = require('jsonwebtoken');

// Render sets RENDER=true on its servers, so the live site counts as production even without NODE_ENV
const PROD = () => process.env.NODE_ENV === 'production' || !!process.env.RENDER;
const num = (name, def) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : def;
};

// ---------- secrets ----------
const WEAK = new Set(['', 'change_me', 'changeme', 'secret', 'test-secret', 'jwt_secret', 'your_jwt_secret']);

// Stops the server when the login secret is missing or a known placeholder (anyone could then
// make their own login tokens), and warns when it is short.
function checkSecrets(log = console) {
  const s = process.env.JWT_SECRET || '';
  if (WEAK.has(s.trim().toLowerCase()) && (PROD() || !s)) {
    log.error('[Security] JWT_SECRET is missing or a placeholder. Set a long random value (see README: "Security").');
    return false;
  }
  if (s.length < 32) log.warn('[Security] JWT_SECRET is shorter than 32 characters. Use a long random value in production.');
  return true;
}

// ---------- allowed websites (CORS) ----------
// The built app is served by this same server, so in production only that address may use the API.
// CLIENT_ORIGIN adds more (comma separated), e.g. a separate front-end address.
// During development the Vite page (any localhost port) may use it too.
const extraOrigins = () => (process.env.CLIENT_ORIGIN || '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/;
const originAllowed = (origin) => {
  if (!origin) return true; // same-origin requests, the mobile app shell, curl
  if (extraOrigins().includes(origin)) return true;
  return !PROD() && LOCAL.test(origin);
};
// cors() callback: same address as the server is always fine (the browser sends Origin on some same-origin requests)
const corsOptions = (req, cb) => {
  const origin = req.headers.origin;
  const self = origin && req.headers.host && origin.replace(/^https?:\/\//, '') === req.headers.host;
  cb(null, { origin: self || originAllowed(origin) ? origin || false : false, credentials: true, maxAge: 600 });
};

// ---------- Content Security Policy ----------
// index.html has one small inline script (it starts loading the feed early). Instead of allowing
// every inline script, only that exact script is allowed, by its SHA-256 fingerprint.
const inlineHashes = (htmlFile) => {
  try {
    const html = fs.readFileSync(htmlFile, 'utf8');
    return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
      .map((m) => `'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  } catch {
    return [];
  }
};

const GOOGLE = 'https://accounts.google.com';
function headers(indexHtml) {
  const hashes = inlineHashes(indexHtml);
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        // wasm-unsafe-eval: the photo and video converters are WebAssembly.
        // unsafe-eval: the HEIC photo converter (libheif) builds a few functions at run time.
        // No inline scripts other than the one fingerprinted above.
        scriptSrc: ["'self'", ...hashes, "'wasm-unsafe-eval'", "'unsafe-eval'", `${GOOGLE}/gsi/client`],
        // React sets some styles directly on elements, and Google's sign-in button adds its own
        styleSrc: ["'self'", "'unsafe-inline'", `${GOOGLE}/gsi/style`],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com'],
        mediaSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'data:', 'blob:', (req) => (PROD() ? `wss://${req.headers.host}` : `wss://${req.headers.host} ws://${req.headers.host}`), `${GOOGLE}/gsi/`],
        workerSrc: ["'self'", 'blob:'],
        childSrc: ["'self'", 'blob:'],
        frameSrc: [`${GOOGLE}/gsi/`],
        manifestSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"], // nobody can show the app inside their own page (clickjacking)
        ...(PROD() && { upgradeInsecureRequests: [] }),
      },
    },
    // the Google sign-in pop-up needs to talk back to this page
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    // Google sign-in checks which site the button is on, which needs the page's address (not the full path)
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    strictTransportSecurity: PROD() ? { maxAge: 31536000, includeSubDomains: true } : false,
  });
}

// camera and microphone only for this site (calls), no location, payment or USB access at all
const permissions = (req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), interest-cohort=()');
  next();
};

// ---------- request data clean-up (NoSQL injection) ----------
// JSON can carry objects like {"$ne": null} where the app expects a string; inside a database
// query that would mean "anything". Keys starting with $ or containing a dot are removed.
const scrub = (v, depth = 0) => {
  if (depth > 20 || !v || typeof v !== 'object' || Buffer.isBuffer(v)) return v;
  if (Array.isArray(v)) {
    v.forEach((x, i) => { v[i] = scrub(x, depth + 1); });
    return v;
  }
  for (const k of Object.keys(v)) {
    if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype') delete v[k];
    else v[k] = scrub(v[k], depth + 1);
  }
  return v;
};
const sanitize = (req, res, next) => {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) scrub(req.body);
  next();
};

// ---------- rate limits ----------
// Counted per logged-in person when the request carries a valid login, otherwise per network address.
// Many students share one campus address, so limits on logged-in use are per person.
const who = (req) => {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    try {
      const p = jwt.verify(h.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] });
      if (p && p.id) return 'u:' + p.id;
    } catch { /* not logged in: use the address */ }
  }
  return 'ip:' + ipKeyGenerator(req.ip || '');
};
const tooMany = (msg) => (req, res) => res.status(429).json({ error: msg });
const limiter = (opts) => rateLimit({ standardHeaders: 'draft-7', legacyHeaders: false, validate: { trustProxy: false, xForwardedForHeader: false }, ...opts });

let made = null;
const limits = () => made || (made = {
  // every change (posting, liking, messaging...): plenty for a person, stops scripts flooding the app
  writes: limiter({
    windowMs: 60 * 1000, limit: num('RATE_WRITES_PER_MIN', 120), keyGenerator: who,
    skip: (req) => req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' || req.path.startsWith('/auth/'), // logins have their own limits
    handler: tooMany('You are doing that too fast. Please wait a minute and try again.'),
  }),
  // reading: generous (a feed loads many photos), but stops someone downloading everything
  reads: limiter({
    windowMs: 60 * 1000, limit: num('RATE_READS_PER_MIN', 1500), keyGenerator: who,
    skip: (req) => req.method !== 'GET',
    handler: tooMany('Too many requests. Please wait a minute and try again.'),
  }),
  // logging in and signing up: stops password guessing
  login: limiter({
    windowMs: 15 * 60 * 1000, limit: num('RATE_LOGIN_PER_15MIN', 10),
    skipSuccessfulRequests: true, // only wrong passwords count
    // per account and network address, so someone elsewhere cannot lock you out of your account
    keyGenerator: (req) => 'login:' + String((req.body && req.body.login) || '').toLowerCase().slice(0, 100) + '|' + ipKeyGenerator(req.ip || ''),
    handler: tooMany('Too many wrong passwords. Please wait 15 minutes and try again.'),
  }),
  // and per account from anywhere, so spreading guesses over many addresses does not help much
  account: limiter({
    windowMs: 15 * 60 * 1000, limit: num('RATE_ACCOUNT_PER_15MIN', 50),
    skipSuccessfulRequests: true,
    keyGenerator: (req) => 'acct:' + String((req.body && req.body.login) || '').toLowerCase().slice(0, 100),
    handler: tooMany('Too many wrong passwords for this account. Please wait 15 minutes and try again.'),
  }),
  auth: limiter({
    windowMs: 15 * 60 * 1000, limit: num('RATE_AUTH_PER_15MIN', 100),
    skip: (req) => req.method !== 'POST', // only sign-in attempts, not loading the sign-in page
    keyGenerator: (req) => 'ip:' + ipKeyGenerator(req.ip || ''),
    handler: tooMany('Too many sign-in attempts from your network. Please wait 15 minutes and try again.'),
  }),
  signup: limiter({
    windowMs: 60 * 60 * 1000, limit: num('RATE_SIGNUP_PER_HOUR', 20),
    keyGenerator: (req) => 'ip:' + ipKeyGenerator(req.ip || ''),
    handler: tooMany('Too many new accounts from your network. Please try again later.'),
  }),
  // big uploads (videos)
  uploads: limiter({
    windowMs: 60 * 60 * 1000, limit: num('RATE_UPLOADS_PER_HOUR', 30), keyGenerator: who,
    handler: tooMany('You have uploaded a lot of videos. Please try again in an hour.'),
  }),
});
// tests: start counting again
limits.reset = () => { made = null; };

// ---------- errors ----------
// Never send stack traces or database messages to the browser: they help an attacker map the app.
// eslint-disable-next-line no-unused-vars
const errors = (err, req, res, next) => {
  if (res.headersSent) return res.end();
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request could not be read' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too large to upload' });
  if (err.status && err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'The request could not be read' });
  console.error('[Error]', req.method, req.originalUrl.split('?')[0], err && err.stack ? err.stack : err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
};

module.exports = { PROD, checkSecrets, corsOptions, originAllowed, headers, permissions, sanitize, scrub, limits, errors, inlineHashes };
