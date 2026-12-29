import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createClinic, insertToken, newPhone, startTestServer } from './helpers.js';

let app;
let bookToken;
let Token;
let redis;
before(async () => {
  app = await startTestServer(3);
  ({ bookToken } = await import('../src/services/queueService.js'));
  ({ default: Token } = await import('../src/models/Token.js'));
  ({ default: redis } = await import('../src/config/redis.js'));
});
after(() => app.close());

const book = (c, fields = {}) => bookToken({
  clinic: c.clinic, doctorId: c.doctorIds[0], patientName: 'Asha Verma', patientPhone: newPhone(), source: 'whatsapp', ...fields,
});
const queueOf = async (c, doctor = 0) =>
  (await app.request('GET', `/api/queue/${c.clinicId}/${c.doctorIds[doctor]}`, { token: c.reception })).body.queue;
const callNext = (c) => app.request('POST', `/api/queue/${c.clinicId}/${c.doctorIds[0]}/next`, { token: c.reception });
const move = (c, id, action) => app.request('PATCH', `/api/queue/token/${id}/${action}`, { token: c.reception });

// ---------- Token numbers ----------

test('50 simultaneous bookings get 50 different numbers, 1 to 50', async () => {
  const c = await createClinic();
  const results = await Promise.all(Array.from({ length: 50 }, () => book(c)));
  const numbers = results.map(({ token }) => token.tokenNumber).sort((a, b) => a - b);
  assert.deepEqual(numbers, Array.from({ length: 50 }, (_, i) => i + 1));
});

test('if Redis loses the counter, simultaneous bookings carry on from MongoDB', async () => {
  const c = await createClinic();
  await insertToken(c, { tokenNumber: 7 });
  const results = await Promise.all(Array.from({ length: 10 }, () => book(c)));
  assert.deepEqual(results.map(({ token }) => token.tokenNumber).sort((a, b) => a - b), [8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
});

test('a counter that is behind MongoDB catches up instead of failing', async () => {
  const c = await createClinic();
  const { token } = await book(c);
  assert.equal(token.tokenNumber, 1);
  await insertToken(c, { tokenNumber: 2 });
  await insertToken(c, { tokenNumber: 3 });
  assert.equal((await book(c)).token.tokenNumber, 4);
});

test('the database itself refuses a repeated number', async () => {
  const c = await createClinic();
  await insertToken(c, { tokenNumber: 5 });
  await assert.rejects(insertToken(c, { tokenNumber: 5 }), { code: 11000 });
});

test('maxDailyTokens holds under simultaneous bookings, for each doctor', async () => {
  const c = await createClinic({ settings: { maxDailyTokens: 3 } });
  const results = await Promise.allSettled(Array.from({ length: 10 }, () => book(c)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 3);
  assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'DAILY_LIMIT'));
  assert.equal((await book(c, { doctorId: c.doctorIds[1] })).token.tokenNumber, 1);
});

// ---------- Duplicate bookings ----------

test('the same patient booking twice keeps one token, even at the same moment', async () => {
  const c = await createClinic();
  const patientPhone = newPhone();
  const results = await Promise.all(Array.from({ length: 5 }, () => book(c, { patientPhone })));
  assert.equal(new Set(results.map(({ token }) => token.id)).size, 1);
  assert.equal(results.filter(({ existing }) => !existing).length, 1);
  assert.equal(await Token.countDocuments({ clinicId: c.clinicId, patientPhone }), 1);

  const other = await book(c, { patientPhone, doctorId: c.doctorIds[1] });
  assert.equal(other.existing, false, 'another doctor is a separate booking');
});

test('a patient can book again after cancelling', async () => {
  const c = await createClinic();
  const patientPhone = newPhone();
  const first = await book(c, { patientPhone });
  await Token.updateOne({ _id: first.token.id }, { status: 'cancelled' });
  const second = await book(c, { patientPhone });
  assert.equal(second.existing, false);
  assert.equal(second.token.tokenNumber, 2);
});

// ---------- Calling patients ----------

test('the current patient comes back from the API, and a second call is refused', async () => {
  const c = await createClinic();
  await Promise.all([book(c), book(c)]);
  const { body } = await callNext(c);
  assert.equal(body.token.tokenNumber, 1);
  assert.equal((await queueOf(c)).current.id, body.token.id);

  const again = await callNext(c);
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'PATIENT_ACTIVE');
  assert.equal(again.body.current.id, body.token.id);

  await move(c, body.token.id, 'complete');
  assert.equal((await callNext(c)).body.token.tokenNumber, 2);
});

test('two devices calling at once call one patient', async () => {
  const c = await createClinic();
  await Promise.all(Array.from({ length: 5 }, () => book(c)));
  const results = await Promise.all(Array.from({ length: 5 }, () => callNext(c)));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(results.filter((r) => r.body.code === 'PATIENT_ACTIVE').length, 4);
  assert.equal(await Token.countDocuments({ clinicId: c.clinicId, status: 'called' }), 1);
});

test('an empty queue returns null', async () => {
  const c = await createClinic();
  assert.deepEqual((await callNext(c)).body, { token: null });
});

test('calling a patient alerts them and the next two', async () => {
  const c = await createClinic();
  const phones = Array.from({ length: 4 }, newPhone);
  for (const patientPhone of phones) await book(c, { patientPhone });
  await callNext(c);
  assert.match(app.messagesTo(phones[0])[0], /It’s your turn/);
  assert.match(app.messagesTo(phones[1])[0], /Patients ahead of you: 1/);
  assert.match(app.messagesTo(phones[2])[0], /Patients ahead of you: 2/);
  assert.deepEqual(app.messagesTo(phones[3]), []);
});

