import { AI_CONFIG } from '../config/aiConfig.js';

/**
 * In-memory sliding-window rate limiter keyed by authenticated UID or IP.
 */
export function createRateLimiter({
  windowMs = AI_CONFIG.rateLimitWindowMs,
  maxRequests = AI_CONFIG.rateLimitMaxRequests,
  keyFn = (req) => req.user?.uid || req.ip || 'anonymous',
} = {}) {
  const hits = new Map();

  return function rateLimitMiddleware(req, res, next) {
    const key = keyFn(req);
    const now = Date.now();
    const cutoff = now - windowMs;

    if (hits.size > 5000) {
      for (const [entryKey, timestamps] of hits.entries()) {
        if (!timestamps.some((ts) => ts > cutoff)) {
          hits.delete(entryKey);
        }
      }
    }

    const recent = (hits.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((recent[0] + windowMs - now) / 1000)
      );
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message: 'Too many requests. Please wait a moment before trying again.',
      });
    }

    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}
