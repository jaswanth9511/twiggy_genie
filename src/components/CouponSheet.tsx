import { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Tag, Wallet, X } from 'lucide-react';
import type { CouponEvaluation } from '../types';

interface Props {
  open: boolean;
  subtotal: number;
  coupons: CouponEvaluation[];
  appliedCode: string | null;
  onClose: () => void;
  onApply: (code: string) => void;
  onRemove: () => void;
}

export function CouponSheet({
  open,
  subtotal,
  coupons,
  appliedCode,
  onClose,
  onApply,
  onRemove,
}: Props) {
  const [manualCode, setManualCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setManualCode('');
    setError('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim().toUpperCase();
    if (!cleaned) return;
    const match = coupons.find((c) => c.code === cleaned);
    if (!match) {
      setError(`Coupon "${cleaned}" is not valid.`);
      return;
    }
    if (!match.eligible) {
      setError(match.reason || 'This coupon is not eligible for your current order.');
      return;
    }
    setError('');
    onApply(match.code);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Apply Coupon"
    >
      <div
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md max-h-[86vh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Apply Coupon</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Item total: ₹{subtotal.toLocaleString('en-IN')} · Bigger orders unlock bigger savings
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close coupons"
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <input
            type="text"
            value={manualCode}
            onChange={(e) => {
              setManualCode(e.target.value.toUpperCase());
              setError('');
            }}
            placeholder="Enter coupon code (e.g. SAVE50)"
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider outline-none focus:border-[#FC8019] focus:bg-white"
          />
          <button
            type="submit"
            disabled={!manualCode.trim()}
            className="rounded-xl bg-[#FC8019] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#E86D0A] disabled:opacity-40 cursor-pointer"
          >
            Apply
          </button>
        </form>

        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
            {error}
          </p>
        )}

        <div className="space-y-3">
          {coupons.map((c) => {
            const isApplied = appliedCode === c.code;
            const progressPct = Math.min(
              100,
              Math.round((subtotal / Math.max(1, c.min_subtotal)) * 100)
            );

            return (
              <div
                key={c.code}
                className={`rounded-2xl border p-4 space-y-2.5 transition ${
                  isApplied
                    ? 'border-[#16A34A] bg-emerald-50/70'
                    : c.eligible
                      ? 'border-orange-200 bg-white hover:border-[#FC8019]'
                      : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-extrabold tracking-wide border border-dashed ${
                          isApplied
                            ? 'border-[#16A34A] bg-white text-[#16A34A]'
                            : c.eligible
                              ? 'border-[#FC8019] bg-orange-50 text-[#FC8019]'
                              : 'border-slate-300 bg-white text-slate-500'
                        }`}
                      >
                        <Tag className="h-3 w-3" />
                        {c.code}
                      </span>
                      <span className="text-xs font-extrabold text-slate-900">{c.title}</span>
                      {c.wallet_only && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          <Wallet className="h-2.5 w-2.5" />
                          Wallet Only
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600">{c.description}</p>
                  </div>

                  {isApplied ? (
                    <button
                      type="button"
                      onClick={() => {
                        onRemove();
                        onClose();
                      }}
                      className="rounded-full border border-red-200 bg-white px-3 py-1 text-[11px] font-bold text-[#DC2626] hover:bg-red-50 shrink-0 cursor-pointer"
                    >
                      Remove
                    </button>
                  ) : c.eligible ? (
                    <button
                      type="button"
                      onClick={() => {
                        onApply(c.code);
                        onClose();
                      }}
                      className="rounded-full bg-[#16A34A] px-3.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-emerald-700 shrink-0 cursor-pointer"
                    >
                      Apply
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400 shrink-0 pt-1">
                      <Lock className="h-3 w-3" />
                      Locked
                    </span>
                  )}
                </div>

                {isApplied && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16A34A]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    APPLIED — You saved ₹{c.discount_amount.toLocaleString('en-IN')}!
                  </p>
                )}

                {!c.eligible && !isApplied && (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-[#FC8019] transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <p className="text-[11px] font-semibold text-amber-800 tabular-nums">
                      {c.amount_needed > 0
                        ? `Add ₹${c.amount_needed.toLocaleString('en-IN')} more to unlock ${c.code} · ₹${c.discount_amount} off!`
                        : c.reason}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
