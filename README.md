# Mind Haven — Mental Health Supporter

A full-stack digital platform for emotional support, self-care, mood tracking,
and mental well-being for students, young adults, and working professionals
(Vasireddy Venkatadri Institute of Technology — B. Tech CSE – AI & DS, Batch No.: CB4),
aligned with UN Sustainable Development Goal (SDG) 3: Good Health and Well-Being.

Live features: an interactive Flowchart Wellness Pathway, mood tracking with a
color-coded history chart & entry management, a paced 4–4–6 guided breathing
exercise with live countdown ring, interactive 5–4–3–2–1 sensory grounding,
offline-ready relaxing ambient music soundscapes, a private journal (create &
delete), a **hybrid AI / multi-turn problem-solving support chat** with a
deterministic crisis safety net, daily affirmations, water hydration tracker
(0/8 glasses) & self-care reminders, educational wellness & stress management
guides, and a verified emergency helpline directory — all backed by persistent
JSON storage, not mock data.

---

## Tech stack

| Layer      | Technology                                   |
|------------|-----------------------------------------------|
| Frontend   | HTML5, CSS3 (custom design system), vanilla JS |
| Backend    | Node.js, Express                              |
| Database   | A small JSON-file-backed store (`db/store.js`) |
| AI chat    | Anthropic API (`claude-sonnet-5`) — optional, with a rule-based fallback |

No build step, no framework tooling, and no native/compiled dependencies —
`npm install` only pulls in Express, so it works on any machine with Node
installed, even without a C++ build toolchain (Visual Studio Build Tools /
Xcode Command Line Tools). Data still persists across restarts, it's just
stored in `db/mindhaven.json` instead of a `.sqlite` file.

---

## Project structure

```
mind-haven/
├── server.js                # Express app entry point (+ zero-dep .env loader)
├── package.json
├── .env.example              # copy to .env to enable the AI chat model
├── db/
│   └── store.js              # JSON-file-backed data store (no native deps)
│                             #   (atomic writes: temp file + rename)
├── data/
│   └── content.js            # Quotes, helplines, crisis gate, rule-based chat
├── services/
│   ├── aiChat.js             # Hybrid chat engine (crisis gate → AI → rules)
│   └── security.js           # Sessions, rate limiting, login lockout, validation
├── routes/
│   └── api.js                # REST API (moods, journal, chat, quotes, helplines)
└── public/                   # Static frontend
    ├── index.html
    ├── css/style.css
    └── js/app.js              # includes the floating chat widget
```

---

## How to run it

**Requirements:** Node.js 18+ (comes with npm).

```bash
# 1. Move into the project folder
cd mind-haven

# 2. Install dependencies
npm install

# 3. Start the server
npm start
```

Then open **http://localhost:3000** in your browser. That's it — the data
file (`db/mindhaven.json`) is created automatically on first run, so mood
entries, journal entries, and chat history persist between restarts.

To use a different port: `PORT=4000 npm start`.

### Enabling the real AI model (recommended for the demo)

Out of the box the chat runs in **Smart support mode**: safe, pre-written
replies chosen by keyword rules. It works with zero setup, but it is not a
real AI, so it can misunderstand unusual messages. To switch on a genuine AI
model (a free key is enough):

1. In the `mind-haven` folder, copy `.env.example` to a new file named exactly `.env`
   (Windows: `copy .env.example .env`).
