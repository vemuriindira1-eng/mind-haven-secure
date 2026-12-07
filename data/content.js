// Curated, original supportive copy for Mind Haven.
// Written in-house for this project (not sourced/scraped), to keep the
// platform's voice consistent and safe.

const QUOTES = [
  { text: "You don't have to control your thoughts. You just have to stop letting them control you.", author: "Dan Millman" },
  { text: "You don't have to fix everything today. Small steady steps still count as moving forward.", author: "Mind Haven" },
  { text: "Rest is not a reward you earn after burnout — it's part of the work.", author: "Mind Haven" },
  { text: "Naming a feeling out loud is the first small act of taking care of yourself.", author: "Mind Haven" },
  { text: "Progress on a hard day can look like just showing up. That's enough.", author: "Mind Haven" },
  { text: "Your worth isn't measured by your productivity today.", author: "Mind Haven" },
  { text: "It's okay to ask for help. Strength includes knowing when you can't do it alone.", author: "Mind Haven" },
  { text: "Breathe in for four, hold for four, out for six — your nervous system is listening.", author: "Mind Haven" },
  { text: "Feelings are visitors. Let them come in, sit down, and eventually move on.", author: "Mind Haven" },
  { text: "A bad day doesn't erase the good ones you've had or the ones still coming.", author: "Mind Haven" },
];

const HELPLINES = [
  {
    name: "KIRAN Mental Health Helpline",
    number: "1800-599-0019",
    region: "India · 24/7 · Toll-free",
    note: "Government of India helpline for psychological support, in multiple languages.",
  },
  {
    name: "iCall (TISS)",
    number: "9152987821",
    region: "India · Mon–Sat, 8am–10pm",
    note: "Free, confidential counselling by trained mental health professionals.",
  },
  {
    name: "Vandrevala Foundation",
    number: "1860-2662-345",
    region: "India · 24/7",
    note: "Crisis support and counselling helpline.",
  },
  {
    name: "Emergency Services",
    number: "112",
    region: "India · 24/7",
    note: "For immediate, in-person emergency response.",
  },
];

// ---------------------------------------------------------------------------
// Crisis gate — deterministic, keyword-based, and checked BEFORE anything
// else (rules or the AI model). This is intentional: a life-safety response
// should never depend on a language model's judgement call or be talkable
// around with clever phrasing. If any of these keywords appear, this exact,
// pre-written response is returned and the AI is never even called.
// ---------------------------------------------------------------------------
const CRISIS_KEYWORDS = [
  "suicide", "suicidal", "kill myself", "end my life", "end it all",
  "self harm", "self-harm", "hurt myself", "hurting myself",
  "want to die", "don't want to live", "no reason to live", "better off dead",
];

const CRISIS_RESPONSE =
  "I'm really glad you told me this instead of carrying it alone. Please reach out right now to someone who can help in real time — in India you can call the KIRAN helpline at 1800-599-0019 (24/7, toll-free) or the iCall helpline at 9152987821. If you're in immediate danger, please go to your nearest hospital or call 112. You matter, and there are people trained to help you through this moment.";

function checkCrisis(message) {
  const text = (message || "").toLowerCase();
  return CRISIS_KEYWORDS.some((k) => text.includes(k)) ? CRISIS_RESPONSE : null;
}

