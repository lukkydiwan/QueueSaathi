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
    whatsappNumber: { type: String, required: true, unique: true },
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
  },
  { timestamps: true }
);

export default mongoose.model('Clinic', clinicSchema);
