import * as queueService from '../services/queueService.js';
import * as whatsappService from '../services/whatsappService.js';
import Token from '../models/Token.js';
import Clinic from '../models/Clinic.js';
import dayjs from 'dayjs';

export async function getAllQueues(req, res) {
  const { clinicId } = req.params;
  const date = dayjs().format('YYYY-MM-DD');
  const clinic = await Clinic.findById(clinicId).lean();
  if (!clinic) return res.status(404).json({ error: 'Clinic not found' });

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
  const token = await queueService.callNext(clinicId, doctorId, req.io);
  if (!token) return res.json({ message: 'Queue is empty' });

  // Notify patient via WhatsApp
  whatsappService.sendTurnAlert(token.patientPhone, {
    tokenNumber: token.tokenNumber,
    ahead: 0,
  });

  // Also notify the next 2 patients so they come to the clinic
  notifyUpcoming(clinicId, doctorId, token.tokenNumber);

  res.json({ token });
}

export async function completeToken(req, res) {
  const token = await queueService.completeToken(req.params.tokenId, req.io);
  res.json({ token });
}

export async function skipToken(req, res) {
  const token = await queueService.skipToken(req.params.tokenId, req.io);
  res.json({ token });
}

export async function holdToken(req, res) {
  const token = await queueService.holdToken(req.params.tokenId, req.io);
  res.json({ token });
}

export async function unholdToken(req, res) {
  const token = await queueService.unholdToken(req.params.tokenId, req.io);
  res.json({ token });
}

export async function markPaid(req, res) {
  const token = await queueService.markPaid(req.params.tokenId, req.io);
  res.json({ token });
}

export async function setBreak(req, res) {
  const { clinicId, doctorId } = req.params;
  const { breakFrom, breakUntil } = req.body;
  await queueService.setDoctorBreak(clinicId, doctorId, breakFrom, breakUntil);

  // Notify all waiting patients about the break
  const today = new Date().toISOString().split('T')[0];
  const waiting = await Token.find({ clinicId, doctorId, date: today, status: 'waiting' }).lean();
  const doctorName = req.doctor?.name ?? 'Doctor';
  const until = new Date(breakUntil).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  for (const t of waiting) {
    whatsappService.sendBreakNotice(t.patientPhone, { doctorName, breakUntil: until });
  }

  res.json({ message: 'Break set, patients notified' });
}

export async function endBreak(req, res) {
  const { clinicId, doctorId } = req.params;
  await queueService.setDoctorAvailable(clinicId, doctorId);
  req.io.to(`clinic:${clinicId}:doctor:${doctorId}`).emit('doctor:available', { doctorId });
  res.json({ message: 'Doctor is now available' });
}

async function notifyUpcoming(clinicId, doctorId, currentTokenNumber) {
  const today = new Date().toISOString().split('T')[0];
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

  upcoming.forEach((t, i) => {
    whatsappService.sendTurnAlert(t.patientPhone, {
      tokenNumber: t.tokenNumber,
      ahead: i + 1,
    });
  });
}
