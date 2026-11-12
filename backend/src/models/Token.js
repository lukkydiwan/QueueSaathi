import mongoose from 'mongoose';

const tokenSchema = new mongoose.Schema(
  {
    clinicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Clinic', required: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, required: true },
    tokenNumber: { type: Number, required: true },
    patientName: { type: String, required: true },
    patientPhone: { type: String, required: true },
    status: {
      type: String,
      enum: ['waiting', 'called', 'completed', 'skipped', 'cancelled', 'held'],
      default: 'waiting',
    },
    date: { type: String, required: true }, // YYYY-MM-DD
    estimatedTime: Date,
    calledAt: Date,
    completedAt: Date,
    paymentStatus: {
      type: String,
      enum: ['not_required', 'pending', 'paid'],
      default: 'not_required',
    },
    amount: { type: Number, default: 0 },
    paymentOrderId: String, // Razorpay payment link id, used to match webhook
  },
  { timestamps: true }
);

// Fast lookup: clinic + doctor + date + status is the hot query
tokenSchema.index({ clinicId: 1, doctorId: 1, date: 1, status: 1 });
tokenSchema.index({ patientPhone: 1, date: 1 });

export default mongoose.model('Token', tokenSchema);
