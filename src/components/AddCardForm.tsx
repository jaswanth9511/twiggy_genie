import { useState } from 'react';
import { CreditCard, Loader2, Lock } from 'lucide-react';
import {
  detectCardBrand,
  formatCardNumberInput,
  validateAndExtractSafeCard,
  type CardBrand,
} from '../lib/cardUtils';

export interface SafeCardPayload {
  card_brand: CardBrand;
  last4: string;
  exp_month: number;
  exp_year: number;
  holder_name: string;
  nickname?: string | null;
}

interface Props {
  saving?: boolean;
  submitLabel?: string;
  onCancel?: () => void;
  onSubmit: (safeCard: SafeCardPayload) => Promise<void>;
}

/**
 * Collects card details purely client-side for validation & masking.
 * ONLY brand, last4, expiry, holder name, and optional nickname are ever sent to the server.
 * Full card numbers and CVV are immediately discarded after validation.
 */
export function AddCardForm({
  saving = false,
  submitLabel = 'Save Card Safely',
  onCancel,
  onSubmit,
}: Props) {
  const [number, setNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [holderName, setHolderName] = useState('');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState('');

  const brand = detectCardBrand(number);

  const handleExpiryChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    if (digits.length >= 3) {
      setExpiry(`${digits.slice(0, 2)}/${digits.slice(2)}`);
    } else {
      setExpiry(digits);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const result = validateAndExtractSafeCard({
      number,
      expiry,
      cvv,
      holderName,
      nickname,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    try {
      await onSubmit(result.safeCard);
      // Clear sensitive local inputs immediately
      setNumber('');
      setCvv('');
      setExpiry('');
      setHolderName('');
      setNickname('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save card.');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
          <CreditCard className="h-3.5 w-3.5 text-[#FC8019]" />
          Add New Card
        </span>
        {number.replace(/\D/g, '').length > 0 && (
          <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
            {brand}
          </span>
        )}
      </div>

      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={number}
        onChange={(e) => setNumber(formatCardNumberInput(e.target.value))}
        placeholder="Card Number (demo — only last 4 stored)"
        aria-label="Card number"
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold tabular-nums outline-none focus:border-[#FC8019]"
      />

      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          value={expiry}
          onChange={(e) => handleExpiryChange(e.target.value)}
          placeholder="MM/YY"
          aria-label="Expiry date"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold tabular-nums outline-none focus:border-[#FC8019]"
        />
        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={cvv}
          onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="CVV (not saved)"
          aria-label="CVV"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold tabular-nums outline-none focus:border-[#FC8019]"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          value={holderName}
          onChange={(e) => setHolderName(e.target.value)}
          placeholder="Name on card"
          aria-label="Cardholder name"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#FC8019]"
        />
        <input
          type="text"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="Nickname (optional)"
          aria-label="Card nickname"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#FC8019]"
        />
      </div>

      <p className="flex items-center gap-1 text-[10px] text-slate-500">
        <Lock className="h-3 w-3 shrink-0 text-[#16A34A]" />
        Only card brand, last 4 digits & expiry are saved. Full number and CVV never leave your browser.
      </p>

      {error && (
        <p className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#DC2626]">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2 pt-0.5">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-1.5 text-[11px] font-extrabold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          {saving && <Loader2 className="h-3 w-3 animate-spin" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
