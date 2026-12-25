import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Briefcase,
  CreditCard,
  Home,
  Loader2,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  ALLERGEN_OPTIONS,
  CITIES,
  DIET_OPTIONS,
  type Diet,
  type PublicUser,
  type SavedCard,
  type UserAddress,
  type WalletTransaction,
} from '../types';
import { AddressForm, type AddressFormValues } from './AddressForm';
import { AddCardForm, type SafeCardPayload } from './AddCardForm';

export type ProfileTab = 'location' | 'addresses' | 'wallet' | 'cards';

interface Props {
  open: boolean;
  initialTab?: ProfileTab;
  user: PublicUser | null;
  selectedCity: string;
  saving: boolean;
  // Addresses
  addresses: UserAddress[];
  onCreateAddress: (values: AddressFormValues) => Promise<void>;
  onSetDefaultAddress: (id: string) => Promise<void>;
  onDeleteAddress: (id: string) => Promise<void>;
  // Wallet
  walletBalance: number;
  walletTransactions: WalletTransaction[];
  walletBusy: boolean;
  onTopupWallet: (amount: number) => Promise<void>;
  // Cards
  savedCards: SavedCard[];
  onCreateCard: (card: SafeCardPayload) => Promise<void>;
  onDeleteCard: (id: string) => Promise<void>;
  // Actions
  onClose: () => void;
  onSelectCity: (city: string) => void;
  onSaveProfile: (patch: {
    city: string;
    address: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }) => Promise<void>;
}

function addressIcon(label: string) {
  const l = label.toLowerCase();
  if (l === 'home') return Home;
  if (l === 'work' || l === 'office') return Briefcase;
  return MapPin;
}

function formatTxTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function LocationProfileModal({
  open,
  initialTab = 'location',
  user,
  selectedCity,
  saving,
  addresses,
  onCreateAddress,
  onSetDefaultAddress,
  onDeleteAddress,
  walletBalance,
  walletTransactions,
  walletBusy,
  onTopupWallet,
  savedCards,
  onCreateCard,
  onDeleteCard,
  onClose,
  onSelectCity,
  onSaveProfile,
}: Props) {
  const [tab, setTab] = useState<ProfileTab>(initialTab);
  const [city, setCity] = useState(user?.city || selectedCity || 'Bengaluru');
  const [address, setAddress] = useState(user?.address || '');
  const [diet, setDiet] = useState<Diet>(user?.diet || 'nonveg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens || []);
  const [budget, setBudget] = useState(user?.default_budget ?? 1000);
  const [error, setError] = useState('');

  const [showAddAddress, setShowAddAddress] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [showAddCard, setShowAddCard] = useState(false);
  const [savingCard, setSavingCard] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab(user ? initialTab : 'location');
    setCity(user?.city || selectedCity || 'Bengaluru');
    setAddress(user?.address || '');
    setDiet(user?.diet || 'nonveg');
    setAllergens(user?.allergens || []);
    setBudget(user?.default_budget ?? 1000);
    setError('');
    setShowAddAddress(false);
    setShowAddCard(false);
  }, [open, initialTab, user, selectedCity]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleAllergen = (id: string) => {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!user) {
      onSelectCity(city);
      onClose();
      return;
    }
    try {
      await onSaveProfile({
        city,
        address: address.trim() || `${city}`,
        diet,
        allergens,
        default_budget: Math.max(50, Math.min(50000, Number(budget) || 1000)),
      });
      onSelectCity(city);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update preferences.');
    }
  };

  const handleAddAddress = async (values: AddressFormValues) => {
    setSavingAddress(true);
    try {
      await onCreateAddress(values);
      setShowAddAddress(false);
    } finally {
      setSavingAddress(false);
    }
  };

  const handleAddCard = async (card: SafeCardPayload) => {
    setSavingCard(true);
    try {
      await onCreateCard(card);
      setShowAddCard(false);
    } finally {
      setSavingCard(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account and Preferences"
    >
      <div
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              {user ? 'Your Account & Preferences' : 'Choose your city'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {user
                ? 'Manage safety preferences, saved addresses, wallet, and cards.'
                : 'Explore kitchens delivering across 6 major Indian cities.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Tabs (signed-in only) */}
        {user && (
          <div className="px-6 pb-3">
            <div className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-100 p-1">
              {(
                [
                  { id: 'location', label: 'Safety' },
                  { id: 'addresses', label: `Addresses` },
                  { id: 'wallet', label: 'Wallet' },
                  { id: 'cards', label: 'Cards' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`rounded-xl py-1.5 text-[11px] font-bold transition cursor-pointer ${
                    tab === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 pb-6 pt-2">
          {/* TAB 1: Location & Food Safety */}
          {(!user || tab === 'location') && (
            <form onSubmit={handleSave} className="space-y-5">
              <div className="space-y-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <MapPin className="h-3.5 w-3.5 text-[#FC8019]" />
                  City
                </label>
                <div className="flex flex-wrap gap-2">
                  {!user && (
                    <button
                      type="button"
                      onClick={() => setCity('All Cities')}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        city === 'All Cities'
                          ? 'border-[#FC8019] bg-orange-50 text-[#FC8019]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      All Cities
                    </button>
                  )}
                  {CITIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCity(c)}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        city === c
                          ? 'border-[#FC8019] bg-orange-50 text-[#FC8019]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              {user && (
                <>
                  <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
                      Diet Preference
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {DIET_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDiet(opt.id)}
                          className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                            diet === opt.id
                              ? 'border-[#16A34A] bg-emerald-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <p
                            className={`text-xs font-bold ${
                              diet === opt.id ? 'text-[#16A34A]' : 'text-slate-900'
                            }`}
                          >
                            {opt.label}
                          </p>
                          <p className="text-[11px] text-slate-500">{opt.hint}</p>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-bold text-slate-800">Allergens to Block</span>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGEN_OPTIONS.map((alg) => {
                        const selected = allergens.includes(alg.id);
                        return (
                          <button
                            key={alg.id}
                            type="button"
                            onClick={() => toggleAllergen(alg.id)}
                            className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                              selected
                                ? 'border-[#DC2626] bg-[#DC2626] text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-red-200'
                            }`}
                          >
                            {alg.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="pref-budget" className="text-xs font-bold text-slate-800">
                      Typical Meal Budget (₹)
                    </label>
                    <input
                      id="pref-budget"
                      type="number"
                      min={50}
                      max={50000}
                      step={50}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 tabular-nums outline-none focus:border-[#FC8019] focus:bg-white"
                    />
                  </div>
                </>
              )}

              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-[#DC2626]">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full border border-slate-200 px-5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-[#FC8019] px-6 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#E86D0A] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving…' : user ? 'Save Preferences' : 'Show Restaurants'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: Saved Addresses */}
          {user && tab === 'addresses' && (
            <div className="space-y-4">
              {addresses.length === 0 && !showAddAddress && (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center space-y-2">
                  <MapPin className="mx-auto h-6 w-6 text-slate-400" />
                  <p className="text-xs font-bold text-slate-800">No saved addresses yet</p>
                  <p className="text-[11px] text-slate-500">
                    Add your home or work address for faster checkout and accurate delivery ETAs.
                  </p>
                </div>
              )}

              {addresses.map((addr) => {
                const Icon = addressIcon(addr.label);
                return (
                  <div
                    key={addr.id}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      addr.is_default
                        ? 'border-[#FC8019]/60 bg-orange-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white border border-slate-200 text-[#FC8019]">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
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
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                            {addr.address_line}
                            {addr.landmark ? `, ${addr.landmark}` : ''}, {addr.city}
                            {addr.pincode ? ` - ${addr.pincode}` : ''}
                          </p>
                          <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                            {addr.recipient_name} · +91 {addr.phone}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteAddress(addr.id)}
                        aria-label={`Delete ${addr.label} address`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {!addr.is_default && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => void onSetDefaultAddress(addr.id)}
                          className="text-[11px] font-bold text-[#FC8019] hover:underline cursor-pointer"
                        >
                          Set as default
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {showAddAddress ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <AddressForm
                    defaultName={user.name}
                    defaultPhone={user.phone ?? ''}
                    defaultCity={selectedCity === 'All Cities' ? user.city : selectedCity}
                    saving={savingAddress}
                    submitLabel="Save Address"
                    onCancel={() => setShowAddAddress(false)}
                    onSubmit={handleAddAddress}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAddAddress(true)}
                  className="w-full rounded-2xl border border-dashed border-[#FC8019] bg-orange-50/40 py-2.5 text-xs font-extrabold text-[#FC8019] hover:bg-orange-50 cursor-pointer"
                >
                  + Add New Address
                </button>
              )}
            </div>
          )}

          {/* TAB 3: Twiggy Wallet */}
          {user && tab === 'wallet' && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 p-5 text-white space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                      Twiggy Wallet Balance
                    </p>
                    <p className="text-3xl font-extrabold tabular-nums mt-1">
                      ₹{walletBalance.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10">
                    <Wallet className="h-5 w-5 text-[#FC8019]" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={walletBusy}
                    onClick={() => void onTopupWallet(500)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#FC8019] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#E86D0A] disabled:opacity-50 cursor-pointer"
                  >
                    {walletBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Add Money to Wallet
                  </button>
                  <span className="text-[10px] text-slate-300 ml-auto">
                    UPI · Card · NetBanking (Test Mode)
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Recent Transactions
                </h3>
                {walletTransactions.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                    No wallet transactions yet. Top up or pay via wallet to see activity here.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                    {walletTransactions.map((tx) => {
                      const isCredit = tx.type === 'CREDIT';
                      const isRefund = tx.type === 'REFUND';
                      const Icon = isRefund
                        ? RotateCcw
                        : isCredit
                          ? ArrowDownLeft
                          : ArrowUpRight;
                      return (
                        <div key={tx.id} className="flex items-center justify-between gap-3 px-3.5 py-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                                isCredit || isRefund
                                  ? 'bg-emerald-50 text-[#16A34A]'
                                  : 'bg-red-50 text-[#DC2626]'
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-900">
                                {tx.description}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {formatTxTime(tx.created_at)}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-xs font-extrabold tabular-nums shrink-0 ${
                              isCredit || isRefund ? 'text-[#16A34A]' : 'text-slate-900'
                            }`}
                          >
                            {isCredit || isRefund ? '+' : '-'}₹
                            {Number(tx.amount).toLocaleString('en-IN')}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: Saved Masked Cards */}
          {user && tab === 'cards' && (
            <div className="space-y-4">
              {savedCards.length === 0 && !showAddCard && (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center space-y-2">
                  <CreditCard className="mx-auto h-6 w-6 text-slate-400" />
                  <p className="text-xs font-bold text-slate-800">No saved cards</p>
                  <p className="text-[11px] text-slate-500">
                    Add a demo card — only brand, last 4 digits, and expiry are stored.
                  </p>
                </div>
              )}

              {savedCards.map((card) => {
                const exp = `${String(card.exp_month).padStart(2, '0')}/${String(card.exp_year).slice(-2)}`;
                return (
                  <div
                    key={card.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                        <CreditCard className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-slate-900 tabular-nums truncate">
                          {card.card_brand} •••• {card.last4}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate tabular-nums">
                          Exp {exp} · {card.holder_name}
                          {card.nickname ? ` · ${card.nickname}` : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteCard(card.id)}
                      aria-label={`Delete card ending in ${card.last4}`}
                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}

              {showAddCard ? (
                <AddCardForm
                  saving={savingCard}
                  onCancel={() => setShowAddCard(false)}
                  onSubmit={handleAddCard}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAddCard(true)}
                  className="w-full rounded-2xl border border-dashed border-[#FC8019] bg-orange-50/40 py-2.5 text-xs font-extrabold text-[#FC8019] hover:bg-orange-50 cursor-pointer"
                >
                  + Add New Card
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
