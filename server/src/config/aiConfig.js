export const AI_CONFIG = Object.freeze({
  model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  timeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS) || 20000,
  conciergeMaxMessageChars: 500,
  conciergeMaxHistoryTurns: 8,
  rateLimitWindowMs: 60 * 1000,
  rateLimitMaxRequests: 20,
});

export function getGeminiApiKey() {
  const key = process.env.GEMINI_API_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

export function isGeminiConfigured() {
  return getGeminiApiKey().length > 0;
}
