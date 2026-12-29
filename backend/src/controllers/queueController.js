import * as queueService from '../services/queueService.js';
import * as whatsappService from '../services/whatsappService.js';
import Token from '../models/Token.js';
import redis from '../config/redis.js';
import { doctorRoom, receptionRoom } from '../socket/rooms.js';
import { tokenScope } from '../middleware/auth.js';
import { HttpError } from '../utils/httpError.js';
import * as validate from '../utils/validate.js';
import { formatTimeInIndia, todayInIndia } from '../utils/time.js';

export async function getAllQueues(req, res) {
  const { clinic } = req;
  const clinicId = clinic._id;
  const date = todayInIndia();

  const tokens = await Token.find({
    clinicId,
    date,
    status: { $in: ['waiting', 'called', 'held'] },
  }).sort({ tokenNumber: 1 }).lean();

  const queues = clinic.doctors.map((doc) => ({
    doctor: { id: doc._id, name: doc.name, specialty: doc.specialty, isAvailable: doc.isAvailable },
    tokens: tokens.filter((t) => t.doctorId.toString() === doc._id.toString()),
  }));

  res.json({ queues });
}

export async function getQueue(req, res) {
  const { clinicId, doctorId } = req.params;
  const tokens = await queueService.getQueue(clinicId, doctorId);
  res.json({ tokens });
}

export async function callNext(req, res) {
  const { clinicId, doctorId } = req.params;
  const token = await queueService.callNext(clinicId, doctorId, req.app.get('io'));
  if (!token) return res.json({ message: 'Queue is empty' });

  // Notify patient via WhatsApp
  await whatsappService.sendTurnAlert(token.patientPhone, {
    tokenNumber: token.tokenNumber,
    ahead: 0,
  });

  // Also notify the next 2 patients so they come to the clinic
  await notifyUpcoming(clinicId, doctorId, token.tokenNumber);

  res.json({ token });
}

export async function completeToken(req, res) {
  const token = await queueService.completeToken(tokenScope(req), req.app.get('io'));
  if (!token) throw new HttpError(404, 'Token not found', 'NOT_FOUND');
  res.json({ token });
}

export async function skipToken(req, res) {
  const token = await queueService.skipToken(tokenScope(req), req.app.get('io'));
  if (!token) throw new HttpError(404, 'Token not found', 'NOT_FOUND');
  res.json({ token });
}

export async function holdToken(req, res) {
  const token = await queueService.holdToken(tokenScope(req), req.app.get('io'));
  if (!token) throw new HttpError(404, 'Token not found', 'NOT_FOUND');
  res.json({ token });
}

export async function unholdToken(req, res) {
  const token = await queueService.unholdToken(tokenScope(req), req.app.get('io'));
  if (!token) throw new HttpError(404, 'Token not found', 'NOT_FOUND');
  res.json({ token });
}

export async function markPaid(req, res) {
  const token = await queueService.markPaid(tokenScope(req), req.app.get('io'));
  if (!token) throw new HttpError(404, 'Token not found', 'NOT_FOUND');
  res.json({ token });
}

export async function setBreak(req, res) {
  const { clinicId, doctorId } = req.params;
  const breakFrom = validate.date(req.body.breakFrom, 'break start');
  const breakUntil = validate.date(req.body.breakUntil, 'break end');
  await queueService.setDoctorBreak(clinicId, doctorId, breakFrom, breakUntil);

  // Notify all waiting patients about the break
  const today = todayInIndia();
  const waiting = await Token.find({ clinicId, doctorId, date: today, status: 'waiting' }).lean();
  const doctorName = req.doctor.name;
  const until = formatTimeInIndia(breakUntil);

  await Promise.all(
    waiting.map((t) => whatsappService.sendBreakNotice(t.patientPhone, { doctorName, breakUntil: until }))
  );

  res.json({ message: 'Break set, patients notified' });
}

export async function endBreak(req, res) {
  const { clinicId, doctorId } = req.params;
  await queueService.setDoctorAvailable(clinicId, doctorId);
  req.app.get('io').to([doctorRoom(clinicId, doctorId), receptionRoom(clinicId)]).emit('doctor:available');
  await redis.flush();
  res.json({ message: 'Doctor is now available' });
}

async function notifyUpcoming(clinicId, doctorId, currentTokenNumber) {
  const today = todayInIndia();
  const upcoming = await Token.find({
    clinicId,
    doctorId,
    date: today,
    status: 'waiting',
    tokenNumber: { $gt: currentTokenNumber },
  })
    .sort({ tokenNumber: 1 })
    .limit(2)
    .lean();

  await Promise.all(
    upcoming.map((t, i) =>
      whatsappService.sendTurnAlert(t.patientPhone, { tokenNumber: t.tokenNumber, ahead: i + 1 })
    )
  );
}
