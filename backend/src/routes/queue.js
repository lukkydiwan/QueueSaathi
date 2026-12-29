import { Router } from 'express';
import * as queue from '../controllers/queueController.js';
import { checkClinic, checkDoctor, requireReception, requireStaff } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errors.js';

const router = Router();

router.use(requireStaff);
router.param('clinicId', checkClinic);
router.param('doctorId', checkDoctor);

router.get('/:clinicId/all/queues', requireReception, asyncHandler(queue.getAllQueues));
router.get('/:clinicId/:doctorId', asyncHandler(queue.getQueue));
router.post('/:clinicId/:doctorId/next', asyncHandler(queue.callNext));
router.post('/:clinicId/:doctorId/break', asyncHandler(queue.setBreak));
router.post('/:clinicId/:doctorId/available', asyncHandler(queue.endBreak));

router.patch('/token/:tokenId/complete', asyncHandler(queue.completeToken));
router.patch('/token/:tokenId/skip', asyncHandler(queue.skipToken));
router.patch('/token/:tokenId/hold', asyncHandler(queue.holdToken));
router.patch('/token/:tokenId/unhold', asyncHandler(queue.unholdToken));
router.patch('/token/:tokenId/paid', asyncHandler(queue.markPaid));

export default router;
