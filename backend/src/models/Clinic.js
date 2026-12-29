import mongoose from 'mongoose';

const doctorSchema = new mongoose.Schema({
  name: { type: String, required: true },
  specialty: String,
  isAvailable: { type: Boolean, default: true },
  breakFrom: Date,
  breakUntil: Date,
});

const clinicSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    whatsappNumber: { type: String, required: true, unique: true }, // digits only; "demo-…" for demos
    address: String,
    doctors: [doctorSchema],
    settings: {
      avgConsultMinutes: { type: Number, default: 10 },
      maxDailyTokens: { type: Number, default: 100 }, // numbers given out per doctor per day
      openTime: { type: String, default: '09:00' }, // HH:mm in India; equal times mean always open
      closeTime: { type: String, default: '18:00' },
      consultationFee: { type: Number, default: 0 }, // 0 = no payment collection
      paymentMode: { type: String, enum: ['manual', 'razorpay'], default: 'manual' },
    },

    // Only set on public demo clinics.
    isDemo: { type: Boolean, default: false },
    demoDate: String, // the demo's queue day, so midnight does not empty it
    expiresAt: Date,
  },
  { timestamps: true }
);

// MongoDB deletes a document once its expiresAt has passed. Real clinics never have the field.
clinicSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('Clinic', clinicSchema);
