import Clinic from '../models/Clinic.js';
import ExemptPatient from '../models/ExemptPatient.js';
import Token, { ACTIVE_STATUSES } from '../models/Token.js';
import redis from '../config/redis.js';
import { HttpError } from '../utils/httpError.js';
import { formatTimeInIndia } from '../utils/time.js';
import {
  averageConsultMinutes, closedMessage, doctorTitle, isOnBreak, isOpen, queueDate, waitMinutes,
} from './clinicRules.js';
import { queueChanged } from './events.js';
import { sendMessage } from './whatsappService.js';

const COUNTER_TTL_SEC = 24 * 60 * 60;
const MAX_NUMBER_ATTEMPTS = 5;
const DUPLICATE_KEY = 11000;

// Every allowed status change. Completed, skipped and cancelled are final.
const MOVES = {
  complete: { from: ['called'], to: 'completed' },
  hold: { from: ['waiting', 'called'], to: 'held' },
  unhold: { from: ['held'], to: 'waiting' },
  skip: { from: ['waiting', 'called', 'held'], to: 'skipped' },
  cancel: { from: ['waiting', 'held'], to: 'cancelled' },
};

// ---------- Reading ----------

const tokenView = (token) => ({
  id: String(token._id),
  doctorId: String(token.doctorId),
  tokenNumber: token.tokenNumber,
  patientName: token.patientName,
  patientPhone: token.patientPhone ?? null,
  source: token.source,
  status: token.status,
  calledAt: token.calledAt ?? null,
  paymentStatus: token.paymentStatus,
  amount: token.amount,
});

async function averageFor(clinic, doctorId) {
  const finished = await Token.find(
    { clinicId: clinic._id, doctorId, date: queueDate(clinic), status: 'completed', calledAt: { $ne: null } },
    'calledAt completedAt'
  ).sort({ completedAt: -1 }).limit(5).lean();
  return averageConsultMinutes(finished, clinic.settings.avgConsultMinutes);
}

/** The full state of each doctor's queue. Waits are worked out here, so they are always current. */
export async function getQueues(clinic, doctors = clinic.doctors) {
  const active = await Token.find({
    clinicId: clinic._id,
    doctorId: { $in: doctors.map((doctor) => doctor._id) },
    date: queueDate(clinic),
    status: { $in: ACTIVE_STATUSES },
  }).sort({ tokenNumber: 1 }).lean();

  return Promise.all(doctors.map(async (doctor) => {
    const mine = active.filter((token) => token.doctorId.equals(doctor._id));
    const current = mine.find((token) => token.status === 'called');
    const average = await averageFor(clinic, doctor._id);

    let ahead = current ? 1 : 0; // the patient being seen now counts
    const tokens = mine.filter((token) => token !== current).map((token) => {
      if (token.status !== 'waiting') return tokenView(token);
      const view = { ...tokenView(token), ahead, waitMins: waitMinutes(ahead, average) };
      ahead += 1;
      return view;
    });

    return {
      doctor: {
        id: String(doctor._id),
        name: doctorTitle(doctor.name),
        specialty: doctor.specialty,
        onBreak: isOnBreak(doctor),
        breakFrom: doctor.isAvailable ? null : doctor.breakFrom,
        breakUntil: doctor.isAvailable ? null : doctor.breakUntil,
      },
      current: current ? tokenView(current) : null,
      tokens,
    };
  }));
}

/** This patient's active tokens at this clinic today, each with its place in the queue. */
export async function getPatientTokens(clinic, patientPhone) {
  const mine = await Token.find({
    clinicId: clinic._id, patientPhone, date: queueDate(clinic), status: { $in: ACTIVE_STATUSES },
  }).lean();
  const doctors = clinic.doctors.filter((doctor) => mine.some((token) => token.doctorId.equals(doctor._id)));
  const queues = await getQueues(clinic, doctors);
  return queues.flatMap(({ doctor, current, tokens }) =>
    [current, ...tokens]
      .filter((token) => token?.patientPhone === patientPhone)
      .map((token) => ({ ...token, doctorName: doctor.name }))
  );
}

const getPatientToken = async (clinic, doctorId, patientPhone) =>
  (await getPatientTokens(clinic, patientPhone)).find((token) => token.doctorId === String(doctorId));

// ---------- Booking ----------

