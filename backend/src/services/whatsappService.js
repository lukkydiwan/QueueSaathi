import axios from 'axios';
import logger from '../utils/logger.js';

const BASE_URL = () => `https://graph.facebook.com/v19.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

const TEST_MODE = process.env.WHATSAPP_TEST_MODE === 'true';

// In test mode messages are stored so the /test/chat endpoint can surface them
export const testOutbox = [];

const headers = () => ({
  Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
  'Content-Type': 'application/json',
});

export async function sendMessage(to, text) {
  if (TEST_MODE) {
    const msg = { to, text, at: new Date().toISOString() };
    testOutbox.push(msg);
    // Keep only last 50
    if (testOutbox.length > 50) testOutbox.shift();
    console.log(`\n📲 [WA → ${to}]\n${text}\n${'─'.repeat(40)}`);
    return;
  }
  try {
    logger.info('WA send', { to, url: BASE_URL() });
    const res = await axios.post(BASE_URL(), {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text },
    }, { headers: headers() });
    logger.info('WA send ok', { status: res.status });
  } catch (err) {
    logger.error('WhatsApp send failed', { to, error: err.response?.data ?? err.message });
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
