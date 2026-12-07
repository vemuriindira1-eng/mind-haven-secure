// ============================================================================
// Mental Health Supporter (Mind Haven) — Frontend Application
// Connects to the Node.js + Express + JSON-file-backed backend under /api
// ============================================================================

const API = "/api";
const USER_STORAGE_KEY = "mindhaven_user";
const SESSION_KEY = "mindhaven_session_id";
const TOKEN_STORAGE_KEY = "mindhaven_token";

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = String(str ?? "");
  return div.innerHTML;
}

function formatLocalDate(ts) {
  if (!ts) return "";
  const normalized =
    typeof ts === "string" && !ts.includes("T") && !ts.endsWith("Z")
      ? `${ts.replace(" ", "T")}Z`
      : ts;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? String(ts) : date.toLocaleString();
}

function getSessionId() {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}
const sessionId = getSessionId();

/* ---------------------------- User / Guest State ------------------------- */

let currentUser = null;
try {
  currentUser = JSON.parse(localStorage.getItem(USER_STORAGE_KEY) || "null");
} catch (err) {
  currentUser = null;
}

// The server issues a session token at sign-in / guest start. Every request for
// private data (moods, journal, self-care, breathing) sends it, and the server
// decides who the user is from that token — never from anything we put in the
// request body.
let authToken = localStorage.getItem(TOKEN_STORAGE_KEY) || null;
// Older versions saved a user with no token; that can't be trusted any more.
if (currentUser && !authToken) {
  currentUser = null;
  localStorage.removeItem(USER_STORAGE_KEY);
}

function authFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return fetch(url, { ...options, headers }).then((res) => {
    if (res.status === 401 && authToken) expireSession();
    return res;
  });
}

function clearSession() {
  currentUser = null;
  authToken = null;
  localStorage.removeItem(USER_STORAGE_KEY);
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

// Called when the server says our session is no longer valid (expired / logged out elsewhere).
function expireSession() {
  clearSession();
  syncAuthHeader();
  openAuth("login");
  authError.textContent = "Your session expired. Please sign in again.";
}

function firstName() {
  if (!currentUser || !currentUser.name) return "Guest";
  return currentUser.name.trim().split(/\s+/)[0];
}

/* ---------------------------- View Navigation ---------------------------- */

const views = {
  home: document.getElementById("view-home"),
  auth: document.getElementById("view-auth"),
  dashboard: document.getElementById("view-dashboard"),
  resources: document.getElementById("view-resources"),
  emergency: document.getElementById("view-emergency"),
  profile: document.getElementById("view-profile"),
};

const navLoggedOut = document.getElementById("navLoggedOut");
const navLoggedIn = document.getElementById("navLoggedIn");
const navUserGreeting = document.getElementById("navUserGreeting");
const dashWelcome = document.getElementById("dashWelcome");
const dashDatePill = document.getElementById("dashDatePill");

function syncAuthHeader() {
  const authed = Boolean(currentUser);
  navLoggedOut.hidden = authed;
  navLoggedIn.hidden = !authed;
  document.querySelectorAll(".nav-authed").forEach((el) => {
    el.hidden = !authed;
  });

  if (authed) {
    navUserGreeting.textContent = `Hi, ${firstName()}`;
    dashWelcome.textContent = `Welcome, ${firstName()}!`;
    document.getElementById("profileName").textContent = currentUser.name;
    document.getElementById("profileEmail").textContent =
      currentUser.email || "Testing in Guest Mode";
    document.getElementById("profileAvatar").textContent = firstName().charAt(0).toUpperCase();
  }

  dashDatePill.textContent =
    "📅 " +
    new Date().toLocaleDateString(undefined, {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
}

function navigateTo(route, scrollTargetId = null) {
  if ((route === "dashboard" || route === "profile") && !currentUser) {
    openAuth("register");
    return;
  }

  let viewKey = route;
  if (route === "about" || route === "features") {
    viewKey = "home";
  }

  Object.entries(views).forEach(([k, el]) => {
    el.hidden = k !== viewKey;
  });

  document.querySelectorAll(".nav-link").forEach((link) => {
    link.classList.toggle("is-active", link.dataset.route === route);
  });

  if (route === "about") {
    document.getElementById("about-overview")?.scrollIntoView({ behavior: "smooth" });
  } else if (route === "features") {
    document.getElementById("features-overview")?.scrollIntoView({ behavior: "smooth" });
  } else if (scrollTargetId) {
    setTimeout(() => {
      document.getElementById(scrollTargetId)?.scrollIntoView({ behavior: "smooth" });
    }, 60);
  } else {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

document.querySelectorAll("[data-route]").forEach((el) => {
  el.addEventListener("click", (e) => {
    e.preventDefault();
    navigateTo(el.dataset.route);
  });
});

document.querySelectorAll("[data-route-jump]").forEach((el) => {
  el.addEventListener("click", () => navigateTo(el.dataset.routeJump));
});

document.querySelectorAll("[data-open-dashboard]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const map = {
      mood: "moodSection",
      breathe: "breatheSection",
      journal: "journalSection",
      hydration: "hydrationSection",
    };
    const target = map[btn.dataset.openDashboard];
    if (!currentUser) {
      enterGuestMode(target);
      return;
    }
    navigateTo("dashboard", target);
  });
});

/* ---------------------------- Auth (Register / Login / Guest) ------------ */

let authMode = "register";
const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const authSubtitle = document.getElementById("authSubtitle");
const authNameField = document.getElementById("authNameField");
const authConfirmField = document.getElementById("authConfirmField");
const authSubmitBtn = document.getElementById("authSubmitBtn");
const authSwitchPrompt = document.getElementById("authSwitchPrompt");
const authSwitchBtn = document.getElementById("authSwitchBtn");
const authError = document.getElementById("authError");

function openAuth(mode = "register") {
  authMode = mode;
  const isReg = mode === "register";
  authTitle.textContent = isReg ? "Create Free Account" : "Welcome Back";
  authSubtitle.textContent = isReg
    ? "Join the Mental Health Supporter community"
    : "Sign in to your Mental Health Supporter space";
  authNameField.hidden = !isReg;
  authConfirmField.hidden = !isReg;
  document.getElementById("authName").required = isReg;
  document.getElementById("authConfirm").required = isReg;
  authSubmitBtn.textContent = isReg ? "Register" : "Sign In";
  authSwitchPrompt.textContent = isReg ? "Already registered?" : "New here?";
  authSwitchBtn.textContent = isReg ? "Sign in" : "Create account";
  authError.textContent = "";
  navigateTo("auth");
}

function setSessionUser(user, token, targetSection = null) {
  currentUser = user;
  authToken = token;
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  syncAuthHeader();
  refreshUserData();
  navigateTo("dashboard", targetSection);
}

async function enterGuestMode(targetSection = null) {
  try {
    const res = await fetch(`${API}/auth/guest`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "guest failed");
    setSessionUser(data.user, data.token, targetSection);
    return true;
  } catch (err) {
    showReminder("Couldn't start Guest Mode — make sure the server is running.");
    return false;
  }
}

authSwitchBtn.addEventListener("click", () => {
  openAuth(authMode === "register" ? "login" : "register");
});

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  authError.textContent = "";

  const name = document.getElementById("authName").value.trim();
  const email = document.getElementById("authEmail").value.trim();
  const password = document.getElementById("authPassword").value;
  const confirm = document.getElementById("authConfirm").value;

  if (authMode === "register") {
    if (!name) {
      authError.textContent = "Please enter your full name.";
      return;
    }
    if (password !== confirm) {
      authError.textContent = "Passwords do not match.";
      return;
    }
  }

  authSubmitBtn.disabled = true;
  try {
    const endpoint = authMode === "register" ? `${API}/auth/register` : `${API}/auth/login`;
    const payload = authMode === "register" ? { name, email, password } : { email, password };
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      authError.textContent = data.error || "Could not complete request.";
      return;
    }
    authForm.reset();
    setSessionUser(data.user, data.token);
    showReminder(`Welcome, ${firstName()}! Take a gentle moment to check in.`);
  } catch (err) {
    authError.textContent = "Server error — make sure `npm start` is running.";
  } finally {
    authSubmitBtn.disabled = false;
  }
});

