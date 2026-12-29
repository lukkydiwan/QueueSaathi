import { clockInIndia, formatTimeInIndia, todayInIndia } from '../utils/time.js';

/** The day a clinic's queue belongs to. A demo keeps its first day, so midnight never empties it. */
export const queueDate = (clinic) => clinic.demoDate ?? todayInIndia();

export function isOpen(clinic, now = new Date()) {
  if (clinic.isDemo) return true;
  const { openTime, closeTime } = clinic.settings;
  const clock = clockInIndia(now);
  if (openTime === closeTime) return true; // open all day
  if (openTime < closeTime) return clock >= openTime && clock < closeTime;
  return clock >= openTime || clock < closeTime; // open past midnight
}

const showClock = (clock) => formatTimeInIndia(`2000-01-01T${clock}:00+05:30`);

export function closedMessage(clinic) {
  const { openTime, closeTime } = clinic.settings;
  return `${clinic.name} is closed right now. Booking is open from ${showClock(openTime)} to ${showClock(closeTime)}.`;
}

export function isOnBreak(doctor, now = new Date()) {
  if (doctor.isAvailable) return false;
  return (!doctor.breakFrom || now >= doctor.breakFrom) && (!doctor.breakUntil || now < doctor.breakUntil);
}

/** Names are stored both as "Sharma" and "Dr. Sharma". People should always see one "Dr.". */
export const doctorTitle = (name) => (/^dr\b/i.test(name) ? name : `Dr. ${name}`);

const ENOUGH_CONSULTATIONS = 5;

/** Average length of the last five finished consultations, or the clinic's setting until then. */
export function averageConsultMinutes(consultations, fallbackMinutes) {
  if (consultations.length < ENOUGH_CONSULTATIONS) return fallbackMinutes;
  const lastFive = consultations.slice(0, ENOUGH_CONSULTATIONS);
  const totalMs = lastFive.reduce((sum, { calledAt, completedAt }) => sum + (completedAt - calledAt), 0);
  return Math.max(1, totalMs / lastFive.length / 60_000);
}

export const waitMinutes = (patientsAhead, averageMinutes) => Math.round(patientsAhead * averageMinutes);
