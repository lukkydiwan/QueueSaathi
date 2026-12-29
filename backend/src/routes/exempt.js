import { Router } from 'express';
import ExemptPatient from '../models/ExemptPatient.js';
import { checkClinic, requireReception, requireStaff } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errors.js';
import * as validate from '../utils/validate.js';

const router = Router();

router.use(requireStaff, requireReception);
router.param('clinicId', checkClinic);

router.get('/:clinicId', asyncHandler(async (req, res) => {
  res.json({ patients: await ExemptPatient.find({ clinicId: req.clinic._id }).lean() });
}));

router.post('/:clinicId', asyncHandler(async (req, res) => {
  const patientPhone = validate.phone(req.body.patientPhone);
  const reason = req.body.reason ? validate.text(req.body.reason, 'Reason', 200) : undefined;
  const entry = await ExemptPatient.findOneAndUpdate(
    { clinicId: req.clinic._id, patientPhone },
    { reason, addedBy: req.staff.staffId, expiresAt: req.clinic.expiresAt },
    { upsert: true, new: true }
  );
  res.json({ entry });
}));

router.delete('/:clinicId/:patientPhone', asyncHandler(async (req, res) => {
  await ExemptPatient.deleteOne({ clinicId: req.clinic._id, patientPhone: validate.phone(req.params.patientPhone) });
  res.json({ ok: true });
}));

export default router;
