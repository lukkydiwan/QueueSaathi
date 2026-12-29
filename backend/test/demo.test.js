import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { createClinic, insertToken, startTestServer } from './helpers.js';

let app;
before(async () => { app = await startTestServer(5); });
after(() => app.close());

async function startDemo() {
  const { status, body } = await app.request('POST', '/api/demo');
  assert.equal(status, 201);
  const asVisitor = { token: body.visitorToken };
  const asStaff = { token: body.staffToken };
  return {
    ...body,
    chat: async () => (await app.request('GET', '/api/demo/chat', asVisitor)).body,
    async say(text) {
      assert.equal((await app.request('POST', '/api/demo/chat', { ...asVisitor, body: { text } })).status, 200);
      return this.chat();
    },
    async pay() {
      assert.equal((await app.request('POST', '/api/demo/pay', asVisitor)).status, 200);
      return this.chat();
    },
    reset: () => app.request('POST', '/api/demo/reset', asVisitor),
    queues: async () => (await app.request('GET', `/api/queue/${body.clinicId}/all/queues`, asStaff)).body.queues,
    staff: (method, path) => app.request(method, `/api/queue/${path}`, asStaff),
  };
}
const values = (chat) => chat.quickReplies.map((reply) => reply.value);

test('the whole demo: book with quick replies, pay, get called, finish', async () => {
  const demo = await startDemo();
  let [first] = await demo.queues();
  assert.equal(first.current.patientName, 'Ramesh Gupta');
  assert.deepEqual(first.tokens.map((t) => t.status), ['waiting', 'held']);

  assert.deepEqual(values(await demo.chat()), ['Book', 'Status']);
  assert.deepEqual(values(await demo.say('Book')), ['Dr. Sharma', 'Dr. Priya']);
  const [name] = values(await demo.say('Dr. Sharma'));
  assert.deepEqual(values(await demo.say(name)), ['Yes', 'No']);
  const booked = await demo.say('Yes');
  assert.match(booked.messages.at(-1).text, /Token no: \*5\*/);
  assert.match(booked.messages.at(-1).text, /simulated payment/);
  assert.deepEqual(booked.payment, { amount: 200 });
  assert.equal(booked.visit.ahead, 2);
  assert.deepEqual(values(booked), ['Status', 'Cancel']);

  const paid = await demo.pay();
  assert.match(paid.messages.at(-1).text, /Simulated payment received/);
  assert.equal(paid.payment, null);

  const doctorId = first.doctor.id;
  const next = () => demo.staff('POST', `${demo.clinicId}/${doctorId}/next`);
  await demo.staff('PATCH', `token/${first.current.id}/complete`);
  const { body } = await next();
  await demo.staff('PATCH', `token/${body.token.id}/complete`);
  assert.equal((await next()).body.token.patientName, name);
  const called = await demo.chat();
  assert.match(called.messages.at(-1).text, /It’s your turn/);
  assert.equal(called.visit.status, 'called');

  [first] = await demo.queues();
  assert.equal(first.current.paymentStatus, 'paid');
  await demo.staff('PATCH', `token/${first.current.id}/complete`);
  assert.equal((await demo.chat()).visit.status, 'completed');
  assert.equal(app.sent.length, 0, 'nothing went to the real WhatsApp API');
});

test('two visitors never see each other’s data', async () => {
  const [one, two] = await Promise.all([startDemo(), startDemo()]);
  for (const text of ['Book', '1', 'Only In One', 'Yes']) await one.say(text);

  assert.notEqual(one.clinicId, two.clinicId);
  assert.deepEqual((await two.chat()).messages, []);
  assert.equal((await two.chat()).visit, null);
  assert.doesNotMatch(JSON.stringify(await two.queues()), /Only In One/);
  assert.equal((await two.staff('GET', `${one.clinicId}/all/queues`)).status, 403);
  const [{ current }] = await one.queues();
  assert.equal((await two.staff('PATCH', `token/${current.id}/complete`)).status, 404);
});

