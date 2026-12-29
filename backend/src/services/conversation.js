// The patient's side of the product: one message in, replies out. The WhatsApp webhook and the
// public demo both call handleMessage. Only whatsappService.sendMessage knows the difference.
import Token from '../models/Token.js';
import { HttpError } from '../utils/httpError.js';
import logger from '../utils/logger.js';
import { cleanName, NAME_MAX } from '../utils/validate.js';
import { closedMessage, doctorTitle, isOnBreak, isOpen } from './clinicRules.js';
import { createPaymentLink, usesRazorpay } from './paymentService.js';
import { bookToken, getPatientTokens, moveToken } from './queueService.js';
import { clearSession, getSession, setSession } from './sessionService.js';
import { sendMessage } from './whatsappService.js';

const GREETINGS = ['BOOK', 'HI', 'HELLO', 'START'];
const YES = ['YES', 'Y'];
const NO = ['NO', 'N'];

export async function handleMessage({ clinic, from, text }) {
  const chat = {
    clinic,
    from,
    text: text.trim(),
    command: text.trim().toUpperCase(),
    reply: (message) => sendMessage(clinic, from, message),
    save: (session) => setSession(clinic._id, from, session),
    clear: () => clearSession(clinic._id, from),
  };
  const session = await getSession(clinic._id, from);

  if (chat.command === 'STATUS') return replyStatus(chat);
  if (chat.command === 'CANCEL') return cancel(chat, session);
  if (chat.command === 'BOOK' || (!session && GREETINGS.includes(chat.command))) return startBooking(chat);

  switch (session?.step) {
    case 'SELECT_DOCTOR': return selectDoctor(chat);
    case 'ASK_NAME': return takeName(chat, session);
    case 'CONFIRM': return confirm(chat, session);
    case 'SELECT_CANCEL': return selectCancel(chat, session);
    default: return chat.reply('Hi! 👋 Reply *BOOK* to book a token or *STATUS* to check your turn.');
  }
}

// ---------- Booking ----------

async function startBooking(chat) {
  const { clinic } = chat;
  if (!isOpen(clinic)) {
    await chat.clear();
    return chat.reply(closedMessage(clinic));
  }
  if (clinic.doctors.length === 0) return chat.reply('No doctors are available right now. Please try later.');
  if (clinic.doctors.length === 1) return askName(chat, clinic.doctors[0], `Welcome to *${clinic.name}*! 👋\n`);

  const list = clinic.doctors.map((doctor, index) => {
    const specialty = doctor.specialty ? ` (${doctor.specialty})` : '';
    return `${index + 1}. ${doctorTitle(doctor.name)}${specialty}${isOnBreak(doctor) ? ' – on a break' : ''}`;
  });
  await chat.save({ step: 'SELECT_DOCTOR' });
  return chat.reply(`Welcome to *${clinic.name}*! 👋\n\nChoose a doctor:\n${list.join('\n')}\n\nReply with the number.`);
}

function findDoctor(clinic, text) {
  if (/^\d+$/.test(text)) return clinic.doctors[Number(text) - 1];
  const wanted = doctorTitle(text).toLowerCase();
  return clinic.doctors.find((doctor) => doctorTitle(doctor.name).toLowerCase() === wanted);
}

async function selectDoctor(chat) {
  const doctor = findDoctor(chat.clinic, chat.text);
  if (!doctor) return chat.reply(`Please reply with a number from 1 to ${chat.clinic.doctors.length}.`);
  return askName(chat, doctor, `You chose *${doctorTitle(doctor.name)}*.\n`);
}

async function askName(chat, doctor, intro) {
  const doctorId = String(doctor._id);
  const already = (await getPatientTokens(chat.clinic, chat.from)).find((token) => token.doctorId === doctorId);
  if (already) {
    await chat.clear();
    return chat.reply(`You already have a token today.\n\n${describe(already)}`);
  }
  await chat.save({ step: 'ASK_NAME', doctorId, doctorName: doctorTitle(doctor.name) });
  return chat.reply(`${intro}Please type the patient’s *full name*.`);
}

async function takeName(chat, session) {
  const patientName = cleanName(chat.text);
  if (!patientName) return chat.reply(`Please type a name with 2 to ${NAME_MAX} characters.`);
  await chat.save({ ...session, step: 'CONFIRM', patientName });
  return chat.reply(
    `Book a token for *${patientName}* with *${session.doctorName}*?\n\nReply *YES* to confirm or *NO* to stop.`
  );
}

