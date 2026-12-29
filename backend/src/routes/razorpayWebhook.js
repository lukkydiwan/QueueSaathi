import { Router } from 'express';
import Token from '../models/Token.js';
import { verifyWebhookSignature } from '../services/paymentService.js';
import { sendMessage } from '../services/whatsappService.js';
import { asyncHandler } from '../middleware/errors.js';
import redis from '../config/redis.js';

const router = Router();

// Razorpay sends the raw body — needs express.raw() before json parsing
router.post('/', asyncHandler(async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const rawBody = req.body; // Buffer, set up via express.raw() in server.js

  if (!verifyWebhookSignature(rawBody, signature)) {
    return res.sendStatus(400);
  }

  // A failure returns 500 through the error handler, so Razorpay tries again.
  const payload = JSON.parse(rawBody.toString());
  if (payload.event !== 'payment_link.paid') return res.sendStatus(200);

  const referenceId = payload.payload?.payment_link?.entity?.reference_id;
  if (!referenceId) return res.sendStatus(200);

  const token = await Token.findByIdAndUpdate(
    referenceId,
    { paymentStatus: 'paid' },
    { new: true }
  );

  if (token) {
    const io = req.app.get('io');
    io.to(`clinic:${token.clinicId}:doctor:${token.doctorId}`).emit('token:payment_updated', token);
    await redis.flush();
    await sendMessage(token.patientPhone, `✅ Payment received! Token *#${token.tokenNumber}* is confirmed.`);
  }
  return res.sendStatus(200);
}));

export default router;
