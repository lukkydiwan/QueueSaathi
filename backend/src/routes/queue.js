import { Router } from 'express';
import * as queueController from '../controllers/queueController.js';
import { requireAuth, requireClinic } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errors.js';

const router = Router();

// Attach io to req
router.use((req, res, next) => {
  req.io = req.app.get('io');
  next();
});

router.get('/:clinicId/all/queues', requireAuth, requireClinic, asyncHandler(queueController.getAllQueues));
router.get('/:clinicId/:doctorId', requireAuth, requireClinic, asyncHandler(queueController.getQueue));
router.post('/:clinicId/:doctorId/next', requireAuth, requireClinic, asyncHandler(queueController.callNext));
router.patch('/token/:tokenId/complete', requireAuth, asyncHandler(queueController.completeToken));
router.patch('/token/:tokenId/skip', requireAuth, asyncHandler(queueController.skipToken));
router.patch('/token/:tokenId/hold', requireAuth, asyncHandler(queueController.holdToken));
router.patch('/token/:tokenId/unhold', requireAuth, asyncHandler(queueController.unholdToken));
router.patch('/token/:tokenId/paid', requireAuth, asyncHandler(queueController.markPaid));
router.post('/:clinicId/:doctorId/break', requireAuth, requireClinic, asyncHandler(queueController.setBreak));
router.post('/:clinicId/:doctorId/available', requireAuth, requireClinic, asyncHandler(queueController.endBreak));

export default router;
