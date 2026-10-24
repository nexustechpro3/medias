import { RATE_WINDOW_MS } from '../constants/index.js';
import { ApiError, CODES, sendError } from '../utils/errors.js';

// Simple in-memory sliding window rate limiter
function makeRateLimiter(limit) {
  const map = new Map(); // ip -> [timestamps]

  // Prune old entries periodically
  setInterval(() => {
    const cutoff = Date.now() - RATE_WINDOW_MS;
    for (const [ip, times] of map) {
      const trimmed = times.filter((t) => t > cutoff);
      if (trimmed.length === 0) map.delete(ip);
      else map.set(ip, trimmed);
    }
  }, RATE_WINDOW_MS).unref();

  return (req, res, next) => {
    const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - RATE_WINDOW_MS;
    const times = (map.get(ip) || []).filter((t) => t > cutoff);
    if (times.length >= limit) {
      const retryAfter = Math.ceil((times[0] + RATE_WINDOW_MS - now) / 1000);
      res.setHeader('Retry-After', retryAfter);
      return sendError(res, new ApiError(CODES.RATE_LIMITED, `Rate limit exceeded. Try again in ${retryAfter}s.`, 429));
    }
    times.push(now);
    map.set(ip, times);
    next();
  };
}

import { RATE_LIMIT_RESOLVE, RATE_LIMIT_STREAM, RATE_LIMIT_BATCH, RATE_LIMIT_INFO } from '../constants/index.js';

export const limitResolve = makeRateLimiter(RATE_LIMIT_RESOLVE);
export const limitStream = makeRateLimiter(RATE_LIMIT_STREAM);
export const limitBatch = makeRateLimiter(RATE_LIMIT_BATCH);
export const limitInfo = makeRateLimiter(RATE_LIMIT_INFO);
export const limitGeneral = makeRateLimiter(60);
