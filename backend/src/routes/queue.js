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
router.post('/:clinicId/:doctorId/walk-in', asyncHandler(queue.addWalkIn));
router.post('/:clinicId/:doctorId/break', asyncHandler(queue.setBreak));
router.post('/:clinicId/:doctorId/available', asyncHandler(queue.endBreak));

for (const action of ['complete', 'hold', 'unhold', 'skip']) {
  router.patch(`/token/:tokenId/${action}`, asyncHandler(queue.moveToken(action)));
}
router.patch('/token/:tokenId/paid', asyncHandler(queue.markPaid));

export default router;