const counterKey = (clinic, doctorId, date) => `counter:${clinic._id}:${doctorId}:${date}`;

/** Lifts the Redis counter to the highest number in MongoDB, after Redis lost or rolled back data. */
async function recoverCounter(clinic, doctorId, date) {
  const last = await Token.findOne({ clinicId: clinic._id, doctorId, date }, 'tokenNumber')
    .sort({ tokenNumber: -1 }).lean();
  await redis.raiseTo(counterKey(clinic, doctorId, date), last?.tokenNumber ?? 0, COUNTER_TTL_SEC);
}

async function takeNumber(clinic, doctorId, date) {
  const key = counterKey(clinic, doctorId, date);
  const max = clinic.settings.maxDailyTokens;
  let number = await redis.nextNumber(key, max);
  if (number === -1) {
    await recoverCounter(clinic, doctorId, date);
    number = await redis.nextNumber(key, max);
  }
  if (number <= 0) {
    throw new HttpError(409, 'All tokens for this doctor are taken today. Please try again tomorrow.', 'DAILY_LIMIT');
  }
  return number;
}

/** Fees and exemptions are set by the clinic, never by what a patient claims in the chat. */
async function paymentFor(clinic, patientPhone) {
  const fee = clinic.settings.consultationFee;
  if (!fee) return { paymentStatus: 'not_required', amount: 0 };
  const exempt = patientPhone && (await ExemptPatient.exists({ clinicId: clinic._id, patientPhone }));
  return exempt ? { paymentStatus: 'not_required', amount: 0 } : { paymentStatus: 'pending', amount: fee };
}

/**
 * Adds a patient to a doctor's queue, from WhatsApp or the reception desk.
 * Returns { token, existing }. `existing` is true when the patient already had an active token.
 */
export async function bookToken({ clinic, doctorId, patientName, patientPhone, source }) {
  if (!isOpen(clinic)) throw new HttpError(409, closedMessage(clinic), 'CLINIC_CLOSED');
  const date = queueDate(clinic);
  const payment = await paymentFor(clinic, patientPhone);

  for (let attempt = 0; attempt < MAX_NUMBER_ATTEMPTS; attempt += 1) {
    const already = patientPhone && (await getPatientToken(clinic, doctorId, patientPhone));
    if (already) return { token: already, existing: true };

    const tokenNumber = await takeNumber(clinic, doctorId, date);
    try {
      const created = await Token.create({
        clinicId: clinic._id, doctorId, tokenNumber, patientName, patientPhone, source, date, ...payment,
        expiresAt: clinic.expiresAt,
      });
      await queueChanged(clinic._id, doctorId);
      const [queue] = await getQueues(clinic, clinic.doctors.filter((doctor) => doctor._id.equals(doctorId)));
      return { token: queue.tokens.find((token) => token.id === created.id) ?? tokenView(created), existing: false };
    } catch (err) {
      if (err.code !== DUPLICATE_KEY) throw err;
      // Either the same patient booked twice at once, which the next pass returns, or the
      // counter was behind MongoDB.
      if (err.keyPattern?.tokenNumber) await recoverCounter(clinic, doctorId, date);
    }
  }
  throw new HttpError(503, 'The queue is very busy. Please try again.', 'BUSY');
}

// ---------- Moving patients through the queue ----------

/** `scope` is a token filter that already includes the clinic, and the doctor for doctor logins. */
export async function moveToken(scope, action) {
  const { from, to } = MOVES[action];
  const token = await Token.findOneAndUpdate(
    { ...scope, status: { $in: from } },
    { status: to, ...(to === 'completed' && { completedAt: new Date() }) },
    { new: true }
  );
  if (!token) {
    const actual = await Token.findOne(scope).lean();
    if (!actual) throw new HttpError(404, 'Token not found', 'NOT_FOUND');
    throw new HttpError(409, `Token #${actual.tokenNumber} is already ${actual.status}`, 'INVALID_MOVE');
  }
  await queueChanged(token.clinicId, token.doctorId);
  return tokenView(token);
}

function patientActiveError(current) {
  return new HttpError(
    409,
    `Finish, hold or skip token #${current.tokenNumber} before calling the next patient`,
    'PATIENT_ACTIVE',
    { current: tokenView(current) }
  );
}

