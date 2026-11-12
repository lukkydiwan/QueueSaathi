import { createClient } from 'redis';
import logger from '../utils/logger.js';

// In-memory fallback when Redis is unavailable (dev/testing)
const memStore = new Map();
const memExpiry = new Map();

function memGet(key) {
  if (memExpiry.has(key) && Date.now() > memExpiry.get(key)) {
    memStore.delete(key); memExpiry.delete(key); return null;
  }
  return memStore.get(key) ?? null;
}
function memSet(key, value, opts) {
  memStore.set(key, value);
  if (opts?.EX) memExpiry.set(key, Date.now() + opts.EX * 1000);
}

const fallback = {
  get: async (k) => memGet(k),
  set: async (k, v, opts) => { memSet(k, v, opts); return 'OK'; },
  del: async (k) => { memStore.delete(k); return 1; },
  incr: async (k) => { const v = (parseInt(memGet(k)) || 0) + 1; memSet(k, String(v)); return v; },
  expire: async () => true,
  rPush: async (k, v) => { const arr = JSON.parse(memGet(k) || '[]'); arr.push(v); memSet(k, JSON.stringify(arr)); return arr.length; },
  lRange: async (k) => JSON.parse(memGet(k) || '[]'),
  isReady: true,
};

let client = fallback;

export async function connectRedis() {
  if (!process.env.REDIS_URL || process.env.REDIS_URL === 'redis://localhost:6379') {
    logger.info('Redis: using in-memory fallback (set REDIS_URL to use real Redis)');
    return;
  }
  try {
    const redisClient = createClient({ url: process.env.REDIS_URL });
    redisClient.on('error', (err) => logger.error('Redis error', { code: err.code }));
    await redisClient.connect();
    client = redisClient;
    logger.info('Redis connected');
  } catch (err) {
    logger.warn('Redis unavailable, using in-memory fallback', { error: err.message });
  }
}

export default {
  get: (...a) => client.get(...a),
  set: (...a) => client.set(...a),
  del: (...a) => client.del(...a),
  incr: (...a) => client.incr(...a),
  expire: (...a) => client.expire(...a),
  rPush: (...a) => client.rPush(...a),
  lRange: (...a) => client.lRange(...a),
};
