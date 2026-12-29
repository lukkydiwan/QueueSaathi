import test from 'node:test';
import assert from 'node:assert/strict';
import { clockInIndia, formatTimeInIndia, todayInIndia } from '../src/utils/time.js';

// India is UTC+5:30, so midnight there is 18:30 UTC.
test('the India date is correct on both sides of midnight', () => {
  const beforeMidnight = new Date('2026-03-10T18:29:00Z'); // 11:59 pm on the 10th
  const afterMidnight = new Date('2026-03-10T18:31:00Z'); // 12:01 am on the 11th
  assert.equal(todayInIndia(beforeMidnight), '2026-03-10');
  assert.equal(clockInIndia(beforeMidnight), '23:59');
  assert.equal(todayInIndia(afterMidnight), '2026-03-11');
  assert.equal(clockInIndia(afterMidnight), '00:01');
});

test('an early morning booking in India is not put on the previous day', () => {
  assert.equal(todayInIndia(new Date('2026-03-10T23:45:00Z')), '2026-03-11'); // 5:15 am
});

test('the year changes at midnight in India, not in UTC', () => {
  assert.equal(todayInIndia(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
});

test('times shown to people are in India time', () => {
  assert.match(formatTimeInIndia('2026-03-10T09:00:00Z'), /^2:30\spm$/i);
});
