import { Router } from 'express';
import Clinic from '../models/Clinic.js';
import Token from '../models/Token.js';
import { asyncHandler } from '../middleware/errors.js';
import { markPaid } from '../services/queueService.js';
import { sendMessage } from '../services/whatsappService.js';
import { HttpError } from '../utils/httpError.js';
import { isValidHmac } from '../utils/signature.js';

const router = Router();

// server.js leaves req.body as the raw bytes, which is what the signature covers.
router.post('/', asyncHandler(async (req, res) => {
  if (!isValidHmac(req.body, req.get('x-razorpay-signature'), process.env.RAZORPAY_WEBHOOK_SECRET)) {
    throw new HttpError(400, 'Invalid signature', 'INVALID_SIGNATURE');
  }

  // A failure below returns 500 through the error handler, so Razorpay tries again.
  const payload = JSON.parse(req.body.toString());
  const link = payload.payload?.payment_link?.entity;
  if (payload.event !== 'payment_link.paid' || !link?.id) return res.sendStatus(200);

  // Only a link this app created matches a token.
  const token = await Token.findOne({ paymentOrderId: link.id }).lean();
  if (token) {
    const { changed } = await markPaid({ _id: token._id });
    if (changed) {
      const clinic = await Clinic.findById(token.clinicId).lean();
      await sendMessage(clinic, token.patientPhone, `✅ Payment received! Token *${token.tokenNumber}* is confirmed.`);
    }
  }
  return res.sendStatus(200);
}));

export default router;
