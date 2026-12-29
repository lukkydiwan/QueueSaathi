import { Router } from 'express';
import ExemptPatient from '../models/ExemptPatient.js';
import { requireAuth, requireClinic } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errors.js';

const router = Router();

router.get('/:clinicId', requireAuth, requireClinic, asyncHandler(async (req, res) => {
  const list = await ExemptPatient.find({ clinicId: req.params.clinicId }).lean();
  res.json({ patients: list });
}));

router.post('/:clinicId', requireAuth, requireClinic, asyncHandler(async (req, res) => {
  const { patientPhone, reason } = req.body;
  if (!patientPhone) return res.status(400).json({ error: 'patientPhone required' });

  const entry = await ExemptPatient.findOneAndUpdate(
    { clinicId: req.params.clinicId, patientPhone },
    { reason, addedBy: req.staff.staffId },
    { upsert: true, new: true }
  );
  res.json({ entry });
}));

router.delete('/:clinicId/:patientPhone', requireAuth, requireClinic, asyncHandler(async (req, res) => {
  await ExemptPatient.deleteOne({ clinicId: req.params.clinicId, patientPhone: req.params.patientPhone });
  res.json({ ok: true });
}));

export default router;
