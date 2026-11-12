import dayjs from 'dayjs';
import Token from '../models/Token.js';
import Clinic from '../models/Clinic.js';
import redis from '../config/redis.js';

const QUEUE_TTL = 86400; // 24 hours

function emit(io, clinicId, doctorId, event, data) {
  io.to(`clinic:${clinicId}:doctor:${doctorId}`).emit(event, data);
  io.to(`clinic:${clinicId}:admin`).emit(event, data);
}

function queueKey(clinicId, doctorId, date) {
  return `queue:${clinicId}:${doctorId}:${date}`;
}

function counterKey(clinicId, doctorId, date) {
  return `counter:${clinicId}:${doctorId}:${date}`;
}

export async function bookToken({ clinicId, doctorId, patientName, patientPhone, paymentStatus, amount }, io) {
  const date = dayjs().format('YYYY-MM-DD');
  const cKey = counterKey(clinicId, doctorId, date);

  // Atomic increment — no race conditions
  const tokenNumber = await redis.incr(cKey);
  await redis.expire(cKey, QUEUE_TTL);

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

  // Push to Redis queue list
  const qKey = queueKey(clinicId, doctorId, date);
  await redis.rPush(qKey, token._id.toString());
  await redis.expire(qKey, QUEUE_TTL);

  const position = await getQueuePosition(clinicId, doctorId, token._id.toString());
  const waitMins = await estimateWait(clinicId, doctorId, position);

  // Notify doctor dashboard live
  if (io) emit(io, clinicId, doctorId, 'token:new', token);

  return { token, position, waitMins };
}

export async function getQueue(clinicId, doctorId) {
  const date = dayjs().format('YYYY-MM-DD');
  const tokens = await Token.find({
    clinicId,
    doctorId,
    date,
    status: { $in: ['waiting', 'held'] },
  }).sort({ tokenNumber: 1 }).lean();
  return tokens;
}

export async function markPaid(tokenId, io) {
  const token = await Token.findByIdAndUpdate(
    tokenId,
    { paymentStatus: 'paid' },
    { new: true }
  );
  if (token && io) emit(io, token.clinicId, token.doctorId, 'token:payment_updated', token);
  return token;
}

export async function callNext(clinicId, doctorId, io) {
  const date = dayjs().format('YYYY-MM-DD');

  const next = await Token.findOneAndUpdate(
    { clinicId, doctorId, date, status: 'waiting' },
    { status: 'called', calledAt: new Date() },
    { sort: { tokenNumber: 1 }, new: true }
  );

  if (!next) return null;

  // Emit live update to dashboard
  emit(io, clinicId, doctorId, 'token:called', next);

  return next;
}

export async function completeToken(tokenId, io) {
  const token = await Token.findByIdAndUpdate(
    tokenId,
    { status: 'completed', completedAt: new Date() },
    { new: true }
  );
  if (token) emit(io, token.clinicId, token.doctorId, 'token:completed', token);
  return token;
}

export async function skipToken(tokenId, io) {
  const token = await Token.findByIdAndUpdate(
    tokenId,
    { status: 'skipped' },
    { new: true }
  );
  if (token) emit(io, token.clinicId, token.doctorId, 'token:skipped', token);
  return token;
}

export async function holdToken(tokenId, io) {
  const token = await Token.findByIdAndUpdate(
    tokenId,
    { status: 'held' },
    { new: true }
  );
  if (token) emit(io, token.clinicId, token.doctorId, 'token:held', token);
  return token;
}

export async function unholdToken(tokenId, io) {
  const token = await Token.findByIdAndUpdate(
    tokenId,
    { status: 'waiting' },
    { new: true }
  );
  if (token) emit(io, token.clinicId, token.doctorId, 'token:unhold', token);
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
  const date = dayjs().format('YYYY-MM-DD');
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
