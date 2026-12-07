const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const store = require('../db/store');
const { QUOTES, HELPLINES, WELLNESS_GUIDES, SELF_CARE_REMINDERS } = require('../data/content');
const aiChat = require('../services/aiChat');
const sec = require('../services/security');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

// Used to keep login timing the same for unknown emails.
const DUMMY_HASH = hashPassword('not-a-real-password');

function verifyPassword(password, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(key, 'hex');
  return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
}

// ---------- Auth (Register / Login / Guest) with server-side sessions ----------
const authLimiter = sec.rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Too many sign-in attempts. Please try again in a few minutes.',
});

function publicUser(user) {
  return { id: String(user.id), name: user.name, email: user.email };
}

router.post('/auth/register', authLimiter, (req, res) => {
  const { name, email, password } = req.body || {};
  const cleanName = sec.cleanText(name, 60);
  const cleanEmail = sec.cleanText(email, 120).toLowerCase();
  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
  }
  if (!sec.EMAIL_RE.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  const pwError = sec.validatePassword(password);
  if (pwError) return res.status(400).json({ error: pwError });

  const existing = store.findWhere('users', (u) => u.email === cleanEmail, { limit: 1 });
  if (existing.length) {
    return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
  }
  const user = store.insert('users', {
    name: cleanName,
    email: cleanEmail,
    password_hash: hashPassword(password),
  });
  const token = sec.createSession(user.id);
  res.status(201).json({ user: publicUser(user), token });
});

router.post('/auth/login', authLimiter, (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = sec.cleanText(email, 120).toLowerCase();
  if (!cleanEmail || typeof password !== 'string' || password.length > 100) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const lockedFor = sec.loginLockedFor(req, cleanEmail);
  if (lockedFor > 0) {
    res.set('Retry-After', String(lockedFor));
    return res.status(429).json({
      error: `Too many failed attempts. Try again in ${Math.ceil(lockedFor / 60)} minute(s).`,
    });
  }
  const user = store.findWhere('users', (u) => u.email === cleanEmail, { limit: 1 })[0];
  // Always run the hash check (even for unknown emails) so response time
  // does not reveal whether an account exists.
  const ok = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) {
    sec.recordLoginFailure(req, cleanEmail);
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  sec.clearLoginFailures(req, cleanEmail);
  const token = sec.createSession(user.id);
  res.json({ user: publicUser(user), token });
});

// Guest mode: each guest gets their OWN private id + token, so guests can
// never see each other's data (previously all guests shared one "guest" id).
router.post('/auth/guest', authLimiter, (req, res) => {
  const guestId = `guest-${crypto.randomBytes(8).toString('hex')}`;
  const token = sec.createSession(guestId, { guest: true });
  res.status(201).json({ user: { id: guestId, name: 'Guest', email: 'Guest Access Mode' }, token });
});

// Lets the browser check that its saved token is still valid on page load.
router.get('/auth/me', sec.requireAuth, (req, res) => {
  if (req.auth.guest) {
    return res.json({ user: { id: req.auth.userId, name: 'Guest', email: 'Guest Access Mode' } });
  }
  const user = store.findWhere('users', (u) => String(u.id) === req.auth.userId, { limit: 1 })[0];
  if (!user) return res.status(401).json({ error: 'Session is no longer valid.' });
  res.json({ user: publicUser(user) });
});

router.post('/auth/logout', sec.requireAuth, (req, res) => {
  sec.destroySession(req.auth.token);
  res.status(204).end();
});

// ---------- Quotes, Guides, Reminders & Resources ----------
router.get('/quotes/random', (req, res) => {
  const item = QUOTES[Math.floor(Math.random() * QUOTES.length)];
  res.json({ quote: item.text, author: item.author });
});

router.get('/guides', (req, res) => {
  res.json({ guides: WELLNESS_GUIDES });
});

router.get('/reminders', (req, res) => {
  res.json({ reminders: SELF_CARE_REMINDERS });
});

router.get('/helplines', (req, res) => {
  res.json({ helplines: HELPLINES });
});

// ---------- Chat support ----------

// Lets the frontend show an honest "AI-powered" vs "Safe mode" badge before
// the person even sends a message.
router.get('/chat/status', (req, res) => {
  res.json(aiChat.status());
});

