import Clinic from '../models/Clinic.js';
import Token from '../models/Token.js';
import ExemptPatient from '../models/ExemptPatient.js';
import { bookToken } from '../services/queueService.js';
import { sendMessage, sendTokenConfirmation } from '../services/whatsappService.js';
import { getSession, setSession, clearSession } from '../services/sessionService.js';
import { createPaymentLink, isConfigured as razorpayConfigured } from '../services/paymentService.js';
import { todayInIndia } from '../utils/time.js';
import redis from '../config/redis.js';
import { HttpError } from '../utils/httpError.js';
import { isValidHmac } from '../utils/signature.js';
import logger from '../utils/logger.js';

// WhatsApp webhook verification
export function verifyWebhook(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && mode === 'subscribe' && token === expected) {
    return res.status(200).type('text').send(String(challenge));
  }
  return res.sendStatus(403);
}

const SEEN_TTL_SEC = 24 * 60 * 60;

// Incoming WhatsApp messages. All work happens before the response: a Vercel function may be
// frozen once it has replied.
export async function handleIncoming(req, res) {
  const signature = req.get('x-hub-signature-256')?.replace(/^sha256=/, '');
  if (!isValidHmac(req.body, signature, process.env.WHATSAPP_APP_SECRET)) {
    throw new HttpError(403, 'Invalid signature', 'INVALID_SIGNATURE');
  }

  const changes = (JSON.parse(req.body.toString()).entry ?? []).flatMap((entry) => entry.changes ?? []);
  for (const { value } of changes) {
    for (const message of value?.messages ?? []) {
      // Meta sends a message again when it doesn't get a quick answer. Claiming the id first
      // stops a repeat from booking twice. If our work fails, the claim is released for the retry.
      const seen = `wa-message:${message.id}`;
      if (!(await redis.claim(seen, SEEN_TTL_SEC))) continue;
      try {
        await processMessage(
          message.from, (message.text?.body ?? '').trim(), value.metadata?.display_phone_number, req.app.get('io')
        );
      } catch (err) {
        await redis.del(seen);
        throw err;
      }
    }
  }
  return res.sendStatus(200);
}

async function processMessage(from, text, clinicWhatsapp, io) {
  const upper = text.toUpperCase();

  // --- STATUS CHECK ---
  if (upper === 'STATUS') {
    return handleStatusCheck(from);
  }

  // --- CANCEL ---
  if (upper === 'CANCEL') {
    return handleCancel(from);
  }

  const session = await getSession(from);

  // --- NEW BOOKING FLOW ---
  if (!session) {
    if (upper === 'BOOK' || upper === 'HI' || upper === 'HELLO' || upper === 'START') {
      const clinic = await Clinic.findOne({ whatsappNumber: clinicWhatsapp }).lean();
      if (!clinic) {
        return sendMessage(from, 'Sorry, this clinic is not registered on QueueSaathi.');
      }

      if (clinic.doctors.length === 0) {
        return sendMessage(from, 'No doctors available right now. Please try later.');
      }

      if (clinic.doctors.length === 1) {
        // Skip doctor selection
        await setSession(from, {
          step: 'ASK_NAME',
          clinicId: clinic._id.toString(),
          doctorId: clinic.doctors[0]._id.toString(),
          doctorName: clinic.doctors[0].name,
        });
        return sendMessage(from, `Welcome to *${clinic.name}*! 👋\nPlease tell me your *full name* to book a token.`);
      }

      // Multiple doctors — ask which one
      const list = clinic.doctors
        .map((d, i) => `${i + 1}. ${d.name}${d.specialty ? ` (${d.specialty})` : ''}${!d.isAvailable ? ' 🔴 On Break' : ''}`)
        .join('\n');

      await setSession(from, {
        step: 'SELECT_DOCTOR',
        clinicId: clinic._id.toString(),
        doctors: clinic.doctors.map((d) => ({ id: d._id.toString(), name: d.name })),
      });
      return sendMessage(from, `Welcome to *${clinic.name}*! 👋\n\nSelect a doctor:\n${list}\n\nReply with the number.`);
    }

    return sendMessage(from, `Hi! 👋 Reply *BOOK* to book a token or *STATUS* to check your turn.`);
  }

  // --- SESSION STEPS ---
  if (session.step === 'SELECT_DOCTOR') {
    const idx = parseInt(text) - 1;
    if (isNaN(idx) || idx < 0 || idx >= session.doctors.length) {
      return sendMessage(from, 'Please reply with a valid number from the list.');
    }
    const doctor = session.doctors[idx];
    await setSession(from, {
      ...session,
      step: 'ASK_NAME',
      doctorId: doctor.id,
      doctorName: doctor.name,
    });
    return sendMessage(from, `You selected Dr. ${doctor.name}.\nPlease tell me your *full name*.`);
  }

  if (session.step === 'ASK_NAME') {
    if (text.length < 2) {
      return sendMessage(from, 'Please enter a valid name.');
    }
    await setSession(from, { ...session, step: 'CONFIRM', patientName: text });
    return sendMessage(
      from,
      `Got it! Booking token for *${text}* with *Dr. ${session.doctorName}*.\n\nReply *YES* to confirm or *NO* to cancel.`
    );
  }

  if (session.step === 'CONFIRM') {
    if (upper === 'YES') {
      const clinic = await Clinic.findById(session.clinicId).lean();
      const fee = clinic?.settings?.consultationFee ?? 0;
      const exempt = await isExemptPatient(session.clinicId, from);

      if (fee > 0 && !exempt) {
        return bookWithPayment({ session, from, io, clinic, fee, sendMessage });
      }

      // No fee configured, or patient is on the staff-managed exempt list
      const { token, position, waitMins } = await bookToken({
        clinicId: session.clinicId,
        doctorId: session.doctorId,
        patientName: session.patientName,
        patientPhone: from,
        paymentStatus: 'not_required',
      }, io);
      await clearSession(from);
      return sendTokenConfirmation(from, {
        tokenNumber: token.tokenNumber,
        doctorName: session.doctorName,
        position,
        waitMins,
      });
    }
    if (upper === 'NO') {
      await clearSession(from);
      return sendMessage(from, 'Booking cancelled. Reply *BOOK* to start again.');
    }
    return sendMessage(from, 'Please reply *YES* to confirm or *NO* to cancel.');
  }
}

