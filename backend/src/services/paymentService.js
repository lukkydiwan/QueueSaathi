import Razorpay from 'razorpay';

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

export function isConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}