// Chat history is keyed by a random, unguessable id the browser generates and
// keeps in localStorage. We only accept well-formed ids, so nobody can read
// another visitor's chat by guessing a short or common value.
const CHAT_ID_RE = /^[A-Za-z0-9-]{16,64}$/;
const chatLimiter = sec.rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: "You're sending messages very quickly. Take a breath and try again in a moment.",
});

router.get('/chat/:sessionId', (req, res) => {
  if (!CHAT_ID_RE.test(req.params.sessionId)) return res.json({ messages: [] });
  const rows = store.findWhere(
    'chat_messages',
    (row) => row.session_id === req.params.sessionId,
    { limit: 100 }
  ).reverse();
  res.json({ messages: rows });
});

router.post('/chat', chatLimiter, async (req, res) => {
  const { message, sessionId } = req.body || {};
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Message is required.' });
  }
  if (typeof sessionId !== 'string' || !CHAT_ID_RE.test(sessionId)) {
    return res.status(400).json({ error: 'Invalid chat session.' });
  }
  const cleanMessage = sec.cleanText(message, 600);
  if (!cleanMessage) return res.status(400).json({ error: 'Message is required.' });
  const sid = sessionId;

  // Build recent conversation history for this session so the AI (when
  // enabled) has real context, not just the single latest message.
  const priorRows = store
    .findWhere('chat_messages', (row) => row.session_id === sid, { limit: 16 })
    .reverse();
  const history = priorRows.map((row) => ({ role: row.role, text: row.text }));

  try {
    const { reply, quickReplies, source } = await aiChat.getReply(cleanMessage, history);

    store.insert('chat_messages', { session_id: sid, role: 'user', text: cleanMessage });
    store.insert('chat_messages', { session_id: sid, role: 'bot', text: reply, source });

    res.json({ reply, quickReplies, source });
  } catch (err) {
    console.error('[chat] unexpected error:', err);
    res.status(500).json({
      reply: "I'm having trouble connecting right now — please check the Resources section if you need support urgently.",
      quickReplies: ['Show me helplines'],
      source: 'error',
    });
  }
});

router.delete('/chat/:sessionId', (req, res) => {
  if (CHAT_ID_RE.test(req.params.sessionId)) {
    store.removeWhere('chat_messages', (row) => row.session_id === req.params.sessionId);
  }
  res.status(204).end();
});

// ---------- Mood tracker (8 Core Emotions + backwards compatibility) ----------
const MOOD_SCORES = {
  happy: 5,
  amazing: 5,
  good: 4,
  neutral: 3,
  okay: 3,
  restless: 2,
  stressed: 2,
  anxious: 2,
  low: 2,
  overwhelmed: 1,
  sad: 1,
  awful: 1,
};

// Every route below requires a valid session. The user id is taken from the
// session on the server, NEVER from the request body or query string, so one
// user cannot read or change another user's data.
router.use(['/moods', '/journal', '/breathing', '/selfcare'], sec.requireAuth);

function owns(row, req) {
  return row && String(row.user_id) === req.auth.userId;
}

router.post('/moods', (req, res) => {
  const { mood, note } = req.body || {};
  const key = typeof mood === 'string' ? mood.trim().toLowerCase() : '';
  if (!key || !Object.prototype.hasOwnProperty.call(MOOD_SCORES, key)) {
    return res.status(400).json({ error: 'A valid mood is required.' });
  }
  const entry = store.insert('moods', {
    user_id: req.auth.userId,
    mood: key,
    score: MOOD_SCORES[key],
    note: sec.cleanText(note, 300) || null,
  });
  res.status(201).json({ entry });
});

router.get('/moods', (req, res) => {
  const entries = store
    .findWhere('moods', (m) => owns(m, req), { limit: 30 })
    .reverse();
  res.json({ entries });
});

router.delete('/moods/:id', (req, res) => {
  const row = store.findWhere('moods', (m) => String(m.id) === req.params.id, { limit: 1 })[0];
  // Same response whether the entry is missing or belongs to someone else.
  if (!owns(row, req)) return res.status(404).json({ error: 'Entry not found.' });
  store.remove('moods', row.id);
  res.status(204).end();
});

// ---------- Journal ----------
router.post('/journal', (req, res) => {
  const { title, content } = req.body || {};
  const cleanContent = sec.cleanText(content, 5000);
  if (!cleanContent) {
    return res.status(400).json({ error: 'Journal content is required.' });
  }
  const entry = store.insert('journal_entries', {
    user_id: req.auth.userId,
    title: sec.cleanText(title, 120) || 'Untitled entry',
    content: cleanContent,
  });
  res.status(201).json({ entry });
});

