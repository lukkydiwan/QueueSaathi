import { HttpError } from '../utils/httpError.js';
import logger from '../utils/logger.js';

/** Express 4 ignores rejected promises. This passes them to the error handler. */
export const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

export function notFound(req, res, next) {
  next(new HttpError(404, 'Not found'));
}

// Express recognises an error handler by its four arguments.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    if (err.status >= 500) logger.error(err.message, { path: req.path });
    return res.status(err.status).json({ error: err.message, code: err.code, ...err.details });
  }
  // body-parser errors: malformed JSON, body too large
  if (err.expose && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'Invalid request body' });
  }
  logger.error('Request failed', { method: req.method, path: req.path, error: err.message, stack: err.stack });
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
}
