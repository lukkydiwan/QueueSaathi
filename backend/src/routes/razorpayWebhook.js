import { Router } from 'express';
import Token from '../models/Token.js';
import { verifyWebhookSignature } from '../services/paymentService.js';
import { sendMessage } from '../services/whatsappService.js';
import logger from '../utils/logger.js';

const router = Router();

// Razorpay sends the raw body — needs express.raw() before json parsing
router.post('/', async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const rawBody = req.body; // Buffer, set up via express.raw() in index.js

  if (!verifyWebhookSignature(rawBody, signature)) {
    return res.sendStatus(400);
  }

  res.sendStatus(200); // ack immediately

  try {
    const payload = JSON.parse(rawBody.toString());
    if (payload.event !== 'payment_link.paid') return;

    const referenceId = payload.payload?.payment_link?.entity?.reference_id;
    if (!referenceId) return;

    const token = await Token.findByIdAndUpdate(
      referenceId,
      { paymentStatus: 'paid' },
      { new: true }
    );

    if (token) {
      const io = req.app.get('io');
      io.to(`clinic:${token.clinicId}:doctor:${token.doctorId}`).emit('token:payment_updated', token);
      sendMessage(token.patientPhone, `✅ Payment received! Token *#${token.tokenNumber}* is confirmed.`);
    }
  } catch (err) {
    logger.error('Razorpay webhook processing error', { error: err.message });
  }
});

export default router;
