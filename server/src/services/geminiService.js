import { GoogleGenAI } from '@google/genai';
import { AI_CONFIG, getGeminiApiKey } from '../config/aiConfig.js';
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
    msg.includes('permission') ||
    msg.includes('unauthorized')
  ) {
    return new HttpError(
      503,
      'AI service authentication failed. Please check GEMINI_API_KEY configuration.'
    );
  }

  if (
    status === 404 ||
    msg.includes('model') ||
    msg.includes('not found') ||
    msg.includes('unsupported')
  ) {
    return new HttpError(
      503,
      'The configured Gemini model is currently unavailable.'
    );
  }

  if (
    msg.includes('timeout') ||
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

/**
 * Create a reusable Gemini client wrapper with centralized model, timeout, and error handling.
 */
export function createGeminiService({
  apiKeyProvider = getGeminiApiKey,
  sdkFactory = (apiKey) => new GoogleGenAI({ apiKey }),
  model = AI_CONFIG.model,
  timeoutMs = AI_CONFIG.timeoutMs,
} = {}) {
  function isConfigured() {
    const key = apiKeyProvider();
    return typeof key === 'string' && key.trim().length > 0;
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

    const ai = sdkFactory(apiKey.trim());
    let timeoutHandle;

    try {
      const generationPromise = ai.models.generateContent({
        model,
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
    } catch (error) {
      throw classifyGeminiError(error);
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  return {
    model,
    isConfigured,
    generateJson,
  };
}

export const defaultGeminiService = createGeminiService();
