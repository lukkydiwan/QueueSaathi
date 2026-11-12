import { Router } from 'express';
import * as queueController from '../controllers/queueController.js';
import { requireAuth, requireClinic } from '../middleware/auth.js';

const router = Router();

// Attach io to req
router.use((req, res, next) => {
  req.io = req.app.get('io');
  next();
});

router.get('/:clinicId/all/queues', requireAuth, requireClinic, queueController.getAllQueues);
router.get('/:clinicId/:doctorId', requireAuth, requireClinic, queueController.getQueue);
router.post('/:clinicId/:doctorId/next', requireAuth, requireClinic, queueController.callNext);
router.patch('/token/:tokenId/complete', requireAuth, queueController.completeToken);
router.patch('/token/:tokenId/skip', requireAuth, queueController.skipToken);
router.patch('/token/:tokenId/hold', requireAuth, queueController.holdToken);
router.patch('/token/:tokenId/unhold', requireAuth, queueController.unholdToken);
router.patch('/token/:tokenId/paid', requireAuth, queueController.markPaid);
router.post('/:clinicId/:doctorId/break', requireAuth, requireClinic, queueController.setBreak);
router.post('/:clinicId/:doctorId/available', requireAuth, requireClinic, queueController.endBreak);

export default router;
