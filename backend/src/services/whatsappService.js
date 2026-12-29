import axios from 'axios';
import logger from '../utils/logger.js';
import { appendToChat } from './chatLog.js';
import { chatChanged } from './events.js';

const apiUrl = () => process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v23.0';

/** Sends one text to a patient. A failed send is logged and never undoes the booking behind it. */
export async function sendMessage(clinic, to, text) {
  if (!to) return; // walk-in without a phone number

  // A demo's replies go to that visitor's own chat. This is the only step that is simulated.
  if (clinic.isDemo) {
    await appendToChat(clinic._id, to, { from: 'clinic', text });
    await chatChanged(clinic._id, to);
    return;
  }

  const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: phoneNumberId } = process.env;
  if (!token || !phoneNumberId) {
    logger.warn('WhatsApp is not configured, so a message was not sent');
    return;
  }
  try {
    await axios.post(
      `${apiUrl()}/${phoneNumberId}/messages`,
      { messaging_product: 'whatsapp', to, type: 'text', text: { body: text } },
      { headers: { Authorization: `Bearer ${token}` }, timeout: 10_000 }
    );
  } catch (err) {
    logger.error('WhatsApp send failed', { error: err.response?.data?.error?.message ?? err.message });
  }
}
