import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import {
  createPaymentOrderApi,
  fetchPaymentConfigApi,
  verifyPaymentApi,
  type PaymentConfigResponse,
} from '../api';
import {
  detectCardBrand,
  formatCardNumberInput,
  validateAndExtractSafeCard,
} from '../lib/cardUtils';

export type GatewaySuccessResult = {
  mode: 'GATEWAY' | 'WALLET' | 'COD';
  verified_payment_id?: string;
  gateway_payment_id?: string;
  method: 'UPI' | 'CARD' | 'NETBANKING' | 'WALLET' | 'COD';
  payment_label: string;
  wallet_balance?: number;
};

interface PaymentGatewayModalProps {
  open: boolean;
  token: string;
  purpose: 'ORDER_PAYMENT' | 'WALLET_TOPUP';
  amount: number; // Display amount; for ORDER_PAYMENT server strictly recomputes from live cart!
  couponCode?: string | null;
  addressId?: string | null;
  userName?: string;
  userEmail?: string;
  userPhone?: string;
  walletBalance: number;
  initialMethod?: 'UPI' | 'CARD' | 'NETBANKING' | 'WALLET' | 'COD';
  onClose: () => void;
  onSuccess: (result: GatewaySuccessResult) => void | Promise<void>;
  onSwitchToWalletTopup?: (shortfall: number) => void;
}