router.get('/journal', (req, res) => {
  const entries = store.findWhere('journal_entries', (j) => owns(j, req));
  res.json({ entries });
});

router.delete('/journal/:id', (req, res) => {
  const row = store.findWhere('journal_entries', (j) => String(j.id) === req.params.id, { limit: 1 })[0];
  if (!owns(row, req)) return res.status(404).json({ error: 'Entry not found.' });
  store.remove('journal_entries', row.id);
  res.status(204).end();
});

// ---------- Breathing sessions (per-user streak / stats) ----------
router.post('/breathing', (req, res) => {
  const seconds = Number(req.body?.duration_seconds);
  const duration = Number.isFinite(seconds) ? Math.max(0, Math.min(3600, Math.round(seconds))) : 0;
  store.insert('breathing_sessions', { user_id: req.auth.userId, duration_seconds: duration });
  const { count } = store.statsWhere('breathing_sessions', (r) => owns(r, req), 'duration_seconds');
  res.status(201).json({ totalSessions: count });
});

router.get('/breathing/stats', (req, res) => {
  const { count, sum } = store.statsWhere('breathing_sessions', (r) => owns(r, req), 'duration_seconds');
  res.json({ totalSessions: count, totalSeconds: sum });
});

// ---------- Daily Self-Care & Hydration Tracker ----------
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

// Keep only the known numeric fields, clamped to the 1-10 / 0-100 ranges the UI uses.
function sanitizeWellness(input, previous) {
  const out = { ...(previous || {}) };
  for (const k of ['sleep', 'energy', 'focus', 'calm', 'social']) {
    const n = Number(input[k]);
    if (Number.isFinite(n)) out[k] = Math.max(0, Math.min(10, Math.round(n)));
  }
  const score = Number(input.score);
  if (Number.isFinite(score)) out.score = Math.max(0, Math.min(100, Math.round(score)));
  if (typeof input.saved === 'boolean') out.saved = input.saved;
  return out;
}

router.get('/selfcare', (req, res) => {
  const date = todayKey();
  const userId = req.auth.userId;
  const rows = store.findWhere(
    'selfcare_logs',
    (r) => r.date === date && String(r.user_id) === userId,
    { limit: 1 }
  );
  const record = rows[0] || {
    date,
    water_glasses: 0,
    completed_habits: [],
    wellness_check: null,
    focus_sprints: 0,
  };
  res.json({
    date: record.date,
    waterGlasses: record.water_glasses || 0,
    completedHabits: Array.isArray(record.completed_habits) ? record.completed_habits : [],
    wellnessCheck: record.wellness_check || null,
    focusSprints: Number(record.focus_sprints || 0),
  });
});

router.post('/selfcare', (req, res) => {
  const date = todayKey();
  const userId = req.auth.userId;
  const { waterGlasses, completedHabits, wellnessCheck, focusSprints } = req.body || {};
  const existing = store.findWhere(
    'selfcare_logs',
    (r) => r.date === date && String(r.user_id) === userId,
    { limit: 1 }
  )[0];
  const nextWater =
    typeof waterGlasses === 'number'
      ? Math.max(0, Math.min(12, Math.round(waterGlasses)))
      : existing?.water_glasses || 0;
  const nextHabits = Array.isArray(completedHabits)
    ? completedHabits.filter((h) => typeof h === 'string' && h.length <= 40).slice(0, 20)
    : existing?.completed_habits || [];
  const nextWellness =
    wellnessCheck && typeof wellnessCheck === 'object' && !Array.isArray(wellnessCheck)
      ? sanitizeWellness(wellnessCheck, existing?.wellness_check)
      : existing?.wellness_check || null;
  const nextSprints =
    typeof focusSprints === 'number'
      ? Math.max(0, Math.min(100, Math.round(focusSprints)))
      : existing?.focus_sprints || 0;

  const saved = store.upsertWhere(
    'selfcare_logs',
    (r) => r.date === date && String(r.user_id) === userId,
    {
      user_id: userId,
      date,
      water_glasses: nextWater,
      completed_habits: nextHabits,
      wellness_check: nextWellness,
      focus_sprints: nextSprints,
    }
  );
  res.json({
    date: saved.date,
    waterGlasses: saved.water_glasses,
    completedHabits: saved.completed_habits,
    wellnessCheck: saved.wellness_check,
    focusSprints: saved.focus_sprints,
  });
});

module.exports = router;
