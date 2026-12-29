import mongoose from 'mongoose';

export const ACTIVE_STATUSES = ['waiting', 'called', 'held'];

const tokenSchema = new mongoose.Schema(
  {
    clinicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Clinic', required: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, required: true },
    tokenNumber: { type: Number, required: true },
    patientName: { type: String, required: true },
    patientPhone: String, // optional for walk-ins
    source: { type: String, enum: ['whatsapp', 'walk-in'], required: true },
    status: {
      type: String,
      enum: ['waiting', 'called', 'completed', 'skipped', 'cancelled', 'held'],
      default: 'waiting',
    },
    date: { type: String, required: true }, // YYYY-MM-DD in India
    calledAt: Date,
    completedAt: Date,
    paymentStatus: {
      type: String,
      enum: ['not_required', 'pending', 'paid'],
      default: 'not_required',
    },
    amount: { type: Number, default: 0 },
    paymentOrderId: String, // Razorpay payment link id, used to match the webhook
    expiresAt: Date,
  },
  { timestamps: true }
);

// Fast lookup: clinic + doctor + date + status is the hot query
tokenSchema.index({ clinicId: 1, doctorId: 1, date: 1, status: 1 });

// Demo data only: MongoDB deletes it after expiresAt. Real records never have the field.
tokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// The database, not application code, has the final say on these three rules. Two functions can
// both check and both pass, but only one of them can write.
// `source` is missing on tokens created before these rules, which keeps old duplicates from
// blocking the index build.
const created = { source: { $exists: true } };
tokenSchema.index(
  { clinicId: 1, doctorId: 1, date: 1, tokenNumber: 1 },
  { name: 'one_token_per_number', unique: true, partialFilterExpression: created }
);
tokenSchema.index(
  { clinicId: 1, doctorId: 1, date: 1 },
  { name: 'one_called_patient', unique: true, partialFilterExpression: { ...created, status: 'called' } }
);
tokenSchema.index(
  { clinicId: 1, patientPhone: 1, doctorId: 1, date: 1 },
  {
    name: 'one_active_token_per_patient',
    unique: true,
    partialFilterExpression: { ...created, patientPhone: { $exists: true }, status: { $in: ACTIVE_STATUSES } },
  }
);

export default mongoose.model('Token', tokenSchema);
