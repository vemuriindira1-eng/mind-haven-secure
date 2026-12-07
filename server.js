const fs = require('fs');
const express = require('express');
const path = require('path');
const apiRouter = require('./routes/api');

// Minimal, dependency-free .env loader (keeps `npm install` to just Express).
// Only sets a variable if it isn't already set in the real environment, so
// real env vars (e.g. on a hosting platform) always win.
(function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf-8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
})();

const app = express();
const PORT = process.env.PORT || 3000;

// Basic security headers (a small, dependency-free alternative to helmet).
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
  });
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});

// Small body limit: journal entries are capped at 5000 characters anyway.
app.use(express.json({ limit: '50kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api', apiRouter);

// Return JSON (not an HTML stack trace) for bad JSON bodies and other errors.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid request.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That is too large to save.' });
  }
  console.error('[server] unexpected error:', err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

app.listen(PORT, () => {
  const aiStatus = process.env.ANTHROPIC_API_KEY
    ? `AI chat: ON (${process.env.CHAT_MODEL || 'claude-sonnet-5'})`
    : 'AI chat: OFF — running on the rule-based fallback (set ANTHROPIC_API_KEY to enable)';
  console.log(`\n  Mind Haven is running → http://localhost:${PORT}`);
  console.log(`  ${aiStatus}\n`);
});
