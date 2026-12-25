import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Home,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CartSummary,
  CouponEvaluation,
  OrderPreview,
  PaymentMethod,
  PublicUser,
  SavedCard,
  UserAddress,
} from '../types';
import { getDishImage } from '../lib/foodImages';
import { AddressForm, type AddressFormValues } from './AddressForm';
import { AddCardForm, type SafeCardPayload } from './AddCardForm';
import { CouponSheet } from './CouponSheet';
import { SafeFoodImage } from './SafeFoodImage';

const UPI_APPS = [
  { id: 'Google Pay', short: 'GPay', accent: 'border-blue-200 bg-blue-50/70 text-blue-700' },
  { id: 'PhonePe', short: 'PhonePe', accent: 'border-purple-200 bg-purple-50/70 text-purple-700' },
  { id: 'Paytm', short: 'Paytm', accent: 'border-sky-200 bg-sky-50/70 text-sky-700' },
] as const;

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/;

function FssaiDot({ type }: { type: 'veg' | 'egg' | 'nonveg' }) {
  const border =
    type === 'veg'
      ? 'border-[#16A34A]'
      : type === 'egg'
        ? 'border-amber-500'
        : 'border-[#DC2626]';
  const fill =
    type === 'veg'
      ? 'bg-[#16A34A]'
      : type === 'egg'
        ? 'bg-amber-500'
        : 'bg-[#DC2626]';
  return (
    <span
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] ${border}`}
      aria-label={type}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${fill}`} />
    </span>
  );
}

function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, secondsLeft);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function addressIcon(label: string) {
  const l = label.toLowerCase();
  if (l === 'home') return Home;
  if (l === 'work' || l === 'office') return Briefcase;
  return MapPin;
}

interface Props {
  open: boolean;
  user: PublicUser | null;
  selectedCity: string;
  cart: CartSummary | null;
  preview: OrderPreview | null;
  busyDishId: string | null;
  previewLoading: boolean;
  placeLoading: boolean;
  // Saved addresses
  addresses: UserAddress[];
  selectedAddressId: string | null;
  onSelectAddress: (id: string) => void;
  onCreateAddress: (values: AddressFormValues) => Promise<void>;
  // Coupons
  coupons: CouponEvaluation[];
  appliedCoupon: string | null;
  onApplyCoupon: (code: string) => void;
  onRemoveCoupon: () => void;
  // Wallet & Cards & Payment
  walletBalance: number;
  walletBusy: boolean;
  onTopupWallet: (amount: number) => Promise<void>;
  savedCards: SavedCard[];
  onCreateCard: (card: SafeCardPayload) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
  paymentMethod: PaymentMethod;
  onChangePaymentMethod: (method: PaymentMethod) => void;
  // Actions
  onClose: () => void;
  onUpdateQty: (dishId: string, quantity: number) => void;
  onRemove: (dishId: string) => void;
  onPreviewOrder: () => void;
  onClearPreview: () => void;
  onPlaceOrder: (payload: {
    confirmation_id: string;
    high_value_confirmed?: boolean;
    payment_method: PaymentMethod;
    upi_app?: string;
    upi_id?: string;
    card_id?: string;
    verified_payment_id?: string;
    payment_label?: string;
  }) => void;
  onOpenPaymentGateway?: (suggestedMethod: PaymentMethod) => void;
  onOpenAuth: () => void;
  onOpenGenie: (prompt?: string) => void;
}

