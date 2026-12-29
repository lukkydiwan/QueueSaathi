import crypto from 'node:crypto';

/** Checks a hex HMAC-SHA256 signature in constant time. Missing values are never valid. */
export function isValidHmac(rawBody, signature, secret) {
  if (!secret || typeof signature !== 'string' || !Buffer.isBuffer(rawBody)) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  const received = Buffer.from(signature, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}
