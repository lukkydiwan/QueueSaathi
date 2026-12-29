// Runs a throwaway MongoDB and Redis on this machine: `npm run db`.
// The first run downloads the servers. Nothing is kept after you press Ctrl+C.
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { RedisMemoryServer } from 'redis-memory-server';

const redis = new RedisMemoryServer({ instance: { ip: '127.0.0.1', port: 6380 } });
const [mongo] = await Promise.all([
  MongoMemoryServer.create({ instance: { ip: '127.0.0.1', port: 27018 } }),
  redis.start(),
]);
console.log('MongoDB  mongodb://127.0.0.1:27018');
console.log('Redis    redis://127.0.0.1:6380');
console.log('Ready. Press Ctrl+C to stop.');

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await Promise.allSettled([mongo.stop(), redis.stop()]);
    process.exit(0);
  });
}
