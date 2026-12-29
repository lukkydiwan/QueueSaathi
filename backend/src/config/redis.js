import { createClient } from 'redis';
import { isProduction } from './env.js';
import { memoryStore } from './memoryStore.js';
import logger from '../utils/logger.js';

const CONNECT_TIMEOUT_MS = 8000;

let clients = null; // { pub, sub } once started
let connecting = null;
let store = null;
let memoryOnly = false; // set once when local development falls back

/**
 * Creates the clients and starts connecting, without waiting. The Socket.IO adapter needs the
 * clients to exist when the server is created, and commands queue until the connection is up.
 */
export function startRedis() {
  if (clients || memoryOnly || !process.env.REDIS_URL) return clients;
  const pub = createClient({ url: process.env.REDIS_URL });
  const sub = pub.duplicate();
  // The client retries by itself several times a second. Log each outage once, not each attempt.
  for (const client of [pub, sub]) {
    let failing = false;
    client.on('ready', () => { failing = false; });
    client.on('error', (err) => {
      if (!failing) logger.error('Redis connection error', { code: err.code, error: err.message });
      failing = true;
    });
  }
  const opened = Promise.all([pub.connect(), sub.connect()]);
  opened.catch(() => {}); // reported by connectRedis()
  clients = { pub, sub, opened };
  store = redisStore(pub);
  return clients;
}

/** Waits until Redis is usable. Only local development may fall back to memory. */
export function connectRedis() {
  connecting ??= connect().catch((err) => {
    connecting = null;
    throw err;
  });
  return connecting;
}

async function connect() {
  const started = startRedis();
  if (!started) {
    if (isProduction()) throw new Error('REDIS_URL is not set');
    logger.warn('REDIS_URL is not set: using in-memory storage (local development only)');
    useMemory();
    return;
  }

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Redis did not connect in time')), isProduction() ? CONNECT_TIMEOUT_MS : 2000);
  });
  try {
    await Promise.race([started.opened, timeout]);
    logger.info('Redis connected');
  } catch (err) {
    if (isProduction()) throw err;
    logger.warn('Redis is unreachable: using in-memory storage (local development only)', { error: err.message });
    await disconnect();
    useMemory();
  } finally {
    clearTimeout(timer);
  }
}

function useMemory() {
  memoryOnly = true;
  store = memoryStore();
}

export async function closeRedis() {
  store = null;
  connecting = null;
  await disconnect();
}

async function disconnect() {
  const old = clients;
  clients = null;
  if (!old) return;
  // quit() lets commands that are still in flight finish, such as the Socket.IO adapter's
  // unsubscribes. A client that never connected has nothing to finish and can only be dropped.
  await Promise.allSettled([old.pub, old.sub].map((client) => (client.isReady ? client.quit() : client.disconnect())));
}

// Each script is atomic, so two functions can never read the same value and both act on it.
const HIT = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return {count, redis.call('TTL', KEYS[1])}`;

const NEXT_NUMBER = `
  local current = redis.call('GET', KEYS[1])
  if not current then return -1 end
  if tonumber(current) >= tonumber(ARGV[1]) then return 0 end
  return redis.call('INCR', KEYS[1])`;

const RAISE = `
  local current = redis.call('GET', KEYS[1])
  if not current or tonumber(current) < tonumber(ARGV[1]) then
    redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
  end
  return 1`;

function redisStore(client) {
  const run = (script, key, ...args) => client.eval(script, { keys: [key], arguments: args.map(String) });
  return {
    get: (key) => client.get(key),
    set: (key, value, ttlSec) => client.set(key, value, { EX: ttlSec }),
    claim: async (key, ttlSec) => (await client.set(key, '1', { EX: ttlSec, NX: true })) === 'OK',
    del: (key) => client.del(key),
    hit: async (key, windowSec) => {
      const [count, ttl] = await run(HIT, key, windowSec);
      return { count, ttl };
    },
    nextNumber: (key, max) => run(NEXT_NUMBER, key, max),
    raiseTo: (key, floor, ttlSec) => run(RAISE, key, floor, ttlSec),
    append: async (key, value, maxLength, ttlSec) => {
      await client.multi().rPush(key, value).lTrim(key, -maxLength, -1).expire(key, ttlSec).exec();
    },
    list: (key) => client.lRange(key, 0, -1),
    flush: () => client.ping(),
  };
}

/**
 * The storage used everywhere else in the app:
 * - `hit` counts a request in a window
 * - `nextNumber` returns the next value, 0 at the limit, or -1 when the counter is missing
 * - `raiseTo` lifts a counter to at least `floor`
 * - `flush` resolves once everything sent before it, including published events, has reached Redis
 */
const facade = {};
for (const name of ['get', 'set', 'claim', 'del', 'hit', 'nextNumber', 'raiseTo', 'append', 'list', 'flush']) {
  facade[name] = (...args) => {
    if (!store) throw new Error('Redis is not connected');
    return store[name](...args);
  };
}
export default facade;
