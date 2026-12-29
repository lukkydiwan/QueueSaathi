import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { createClinic, newPhone, startTestServer } from './helpers.js';

let app;
before(async () => { app = await startTestServer(4); });
after(() => app.close());

/** A patient on WhatsApp. `say` delivers a signed webhook and returns the reply. */
function patientOf(c) {
  const phone = newPhone();
  return {
    phone,
    async say(text) {
      const before = app.messagesTo(phone).length;
      assert.equal((await app.receiveWhatsApp(c, phone, text)).status, 200);
      const replies = app.messagesTo(phone).slice(before);
      assert.equal(replies.length, 1, `one reply to "${text}"`);
      return replies[0];
    },
  };
}
const queueOf = async (c, doctor = 0) =>
  (await app.request('GET', `/api/queue/${c.clinicId}/${c.doctorIds[doctor]}`, { token: c.reception })).body.queue;

test('the full booking conversation, with wrong input at every step', async () => {
  const c = await createClinic({ settings: { consultationFee: 200 } });
  const patient = patientOf(c);

  assert.match(await patient.say('what is this'), /Reply \*BOOK\*/);
  assert.match(await patient.say(''), /Reply \*BOOK\*/); // a photo or voice note
  const menu = await patient.say('book');
  assert.match(menu, /1\. Dr\. Sharma/);
  assert.match(menu, /2\. Dr\. Priya/);
  for (const wrong of ['0', '3', '-1', '1.5', 'Dr. Nobody', '1abc']) {
    assert.match(await patient.say(wrong), /number from 1 to 2/, wrong);
  }
  assert.match(await patient.say('1'), /You chose \*Dr\. Sharma\*/);
  assert.match(await patient.say('A'), /2 to 60 characters/);
  assert.match(await patient.say('12345'), /2 to 60 characters/);
  const question = await patient.say('  Asha   Verma ');
  assert.match(question, /\*Asha Verma\* with \*Dr\. Sharma\*/);
  assert.doesNotMatch(question, /Dr\. Dr\./);
  assert.match(await patient.say('maybe'), /\*YES\* to confirm/);
  const booked = await patient.say('yes');
  assert.match(booked, /Token booked/);
  assert.match(booked, /Token no: \*1\*/);
  assert.match(booked, /You are next/);
  assert.match(booked, /pay ₹200 at reception/);

  const { tokens } = await queueOf(c);
  assert.deepEqual(
    tokens.map(({ patientName, patientPhone, source, paymentStatus }) => ({ patientName, patientPhone, source, paymentStatus })),
    [{ patientName: 'Asha Verma', patientPhone: patient.phone, source: 'whatsapp', paymentStatus: 'pending' }]
  );
});

test('a doctor can be chosen by name, and NO stops the booking', async () => {
  const c = await createClinic();
  const patient = patientOf(c);
  await patient.say('Hi');
  assert.match(await patient.say('dr. priya'), /You chose \*Dr\. Priya\*/);
  await patient.say('Asha');
  assert.match(await patient.say('no'), /Booking stopped/);
  assert.equal((await queueOf(c, 1)).tokens.length, 0);
});

test('booking the same doctor again returns the existing token', async () => {
  const c = await createClinic({ doctors: ['Dr. Sharma'] });
  const patient = patientOf(c);
  await patient.say('book');
  await patient.say('Asha');
  await patient.say('yes');
  const again = await patient.say('book');
  assert.match(again, /already have a token/);
  assert.match(again, /Token no: \*1\*/);
  assert.equal((await queueOf(c)).tokens.length, 1);
});

test('STATUS follows the queue, and CANCEL updates the dashboard live', async () => {
  const c = await createClinic({ doctors: ['Dr. Sharma'], settings: { avgConsultMinutes: 10 } });
  const [first, second] = [patientOf(c), patientOf(c)];
  for (const patient of [first, second]) {
    await patient.say('book');
    await patient.say('Asha');
    await patient.say('yes');
  }
  assert.match(await second.say('status'), /Patients ahead: 1\n.*about 10 min/);

  const socket = connect(app.baseUrl, { path: '/api/socket.io', transports: ['websocket'], auth: { token: c.doctorTokens[0] } });
  await new Promise((resolve) => { socket.on('connect', resolve); });
  const changed = new Promise((resolve) => { socket.on('queue:changed', resolve); });
  assert.match(await first.say('cancel'), /Token \*1\* with Dr\. Sharma has been cancelled/);
  assert.deepEqual(await changed, { doctorId: c.doctorIds[0] });
  socket.close();

  assert.match(await second.say('status'), /You are next/);
  await app.request('POST', `/api/queue/${c.clinicId}/${c.doctorIds[0]}/next`, { token: c.reception });
  assert.match(await second.say('status'), /your turn now/);
  assert.match(await second.say('cancel'), /already called you/);
  assert.match(await first.say('cancel'), /no active token/);
});

test('CANCEL during a booking stops it, and with two tokens it asks which one', async () => {
  const c = await createClinic();
  const patient = patientOf(c);
  await patient.say('book');
  assert.match(await patient.say('cancel'), /stopped/);
  for (const doctor of ['1', '2']) {
    await patient.say('book');
    await patient.say(doctor);
    await patient.say('Asha');
    await patient.say('yes');
  }
  assert.match(await patient.say('cancel'), /Which token/);
  assert.match(await patient.say('9'), /number from 1 to 2/);
  assert.match(await patient.say('2'), /Dr\. Priya has been cancelled/);
  assert.equal((await queueOf(c, 0)).tokens.length, 1);
  assert.equal((await queueOf(c, 1)).tokens.length, 0);
});

test('one patient’s conversations and tokens at two clinics stay separate', async () => {
  const [one, two] = await Promise.all([createClinic({ doctors: ['Dr. Rao'] }), createClinic({ doctors: ['Dr. Sen'] })]);
  const phone = newPhone();
  const say = async (c, text) => {
    await app.receiveWhatsApp(c, phone, text);
    return app.messagesTo(phone).at(-1);
  };
  await say(one, 'book');
  assert.match(await say(two, 'Asha'), /Reply \*BOOK\*/, 'clinic two has no booking in progress');
  await say(one, 'Asha');
  await say(one, 'yes');
  assert.match(await say(two, 'status'), /no active token/);
  assert.match(await say(two, 'cancel'), /no active token/);
  assert.match(await say(one, 'status'), /Dr\. Rao/);
});

test('a closed clinic says when it opens', async () => {
  const { clockInIndia } = await import('../src/utils/time.js');
  const inHours = (hours) => clockInIndia(new Date(Date.now() + hours * 3_600_000));
  const c = await createClinic({ settings: { openTime: inHours(2), closeTime: inHours(4) } });
  assert.match(await patientOf(c).say('book'), /is closed right now\. Booking is open from .* to /);
});
