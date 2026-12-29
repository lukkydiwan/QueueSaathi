import 'dotenv/config';
import '../config/localDns.js';
import mongoose from 'mongoose';
import Clinic from '../models/Clinic.js';
import Staff from '../models/Staff.js';
import { hashPin } from './pin.js';

async function seed() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB');

  // Clean existing seed data
  await Clinic.deleteMany({ name: 'Demo Clinic' });
  await Staff.deleteMany({ phone: { $in: ['919000000001', '919000000002', '919000000003'] } });

  // Create clinic
  const clinic = await Clinic.create({
    name: 'Demo Clinic',
    whatsappNumber: process.env.TEST_CLINIC_WHATSAPP ?? '919999999999',
    address: '123 MG Road, Delhi',
    doctors: [
      { name: 'Dr. Sharma', specialty: 'General Physician', isAvailable: true },
      { name: 'Dr. Priya', specialty: 'Pediatrics', isAvailable: true },
    ],
    settings: {
      avgConsultMinutes: 10,
      maxDailyTokens: 100,
      openTime: '00:00', // equal times: always open, so you can try it at any hour
      closeTime: '00:00',
      consultationFee: 200,
      paymentMode: 'manual', // change to 'razorpay' to test auto payment links
    },
  });

  console.log(`\nClinic created: ${clinic.name} (${clinic._id})`);
  clinic.doctors.forEach((d) => console.log(`  Doctor: ${d.name} — ID: ${d._id}`));

  // Create staff accounts
  const accounts = [
    { name: 'Admin User', phone: '919000000001', role: 'admin', pin: '1111', doctorId: null },
    { name: 'Dr. Sharma', phone: '919000000002', role: 'doctor', pin: '2222', doctorId: clinic.doctors[0]._id },
    { name: 'Dr. Priya', phone: '919000000003', role: 'doctor', pin: '3333', doctorId: clinic.doctors[1]._id },
  ];

  for (const acc of accounts) {
    const staff = new Staff({
      clinicId: clinic._id,
      name: acc.name,
      phone: acc.phone,
      role: acc.role,
      doctorId: acc.doctorId,
    });
    staff.pin = await hashPin(acc.pin);
    await staff.save();
    console.log(`\nStaff: ${acc.name}`);
    console.log(`  Phone: ${acc.phone}  PIN: ${acc.pin}  Role: ${acc.role}`);
  }

  console.log('\n--- TEST LOGINS ---');
  console.log('Admin  → phone: 919000000001  pin: 1111');
  console.log('Dr. Sharma → phone: 919000000002  pin: 2222');
  console.log('Dr. Priya  → phone: 919000000003  pin: 3333');

  console.log('\n--- SIMULATE PATIENT BOOKING ---');
  console.log(`Clinic WhatsApp number: ${clinic.whatsappNumber}`);
  console.log(`Clinic ID: ${clinic._id}`);

  await mongoose.disconnect();
  console.log('\nDone.');
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
