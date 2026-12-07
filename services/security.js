// Security helpers: server-side sessions, rate limiting and input validation.
// Dependency-free on purpose (keeps `npm install` to just Express).

const crypto = require('crypto');
const store = require('../db/store');

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const GUEST_TTL_MS = 24 * 60 * 60 * 1000; // 1 day

// ---------------------------------------------------------------------------
// Sessions
// The browser gets a random token. Only a SHA-256 hash of it is stored on the
// server, so a leaked database file cannot be used to log in as someone.
// ---------------------------------------------------------------------------
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createSession(userId, { guest = false } = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  const ttl = guest ? GUEST_TTL_MS : SESSION_TTL_MS;
  store.insert('sessions', {
    token_hash: hashToken(token),
    user_id: String(userId),
    guest,
    expires_at: Date.now() + ttl,
  });
  return token;
}

function getSession(token) {
  if (typeof token !== 'string' || token.length !== 64) return null;
  const hash = hashToken(token);
  const row = store.findWhere('sessions', (s) => s.token_hash === hash, { limit: 1 })[0];
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    store.remove('sessions', row.id);
    return null;
  }
  return row;
}

function destroySession(token) {
  if (typeof token !== 'string') return;
  const hash = hashToken(token);
  store.removeWhere('sessions', (s) => s.token_hash === hash);
}

function purgeExpiredSessions() {
  store.removeWhere('sessions', (s) => s.expires_at < Date.now());
}

function bearerToken(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(header);
  return match ? match[1].toLowerCase() : null;
}

/** Express middleware: the user id comes ONLY from the verified session. */
function requireAuth(req, res, next) {
  const token = bearerToken(req);
  const session = token && getSession(token);
  if (!session) {
    return res.status(401).json({ error: 'Please sign in (or continue as guest) to use this feature.' });
  }
  req.auth = { userId: session.user_id, guest: Boolean(session.guest), token };
  next();
}

// ---------------------------------------------------------------------------
// Rate limiting (in-memory, fixed window)
// ---------------------------------------------------------------------------
const buckets = new Map();

function rateLimit({ windowMs, max, message, keyFn }) {
  return (req, res, next) => {
    const key = `${req.path}|${keyFn ? keyFn(req) : req.ip}`;
    const now = Date.now();
    let b = buckets.get(key);
    if (!b || b.reset < now) {
      b = { count: 0, reset: now + windowMs };
      buckets.set(key, b);
    }
    b.count += 1;
    if (b.count > max) {
      res.set('Retry-After', String(Math.ceil((b.reset - now) / 1000)));
      return res.status(429).json({ error: message || 'Too many requests. Please slow down.' });
    }
    next();
  };
}

// Failed-login lockout: 5 wrong passwords for one email (from one IP) locks
// that combination for 15 minutes.
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const loginFails = new Map();

function loginKey(req, email) {
  return `${req.ip}|${email}`;
}

function loginLockedFor(req, email) {
  const rec = loginFails.get(loginKey(req, email));
  if (!rec || rec.until < Date.now()) return 0;
  return rec.count >= LOGIN_MAX_FAILS ? Math.ceil((rec.until - Date.now()) / 1000) : 0;
}

function recordLoginFailure(req, email) {
  const key = loginKey(req, email);
  const now = Date.now();
  const rec = loginFails.get(key);
  if (!rec || rec.until < now) loginFails.set(key, { count: 1, until: now + LOGIN_LOCK_MS });
  else rec.count += 1;
}

function clearLoginFailures(req, email) {
  loginFails.delete(loginKey(req, email));
}

// Keep the in-memory maps from growing forever.
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k);
  for (const [k, r] of loginFails) if (r.until < now) loginFails.delete(k);
  purgeExpiredSessions();
}, 10 * 60 * 1000).unref();

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // strip control characters, keep newlines/tabs
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  if (password.length > 100) return 'Password is too long (max 100 characters).';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

module.exports = {
  createSession,
  getSession,
  destroySession,
  requireAuth,
  bearerToken,
  rateLimit,
  loginLockedFor,
  recordLoginFailure,
  clearLoginFailures,
  EMAIL_RE,
  cleanText,
  validatePassword,
};