document.getElementById("authGuestBtn").addEventListener("click", async () => {
  if (await enterGuestMode()) showReminder("Entered Guest Mode — all features are ready.");
});

function logoutUser() {
  // Tell the server to end the session (best effort), then forget it locally.
  if (authToken) {
    fetch(`${API}/auth/logout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${authToken}` },
    }).catch(() => {});
  }
  clearSession();
  syncAuthHeader();
  navigateTo("home");
}

document.getElementById("navLoginBtn").addEventListener("click", () => openAuth("login"));
document.getElementById("navSignupBtn").addEventListener("click", () => openAuth("register"));
document.getElementById("navLogoutBtn").addEventListener("click", logoutUser);
document.getElementById("profileSwitchBtn").addEventListener("click", logoutUser);

document.getElementById("heroGetStartedBtn").addEventListener("click", () => {
  if (currentUser) navigateTo("dashboard");
  else openAuth("register");
});
document.getElementById("heroEmergencyBtn").addEventListener("click", () => navigateTo("emergency"));
document.getElementById("dashFullMoodBtn").addEventListener("click", () => {
  document.getElementById("moodChartCard")?.scrollIntoView({ behavior: "smooth" });
});

/* ---------------------------- Quotes / Daily Affirmation ----------------- */

async function loadQuote() {
  try {
    const res = await fetch(`${API}/quotes/random`);
    const { quote, author } = await res.json();
    document.getElementById("heroQuoteText").textContent = `“${quote}”`;
    document.getElementById("heroQuoteAuthor").textContent = `— ${author || "Mind Haven"}`;
    document.getElementById("dashQuoteText").textContent = `“${quote}”`;
    document.getElementById("dashQuoteAuthor").textContent = `— ${author || "Mind Haven"}`;
  } catch (err) {
    /* keep default Dan Millman quote */
  }
}

document.getElementById("heroQuoteRefreshBtn").addEventListener("click", loadQuote);
document.getElementById("dashQuoteRefreshBtn").addEventListener("click", loadQuote);

/* ---------------------------- 8-Emotion Mood Tracker --------------------- */

const MOOD_META = {
  happy: { emoji: "😊", label: "Happy" },
  amazing: { emoji: "🤩", label: "Amazing" },
  good: { emoji: "🙂", label: "Good" },
  neutral: { emoji: "😐", label: "Neutral" },
  okay: { emoji: "😐", label: "Okay" },
  restless: { emoji: "😬", label: "Restless" },
  stressed: { emoji: "😣", label: "Stressed" },
  anxious: { emoji: "😰", label: "Anxious" },
  low: { emoji: "🙁", label: "Low" },
  overwhelmed: { emoji: "😵", label: "Overwhelmed" },
  sad: { emoji: "😔", label: "Sad" },
  awful: { emoji: "😞", label: "Awful" },
};

let selectedMood = null;
let latestMood = null;
const moodPicker = document.getElementById("moodPicker");
const moodStatus = document.getElementById("moodStatus");
const moodChart = document.getElementById("moodChart");
const moodRecent = document.getElementById("moodRecent");
const entryCount = document.getElementById("entryCount");
const moodInsights = document.getElementById("moodInsights");
const moodInsightsBadge = document.getElementById("moodInsightsBadge");
const todayCheckinBox = document.getElementById("todayCheckinBox");

moodPicker.addEventListener("click", (e) => {
  const btn = e.target.closest(".emotion-chip");
  if (!btn) return;
  document.querySelectorAll(".emotion-chip").forEach((b) => b.classList.remove("is-selected"));
  btn.classList.add("is-selected");
  selectedMood = btn.dataset.mood;
});

document.getElementById("logMoodBtn").addEventListener("click", async () => {
  if (!selectedMood) {
    moodStatus.textContent = "Select one of the 8 emotions above first.";
    return;
  }
  const note = document.getElementById("moodNote").value.trim();
  try {
    const res = await authFetch(`${API}/moods`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mood: selectedMood, note }),
    });
    if (!res.ok) throw new Error("save failed");
    moodStatus.textContent = "Mood logged. Thank you for checking in with yourself.";
    document.getElementById("moodNote").value = "";
    document.querySelectorAll(".emotion-chip").forEach((b) => b.classList.remove("is-selected"));
    selectedMood = null;
    loadMoods();
    maybeShowReminder();
  } catch (err) {
    moodStatus.textContent = "Couldn't save right now — check the server is running.";
  }
});

async function loadMoods() {
  try {
    const res = await authFetch(`${API}/moods`);
    const { entries } = await res.json();
    latestMood = entries && entries.length ? entries[entries.length - 1] : null;
    entryCount.textContent = `${entries.length} entr${entries.length === 1 ? "y" : "ies"}`;
    moodInsightsBadge.textContent = `${entries.length} check-in${entries.length === 1 ? "" : "s"}`;
    document.getElementById("profMoodCount").textContent = String(entries.length);

    if (!entries.length) {
      moodChart.innerHTML = `<p class="chart-empty">Your check-ins will appear here as bars so you can spot patterns.</p>`;
      moodRecent.innerHTML = "";
      moodInsights.textContent = "Log check-ins to track patterns";
      updateMoodInsightsPanel([]);
      todayCheckinBox.innerHTML = `
        <p class="muted-text">No check-in yet today.</p>
        <small>Select an emotion above to log your current mood!</small>`;
      return;
    }

    const avgScore = (
      entries.reduce((sum, e) => sum + Number(e.score || 3), 0) / entries.length
    ).toFixed(1);
    const latestMeta = MOOD_META[latestMood.mood] || { emoji: "🙂", label: latestMood.mood };
    moodInsights.textContent = `Avg ${avgScore}/5 · Latest: ${latestMeta.emoji} ${latestMeta.label}`;
    updateMoodInsightsPanel(entries);

    todayCheckinBox.innerHTML = `
      <span class="today-mood-pill">${latestMeta.emoji} ${escapeHtml(latestMeta.label)}</span>
      <small>${escapeHtml(latestMood.note || formatLocalDate(latestMood.created_at))}</small>`;

    moodChart.innerHTML = entries
      .map((e) => {
        const meta = MOOD_META[e.mood] || { emoji: "•", label: e.mood };
        return `<div class="chart-bar" data-mood="${escapeHtml(e.mood)}" data-emoji="${meta.emoji}" style="height:${e.score * 20}%" title="${escapeHtml(meta.label)} · ${escapeHtml(formatLocalDate(e.created_at))}"></div>`;
      })
      .join("");

    const recent = [...entries].reverse().slice(0, 4);
    moodRecent.innerHTML = recent
      .map((e) => {
        const meta = MOOD_META[e.mood] || { emoji: "", label: e.mood };
        return `
          <div class="mood-recent-item">
            <div class="mood-recent-info">
              <span class="mood-recent-tag">${meta.emoji} ${escapeHtml(meta.label)}</span>
              <span class="mood-recent-time">${escapeHtml(formatLocalDate(e.created_at))}</span>
              ${e.note ? `<span class="mood-recent-note">${escapeHtml(e.note)}</span>` : ""}
            </div>
            <button type="button" class="entry-delete-btn" data-mood-id="${e.id}" aria-label="Delete mood entry" title="Delete entry">✕</button>
          </div>`;
      })
      .join("");
  } catch (err) {
    moodChart.innerHTML = `<p class="chart-empty">Couldn't load mood history right now.</p>`;
  }
}

