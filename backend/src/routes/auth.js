import { Router } from 'express';
import jwt from 'jsonwebtoken';
import Staff from '../models/Staff.js';
import Clinic from '../models/Clinic.js';
import { asyncHandler } from '../middleware/errors.js';

const router = Router();

router.post('/login', asyncHandler(async (req, res) => {
  const { phone, pin } = req.body;
  const staff = await Staff.findOne({ phone });
  if (!staff || !staff.verifyPin(pin)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const clinic = await Clinic.findById(staff.clinicId).lean();
  const token = jwt.sign(
    { staffId: staff._id, clinicId: staff.clinicId, role: staff.role, doctorId: staff.doctorId },
    process.env.JWT_SECRET,
    { expiresIn: '12h' }
  );

  res.json({
    token,
    name: staff.name,
    role: staff.role,
    clinicId: staff.clinicId.toString(),
    clinicName: clinic?.name,
    doctorId: staff.doctorId?.toString(),
  });
}));

export default router;
