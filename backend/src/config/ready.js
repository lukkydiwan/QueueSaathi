import { HttpError } from '../utils/httpError.js';
import logger from '../utils/logger.js';
import { assertConfig } from './env.js';
import { connectDB } from './db.js';
import { connectRedis } from './redis.js';

/** Resolves when both databases are usable. Cheap on a warm function: both promises are cached. */
export async function ready() {
  assertConfig();
  try {
    await Promise.all([connectDB(), connectRedis()]);
  } catch (err) {
    logger.error('A database is unavailable', { error: err.message });
    throw new HttpError(503, 'The service is starting or unavailable. Please try again in a moment.', 'UNAVAILABLE');
  }
}
