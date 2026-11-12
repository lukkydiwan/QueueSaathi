import redis from '../config/redis.js';

// Tracks multi-step WhatsApp booking conversation per user
const SESSION_TTL = 600; // 10 minutes

function key(phone) {
  return `session:${phone}`;
}

export async function getSession(phone) {
  const data = await redis.get(key(phone));
  return data ? JSON.parse(data) : null;
}

export async function setSession(phone, data) {
  await redis.set(key(phone), JSON.stringify(data), { EX: SESSION_TTL });
}

export async function clearSession(phone) {
  await redis.del(key(phone));
}
