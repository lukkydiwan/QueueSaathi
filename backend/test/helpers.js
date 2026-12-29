// Shared setup for integration tests. Each test file gets its own MongoDB database and Redis
// database, so files can run at the same time.
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

function localUrl(name, fallback) {
  const url = new URL(process.env[name] ?? fallback);
  if (!LOCAL_HOSTS.includes(url.hostname)) {
    throw new Error(`${name} must point at a local test database, not ${url.hostname}`);
  }
  return url;
}

/** Starts the real server on a free port. `redisDb` must be different in every test file. */
export async function startTestServer(redisDb) {
  const mongo = localUrl('TEST_MONGO_URI', 'mongodb://127.0.0.1:27018');
  mongo.pathname = `/queuesaathi_test_${randomBytes(6).toString('hex')}`;
  const redisUrl = localUrl('TEST_REDIS_URL', 'redis://127.0.0.1:6380');
  redisUrl.pathname = `/${redisDb}`;

  // Set before the app is imported. .env is never loaded here.
  Object.assign(process.env, {
    MONGO_URI: mongo.href,
    REDIS_URL: redisUrl.href,
    JWT_SECRET: 'test-only-secret-test-only-secret-000',
    WHATSAPP_VERIFY_TOKEN: 'test-verify-token',
    WHATSAPP_APP_SECRET: 'test-app-secret',
    RAZORPAY_WEBHOOK_SECRET: 'test-razorpay-secret',
    LOG_LEVEL: 'silent',
  });

  const { createServer } = await import('../src/server.js');
  const { ready } = await import('../src/config/ready.js');
  const { startRedis, closeRedis } = await import('../src/config/redis.js');

  const { server, io } = createServer();
  await ready();
  await startRedis().pub.flushDb();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    baseUrl,
    io,
    /** Sends JSON and returns { status, body, headers }. */
    async request(method, path, { token, body, headers } = {}) {
      const isRaw = typeof body === 'string';
      const response = await fetch(baseUrl + path, {
        method,
        headers: {
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
          ...headers,
        },
        body: body === undefined || isRaw ? body : JSON.stringify(body),
      });
      const text = await response.text();
      let parsed = text;
      try { parsed = JSON.parse(text); } catch { /* plain text response */ }
      return { status: response.status, body: parsed, headers: response.headers };
    },
    async close() {
      await io.close();
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
      await closeRedis();
    },
  };
}
