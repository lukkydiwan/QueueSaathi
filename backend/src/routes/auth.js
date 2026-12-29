import { Router } from 'express';
import Clinic from '../models/Clinic.js';
import Staff from '../models/Staff.js';
import { asyncHandler } from '../middleware/errors.js';
import { clearAttempts, countAttempt, rateLimit } from '../middleware/rateLimit.js';
import { HttpError } from '../utils/httpError.js';
import { hashPin, verifyNothing, verifyPin } from '../utils/pin.js';
import { signStaffToken } from '../utils/tokens.js';
import * as validate from '../utils/validate.js';

const router = Router();

const WINDOW_SEC = 15 * 60;
const message = 'Too many login attempts. Please wait 15 minutes and try again.';

router.post(
  '/login',
  rateLimit({ name: 'login-ip', max: 30, windowSec: WINDOW_SEC, message }),
  asyncHandler(async (req, res) => {
    const phone = validate.phone(req.body.phone);
    const pin = validate.pin(req.body.pin);
    // A 4-digit PIN has only 10,000 values, so attempts per account matter more than hashing.
    await countAttempt({ name: 'login-phone', key: phone, max: 5, windowSec: WINDOW_SEC, message });

    const staff = await Staff.findOne({ phone });
    const { valid, needsRehash } = staff?.pin ? await verifyPin(pin, staff.pin) : await verifyNothing(pin);
    const clinic = staff && valid ? await Clinic.findById(staff.clinicId).lean() : null;
    if (!clinic) throw new HttpError(401, 'Invalid phone number or PIN', 'INVALID_LOGIN');

    if (needsRehash) {
      staff.pin = await hashPin(pin);
      await staff.save();
    }
    await clearAttempts('login-phone', phone);

    const doctorId = staff.doctorId?.toString();
    res.json({
      token: signStaffToken({ staffId: staff.id, clinicId: clinic._id.toString(), role: staff.role, doctorId }),
      name: staff.name,
      role: staff.role,
      clinicId: clinic._id.toString(),
      clinicName: clinic.name,
      doctorId,
    });
  })
);

export default router;
