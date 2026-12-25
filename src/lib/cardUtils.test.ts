import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  detectCardBrand,
  isFutureExpiry,
  luhnCheck,
  validateAndExtractSafeCard,
} from './cardUtils.ts';

test('luhnCheck accepts valid test Visa/Mastercard numbers and rejects bad checksums', () => {
  assert.equal(luhnCheck('4111111111111111'), true);
  assert.equal(luhnCheck('4111111111111112'), false);
  assert.equal(luhnCheck('5500000000000004'), true);
  assert.equal(luhnCheck('12345'), false);
});

test('detectCardBrand identifies Visa, Mastercard, RuPay, and Amex', () => {
  assert.equal(detectCardBrand('4111 1111'), 'Visa');
  assert.equal(detectCardBrand('5500 0000'), 'Mastercard');
  assert.equal(detectCardBrand('6069 8500'), 'RuPay');
  assert.equal(detectCardBrand('3782 8224'), 'Amex');
});

test('isFutureExpiry enforces current or future month/year', () => {
  const now = new Date(2026, 11, 24); // Dec 2026
  assert.equal(isFutureExpiry(12, 2026, now), true);
  assert.equal(isFutureExpiry(11, 2026, now), false);
  assert.equal(isFutureExpiry(1, 2027, now), true);
  assert.equal(isFutureExpiry(13, 2028, now), false);
});

test('validateAndExtractSafeCard strips full number and CVV', () => {
  const res = validateAndExtractSafeCard({
    number: '4111 1111 1111 1111',
    expiry: '12/30',
    cvv: '123',
    holderName: 'Asha Rao',
    nickname: 'Personal',
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.safeCard.card_brand, 'Visa');
    assert.equal(res.safeCard.last4, '1111');
    assert.equal('number' in res.safeCard, false);
    assert.equal('cvv' in res.safeCard, false);
  }
});
