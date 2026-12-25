import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  CreditCard,
  LogOut,
  MapPin,
  Package,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { ALLERGEN_OPTIONS, type AppView, type PublicUser } from '../types';
import type { ProfileTab } from './LocationProfileModal';
import { TwiggyLogo } from './TwiggyLogo';

const DIET_LABELS: Record<PublicUser['diet'], string> = {
  veg: 'Veg',
  jain: 'Jain',
  eggetarian: 'Egg',
  nonveg: 'Non-Veg',
};

function formatAllergenBadge(list: string[]): string {
  if (!list || list.length === 0) return 'No Allergens';
  const names = list.map(
    (id) => ALLERGEN_OPTIONS.find((a) => a.id === id)?.label ?? id.replace(/_/g, ' ')
  );
  if (names.length === 1) return `No ${names[0]}`;
  return `No ${names[0]} +${names.length - 1}`;
}

interface Props {
  user: PublicUser | null;
  selectedCity: string;
  defaultAddressLabel?: string | null;
  walletBalance: number;
  view: AppView;
  searchQuery: string;
  cartCount: number;
  cartSubtotal: number;
  activeOrderCount: number;
  onGoHome: () => void;
  onSearchChange: (q: string) => void;
  onOpenLocation: (tab?: ProfileTab) => void;
  onOpenOrders: () => void;
  onOpenCart: () => void;
  onOpenGenie: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function Header({
  user,
  selectedCity,
  defaultAddressLabel,
  walletBalance,
  view,
  searchQuery,
  cartCount,
  cartSubtotal,
  activeOrderCount,
  onGoHome,
  onSearchChange,
  onOpenLocation,
  onOpenOrders,
  onOpenCart,
  onOpenGenie,
  onOpenAuth,
  onLogout,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const shortAddress = defaultAddressLabel || user?.address?.split(',')[0]?.trim() || '';
  const locationLabel =
    selectedCity === 'All Cities'
      ? 'All Cities'
      : user && shortAddress
        ? `${selectedCity} · ${shortAddress}`
        : selectedCity;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-3 px-4 sm:px-6 lg:gap-5">
        {/* Left: Brand + Location Pill */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2 cursor-pointer shrink-0 group"
          >
            <TwiggyLogo size={34} />
            <span className="text-lg font-extrabold tracking-tight text-slate-900 group-hover:text-[#FC8019] transition-colors whitespace-nowrap">
              Twiggy
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenLocation(user ? 'addresses' : 'location')}
            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-orange-300 hover:bg-orange-50/60 max-w-[200px] cursor-pointer"
            title="Change delivery location & saved addresses"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FC8019]" />
            <span className="truncate">{locationLabel}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>
        </div>

        {/* Center: Search Bar (desktop) */}
        <div className="hidden md:flex flex-1 max-w-md lg:max-w-lg items-center rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 transition focus-within:border-[#FC8019] focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/15">
          <Search className="h-4 w-4 shrink-0 text-slate-400 mr-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              onSearchChange(e.target.value);
              if (view !== 'home') onGoHome();
            }}
            placeholder="Search for biryani, dosa, paneer, or restaurants..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="ml-1 rounded-full p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {user && (
            <button
              type="button"
              onClick={() => onOpenLocation('location')}
              className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100/70 whitespace-nowrap shrink-0 cursor-pointer"
              title="Edit diet, allergens & budget"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
              <span>
                {DIET_LABELS[user.diet]} · {formatAllergenBadge(user.allergens)} ·{' '}
                <span className="tabular-nums">₹{user.default_budget}</span>
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenOrders}
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'orders'
                ? 'bg-orange-50 text-[#FC8019]'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Package className="h-4 w-4 shrink-0" />
            <span>Orders</span>
            {activeOrderCount > 0 && (
              <span className="rounded-full bg-[#FC8019] px-1.5 py-0.2 text-[10px] font-bold text-white tabular-nums">
                {activeOrderCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-bold text-slate-900 transition hover:border-orange-300 hover:bg-orange-50/40 whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Open Cart"
          >
            <div className="relative">
              <ShoppingBag className="h-4 w-4 text-slate-800" />
              {cartCount > 0 && (
                <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#16A34A] px-1 text-[10px] font-bold text-white tabular-nums">
                  {cartCount}
                </span>
              )}
            </div>
            <span className="hidden sm:inline tabular-nums ml-1">
              {cartCount > 0 ? `₹${cartSubtotal.toLocaleString('en-IN')}` : 'Cart'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenGenie}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#FC8019] px-3.5 py-1.5 text-xs font-bold text-white shadow-sm shadow-orange-500/30 transition hover:bg-[#E86D0A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Ask Genie</span>
          </button>

          {user ? (
            <div className="relative shrink-0" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Open profile menu"
                aria-expanded={menuOpen}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-slate-900 pl-1 pr-2.5 text-xs font-bold text-white transition hover:bg-slate-800 cursor-pointer"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FC8019] text-[11px] font-extrabold text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <ChevronDown className="h-3 w-3 text-slate-300" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl z-50">
                  <div className="border-b border-slate-100 px-4 py-3">
                    <p className="truncate text-xs font-extrabold text-slate-900">{user.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                  </div>

                  <div className="py-1.5 text-xs font-semibold text-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenLocation('wallet');
                      }}
                      className="flex w-full items-center justify-between px-4 py-2 hover:bg-orange-50 hover:text-[#FC8019] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Wallet className="h-3.5 w-3.5" />
                        Twiggy Wallet
                      </span>
                      <span className="font-extrabold text-[#16A34A] tabular-nums">
                        ₹{walletBalance.toLocaleString('en-IN')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenLocation('addresses');
                      }}
                      className="flex w-full items-center gap-2 px-4 py-2 hover:bg-orange-50 hover:text-[#FC8019] cursor-pointer"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Saved Addresses
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenLocation('cards');
                      }}
                      className="flex w-full items-center gap-2 px-4 py-2 hover:bg-orange-50 hover:text-[#FC8019] cursor-pointer"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Saved Cards
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenLocation('location');
                      }}
                      className="flex w-full items-center gap-2 px-4 py-2 hover:bg-orange-50 hover:text-[#FC8019] cursor-pointer"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
                      Food Safety Preferences
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenOrders();
                      }}
                      className="flex w-full items-center justify-between px-4 py-2 hover:bg-orange-50 hover:text-[#FC8019] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Package className="h-3.5 w-3.5" />
                        Orders
                      </span>
                      {activeOrderCount > 0 && (
                        <span className="rounded-full bg-[#FC8019] px-1.5 text-[10px] font-bold text-white tabular-nums">
                          {activeOrderCount}
                        </span>
                      )}
                    </button>
                  </div>

                  <div className="border-t border-slate-100 py-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onLogout();
                      }}
                      className="flex w-full items-center gap-2 px-4 py-2 text-xs font-bold text-[#DC2626] hover:bg-red-50 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserIcon className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile search + location row */}
      <div className="flex md:hidden items-center gap-2 border-t border-slate-100 px-4 py-2 bg-white">
        <button
          type="button"
          onClick={() => onOpenLocation(user ? 'addresses' : 'location')}
          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 shrink-0 max-w-[120px]"
        >
          <MapPin className="h-3 w-3 shrink-0 text-[#FC8019]" />
          <span className="truncate">{selectedCity === 'All Cities' ? 'All' : selectedCity}</span>
        </button>
        <div className="flex flex-1 items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400 mr-2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              onSearchChange(e.target.value);
              if (view !== 'home') onGoHome();
            }}
            placeholder="Search dishes or restaurants…"
            className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-400 outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="text-slate-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenOrders}
          aria-label="Orders"
          className="relative inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-700 shrink-0"
        >
          <Package className="h-3.5 w-3.5" />
          {activeOrderCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FC8019] px-1 text-[9px] font-bold text-white">
              {activeOrderCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
