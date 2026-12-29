import { HttpError } from '../utils/httpError.js';

// Vercel sets VERCEL=1 in builds and functions; NODE_ENV covers any other production host.
export const isProduction = () => process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

/** Throws one readable error naming every problem, instead of failing later in a confusing place. */
export function assertConfig() {
  const required = isProduction() ? ['MONGO_URI', 'JWT_SECRET', 'REDIS_URL'] : ['MONGO_URI', 'JWT_SECRET'];
  const problems = required.filter((name) => !process.env[name]).map((name) => `${name} is not set`);
  if (isProduction() && process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    problems.push('JWT_SECRET must be at least 32 characters');
  }
  if (problems.length > 0) {
    // Names variables, never values, so it is safe to return and quick to act on.
    throw new HttpError(503, `Server configuration error: ${problems.join('; ')}`, 'NOT_CONFIGURED');
  };
}
