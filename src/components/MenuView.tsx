import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Flame,
  Leaf,
  MapPin,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';
import type { CartSummary, MenuDish, PublicUser, RestaurantDetail } from '../types';
import { assignUniqueMenuImages, getRestaurantImage } from '../lib/foodImages';
import { SafeFoodImage } from './SafeFoodImage';
import { RestaurantLogo } from './RestaurantLogo';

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
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border-[1.5px] ${border}`}
      title={type === 'veg' ? 'Vegetarian' : type === 'egg' ? 'Contains Egg' : 'Non-Vegetarian'}
      aria-label={type}
    >
      <span className={`h-2 w-2 rounded-full ${fill}`} />
    </span>
  );
}

function SpiceMeter({ level }: { level: number }) {
  const clamped = Math.max(0, Math.min(5, Math.round(level)));
  if (clamped === 0) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5"
      title={`Spice level ${clamped} of 5`}
      aria-label={`Spice level ${clamped} out of 5`}
    >
      {Array.from({ length: 5 }).map((_, idx) => (
        <Flame
          key={idx}
          className={`h-3 w-3 ${
            idx < clamped ? 'text-amber-500 fill-amber-500' : 'text-slate-200'
          }`}
        />
      ))}
    </span>
  );
}

function formatAllergen(raw: string): string {
  if (raw === 'treenut' || raw === 'tree_nut') return 'Tree Nut';
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/_/g, ' ');
}

type DietFilter = 'all' | 'veg' | 'jain' | 'egg' | 'nonveg';

interface Props {
  restaurant: RestaurantDetail;
  dishes: MenuDish[];
  loading: boolean;
  user: PublicUser | null;
  cart: CartSummary | null;
  cartBusyId: string | null;
  onBack: () => void;
  onAdd: (dish: MenuDish) => void;
  onUpdateQty: (dishId: string, quantity: number) => void;
  imageRetryKey?: number;
}

export function MenuView({
  restaurant,
  dishes,
  loading,
  user,
  cart,
  cartBusyId: _cartBusyId,
  onBack,
  onAdd,
  onUpdateQty,
  imageRetryKey = 0,
}: Props) {
  const [query, setQuery] = useState('');
  const [dietFilter, setDietFilter] = useState<DietFilter>('all');
  const [safeOnly, setSafeOnly] = useState(false);

  const uniqueDishImages = useMemo(
    () => assignUniqueMenuImages(dishes, restaurant.cuisine, restaurant.id),
    [dishes, restaurant.cuisine, restaurant.id]
  );

  const qtyByDishId = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart?.items ?? []) {
      map.set(item.dish_id, item.quantity);
    }
    return map;
  }, [cart]);

  const filteredDishes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter((d) => {
      if (dietFilter === 'veg' && d.veg_type !== 'veg') return false;
      if (dietFilter === 'jain' && !(d.veg_type === 'veg' && d.jain_friendly)) return false;
      if (dietFilter === 'egg' && d.veg_type !== 'egg') return false;
      if (dietFilter === 'nonveg' && d.veg_type !== 'nonveg') return false;
      if (safeOnly && user && !d.is_compatible) return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [dishes, query, dietFilter, safeOnly, user]);

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-6 pb-28 pt-5 space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-[#FC8019] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to restaurants
      </button>

      {/* Cover Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-slate-900 text-white shadow-lg">
        <SafeFoodImage
          src={getRestaurantImage(restaurant.id, restaurant.cuisine)}
          alt={restaurant.name}
          cuisine={restaurant.cuisine}
          restaurantId={restaurant.id}
          retryKey={imageRetryKey}
          loading="eager"
          fetchPriority="high"
          resizeWidth={1200}
          className={`absolute inset-0 h-full w-full object-cover ${
            !restaurant.is_open ? 'grayscale opacity-70' : ''
          }`}
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/60 to-slate-950/25"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col justify-end p-6 sm:p-8 lg:p-10 min-h-[210px] sm:min-h-[240px] gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2 py-0.5 text-xs font-bold text-white tabular-nums">
              <Star className="h-3 w-3 fill-white" />
              {restaurant.rating.toFixed(1)}
            </span>
            <span
              className={`rounded-lg px-2.5 py-0.5 text-xs font-bold ${
                restaurant.is_open
                  ? 'bg-white/20 text-white backdrop-blur-sm'
                  : 'bg-[#DC2626] text-white'
              }`}
            >
              {restaurant.is_open
                ? `Open · ${restaurant.open_hours}`
                : `Closed · Opens ${restaurant.open_hours.split('-')[0] || '10:00'}`}
            </span>
          </div>

          <div className="flex items-center gap-3.5">
            <RestaurantLogo
              id={restaurant.id}
              name={restaurant.name}
              cuisine={restaurant.cuisine}
              size={58}
              className="rounded-2xl shadow-lg ring-2 ring-white/25"
            />
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              {restaurant.name}
            </h1>
          </div>

          <p className="max-w-2xl text-xs sm:text-sm text-slate-200 leading-relaxed">
            {restaurant.description}
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm font-medium text-slate-100">
            <span>{restaurant.cuisine}</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-[#FC8019]" />
              {restaurant.city} · {restaurant.distance_km.toFixed(1)} km
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="h-3.5 w-3.5 text-[#FC8019]" />
              ~{restaurant.eta_minutes} mins
            </span>
          </div>
        </div>
      </section>

      {!restaurant.is_open && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm font-semibold text-[#DC2626]">
          {restaurant.name} is currently closed and not accepting orders. You can browse the menu
          and check back during {restaurant.open_hours}.
        </div>
      )}

      {/* In-menu Search & Toggles */}
      <div className="sticky top-[112px] md:top-16 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 py-3 bg-white/95 backdrop-blur-md border-y border-slate-100 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex flex-1 items-center rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 focus-within:border-[#FC8019] focus-within:bg-white">
            <Search className="h-4 w-4 text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search inside ${restaurant.name}…`}
              className="w-full bg-transparent text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'veg', label: 'Veg' },
                { id: 'jain', label: 'Jain' },
                { id: 'egg', label: 'Egg' },
                { id: 'nonveg', label: 'Non-Veg' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDietFilter(opt.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  dietFilter === opt.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {user && (
              <button
                type="button"
                onClick={() => setSafeOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  safeOnly
                    ? 'border-[#16A34A] bg-emerald-50 text-[#16A34A]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Safe for me
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Dish Rows: 2-col desktop, 1-col mobile */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-36 rounded-2xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : filteredDishes.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-6 py-12 text-center">
          <p className="text-sm font-bold text-slate-800">No dishes match your filter</p>
          <p className="mt-1 text-xs text-slate-500">Try clearing the search or diet toggle.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredDishes.map((dish) => {
            const qty = qtyByDishId.get(dish.id) ?? 0;
            const blockedForUser = Boolean(
              user && (dish.blocked_allergens.length > 0 || !dish.diet_compatible)
            );

            return (
              <article
                key={dish.id}
                className={`flex items-start justify-between gap-4 rounded-2xl border p-4 transition hover:shadow-md ${
                  blockedForUser
                    ? 'border-red-100 bg-red-50/20'
                    : 'border-slate-200/80 bg-white'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <FssaiDot type={dish.veg_type} />
                    {dish.jain_friendly && dish.veg_type === 'veg' && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#16A34A]">
                        <Leaf className="h-3 w-3" />
                        Jain
                      </span>
                    )}
                    {user && !blockedForUser && restaurant.is_open && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700">
                        Safe
                      </span>
                    )}
                  </div>

                  <h3 className="text-[15px] font-bold text-slate-900 leading-snug">
                    {dish.name}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                      ₹{dish.price}
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-bold text-[#16A34A] tabular-nums">
                      <Star className="h-3 w-3 fill-[#16A34A]" />
                      {dish.rating.toFixed(1)}
                    </span>
                    <span className="text-slate-500 tabular-nums">~{dish.eta_minutes} mins</span>
                  </div>

                  <div className="pt-0.5 flex flex-wrap items-center gap-2">
                    <SpiceMeter level={dish.spice_level} />
                  </div>

                  {dish.allergens.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {dish.allergens.map((alg) => {
                        const isBlocked = dish.blocked_allergens.includes(alg);
                        return (
                          <span
                            key={alg}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              isBlocked
                                ? 'bg-[#DC2626] text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            Contains {formatAllergen(alg)}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {user && !dish.diet_compatible && (
                    <p className="text-[11px] font-semibold text-[#DC2626]">
                      Not suitable for your {user.diet} profile
                    </p>
                  )}
                </div>

                {/* Right: Square photo + floating ADD / stepper */}
                <div className="relative shrink-0 pb-3">
                  <div className="h-28 w-28 sm:h-32 sm:w-32 overflow-hidden rounded-2xl bg-slate-100 shadow-sm">
                    <SafeFoodImage
                      src={uniqueDishImages.get(dish.id) ?? ''}
                      alt={dish.name}
                      loading="lazy"
                      decoding="async"
                      resizeWidth={280}
                      cuisine={restaurant.cuisine}
                      restaurantId={restaurant.id}
                      retryKey={imageRetryKey}
                      className={`h-full w-full object-cover ${
                        !restaurant.is_open ? 'grayscale opacity-75' : ''
                      }`}
                    />
                  </div>

                  <div className="absolute inset-x-0 bottom-0 flex justify-center">
                    {qty > 0 ? (
                      <div className="inline-flex h-9 items-center rounded-xl border border-emerald-200 bg-white shadow-md">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(dish.id, qty - 1)}
                          aria-label={`Decrease quantity of ${dish.name}`}
                          className="flex h-full w-8 items-center justify-center text-[#16A34A] hover:bg-emerald-50 active:scale-95 rounded-l-xl cursor-pointer transition"
                        >
                          <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </button>
                        <span className="w-7 text-center text-sm font-extrabold text-[#16A34A] tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          disabled={qty >= 50}
                          onClick={() => onUpdateQty(dish.id, qty + 1)}
                          aria-label={`Increase quantity of ${dish.name}`}
                          className="flex h-full w-8 items-center justify-center text-[#16A34A] hover:bg-emerald-50 active:scale-95 rounded-r-xl disabled:opacity-40 cursor-pointer transition"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAdd(dish)}
                        className={`h-9 min-w-[92px] rounded-xl border bg-white px-5 text-xs font-extrabold tracking-wide shadow-md transition active:scale-95 cursor-pointer ${
                          !restaurant.is_open
                            ? 'border-slate-200 text-slate-400'
                            : blockedForUser
                              ? 'border-red-200 text-[#DC2626] hover:bg-red-50'
                              : 'border-slate-200 text-[#16A34A] hover:bg-emerald-50 hover:border-emerald-300'
                        }`}
                      >
                        ADD
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
