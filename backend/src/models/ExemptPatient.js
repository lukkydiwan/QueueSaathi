import mongoose from 'mongoose';

// Patients staff has manually marked as exempt from the per-visit fee
// (e.g. monthly package, corporate tie-up). Never set by patient self-report.
const exemptPatientSchema = new mongoose.Schema(
  {
    clinicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Clinic', required: true },
    patientPhone: { type: String, required: true },
    reason: String,
    addedBy: String, // staff name/phone
  },
  { timestamps: true }
);

exemptPatientSchema.index({ clinicId: 1, patientPhone: 1 }, { unique: true });

export default mongoose.model('ExemptPatient', exemptPatientSchema);