function updateMoodInsightsPanel(entries) {
  const posEl = document.getElementById("insPosBar");
  const neuEl = document.getElementById("insNeuBar");
  const lowEl = document.getElementById("insLowBar");
  const posPctEl = document.getElementById("insPosPct");
  const neuPctEl = document.getElementById("insNeuPct");
  const lowPctEl = document.getElementById("insLowPct");
  const tipEl = document.getElementById("insightTip");

  if (!entries.length) {
    posEl.style.width = "0%";
    neuEl.style.width = "0%";
    lowEl.style.width = "0%";
    posPctEl.textContent = "0%";
    neuPctEl.textContent = "0%";
    lowPctEl.textContent = "0%";
    tipEl.textContent = "Log 1 or more moods to unlock personalized emotional trend insights.";
    return;
  }

  let pos = 0;
  let neu = 0;
  let low = 0;
  const counts = {};
  entries.forEach((e) => {
    counts[e.mood] = (counts[e.mood] || 0) + 1;
    if (["happy", "amazing", "good"].includes(e.mood)) pos += 1;
    else if (["neutral", "okay"].includes(e.mood)) neu += 1;
    else low += 1;
  });

  const total = entries.length;
  const posPct = Math.round((pos / total) * 100);
  const neuPct = Math.round((neu / total) * 100);
  const lowPct = Math.max(0, 100 - posPct - neuPct);

  posEl.style.width = `${posPct}%`;
  neuEl.style.width = `${neuPct}%`;
  lowEl.style.width = `${lowPct}%`;
  posPctEl.textContent = `${posPct}%`;
  neuPctEl.textContent = `${neuPct}%`;
  lowPctEl.textContent = `${lowPct}%`;

  const topMood = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  if (["stressed", "anxious", "overwhelmed", "restless"].includes(topMood)) {
    tipEl.textContent = `Insight: "${topMood}" appears most often (${counts[topMood]}x). Try 4–4–6 Breathing + a 25m Focus Sprint.`;
  } else if (["sad", "low", "awful"].includes(topMood)) {
    tipEl.textContent = `Insight: Heavy feelings showed up ${low} time(s). Be gentle—try 5–4–3–2–1 Grounding, Private Journal, or Support Chat.`;
  } else if (posPct >= 50) {
    tipEl.textContent = `Insight: ${posPct}% of your check-ins are positive! Capture what's working well in your Private Journal.`;
  } else {
    tipEl.textContent = `Insight: Most frequent emotion is "${topMood}". Keep logging daily to spot helpful patterns.`;
  }
}

moodRecent.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-mood-id]");
  if (!btn) return;
  try {
    const res = await authFetch(`${API}/moods/${btn.dataset.moodId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("delete failed");
    loadMoods();
  } catch (err) {
    moodStatus.textContent = "Couldn't remove that mood entry right now.";
  }
});

/* ---------------------------- Water Hydration & Habits ------------------- */

const hydrationCountEl = document.getElementById("hydrationCount");
const hydrationBarFill = document.getElementById("hydrationBarFill");
const hydrationGlassesEl = document.getElementById("hydrationGlasses");
const selfcareChecklist = document.getElementById("selfcareChecklist");

let waterGlasses = 0;
let completedHabits = [];
let wellnessCheck = { sleep: 6, energy: 6, focus: 6, calm: 6, social: 6, score: 60 };
let focusSprintsToday = 0;
let allMoodEntriesCache = [];

function renderHydration() {
  hydrationCountEl.textContent = `${waterGlasses} / 8 Glasses`;
  hydrationBarFill.style.width = `${Math.min(100, (waterGlasses / 8) * 100)}%`;
  document.getElementById("profWaterCount").textContent = `${waterGlasses}/8`;
  let html = "";
  for (let i = 1; i <= 8; i++) {
    html += `<button type="button" class="hydration-glass${i <= waterGlasses ? " is-filled" : ""}" data-glass="${i}" aria-label="Set water intake to ${i} glasses"></button>`;
  }
  hydrationGlassesEl.innerHTML = html;
}

function renderSelfcareHabits() {
  document.querySelectorAll(".habit-pill").forEach((chip) => {
    chip.classList.toggle("is-done", completedHabits.includes(chip.dataset.habit));
  });
}

async function saveSelfcareState() {
  try {
    await authFetch(`${API}/selfcare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        waterGlasses,
        completedHabits,
        wellnessCheck,
        focusSprints: focusSprintsToday,
      }),
    });
  } catch (err) {
    /* ignore offline error */
  }
}

async function loadSelfcareState() {
  try {
    const res = await authFetch(`${API}/selfcare`);
    if (res.ok) {
      const data = await res.json();
      waterGlasses = Number(data.waterGlasses || 0);
      completedHabits = Array.isArray(data.completedHabits) ? data.completedHabits : [];
      if (data.wellnessCheck) wellnessCheck = data.wellnessCheck;
      focusSprintsToday = Number(data.focusSprints || 0);
    }
  } catch (err) {
    waterGlasses = 0;
    completedHabits = [];
    focusSprintsToday = 0;
  }
  renderHydration();
  renderSelfcareHabits();
  applyWellnessUI(Boolean(wellnessCheck && wellnessCheck.saved));
  updateFocusBadge();
}

hydrationGlassesEl.addEventListener("click", (e) => {
  const glass = e.target.closest("[data-glass]");
  if (!glass) return;
  const val = Number(glass.dataset.glass);
  waterGlasses = val === waterGlasses ? val - 1 : val;
  renderHydration();
  saveSelfcareState();
});

document.getElementById("hydrationAddBtn").addEventListener("click", () => {
  waterGlasses = Math.min(8, waterGlasses + 1);
  renderHydration();
  saveSelfcareState();
  if (waterGlasses === 8) showReminder("Hydration goal reached — 8 / 8 glasses today!");
});

document.getElementById("hydrationSubBtn").addEventListener("click", () => {
  waterGlasses = Math.max(0, waterGlasses - 1);
  renderHydration();
  saveSelfcareState();
});

selfcareChecklist.addEventListener("click", (e) => {
  const chip = e.target.closest(".habit-pill");
  if (!chip) return;
  const habit = chip.dataset.habit;
  completedHabits = completedHabits.includes(habit)
    ? completedHabits.filter((h) => h !== habit)
    : [...completedHabits, habit];
  renderSelfcareHabits();
  saveSelfcareState();
});

/* ---------------------------- 4-4-6 Breathing + Soundscapes -------------- */

const breathOrb = document.getElementById("breathOrb");
const breathLabel = document.getElementById("breathLabel");
const breathCountdown = document.getElementById("breathCountdown");
const breathProgressRing = document.getElementById("breathProgressRing");
const breathStartBtn = document.getElementById("breathStartBtn");
const breathStopBtn = document.getElementById("breathStopBtn");
const breathStats = document.getElementById("breathStats");

const RING_CIRCUMFERENCE = 641;
let breathTimer = null;
let breathElapsed = 0;
let breathPhaseTimer = null;
let breathCountdownTimer = null;
let breathCycleCount = 1;

const PHASES = [
  { name: "is-inhale", label: "breathe in…", duration: 4000 },
  { name: "is-hold", label: "hold", duration: 4000 },
  { name: "is-exhale", label: "breathe out…", duration: 6000 },
];

function updateBreathProgress(elapsedSec) {
  const fraction = (elapsedSec % 14) / 14;
  breathProgressRing.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - fraction));
}

function runBreathCycle(phaseIndex = 0) {
  if (phaseIndex === 0 && breathElapsed > 0) breathCycleCount += 1;
  const phase = PHASES[phaseIndex];
  breathOrb.classList.remove("is-inhale", "is-hold", "is-exhale");
  void breathOrb.offsetWidth;
  breathOrb.classList.add(phase.name);
  breathLabel.textContent = phase.label;

  let remaining = Math.round(phase.duration / 1000);
  breathCountdown.textContent = `Cycle ${breathCycleCount} · ${remaining}s`;
  clearInterval(breathCountdownTimer);
  breathCountdownTimer = setInterval(() => {
    remaining = Math.max(1, remaining - 1);
    breathCountdown.textContent = `Cycle ${breathCycleCount} · ${remaining}s`;
  }, 1000);

  breathPhaseTimer = setTimeout(() => {
    runBreathCycle((phaseIndex + 1) % PHASES.length);
  }, phase.duration);
}

async function loadBreathingStats() {
  try {
    const res = await authFetch(`${API}/breathing/stats`);
    const { totalSessions, totalSeconds } = await res.json();
    if (totalSessions > 0) {
      const mins = Math.max(1, Math.round(totalSeconds / 60));
      breathStats.textContent = `${totalSessions} session${totalSessions === 1 ? "" : "s"} completed · ~${mins} min total.`;
    }
  } catch (err) {
    /* ignore */
  }
}

