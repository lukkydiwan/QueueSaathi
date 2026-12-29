import { Router } from 'express';
import Token from '../models/Token.js';
import redis from '../config/redis.js';
import { asyncHandler } from '../middleware/errors.js';
import { sendMessage } from '../services/whatsappService.js';
import { doctorRoom, receptionRoom } from '../socket/rooms.js';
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

  // Only a link this app created matches a token. Requiring `pending` makes a repeat harmless.
  const token = await Token.findOneAndUpdate(
    { paymentOrderId: link.id, paymentStatus: 'pending' },
    { paymentStatus: 'paid' },
    { new: true }
  );
  if (token) {
    req.app.get('io')
      .to([doctorRoom(token.clinicId, token.doctorId), receptionRoom(token.clinicId)])
      .emit('token:payment_updated');
    await redis.flush();
    await sendMessage(token.patientPhone, `✅ Payment received! Token *#${token.tokenNumber}* is confirmed.`);
  }
  return res.sendStatus(200);
}));

export default router;
