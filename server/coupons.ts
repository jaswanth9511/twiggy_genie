import type { CouponEvaluation, PaymentMethod } from './types.ts';

export interface CouponDefinition {
  code: string;
  title: string;
  description: string;
  discount_amount: number;
  min_subtotal: number;
  wallet_only: boolean;
}

export const COUPON_CATALOG: readonly CouponDefinition[] = [
  {
    code: 'SAVE50',
    title: '₹50 OFF',
    description: 'Flat ₹50 off on orders of ₹399 or more.',
    discount_amount: 50,
    min_subtotal: 399,
    wallet_only: false,
  },
  {
    code: 'TWIGGY150',
    title: '₹150 OFF',
    description: 'Save ₹150 on hearty orders of ₹799 or more.',
    discount_amount: 150,
    min_subtotal: 799,
    wallet_only: false,
  },
  {
    code: 'WALLET100',
    title: '₹100 OFF with Wallet',
    description: 'Extra ₹100 off on orders of ₹999+ paid via Twiggy Wallet.',
    discount_amount: 100,
    min_subtotal: 999,
    wallet_only: true,
  },
  {
    code: 'FEAST300',
    title: '₹300 OFF',
    description: 'Flat ₹300 off on group feasts of ₹1,499 or more.',
    discount_amount: 300,
    min_subtotal: 1499,
    wallet_only: false,
  },
  {
    code: 'PARTY500',
    title: '₹500 OFF',
    description: 'Flat ₹500 off on big party orders of ₹2,200 or more.',
    discount_amount: 500,
    min_subtotal: 2200,
    wallet_only: false,
  },
] as const;

export function normalizeCouponCode(raw: string | null | undefined): string | null {
  const cleaned = (raw ?? '').trim().toUpperCase();
  return cleaned.length > 0 ? cleaned : null;
}

export function listCouponsForCart(
  subtotal: number,
  paymentMethod?: PaymentMethod | null
): CouponEvaluation[] {
  const safeSubtotal = Math.max(0, Math.round(subtotal));
  const isWallet = paymentMethod === 'WALLET';

  return COUPON_CATALOG.map((def) => {
    const amountNeeded = Math.max(0, def.min_subtotal - safeSubtotal);
    const meetsSubtotal = amountNeeded === 0;
    const meetsPayment = !def.wallet_only || isWallet;

    let reason: string | null = null;
    if (!meetsSubtotal) {
      reason = `Add ₹${amountNeeded.toLocaleString('en-IN')} more to unlock ${def.code}`;
    } else if (!meetsPayment) {
      reason = 'Select Twiggy Wallet at payment to use this offer';
    }

    return {
      ...def,
      eligible: meetsSubtotal && meetsPayment,
      amount_needed: amountNeeded,
      reason,
    };
  });
}

export interface AppliedCouponResult {
  valid: boolean;
  code: string | null;
  discount: number;
  message: string | null;
  error_code?: string;
}

export function evaluateCoupon(
  rawCode: string | null | undefined,
  subtotal: number,
  paymentMethod?: PaymentMethod | null
): AppliedCouponResult {
  const code = normalizeCouponCode(rawCode);
  if (!code) {
    return { valid: true, code: null, discount: 0, message: null };
  }

  const def = COUPON_CATALOG.find((c) => c.code === code);
  if (!def) {
    return {
      valid: false,
      code: null,
      discount: 0,
      message: `Coupon "${code}" is not valid.`,
      error_code: 'INVALID_COUPON',
    };
  }

  const safeSubtotal = Math.max(0, Math.round(subtotal));
  if (safeSubtotal < def.min_subtotal) {
    const diff = def.min_subtotal - safeSubtotal;
    return {
      valid: false,
      code: null,
      discount: 0,
      message: `Add ₹${diff.toLocaleString('en-IN')} more in items to unlock ${def.code} (min order ₹${def.min_subtotal.toLocaleString('en-IN')}).`,
      error_code: 'COUPON_MIN_SUBTOTAL',
    };
  }

  if (def.wallet_only && paymentMethod && paymentMethod !== 'WALLET') {
    return {
      valid: false,
      code: null,
      discount: 0,
      message: `${def.code} is valid only when paying with Twiggy Wallet.`,
      error_code: 'COUPON_PAYMENT_REQUIRED',
    };
  }

  const discount = Math.min(safeSubtotal, def.discount_amount);
  return {
    valid: true,
    code: def.code,
    discount,
    message: `Applied ${def.code} — you saved ₹${discount.toLocaleString('en-IN')}!`,
  };
}
