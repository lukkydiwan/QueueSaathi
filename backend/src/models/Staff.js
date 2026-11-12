import mongoose from 'mongoose';
import crypto from 'crypto';

const staffSchema = new mongoose.Schema(
  {
    clinicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Clinic', required: true },
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    role: { type: String, enum: ['admin', 'doctor', 'receptionist'], default: 'receptionist' },
    doctorId: mongoose.Schema.Types.ObjectId, // set if role === 'doctor'
    passwordHash: String,
    pin: String, // 4-digit PIN for quick dashboard login
  },
  { timestamps: true }
);

staffSchema.methods.setPin = function (pin) {
  this.pin = crypto.createHash('sha256').update(pin).digest('hex');
};

staffSchema.methods.verifyPin = function (pin) {
  return this.pin === crypto.createHash('sha256').update(pin).digest('hex');
};

export default mongoose.model('Staff', staffSchema);
