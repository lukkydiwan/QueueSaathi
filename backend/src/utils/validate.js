import { HttpError } from './httpError.js';

const invalid = (message) => new HttpError(400, message, 'INVALID_INPUT');

export function objectId(value, label = 'id') {
  if (typeof value !== 'string' || !/^[0-9a-f]{24}$/i.test(value)) throw invalid(`Invalid ${label}`);
  return value.toLowerCase();
}

/** Accepts "98765 43210" or "+91 98765 43210" and returns "919876543210". */
export function phone(value) {
  const digits = typeof value === 'string' ? value.replace(/[\s()+-]/g, '') : '';
  const full = /^[6-9]\d{9}$/.test(digits) ? `91${digits}` : digits;
  if (!/^\d{11,15}$/.test(full)) throw invalid('Enter a valid phone number, such as 98765 43210');
  return full;
}

export const NAME_MAX = 60;

/** Tidies a name, or returns null when it cannot be one. Used by the API and the chat. */
export function cleanName(value) {
  if (typeof value !== 'string') return null;
  const name = value.replace(/\s+/g, ' ').trim();
  return name.length >= 2 && name.length <= NAME_MAX && /\p{L}/u.test(name) ? name : null;
}

export function personName(value) {
  const name = cleanName(value);
  if (!name) throw invalid(`Enter a name of 2 to ${NAME_MAX} characters`);
  return name;
}

export function pin(value) {
  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) throw invalid('Enter your 4-digit PIN');
  return value;
}

export function text(value, label, max) {
  if (typeof value !== 'string' || !value.trim()) throw invalid(`${label} is required`);
  if (value.length > max) throw invalid(`${label} must be ${max} characters or fewer`);
  return value.trim();
}

export function date(value, label) {
  const parsed = typeof value === 'string' ? new Date(value) : new Date(NaN);
  if (Number.isNaN(parsed.getTime())) throw invalid(`Invalid ${label}`);
  return parsed;
}
