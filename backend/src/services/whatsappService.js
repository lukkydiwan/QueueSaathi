import axios from 'axios';
import logger from '../utils/logger.js';

const API_URL = () => process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v23.0';
const BASE_URL = () => `${API_URL()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

const headers = () => ({
  Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
  'Content-Type': 'application/json',
});

export async function sendMessage(to, text) {
  if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) {
    logger.warn('WhatsApp is not configured, so a message was not sent');
    return;
  }
  try {
    await axios.post(BASE_URL(), {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text },
    }, { headers: headers(), timeout: 10_000 });
  } catch (err) {
    logger.error('WhatsApp send failed', { error: err.response?.data ?? err.message });
  }
}

export async function sendTokenConfirmation(to, { tokenNumber, doctorName, waitMins, position }) {
  const text =
    `✅ *Token Booked!*\n\n` +
    `🔢 Token No: *${tokenNumber}*\n` +
    `👨‍⚕️ Doctor: ${doctorName}\n` +
    `📍 Position in queue: ${position}\n` +
    `⏱ Estimated wait: ~${waitMins} mins\n\n` +
    `You will get a reminder when your turn is near.\nReply *STATUS* anytime to check your turn.`;
  await sendMessage(to, text);
}

export async function sendTurnAlert(to, { tokenNumber, ahead }) {
  const text =
    `🔔 *Your turn is coming up!*\n\n` +
    `Token No: *${tokenNumber}*\n` +
    `${ahead === 0 ? '🚨 You are NEXT!' : `${ahead} patient(s) ahead of you`}\n\n` +
    `Please be ready at the clinic.`;
  await sendMessage(to, text);
}

export async function sendBreakNotice(to, { doctorName, breakUntil }) {
  const text =
    `ℹ️ Dr. ${doctorName} is on a short break until ${breakUntil}.\n` +
    `Your token is still valid. Please wait.`;
  await sendMessage(to, text);
}
