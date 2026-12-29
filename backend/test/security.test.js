import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { createClinic, insertToken, newPhone, sign, startTestServer } from './helpers.js';

let app;
let clinicA;
let clinicB;
before(async () => {
  app = await startTestServer(2);
  [clinicA, clinicB] = await Promise.all([createClinic(), createClinic()]);
});
after(() => app.close());

// ---------- Clinic isolation ----------

test('clinic A cannot read or change clinic B’s queue', async () => {
  const tokenB = await insertToken(clinicB, { paymentStatus: 'pending', amount: 200 });
  const asA = { token: clinicA.reception };

  assert.equal((await app.request('GET', `/api/queue/${clinicB.clinicId}/all/queues`, asA)).status, 403);
  assert.equal((await app.request('GET', `/api/queue/${clinicB.clinicId}/${clinicB.doctorIds[0]}`, asA)).status, 403);
  assert.equal((await app.request('POST', `/api/queue/${clinicB.clinicId}/${clinicB.doctorIds[0]}/next`, asA)).status, 403);
  // B's doctor under A's clinic id is not found either
  assert.equal((await app.request('GET', `/api/queue/${clinicA.clinicId}/${clinicB.doctorIds[0]}`, asA)).status, 404);
  assert.equal((await app.request('GET', `/api/exempt/${clinicB.clinicId}`, asA)).status, 403);

  for (const action of ['complete', 'skip', 'hold', 'unhold', 'paid']) {
    const { status } = await app.request('PATCH', `/api/queue/token/${tokenB.id}/${action}`, asA);
    assert.equal(status, 404, action);
  }
  const after = await tokenB.constructor.findById(tokenB.id);
  assert.equal(after.status, 'waiting');
  assert.equal(after.paymentStatus, 'pending');
});

test('a doctor can only use their own queue', async () => {
  const [mine, other] = clinicA.doctorIds;
  const asDoctor = { token: clinicA.doctorTokens[0] };
  const theirs = await insertToken(clinicA, { doctorId: other });
  assert.equal((await app.request('GET', `/api/queue/${clinicA.clinicId}/${mine}`, asDoctor)).status, 200);
  assert.equal((await app.request('GET', `/api/queue/${clinicA.clinicId}/${other}`, asDoctor)).status, 403);
  assert.equal((await app.request('GET', `/api/queue/${clinicA.clinicId}/all/queues`, asDoctor)).status, 403);
  assert.equal((await app.request('PATCH', `/api/queue/token/${theirs.id}/skip`, asDoctor)).status, 404);
});

test('missing, forged, unsigned and wrong-audience tokens are rejected', async () => {
  const { signDemoToken } = await import('../src/utils/tokens.js');
  const claims = { clinicId: clinicA.clinicId, role: 'admin' };
  const bad = [
    undefined,
    'nonsense',
    jwt.sign(claims, 'another-secret', { audience: 'staff' }),
    jwt.sign(claims, '', { audience: 'staff', algorithm: 'none' }),
    jwt.sign(claims, process.env.JWT_SECRET, { audience: 'staff', expiresIn: -1 }),
    signDemoToken({ clinicId: clinicA.clinicId, phone: '910000000001' }),
  ];
  for (const token of bad) {
    assert.equal((await app.request('GET', `/api/queue/${clinicA.clinicId}/all/queues`, { token })).status, 401);
  }
});

test('malformed ids are a 400, not a crash', async () => {
  const asA = { token: clinicA.reception };
  assert.equal((await app.request('GET', `/api/queue/${clinicA.clinicId}/not-an-id`, asA)).status, 400);
  assert.equal((await app.request('PATCH', '/api/queue/token/not-an-id/skip', asA)).status, 400);
});

// ---------- Sockets ----------

function openSocket(auth) {
  const socket = connect(app.baseUrl, {
    path: '/api/socket.io', transports: ['websocket'], reconnection: false, forceNew: true, auth,
  });
  const opened = new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  });
  return { socket, opened };
}

test('a socket without a valid token is rejected', async () => {
  for (const auth of [undefined, {}, { token: 'nonsense' }, { token: jwt.sign({ clinicId: clinicA.clinicId }, 'x', { audience: 'staff' }) }]) {
    const { socket, opened } = openSocket(auth);
    await assert.rejects(opened, /unauthorized/);
    socket.close();
  }
});

test('a socket only hears its own clinic, whatever the client asks for', async () => {
  const a = openSocket({ token: clinicA.reception });
  const b = openSocket({ token: clinicB.reception });
  await Promise.all([a.opened, b.opened]);
  const heardByA = [];
  a.socket.onAny((event) => heardByA.push(event));
  a.socket.emit('join:clinic', { clinicId: clinicB.clinicId });

  const tokenB = await insertToken(clinicB);
  const bHeard = new Promise((resolve) => { b.socket.onAny((event, data) => resolve({ event, data })); });
  await app.request('PATCH', `/api/queue/token/${tokenB.id}/skip`, { token: clinicB.reception });
  const { data } = await bHeard;
  assert.doesNotMatch(JSON.stringify(data ?? {}), /Asha|91\d{10}/, 'events carry no patient data');

  // An event for A arrives after anything meant for B would have, so silence before it is proof.
  const tokenA = await insertToken(clinicA);
  const aHeard = new Promise((resolve) => { a.socket.onAny(resolve); });
  await app.request('PATCH', `/api/queue/token/${tokenA.id}/skip`, { token: clinicA.reception });
  await aHeard;
  assert.equal(heardByA.length, 1);
  a.socket.close();
  b.socket.close();
});

