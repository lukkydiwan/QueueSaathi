import Razorpay from 'razorpay';
import crypto from 'crypto';
import logger from '../utils/logger.js';

let razorpay = null;
function getClient() {
  if (!razorpay) {
    razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return razorpay;
}

export async function createPaymentLink({ amount, patientPhone, patientName, tokenId }) {
  const client = getClient();
  const link = await client.paymentLink.create({
    amount: amount * 100, // paise
    currency: 'INR',
    accept_partial: false,
    description: `Consultation fee — Token #${tokenId}`,
    customer: {
      name: patientName,
      contact: `+${patientPhone}`,
    },
    notify: { sms: false, email: false },
    reference_id: tokenId.toString(),
    callback_method: 'get',
  });
  return link; // { id, short_url, ... }
}

export function verifyWebhookSignature(rawBody, signature) {
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
  return expected === signature;
}

export function isConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}
