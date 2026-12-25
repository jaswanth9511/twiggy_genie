import crypto from 'node:crypto';

export type PaymentPurpose = 'WALLET_TOPUP' | 'ORDER_PAYMENT';
export type GatewayMode = 'razorpay_test' | 'sandbox';
export type GatewayMethod = 'UPI' | 'CARD' | 'NETBANKING';

export const MIN_WALLET_TOPUP = 50;
export const MAX_WALLET_TOPUP = 10000;

export const POPULAR_INDIAN_BANKS = [
  'HDFC Bank',
  'ICICI Bank',
  'State Bank of India',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Yes Bank',
  'Punjab National Bank',
] as const;

export function getRazorpayConfig(): {
  enabled: boolean;
  keyId: string | null;
  keySecret: string | null;
  mode: GatewayMode;
} {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const enabled = Boolean(keyId && keySecret);
  return {
    enabled,
    keyId: enabled ? keyId : null,
    keySecret: enabled ? keySecret : null,
    mode: enabled ? 'razorpay_test' : 'sandbox',
  };
}

export function validateWalletTopupAmount(raw: unknown): number | null {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num)) return null;
  if (num < MIN_WALLET_TOPUP || num > MAX_WALLET_TOPUP) return null;
  return num;
}

export function validateUpiVpa(raw: string): {
  ok: true;
  vpa: string;
  shouldFail: boolean;
} | {
  ok: false;
  error: string;
} {
  const vpa = raw.trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,256}@[a-z]{2,64}$/.test(vpa)) {
    return { ok: false, error: 'Enter a valid UPI ID (for example: name@okhdfcbank).' };
  }
  const failIds = new Set(['failure@test', 'failure@razorpay', 'fail@upi', 'decline@test']);
  return {
    ok: true,
    vpa,
    shouldFail: failIds.has(vpa) || vpa.startsWith('failure@') || vpa.startsWith('fail@'),
  };
}

export function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string
): boolean {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  try {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function validateMaskedCardMeta(raw: Record<string, unknown>):
  | {
      ok: true;
      brand: string;
      last4: string;
      expMonth: number;
      expYear: number;
      holderName: string;
    }
  | { ok: false; error: string } {
  // Explicitly reject raw full card numbers or CVVs from ever reaching server persistence.
  if (
    'card_number' in raw ||
    'number' in raw ||
    'pan' in raw ||
    'cvv' in raw ||
    'cvc' in raw
  ) {
    return {
      ok: false,
      error: 'Never send full card numbers or CVV to the server. Send masked brand and last 4 digits only.',
    };
  }
  const brand = typeof raw.card_brand === 'string' ? raw.card_brand.trim().slice(0, 24) : '';
  const last4 = typeof raw.last4 === 'string' ? raw.last4.trim() : '';
  const expMonth = Number(raw.exp_month);
  const expYear = Number(raw.exp_year);
  const holderName = typeof raw.holder_name === 'string' ? raw.holder_name.trim().slice(0, 80) : '';
  if (!brand || !/^\d{4}$/.test(last4)) {
    return { ok: false, error: 'Invalid masked card metadata.' };
  }
  const now = new Date();
  if (
    !Number.isInteger(expMonth) ||
    expMonth < 1 ||
    expMonth > 12 ||
    !Number.isInteger(expYear) ||
    expYear < now.getFullYear() ||
    (expYear === now.getFullYear() && expMonth < now.getMonth() + 1)
  ) {
    return { ok: false, error: 'Card expiry must be a valid future month and year.' };
  }
  if (holderName.length < 2) {
    return { ok: false, error: 'Cardholder name is required.' };
  }
  return { ok: true, brand, last4, expMonth, expYear, holderName };
}

export async function createRazorpayRemoteOrder(params: {
  keyId: string;
  keySecret: string;
  amountInr: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string }> {
  const auth = Buffer.from(`${params.keyId}:${params.keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(params.amountInr * 100),
      currency: 'INR',
      receipt: params.receipt.slice(0, 40),
      notes: params.notes ?? {},
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    amount?: number;
    currency?: string;
    error?: { description?: string };
  };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.description || `Razorpay order creation failed (${res.status}).`);
  }
  return {
    id: data.id,
    amount: Number(data.amount ?? Math.round(params.amountInr * 100)),
    currency: data.currency ?? 'INR',
  };
}