breathStartBtn.addEventListener("click", () => {
  breathStartBtn.disabled = true;
  breathStopBtn.disabled = false;
  breathElapsed = 0;
  breathCycleCount = 1;
  updateBreathProgress(0);
  breathStats.textContent = "0s of steady breathing (target: 120s)";
  runBreathCycle(0);
  breathTimer = setInterval(() => {
    breathElapsed += 1;
    updateBreathProgress(breathElapsed);
    const targetNote = breathElapsed >= 120 ? " · 2-minute goal reached!" : " (target: 120s)";
    breathStats.textContent = `${breathElapsed}s of steady breathing${targetNote}`;
  }, 1000);
});

breathStopBtn.addEventListener("click", async () => {
  breathStartBtn.disabled = false;
  breathStopBtn.disabled = true;
  clearInterval(breathTimer);
  clearInterval(breathCountdownTimer);
  clearTimeout(breathPhaseTimer);
  breathOrb.classList.remove("is-inhale", "is-hold", "is-exhale");
  breathLabel.textContent = "tap start";
  breathCountdown.textContent = "4 · 4 · 6 rhythm";
  breathProgressRing.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
  if (breathElapsed > 3) {
    try {
      const res = await authFetch(`${API}/breathing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ duration_seconds: breathElapsed }),
      });
      const data = await res.json();
      breathStats.textContent = `Nice — ${breathElapsed}s this time. ${data.totalSessions} sessions total.`;
    } catch (err) {
      breathStats.textContent = `${breathElapsed}s of steady breathing.`;
    }
  } else {
    loadBreathingStats();
  }
});

/* Web Audio Offline Soundscapes */
const musicTracksEl = document.getElementById("musicTracks");
const musicToggleBtn = document.getElementById("musicToggleBtn");
const musicVolumeEl = document.getElementById("musicVolume");
const musicStatusBadge = document.getElementById("musicStatusBadge");

let audioCtx = null;
let masterGain = null;
let activeNodes = [];
let activeTrack = "rain";
let isPlayingMusic = false;

function stopSoundscapeNodes() {
  activeNodes.forEach((node) => {
    try {
      if (typeof node.stop === "function") node.stop();
      node.disconnect();
    } catch (err) {
      /* ignore */
    }
  });
  activeNodes = [];
}

function createNoiseBuffer(ctx, seconds = 3) {
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
    b6 = white * 0.115926;
  }
  return buffer;
}

function startSoundscape(track) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    musicStatusBadge.textContent = "Audio unsupported";
    return;
  }
  if (!audioCtx) {
    audioCtx = new AudioCtx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = (Number(musicVolumeEl.value) / 100) * 0.55;
    masterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
  stopSoundscapeNodes();

  if (track === "pad") {
    [130.81, 164.81, 196.0, 246.94, 293.66].forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      osc.frequency.value = freq;
      gain.gain.value = 0.08 / (idx + 1);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start();
      activeNodes.push(osc, gain);
    });
  } else {
    const src = audioCtx.createBufferSource();
    src.buffer = createNoiseBuffer(audioCtx, 4);
    src.loop = true;
    const filter = audioCtx.createBiquadFilter();
    const trackGain = audioCtx.createGain();

    if (track === "rain") {
      filter.type = "bandpass";
      filter.frequency.value = 950;
      filter.Q.value = 0.7;
      trackGain.gain.value = 0.85;
    } else if (track === "ocean") {
      filter.type = "lowpass";
      filter.frequency.value = 420;
      trackGain.gain.value = 0.9;
      const lfo = audioCtx.createOscillator();
      const lfoGain = audioCtx.createGain();
      lfo.frequency.value = 0.11;
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      activeNodes.push(lfo, lfoGain);
    } else {
      filter.type = "bandpass";
      filter.frequency.value = 520;
      filter.Q.value = 1.4;
      trackGain.gain.value = 0.7;
    }
    src.connect(filter);
    filter.connect(trackGain);
    trackGain.connect(masterGain);
    src.start();
    activeNodes.push(src, filter, trackGain);
  }

  isPlayingMusic = true;
  musicToggleBtn.textContent = "Pause soundscape";
  const labels = { rain: "Playing · Soft Rain", ocean: "Playing · Ocean Waves", pad: "Playing · Calm Pad", forest: "Playing · Forest Breeze" };
  musicStatusBadge.textContent = labels[track] || "Playing";
}

function pauseSoundscape() {
  stopSoundscapeNodes();
  isPlayingMusic = false;
  musicToggleBtn.textContent = "Play soundscape";
  musicStatusBadge.textContent = "Audio paused";
}

musicToggleBtn.addEventListener("click", () => {
  if (isPlayingMusic) pauseSoundscape();
  else startSoundscape(activeTrack);
});

musicTracksEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".music-track");
  if (!btn) return;
  document.querySelectorAll(".music-track").forEach((b) => b.classList.remove("is-active"));
  btn.classList.add("is-active");
  activeTrack = btn.dataset.track;
  if (isPlayingMusic) startSoundscape(activeTrack);
});

musicVolumeEl.addEventListener("input", () => {
  if (masterGain) masterGain.gain.value = (Number(musicVolumeEl.value) / 100) * 0.55;
});

/* ---------------------------- Private Journal (Filter & Export) ---------- */

const journalEntriesEl = document.getElementById("journalEntries");
const journalEmptyEl = document.getElementById("journalEmpty");
const journalStatus = document.getElementById("journalStatus");
const journalSearchInput = document.getElementById("journalSearchInput");
let cachedJournalEntries = [];

function renderJournalList() {
  const q = (journalSearchInput?.value || "").toLowerCase().trim();
  const list = q
    ? cachedJournalEntries.filter(
        (e) =>
          (e.title || "").toLowerCase().includes(q) ||
          (e.content || "").toLowerCase().includes(q)
      )
    : cachedJournalEntries;

  journalEmptyEl.style.display = list.length ? "none" : "block";
  journalEmptyEl.textContent = cachedJournalEntries.length
    ? "No matching journal entries."
    : "Nothing written yet. Your reflections will appear here.";

  journalEntriesEl.innerHTML = list
    .map(
      (e) => `
      <div class="journal-entry">
        <div class="journal-entry-head">
          <div>
            <h5>${escapeHtml(e.title || "Untitled entry")}</h5>
            <time>${escapeHtml(formatLocalDate(e.created_at))}</time>
          </div>
          <button type="button" class="entry-delete-btn" data-journal-id="${e.id}" aria-label="Delete journal entry" title="Delete entry">✕</button>
        </div>
        <p>${escapeHtml(e.content)}</p>
      </div>`
    )
    .join("");
}

journalSearchInput?.addEventListener("input", renderJournalList);

document.getElementById("exportJournalBtn")?.addEventListener("click", () => {
  const lines = [
    "Mental Health Supporter — Personal Wellness Export",
    `Exported: ${new Date().toLocaleString()}`,
    `Water Hydration Today: ${waterGlasses} / 8 Glasses`,
    `Focus Sprints Today: ${focusSprintsToday}`,
    "",
    "--- JOURNAL ENTRIES ---",
  ];
  if (!cachedJournalEntries.length) {
    lines.push("(No journal entries saved yet.)");
  } else {
    cachedJournalEntries.forEach((e, idx) => {
      lines.push(`\n${idx + 1}. ${e.title || "Untitled entry"} (${formatLocalDate(e.created_at)})`);
      lines.push(e.content);
    });
  }
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "mind-haven-wellness-log.txt";
  a.click();
  URL.revokeObjectURL(url);
  showReminder("Exported your wellness log (.txt).");
});

document.getElementById("saveJournalBtn").addEventListener("click", async () => {
  const title = document.getElementById("journalTitle").value.trim();
  const content = document.getElementById("journalContent").value.trim();
  if (!content) {
    journalStatus.textContent = "Write something first — even one line counts.";
    return;
  }
  try {
    const res = await authFetch(`${API}/journal`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, content }),
    });
    if (!res.ok) throw new Error("save failed");
    journalStatus.textContent = "Saved to your private journal.";
    document.getElementById("journalTitle").value = "";
    document.getElementById("journalContent").value = "";
    loadJournal();
  } catch (err) {
    journalStatus.textContent = "Couldn't save right now — check the server is running.";
  }
});

async function loadJournal() {
  try {
    const res = await authFetch(`${API}/journal`);
    const { entries } = await res.json();
    cachedJournalEntries = entries || [];
    document.getElementById("profJournalCount").textContent = String(cachedJournalEntries.length);
    renderJournalList();
  } catch (err) {
    journalEmptyEl.style.display = "block";
    journalEmptyEl.textContent = "Couldn't load your journal right now.";
  }
}

journalEntriesEl.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-journal-id]");
  if (!btn) return;
  try {
    const res = await authFetch(`${API}/journal/${btn.dataset.journalId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("delete failed");
    journalStatus.textContent = "Entry removed.";
    loadJournal();
  } catch (err) {
    journalStatus.textContent = "Couldn't remove that entry right now.";
  }
});

/* ---------------- Education Hub: 5-4-3-2-1 & Guides Search --------------- */

const GROUNDING_ITEMS = [
  { num: 5, title: "See", prompt: "Acknowledge 5 things around you." },
  { num: 4, title: "Touch", prompt: "Notice 4 textures on your skin." },
  { num: 3, title: "Hear", prompt: "Listen for 3 subtle sounds." },
  { num: 2, title: "Smell", prompt: "Identify 2 scents near you." },
  { num: 1, title: "Taste", prompt: "Notice 1 taste or sip water." },
];

const groundingStepsEl = document.getElementById("groundingSteps");
const groundingBadge = document.getElementById("groundingBadge");
const groundingBarFill = document.getElementById("groundingBarFill");
const groundingStatus = document.getElementById("groundingStatus");
const completedSenses = new Set();

function renderGrounding() {
  groundingStepsEl.innerHTML = GROUNDING_ITEMS.map((item) => {
    const done = completedSenses.has(item.num);
    return `
      <button type="button" class="grounding-step${done ? " is-done" : ""}" data-sense="${item.num}">
        <div class="grounding-top">
          <span class="grounding-num">${item.num}</span>
          <span class="grounding-check">${done ? "✓" : "○"}</span>
        </div>
        <strong>${escapeHtml(item.title)}</strong>
        <span>${escapeHtml(item.prompt)}</span>
      </button>`;
  }).join("");
  const count = completedSenses.size;
  groundingBadge.textContent = `${count} / 5 senses`;
  groundingBarFill.style.width = `${(count / 5) * 100}%`;
  groundingStatus.textContent =
    count === 5
      ? "Well done — all 5 senses anchored in the present moment."
      : "Tap each sense card as you complete it.";
}

groundingStepsEl.addEventListener("click", (e) => {
  const step = e.target.closest("[data-sense]");
  if (!step) return;
  const num = Number(step.dataset.sense);
  if (completedSenses.has(num)) completedSenses.delete(num);
  else completedSenses.add(num);
  renderGrounding();
});

document.getElementById("groundingResetBtn").addEventListener("click", () => {
  completedSenses.clear();
  renderGrounding();
});

const guideGrid = document.getElementById("guideGrid");
const guideFilters = document.getElementById("guideFilters");
const guideSearchInput = document.getElementById("guideSearchInput");
const articleModal = document.getElementById("articleModal");
let allGuides = [];
let activeCategory = "all";

function renderGuides() {
  const q = (guideSearchInput.value || "").toLowerCase().trim();
  const filtered = allGuides.filter((g) => {
    const matchesCat = activeCategory === "all" || g.category === activeCategory;
    const matchesQuery =
      !q ||
      g.title.toLowerCase().includes(q) ||
      g.summary.toLowerCase().includes(q) ||
      g.category.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  if (!filtered.length) {
    guideGrid.innerHTML = `<p class="hint">No matching guides found. Try clearing your search.</p>`;
    return;
  }

  guideGrid.innerHTML = filtered
    .map(
      (g) => `
      <article class="card guide-card">
        <div>
          <div class="guide-card-top">
            <span class="badge">${escapeHtml(g.category)}</span>
            <span class="read-time">🕒 ${escapeHtml(g.readTime || "4 min read")}</span>
          </div>
          <h3>${escapeHtml(g.title)}</h3>
          <p class="guide-summary">${escapeHtml(g.summary)}</p>
        </div>
        <div>
          <button type="button" class="btn btn--outline btn--sm" data-read-guide="${escapeHtml(g.id)}">📖 Read Full Article</button>
        </div>
      </article>`
    )
    .join("");
}

async function loadGuides() {
  try {
    const res = await fetch(`${API}/guides`);
    const { guides } = await res.json();
    allGuides = guides || [];
    renderGuides();
  } catch (err) {
    guideGrid.innerHTML = `<p class="hint">Couldn't load articles right now.</p>`;
  }
}

guideFilters.addEventListener("click", (e) => {
  const btn = e.target.closest(".guide-filter");
  if (!btn) return;
  document.querySelectorAll(".guide-filter").forEach((b) => b.classList.remove("is-active"));
  btn.classList.add("is-active");
  activeCategory = btn.dataset.guide;
  renderGuides();
});

guideSearchInput.addEventListener("input", renderGuides);

guideGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-read-guide]");
  if (!btn) return;
  const g = allGuides.find((item) => item.id === btn.dataset.readGuide);
  if (!g) return;
  document.getElementById("articleModalCategory").textContent = g.category;
  document.getElementById("articleModalTitle").textContent = g.title;
  document.getElementById("articleModalSummary").textContent = g.summary;
  document.getElementById("articleModalSigns").innerHTML = g.signs
    .map((s) => `<li>${escapeHtml(s)}</li>`)
    .join("");
  document.getElementById("articleModalStrategies").innerHTML = g.strategies
    .map((s) => `<li>${escapeHtml(s)}</li>`)
    .join("");
  articleModal.hidden = false;
});

document.getElementById("articleCloseBtn").addEventListener("click", () => {
  articleModal.hidden = true;
});
articleModal.addEventListener("click", (e) => {
  if (e.target === articleModal) articleModal.hidden = true;
});

/* ---------------- Interactive Flowchart Wellness Pathway ----------------- */

const pathwayModal = document.getElementById("pathwayModal");
const pathwayStep1 = document.getElementById("pathwayStep1");
const pathwayStep2 = document.getElementById("pathwayStep2");
const pathwayNode2 = document.getElementById("pathwayNode2");
const pathwayResultTitle = document.getElementById("pathwayResultTitle");
const pathwayResultDesc = document.getElementById("pathwayResultDesc");
const pathwayResultActions = document.getElementById("pathwayResultActions");

let selectedFeeling = null;
let selectedStyle = null;

const PATHWAY_RECOMMENDATIONS = {
  urgent: {
    title: "Connect with immediate human crisis support right now",
    desc: "Trained counsellors are available 24/7 via KIRAN (1800-599-0019), iCall (9152987821), or Emergency 112.",
    actions: [
      { label: "View Emergency Support", route: "emergency", primary: true },
      { label: "Open Crisis-Safe Chat", chatPrompt: "I need urgent support" },
    ],
  },
  anxious: {
    body: {
      title: "Calm your nervous system with 5–4–3–2–1 Grounding + 4–4–6 Breathing",
      desc: "Start by anchoring 5 senses in your room, then follow 4–4–6 breathing for two minutes.",
      actions: [
        { label: "Open 5–4–3–2–1 Grounding", route: "resources", section: "groundingSection", primary: true },
        { label: "Open 4–4–6 Breathing", route: "dashboard", section: "breatheSection" },
      ],
    },
    plan: {
      title: "Write racing thoughts into your Private Journal",
      desc: "Getting 'what-if' loops onto paper stops your brain from holding everything at once.",
      actions: [
        { label: "Open Private Journal", route: "dashboard", section: "journalSection", primary: true },
        { label: "Read Anxiety Guide", route: "resources" },
      ],
    },
    talk: {
      title: "Walk through overthinking step-by-step in Support Chat",
      desc: "Get a tailored grounding and sorting plan from the companion.",
      actions: [
        { label: "Talk in Support Chat", chatPrompt: "I am feeling anxious and overthinking", primary: true },
      ],
    },
  },
  stressed: {
    body: {
      title: "Take a 2-minute 4–4–6 reset with Soft Rain soundscapes",
      desc: "Short breaks restore focus faster than pushing through exhaustion.",
      actions: [
        { label: "Open Breathing & Music", route: "dashboard", section: "breatheSection", primary: true },
        { label: "Log Water Hydration", route: "dashboard", section: "hydrationSection" },
      ],
    },
    plan: {
      title: "Log your stress mood & break down your tasks",
      desc: "Track your mood in the Dashboard and read the Stress Management guide.",
      actions: [
        { label: "Open Mood Tracker", route: "dashboard", section: "moodSection", primary: true },
        { label: "Read Stress Guide", route: "resources" },
      ],
    },
    talk: {
      title: "Build a 15-minute action plan in Support Chat",
      desc: "Let the companion help you cut overload into one manageable starter step.",
      actions: [
        { label: "Get a 15-Min Plan", chatPrompt: "I have too much to do", primary: true },
      ],
    },
  },
  low: {
    body: {
      title: "Gentle care: Warm Calm Pad audio + Hydration check",
      desc: "Keep the bar gentle today — listen to calming soundscapes and sip water.",
      actions: [
        { label: "Open Soundscapes", route: "dashboard", section: "musicSection", primary: true },
        { label: "Log Water Hydration", route: "dashboard", section: "hydrationSection" },
      ],
    },
    plan: {
      title: "Check in with your mood & Private Journal",
      desc: "Recording low days helps spot triggers and progress over time.",
      actions: [
        { label: "Open Private Journal", route: "dashboard", section: "journalSection", primary: true },
        { label: "Read Low Mood Guide", route: "resources" },
      ],
    },
    talk: {
      title: "Talk openly in Support Chat or view helplines",
      desc: "Get comforting, practical steps right away—or connect with a real listener.",
      actions: [
        { label: "Open Support Chat", chatPrompt: "I am sad", primary: true },
        { label: "Emergency Support", route: "emergency" },
      ],
    },
  },
  tired: {
    body: {
      title: "Wind down with Ocean Waves + 4–4–6 Breathing",
      desc: "Slow exhales and low-frequency ocean waves help your body relax before rest.",
      actions: [
        { label: "Open Breathing & Music", route: "dashboard", section: "breatheSection", primary: true },
      ],
    },
    plan: {
      title: "Review Burnout & Sleep habits in the Education Hub",
      desc: "Check practical sleep recovery tips and track daily hydration.",
      actions: [
        { label: "Open Education Hub", route: "resources", primary: true },
        { label: "Check Hydration", route: "dashboard", section: "hydrationSection" },
      ],
    },
    talk: {
      title: "Get a wind-down routine in Support Chat",
      desc: "Ask the companion for a quick sleep or burnout recovery checklist.",
      actions: [
        { label: "Get Wind-Down Routine", chatPrompt: "I am exhausted and can't sleep", primary: true },
      ],
    },
  },
};

function openPathwayModal() {
  pathwayModal.hidden = false;
}

function closePathwayModal() {
  pathwayModal.hidden = true;
}

function updatePathwayResult() {
  if (!selectedFeeling) {
    pathwayNode2.classList.add("is-muted");
    pathwayResultTitle.textContent = "Pick how you feel in Step 1 to generate your pathway";
    pathwayResultDesc.textContent = "Every path routes directly to the best tool for your current emotional state.";
    pathwayResultActions.innerHTML = "";
    return;
  }
  if (selectedFeeling === "urgent") {
    pathwayNode2.classList.add("is-muted");
    renderPathwayOutput(PATHWAY_RECOMMENDATIONS.urgent);
    return;
  }
  pathwayNode2.classList.remove("is-muted");
  pathwayNode2.classList.add("is-active");
  if (!selectedStyle) {
    pathwayResultTitle.textContent = "Now choose your support style in Step 2";
    pathwayResultDesc.textContent = "Pick a quick body reset, a written plan, or Support Chat guidance.";
    pathwayResultActions.innerHTML = "";
    return;
  }
  const rec = PATHWAY_RECOMMENDATIONS[selectedFeeling]?.[selectedStyle];
  if (rec) renderPathwayOutput(rec);
}

function renderPathwayOutput(rec) {
  pathwayResultTitle.textContent = rec.title;
  pathwayResultDesc.textContent = rec.desc;
  pathwayResultActions.innerHTML = rec.actions
    .map((a, idx) => {
      const cls = a.primary ? "btn btn--primary btn--sm" : "btn btn--outline btn--sm";
      if (a.chatPrompt) {
        return `<button type="button" class="${cls}" data-pathway-chat="${escapeHtml(a.chatPrompt)}">${escapeHtml(a.label)}</button>`;
      }
      return `<button type="button" class="${cls}" data-pathway-route="${escapeHtml(a.route)}" data-pathway-section="${escapeHtml(a.section || "")}">${escapeHtml(a.label)}</button>`;
    })
    .join("");
}

pathwayStep1.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-feeling]");
  if (!chip) return;
  pathwayStep1.querySelectorAll(".pathway-chip").forEach((c) => c.classList.remove("is-selected"));
  chip.classList.add("is-selected");
  selectedFeeling = chip.dataset.feeling;
  updatePathwayResult();
});

