import axios from 'axios';
import logger from '../utils/logger.js';

const apiUrl = () => process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v23.0';

/** Sends one text to a patient. A failed send is logged and never undoes the booking behind it. */
export async function sendMessage(clinic, to, text) {
  if (!to) return; // walk-in without a phone number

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
