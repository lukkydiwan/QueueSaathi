import { randomUUID } from 'node:crypto';
import redis from '../config/redis.js';

// The demo's stand-in for the patient's phone: both sides of one visitor's chat.
const CHAT_TTL_SEC = 24 * 60 * 60;
const MAX_MESSAGES = 200;
const key = (clinicId, phone) => `demo:chat:${clinicId}:${phone}`;

/** `from` is "patient" or "clinic". */
export const appendToChat = (clinicId, phone, { from, text }) =>
  redis.append(
    key(clinicId, phone),
    JSON.stringify({ id: randomUUID(), from, text, at: new Date().toISOString() }),
    MAX_MESSAGES,
    CHAT_TTL_SEC
  );

export const readChat = async (clinicId, phone) =>
  (await redis.list(key(clinicId, phone))).map((entry) => JSON.parse(entry));

export const deleteChat = (clinicId, phone) => redis.del(key(clinicId, phone));