pathwayStep2.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-style]");
  if (!chip || selectedFeeling === "urgent") return;
  pathwayStep2.querySelectorAll(".pathway-chip").forEach((c) => c.classList.remove("is-selected"));
  chip.classList.add("is-selected");
  selectedStyle = chip.dataset.style;
  updatePathwayResult();
});

pathwayResultActions.addEventListener("click", (e) => {
  const chatBtn = e.target.closest("[data-pathway-chat]");
  if (chatBtn) {
    closePathwayModal();
    openChatPanel();
    sendMessage(chatBtn.dataset.pathwayChat);
    return;
  }
  const routeBtn = e.target.closest("[data-pathway-route]");
  if (routeBtn) {
    closePathwayModal();
    const targetRoute = routeBtn.dataset.pathwayRoute;
    const targetSec = routeBtn.dataset.pathwaySection || null;
    if (targetRoute === "dashboard" && !currentUser) {
      enterGuestMode(targetSec);
    } else {
      navigateTo(targetRoute, targetSec);
    }
  }
});

document.getElementById("heroPathwayBtn").addEventListener("click", openPathwayModal);
document.getElementById("featureOpenPathwayBtn").addEventListener("click", openPathwayModal);
document.getElementById("dashFlowchartBtn").addEventListener("click", openPathwayModal);
document.getElementById("pathwayCloseBtn").addEventListener("click", closePathwayModal);
pathwayModal.addEventListener("click", (e) => {
  if (e.target === pathwayModal) closePathwayModal();
});

