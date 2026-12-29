import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { io as connect } from 'socket.io-client';
import { createClinic, startTestServer } from './helpers.js';

let app;
before(async () => { app = await startTestServer(1); });
after(() => app.close());

test('health check reports ready databases', async () => {
  const { status, body } = await app.request('GET', '/api/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok' });
});

test('unknown routes and malformed JSON return JSON errors', async () => {
  assert.equal((await app.request('GET', '/api/nope')).body.error, 'Not found');
  const bad = await app.request('POST', '/api/auth/login', { body: '{oops' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'Invalid request body');
});

test('a rejected promise in a handler becomes a JSON 500 instead of hanging', async () => {
  const { asyncHandler, errorHandler } = await import('../src/middleware/errors.js');
  const small = express();
  small.get('/', asyncHandler(async () => { throw new Error('database password is hunter2'); }));
  small.use(errorHandler);
  const server = small.listen(0);
  const response = await fetch(`http://127.0.0.1:${server.address().port}/`, { signal: AbortSignal.timeout(2000) });
  const body = await response.text();
  server.close();
  assert.equal(response.status, 500);
  assert.doesNotMatch(body, /hunter2/);
});

test('production refuses to start without REDIS_URL', async () => {
  const { assertConfig } = await import('../src/config/env.js');
  const saved = { ...process.env };
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.REDIS_URL;
    assert.throws(assertConfig, /REDIS_URL is not set/);
  } finally {
    Object.assign(process.env, saved);
    if (saved.NODE_ENV === undefined) delete process.env.NODE_ENV;
  }
});

test('rate limits are counted in Redis and answered with 429', async () => {
  const { countAttempt } = await import('../src/middleware/rateLimit.js');
  const limit = { name: 'unit', key: 'someone', max: 2, windowSec: 60 };
  await countAttempt(limit);
  assert.equal((await countAttempt(limit)).remaining, 0);
  await assert.rejects(countAttempt(limit), { status: 429 });
  await countAttempt({ ...limit, key: 'someone else' });
});

test('long-polling is refused', async () => {
  const socket = connect(app.baseUrl, { path: '/api/socket.io', transports: ['polling'], reconnection: false });
  await assert.rejects(new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  }));
  socket.close();
});

test('people who share an IP address do not use up each other’s requests', async () => {
  const [one, two] = await Promise.all([createClinic(), createClinic()]);
  const remaining = async (c) => {
    const { headers } = await app.request('GET', `/api/queue/${c.clinicId}/all/queues`, { token: c.reception });
    return Number(headers.get('ratelimit-remaining'));
  };
  const first = await remaining(one);
  assert.equal(await remaining(one), first - 1);
  assert.equal(await remaining(two), first);
});

test('the built site is served with a fallback to index.html, and never for the API', async () => {
  const { site } = await import('../src/site.js');
  const { errorHandler } = await import('../src/middleware/errors.js');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'queuesaathi-site-'));
  assert.equal(site(dir), null); // no build yet
  await mkdir(path.join(dir, 'assets'));
  await writeFile(path.join(dir, 'index.html'), 'the app');
  await writeFile(path.join(dir, 'assets', 'app-1a2b.js'), 'the code');

  const server = express().use(site(dir)).use((req, res) => res.status(404).send('api')).use(errorHandler).listen(0);
  const get = async (url) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`);
    return { status: response.status, body: await response.text(), cache: response.headers.get('cache-control') };
  };
  try {
    assert.deepEqual(await get('/'), { status: 200, body: 'the app', cache: 'no-cache' });
    assert.equal((await get('/demo')).body, 'the app');
    assert.match((await get('/assets/app-1a2b.js')).cache, /immutable/);
    assert.equal((await get('/assets/old.js')).status, 404);
    assert.equal((await get('/api/nope')).body, 'api');
  } finally {
    server.close();
    await rm(dir, { recursive: true });
  }
});
