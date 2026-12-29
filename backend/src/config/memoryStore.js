/** Same interface as the Redis store, for local development in a single process. */
export function memoryStore() {
  const values = new Map(); // key -> { value, expiresAt }

  function read(key) {
    const entry = values.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      values.delete(key);
      return null;
    }
    return entry;
  }
  const write = (key, value, ttlSec) => values.set(key, { value, expiresAt: Date.now() + ttlSec * 1000 });

  return {
    get: async (key) => read(key)?.value ?? null,
    set: async (key, value, ttlSec) => { write(key, value, ttlSec); },
    claim: async (key, ttlSec) => {
      if (read(key)) return false;
      write(key, '1', ttlSec);
      return true;
    },
    del: async (key) => { values.delete(key); },
    hit: async (key, windowSec) => {
      if (!read(key)) write(key, 0, windowSec);
      const entry = values.get(key);
      entry.value += 1;
      return { count: entry.value, ttl: Math.ceil((entry.expiresAt - Date.now()) / 1000) };
    },
    nextNumber: async (key, max) => {
      const entry = read(key);
      if (!entry) return -1;
      if (entry.value >= max) return 0;
      entry.value += 1;
      return entry.value;
    },
    raiseTo: async (key, floor, ttlSec) => {
      if ((read(key)?.value ?? -1) < floor) write(key, floor, ttlSec);
    },
    append: async (key, value, maxLength, ttlSec) => {
      write(key, [...(read(key)?.value ?? []), value].slice(-maxLength), ttlSec);
    },
    list: async (key) => read(key)?.value ?? [],
    flush: async () => {},
  };
}