/* ---------------------------- Helplines ---------------------------------- */

async function loadHelplines() {
  const grid = document.getElementById("helplineGrid");
  try {
    const res = await fetch(`${API}/helplines`);
    const { helplines } = await res.json();
    grid.innerHTML = helplines
      .map(
        (h) => `
        <div class="helpline-card">
          <span class="helpline-region">${escapeHtml(h.region)}</span>
          <h4>${escapeHtml(h.name)}</h4>
          <span class="helpline-number">${escapeHtml(h.number)}</span>
          <p class="helpline-note">${escapeHtml(h.note)}</p>
        </div>`
      )
      .join("");
  } catch (err) {
    grid.innerHTML = `<p class="hint">Couldn't load helplines — please call 112 or 1800-599-0019 in India.</p>`;
  }
}

/* ---------------------------- Smart Support Chatbot ---------------------- */

const chatFab = document.getElementById("chatFab");
const chatFabDot = document.getElementById("chatFabDot");
const chatPanel = document.getElementById("chatPanel");
const chatPanelClose = document.getElementById("chatPanelClose");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const chatSendBtn = document.getElementById("chatSendBtn");
const chatLog = document.getElementById("chatLog");
const chatQuickReplies = document.getElementById("chatQuickReplies");
const chatStatusDot = document.getElementById("chatStatusDot");
const chatStatusText = document.getElementById("chatStatusText");

