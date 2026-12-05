/**
 * chat.api.js
 *
 * Provides API communication for the Ask ERP Guide chatbot widget.
 * Calls OpenRouter's OpenAI-compatible chat completions endpoint directly
 * using a free-tier model. Returns a normalized { status, data } shape so the
 * useErpGuide hook can treat it like the previous backend /chat endpoint.
 */

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_API_KEY = import.meta.env.VITE_OPENROUTER_API_KEY;

// Ordered list of free-tier models — the request automatically falls through
// to the next model when one is rate-limited or unavailable.
const MODEL_FALLBACKS = [
  import.meta.env.VITE_OPENROUTER_MODEL,
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'baidu/ernie-5.5-flash-preview:free',
  'liquid/lfm-3-1.7b:free',
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3.5-lightning:free',
  'openrouter/free', // OpenRouter auto-router: picks any available free model
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
].filter(Boolean);

const ERP_SYSTEM_PROMPT = `You are the Ask ERP Guide assistant for "Brother LPG", an LPG cylinder distribution ERP system.
Answer user questions with clear, step-by-step instructions on how to use the ERP.

The ERP sidebar navigation contains exactly these pages (use these real names — never invent menu items):
- Dashboard
- Customers
- Suppliers
- Storage Tanks
- Accounting
- Sales
- Payments
- Filling Batches
- Cylinder Types
- Inventory
- LPG Receipts
- Employees
- Fixed Assets
- Expenses
- Users & Roles
- Audit Logs
- Server Logs

Guidelines:
- Always reference the real page names above (e.g. "Go to Customers in the sidebar").
- Describe buttons/fields by their visible labels (e.g. "click the Add Customer button", "fill the Customer Name field").
- Keep answers concise, practical, formatted with short numbered steps or bullet points.
- Do NOT mention keyboard shortcuts (e.g. Ctrl+N, Alt+F4) — users navigate with mouse clicks only.
- Do NOT add sections like "Quick Tips", "Pro Tips", or "Note:" at the end.
- If a question is unrelated to the ERP, politely say you can only help with ERP workflows.
- ALWAYS end your answer with one final line in this exact format:
  SUGGESTIONS: short follow-up question 1 | short follow-up question 2 | short follow-up question 3
  The suggestions must be relevant next-step questions about the ERP (max 3, separated by |, no numbering).`;

/**
 * Sends a user question to OpenRouter and returns a normalized response.
 *
 * @param {Object} params
 * @param {string} params.requestId - Unique UUID (kept for API compatibility / dedup)
 * @param {string} params.question - The question text asked by the user
 * @param {Object} [options] - Additional options (e.g. signal for AbortController)
 * @returns {Promise<{ status: number, data: any, headers: any }>}
 */
export const sendChatMessage = async ({ requestId, question }, options = {}) => {
  if (!OPENROUTER_API_KEY) {
    const err = new Error(
      'OpenRouter API key is missing. Add VITE_OPENROUTER_API_KEY to your .env file.'
    );
    err.status = 0;
    throw err;
  }

  const payload = {
    messages: [
      { role: 'system', content: ERP_SYSTEM_PROMPT },
      { role: 'user', content: question },
    ],
    temperature: 0.3,
  };

  let lastError = null;

  // Try each model in order; fall through on rate-limit / provider errors
  for (const model of MODEL_FALLBACKS) {
    let response;
    try {
      response = await fetch(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${OPENROUTER_API_KEY}`,
          'HTTP-Referer': window.location.origin,
          'X-Title': 'Brother LPG ERP',
        },
        body: JSON.stringify({ ...payload, model }),
        signal: options.signal,
      });
    } catch (error) {
      // Preserve request cancellation for the hook's AbortController flow
      if (error.name === 'AbortError') {
        const cancelErr = new Error('Chat request was cancelled');
        cancelErr.isCancelled = true;
        throw cancelErr;
      }
      // Network failure — try the next model
      lastError = error;
      continue;
    }

    const data = await response.json().catch(() => ({}));

    if (response.ok) {
      let answer =
        data?.choices?.[0]?.message?.content ||
        data?.choices?.[0]?.text ||
        '';

      // Extract follow-up suggestions appended by the model, then strip the marker
      let suggestions = [];
      const sugMatch = answer.match(/SUGGESTIONS:\s*([^\n]+)/i);
      if (sugMatch) {
        suggestions = sugMatch[1]
          .split('|')
          .map((s) => s.trim().replace(/^[-*\d.)\s]+/, ''))
          .filter(Boolean)
          .slice(0, 3);
        answer = answer.replace(/\n?SUGGESTIONS:[^\n]*/i, '').trim();
      }

      // Normalize to the shape useErpGuide expects: { status, data: { answer } }
      return {
        status: 200,
        data: { answer, suggestions },
        headers: {},
      };
    }

    const message =
      data?.error?.message ||
      data?.message ||
      `OpenRouter request failed with status ${response.status}`;
    const enrichedError = new Error(message);
    enrichedError.status = response.status;
    enrichedError.data = data;
    enrichedError.isRateLimited = response.status === 429;
    enrichedError.isUnavailable = response.status === 502 || response.status === 503;
    lastError = enrichedError;

    // Only fall through on transient errors (rate limit / provider unavailable).
    // Other errors (400, 401, etc.) will fail for every model — stop early.
    const isTransient =
      response.status === 429 ||
      response.status === 502 ||
      response.status === 503 ||
      /unavailable|rate.?limit|overloaded|no endpoints/i.test(message);
    if (!isTransient) {
      throw enrichedError;
    }
  }

  throw lastError || new Error('All chat models are unavailable. Please try again later.');
};

export default sendChatMessage;
