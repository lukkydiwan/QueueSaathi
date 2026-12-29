import { Router } from 'express';
import { verifyWebhook, handleIncoming } from '../controllers/webhookController.js';
import { asyncHandler } from '../middleware/errors.js';

const router = Router();

router.get('/', verifyWebhook);
router.post('/', asyncHandler(handleIncoming));

export default router;