export function CartDrawer({
  open,
  user,
  selectedCity,
  cart,
  preview,
  busyDishId,
  previewLoading,
  placeLoading,
  addresses,
  selectedAddressId,
  onSelectAddress,
  onCreateAddress,
  coupons,
  appliedCoupon,
  onApplyCoupon,
  onRemoveCoupon,
  walletBalance,
  walletBusy,
  onTopupWallet,
  savedCards,
  onCreateCard,
  onDeleteCard,
  paymentMethod,
  onChangePaymentMethod,
  onClose,
  onUpdateQty,
  onRemove,
  onPreviewOrder,
  onClearPreview,
  onPlaceOrder,
  onOpenPaymentGateway,
  onOpenAuth,
  onOpenGenie,
}: Props) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [highValueChecked, setHighValueChecked] = useState(false);

  // Local sub-UI state
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [couponSheetOpen, setCouponSheetOpen] = useState(false);
  const [showAddCard, setShowAddCard] = useState(false);
  const [savingCard, setSavingCard] = useState(false);

  // Payment details state
  const [upiApp, setUpiApp] = useState<string>('Google Pay');
  const [useCustomUpi, setUseCustomUpi] = useState(false);
  const [customUpiId, setCustomUpiId] = useState('');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState('');
  const [upiVerifying, setUpiVerifying] = useState(false);
  const verifyTimerRef = useRef<number | null>(null);

  // Keep selected card valid
  useEffect(() => {
    if (savedCards.length === 0) {
      setSelectedCardId(null);
      return;
    }
    if (!selectedCardId || !savedCards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(savedCards[0].id);
    }
  }, [savedCards, selectedCardId]);

  useEffect(() => {
    setHighValueChecked(false);
    setPaymentError('');
    if (!preview?.expires_at) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      const target = new Date(preview.expires_at).getTime();
      const diff = Math.max(0, Math.floor((target - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [preview?.confirmation_id, preview?.expires_at]);

  useEffect(() => {
    return () => {
      if (verifyTimerRef.current) window.clearTimeout(verifyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setShowAddAddress(false);
      setShowAddCard(false);
      setPaymentError('');
      setUpiVerifying(false);
      if (verifyTimerRef.current) {
        window.clearTimeout(verifyTimerRef.current);
        verifyTimerRef.current = null;
      }
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !couponSheetOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, couponSheetOpen]);

  const restaurantNames = useMemo(() => {
    return Array.from(new Set((cart?.items ?? []).map((i) => i.restaurant.name)));
  }, [cart]);

  if (!open) return null;

  const isEmpty = !cart || cart.items.length === 0;
  const previewExpired = Boolean(preview && secondsLeft <= 0);
  const needsHighValueClick = Boolean(preview?.requires_high_value_confirm);

  const payableTotal = preview && !previewExpired ? preview.total : cart?.pricing.total ?? 0;
  const walletInsufficient = walletBalance < payableTotal;
  const couponDiscount = cart?.pricing.coupon_discount ?? 0;
  const activeCouponCode = cart?.pricing.coupon_code ?? null;
  const nextCoupon = coupons.find((c) => !c.eligible && c.amount_needed > 0);

  const handleSaveNewAddress = async (values: AddressFormValues) => {
    setSavingAddress(true);
    try {
      await onCreateAddress(values);
      setShowAddAddress(false);
    } finally {
      setSavingAddress(false);
    }
  };

  const handleSaveNewCard = async (card: SafeCardPayload) => {
    setSavingCard(true);
    try {
      await onCreateCard(card);
      setShowAddCard(false);
      onChangePaymentMethod('CARD');
    } finally {
      setSavingCard(false);
    }
  };

  const handleFinalPayClick = () => {
    if (!preview || previewExpired) return;
    setPaymentError('');

    if (paymentMethod === 'UPI' && useCustomUpi) {
      if (!UPI_ID_REGEX.test(customUpiId.trim())) {
        setPaymentError('Enter a valid UPI ID (e.g. name@okaxis or 9876543210@ybl).');
        return;
      }
    }

    if (paymentMethod === 'WALLET' && walletInsufficient) {
      setPaymentError(
        `Wallet balance is ₹${walletBalance.toLocaleString('en-IN')}. Top up to pay ₹${payableTotal.toLocaleString('en-IN')}.`
      );
      return;
    }

    if (paymentMethod === 'CARD' && !selectedCardId) {
      setPaymentError('Select or add a card to pay by card.');
      return;
    }

    if (paymentMethod === 'COD' || paymentMethod === 'WALLET') {
      onPlaceOrder({
        confirmation_id: preview.confirmation_id,
        high_value_confirmed: highValueChecked || undefined,
        payment_method: paymentMethod,
      });
      return;
    }

    if (onOpenPaymentGateway) {
      onOpenPaymentGateway(paymentMethod);
      return;
    }

    onPlaceOrder({
      confirmation_id: preview.confirmation_id,
      high_value_confirmed: highValueChecked || undefined,
      payment_method: paymentMethod,
      upi_app: paymentMethod === 'UPI' && !useCustomUpi ? upiApp : undefined,
      upi_id: paymentMethod === 'UPI' && useCustomUpi ? customUpiId.trim() : undefined,
      card_id: paymentMethod === 'CARD' ? selectedCardId ?? undefined : undefined,
    });
  };

  const needsAddressBeforeReview = addresses.length === 0 && (!user?.address || user.address.trim().length < 4);
  const placeDisabled =
    placeLoading ||
    upiVerifying ||
    (needsHighValueClick && !highValueChecked) ||
    (paymentMethod === 'WALLET' && walletInsufficient) ||
    (paymentMethod === 'CARD' && !selectedCardId);

  const payButtonLabel = () => {
    if (upiVerifying) return `Verifying ${useCustomUpi ? customUpiId.trim() : upiApp}…`;
    if (placeLoading) return 'Placing your order…';
    const amt = `₹${preview?.total.toLocaleString('en-IN') ?? ''}`;
    if (paymentMethod === 'COD') return `Place COD Order · ${amt}`;
    if (paymentMethod === 'WALLET') return `Pay via Wallet · ${amt}`;
    if (paymentMethod === 'CARD') return `Pay by Card · ${amt}`;
    return `Pay ${amt} via UPI`;
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Your Cart">
      <div
        className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-[460px] flex-col bg-white shadow-2xl animate-drawer-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-[#FC8019] shrink-0">
              <ShoppingBag className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900">Your Cart</h2>
              {!isEmpty && (
                <p className="truncate text-xs text-slate-500">
                  {restaurantNames.join(', ')} · ~{cart.eta_minutes} mins
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {!user ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12 space-y-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-orange-50 text-[#FC8019]">
                <ShoppingBag className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">Sign in to build your cart</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  We check every dish against your diet and allergen preferences before adding it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="rounded-full bg-[#FC8019] px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#E86D0A] cursor-pointer"
              >
                Sign In / Create Account
              </button>
            </div>
          ) : isEmpty ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12 space-y-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <ShoppingBag className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">Your cart is empty</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Browse our kitchens or ask Genie for quick recommendations matched to your taste.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenGenie();
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FC8019] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#E86D0A] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask Genie for Ideas
              </button>
            </div>
          ) : (
            <>
              {/* Safety status pill */}
              <div
                className={`flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${
                  cart.safety_status === 'SAFE'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
                    : 'bg-red-50 text-[#DC2626] border border-red-200'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {cart.safety_status === 'SAFE' ? (
                    <ShieldCheck className="h-4 w-4 text-[#16A34A] shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  {cart.safety_status === 'SAFE'
                    ? 'Diet & Allergen Safe'
                    : 'Action needed before ordering'}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums opacity-85">
                  <Clock className="h-3 w-3" />
                  ~{cart.eta_minutes} min
                </span>
              </div>

              {cart.safety_issues.length > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-[#DC2626] space-y-1">
                  {cart.safety_issues.map((issue, i) => (
                    <p key={i} className="font-medium">
                      • {issue}
                    </p>
                  ))}
                </div>
              )}

              {/* Items */}
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white">
                {cart.items.map((item) => {
                  const busy = busyDishId === item.dish_id;
                  return (
                    <div key={item.dish_id} className="flex items-start gap-3 p-3.5">
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                        <SafeFoodImage
                          src={getDishImage(item.dish.name, item.restaurant.cuisine, item.dish_id)}
                          alt={item.dish.name}
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <FssaiDot type={item.dish.veg_type} />
                          <p className="truncate text-sm font-bold text-slate-900">
                            {item.dish.name}
                          </p>
                        </div>
                        <p className="truncate text-[11px] text-slate-500">
                          {item.restaurant.name}
                        </p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                            ₹{item.line_total.toLocaleString('en-IN')}
                          </span>

                          <div className="flex items-center gap-1.5">
                            <div className="inline-flex h-7 items-center rounded-lg border border-slate-200 bg-slate-50">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                                aria-label={`Decrease ${item.dish.name}`}
                                className="flex h-full w-6 items-center justify-center text-[#16A34A] hover:bg-emerald-50 rounded-l-lg cursor-pointer disabled:opacity-40"
                              >
                                <Minus className="h-3 w-3" strokeWidth={2.5} />
                              </button>
                              <span className="w-6 text-center text-xs font-extrabold text-slate-900 tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={busy || item.quantity >= 50}
                                onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                                aria-label={`Increase ${item.dish.name}`}
                                className="flex h-full w-6 items-center justify-center text-[#16A34A] hover:bg-emerald-50 rounded-r-lg cursor-pointer disabled:opacity-40"
                              >
                                <Plus className="h-3 w-3" strokeWidth={2.5} />
                              </button>
                            </div>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onRemove(item.dish_id)}
                              aria-label={`Remove ${item.dish.name}`}
                              className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Saved Delivery Address Section */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                    <MapPin className="h-3.5 w-3.5 text-[#FC8019]" />
                    {addresses.length === 0 ? 'Where should we deliver?' : 'Deliver to'}
                  </span>
                  {addresses.length > 0 && !showAddAddress && (
                    <button
                      type="button"
                      onClick={() => setShowAddAddress(true)}
                      className="text-[11px] font-bold text-[#FC8019] hover:underline cursor-pointer"
                    >
                      + Add new
                    </button>
                  )}
                </div>

                {addresses.length === 0 || showAddAddress ? (
                  <AddressForm
                    defaultName={user.name}
                    defaultPhone={user.phone ?? ''}
                    defaultCity={selectedCity === 'All Cities' ? user.city : selectedCity}
                    saving={savingAddress}
                    submitLabel="Save & Deliver Here"
                    onCancel={addresses.length > 0 ? () => setShowAddAddress(false) : undefined}
                    onSubmit={handleSaveNewAddress}
                  />
                ) : (
                  <div className="space-y-1.5">
                    {addresses.map((addr) => {
                      const Icon = addressIcon(addr.label);
                      const selected = selectedAddressId === addr.id;
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => onSelectAddress(addr.id)}
                          className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                            selected
                              ? 'border-[#FC8019] bg-orange-50/50'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              selected
                                ? 'bg-[#FC8019] text-white'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-extrabold text-slate-900">
                                {addr.label}
                              </span>
                              {addr.is_default && (
                                <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-[#16A34A]">
                                  Default
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[11px] text-slate-600 mt-0.5">
                              {addr.address_line}
                              {addr.landmark ? `, ${addr.landmark}` : ''}, {addr.city}
                              {addr.pincode ? ` - ${addr.pincode}` : ''}
                            </p>
                          </div>
                          <span
                            className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${
                              selected
                                ? 'border-[#FC8019] bg-[#FC8019] ring-2 ring-inset ring-white'
                                : 'border-slate-300'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Opt-in Coupons Bar */}
              <div className="rounded-2xl border border-dashed border-orange-300 bg-orange-50/40 p-3.5">
                {activeCouponCode && couponDiscount > 0 ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A34A] mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#16A34A] tabular-nums">
                          {activeCouponCode} APPLIED — You saved ₹
                          {couponDiscount.toLocaleString('en-IN')}!
                        </p>
                        <button
                          type="button"
                          onClick={() => setCouponSheetOpen(true)}
                          className="text-[11px] font-semibold text-slate-600 underline hover:text-slate-900 cursor-pointer"
                        >
                          View other offers
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onRemoveCoupon}
                      className="rounded-full border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#DC2626] hover:bg-red-50 shrink-0 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCouponSheetOpen(true)}
                    className="flex w-full items-center justify-between gap-2 text-left cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[#FC8019] shadow-xs border border-orange-100">
                        <Tag className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 group-hover:text-[#FC8019] transition">
                          Apply Coupon
                        </p>
                        <p className="truncate text-[11px] text-slate-600 tabular-nums">
                          {appliedCoupon && cart.pricing.coupon_message
                            ? cart.pricing.coupon_message
                            : nextCoupon
                              ? `Add ₹${nextCoupon.amount_needed.toLocaleString('en-IN')} more to unlock ${nextCoupon.code} (₹${nextCoupon.discount_amount} off)`
                              : 'Browse available offers & wallet savings'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-[#FC8019]" />
                  </button>
                )}
              </div>

              {/* Bill breakdown */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5 text-xs">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Bill Details
                </h3>
                <div className="flex justify-between text-slate-600">
                  <span>Item Total</span>
                  <span className="font-semibold tabular-nums">
                    ₹{cart.pricing.subtotal.toLocaleString('en-IN')}
                  </span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-[#16A34A] font-bold">
                    <span>Coupon Discount ({activeCouponCode})</span>
                    <span className="tabular-nums">
                      -₹{couponDiscount.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>Delivery Fee</span>
                  <span className="font-semibold tabular-nums">
                    {cart.pricing.delivery_fee === 0
                      ? 'FREE'
                      : `₹${cart.pricing.delivery_fee.toLocaleString('en-IN')}`}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Taxes (5% GST)</span>
                  <span className="font-semibold tabular-nums">
                    ₹{cart.pricing.tax.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="border-t border-dashed border-slate-200 pt-2.5 flex justify-between text-sm font-extrabold text-slate-900">
                  <span>To Pay</span>
                  <span className="tabular-nums">
                    ₹{cart.pricing.total.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Payment Method Picker */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Payment Method
                  </h3>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[9px] font-bold text-slate-500">
                    Simulated · No real charge
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'UPI', label: 'UPI', sub: 'GPay · PhonePe', icon: Smartphone },
                      {
                        id: 'WALLET',
                        label: 'Twiggy Wallet',
                        sub: `₹${walletBalance.toLocaleString('en-IN')}`,
                        icon: Wallet,
                      },
                      { id: 'CARD', label: 'Card', sub: `${savedCards.length} saved`, icon: CreditCard },
                      { id: 'COD', label: 'Cash on Delivery', sub: 'Pay at door', icon: Banknote },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = paymentMethod === opt.id;
                    const disabled = opt.id === 'WALLET' && walletInsufficient;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          onChangePaymentMethod(opt.id);
                          setPaymentError('');
                        }}
                        className={`flex items-center gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                          active
                            ? 'border-[#FC8019] bg-orange-50/60'
                            : disabled
                              ? 'border-amber-200 bg-amber-50/40'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            active ? 'bg-[#FC8019] text-white' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {opt.label}
                          </p>
                          <p
                            className={`text-[10px] font-semibold tabular-nums truncate ${
                              disabled ? 'text-amber-700' : 'text-slate-500'
                            }`}
                          >
                            {disabled ? `${opt.sub} · Low` : opt.sub}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* UPI sub-options */}
                {paymentMethod === 'UPI' && (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-3 gap-1.5">
                      {UPI_APPS.map((app) => {
                        const selected = !useCustomUpi && upiApp === app.id;
                        return (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => {
                              setUseCustomUpi(false);
                              setUpiApp(app.id);
                              setPaymentError('');
                            }}
                            className={`rounded-xl border px-2 py-2 text-[11px] font-extrabold transition cursor-pointer ${
                              selected
                                ? `${app.accent} ring-1 ring-current`
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {app.short}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setUseCustomUpi((v) => !v);
                        setPaymentError('');
                      }}
                      className="text-[11px] font-bold text-[#FC8019] hover:underline cursor-pointer"
                    >
                      {useCustomUpi ? '← Back to quick UPI apps' : '+ Enter other UPI ID'}
                    </button>

                    {useCustomUpi && (
                      <input
                        type="text"
                        value={customUpiId}
                        onChange={(e) => {
                          setCustomUpiId(e.target.value);
                          setPaymentError('');
                        }}
                        placeholder="yourname@okaxis or 9876543210@ybl"
                        aria-label="UPI ID"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-[#FC8019] focus:bg-white"
                      />
                    )}
                  </div>
                )}

                {/* Wallet sub-options */}
                {paymentMethod === 'WALLET' && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600">Available balance</span>
                      <span
                        className={`font-extrabold tabular-nums ${
                          walletInsufficient ? 'text-[#DC2626]' : 'text-[#16A34A]'
                        }`}
                      >
                        ₹{walletBalance.toLocaleString('en-IN')}
                      </span>
                    </div>
                    {walletInsufficient && (
                      <p className="text-[11px] font-semibold text-amber-800">
                        Short by ₹
                        {Math.ceil(payableTotal - walletBalance).toLocaleString('en-IN')}. Add money
                        via UPI, Card, or NetBanking:
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={walletBusy}
                      onClick={() => void onTopupWallet(Math.max(50, Math.ceil(payableTotal - walletBalance) || 500))}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#FC8019] bg-white px-3.5 py-1.5 text-[11px] font-extrabold text-[#FC8019] hover:bg-orange-50 disabled:opacity-50 cursor-pointer"
                    >
                      {walletBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                      Add Money to Wallet (UPI / Card)
                    </button>
                  </div>
                )}

                {/* Card sub-options */}
                {paymentMethod === 'CARD' && (
                  <div className="space-y-2 pt-1">
                    {savedCards.map((card) => {
                      const active = selectedCardId === card.id;
                      const exp = `${String(card.exp_month).padStart(2, '0')}/${String(card.exp_year).slice(-2)}`;
                      return (
                        <div
                          key={card.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                            active
                              ? 'border-[#FC8019] bg-orange-50/50'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCardId(card.id);
                              setPaymentError('');
                            }}
                            className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer"
                          >
                            <CreditCard
                              className={`h-4 w-4 shrink-0 ${
                                active ? 'text-[#FC8019]' : 'text-slate-400'
                              }`}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-slate-900 tabular-nums truncate">
                                {card.card_brand} •••• {card.last4}
                                {card.nickname ? ` · ${card.nickname}` : ''}
                              </p>
                              <p className="text-[10px] text-slate-500 tabular-nums">
                                Exp {exp} · {card.holder_name}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteCard(card.id)}
                            aria-label={`Delete card ending in ${card.last4}`}
                            className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}

                    {showAddCard || savedCards.length === 0 ? (
                      <AddCardForm
                        saving={savingCard}
                        onCancel={savedCards.length > 0 ? () => setShowAddCard(false) : undefined}
                        onSubmit={handleSaveNewCard}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowAddCard(true)}
                        className="text-[11px] font-bold text-[#FC8019] hover:underline cursor-pointer"
                      >
                        + Add New Card
                      </button>
                    )}
                  </div>
                )}

                {/* COD note */}
                {paymentMethod === 'COD' && (
                  <p className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] text-slate-600">
                    Pay ₹{payableTotal.toLocaleString('en-IN')} in cash or UPI to your delivery
                    partner upon arrival.
                  </p>
                )}

                {paymentError && (
                  <p className="rounded-xl bg-red-50 px-3 py-2 text-[11px] font-semibold text-[#DC2626]">
                    {paymentError}
                  </p>
                )}
              </div>

              {cart.pricing.exceeds_user_budget && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                  <span>
                    This total exceeds your saved budget of{' '}
                    <strong className="tabular-nums">₹{user.default_budget}</strong>. You can still
                    proceed after reviewing.
                  </span>
                </div>
              )}

              {/* Step 2 Review Card */}
              {preview && (
                <div className="rounded-2xl border-2 border-[#FC8019]/40 bg-orange-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900">
                      Order Review Ready
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        previewExpired
                          ? 'bg-red-100 text-[#DC2626]'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {previewExpired ? 'Expired' : formatCountdown(secondsLeft)}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Price locked for 5 minutes for{' '}
                    <strong className="text-slate-900">{preview.delivery_address}</strong>.
                  </p>

                  {needsHighValueClick && !previewExpired && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
                      <div className="flex items-start gap-2 text-xs font-bold text-amber-900">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                        <span>High-Value Order Check (Over ₹2,000)</span>
                      </div>
                      <p className="text-[11px] text-amber-800 leading-snug">
                        Orders above ₹2,000 require one extra confirmation before placing.
                      </p>
                      <button
                        type="button"
                        onClick={() => setHighValueChecked((v) => !v)}
                        className={`w-full rounded-lg border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                          highValueChecked
                            ? 'border-[#16A34A] bg-emerald-50 text-[#16A34A]'
                            : 'border-amber-400 bg-white text-amber-900 hover:bg-amber-100/60'
                        }`}
                      >
                        {highValueChecked
                          ? 'Confirmed: Yes, I approve this order over ₹2,000'
                          : 'Yes, I want to place an order over ₹2,000'}
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>Ref: {preview.confirmation_id.slice(0, 12)}</span>
                    <button
                      type="button"
                      onClick={onClearPreview}
                      className="font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                    >
                      Edit cart
                    </button>
                  </div>
                </div>
              )}

              {/* UPI verification overlay card */}
              {upiVerifying && (
                <div className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-bold text-blue-900">
                  <Loader2 className="h-4.5 w-4.5 shrink-0 animate-spin text-blue-600" />
                  <div>
                    <p>Awaiting approval · Verifying payment…</p>
                    <p className="text-[10px] font-medium text-blue-700">
                      Simulated {useCustomUpi ? customUpiId.trim() : upiApp} confirmation
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Footer CTA */}
        {user && !isEmpty && (
          <div className="border-t border-slate-100 bg-white p-4 shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
            {!preview || previewExpired ? (
              <button
                type="button"
                disabled={previewLoading || cart.safety_status !== 'SAFE' || needsAddressBeforeReview}
                onClick={onPreviewOrder}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#FC8019] px-5 py-3.5 text-sm font-extrabold text-white shadow-md shadow-orange-500/25 transition hover:bg-[#E86D0A] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {previewLoading
                  ? 'Reviewing safety & prices…'
                  : needsAddressBeforeReview
                    ? 'Add Delivery Address Above'
                    : previewExpired
                      ? 'Refresh Order Review'
                      : `Preview & Review · ₹${cart.pricing.total.toLocaleString('en-IN')}`}
                {!previewLoading && !needsAddressBeforeReview && <ArrowRight className="h-4 w-4" />}
              </button>
            ) : (
              <button
                type="button"
                disabled={placeDisabled}
                onClick={handleFinalPayClick}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#16A34A] px-5 py-3.5 text-sm font-extrabold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer tabular-nums"
              >
                {(placeLoading || upiVerifying) && <Loader2 className="h-4 w-4 animate-spin" />}
                {payButtonLabel()}
              </button>
            )}
          </div>
        )}
      </aside>

      <CouponSheet
        open={couponSheetOpen}
        subtotal={cart?.pricing.subtotal ?? 0}
        coupons={coupons}
        appliedCode={activeCouponCode}
        onClose={() => setCouponSheetOpen(false)}
        onApply={onApplyCoupon}
        onRemove={onRemoveCoupon}
      />
    </div>
  );
}
