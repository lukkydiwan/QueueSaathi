import test from 'node:test';
import assert from 'node:assert/strict';
import {
  averageConsultMinutes, doctorTitle, isOnBreak, isOpen, waitMinutes,
} from '../src/services/clinicRules.js';

const consultations = (...minutes) => minutes.map((length) => ({
  calledAt: new Date('2026-03-10T05:00:00Z'),
  completedAt: new Date(Date.parse('2026-03-10T05:00:00Z') + length * 60_000),
}));

test('the average uses the clinic setting until five consultations are finished', () => {
  assert.equal(averageConsultMinutes([], 10), 10);
  assert.equal(averageConsultMinutes(consultations(2, 2, 2, 2), 10), 10);
  assert.equal(averageConsultMinutes(consultations(4, 5, 6, 7, 8), 10), 6);
});

test('wait time is patients ahead times the average', () => {
  assert.equal(waitMinutes(0, 10), 0);
  assert.equal(waitMinutes(3, 6), 18);
});

test('opening hours are read as India time', () => {
  const clinic = { settings: { openTime: '09:00', closeTime: '18:00' } };
  assert.equal(isOpen(clinic, new Date('2026-03-10T03:29:00Z')), false); // 8:59 am
  assert.equal(isOpen(clinic, new Date('2026-03-10T03:30:00Z')), true); // 9:00 am
  assert.equal(isOpen(clinic, new Date('2026-03-10T12:29:00Z')), true); // 5:59 pm
  assert.equal(isOpen(clinic, new Date('2026-03-10T12:30:00Z')), false); // 6:00 pm
});

test('a clinic can stay open past midnight, and a demo is always open', () => {
  const night = { settings: { openTime: '20:00', closeTime: '02:00' } };
  assert.equal(isOpen(night, new Date('2026-03-10T19:30:00Z')), true); // 1:00 am
  assert.equal(isOpen(night, new Date('2026-03-10T06:30:00Z')), false); // noon
  assert.equal(isOpen({ ...night, isDemo: true }, new Date('2026-03-10T06:30:00Z')), true);
});

test('a break starts and ends by itself', () => {
  const doctor = {
    isAvailable: false, breakFrom: new Date('2026-03-10T08:00:00Z'), breakUntil: new Date('2026-03-10T08:30:00Z'),
  };
  assert.equal(isOnBreak(doctor, new Date('2026-03-10T07:59:00Z')), false);
  assert.equal(isOnBreak(doctor, new Date('2026-03-10T08:00:00Z')), true);
  assert.equal(isOnBreak(doctor, new Date('2026-03-10T08:30:00Z')), false);
  assert.equal(isOnBreak({ ...doctor, isAvailable: true }, new Date('2026-03-10T08:10:00Z')), false);
});

test('doctors get exactly one "Dr."', () => {
  assert.equal(doctorTitle('Dr. Sharma'), 'Dr. Sharma');
  assert.equal(doctorTitle('dr sharma'), 'dr sharma');
  assert.equal(doctorTitle('Sharma'), 'Dr. Sharma');
  assert.equal(doctorTitle('Drishti Rao'), 'Dr. Drishti Rao');
});