test('only valid status changes are allowed', async () => {
  const c = await createClinic();
  const allowed = {
    waiting: ['hold', 'skip'],
    called: ['complete', 'hold', 'skip'],
    held: ['unhold', 'skip'],
    completed: [],
    skipped: [],
    cancelled: [],
  };
  for (const [status, valid] of Object.entries(allowed)) {
    for (const action of ['complete', 'hold', 'unhold', 'skip']) {
      const token = await insertToken(c, { status, calledAt: new Date() });
      const { status: code } = await move(c, token.id, action);
      assert.equal(code, valid.includes(action) ? 200 : 409, `${status} -> ${action}`);
      await Token.deleteOne({ _id: token.id });
    }
  }
});

// ---------- Wait time ----------

test('wait counts the patient being seen and updates as the queue moves', async () => {
  const c = await createClinic({ settings: { avgConsultMinutes: 10 } });
  const waits = async () => (await queueOf(c)).tokens.map((token) => token.waitMins ?? null);
  const first = await book(c);
  assert.equal(first.token.waitMins, 0, 'the first patient does not wait');
  await book(c);
  await book(c);
  assert.deepEqual(await waits(), [0, 10, 20]);

  await callNext(c);
  assert.deepEqual(await waits(), [10, 20]);
  await move(c, first.token.id, 'complete');
  assert.deepEqual(await waits(), [0, 10]);

  const [next] = (await queueOf(c)).tokens;
  await move(c, next.id, 'hold');
  assert.deepEqual(await waits(), [null, 0], 'a held patient is not ahead of anyone');
});

test('wait uses the last five finished consultations of this doctor today', async () => {
  const c = await createClinic({ settings: { avgConsultMinutes: 10, maxDailyTokens: 9999 } });
  const finish = (minutes, agoMinutes) => {
    const completedAt = new Date(Date.now() - agoMinutes * 60_000);
    return insertToken(c, { status: 'completed', completedAt, calledAt: new Date(completedAt - minutes * 60_000) });
  };
  await finish(60, 100); // the sixth most recent, so it is ignored
  for (let i = 0; i < 5; i += 1) await finish(4, 10 * i);
  await book(c);
  const { token } = await book(c);
  assert.equal(token.ahead, 1);
  assert.equal(token.waitMins, 4);
});

// ---------- Walk-ins, opening hours and breaks ----------

test('walk-ins and WhatsApp bookings share one numbered queue', async () => {
  const c = await createClinic({ settings: { consultationFee: 200 } });
  await book(c);
  const walkIn = (body) => app.request('POST', `/api/queue/${c.clinicId}/${c.doctorIds[0]}/walk-in`, { token: c.reception, body });
  const patientPhone = '98765 00001';
  const added = await walkIn({ patientName: 'Ramesh Gupta', patientPhone });
  assert.equal(added.status, 201);
  assert.equal((await walkIn({ patientName: 'No Phone' })).status, 201);
  assert.equal((await walkIn({ patientName: 'Also No Phone' })).status, 201);

  const { tokens } = await queueOf(c);
  assert.deepEqual(tokens.map((t) => [t.tokenNumber, t.source]), [[1, 'whatsapp'], [2, 'walk-in'], [3, 'walk-in'], [4, 'walk-in']]);
  assert.equal(tokens[1].paymentStatus, 'pending');
  assert.equal((await walkIn({ patientName: 'Ramesh Gupta', patientPhone })).body.code, 'ALREADY_BOOKED');
  assert.equal((await walkIn({ patientName: '' })).status, 400);
  assert.equal((await walkIn({ patientName: 'Bad Phone', patientPhone: '123' })).status, 400);
});

test('a closed clinic takes no bookings', async () => {
  const { clockInIndia } = await import('../src/utils/time.js');
  const inHours = (hours) => clockInIndia(new Date(Date.now() + hours * 3_600_000));
  const c = await createClinic({ settings: { openTime: inHours(2), closeTime: inHours(4) } });
  await assert.rejects(book(c), { code: 'CLINIC_CLOSED' });
});

test('a break is saved, announced in India time, and blocks calling', async () => {
  const c = await createClinic();
  const patientPhone = newPhone();
  await book(c, { patientPhone });
  const { formatTimeInIndia } = await import('../src/utils/time.js');
  const url = `/api/queue/${c.clinicId}/${c.doctorIds[0]}`;
  const breakFrom = new Date(Date.now() - 1000);
  const breakUntil = new Date(Date.now() + 30 * 60_000);
  const setBreak = (body) => app.request('POST', `${url}/break`, { token: c.reception, body });

  assert.equal((await setBreak({ breakFrom: breakUntil, breakUntil: breakFrom })).status, 400);
  assert.equal((await setBreak({ breakFrom: 'soon' })).status, 400);
  assert.equal((await setBreak({ breakFrom, breakUntil })).status, 200);
  assert.equal((await queueOf(c)).doctor.onBreak, true);
  assert.ok(app.messagesTo(patientPhone)[0].includes(`Dr. Sharma is on a short break until ${formatTimeInIndia(breakUntil)}`));
  assert.equal((await callNext(c)).body.code, 'ON_BREAK');

  await app.request('POST', `${url}/available`, { token: c.reception });
  assert.equal((await queueOf(c)).doctor.onBreak, false);
  assert.equal((await callNext(c)).status, 200);
});

test('a payment is recorded once, and only when there is a fee', async () => {
  const c = await createClinic({ settings: { consultationFee: 200 } });
  const { token } = await book(c);
  assert.equal((await move(c, token.id, 'paid')).body.token.paymentStatus, 'paid');
  assert.equal((await move(c, token.id, 'paid')).status, 200);
  const free = await insertToken(c, { paymentStatus: 'not_required' });
  assert.equal((await move(c, free.id, 'paid')).status, 409);
});
