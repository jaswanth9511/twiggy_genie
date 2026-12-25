import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCoupon, listCouponsForCart, normalizeCouponCode } from './coupons.ts';
import { computeCartHash, computePricing } from './guardrails.ts';

describe('coupons & pricing guardrails', () => {
  it('normalizes coupon codes cleanly', () => {
    assert.equal(normalizeCouponCode('  save50  '), 'SAVE50');
    assert.equal(normalizeCouponCode(''), null);
    assert.equal(normalizeCouponCode(null), null);
    assert.equal(normalizeCouponCode(undefined), null);
  });

  it('rejects coupons below minimum subtotal and accepts at threshold', () => {
    const res = evaluateCoupon('SAVE50', 300, 'UPI');
    assert.equal(res.valid, false);
    assert.equal(res.error_code, 'COUPON_MIN_SUBTOTAL');
    assert.equal(res.discount, 0);

    const ok = evaluateCoupon('SAVE50', 399, 'UPI');
    assert.equal(ok.valid, true);
    assert.equal(ok.code, 'SAVE50');
    assert.equal(ok.discount, 50);
  });

  it('enforces WALLET100 only on WALLET payment method', () => {
    const denied = evaluateCoupon('WALLET100', 1200, 'UPI');
    assert.equal(denied.valid, false);
    assert.equal(denied.error_code, 'COUPON_PAYMENT_REQUIRED');

    const allowed = evaluateCoupon('WALLET100', 1200, 'WALLET');
    assert.equal(allowed.valid, true);
    assert.equal(allowed.code, 'WALLET100');
    assert.equal(allowed.discount, 100);
  });

  it('lists all 5 tiered coupons with accurate eligibility', () => {
    const list = listCouponsForCart(1000, 'UPI');
    assert.equal(list.length, 5);
    const save50 = list.find((c) => c.code === 'SAVE50');
    const twiggy150 = list.find((c) => c.code === 'TWIGGY150');
    const wallet100 = list.find((c) => c.code === 'WALLET100');
    const feast300 = list.find((c) => c.code === 'FEAST300');
    const party500 = list.find((c) => c.code === 'PARTY500');
    assert.equal(save50?.eligible, true);
    assert.equal(twiggy150?.eligible, true);
    assert.equal(wallet100?.eligible, false);
    assert.equal(feast300?.eligible, false);
    assert.equal(feast300?.amount_needed, 499);
    assert.equal(party500?.eligible, false);
    assert.equal(party500?.amount_needed, 1200);
  });

  it('keeps high-value > 2000 check enforced even if coupon brings total under 2000', () => {
    const pricing = computePricing(2250, 1000, {
      code: 'PARTY500',
      discount: 500,
      message: 'Applied PARTY500',
    });
    assert.equal(pricing.coupon_discount, 500);
    assert.equal(pricing.total < 2000, true);
    assert.equal(pricing.requires_high_value_confirm, true);
  });

  it('changes cart hash when coupon code is added, swapped, or removed', () => {
    const items = [{ dish_id: 'D0001', quantity: 2, unit_price: 250 }];
    const hNone = computeCartHash(items);
    const hSave = computeCartHash(items, 'SAVE50');
    const hOther = computeCartHash(items, 'TWIGGY150');
    assert.notEqual(hNone, hSave);
    assert.notEqual(hSave, hOther);
  });
});