// ---------- Webhooks ----------

test('WhatsApp webhooks need a valid signature', async () => {
  const from = newPhone();
  for (const signature of ['sha256=', `sha256=${'0'.repeat(64)}`, 'nonsense']) {
    assert.equal((await app.receiveWhatsApp(clinicA, from, 'STATUS', { signature })).status, 403);
  }
  assert.equal((await app.request('POST', '/api/webhook', { body: { entry: [] } })).status, 403);
  assert.deepEqual(app.messagesTo(from), []);
  assert.equal((await app.receiveWhatsApp(clinicA, from, 'STATUS')).status, 200);
  assert.equal(app.messagesTo(from).length, 1);
});

test('a WhatsApp message delivered twice is handled once', async () => {
  const from = newPhone();
  await app.receiveWhatsApp(clinicA, from, 'STATUS', { id: 'same-id' });
  assert.equal((await app.receiveWhatsApp(clinicA, from, 'STATUS', { id: 'same-id' })).status, 200);
  assert.equal(app.messagesTo(from).length, 1);
});

test('webhook setup is refused when no verify token is configured', async () => {
  const url = '/api/webhook?hub.mode=subscribe&hub.challenge=42';
  const ok = await app.request('GET', `${url}&hub.verify_token=test-verify-token`);
  assert.equal(ok.body, 42);
  assert.equal((await app.request('GET', `${url}&hub.verify_token=wrong`)).status, 403);
  delete process.env.WHATSAPP_VERIFY_TOKEN;
  assert.equal((await app.request('GET', url)).status, 403);
  process.env.WHATSAPP_VERIFY_TOKEN = 'test-verify-token';
});

test('Razorpay webhooks need a valid signature, and a valid one marks the token paid', async () => {
  const token = await insertToken(clinicA, { paymentStatus: 'pending', amount: 200, paymentOrderId: 'plink_1' });
  const body = JSON.stringify({
    event: 'payment_link.paid', payload: { payment_link: { entity: { id: 'plink_1', reference_id: token.id } } },
  });
  const post = (headers) => app.request('POST', '/api/webhook/razorpay', { body, headers });
  const isPaid = async () => (await token.constructor.findById(token.id)).paymentStatus === 'paid';

  assert.equal((await post({})).status, 400);
  assert.equal((await post({ 'X-Razorpay-Signature': '0'.repeat(64) })).status, 400);
  const good = { 'X-Razorpay-Signature': sign(body, 'test-razorpay-secret') };
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal((await post(good)).status, 400);
  process.env.RAZORPAY_WEBHOOK_SECRET = 'test-razorpay-secret';
  assert.equal(await isPaid(), false);

  assert.equal((await post(good)).status, 200);
  assert.equal((await post(good)).status, 200);
  assert.equal(await isPaid(), true);
  assert.equal(app.messagesTo(token.patientPhone).length, 1, 'a repeated webhook sends one message');
});

// ---------- Login ----------

test('login works, upgrades an old PIN hash, and locks after five wrong PINs', async () => {
  const { default: Staff } = await import('../src/models/Staff.js');
  const phone = newPhone();
  await Staff.create({
    clinicId: clinicA.clinicId, name: 'Reception', phone, role: 'receptionist',
    pin: crypto.createHash('sha256').update('4821').digest('hex'),
  });
  const login = (pin) => app.request('POST', '/api/auth/login', { body: { phone, pin } });

  const ok = await login('4821');
  assert.equal(ok.status, 200);
  assert.equal((await app.request('GET', `/api/queue/${clinicA.clinicId}/all/queues`, { token: ok.body.token })).status, 200);
  assert.match((await Staff.findOne({ phone })).pin, /^scrypt\$/);
  assert.equal((await login('4821')).status, 200);

  for (let i = 0; i < 5; i += 1) assert.equal((await login('0000')).status, 401);
  const locked = await login('4821');
  assert.equal(locked.status, 429);
  assert.ok(locked.body.retryAfter > 0);
});

test('login rejects query objects and an unknown number looks like a wrong PIN', async () => {
  const attempt = (body) => app.request('POST', '/api/auth/login', { body });
  assert.equal((await attempt({ phone: { $gt: '' }, pin: '1234' })).status, 400);
  assert.equal((await attempt({ phone: newPhone(), pin: { $gt: '' } })).status, 400);
  const unknown = await attempt({ phone: newPhone(), pin: '1234' });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.error, 'Invalid phone number or PIN');
});
