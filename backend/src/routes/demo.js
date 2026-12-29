// The public demo. Every route below requireVisitor works on the clinic named in the visitor's
// signed token, and only if that clinic is a demo.
import { Router } from 'express';
import Clinic from '../models/Clinic.js';
import { asyncHandler } from '../middleware/errors.js';
import { rateLimit } from '../middleware/rateLimit.js';
import * as demo from '../services/demoService.js';
import { HttpError } from '../utils/httpError.js';
import { bearerToken, verifyDemoToken } from '../utils/tokens.js';
import * as validate from '../utils/validate.js';

const router = Router();

const limitCreation = rateLimit({
  name: 'demo-create',
  max: 40, // an office or campus often shares one address
  windowSec: 60 * 60,
  message: 'Too many demos were started from this network. Please try again in an hour.',
});

const requireVisitor = asyncHandler(async (req, res, next) => {
  const visitor = verifyDemoToken(bearerToken(req));
  const clinic = visitor && (await Clinic.findOne({ _id: visitor.clinicId, isDemo: true }).lean());
  if (!clinic) throw new HttpError(410, 'This demo has ended. Start a new one.', 'DEMO_ENDED');
  req.clinic = clinic;
  req.phone = visitor.phone;
  next();
});

router.post('/', limitCreation, asyncHandler(async (req, res) => {
  res.status(201).json(await demo.createDemo());
}));

router.post('/reset', limitCreation, requireVisitor, asyncHandler(async (req, res) => {
  const fresh = await demo.createDemo();
  await demo.deleteDemo(req.clinic._id, req.phone);
  res.status(201).json(fresh);
}));

router.get('/chat', requireVisitor, asyncHandler(async (req, res) => {
  res.json(await demo.getChat(req.clinic, req.phone));
}));

router.post('/chat', requireVisitor, asyncHandler(async (req, res) => {
  await demo.receiveMessage(req.clinic, req.phone, validate.text(req.body.text, 'Message', 500));
  res.json({ ok: true });
}));

router.post('/pay', requireVisitor, asyncHandler(async (req, res) => {
  await demo.simulatePayment(req.clinic, req.phone);
  res.json({ ok: true });
}));

export default router;