/** Calls the next waiting patient, or returns null when nobody is waiting. */
export async function callNext(clinic, doctor) {
  if (isOnBreak(doctor)) throw new HttpError(409, 'End the break before calling a patient', 'ON_BREAK');
  const queue = { clinicId: clinic._id, doctorId: doctor._id, date: queueDate(clinic) };

  const current = await Token.findOne({ ...queue, status: 'called' }).lean();
  if (current) throw patientActiveError(current);

  let next;
  try {
    next = await Token.findOneAndUpdate(
      { ...queue, status: 'waiting' },
      { status: 'called', calledAt: new Date() },
      { sort: { tokenNumber: 1 }, new: true }
    );
  } catch (err) {
    // Another device called a patient in the same moment. The unique index allowed only one.
    const winner = err.code === DUPLICATE_KEY && (await Token.findOne({ ...queue, status: 'called' }).lean());
    throw winner ? patientActiveError(winner) : err;
  }
  if (!next) return null;

  await queueChanged(clinic._id, doctor._id);
  await alertPatients(clinic, doctor, next);
  return tokenView(next);
}

async function alertPatients(clinic, doctor, called) {
  const name = doctorTitle(doctor.name);
  const [{ tokens }] = await getQueues(clinic, [doctor]);
  const upcoming = tokens.filter((token) => token.status === 'waiting').slice(0, 2);
  await Promise.all([
    sendMessage(
      clinic,
      called.patientPhone,
      `🔔 *It’s your turn!*\n\nToken no: *${called.tokenNumber}*\nPlease go to ${name} now.`
    ),
    ...upcoming.map((token) => sendMessage(
      clinic,
      token.patientPhone,
      `🔔 *Your turn is coming up*\n\nToken no: *${token.tokenNumber}*\n` +
        `Patients ahead of you: ${token.ahead}\n\nPlease be ready at the clinic.`
    )),
  ]);
}

// ---------- Payments ----------

/** Records a payment once. Returns { token, changed }. */
export async function markPaid(scope) {
  const token = await Token.findOneAndUpdate(
    { ...scope, paymentStatus: 'pending' },
    { paymentStatus: 'paid' },
    { new: true }
  );
  if (token) {
    await queueChanged(token.clinicId, token.doctorId);
    return { token: tokenView(token), changed: true };
  }
  const actual = await Token.findOne(scope).lean();
  if (!actual) throw new HttpError(404, 'Token not found', 'NOT_FOUND');
  if (actual.paymentStatus !== 'paid') throw new HttpError(409, 'This token has no fee to pay', 'NO_FEE');
  return { token: tokenView(actual), changed: false };
}

// ---------- Breaks ----------

const MAX_BREAK_MS = 12 * 60 * 60 * 1000;

export async function setBreak(clinic, doctor, breakFrom, breakUntil) {
  if (breakUntil <= breakFrom) throw new HttpError(400, 'The break must end after it starts', 'INVALID_INPUT');
  if (breakUntil <= new Date()) throw new HttpError(400, 'The break must end in the future', 'INVALID_INPUT');
  if (breakUntil - breakFrom > MAX_BREAK_MS) throw new HttpError(400, 'A break can last 12 hours at most', 'INVALID_INPUT');

  await updateDoctor(clinic, doctor, { isAvailable: false, breakFrom, breakUntil });

  const [{ tokens }] = await getQueues(clinic, [doctor]);
  const when = breakFrom > new Date()
    ? `from ${formatTimeInIndia(breakFrom)} to ${formatTimeInIndia(breakUntil)}`
    : `until ${formatTimeInIndia(breakUntil)}`;
  await Promise.all(tokens.map((token) => sendMessage(
    clinic,
    token.patientPhone,
    `ℹ️ ${doctorTitle(doctor.name)} is on a short break ${when}.\nYour token *${token.tokenNumber}* is still valid. Please wait.`
  )));
}

export const endBreak = (clinic, doctor) =>
  updateDoctor(clinic, doctor, { isAvailable: true, breakFrom: null, breakUntil: null });

async function updateDoctor(clinic, doctor, changes) {
  const $set = Object.fromEntries(Object.entries(changes).map(([field, value]) => [`doctors.$.${field}`, value]));
  await Clinic.updateOne({ _id: clinic._id, 'doctors._id': doctor._id }, { $set });
  await queueChanged(clinic._id, doctor._id);
}
