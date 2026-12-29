import mongoose from 'mongoose';

const staffSchema = new mongoose.Schema(
  {
    clinicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Clinic', required: true },
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    role: { type: String, enum: ['admin', 'doctor', 'receptionist'], default: 'receptionist' },
    doctorId: mongoose.Schema.Types.ObjectId, // set if role === 'doctor'
    pin: String, // salted scrypt hash of a 4-digit PIN, see utils/pin.js
  },
  { timestamps: true }
);

export default mongoose.model('Staff', staffSchema);
