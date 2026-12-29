import mongoose from 'mongoose';
import Clinic from '../models/Clinic.js';
import ExemptPatient from '../models/ExemptPatient.js';
import Token from '../models/Token.js';
import { todayInIndia } from '../utils/time.js';
import { signDemoToken, signStaffToken } from '../utils/tokens.js';
import { appendToChat, deleteChat, readChat } from './chatLog.js';
import { doctorTitle } from './clinicRules.js';
import { handleMessage, quickReplies } from './conversation.js';
import { chatChanged } from './events.js';
import { usesRazorpay } from './paymentService.js';
import { getPatientTokens, markPaid } from './queueService.js';
import { clearSession, getSession } from './sessionService.js';
import { sendMessage } from './whatsappService.js';

const LIFETIME_MS = 24 * 60 * 60 * 1000;
const FEE = 200;
// Indian mobile numbers never start with 0 after 91, so these cannot belong to anyone.
const VISITOR_PHONE = '910000000001';

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000);

/** Fictional patients, in the states a visitor should see. `doctor` is an index. */
const samplePatients = () => [
  {
    doctor: 0, tokenNumber: 1, patientName: 'Kavita Joshi', patientPhone: '910000000011', source: 'whatsapp',
    status: 'completed', paymentStatus: 'paid', calledAt: minutesAgo(16), completedAt: minutesAgo(5),
  },
  {
    doctor: 0, tokenNumber: 2, patientName: 'Ramesh Gupta', patientPhone: '910000000012', source: 'walk-in',
    status: 'called', paymentStatus: 'paid', calledAt: minutesAgo(4),
  },
  { doctor: 0, tokenNumber: 3, patientName: 'Meera Nair', patientPhone: '910000000013', source: 'whatsapp', status: 'waiting', paymentStatus: 'pending' },
  { doctor: 0, tokenNumber: 4, patientName: 'Sunita Rao', source: 'walk-in', status: 'held', paymentStatus: 'pending' },
  { doctor: 1, tokenNumber: 1, patientName: 'Arjun Mehta', patientPhone: '910000000014', source: 'whatsapp', status: 'waiting', paymentStatus: 'paid' },
];

/** Creates a private clinic for one visitor and signs them in to both sides of it. */
export async function createDemo() {
  const _id = new mongoose.Types.ObjectId();
  const expiresAt = new Date(Date.now() + LIFETIME_MS);
  const date = todayInIndia();
  const clinic = await Clinic.create({
    _id,
    name: 'Sunrise Demo Clinic',
    whatsappNumber: `demo-${_id}`, // never matches a real number, so real messages cannot reach it
    doctors: [
      { name: 'Dr. Sharma', specialty: 'General physician' },
      { name: 'Dr. Priya', specialty: 'Children’s doctor' },
    ],
    settings: { consultationFee: FEE },
    isDemo: true,
    demoDate: date,
    expiresAt,
  });
  await Token.insertMany(samplePatients().map(({ doctor, ...patient }) => ({
    ...patient, clinicId: _id, doctorId: clinic.doctors[doctor]._id, date, amount: FEE, expiresAt,
  })));

  const clinicId = String(_id);
  return {
    clinicId,
    clinicName: clinic.name,
    visitorToken: signDemoToken({ clinicId, phone: VISITOR_PHONE }),
    staffToken: signStaffToken({ staffId: 'demo', clinicId, role: 'admin' }, '24h'),
  };
}

/** Deletes a demo at once. The isDemo filter comes first, so a real clinic can never match. */
export async function deleteDemo(clinicId, phone) {
  const { deletedCount } = await Clinic.deleteOne({ _id: clinicId, isDemo: true });
  if (deletedCount === 0) return;
  await Promise.all([
    Token.deleteMany({ clinicId }),
    ExemptPatient.deleteMany({ clinicId }),
    deleteChat(clinicId, phone),
    clearSession(clinicId, phone),
  ]);
}

/** Everything the chat side shows. */
export async function getChat(clinic, phone) {
  const [messages, session, tokens, latest] = await Promise.all([
    readChat(clinic._id, phone),
    getSession(clinic._id, phone),
    getPatientTokens(clinic, phone),
    Token.findOne({ clinicId: clinic._id, patientPhone: phone }).sort({ createdAt: -1 }).lean(),
  ]);
  const active = tokens.find((token) => token.id === String(latest?._id));
  const unpaid = tokens.find((token) => token.paymentStatus === 'pending');
  return {
    clinicName: clinic.name,
    phone,
    messages,
    quickReplies: quickReplies({ clinic, session, tokens }),
    payment: unpaid && !session && !usesRazorpay(clinic) ? { amount: unpaid.amount } : null,
    // The visitor's latest booking, so the page can show the right doctor and the next step.
    visit: latest && {
      doctorId: String(latest.doctorId),
      doctorName: doctorTitle(clinic.doctors.find((doctor) => doctor._id.equals(latest.doctorId)).name),
      tokenNumber: latest.tokenNumber,
      status: latest.status,
      ahead: active?.ahead ?? null,
    },
  };
}

/** Receives a message exactly as the WhatsApp webhook does, after logging the visitor's side. */
export async function receiveMessage(clinic, phone, text) {
  await appendToChat(clinic._id, phone, { from: 'patient', text });
  await handleMessage({ clinic, from: phone, text });
  await chatChanged(clinic._id, phone);
}

/** Stands in for a payment. The route only lets demo clinics get here. */
export async function simulatePayment(clinic, phone) {
  const unpaid = (await getPatientTokens(clinic, phone)).find((token) => token.paymentStatus === 'pending');
  if (!unpaid || usesRazorpay(clinic)) return;
  const { changed } = await markPaid({ _id: unpaid.id, clinicId: clinic._id });
  if (changed) {
    await sendMessage(
      clinic, phone, `✅ *Simulated payment received*\n\n₹${unpaid.amount} for token *${unpaid.tokenNumber}*. No real money moved.`
    );
  }
}