const UPI_APPS = [
  { id: 'GPay', label: 'Google Pay', vpa: 'user@okaxis' },
  { id: 'PhonePe', label: 'PhonePe', vpa: 'user@ybl' },
  { id: 'Paytm', label: 'Paytm', vpa: 'user@paytm' },
] as const;

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: { error?: { description?: string } }) => void) => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.getElementById('razorpay-checkout-js');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.id = 'razorpay-checkout-js';
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PaymentGatewayModal({
  open,
  token,
  purpose,
  amount,
  couponCode,
  addressId,
  userName,
  userEmail,
  userPhone,
  walletBalance,
  initialMethod,
  onClose,
  onSuccess,
  onSwitchToWalletTopup,
}: PaymentGatewayModalProps) {
  const isOrder = purpose === 'ORDER_PAYMENT';
  const [config, setConfig] = useState<PaymentConfigResponse | null>(null);
  const [method, setMethod] = useState<'UPI' | 'CARD' | 'NETBANKING' | 'WALLET' | 'COD'>(
    initialMethod && (isOrder || (initialMethod !== 'WALLET' && initialMethod !== 'COD'))
      ? initialMethod
      : 'UPI'
  );
  const [topupAmount, setTopupAmount] = useState<number>(Math.max(50, Math.min(10000, Math.round(amount || 500))));
  const [selectedUpiApp, setSelectedUpiApp] = useState<string>('GPay');
  const [customUpi, setCustomUpi] = useState('');
  const [useCustomUpi, setUseCustomUpi] = useState(false);

  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState(userName || '');

  const [selectedBank, setSelectedBank] = useState('HDFC Bank');

  // Step machine for realistic OTP / Bank approval simulation
  const [step, setStep] = useState<'form' | 'otp' | 'netbanking' | 'processing' | 'done'>('form');
  const [pendingSession, setPendingSession] = useState<{
    payment_record_id: string;
    gateway_order_id: string;
    amount_inr: number;
  } | null>(null);
  const [safeCardPreview, setSafeCardPreview] = useState<{
    card_brand: string;
    last4: string;
    exp_month: number;
    exp_year: number;
    holder_name: string;
  } | null>(null);
  const [otpInput, setOtpInput] = useState('424242');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setStep('form');
    setPendingSession(null);
    setSafeCardPreview(null);
    setBusy(false);
    setCardHolder((prev) => prev || userName || '');
    if (!isOrder) {
      setTopupAmount(Math.max(50, Math.min(10000, Math.round(amount || 500))));
      setMethod('UPI');
    } else if (initialMethod) {
      setMethod(initialMethod);
    }
    fetchPaymentConfigApi()
      .then((cfg) => {
        setConfig(cfg);
        if (cfg.banks?.length) setSelectedBank(cfg.banks[0]);
      })
      .catch(() => {
        setConfig({
          razorpay_enabled: false,
          key_id: null,
          mode: 'sandbox',
          banks: ['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank', 'Kotak Mahindra Bank'],
          min_topup: 50,
          max_topup: 10000,
        });
      });
  }, [open, isOrder, amount, initialMethod, userName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const effectiveAmount = isOrder ? Math.round(amount) : Math.round(topupAmount);
  const walletShortfall = Math.max(0, effectiveAmount - walletBalance);
  const walletEnough = walletBalance >= effectiveAmount;
  const detectedBrand = detectCardBrand(cardNumber);

  const launchRazorpayFlow = async () => {
    setBusy(true);
    setError('');
    try {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setError('Razorpay checkout script could not load. Switch to Sandbox test methods below.');
        setBusy(false);
        return;
      }
      const order = await createPaymentOrderApi(token, {
        purpose,
        amount: isOrder ? undefined : effectiveAmount,
        coupon_code: couponCode || undefined,
        address_id: addressId || undefined,
      });
      if (order.provider !== 'RAZORPAY' || !order.key_id) {
        setBusy(false);
        setError('Razorpay Test Mode keys are not active. Use Sandbox Payment below.');
        return;
      }
      const rzp = new window.Razorpay({
        key: order.key_id,
        amount: order.amount_paise,
        currency: order.currency,
        name: 'Twiggy Genie',
        description: isOrder ? 'Food Order Checkout (Test Mode)' : 'Twiggy Wallet Top-Up (Test Mode)',
        order_id: order.gateway_order_id,
        prefill: {
          name: userName || '',
          email: userEmail || '',
          contact: userPhone || '',
        },
        theme: { color: '#FC8019' },
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            setStep('processing');
            const verified = await verifyPaymentApi(token, {
              payment_record_id: order.payment_record_id,
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
              method: 'RAZORPAY',
            });
            setStep('done');
            await onSuccess({
              mode: 'GATEWAY',
              verified_payment_id: verified.verified_payment_id,
              gateway_payment_id: verified.gateway_payment_id,
              method: 'UPI',
              payment_label: verified.payment_label,
              wallet_balance: verified.wallet_balance,
            });
          } catch (err) {
            setStep('form');
            setError(err instanceof Error ? err.message : 'Payment signature verification failed.');
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
          },
        },
      });
      rzp.on('payment.failed', (resp) => {
        setBusy(false);
        setError(resp?.error?.description || 'Payment failed in Razorpay Test Mode.');
      });
      rzp.open();
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'Could not initiate payment.');
    }
  };

  const handlePrimarySubmit = async () => {
    setError('');
    if (!isOrder && (!Number.isInteger(effectiveAmount) || effectiveAmount < 50 || effectiveAmount > 10000)) {
      setError('Enter a whole rupee amount between ₹50 and ₹10,000.');
      return;
    }

    // Instant order-only non-gateway paths
    if (isOrder && method === 'COD') {
      await onSuccess({
        mode: 'COD',
        method: 'COD',
        payment_label: 'Cash on Delivery',
      });
      return;
    }
    if (isOrder && method === 'WALLET') {
      if (!walletEnough) {
        setError(`Insufficient Twiggy Wallet balance. Top up ₹${walletShortfall} to continue.`);
        return;
      }
      await onSuccess({
        mode: 'WALLET',
        method: 'WALLET',
        payment_label: 'Twiggy Wallet',
      });
      return;
    }

    if (config?.razorpay_enabled) {
      await launchRazorpayFlow();
      return;
    }

    // Sandbox Gateway validation BEFORE creating session
    if (method === 'UPI') {
      const appObj = UPI_APPS.find((a) => a.id === selectedUpiApp) ?? UPI_APPS[0];
      const vpa = (useCustomUpi ? customUpi : appObj.vpa).trim().toLowerCase();
      if (!/^[a-z0-9._-]{2,256}@[a-z]{2,64}$/.test(vpa)) {
        setError('Enter a valid UPI ID (for example: yourname@okhdfcbank).');
        return;
      }
      setBusy(true);
      setStep('processing');
      try {
        const order = await createPaymentOrderApi(token, {
          purpose,
          amount: isOrder ? undefined : effectiveAmount,
          coupon_code: couponCode || undefined,
          address_id: addressId || undefined,
          payment_method: isOrder ? 'UPI' : undefined,
        });
        const verified = await verifyPaymentApi(token, {
          payment_record_id: order.payment_record_id,
          gateway_order_id: order.gateway_order_id,
          method: 'UPI',
          upi_id: vpa,
        });
        setStep('done');
        await onSuccess({
          mode: 'GATEWAY',
          verified_payment_id: verified.verified_payment_id,
          gateway_payment_id: verified.gateway_payment_id,
          method: 'UPI',
          payment_label: verified.payment_label,
          wallet_balance: verified.wallet_balance,
        });
      } catch (err) {
        setStep('form');
        setError(err instanceof Error ? err.message : 'UPI payment failed. Try another method.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (method === 'CARD') {
      const cardCheck = validateAndExtractSafeCard({
        number: cardNumber,
        expiry: cardExpiry,
        cvv: cardCvv,
        holderName: cardHolder,
        nickname: '',
      });
      if (!cardCheck.ok) {
        setError(cardCheck.error);
        return;
      }
      setBusy(true);
      try {
        const order = await createPaymentOrderApi(token, {
          purpose,
          amount: isOrder ? undefined : effectiveAmount,
          coupon_code: couponCode || undefined,
          address_id: addressId || undefined,
          payment_method: isOrder ? 'CARD' : undefined,
        });
        // Strip raw card number and CVV immediately before moving to bank OTP step!
        setSafeCardPreview({
          card_brand: cardCheck.safeCard.card_brand,
          last4: cardCheck.safeCard.last4,
          exp_month: cardCheck.safeCard.exp_month,
          exp_year: cardCheck.safeCard.exp_year,
          holder_name: cardCheck.safeCard.holder_name,
        });
        setCardNumber('');
        setCardCvv('');
        setPendingSession({
          payment_record_id: order.payment_record_id,
          gateway_order_id: order.gateway_order_id,
          amount_inr: order.amount_inr,
        });
        setStep('otp');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not initiate card payment.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (method === 'NETBANKING') {
      if (!selectedBank) {
        setError('Choose a bank to continue.');
        return;
      }
      setBusy(true);
      try {
        const order = await createPaymentOrderApi(token, {
          purpose,
          amount: isOrder ? undefined : effectiveAmount,
          coupon_code: couponCode || undefined,
          address_id: addressId || undefined,
        });
        setPendingSession({
          payment_record_id: order.payment_record_id,
          gateway_order_id: order.gateway_order_id,
          amount_inr: order.amount_inr,
        });
        setStep('netbanking');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not initiate NetBanking session.');
      } finally {
        setBusy(false);
      }
    }
  };

  const handleConfirmCardOtp = async (approved: boolean) => {
    if (!pendingSession || !safeCardPreview) return;
    setBusy(true);
    setError('');
    try {
      if (!approved) {
        await verifyPaymentApi(token, {
          payment_record_id: pendingSession.payment_record_id,
          method: 'CARD',
          card: safeCardPreview,
          otp_approved: false,
        }).catch(() => {});
        setStep('form');
        setPendingSession(null);
        setError('Bank OTP cancelled. No money was charged.');
        return;
      }
      if (!/^\d{4,6}$/.test(otpInput.trim())) {
        setError('Enter the 6-digit test OTP (e.g. 424242).');
        setBusy(false);
        return;
      }
      setStep('processing');
      const verified = await verifyPaymentApi(token, {
        payment_record_id: pendingSession.payment_record_id,
        method: 'CARD',
        card: safeCardPreview,
        otp_approved: true,
      });
      setStep('done');
      await onSuccess({
        mode: 'GATEWAY',
        verified_payment_id: verified.verified_payment_id,
        gateway_payment_id: verified.gateway_payment_id,
        method: 'CARD',
        payment_label: verified.payment_label,
        wallet_balance: verified.wallet_balance,
      });
    } catch (err) {
      setStep('form');
      setError(err instanceof Error ? err.message : 'Card authorization failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmNetbanking = async (approved: boolean) => {
    if (!pendingSession) return;
    setBusy(true);
    setError('');
    try {
      if (!approved) {
        await verifyPaymentApi(token, {
          payment_record_id: pendingSession.payment_record_id,
          method: 'NETBANKING',
          bank: selectedBank,
          approved: false,
        }).catch(() => {});
        setStep('form');
        setPendingSession(null);
        setError('NetBanking approval cancelled. No money was charged.');
        return;
      }
      setStep('processing');
      const verified = await verifyPaymentApi(token, {
        payment_record_id: pendingSession.payment_record_id,
        method: 'NETBANKING',
        bank: selectedBank,
        approved: true,
      });
      setStep('done');
      await onSuccess({
        mode: 'GATEWAY',
        verified_payment_id: verified.verified_payment_id,
        gateway_payment_id: verified.gateway_payment_id,
        method: 'NETBANKING',
        payment_label: verified.payment_label,
        wallet_balance: verified.wallet_balance,
      });
    } catch (err) {
      setStep('form');
      setError(err instanceof Error ? err.message : 'NetBanking payment failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isOrder ? 'Twiggy Checkout Payment Gateway' : 'Add Money to Twiggy Wallet'}
    >
      <div
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
        onClick={() => !busy && onClose()}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-[460px] overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-slate-900 px-5 py-4 text-white flex items-start justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#FC8019]" />
              <h2 className="text-base font-extrabold tracking-tight">
                {isOrder ? 'Secure Payment Gateway' : 'Add Money to Twiggy Wallet'}
              </h2>
            </div>
            <p className="text-[11px] font-medium text-slate-300 mt-0.5">
              {config?.razorpay_enabled
                ? 'Razorpay Test Mode · No real money charged'
                : 'Test Mode · No real money charged'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close payment gateway"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer disabled:opacity-40"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Amount Summary Bar */}
        <div className="flex items-center justify-between bg-orange-50/70 border-b border-orange-100 px-5 py-3 shrink-0">
          <span className="text-xs font-bold text-slate-700">
            {isOrder ? 'Order Payable (Server-Verified)' : 'Top-Up Amount'}
          </span>
          <span className="text-lg font-extrabold text-slate-900 tabular-nums">
            ₹{effectiveAmount.toLocaleString('en-IN')}
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {step === 'processing' && (
            <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
              <Loader2 className="h-9 w-9 animate-spin text-[#FC8019]" />
              <p className="text-sm font-extrabold text-slate-900">Verifying payment on server…</p>
              <p className="text-xs text-slate-500">Do not close this window.</p>
            </div>
          )}

          {step === 'done' && (
            <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
              <CheckCircle2 className="h-10 w-10 text-[#16A34A]" />
              <p className="text-sm font-extrabold text-slate-900">Payment Verified!</p>
            </div>
          )}

          {step === 'otp' && safeCardPreview && pendingSession && (
            <div className="space-y-4 py-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-1">
                <p className="text-xs font-extrabold text-slate-900">
                  Mock Bank 3D-Secure OTP Verification
                </p>
                <p className="text-[11px] text-slate-600 tabular-nums">
                  {safeCardPreview.card_brand} •••• {safeCardPreview.last4} · ₹
                  {pendingSession.amount_inr.toLocaleString('en-IN')}
                </p>
                <p className="text-[10px] text-slate-500">
                  Full card number and CVV were validated locally and discarded.
                </p>
              </div>
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-slate-700">Enter Test OTP (any 6 digits)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center text-lg font-extrabold tracking-[0.3em] outline-none focus:border-[#FC8019]"
                />
              </label>
              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
                  {error}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmCardOtp(false)}
                  className="rounded-xl border border-slate-300 py-2.5 text-xs font-extrabold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmCardOtp(true)}
                  className="rounded-xl bg-[#16A34A] py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Approve Payment
                </button>
              </div>
            </div>
          )}

          {step === 'netbanking' && pendingSession && (
            <div className="space-y-4 py-2">
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-blue-900">
                  <Building2 className="h-4 w-4" />
                  <p className="text-xs font-extrabold">{selectedBank} · Sandbox Bank Portal</p>
                </div>
                <p className="text-xs text-blue-800 tabular-nums">
                  Authorize debit of <strong>₹{pendingSession.amount_inr.toLocaleString('en-IN')}</strong> to Twiggy Genie.
                </p>
              </div>
              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
                  {error}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmNetbanking(false)}
                  className="rounded-xl border border-slate-300 py-2.5 text-xs font-extrabold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel &amp; Return
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleConfirmNetbanking(true)}
                  className="rounded-xl bg-[#16A34A] py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  Authorize &amp; Pay
                </button>
              </div>
            </div>
          )}

          {step === 'form' && (
            <>
              {/* Wallet top-up amount selector */}
              {!isOrder && (
                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-slate-700">
                    Choose amount (₹50 – ₹10,000)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[200, 500, 1000, 2000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTopupAmount(preset)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold tabular-nums border cursor-pointer ${
                          effectiveAmount === preset
                            ? 'border-[#FC8019] bg-orange-50 text-[#FC8019]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        ₹{preset.toLocaleString('en-IN')}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={50}
                    max={10000}
                    step={1}
                    value={topupAmount}
                    onChange={(e) => setTopupAmount(Number(e.target.value))}
                    aria-label="Custom wallet top-up amount"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-[#FC8019] focus:bg-white"
                  />
                </div>
              )}

              {/* Payment method selector */}
              <div className="space-y-2">
                <p className="text-xs font-extrabold text-slate-700">Payment Method</p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'UPI', label: 'UPI', sub: 'GPay · PhonePe · ID', icon: Smartphone },
                      { id: 'CARD', label: 'Card', sub: 'Visa · MC · RuPay', icon: CreditCard },
                      { id: 'NETBANKING', label: 'NetBanking', sub: 'Indian Banks', icon: Building2 },
                      ...(isOrder
                        ? [
                            {
                              id: 'WALLET' as const,
                              label: 'Twiggy Wallet',
                              sub: `Bal ₹${walletBalance.toLocaleString('en-IN')}`,
                              icon: Wallet,
                            },
                            { id: 'COD' as const, label: 'Cash on Delivery', sub: 'Pay at door', icon: Truck },
                          ]
                        : []),
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = method === opt.id;
                    const disabledWallet = opt.id === 'WALLET' && !walletEnough;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setMethod(opt.id);
                          setError('');
                        }}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                          active
                            ? 'border-[#FC8019] bg-orange-50/70 ring-1 ring-[#FC8019]'
                            : disabledWallet
                              ? 'border-amber-200 bg-amber-50/50'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#FC8019]' : 'text-slate-500'}`} />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">{opt.label}</p>
                          <p className={`text-[10px] font-semibold truncate tabular-nums ${disabledWallet ? 'text-amber-700' : 'text-slate-500'}`}>
                            {disabledWallet ? `${opt.sub} · Low` : opt.sub}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Razorpay live-test hint when keys are configured */}
              {config?.razorpay_enabled && method !== 'WALLET' && method !== 'COD' ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                    Razorpay Test Mode Ready
                  </div>
                  <p className="text-[11px] text-emerald-800">
                    Clicking pay opens the real Razorpay Test Checkout sheet. Test UPI IDs like{' '}
                    <code>success@razorpay</code> or <code>failure@razorpay</code> are supported.
                  </p>
                </div>
              ) : (
                <>
                  {method === 'UPI' && (
                    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5">
                      <div className="grid grid-cols-3 gap-1.5">
                        {UPI_APPS.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => {
                              setUseCustomUpi(false);
                              setSelectedUpiApp(app.id);
                              setError('');
                            }}
                            className={`rounded-xl border py-2 text-[11px] font-extrabold cursor-pointer ${
                              !useCustomUpi && selectedUpiApp === app.id
                                ? 'border-[#FC8019] bg-white text-[#FC8019] shadow-xs'
                                : 'border-slate-200 bg-white/70 text-slate-700 hover:bg-white'
                            }`}
                          >
                            {app.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setUseCustomUpi((v) => !v)}
                        className="text-[11px] font-bold text-[#FC8019] hover:underline cursor-pointer"
                      >
                        {useCustomUpi ? '← Back to UPI apps' : '+ Enter custom UPI ID (try failure@test)'}
                      </button>
                      {useCustomUpi && (
                        <input
                          type="text"
                          value={customUpi}
                          onChange={(e) => setCustomUpi(e.target.value)}
                          placeholder="name@okhdfcbank or failure@test"
                          aria-label="Custom UPI ID"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#FC8019]"
                        />
                      )}
                    </div>
                  )}

                  {method === 'CARD' && (
                    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                        <span>Card Details (Luhn validated)</span>
                        <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-800">
                          {detectedBrand}
                        </span>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                        placeholder="4111 1111 1111 1111"
                        aria-label="Card number"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold tabular-nums outline-none focus:border-[#FC8019]"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="MM/YY"
                          maxLength={5}
                          aria-label="Card expiry"
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold tabular-nums outline-none focus:border-[#FC8019]"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="CVV"
                          maxLength={4}
                          aria-label="Card CVV"
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold tabular-nums outline-none focus:border-[#FC8019]"
                        />
                      </div>
                      <input
                        type="text"
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        placeholder="Name on card"
                        aria-label="Name on card"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-[#FC8019]"
                      />
                      <p className="text-[10px] text-slate-500">
                        Only card brand, last 4 digits, and expiry are kept — full number and CVV are never stored.
                      </p>
                    </div>
                  )}

                  {method === 'NETBANKING' && (
                    <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5">
                      <label className="text-[11px] font-bold text-slate-600 block">
                        Select your bank
                      </label>
                      <select
                        value={selectedBank}
                        onChange={(e) => setSelectedBank(e.target.value)}
                        aria-label="Select bank"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold outline-none focus:border-[#FC8019]"
                      >
                        {(config?.banks ?? ['HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Axis Bank', 'Kotak Mahindra Bank']).map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              {method === 'WALLET' && isOrder && !walletEnough && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900 space-y-1.5">
                    <p>
                      Short by <strong className="tabular-nums">₹{walletShortfall}</strong> in your Twiggy Wallet.
                    </p>
                    {onSwitchToWalletTopup && (
                      <button
                        type="button"
                        onClick={() => onSwitchToWalletTopup(Math.max(50, walletShortfall))}
                        className="font-extrabold text-[#FC8019] hover:underline cursor-pointer"
                      >
                        Top up via UPI / Card →
                      </button>
                    )}
                  </div>
                </div>
              )}

              {error && (
                <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-[#DC2626]">
                  {error}
                </p>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {step === 'form' && (
          <div className="border-t border-slate-100 px-5 py-4 bg-white shrink-0">
            <button
              type="button"
              disabled={busy || (method === 'WALLET' && isOrder && !walletEnough)}
              onClick={() => void handlePrimarySubmit()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[#16A34A] py-3.5 text-sm font-extrabold text-white shadow-md shadow-emerald-600/20 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer tabular-nums"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {method === 'COD'
                ? `Place COD Order · ₹${effectiveAmount.toLocaleString('en-IN')}`
                : isOrder
                  ? `Pay ₹${effectiveAmount.toLocaleString('en-IN')}`
                  : `Verify & Add ₹${effectiveAmount.toLocaleString('en-IN')}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