2. Get a free key from Google Gemini (https://aistudio.google.com/apikey) or Groq
   (https://console.groq.com/keys) and paste it after `GEMINI_API_KEY=` or `GROQ_API_KEY=`.
3. Stop the server (Ctrl + C) and run `npm start` again.
4. Open the chat: the badge at the top changes to **AI-powered companion**.

The crisis safety gate still runs **before** the AI on every message. If the AI
call ever fails (no internet, rate limit, bad key), the chat drops back to Smart
support mode instead of breaking, and the terminal prints the reason.

## API reference

| Method | Route                 | Purpose                          |
|--------|------------------------|-----------------------------------|
| GET    | `/api/quotes/random`   | Get a random affirmation          |
| GET    | `/api/guides`          | List mental health & coping guides |
| GET    | `/api/reminders`       | List self-care reminders          |
| GET    | `/api/helplines`       | List emergency helplines          |
| GET    | `/api/chat/status`     | Whether AI mode is on + model name |
| GET    | `/api/chat/:sessionId` | Chat history for a browser session |
| POST   | `/api/chat`             | Send a message, get a support reply |
| DELETE | `/api/chat/:sessionId` | Clear chat history for a session  |
| POST   | `/api/auth/register`    | Create account → returns session token |
| POST   | `/api/auth/login`       | Sign in → returns session token (5 failed tries = 15 min lock) |
| POST   | `/api/auth/guest`       | Start a private guest session (own id + token) |
| GET    | `/api/auth/me`          | Check the saved token is still valid |
| POST   | `/api/auth/logout`      | End the session on the server |

**The routes below need `Authorization: Bearer <token>`** and only ever touch the signed-in user's own data.

| Method | Route                 | Purpose                          |
|--------|------------------------|-----------------------------------|
| POST   | `/api/moods`            | Log a mood entry                  |
| GET    | `/api/moods`            | Get recent mood history           |
| DELETE | `/api/moods/:id`        | Delete a mood entry               |
| POST   | `/api/journal`          | Save a journal entry              |
| GET    | `/api/journal`          | Get all journal entries           |
| DELETE | `/api/journal/:id`      | Delete a journal entry            |
| POST   | `/api/breathing`        | Log a completed breathing session |
| GET    | `/api/breathing/stats`  | Get total sessions/time           |
| GET    | `/api/selfcare`         | Get today's hydration & habits    |
| POST   | `/api/selfcare`         | Update daily hydration & habits   |

---

## Security & privacy (what to say if a judge asks)

- **Server-side sessions.** Sign-in, registration and guest mode return a random 256-bit token. The server stores only its SHA-256 hash, so a leaked data file cannot be used to log in. Sessions expire (7 days for accounts, 1 day for guests) and `logout` ends them on the server.
- **Per-user access control.** The user id comes from the verified token, never from the request. Reading, adding or deleting another user's mood, journal, self-care or breathing data is not possible (deleting someone else's entry returns 404).
- **Private guests.** Every guest gets their own id, so guests cannot see each other's data.
- **Passwords.** scrypt + per-user salt, constant-time comparison, minimum 8 characters with a letter and a number. Unknown emails take the same time and give the same error as wrong passwords.
- **Brute-force protection.** 5 wrong passwords for one email from one IP locks that pair for 15 minutes; sign-in routes are also rate-limited, and chat is limited to 20 messages/minute.
- **Input validation.** Emails, names, mood values, journal length (5000), notes (300) and numeric ranges are checked on the server; request bodies are capped at 50 KB.
- **Chat.** The crisis gate still runs before any AI. Chat history uses a random, unguessable browser id and malformed ids are rejected.
- **Honest limits (prototype level).** Data lives in a JSON file (fine for a demo, use PostgreSQL for many users), rate limits are in memory and reset on restart, and the crisis check is keyword-based when AI is off. Serve over HTTPS in production.

---

## Chat architecture (this is the part worth walking judges through)

Every message goes through up to three layers, in this exact order:

1. **Crisis gate** (`data/content.js: checkCrisis`) — a deterministic
   keyword check. If it matches, a fixed, pre-written response with real
   helpline numbers is returned immediately, and *neither* the AI model nor
   the rule engine is ever consulted for that turn. A safety-critical
   response shouldn't depend on a model's judgement call, or be talkable
   around with clever phrasing.
2. **AI model** (`services/aiChat.js`) — only used if `ANTHROPIC_API_KEY` is
   set. The model is given the recent conversation history for real
   context, a short system prompt keeping it warm and non-clinical, and is
   itself instructed to hand off to the crisis copy as a second layer of
   defense.
3. **Rule-based fallback** (`data/content.js: findChatResponse`) — used
   whenever no API key is set, or the AI call fails for any reason. This
   keeps the chat fully functional offline or without any API key at all.

The chat widget shows an honest status badge ("AI-powered" vs "Safe mode")
so it's never pretending to be smarter than it is.

---

## Design notes (for your presentation/demo)

- **Signature visual:** a "breathing orb" — concentric rings that literally
  expand and contract on the same 4-4-6 rhythm used in the guided breathing
  exercise. It appears in the logo, hero section, the breathing panel, and
  now the floating chat button too, so the interaction the app teaches is
  visible everywhere, not just in one exercise.
- **Palette:** a "dawn" gradient (lavender → peach) for the light sections and
  a deep plum-night for the quote/resources sections, meant to evoke the
  emotional arc the app supports — heavy to lighter — rather than a generic
  clinical blue/white.
- **Typography:** Fraunces (warm serif) for headings, Manrope for body text,
  IBM Plex Mono for small data labels (timestamps, badges).
- **Safety-first chat:** the support chat is transparent about what it is —
  labelled with a live status badge, never pretending to be a therapist —
  and any crisis-related language is answered with real helpline numbers
  via a deterministic gate, not a model's discretion.

## Suggested demo flow for judges

1. Open the hero — point out the breathing orb as the app's visual signature,
   and that it's echoed in the new floating chat button too.
2. Log a mood in **Mood Tracker** and show the chart updating live.
3. Run the **Breathing** exercise and let the orb pace one full cycle.
4. Write a line in the **Journal**, then stop and restart the server
   (`Ctrl+C`, `npm start`) and refresh the page — the entry is still there.
   That proves real backend persistence, not local-only browser storage.
5. Open the **floating chat companion** (bottom-right, anywhere on the
   page). Type something like "I'm stressed about exams" and point out the
   status badge showing whether it's running on the AI model or the safe
   fallback, the typing indicator, and the quick-reply chips. Then show the
   crisis-keyword path briefly, and explain the three-layer safety design
   (see "Chat architecture" above) — this is the strongest technical talking
   point in the whole project.
6. Close on **Resources** — real, verified helpline numbers.

## Team

- Thadiparthi Kavya Sree (24BQ1A54G3)
- Vemuri Indira (24BQ1A54I3)
- Shaik Gousbi (24BQ1A54E6)
- Shaik Hafsa Parveen (24BQ1A54E7)
- Tammishetty Lakshmi Charitha (24BQ1A54G1)

**Batch No.:** CB4 · **Under the Guidance of:** Mr. Kommu Bhushanm
**Institution:** Vasireddy Venkatadri Institute of Technology (VVIT) — B. Tech CSE – AI & DS
