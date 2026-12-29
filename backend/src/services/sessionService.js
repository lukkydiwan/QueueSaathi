import redis from '../config/redis.js';

// Tracks a patient's place in the booking conversation. The key includes the clinic, because
// one patient may message two clinics.
const SESSION_TTL_SEC = 10 * 60;
const key = (clinicId, phone) => `session:${clinicId}:${phone}`;

export async function getSession(clinicId, phone) {
  const data = await redis.get(key(clinicId, phone));
  return data ? JSON.parse(data) : null;
}
export const setSession = (clinicId, phone, data) => redis.set(key(clinicId, phone), JSON.stringify(data), SESSION_TTL_SEC);
export const clearSession = (clinicId, phone) => redis.del(key(clinicId, phone));
