import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import {
  validateMaskedCardMeta,
  validateUpiVpa,
  validateWalletTopupAmount,
  verifyRazorpaySignature,
} from './payments.ts';

test('verifyRazorpaySignature validates authentic HMAC-SHA256 and rejects tampered signatures', () => {
  const secret = 'rzp_test_secret_unit';
  const orderId = 'order_ABC123';
  const paymentId = 'pay_XYZ789';
  const validSig = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  assert.equal(verifyRazorpaySignature(orderId, paymentId, validSig, secret), true);
  assert.equal(verifyRazorpaySignature(orderId, paymentId, validSig.replace(/^./, validSig[0] === 'a' ? 'b' : 'a'), secret), false);
  assert.equal(verifyRazorpaySignature(orderId, 'pay_TAMPER', validSig, secret), false);
  assert.equal(verifyRazorpaySignature(orderId, paymentId, validSig, 'wrong_secret'), false);
});

test('validateUpiVpa enforces VPA syntax and flags failure@test / failure@razorpay', () => {
  const ok = validateUpiVpa('ananya@okhdfcbank');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.shouldFail, false);

  const fail1 = validateUpiVpa('failure@test');
  assert.equal(fail1.ok, true);
  if (fail1.ok) assert.equal(fail1.shouldFail, true);

  const fail2 = validateUpiVpa('failure@razorpay');
  assert.equal(fail2.ok, true);
  if (fail2.ok) assert.equal(fail2.shouldFail, true);

  const bad = validateUpiVpa('not-a-vpa');
  assert.equal(bad.ok, false);
});

test('validateWalletTopupAmount enforces integer bounds 50..10000', () => {
  assert.equal(validateWalletTopupAmount(500), 500);
  assert.equal(validateWalletTopupAmount(49), null);
  assert.equal(validateWalletTopupAmount(10001), null);
  assert.equal(validateWalletTopupAmount(100.5), null);
  assert.equal(validateWalletTopupAmount(-200), null);
});

test('validateMaskedCardMeta rejects raw full card numbers and CVV', () => {
  const bad1 = validateMaskedCardMeta({
    card_brand: 'Visa',
    last4: '4242',
    exp_month: 12,
    exp_year: 2030,
    holder_name: 'Test User',
    cvv: '123',
  });
  assert.equal(bad1.ok, false);

  const good = validateMaskedCardMeta({
    card_brand: 'Visa',
    last4: '4242',
    exp_month: 12,
    exp_year: 2030,
    holder_name: 'Test User',
  });
  assert.equal(good.ok, true);
});
