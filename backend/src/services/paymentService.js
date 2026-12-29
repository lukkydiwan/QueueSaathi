import Razorpay from 'razorpay';

let client = null;
function getClient() {
  client ??= new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  return client;
}

/** Whether to send this clinic's patients a payment link. */
export function usesRazorpay(clinic) {
  const { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!keyId || !secret) return false;
  // A demo may only ever use Razorpay's test mode, whatever keys the server has.
  return clinic.isDemo ? keyId.startsWith('rzp_test_') : clinic.settings.paymentMode === 'razorpay';
}

export function createPaymentLink({ token, patientPhone }) {
  return getClient().paymentLink.create({
    amount: token.amount * 100, // paise
    currency: 'INR',
    accept_partial: false,
    description: `Consultation fee, token ${token.tokenNumber}`,
    customer: { name: token.patientName, contact: `+${patientPhone}` },
    notify: { sms: false, email: false },
    reference_id: token.id,
  });
}
