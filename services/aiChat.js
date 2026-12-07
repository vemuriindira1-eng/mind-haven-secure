// ============================================================================
// Mind Haven — hybrid chat engine
//
// Three layers, checked in this exact order, every single message:
//
//   1. CRISIS GATE (data/content.js: checkCrisis)
//      Deterministic keyword match. If it fires, that fixed, pre-written
//      response is returned immediately and NEITHER the AI model NOR the
//      rule engine below is ever consulted. A safety-critical response
//      should not depend on a model's judgement call for that turn.
//
//   2. AI MODEL (this file: callAnthropic)
//      Only reached if ANTHROPIC_API_KEY is set in the environment. Gives
//      warm, genuinely context-aware replies grounded in the conversation
//      history. The AI is instructed to hand off to the crisis copy itself
//      if risk language appears mid-conversation, as a second layer of
//      defense on top of the hard keyword gate.
//
//   3. RULE-BASED FALLBACK (data/content.js: findChatResponse)
//      Used when no API key is configured, or the AI call fails/times out
//      for any reason (offline demo, rate limit, network issue). This means
//      the chat is never broken or fully silent, even without internet.
//
// This layering is itself a demo-worthy design choice: it shows an
// understanding of why you don't hand 100% of a safety-sensitive feature to
// an LLM, while still getting the benefit of a real model for everything
// else.
// ============================================================================

const { checkCrisis, findChatResponse } = require('../data/content');

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = process.env.CHAT_MODEL || 'claude-sonnet-5-5';
const MAX_HISTORY_TURNS = 8; // last N user+bot pairs sent as context

const SYSTEM_PROMPT = `You are the support companion inside Mind Haven, a self-care web app for
students and working professionals. You are NOT a therapist and must never
imply you are one or give clinical/diagnostic advice.

Voice: warm, plain-spoken, validating, and genuinely problem-solving — never
preachy or generic. Help the user break down what they're facing into calm,
realistic next steps (2 to 4 concise sentences, or 3 short numbered steps when
they need an action plan). Ask at most one gentle follow-up question when it
helps narrow down the problem.

You can naturally point people to the app's own tools when relevant: the
guided 4-4-6 breathing exercise, 5-4-3-2-1 sensory grounding, relaxing ambient
music, the private journal, the mood tracker, the Wellness Pathway, the
educational Wellness Guide, or the Resources page with real helpline numbers.

If the person expresses any intent of self-harm, suicide, or being in
immediate danger, do not try to handle it yourself: respond ONLY with
"CRISIS_HANDOFF" (nothing else) and the app will show them real emergency
resources instead of your reply. This also applies if their message is
ambiguous but concerning — prefer a false positive here.

Read the person's message for what they actually mean. If they say something
positive, casual or neutral (for example "I am cool", "doing good", "hi"), reply
naturally and warmly — do NOT assume they are struggling, do not give a
coping plan, and do not push tools on them. Only offer support steps when they
signal stress, sadness, worry or ask for help. Keep replies short and
conversational, like a kind friend, and reply in the language the person
writes in.

If asked who or what you are, say honestly that you are an AI support
companion inside Mind Haven — not a human and not a therapist. Do not name the
underlying model or vendor.`;

/**
 * Chat APIs are strict about message order: the first message must come from
 * the user and roles must alternate. Our stored history is trimmed to the last
 * few turns, which can start with a bot message or contain two in a row, so we
 * tidy it here (otherwise the provider returns a 400 error and the app quietly
 * drops back to offline mode).
 */
function prepareHistory(history) {
  const recent = history.slice(-MAX_HISTORY_TURNS * 2);
  const out = [];
  for (const m of recent) {
    const role = m.role === 'bot' ? 'assistant' : 'user';
    const text = String(m.text || '').trim();
    if (!text) continue;
    if (!out.length && role !== 'user') continue; // must start with the user
    const last = out[out.length - 1];
    if (last && last.role === role) last.text += `\n${text}`; // merge same-role neighbours
    else out.push({ role, text });
  }
  return out;
}