async function confirm(chat, session) {
  if (NO.includes(chat.command)) {
    await chat.clear();
    return chat.reply('Booking stopped. Reply *BOOK* to start again.');
  }
  if (!YES.includes(chat.command)) return chat.reply('Please reply *YES* to confirm or *NO* to stop.');

  let booking;
  try {
    booking = await bookToken({
      clinic: chat.clinic,
      doctorId: session.doctorId,
      patientName: session.patientName,
      patientPhone: chat.from,
      source: 'whatsapp',
    });
  } catch (err) {
    if (!(err instanceof HttpError) || err.status >= 500) throw err;
    await chat.clear(); // closed, or no tokens left today
    return chat.reply(err.message);
  }
  await chat.clear();

  const token = { ...booking.token, doctorName: session.doctorName };
  if (booking.existing) return chat.reply(`You already have a token today.\n\n${describe(token)}`);
  return chat.reply(
    `✅ *Token booked!*\n\n${describe(token)}\n\n${await paymentLine(chat, token)}` +
      'We’ll message you when your turn is near. Reply *STATUS* anytime.'
  );
}

async function paymentLine({ clinic, from }, token) {
  if (token.paymentStatus !== 'pending') return '';
  if (usesRazorpay(clinic)) {
    try {
      const link = await createPaymentLink({ token, patientPhone: from });
      await Token.updateOne({ _id: token.id, clinicId: clinic._id }, { paymentOrderId: link.id });
      return `💳 Pay ₹${token.amount} here:\n${link.short_url}\n\n`;
    } catch (err) {
      logger.error('Razorpay link creation failed', { error: err.message ?? err.error?.description });
    }
  }
  if (clinic.isDemo) return `💳 The fee is ₹${token.amount}. Use the simulated payment button below.\n\n`;
  return `💵 Please pay ₹${token.amount} at reception (cash or UPI).\n\n`;
}

// ---------- Status and cancelling ----------

function describe(token) {
  const lines = [`🔢 Token no: *${token.tokenNumber}*`, `🩺 Doctor: ${token.doctorName}`];
  if (token.status === 'called') lines.push('🔔 *It’s your turn now!* Please go to the doctor.');
  else if (token.status === 'held') lines.push('⏸ Your token is on hold. Please speak to reception.');
  else if (token.ahead === 0) lines.push('📍 You are next.');
  else lines.push(`📍 Patients ahead: ${token.ahead}`, `⏱ Estimated wait: about ${token.waitMins} min`);
  return lines.join('\n');
}

async function replyStatus(chat) {
  const tokens = await getPatientTokens(chat.clinic, chat.from);
  if (tokens.length === 0) return chat.reply('You have no active token today. Reply *BOOK* to book one.');
  return chat.reply(`📋 *Your token*\n\n${tokens.map(describe).join('\n\n')}`);
}

async function cancel(chat, session) {
  if (session) {
    await chat.clear();
    return chat.reply('Okay, stopped. Reply *BOOK* to start again.');
  }
  const tokens = await getPatientTokens(chat.clinic, chat.from);
  const cancellable = tokens.filter((token) => token.status !== 'called');
  if (cancellable.length === 0) {
    return chat.reply(tokens.length > 0
      ? 'The doctor has already called you, so this token can’t be cancelled here. Please speak to reception.'
      : 'You have no active token to cancel.');
  }
  if (cancellable.length === 1) return cancelToken(chat, cancellable[0]);

  await chat.save({ step: 'SELECT_CANCEL', tokens: cancellable.map(({ id, tokenNumber, doctorName }) => ({ id, tokenNumber, doctorName })) });
  const list = cancellable.map((token, index) => `${index + 1}. Token ${token.tokenNumber}, ${token.doctorName}`);
  return chat.reply(`Which token do you want to cancel?\n${list.join('\n')}\n\nReply with the number.`);
}

async function selectCancel(chat, session) {
  const token = /^\d+$/.test(chat.text) ? session.tokens[Number(chat.text) - 1] : undefined;
  if (!token) return chat.reply(`Please reply with a number from 1 to ${session.tokens.length}.`);
  await chat.clear();
  return cancelToken(chat, token);
}

async function cancelToken(chat, token) {
  try {
    await moveToken({ _id: token.id, clinicId: chat.clinic._id, patientPhone: chat.from }, 'cancel');
  } catch (err) {
    if (err.code !== 'INVALID_MOVE') throw err;
    return chat.reply(`${err.message}, so it can’t be cancelled.`);
  }
  return chat.reply(`Token *${token.tokenNumber}* with ${token.doctorName} has been cancelled.`);
}

// ---------- Quick replies ----------

const option = (label, value = label) => ({ label, value });

/** Buttons that fit the current step. */
export function quickReplies({ clinic, session, tokens }) {
  switch (session?.step) {
    case 'SELECT_DOCTOR': return clinic.doctors.map((doctor) => option(doctorTitle(doctor.name)));
    case 'ASK_NAME': return [option('Asha Verma')];
    case 'CONFIRM': return [option('Yes'), option('No')];
    case 'SELECT_CANCEL': return session.tokens.map((token, index) => option(`Token ${token.tokenNumber}`, String(index + 1)));
    default: break;
  }
  if (tokens.length === 0) return [option('Book'), option('Status')];
  return tokens.every((token) => token.status === 'called') ? [option('Status')] : [option('Status'), option('Cancel')];
}
