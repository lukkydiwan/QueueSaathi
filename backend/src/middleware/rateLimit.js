import redis from '../config/redis.js';
import { HttpError } from '../utils/httpError.js';
import { asyncHandler } from './errors.js';

/** Counts requests in Redis, so the limit holds across every function instance. */
export async function countAttempt({ name, key, max, windowSec, message }) {
  const { count, ttl } = await redis.hit(`limit:${name}:${key}`, windowSec);
  if (count > max) {
    throw new HttpError(429, message ?? 'Too many requests. Please wait and try again.', 'RATE_LIMITED', { retryAfter: ttl });
  }
  return { remaining: max - count, ttl };
}

export const clearAttempts = (name, key) => redis.del(`limit:${name}:${key}`);

/** Counts by IP address, or by whatever `keyFor(req)` returns. */
export function rateLimit({ keyFor = (req) => req.ip, ...options }) {
  return asyncHandler(async (req, res, next) => {
    try {
      const { remaining, ttl } = await countAttempt({ ...options, key: keyFor(req) });
      res.set({ 'RateLimit-Limit': options.max, 'RateLimit-Remaining': remaining, 'RateLimit-Reset': ttl });
    } catch (err) {
      if (err.details?.retryAfter) res.set('Retry-After', String(err.details.retryAfter));
      throw err;
    }
    next();
  });
}