// ---------------------------------------------------------------------------
// Smart multi-turn, typo-tolerant problem-solving support engine.
// Handles everyday phrasing, typos (e.g. "strees" -> "stress"), Indian
// student expressions ("i am dull", "tension", "mood off"), multi-turn
// follow-ups, and anti-repetition when running offline without an API key.
// ---------------------------------------------------------------------------
function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeText(raw) {
  return (raw || "")
    .toLowerCase()
    .replace(/['’]/g, "'")
    .replace(/\bim\b/g, "i am")
    .replace(/\bi'm\b/g, "i am")
    .replace(/\bcant\b/g, "can't")
    .replace(/\bdont\b/g, "don't")
    .replace(/\bdidnt\b/g, "didn't")
    .replace(/\bwont\b/g, "won't")
    .replace(/\bu\b/g, "you")
    .replace(/\br\b/g, "are")
    .replace(/\bpls\b/g, "please")
    .replace(/\bplz\b/g, "please")
    .trim();
}

function tokenizeWords(text) {
  return text.replace(/[^a-z0-9\s'-]/g, " ").split(/\s+/).filter(Boolean);
}

function matchesKeyword(text, words, keyword, allowFuzzy = false) {
  const kw = keyword.toLowerCase();
  if (kw.includes(" ") || kw.includes("-")) {
    const pattern = new RegExp(`\\b${escapeRegExp(kw)}\\b`, "i");
    return pattern.test(text);
  }
  if (words.includes(kw)) return true;
  if (!allowFuzzy || kw.length < 5) return false;
  // Require same first letter and edit distance <= 1 so opposite prefixes
  // like "unhappy" never match "happy".
  return words.some(
    (w) => w.length >= 4 && w[0] === kw[0] && editDistance(w, kw) <= 1
  );
}

const FOLLOWUP_SOLUTIONS = [
  {
    match: ["too much to do", "can't finish", "behind", "syllabus", "procrastinat", "make a plan", "15-min plan", "exams & studies", "exams and studies"],
    reply:
      "Let's cut the overload down right now with a 3-step micro-plan:\n1. Brain-dump everything in your head onto paper (2 mins) so nothing is swirling.\n2. Pick ONE high-impact topic/task only — ignore everything else for the next 20 minutes.\n3. Set a 15-minute timer and finish just the easiest starter chunk.\nWould you like to lock that single priority into your Journal, or reset first with 4–4–6 breathing?",
    quickReplies: ["Open journal", "Start breathing exercise", "Give me focus tips"],
  },
  {
    match: ["focus tips", "concentrate", "distract", "can't focus", "unable to focus", "no focus"],
    reply:
      "When your brain refuses to focus, willpower alone fails — change your environment for 25 minutes:\n• Put your phone in another room or face-down on silent.\n• Work for 25 minutes on ONE small page/problem, then take a real 5-minute screen-free break.\n• Play Soft Rain or Forest Breeze in Relaxing Music to block mental chatter.",
    quickReplies: ["Open relaxing music", "Start breathing exercise", "I feel better now"],
  },
  {
    match: ["going on for weeks", "for weeks", "months", "always feel like this", "every day", "came out of nowhere"],
    reply:
      "When that dull, heavy feeling keeps hanging around without a single obvious reason, carrying it alone is exhausting — and it's a clear signal you deserve real human support.\n1. Consider talking to a campus counsellor, family doctor, or trusted mentor this week.\n2. You can call iCall (9152987821) or KIRAN (1800-599-0019) for free, confidential support.\n3. Right now, keep the bar tiny: drink a glass of water, get 5 minutes of fresh air, and write one honest line in your journal.",
    quickReplies: ["Show me helplines", "Open journal", "Start 5-4-3-2-1 grounding"],
  },
  {
    match: ["rough day today", "just today", "venting", "just venting", "something happened today"],
    reply:
      "Having a rough day hurts, especially when you still have to keep going. Want to tell me briefly what happened today so we can unpack it, or would you rather get it off your chest in your Private Journal and unwind with Soft Rain?",
    quickReplies: ["It's about someone specific", "I have too much to do", "Open journal"],
  },
  {
    match: ["quick mood lift", "lift my mood", "feel better fast"],
    reply:
      "When you're feeling dull or flat, don't wait for motivation — give your body a small shift first:\n1. Drink a full glass of water and stretch your shoulders back.\n2. Step near a window or step outside for 3 minutes of daylight.\n3. Do 2 rounds of 4–4–6 breathing or play Warm Calm Pad in Relaxing Music.",
    quickReplies: ["Start breathing exercise", "Open relaxing music", "Log hydration"],
  },
  {
    match: ["don't have 20 minutes", "no time", "too busy"],
    reply:
      "Totally fair — when 20 minutes feels impossible, try a 90-second reset instead:\n• Take 3 slow 4–4–6 breaths right where you're sitting.\n• Drink a full glass of water.\n• Look 20 feet away from your screen for 20 seconds.\nTiny resets prevent full burnout.",
    quickReplies: ["Start breathing exercise", "Log hydration", "Open wellness pathway"],
  },
  {
    match: ["more than tiredness", "burnout", "burnt out", "drained"],
    reply:
      "Burnout isn't fixed by a single nap — it happens when output stays higher than recovery for too long. Today, remove one non-essential task, set a hard stop time tonight, and read the Burnout section in the Wellness Guide.",
    quickReplies: ["Open wellness guide", "Open relaxing music", "Open journal"],
  },
  {
    match: ["about someone specific", "argument", "fight", "conflict", "ignoring me", "misunderstanding"],
    reply:
      "Conflict or feeling ignored by someone close hurts deeply. Before reacting or replaying it in your head:\n1. Pause for 10 minutes so your nervous system cools down.\n2. Write out the raw, honest version in your Private Journal (just for you).\n3. When you talk, focus on 'I felt hurt when…' rather than attacking, so they can actually hear you.",
    quickReplies: ["Open journal", "Start breathing exercise", "Start 5-4-3-2-1 grounding"],
  },
  {
    match: ["not really, no", "nobody", "no one to talk", "alone"],
    reply:
      "Feeling like nobody around you understands is genuinely lonely, and I'm glad you opened up here. Trained listeners at iCall (9152987821) and KIRAN (1800-599-0019) are free and confidential if you ever want a real human voice.",
    quickReplies: ["Show me helplines", "Open journal", "Start 5-4-3-2-1 grounding"],
  },
  {
    match: ["stop overthinking", "overthinking", "can't stop thinking", "racing thoughts"],
    reply:
      "Overthinking tricks your mind into thinking worry equals control. Break the loop physically:\n1. Run the 5–4–3–2–1 Sensory Grounding exercise to pull attention back into the room.\n2. Write the top 2 'what-ifs' in your journal and ask: 'What is one action I can take in the next 15 minutes?'",
    quickReplies: ["Start 5-4-3-2-1 grounding", "Open journal", "Start breathing exercise"],
  },
  {
    match: ["can't sleep", "insomnia", "late night", "awake all night"],
    reply:
      "When sleep won't come, fighting it makes you more alert:\n1. Dim your screen and stop checking the clock.\n2. Play Ocean Waves or Soft Rain in Relaxing Music at low volume.\n3. Do 4 cycles of 4–4–6 breathing to slow your heart rate.\nIf you're still awake after 20 minutes, sit up and read something calm in low light.",
    quickReplies: ["Open relaxing music", "Start breathing exercise", "Open wellness guide"],
  },
  {
    match: ["self-care step", "i feel better", "checking this out", "talk about something else", "something else on my mind"],
    reply:
      "Whenever you're ready, you can use the Wellness Pathway to pick an activity for your mood, track your water glasses, or ask me about stress, sleep, anxiety, studies, or relationships.",
    quickReplies: ["Open wellness pathway", "Start breathing exercise", "Open journal"],
  },
];

const CHAT_RULES = [
  {
    topic: "overthinking",
    keywords: ["overthink", "overthinking", "spiral", "spiraling", "rumination", "what if", "can't stop thinking", "mind racing"],
    response:
      "Overthinking is exhausting because your mind keeps running painful scenarios without giving you any relief. Here is a quick way to interrupt that loop right now:\n1. Look around the room and name 5 things you see (or tap 5–4–3–2–1 Grounding below) to pull out of your head.\n2. Write the single biggest worry in your Journal and ask: 'Is there one small step I can actually control today?'\nI'm right here if you want to unpack what's looping in your head.",
    stage2:
      "To quiet a second wave of overthinking: separate facts from fears. Write down what actually happened vs. what your mind is predicting, then take 4 slow 4–4–6 breaths.",
    quickReplies: ["Start 5-4-3-2-1 grounding", "Help me stop overthinking", "Open journal"],
    priority: 11,
  },
  {
    topic: "anxiety",
    keywords: ["anxious", "anxiety", "panic", "overwhelmed", "overwhelm", "nervous", "scared", "fear", "worried", "worry", "restless", "uneasy"],
    response:
      "I hear how anxious and tense things feel right now—anxiety makes every thought feel like an emergency, even when you're safe in this moment.\nLet's steady your body first: take 3 slow breaths (in 4s, hold 4s, out 6s) and drop your shoulders. Once your chest feels a little lighter, you can break down whatever triggered it here with me.",
    stage2:
      "When anxiety keeps buzzing, shrink your focus to just the next 30 minutes instead of the whole week. Try the 5–4–3–2–1 Sensory Grounding exercise or Soft Rain audio to calm your nervous system.",
    quickReplies: ["Start 5-4-3-2-1 grounding", "Start breathing exercise", "Help me stop overthinking"],
    priority: 10,
  },
  {
    topic: "dull_low",
    keywords: [
      "dull", "mood off", "feeling off", "not okay", "not good", "not fine", "feeling bad", "not happy",
      "bored", "sad", "depressed", "depression", "down", "low", "empty", "numb",
      "hopeless", "crying", "cry", "upset", "unhappy", "heavy", "miserable", "demotivated",
    ],
    response:
      "I'm really sorry you're feeling low right now. Carrying that heaviness hurts, and you don't have to pretend everything is fine.\nBe gentle with yourself right now—drink a glass of water, take two slow 4–4–6 breaths to ease the tightness, and try putting even two honest lines into your Private Journal or listening to Warm Calm Pad. If you want to talk about what's hurting, I'm listening.",
    stage2:
      "On heavy days, don't wait to feel motivated—tiny acts of care count: step into fresh air or daylight for 3 minutes, eat something warm, or reach out to one person you trust (or iCall at 9152987821 if it feels too heavy alone).",
    quickReplies: ["Give me a quick mood lift", "This has been going on for weeks", "Open relaxing music"],
    priority: 10,
  },
  {
    topic: "stress",
    keywords: [
      "stress", "stressed", "tension", "tensed", "pressure", "disturbed", "deadline",
      "exam", "exams", "test", "marks", "grade", "cgpa", "backlog", "failed", "fail",
      "placement", "interview", "assignment", "study", "studies", "syllabus", "college",
      "workload", "office", "job", "career", "future", "confused", "stuck",
    ],
    response:
      "That kind of stress wears you down fast, especially when everything feels urgent at once. Let's take some pressure off right now:\n1. Drop everything else for 2 minutes and do 3 slow 4–4–6 breaths.\n2. Pick just ONE priority (not ten) and give it a single 15-minute focus block.\nIf exams, marks, or work deadlines are piling up, tell me which one is stressing you most and we'll break it down.",
    stage2:
      "Here's a quick stress reset: write your top 3 tasks on paper, hide 2 of them for the next hour, and start only the easiest tiny chunk of task #1. Momentum cuts stress fast.",
    quickReplies: ["I have too much to do", "Give me focus tips", "Start breathing exercise"],
    priority: 9,
  },
  {
    topic: "sleep",
    keywords: ["sleep", "insomnia", "sleepless", "nightmares", "awake", "night"],
    response:
      "Not being able to sleep leaves you exhausted and makes every emotion feel sharper. Try this tonight: lower screen brightness, turn on Ocean Waves or Soft Rain in Relaxing Music, and do 4 slow 4–4–6 breaths to signal safety to your body.",
    stage2:
      "If sleep still won't come after 20 minutes, stop fighting the clock—sit up in dim light, write the thoughts keeping you awake into your Journal, and let your eyes rest.",
    quickReplies: ["Open relaxing music", "Start breathing exercise", "Open wellness guide"],
    priority: 9,
  },
  {
    topic: "lonely",
    keywords: ["lonely", "alone", "isolated", "no friends", "homesick", "hostel", "left out", "unseen"],
    response:
      "Feeling lonely or unseen is one of the quietest, heaviest pains—I'm glad you reached out here instead of holding it silently. When loneliness hits, small low-pressure connections help: send a short 'hey, how are you?' to one person, sit in a lively common space for 15 minutes, or talk freely with a confidential listener at iCall (9152987821).",
    stage2:
      "Remember that feeling lonely doesn't mean you don't matter—often people around us are just caught up in their own stress. Writing what you wish someone understood in your Journal can also bring real relief.",
    quickReplies: ["Open journal", "Show me helplines", "Not really, no"],
    priority: 8,
  },
  {
    topic: "relationship",
    keywords: ["breakup", "heartbreak", "relationship", "argument", "fight", "parents", "family", "friend", "ignoring", "scolding", "expectations"],
    response:
      "Being hurt or pressured by someone close—whether family, a friend, or a partner—cuts deeply because those bonds matter. Give yourself 10 quiet minutes before replying so adrenaline settles, write what you genuinely feel in your Private Journal, and protect your peace today.",
    stage2:
      "When you're ready to talk to them, use calm 'I felt hurt when…' statements instead of defending everything at once. And if you can't change their reaction today, focus on caring for yourself first.",
    quickReplies: ["It's about someone specific", "Open journal", "Start breathing exercise"],
    priority: 8,
  },
  {
    topic: "anger",
    keywords: ["angry", "anger", "frustrated", "frustration", "furious", "mad", "irritated", "annoyed", "unfair"],
    response:
      "Your anger makes sense—it's usually a signal that something felt unfair or a boundary was crossed. Before reacting, give your body 60 seconds of slow exhales (4–4–6 breathing) and unclench your jaw/shoulders so you stay in control of what you say next.",
    stage2:
      "Try putting the unfiltered version of what angered you into your Private Journal so it leaves your chest safely without escalating the situation.",
    quickReplies: ["It's about someone specific", "Start breathing exercise", "Open journal"],
    priority: 7,
  },
  {
    topic: "burnout",
    keywords: ["tired", "exhausted", "burnt", "burnout", "energy", "fatigue", "drained", "lazy", "weak", "headache"],
    response:
      "Running on empty isn't laziness—your mind and body are genuinely asking for recovery. Drink a full glass of water, look away from your screen for 20 seconds, and give yourself even 15 guilt-free minutes to rest or listen to Soft Rain.",
    stage2:
      "If tiredness won't go away even after sleep, treat rest like scheduled maintenance: drop one non-essential task today and read the Burnout guide for recovery steps.",
    quickReplies: ["Open relaxing music", "Log hydration", "Open wellness guide"],
    priority: 7,
  },
  {
    topic: "self_doubt",
    keywords: ["worthless", "loser", "useless", "confidence", "compare", "comparison", "guilt", "regret", "mistake", "doubt"],
    response:
      "Being harsh on yourself after a mistake or comparison only adds a second wound on top of what already hurt. One setback doesn't erase your worth or potential—talk to yourself the way you'd comfort a close friend in the same spot, then pick just one small step forward.",
    stage2:
      "Try writing down one thing you learned or one thing you handled well this week in your Journal—your brain needs real evidence to counter self-doubt.",
    quickReplies: ["Open journal", "I have too much to do", "Open wellness guide"],
    priority: 8,
  },
  {
    topic: "positive",
    keywords: ["happy", "good", "great", "grateful", "excited", "proud", "better", "calm", "fine", "relaxed", "awesome", "glad", "cool", "chill", "chilled", "nice", "wonderful", "amazing", "fantastic", "lovely", "all good", "doing well", "not bad", "pretty good", "feeling better", "okay", "ok", "alright"],
    response:
      "That's genuinely wonderful to hear—I'm really glad you're feeling good! Taking a moment to notice and savor positive feelings builds resilience. Want to save what made today better in your Private Journal or log it in your Mood Tracker?",
    stage2:
      "So glad things are feeling brighter! Keep taking care of yourself with a glass of water or a quick mood check-in.",
    quickReplies: ["Open journal", "Open wellness pathway"],
    priority: 10,
  },
  {
    topic: "thanks",
    keywords: ["thank", "thanks", "helpful", "appreciate"],
    response: "Always here for you. Checking in with yourself and asking for support is a real strength.",
    stage2: "Anytime! Take care of yourself today, and come back whenever you need a reset.",
    quickReplies: ["I have something else on my mind", "Open wellness pathway"],
    priority: 3,
  },
  {
    topic: "music",
    keywords: ["music", "sound", "audio", "relax", "meditate", "meditation", "grounding", "breathe", "breathing"],
    response:
      "Slowing down your nervous system starts with your senses. Try Relaxing Music (Soft Rain, Ocean Waves, Warm Calm Pad), 4–4–6 Breathing, or 5–4–3–2–1 Sensory Grounding.",
    stage2:
      "You can jump right into the Breathe & Unwind section below—pair Soft Rain with 4–4–6 breathing for 2 minutes.",
    quickReplies: ["Open relaxing music", "Start 5-4-3-2-1 grounding", "Start breathing exercise"],
    priority: 4,
  },
  {
    topic: "guide",
    keywords: ["tip", "tips", "cope", "coping", "guide", "education", "pathway", "solve", "solution", "advice", "help"],
    response:
      "I'd really like to help you work through this. Tell me in a few words what's bothering you most right now (for example: exams, feeling dull/low, anxiety, sleep, or someone in your life), or try the Interactive Wellness Pathway.",
    stage2:
      "You can also check the Wellness Guide section for step-by-step coping strategies on Stress, Anxiety, Low Mood, and Burnout.",
    quickReplies: ["I'm stressed about exams", "Feeling dull or low", "Open wellness pathway"],
    priority: 1,
  },
  {
    topic: "identity",
    keywords: ["who are you", "what are you", "your name", "are you real", "are you a bot", "are you human", "are you ai", "are you a robot", "real person", "chatbot"],
    response:
      "I'm the Mind Haven companion — an automated support assistant, not a person and not a therapist. I can listen, suggest calming tools like breathing or journaling, and point you to real helplines when you need a human voice. Right now I'm in simple offline mode, so my replies are pre-written; with an AI key switched on I can talk much more naturally.",
    stage2:
      "Just to be clear again: I'm software, not a human counsellor. If you'd like to talk to a trained person, the Emergency Support page lists free, confidential helplines.",
    quickReplies: ["Show me helplines", "Open wellness pathway", "I want to talk about my day"],
    priority: 12,
  },
  {
    topic: "howareyou",
    keywords: ["how are you", "how r you", "how are u", "what's up", "whats up", "sup"],
    response:
      "Thanks for asking! I'm just an app, so I don't have feelings the way you do, but I'm here and ready to listen. How are *you* doing today?",
    stage2:
      "I'm here whenever you want to talk. Tell me a bit about your day, or pick something to try below.",
    quickReplies: ["I'm doing good", "A bit stressed", "Feeling low"],
    priority: 11,
  },
  {
    topic: "greeting",
    keywords: ["hi", "hello", "hey", "hii", "helo", "namaste", "morning", "evening"],
    response: "Hi—glad you're here. What's weighing on you today, or how are you feeling right now?",
    stage2: "Hey again! Tell me what's on your mind—whether it's stress, feeling dull, sleep, or anything else.",
    quickReplies: ["I'm stressed about exams", "Feeling dull or low", "Feeling anxious or overthinking"],
    priority: 0,
  },
];

function detectRule(text, words) {
  // Pass 1: exact whole-word/phrase matches (so "happy" never fuzzy-matches "unhappy")
  let bestExact = null;
  for (const rule of CHAT_RULES) {
    if (rule.keywords.some((k) => matchesKeyword(text, words, k, false))) {
      if (!bestExact || rule.priority > bestExact.priority) bestExact = rule;
    }
  }
  if (bestExact) return bestExact;

  // Pass 2: typo-tolerant fuzzy matches (same starting letter, distance <= 1)
  let bestFuzzy = null;
  for (const rule of CHAT_RULES) {
    if (rule.keywords.some((k) => matchesKeyword(text, words, k, true))) {
      if (!bestFuzzy || rule.priority > bestFuzzy.priority) bestFuzzy = rule;
    }
  }
  return bestFuzzy;
}

/**
 * Smart multi-turn problem-solving reply engine used when no AI API key is active.
 * Supports typo tolerance, word-boundary matching, history-aware continuation,
 * and anti-repetition.
 */
function findChatResponse(message, history = []) {
  const text = normalizeText(message);
  const words = tokenizeWords(text);
  const previousBotReplies = new Set(
    history.filter((m) => m.role === "bot").map((m) => m.text)
  );

  // 1. Check follow-up / concrete problem-solving prompts first
  for (const f of FOLLOWUP_SOLUTIONS) {
    if (f.match.some((m) => matchesKeyword(text, words, m)) && !previousBotReplies.has(f.reply)) {
      return { reply: f.reply, quickReplies: f.quickReplies };
    }
  }

  // 2. Score primary topic rules (exact first, then typo-tolerant fuzzy)
  // "not good", "not okay", "isn't fine" etc. must NOT count as positive.
  const NEGATED_POSITIVE =
    /(?:\bnot|n't|\bnever|\bno longer)\s+(?:really\s+|very\s+|so\s+|that\s+|feeling\s+|doing\s+|too\s+)*(?:good|great|happy|fine|okay|ok|cool|well|better|calm|relaxed|alright|nice)\b/;
  let matchedRule = detectRule(text, words);
  if (matchedRule && matchedRule.topic === "positive" && NEGATED_POSITIVE.test(text)) {
    matchedRule = CHAT_RULES.find((r) => r.topic === "dull_low") || matchedRule;
  }
  if (matchedRule) {
    // If user shifted from low mood to happy/good, acknowledge the uplift warmly
    if (matchedRule.topic === "positive") {
      const hadLowEarlier = history.some(
        (m) => m.role === "user" && /\b(sad|dull|low|down|stressed|anxious|depressed)\b/i.test(m.text || "")
      );
      if (hadLowEarlier) {
        return {
          reply:
            "I'm genuinely glad your mood lifted and you're feeling happier now! After a heavy moment, noticing that shift really matters. Want to save what helped you feel better in your Private Journal?",
          quickReplies: ["Open journal", "Open wellness pathway"],
        };
      }
    }
    if (!previousBotReplies.has(matchedRule.response)) {
      return { reply: matchedRule.response, quickReplies: matchedRule.quickReplies || [] };
    }
    if (matchedRule.stage2 && !previousBotReplies.has(matchedRule.stage2)) {
      return { reply: matchedRule.stage2, quickReplies: matchedRule.quickReplies || [] };
    }
  }

  // 3. Context-aware continuation from earlier user turns (handles "why", "how", "yes", "what to do", etc.)
  const priorUserTurns = history.filter((m) => m.role === "user").reverse();
  for (const prev of priorUserTurns) {
    const prevNorm = normalizeText(prev.text);
    const prevWords = tokenizeWords(prevNorm);
    const prevRule = detectRule(prevNorm, prevWords);
    if (prevRule && prevRule.topic !== "greeting") {
      if (prevRule.stage2 && !previousBotReplies.has(prevRule.stage2)) {
        return { reply: prevRule.stage2, quickReplies: prevRule.quickReplies || [] };
      }
    }
  }

  // 4. Reflective non-repetitive fallback tailored to the user's own words
  const snippet = message.trim().slice(0, 70);
  const dynamicFallbacks = [
    {
      reply: `Thanks for telling me "${snippet}". I'm a simple offline assistant, so I may not fully understand that — how are you feeling right now: doing fine, stressed, low, or anxious?`,
      quickReplies: ["I'm doing fine", "Stress & overload", "Feeling dull or low", "Anxiety & overthinking"],
    },
    {
      reply:
        "Thank you for sharing more. Let's turn this into one concrete next step right now: would you prefer a 2-minute physical reset (breathing or 5–4–3–2–1 grounding), writing it privately in your Journal, or breaking the problem into a 15-minute plan?",
      quickReplies: ["Make a 15-min plan", "Start 5-4-3-2-1 grounding", "Open journal"],
    },
    {
      reply:
        "I'm still listening. You can also try the Interactive Wellness Pathway to get matched to an activity in two clicks, or explore verified helplines in Resources if you'd like to talk to a trained counsellor.",
      quickReplies: ["Open wellness pathway", "Open wellness guide", "Show me helplines"],
    },
  ];

  for (const fb of dynamicFallbacks) {
    if (!previousBotReplies.has(fb.reply)) {
      return fb;
    }
  }
  return dynamicFallbacks[1];
}

const WELLNESS_GUIDES = [
  {
    id: "stress-management",
    category: "Stress Management",
    readTime: "4 min read",
    title: "Understanding Stress & Burnout in College",
    summary:
      "Learn how academic pressures trigger chronic stress, and discover grounded strategies to recover cognitive energy.",
    signs: [
      "Tight shoulders, headaches, or racing thoughts before exams and deadlines",
      "Feeling like every assignment or expectation is equally urgent",
      "Procrastinating because starting feels overwhelming",
    ],
    strategies: [
      "Break one big task into a 15-minute starter step instead of planning the whole week at once.",
      "Use the 4–4–6 breathing cycle twice before studying or an interview to lower heart rate.",
      "Protect a 10-minute screen-free break after every 50 minutes of focused work.",
    ],
  },
  {
    id: "anxiety-awareness",
    category: "Anxiety Awareness",
    readTime: "5 min read",
    title: "Recognizing Anxiety vs Everyday Worry",
    summary:
      "Understand the physiological markers of anxiety and how grounding techniques help regulate the nervous system.",
    signs: [
      "Restlessness, rapid heartbeat, or 'what-if' loops late at night",
      "Difficulty concentrating or feeling suddenly overwhelmed",
      "Avoiding classes, conversations, or tasks out of worry",
    ],
    strategies: [
      "Practice 5–4–3–2–1 sensory grounding: name 5 things you see, 4 you touch, 3 you hear, 2 you smell, 1 you taste.",
      "Write worries down in your Private Journal so your brain stops trying to hold them all.",
      "Pair breathing with a calm ambient soundscape (Soft Rain or Ocean Waves) to anchor your attention.",
    ],
  },
  {
    id: "depression-awareness",
    category: "Depression Awareness",
    readTime: "5 min read",
    title: "Navigating Persistent Low Mood",
    summary:
      "Distinguish temporary rough days from ongoing depression and learn gentle, low-friction daily steps.",
    signs: [
      "Low energy, sleeping too much or too little, or feeling emotionally numb",
      "Losing interest in hobbies, classes, or talking with friends",
      "Harsh self-criticism even over minor setbacks",
    ],
    strategies: [
      "Aim for micro-momentum: open a curtain, drink water, or send one short text to a friend.",
      "Track your mood daily to notice triggers and patterns without judging yourself.",
      "Reach out to a trusted mentor, campus counsellor, or a helpline if low mood persists beyond two weeks.",
    ],
  },
  {
    id: "self-care",
    category: "Self-Care",
    readTime: "4 min read",
    title: "Building Realistic Hydration, Sleep & Rest Habits",
    summary:
      "Maintain emotional resilience through small physical habits that prevent exhaustion and academic burnout.",
    signs: [
      "Waking up tired even after 7–8 hours in bed",
      "Skipping meals, water, and movement during busy weeks",
      "Irritability or feeling mentally foggy by mid-afternoon",
    ],
    strategies: [
      "Treat rest and hydration (8 glasses/day) as scheduled maintenance, not a reward you have to earn.",
      "Follow the 20-20-20 eye-break rule and roll your shoulders every hour.",
      "Wind down 30 minutes before sleep with relaxing soundscapes instead of scrolling.",
    ],
  },
  {
    id: "professional-support",
    category: "Professional Support",
    readTime: "3 min read",
    title: "When & How to Reach Out for Professional Help",
    summary:
      "Know when self-care isn't enough and how free, confidential Indian helplines and campus counsellors can support you.",
    signs: [
      "Distress that interferes with sleep, eating, classes, or daily safety",
      "Feeling hopeless, trapped, or carrying heavy thoughts alone for weeks",
      "Wanting confidential guidance from a trained mental health professional",
    ],
    strategies: [
      "Call KIRAN (1800-599-0019, 24/7 toll-free) or iCall (9152987821) for free, confidential counselling.",
      "Bring a short note from your Mood Tracker or Private Journal to help explain how you've been feeling.",
      "In any immediate crisis or danger, contact Emergency Services (112) or a trusted person nearby right away.",
    ],
  },
];

const SELF_CARE_REMINDERS = [
  "Quick check — have you had a glass of water in the last hour?",
  "Drop your shoulders away from your ears and stretch for ten seconds.",
  "20-20-20 eye break: look 20 feet away from your screen for 20 seconds.",
  "When did you last eat something nourishing? Even a small snack helps.",
  "Take one slow 4–4–6 breath before switching to your next task.",
  "Step away from your desk for two minutes and walk around.",
];

module.exports = {
  QUOTES,
  HELPLINES,
  WELLNESS_GUIDES,
  SELF_CARE_REMINDERS,
  findChatResponse,
  checkCrisis,
  CRISIS_RESPONSE,
};
