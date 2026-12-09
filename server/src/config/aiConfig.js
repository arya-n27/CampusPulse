export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
export const GEMINI_FALLBACK_MODELS = Object.freeze([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
]);

export const AI_CONFIG = Object.freeze({
  defaultModel: DEFAULT_GEMINI_MODEL,
  fallbackModels: GEMINI_FALLBACK_MODELS,
  timeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS) || 10000,
  conciergeMaxMessageChars: 500,
  conciergeMaxHistoryTurns: 8,
  rateLimitWindowMs: 60 * 1000,
  rateLimitMaxRequests: 20,
});

export function getGeminiModel() {
  const configured = process.env.GEMINI_MODEL;
  return typeof configured === 'string' && configured.trim()
    ? configured.trim()
    : DEFAULT_GEMINI_MODEL;
}

export function getGeminiApiKey() {
  const key = process.env.GEMINI_API_KEY;
  return typeof key === 'string' ? key.trim() : '';
}

export function isGeminiConfigured() {
  return getGeminiApiKey().length > 0;
}