test('demo routes cannot touch a real clinic, even with a correctly signed token', async () => {
  const { signDemoToken } = await import('../src/utils/tokens.js');
  const real = await createClinic({ settings: { consultationFee: 200 } });
  const token = await insertToken(real, { paymentStatus: 'pending', amount: 200 });
  const forged = { token: signDemoToken({ clinicId: real.clinicId, phone: token.patientPhone }) };

  assert.equal((await app.request('GET', '/api/demo/chat', forged)).status, 410);
  assert.equal((await app.request('POST', '/api/demo/chat', { ...forged, body: { text: 'cancel' } })).status, 410);
  assert.equal((await app.request('POST', '/api/demo/pay', forged)).status, 410);
  assert.equal((await app.request('POST', '/api/demo/reset', forged)).status, 410);
  // Staff logins are not demo visitors
  assert.equal((await app.request('POST', '/api/demo/pay', { token: real.reception })).status, 410);

  const { deleteDemo } = await import('../src/services/demoService.js');
  await deleteDemo(real.clinicId, token.patientPhone);
  const after = await token.constructor.findById(token.id);
  assert.equal(after.paymentStatus, 'pending');
  assert.equal(after.status, 'waiting');
  assert.equal((await app.request('GET', `/api/queue/${real.clinicId}/all/queues`, { token: real.reception })).status, 200);
});

test('demo data expires after a day, and real data never does', async () => {
  const demo = await startDemo();
  await demo.say('Book');
  const { default: Clinic } = await import('../src/models/Clinic.js');
  const { default: Token } = await import('../src/models/Token.js');
  const inHours = (date) => (date - Date.now()) / 3_600_000;

  assert.ok(Math.abs(inHours((await Clinic.findById(demo.clinicId)).expiresAt) - 24) < 0.1);
  assert.equal(await Token.countDocuments({ clinicId: demo.clinicId, expiresAt: null }), 0);
  for (const model of [Clinic, Token]) {
    const ttl = (await model.collection.indexes()).find((index) => index.key.expiresAt);
    assert.equal(ttl.expireAfterSeconds, 0);
  }
  const real = await createClinic();
  assert.equal((await Clinic.findById(real.clinicId)).expiresAt, undefined);

  const { startRedis } = await import('../src/config/redis.js');
  const { pub } = startRedis();
  for (const key of await pub.keys('*')) assert.ok((await pub.ttl(key)) > 0, `${key} has an expiry`);
});

test('reset gives a new clinic and ends the old one', async () => {
  const demo = await startDemo();
  await demo.say('Book');
  const { status, body } = await demo.reset();
  assert.equal(status, 201);
  assert.notEqual(body.clinicId, demo.clinicId);
  assert.equal((await app.request('GET', '/api/demo/chat', { token: demo.visitorToken })).status, 410);
  assert.equal((await demo.staff('GET', `${demo.clinicId}/all/queues`)).status, 401);
  assert.equal((await app.request('GET', '/api/demo/chat', { token: body.visitorToken })).status, 200);
});

test('a visitor’s socket hears both sides of their own demo only', async () => {
  const [one, two] = await Promise.all([startDemo(), startDemo()]);
  const listen = async (demo) => {
    const heard = [];
    const socket = connect(app.baseUrl, {
      path: '/api/socket.io', transports: ['websocket'], forceNew: true, auth: { token: demo.visitorToken },
    });
    socket.onAny((event) => heard.push(event));
    await new Promise((resolve) => { socket.on('connect', resolve); });
    return { socket, heard };
  };
  const [a, b] = await Promise.all([listen(one), listen(two)]);
  for (const text of ['Book', '1', 'Asha', 'Yes']) await one.say(text);
  await two.say('Status'); // a later event for b proves the earlier ones were not merely slow
  while (!b.heard.includes('chat:changed')) await new Promise((resolve) => { setTimeout(resolve, 10); });
  assert.ok(a.heard.includes('queue:changed') && a.heard.includes('chat:changed'));
  assert.ok(!b.heard.includes('queue:changed'));
  a.socket.close();
  b.socket.close();
});

test('live Razorpay keys are never used for a demo', async () => {
  const { usesRazorpay } = await import('../src/services/paymentService.js');
  const settings = { paymentMode: 'razorpay' };
  process.env.RAZORPAY_KEY_SECRET = 'x';
  process.env.RAZORPAY_KEY_ID = 'rzp_live_abc';
  assert.equal(usesRazorpay({ isDemo: true, settings }), false);
  assert.equal(usesRazorpay({ settings }), true);
  process.env.RAZORPAY_KEY_ID = 'rzp_test_abc';
  assert.equal(usesRazorpay({ isDemo: true, settings }), true);
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
});

test('one network cannot create demos without limit', async () => {
  const { countAttempt } = await import('../src/middleware/rateLimit.js');
  for (let i = 0; i < 30; i += 1) await countAttempt({ name: 'demo-create', key: '127.0.0.1', max: 100, windowSec: 60 });
  const statuses = [];
  for (let i = 0; i < 15; i += 1) statuses.push((await app.request('POST', '/api/demo')).status);
  assert.equal(statuses[0], 201);
  assert.equal(statuses.at(-1), 429);
});
