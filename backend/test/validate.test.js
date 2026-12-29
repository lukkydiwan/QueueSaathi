import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as validate from '../src/utils/validate.js';
import { hashPin, verifyPin } from '../src/utils/pin.js';
import { isValidHmac } from '../src/utils/signature.js';

test('phone numbers are normalised, and anything else is rejected', () => {
  assert.equal(validate.phone('98765 43210'), '919876543210');
  assert.equal(validate.phone('+91 98765-43210'), '919876543210');
  for (const bad of ['', '12345', 'abc', null, undefined, 9876543210, { $gt: '' }, '9'.repeat(16)]) {
    assert.throws(() => validate.phone(bad), { status: 400 });
  }
});

test('names must contain a letter and fit the limit, in any script', () => {
  assert.equal(validate.personName('  Asha   Verma '), 'Asha Verma');
  assert.equal(validate.personName('आशा वर्मा'), 'आशा वर्मा');
  for (const bad of ['', 'A', '12345', 'x'.repeat(61), null, { $ne: 1 }]) {
    assert.throws(() => validate.personName(bad), { status: 400 });
  }
});

test('ids must be 24 hex characters', () => {
  assert.throws(() => validate.objectId('123'), { status: 400 });
  assert.throws(() => validate.objectId({ $ne: null }), { status: 400 });
  assert.equal(validate.objectId('A'.repeat(24)), 'a'.repeat(24));
});

test('PIN hashes are salted, and old SHA-256 hashes still verify but ask to be replaced', async () => {
  const [first, second] = await Promise.all([hashPin('1234'), hashPin('1234')]);
  assert.notEqual(first, second);
  assert.deepEqual(await verifyPin('1234', first), { valid: true, needsRehash: false });
  assert.equal((await verifyPin('4321', first)).valid, false);
  const old = crypto.createHash('sha256').update('1234').digest('hex');
  assert.deepEqual(await verifyPin('1234', old), { valid: true, needsRehash: true });
});

test('signatures fail when they are wrong, missing, malformed, or no secret is set', () => {
  const body = Buffer.from('{"a":1}');
  const good = crypto.createHmac('sha256', 'secret').update(body).digest('hex');
  assert.equal(isValidHmac(body, good, 'secret'), true);
  assert.equal(isValidHmac(body, good, 'other'), false);
  assert.equal(isValidHmac(Buffer.from('{"a":2}'), good, 'secret'), false);
  for (const signature of [undefined, '', 'zz', good.slice(2)]) {
    assert.equal(isValidHmac(body, signature, 'secret'), false);
  }
  assert.equal(isValidHmac(body, good, undefined), false);
});
