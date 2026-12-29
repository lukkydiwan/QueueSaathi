// Staff API. The middleware has already set req.clinic, req.staff and, where the URL names one,
// req.doctor from the signed token.
import { tokenScope } from '../middleware/auth.js';
import * as queueService from '../services/queueService.js';
import { HttpError } from '../utils/httpError.js';
import * as validate from '../utils/validate.js';

export async function getAllQueues(req, res) {
  res.json({ queues: await queueService.getQueues(req.clinic) });
}

export async function getQueue(req, res) {
  const [queue] = await queueService.getQueues(req.clinic, [req.doctor]);
  res.json({ queue });
}

export async function callNext(req, res) {
  res.json({ token: await queueService.callNext(req.clinic, req.doctor) });
}

export async function addWalkIn(req, res) {
  const patientName = validate.personName(req.body.patientName);
  const patientPhone = req.body.patientPhone ? validate.phone(req.body.patientPhone) : undefined;
  const { token, existing } = await queueService.bookToken({
    clinic: req.clinic, doctorId: req.doctor._id, patientName, patientPhone, source: 'walk-in',
  });
  if (existing) {
    throw new HttpError(409, `This phone number already has token #${token.tokenNumber} today`, 'ALREADY_BOOKED');
  }
  res.status(201).json({ token });
}

export const moveToken = (action) => async (req, res) => {
  res.json({ token: await queueService.moveToken(tokenScope(req), action) });
};

export async function markPaid(req, res) {
  const { token } = await queueService.markPaid(tokenScope(req));
  res.json({ token });
}

export async function setBreak(req, res) {
  const breakFrom = validate.date(req.body.breakFrom, 'break start');
  const breakUntil = validate.date(req.body.breakUntil, 'break end');
  await queueService.setBreak(req.clinic, req.doctor, breakFrom, breakUntil);
  res.json({ ok: true });
}

export async function endBreak(req, res) {
  await queueService.endBreak(req.clinic, req.doctor);
  res.json({ ok: true });
}
