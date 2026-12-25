export type CardBrand = 'Visa' | 'Mastercard' | 'RuPay' | 'Amex' | 'Card';

export function detectCardBrand(digits: string): CardBrand {
  const clean = digits.replace(/\D/g, '');
  if (/^4/.test(clean)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(clean)) return 'Mastercard';
  if (/^(60|65|81|82|508)/.test(clean)) return 'RuPay';
  if (/^3[47]/.test(clean)) return 'Amex';
  return 'Card';
}

export function formatCardNumberInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

export function luhnCheck(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (Number.isNaN(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function isFutureExpiry(expMonth: number, expYear: number, now = new Date()): boolean {
  if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12) return false;
  if (!Number.isInteger(expYear) || expYear < 2000 || expYear > 2099) return false;
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return expYear > currentYear || (expYear === currentYear && expMonth >= currentMonth);
}

export function validateAndExtractSafeCard(input: {
  number: string;
  expiry: string;
  cvv: string;
  holderName: string;
  nickname: string;
}):
  | {
      ok: true;
      safeCard: {
        card_brand: CardBrand;
        last4: string;
        exp_month: number;
        exp_year: number;
        holder_name: string;
        nickname: string | null;
      };
    }
  | { ok: false; error: string } {
  const digits = input.number.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 16) {
    return { ok: false, error: 'Enter a valid 13–16 digit card number.' };
  }
  if (!luhnCheck(digits)) {
    return { ok: false, error: 'Card number failed check-digit validation. Double-check the digits.' };
  }

  const expMatch = input.expiry.trim().match(/^(\d{2})\s*\/\s*(\d{2}|\d{4})$/);
  if (!expMatch) {
    return { ok: false, error: 'Enter expiry as MM/YY (e.g. 08/29).' };
  }
  const expMonth = Number(expMatch[1]);
  const rawYear = Number(expMatch[2]);
  const expYear = rawYear < 100 ? 2000 + rawYear : rawYear;
  if (!isFutureExpiry(expMonth, expYear)) {
    return { ok: false, error: 'Card is expired or invalid. Enter a future MM/YY expiry.' };
  }

  const cvvDigits = input.cvv.replace(/\D/g, '');
  const brand = detectCardBrand(digits);
  const expectedCvv = brand === 'Amex' ? 4 : 3;
  if (cvvDigits.length !== expectedCvv && !(cvvDigits.length === 3 || cvvDigits.length === 4)) {
    return { ok: false, error: 'Enter a valid 3 or 4 digit CVV.' };
  }

  const holder = input.holderName.trim();
  if (holder.length < 2) {
    return { ok: false, error: 'Enter the cardholder name.' };
  }

  return {
    ok: true,
    safeCard: {
      card_brand: brand,
      last4: digits.slice(-4),
      exp_month: expMonth,
      exp_year: expYear,
      holder_name: holder,
      nickname: input.nickname.trim() || null,
    },
  };
}