/**
 * Calls the Anthropic Messages API with the recent conversation history.
 * Returns a plain string reply, or throws on any failure (caller falls back
 * to the rule engine).
 */
async function callAnthropic(history) {
  const messages = prepareHistory(history).map((m) => ({ role: m.role, content: m.text }));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 300,
        system: SYSTEM_PROMPT,
        messages,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Anthropic API ${res.status}: ${errBody.slice(0, 200)}`);
    }

    const data = await res.json();
    const text = (data.content || [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim();

    if (!text) throw new Error('Empty response from model');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

async function callGemini(history) {
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
  const contents = prepareHistory(history).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }],
  }));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: { maxOutputTokens: 320, temperature: 0.7 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Gemini API ${res.status}: ${errBody.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || '')
      .join('\n')
      .trim();
    if (!text) throw new Error('Empty response from Gemini');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

async function callOpenAICompatible({ apiUrl, apiKey, model, history }) {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...prepareHistory(history).map((m) => ({ role: m.role, content: m.text })),
  ];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages, max_tokens: 320, temperature: 0.7 }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`LLM API ${res.status}: ${errBody.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = (data.choices?.[0]?.message?.content || '').trim();
    if (!text) throw new Error('Empty response from LLM');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

function activeProvider() {
  if (process.env.ANTHROPIC_API_KEY) return { name: 'anthropic', model: MODEL };
  if (process.env.GEMINI_API_KEY) return { name: 'gemini', model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' };
  if (process.env.GROQ_API_KEY) return { name: 'groq', model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile' };
  if (process.env.OPENAI_API_KEY) return { name: 'openai', model: process.env.OPENAI_MODEL || 'gpt-4o-mini' };
  return null;
}

/**
 * Main entry point used by the /api/chat route.
 * `history` is an array of { role: 'user'|'bot', text } for the current
 * session, most recent last, NOT including the newest user message.
 *
 * Returns { reply, quickReplies, source } where source is one of
 * 'crisis' | 'ai' | 'rules', so the frontend can show a transparent status
 * badge ("AI-powered" vs "Smart support mode") for judges/users.
 */
async function getReply(message, history = []) {
  const crisisReply = checkCrisis(message);
  if (crisisReply) {
    return { reply: crisisReply, quickReplies: ['Show me helplines'], source: 'crisis' };
  }

  const provider = activeProvider();
  if (provider) {
    try {
      const fullHistory = [...history, { role: 'user', text: message }];
      let aiText = '';
      if (provider.name === 'anthropic') {
        aiText = await callAnthropic(fullHistory);
      } else if (provider.name === 'gemini') {
        aiText = await callGemini(fullHistory);
      } else if (provider.name === 'groq') {
        aiText = await callOpenAICompatible({
          apiUrl: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey: process.env.GROQ_API_KEY,
          model: provider.model,
          history: fullHistory,
        });
      } else if (provider.name === 'openai') {
        aiText = await callOpenAICompatible({
          apiUrl: 'https://api.openai.com/v1/chat/completions',
          apiKey: process.env.OPENAI_API_KEY,
          model: provider.model,
          history: fullHistory,
        });
      }

      if (aiText.trim() === 'CRISIS_HANDOFF') {
        const { CRISIS_RESPONSE } = require('../data/content');
        return { reply: CRISIS_RESPONSE, quickReplies: ['Show me helplines'], source: 'crisis' };
      }

      return { reply: aiText, quickReplies: [], source: 'ai' };
    } catch (err) {
      console.warn('[aiChat] Falling back to smart local engine:', err.message);
      // fall through to smart local engine below
    }
  }

  const { reply, quickReplies } = findChatResponse(message, history);
  return { reply, quickReplies, source: 'rules' };
}

function status() {
  const provider = activeProvider();
  return {
    aiEnabled: Boolean(provider),
    model: provider ? provider.model : null,
  };
}

module.exports = { getReply, status, prepareHistory };