// Payment exemptions are set by clinic staff in the dashboard (e.g. monthly package
// patients), never by the patient's own claim over WhatsApp — that would be unverifiable.
async function isExemptPatient(clinicId, patientPhone) {
  const exempt = await ExemptPatient.findOne({ clinicId, patientPhone }).lean();
  return Boolean(exempt);
}

async function bookWithPayment({ session, from, io, clinic, fee, sendMessage }) {
  // Book the token now (reserves their place) with payment pending
  const { token, position, waitMins } = await bookToken({
    clinicId: session.clinicId,
    doctorId: session.doctorId,
    patientName: session.patientName,
    patientPhone: from,
    paymentStatus: 'pending',
    amount: fee,
  }, io);

  if (clinic.settings.paymentMode === 'razorpay' && razorpayConfigured()) {
    try {
      const link = await createPaymentLink({
        amount: fee,
        patientPhone: from,
        patientName: session.patientName,
        tokenId: token._id,
      });
      token.paymentOrderId = link.id;
      await token.save();
      await clearSession(from);
      return sendMessage(
        from,
        `✅ Token *#${token.tokenNumber}* reserved!\n\n💳 Please pay ₹${fee} here to confirm:\n${link.short_url}\n\nYour token stays valid — you'll get a confirmation once payment is received.`
      );
    } catch (err) {
      logger.error('Razorpay link creation failed', { error: err.message });
      await clearSession(from);
      return sendMessage(
        from,
        `✅ Token *#${token.tokenNumber}* reserved!\n\nPlease pay ₹${fee} at the reception counter.`
      );
    }
  }

  // Manual mode — pay at clinic, staff confirms in dashboard
  await clearSession(from);
  return sendMessage(
    from,
    `✅ Token *#${token.tokenNumber}* reserved!\n\n💵 Please pay ₹${fee} at the reception (cash/UPI). Your token is valid either way — reception will confirm payment.`
  );
}

async function handleStatusCheck(from) {
  const today = todayInIndia();
  const token = await Token.findOne({
    patientPhone: from,
    date: today,
    status: { $in: ['waiting', 'called'] },
  }).lean();

  if (!token) {
    return sendMessage(from, 'You have no active token for today. Reply *BOOK* to book one.');
  }

  const ahead = await Token.countDocuments({
    clinicId: token.clinicId,
    doctorId: token.doctorId,
    date: today,
    status: 'waiting',
    tokenNumber: { $lt: token.tokenNumber },
  });

  const statusText = token.status === 'called' ? '🚨 You are being CALLED now!' : `${ahead} patient(s) ahead of you`;
  return sendMessage(
    from,
    `📋 *Your Token Status*\n\nToken No: *${token.tokenNumber}*\nStatus: ${statusText}`
  );
}

async function handleCancel(from) {
  const today = todayInIndia();
  const token = await Token.findOneAndUpdate(
    { patientPhone: from, date: today, status: 'waiting' },
    { status: 'cancelled' },
    { new: true }
  );
  if (!token) {
    return sendMessage(from, 'No active token found to cancel.');
  }
  await clearSession(from);
  return sendMessage(from, `Token *#${token.tokenNumber}* has been cancelled.`);
}