let chatOpened = false;
let chatHistoryLoaded = false;

function addBubble(text, who, { crisis = false } = {}) {
  const bubble = document.createElement("div");
  bubble.className = `chat-bubble chat-bubble--${who}${crisis ? " is-crisis" : ""}`;
  bubble.textContent = text;
  chatLog.appendChild(bubble);
  chatLog.scrollTop = chatLog.scrollHeight;
  return bubble;
}

function showTyping() {
  const el = document.createElement("div");
  el.className = "chat-typing";
  el.id = "chatTypingIndicator";
  el.innerHTML = "<span></span><span></span><span></span>";
  chatLog.appendChild(el);
  chatLog.scrollTop = chatLog.scrollHeight;
}

function hideTyping() {
  document.getElementById("chatTypingIndicator")?.remove();
}

function renderQuickReplies(chips) {
  if (!chips || !chips.length) {
    chatQuickReplies.hidden = true;
    chatQuickReplies.innerHTML = "";
    return;
  }
  chatQuickReplies.innerHTML = chips
    .map((c) => `<button type="button" class="quick-reply-chip">${escapeHtml(c)}</button>`)
    .join("");
  chatQuickReplies.hidden = false;
}

chatQuickReplies.addEventListener("click", (e) => {
  const chip = e.target.closest(".quick-reply-chip");
  if (!chip) return;
  const text = chip.textContent;
  chatQuickReplies.hidden = true;
  handleQuickReplyAction(text);
});

function handleQuickReplyAction(text) {
  if (/5-4-3-2-1|start.*grounding/i.test(text)) {
    closeChatPanel();
    navigateTo("resources", "groundingSection");
    return;
  }
  if (/open wellness pathway/i.test(text)) {
    closeChatPanel();
    openPathwayModal();
    return;
  }
  if (/start breathing exercise/i.test(text)) {
    closeChatPanel();
    if (!currentUser) enterGuestMode("breatheSection");
    else navigateTo("dashboard", "breatheSection");
    return;
  }
  if (/open relaxing music/i.test(text)) {
    closeChatPanel();
    if (!currentUser) enterGuestMode("musicSection");
    else navigateTo("dashboard", "musicSection");
    return;
  }
  if (/open wellness guide/i.test(text)) {
    closeChatPanel();
    navigateTo("resources");
    return;
  }
  if (/log hydration/i.test(text)) {
    closeChatPanel();
    if (!currentUser) enterGuestMode("hydrationSection");
    else navigateTo("dashboard", "hydrationSection");
    return;
  }
  if (/open journal/i.test(text)) {
    closeChatPanel();
    if (!currentUser) enterGuestMode("journalSection");
    else navigateTo("dashboard", "journalSection");
    return;
  }
  if (/show me helplines/i.test(text)) {
    closeChatPanel();
    navigateTo("emergency");
    return;
  }
  sendMessage(text);
}

async function loadChatStatus() {
  try {
    const res = await fetch(`${API}/chat/status`);
    const { aiEnabled } = await res.json();
    chatStatusDot.classList.toggle("is-ai", aiEnabled);
    chatStatusText.textContent = aiEnabled
      ? "AI-powered companion"
      : "Smart support mode (offline-ready)";
  } catch (err) {
    chatStatusText.textContent = "Smart support mode (offline-ready)";
  }
}

function showGreeting() {
  let greeting = "Hi, I'm listening. What's on your mind today?";
  if (latestMood && latestMood.mood) {
    greeting = `Hey — I saw you checked in feeling ${latestMood.mood} recently. Want to talk about it, or is something else weighing on you?`;
  }
  addBubble(greeting, "bot");
  renderQuickReplies(["I'm stressed about exams", "I am sad", "Feeling anxious or overthinking"]);
}

async function loadChatHistory() {
  if (chatHistoryLoaded) return;
  chatHistoryLoaded = true;
  try {
    const res = await fetch(`${API}/chat/${sessionId}`);
    const { messages } = await res.json();
    if (messages && messages.length) {
      messages.forEach((m) =>
        addBubble(m.text, m.role === "bot" ? "bot" : "user", { crisis: m.source === "crisis" })
      );
      renderQuickReplies(["I have too much to do", "I am sad", "Start 5-4-3-2-1 grounding"]);
      return;
    }
  } catch (err) {
    /* fall through */
  }
  showGreeting();
}

function openChatPanel() {
  chatPanel.hidden = false;
  chatFab.setAttribute("aria-expanded", "true");
  chatFabDot.hidden = true;
  chatOpened = true;
  loadChatHistory();
  setTimeout(() => chatInput.focus(), 50);
  document.addEventListener("keydown", onChatKeydown);
  document.addEventListener("click", onOutsideClick, true);
}

function closeChatPanel() {
  chatPanel.hidden = true;
  chatFab.setAttribute("aria-expanded", "false");
  document.removeEventListener("keydown", onChatKeydown);
  document.removeEventListener("click", onOutsideClick, true);
}

function onChatKeydown(e) {
  if (e.key === "Escape") closeChatPanel();
}
function onOutsideClick(e) {
  if (!chatPanel.contains(e.target) && !chatFab.contains(e.target)) closeChatPanel();
}

chatFab.addEventListener("click", () => (chatPanel.hidden ? openChatPanel() : closeChatPanel()));
chatPanelClose.addEventListener("click", closeChatPanel);
document.getElementById("featureOpenChatBtn").addEventListener("click", openChatPanel);

document.getElementById("chatClearBtn").addEventListener("click", async () => {
  try {
    await fetch(`${API}/chat/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
  } catch (err) {
    /* ignore */
  }
  chatLog.innerHTML = "";
  chatQuickReplies.hidden = true;
  showGreeting();
});

async function sendMessage(message) {
  addBubble(message, "user");
  chatQuickReplies.hidden = true;
  chatInput.value = "";
  chatSendBtn.disabled = true;
  showTyping();
  try {
    const res = await fetch(`${API}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, sessionId }),
    });
    const data = await res.json();
    if (!res.ok || !data.reply) throw new Error(data.error || "Chat failed");
    hideTyping();
    addBubble(data.reply, "bot", { crisis: data.source === "crisis" });
    renderQuickReplies(data.quickReplies);
  } catch (err) {
    hideTyping();
    addBubble("Having trouble connecting right now — please check Emergency Support if urgent.", "bot");
  } finally {
    chatSendBtn.disabled = false;
    chatInput.focus();
  }
}

chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const message = chatInput.value.trim();
  if (!message) return;
  sendMessage(message);
});

setTimeout(() => {
  if (!chatOpened) chatFabDot.hidden = false;
}, 25000);

/* ---------------------------- Self-Care Reminders ------------------------ */

const toast = document.getElementById("reminderToast");
const toggleRemindersBtn = document.getElementById("toggleRemindersBtn");
let REMINDERS = [
  "Quick check — have you had a glass of water in the last hour?",
  "Drop your shoulders and stretch for ten seconds.",
  "20-20-20 eye break: look 20 feet away from your screen for 20 seconds.",
];
let reminderIndex = 0;
let autoRemindersEnabled = localStorage.getItem("mindhaven_auto_reminders") !== "false";
let toastHideTimer = null;

function showReminder(text) {
  toast.textContent = text;
  toast.classList.add("is-visible");
  clearTimeout(toastHideTimer);
  toastHideTimer = setTimeout(() => toast.classList.remove("is-visible"), 4500);
}

function maybeShowReminder() {
  if (!autoRemindersEnabled) return;
  showReminder(REMINDERS[reminderIndex % REMINDERS.length]);
  reminderIndex += 1;
}

function updateReminderToggleUI() {
  toggleRemindersBtn.textContent = `Auto reminders: ${autoRemindersEnabled ? "ON" : "OFF"}`;
  toggleRemindersBtn.setAttribute("aria-pressed", String(autoRemindersEnabled));
}

