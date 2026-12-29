import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 32;

/** Returns "scrypt$<salt>$<hash>". The random salt makes equal PINs look different. */
export async function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(pin, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

const isOldHash = (stored) => /^[0-9a-f]{64}$/.test(stored);

/**
 * Accounts created before scrypt hold an unsalted SHA-256. They still work once, and
 * `needsRehash` tells the login route to replace the old hash.
 */
export async function verifyPin(pin, stored) {
  if (isOldHash(stored)) {
    const actual = crypto.createHash('sha256').update(pin).digest();
    return { valid: crypto.timingSafeEqual(actual, Buffer.from(stored, 'hex')), needsRehash: true };
  }
  const [, salt, hash] = stored.split('$');
  const actual = await scrypt(pin, Buffer.from(salt, 'hex'), KEY_LENGTH);
  return { valid: crypto.timingSafeEqual(actual, Buffer.from(hash, 'hex')), needsRehash: false };
}

const unusedHash = hashPin(crypto.randomUUID());

/** Takes as long as a real check, so response time does not reveal which phone numbers exist. */
export const verifyNothing = async (pin) => verifyPin(pin, await unusedHash);
