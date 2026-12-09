import { GoogleGenAI } from '@google/genai';
import {
  AI_CONFIG,
  getGeminiApiKey,
  getGeminiModel,
} from '../config/aiConfig.js';
import { HttpError } from '../utils/eventValidation.js';

export function parseStrictJsonResponse(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new HttpError(502, 'AI returned an empty response.');
  }

  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    throw new HttpError(
      502,
      'AI returned a malformed response that could not be parsed.'
    );
  }
}

function sanitizeErrorForLog(error) {
  const status = error?.status || error?.statusCode || 'unknown';
  const rawMsg = String(error?.message || error || 'Unknown error');
  // Redact any API key patterns just in case an upstream URL/message includes one
  const safeMsg = rawMsg
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
  return { status, safeMsg };
}

export function classifyGeminiError(error) {
  if (error instanceof HttpError) {
    return error;
  }

  const status = Number(error?.status || error?.statusCode || 0);
  const msg = String(error?.message || '').toLowerCase();

  if (
    status === 429 ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit')
  ) {
    return new HttpError(
      429,
      'AI service quota or rate limit reached. Please try again in a moment.'
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    msg.includes('api_key') ||
    msg.includes('api key') ||
    msg.includes('permission') ||
    msg.includes('unauthorized')
  ) {
    return new HttpError(
      503,
      'AI service authentication failed. Please verify GEMINI_API_KEY configuration.'
    );
  }

  if (
    status === 404 ||
    msg.includes('not_found') ||
    msg.includes('not found') ||
    msg.includes('no longer available') ||
    msg.includes('unsupported')
  ) {
    return new HttpError(
      503,
      'The configured Gemini model is unavailable or unsupported.'
    );
  }

  if (
    status === 503 &&
    (msg.includes('unavailable') || msg.includes('high demand'))
  ) {
    return new HttpError(
      503,
      'The Gemini AI service is experiencing temporary high demand. Please try again shortly.'
    );
  }

  if (
    status === 504 ||
    msg.includes('timeout') ||
    msg.includes('deadline') ||
    msg.includes('aborted') ||
    error?.name === 'AbortError'
  ) {
    return new HttpError(504, 'AI request timed out. Please try again.');
  }

  if (
    msg.includes('network') ||
    msg.includes('fetch failed') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('etimedout')
  ) {
    return new HttpError(
      503,
      'Unable to reach the Gemini AI service due to a network error.'
    );
  }

  return new HttpError(
    502,
    'The AI service encountered an unexpected error. Please try again.'
  );
}

function isTransientHighDemandError(error) {
  const status = Number(error?.status || error?.statusCode || 0);
  const msg = String(error?.message || '').toLowerCase();
  return (
    status === 503 ||
    status === 504 ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('deadline')
  );
}

/**
 * Create a reusable Gemini client wrapper with centralized model, timeout, fallback, and safe logging.
 */
export function createGeminiService({
  apiKeyProvider = getGeminiApiKey,
  sdkFactory = (apiKey, timeout) =>
    new GoogleGenAI({ apiKey, httpOptions: { timeout } }),
  model,
  modelProvider = () => model || getGeminiModel(),
  fallbackModels = [],
  timeoutMs = AI_CONFIG.timeoutMs,
} = {}) {
  function isConfigured() {
    const key = apiKeyProvider();
    return typeof key === 'string' && key.trim().length > 0;
  }

  async function invokeSingleModel(
    ai,
    targetModel,
    { systemInstruction, prompt, temperature }
  ) {
    let timeoutHandle;
    try {
      const generationPromise = ai.models.generateContent({
        model: targetModel,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          temperature,
        },
      });

      const timeoutPromise = new Promise((_, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(new HttpError(504, 'AI request timed out. Please try again.'));
        }, timeoutMs);
      });

      const response = await Promise.race([generationPromise, timeoutPromise]);
      const rawText =
        typeof response?.text === 'function'
          ? response.text()
          : response?.text ||
            response?.candidates?.[0]?.content?.parts?.[0]?.text ||
            '';

      return parseStrictJsonResponse(rawText);
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  async function generateJson({
    systemInstruction,
    prompt,
    temperature = 0.3,
  }) {
    const apiKey = apiKeyProvider();
    if (!apiKey || !apiKey.trim()) {
      throw new HttpError(
        503,
        'Gemini AI service is not configured. Set GEMINI_API_KEY in server/.env.'
      );
    }

    const primaryModel = modelProvider();
    const candidates = Array.from(
      new Set([primaryModel, ...(Array.isArray(fallbackModels) ? fallbackModels : [])])
    ).filter(Boolean);

    const ai = sdkFactory(apiKey.trim(), timeoutMs);
    let lastError = null;

    for (let i = 0; i < candidates.length; i += 1) {
      const targetModel = candidates[i];
      try {
        return await invokeSingleModel(ai, targetModel, {
          systemInstruction,
          prompt,
          temperature,
        });
      } catch (error) {
        lastError = error;
        const { status, safeMsg } = sanitizeErrorForLog(error);
        console.error(
          `[CampusPulse][Gemini] Model "${targetModel}" failed (status=${status}): ${safeMsg}`
        );

        const hasNext = i < candidates.length - 1;
        if (hasNext && isTransientHighDemandError(error)) {
          continue;
        }
        throw classifyGeminiError(error);
      }
    }

    throw classifyGeminiError(lastError);
  }

  return {
    get model() {
      return modelProvider();
    },
    isConfigured,
    generateJson,
  };
}

export const defaultGeminiService = createGeminiService({
  fallbackModels: AI_CONFIG.fallbackModels,
});
