// Shared setup for integration tests. Each test file gets its own MongoDB database and Redis
// database, so files can run at the same time.
import { createHmac, randomBytes } from 'node:crypto';
import http from 'node:http';
import mongoose from 'mongoose';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

function localUrl(name, fallback) {
  const url = new URL(process.env[name] ?? fallback);
  if (!LOCAL_HOSTS.includes(url.hostname)) {
    throw new Error(`${name} must point at a local test database, not ${url.hostname}`);
  }
  return url;
}

/** Stands in for Meta's API, so tests see exactly what would be sent to patients. */
async function startFakeWhatsApp() {
  const sent = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { to, text } = JSON.parse(body);
    sent.push({ to, text: text.body });
    res.end('{}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { sent, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Starts the real server on a free port. `redisDb` must be different in every test file. */
export async function startTestServer(redisDb) {
  const mongo = localUrl('TEST_MONGO_URI', 'mongodb://127.0.0.1:27018');
  mongo.pathname = `/queuesaathi_test_${randomBytes(6).toString('hex')}`;
  const redisUrl = localUrl('TEST_REDIS_URL', 'redis://127.0.0.1:6380');
  redisUrl.pathname = `/${redisDb}`;

  const whatsapp = await startFakeWhatsApp();

  // Set before the app is imported. .env is never loaded here.
  Object.assign(process.env, {
    MONGO_URI: mongo.href,
    REDIS_URL: redisUrl.href,
    JWT_SECRET: 'test-only-secret-test-only-secret-000',
    WHATSAPP_VERIFY_TOKEN: 'test-verify-token',
    WHATSAPP_APP_SECRET: 'test-app-secret',
    RAZORPAY_WEBHOOK_SECRET: 'test-razorpay-secret',
    WHATSAPP_API_URL: whatsapp.url,
    WHATSAPP_PHONE_NUMBER_ID: 'test-phone-id',
    WHATSAPP_TOKEN: 'test-token',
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
    sent: whatsapp.sent,
    messagesTo: (phone) => whatsapp.sent.filter((message) => message.to === phone).map((message) => message.text),
    /** Delivers a signed webhook, as Meta would. */
    receiveWhatsApp(clinic, from, text, { id = randomBytes(8).toString('hex'), signature } = {}) {
      const body = JSON.stringify({
        entry: [{ changes: [{ value: {
          metadata: { display_phone_number: clinic.whatsappNumber },
          messages: [{ id, from, type: 'text', text: { body: text } }],
        } }] }],
      });
      return this.request('POST', '/api/webhook', {
        body, headers: { 'X-Hub-Signature-256': signature ?? `sha256=${sign(body, 'test-app-secret')}` },
      });
    },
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
      whatsapp.close();
      await io.close();
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
      await closeRedis();
    },
  };
}

export const sign = (body, secret) => createHmac('sha256', secret).update(body).digest('hex');

let lastPhone = 919800000000;
export const newPhone = () => String((lastPhone += 1));

/** Creates a real (non-demo) clinic with a login token for reception and for each doctor. */
export async function createClinic({ doctors = ['Dr. Sharma', 'Priya'], settings } = {}) {
  const { default: Clinic } = await import('../src/models/Clinic.js');
  const { signStaffToken } = await import('../src/utils/tokens.js');
  const clinic = await Clinic.create({
    name: 'Test Clinic',
    whatsappNumber: newPhone(),
    doctors: doctors.map((name) => ({ name })),
    settings: { openTime: '00:00', closeTime: '00:00', ...settings },
  });
  const clinicId = clinic.id;
  return {
    clinic,
    clinicId,
    whatsappNumber: clinic.whatsappNumber,
    doctorIds: clinic.doctors.map((doctor) => doctor.id),
    reception: signStaffToken({ staffId: 'reception', clinicId, role: 'receptionist' }),
    doctorTokens: clinic.doctors.map((doctor) =>
      signStaffToken({ staffId: doctor.id, clinicId, role: 'doctor', doctorId: doctor.id })),
  };
}

let nextNumber = 1000;
/** Writes a token straight to the database, for tests that are not about booking. */
export async function insertToken({ clinicId, doctorIds }, fields = {}) {
  const { default: Token } = await import('../src/models/Token.js');
  const { todayInIndia } = await import('../src/utils/time.js');
  nextNumber += 1;
  return Token.create({
    clinicId, doctorId: doctorIds[0], tokenNumber: nextNumber, patientName: 'Asha Verma',
    patientPhone: newPhone(), source: 'whatsapp', date: todayInIndia(), ...fields,
  });
}