async function loadReminders() {
  try {
    const res = await fetch(`${API}/reminders`);
    const { reminders } = await res.json();
    if (Array.isArray(reminders) && reminders.length) REMINDERS = reminders;
  } catch (err) {
    /* keep defaults */
  }
}

document.getElementById("triggerReminderBtn").addEventListener("click", () => {
  showReminder(REMINDERS[reminderIndex % REMINDERS.length]);
  reminderIndex += 1;
});

toggleRemindersBtn.addEventListener("click", () => {
  autoRemindersEnabled = !autoRemindersEnabled;
  localStorage.setItem("mindhaven_auto_reminders", String(autoRemindersEnabled));
  updateReminderToggleUI();
  showReminder(autoRemindersEnabled ? "Auto self-care reminders turned on." : "Auto reminders paused.");
});

setInterval(maybeShowReminder, 6 * 60 * 1000);

/* ---------------- Quick Well-Being Score (5-Factor Gauge) --------------- */

const SCORE_RING_CIRCUMFERENCE = 314;
const wellnessScoreRing = document.getElementById("wellnessScoreRing");
const wellnessScoreValue = document.getElementById("wellnessScoreValue");
const wellnessStatusBadge = document.getElementById("wellnessStatusBadge");
const wellnessAdvice = document.getElementById("wellnessAdvice");
const wellnessSliderInputs = document.querySelectorAll("[data-wkey]");

const FACTOR_TIPS = {
  sleep: "Sleep is your lowest score — try Ocean Waves audio + 4–4–6 breathing tonight.",
  energy: "Energy is low — drink a glass of water and take a 5-minute stretch break.",
  focus: "Focus is strained — try a single 15m Quick Sprint in the Study Focus Timer.",
  calm: "Stress is high — run the 5–4–3–2–1 Sensory Grounding exercise to reset.",
  social: "Connection feels low — message one trusted friend or check Support Chat.",
};

function computeScoreFromSliders() {
  const vals = { sleep: 6, energy: 6, focus: 6, calm: 6, social: 6 };
  wellnessSliderInputs.forEach((inp) => {
    vals[inp.dataset.wkey] = Number(inp.value);
  });
  const total = vals.sleep + vals.energy + vals.focus + vals.calm + vals.social;
  return { ...vals, score: Math.round((total / 50) * 100) };
}

function applyWellnessUI(isSaved = false) {
  wellnessSliderInputs.forEach((inp) => {
    const k = inp.dataset.wkey;
    const val = Number(wellnessCheck[k] ?? 6);
    inp.value = String(val);
    const labelEl = document.getElementById(`wVal${k.charAt(0).toUpperCase() + k.slice(1)}`);
    if (labelEl) labelEl.textContent = String(val);
  });

  const score = Number(wellnessCheck.score ?? 60);
  wellnessScoreValue.textContent = isSaved ? String(score) : String(score);
  wellnessScoreRing.style.strokeDashoffset = String(
    SCORE_RING_CIRCUMFERENCE * (1 - score / 100)
  );

  if (score >= 80) {
    wellnessStatusBadge.textContent = "Thriving";
    wellnessScoreRing.style.stroke = "#10b981";
  } else if (score >= 60) {
    wellnessStatusBadge.textContent = "Balanced";
    wellnessScoreRing.style.stroke = "#0b74b8";
  } else if (score >= 40) {
    wellnessStatusBadge.textContent = "Needs Care";
    wellnessScoreRing.style.stroke = "#f59e0b";
  } else {
    wellnessStatusBadge.textContent = "High Strain";
    wellnessScoreRing.style.stroke = "#dc2626";
  }

  const lowest = ["sleep", "energy", "focus", "calm", "social"].sort(
    (a, b) => Number(wellnessCheck[a] ?? 6) - Number(wellnessCheck[b] ?? 6)
  )[0];
  wellnessAdvice.textContent = isSaved
    ? `Saved (${score}/100). ${FACTOR_TIPS[lowest]}`
    : FACTOR_TIPS[lowest];
}

wellnessSliderInputs.forEach((inp) => {
  inp.addEventListener("input", () => {
    wellnessCheck = { ...computeScoreFromSliders(), saved: false };
    applyWellnessUI(false);
  });
});

document.getElementById("saveWellnessScoreBtn")?.addEventListener("click", () => {
  wellnessCheck = { ...computeScoreFromSliders(), saved: true };
  applyWellnessUI(true);
  saveSelfcareState();
  showReminder(`Daily Well-Being Score saved: ${wellnessCheck.score} / 100`);
});

/* ---------------- Calm Study Focus Timer (Pomodoro + Audio) -------------- */

const focusClockDisplay = document.getElementById("focusClockDisplay");
const focusSprintBadge = document.getElementById("focusSprintBadge");
const focusStartBtn = document.getElementById("focusStartBtn");
const focusPauseBtn = document.getElementById("focusPauseBtn");
const focusResetBtn = document.getElementById("focusResetBtn");
const focusRainSync = document.getElementById("focusRainSync");

let focusMinutes = 25;
let focusRemainingSec = 25 * 60;
let focusInterval = null;

function formatTimer(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function updateFocusBadge() {
  focusSprintBadge.textContent = `${focusSprintsToday} sprint${focusSprintsToday === 1 ? "" : "s"} today`;
}

function renderFocusClock() {
  focusClockDisplay.textContent = formatTimer(focusRemainingSec);
}

document.getElementById("focusModes")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-mins]");
  if (!btn) return;
  clearInterval(focusInterval);
  focusInterval = null;
  focusStartBtn.disabled = false;
  focusPauseBtn.disabled = true;
  document.querySelectorAll("#focusModes .guide-filter").forEach((b) => b.classList.remove("is-active"));
  btn.classList.add("is-active");
  focusMinutes = Number(btn.dataset.mins);
  focusRemainingSec = focusMinutes * 60;
  renderFocusClock();
});

focusStartBtn?.addEventListener("click", () => {
  if (focusInterval) return;
  focusStartBtn.disabled = true;
  focusPauseBtn.disabled = false;
  if (focusRainSync.checked && focusMinutes > 5 && !isPlayingMusic) {
    activeTrack = "rain";
    startSoundscape("rain");
  }
  focusInterval = setInterval(() => {
    focusRemainingSec -= 1;
    renderFocusClock();
    if (focusRemainingSec <= 0) {
      clearInterval(focusInterval);
      focusInterval = null;
      focusStartBtn.disabled = false;
      focusPauseBtn.disabled = true;
      if (focusRainSync.checked && isPlayingMusic) pauseSoundscape();
      if (focusMinutes >= 15) {
        focusSprintsToday += 1;
        updateFocusBadge();
        saveSelfcareState();
      }
      showReminder(
        focusMinutes >= 15
          ? "Focus sprint complete! Rest your eyes for 20 seconds and sip water."
          : "Break finished — ready for your next calm step."
      );
      focusRemainingSec = focusMinutes * 60;
      renderFocusClock();
    }
  }, 1000);
});

focusPauseBtn?.addEventListener("click", () => {
  clearInterval(focusInterval);
  focusInterval = null;
  focusStartBtn.disabled = false;
  focusPauseBtn.disabled = true;
  if (focusRainSync.checked && isPlayingMusic) pauseSoundscape();
});

focusResetBtn?.addEventListener("click", () => {
  clearInterval(focusInterval);
  focusInterval = null;
  focusStartBtn.disabled = false;
  focusPauseBtn.disabled = true;
  focusRemainingSec = focusMinutes * 60;
  renderFocusClock();
});

/* ---------------------------- Init --------------------------------------- */

function refreshUserData() {
  if (!authToken) return; // nothing private to load until sign-in / guest
  loadMoods();
  loadJournal();
  loadSelfcareState();
  loadBreathingStats();
}

syncAuthHeader();
loadQuote();
loadGuides();
loadReminders();
loadHelplines();
loadChatStatus();
renderGrounding();
renderFocusClock();
updateReminderToggleUI();
refreshUserData();

if (currentUser) {
  navigateTo("dashboard");
} else {
  navigateTo("home");
}
