import Clinic from '../models/Clinic.js';
import { HttpError } from '../utils/httpError.js';
import { bearerToken, verifyStaffToken } from '../utils/tokens.js';
import { objectId } from '../utils/validate.js';
import { asyncHandler } from './errors.js';

/** Sets req.staff and req.clinic. Both come from the signed token, never from the request. */
export const requireStaff = asyncHandler(async (req, res, next) => {
  const staff = verifyStaffToken(bearerToken(req));
  const clinic = staff && (await Clinic.findById(staff.clinicId).lean());
  if (!clinic) throw new HttpError(401, 'Please log in again', 'UNAUTHORIZED');
  req.staff = staff;
  req.clinic = clinic;
  next();
});

/** Reception and admin work across every doctor. A doctor only sees their own queue. */
export function requireReception(req, res, next) {
  if (req.staff.role === 'doctor') throw new HttpError(403, 'Only reception can do this', 'FORBIDDEN');
  next();
}

/** router.param handler: the clinic in the URL must be the clinic in the token. */
export function checkClinic(req, res, next, clinicId) {
  if (clinicId !== String(req.clinic._id)) throw new HttpError(403, 'Forbidden', 'FORBIDDEN');
  next();
}

/** router.param handler: sets req.doctor when this staff member may manage that queue. */
export function checkDoctor(req, res, next, doctorId) {
  objectId(doctorId, 'doctor');
  if (req.staff.role === 'doctor' && req.staff.doctorId !== doctorId) {
    throw new HttpError(403, 'This is another doctor’s queue', 'FORBIDDEN');
  }
  req.doctor = req.clinic.doctors.find((doctor) => String(doctor._id) === doctorId);
  if (!req.doctor) throw new HttpError(404, 'Doctor not found', 'NOT_FOUND');
  next();
}

/** The filter every token query must include, so an id from another clinic matches nothing. */
export function tokenScope(req) {
  const scope = { _id: objectId(req.params.tokenId, 'token'), clinicId: req.clinic._id };
  if (req.staff.role === 'doctor') scope.doctorId = req.staff.doctorId;
  return scope;
}
