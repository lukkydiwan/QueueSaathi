import Token from '../models/Token.js';
import Clinic from '../models/Clinic.js';
import redis from '../config/redis.js';
import { doctorRoom, receptionRoom } from '../socket/rooms.js';
import { todayInIndia } from '../utils/time.js';

const QUEUE_TTL = 86400; // 24 hours

// Resolves once the event has reached Redis. A function can be frozen as soon as it responds,
// so callers must wait for this before responding.
async function emit(io, clinicId, doctorId, event) {
  io.to([doctorRoom(clinicId, doctorId), receptionRoom(clinicId)]).emit(event);
  await redis.flush();
}

function counterKey(clinicId, doctorId, date) {
  return `counter:${clinicId}:${doctorId}:${date}`;
}

export async function bookToken({ clinicId, doctorId, patientName, patientPhone, paymentStatus, amount }, io) {
  const date = todayInIndia();
  const cKey = counterKey(clinicId, doctorId, date);

  // Atomic increment — no race conditions
  const { count: tokenNumber } = await redis.hit(cKey, QUEUE_TTL);

  // Sync to DB (non-blocking for response speed)
  const token = await Token.create({
    clinicId,
    doctorId,
    tokenNumber,
    patientName,
    patientPhone,
    status: 'waiting',
    date,
    paymentStatus: paymentStatus ?? 'not_required',
    amount: amount ?? 0,
  });

  const position = await getQueuePosition(clinicId, doctorId, token._id.toString());
  const waitMins = await estimateWait(clinicId, doctorId, position);

  // Notify doctor dashboard live
  if (io) await emit(io, clinicId, doctorId, 'token:new');

  return { token, position, waitMins };
}

export async function getQueue(clinicId, doctorId) {
  const date = todayInIndia();
  const tokens = await Token.find({
    clinicId,
    doctorId,
    date,
    status: { $in: ['waiting', 'held'] },
  }).sort({ tokenNumber: 1 }).lean();
  return tokens;
}

export async function markPaid(scope, io) {
  const token = await Token.findOneAndUpdate(
    scope,
    { paymentStatus: 'paid' },
    { new: true }
  );
  if (token && io) await emit(io, token.clinicId, token.doctorId, 'token:payment_updated');
  return token;
}

export async function callNext(clinicId, doctorId, io) {
  const date = todayInIndia();

  const next = await Token.findOneAndUpdate(
    { clinicId, doctorId, date, status: 'waiting' },
    { status: 'called', calledAt: new Date() },
    { sort: { tokenNumber: 1 }, new: true }
  );

  if (!next) return null;

  // Emit live update to dashboard
  await emit(io, clinicId, doctorId, 'token:called');

  return next;
}

export async function completeToken(scope, io) {
  const token = await Token.findOneAndUpdate(
    scope,
    { status: 'completed', completedAt: new Date() },
    { new: true }
  );
  if (token) await emit(io, token.clinicId, token.doctorId, 'token:completed');
  return token;
}

export async function skipToken(scope, io) {
  const token = await Token.findOneAndUpdate(
    scope,
    { status: 'skipped' },
    { new: true }
  );
  if (token) await emit(io, token.clinicId, token.doctorId, 'token:skipped');
  return token;
}

export async function holdToken(scope, io) {
  const token = await Token.findOneAndUpdate(
    scope,
    { status: 'held' },
    { new: true }
  );
  if (token) await emit(io, token.clinicId, token.doctorId, 'token:held');
  return token;
}

export async function unholdToken(scope, io) {
  const token = await Token.findOneAndUpdate(
    scope,
    { status: 'waiting' },
    { new: true }
  );
  if (token) await emit(io, token.clinicId, token.doctorId, 'token:unhold');
  return token;
}

export async function setDoctorBreak(clinicId, doctorId, breakFrom, breakUntil) {
  await Clinic.updateOne(
    { _id: clinicId, 'doctors._id': doctorId },
    {
      $set: {
        'doctors.$.breakFrom': new Date(breakFrom),
        'doctors.$.breakUntil': new Date(breakUntil),
        'doctors.$.isAvailable': false,
      },
    }
  );
}

export async function setDoctorAvailable(clinicId, doctorId) {
  await Clinic.updateOne(
    { _id: clinicId, 'doctors._id': doctorId },
    {
      $set: {
        'doctors.$.isAvailable': true,
        'doctors.$.breakFrom': null,
        'doctors.$.breakUntil': null,
      },
    }
  );
}

async function getQueuePosition(clinicId, doctorId, tokenObjectId) {
  const date = todayInIndia();
  const waitingTokens = await Token.countDocuments({
    clinicId,
    doctorId,
    date,
    status: 'waiting',
    _id: { $lt: tokenObjectId },
  });
  return waitingTokens + 1;
}

async function estimateWait(clinicId, doctorId, position) {
  const clinic = await Clinic.findById(clinicId).lean();
  const avgMins = clinic?.settings?.avgConsultMinutes ?? 10;
  return position * avgMins;
}
