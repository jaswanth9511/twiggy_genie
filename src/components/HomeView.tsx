import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Clock,
  Flame,
  Leaf,
  MapPin,
  SlidersHorizontal,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  ALLERGEN_OPTIONS,
  type CuisineSummary,
  type PublicUser,
  type StorefrontRestaurant,
} from '../types';
import { HERO_BANNER_IMAGE, assignUniqueRestaurantImages, getCuisineImage } from '../lib/foodImages';
import { SafeFoodImage } from './SafeFoodImage';
import { RestaurantLogo } from './RestaurantLogo';

export interface HomeFilters {
  cuisine: string;
  pureVeg: boolean;
  jain: boolean;
  spicy: boolean;
  minRating: number;
  maxPrice: number;
  maxEta: number;
  openOnly: boolean;
  sort: 'rating' | 'eta' | 'cost_asc';
}

interface Props {
  user: PublicUser | null;
  selectedCity: string;
  cuisines: CuisineSummary[];
  restaurants: StorefrontRestaurant[];
  loading: boolean;
  searchQuery: string;
  filters: HomeFilters;
  onChangeFilters: (next: Partial<HomeFilters>) => void;
  onClearFilters: () => void;
  onSelectRestaurant: (restaurantId: string) => void;
  onOpenGenie: (prompt?: string) => void;
  imageRetryKey?: number;
}

const DIET_WORDS: Record<PublicUser['diet'], string> = {
  veg: 'Veg',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-Veg',
};

function formatPriceBand(band: number): string {
  const count = Math.max(1, Math.min(4, band || 2));
  return '₹'.repeat(count);
}

const PAGE_SIZE = 12;

export function HomeView({
  user,
  selectedCity,
  cuisines,
  restaurants,
  loading,
  searchQuery,
  filters,
  onChangeFilters,
  onClearFilters,
  onSelectRestaurant,
  onOpenGenie,
  imageRetryKey = 0,
}: Props) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const visibleRestaurants = useMemo(
    () => restaurants.slice(0, visibleCount),
    [restaurants, visibleCount]
  );
  const coverImageById = useMemo(
    () => assignUniqueRestaurantImages(visibleRestaurants),
    [visibleRestaurants]
  );
  const remaining = Math.max(0, restaurants.length - visibleCount);

  const hasActiveFilter =
    Boolean(filters.cuisine) ||
    Boolean(searchQuery) ||
    filters.pureVeg ||
    filters.jain ||
    filters.spicy ||
    filters.minRating > 0 ||
    filters.maxPrice > 0 ||
    filters.maxEta > 0 ||
    filters.openOnly;

  const allergenSummary =
    user && user.allergens.length > 0
      ? `No ${user.allergens
          .map((id) => ALLERGEN_OPTIONS.find((a) => a.id === id)?.label ?? id)
          .join(', ')}`
      : null;

  const subtitle = user
    ? `Matched to your ${DIET_WORDS[user.diet]}${allergenSummary ? ` · ${allergenSummary}` : ''} preferences`
    : `Explore top-rated kitchens across ${selectedCity === 'All Cities' ? '6 cities' : selectedCity}`;

  return (
    <div className="mx-auto max-w-[1320px] px-4 sm:px-6 pb-24 pt-5 space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-slate-900 text-white shadow-lg">
        <SafeFoodImage
          src={HERO_BANNER_IMAGE}
          alt="Delicious Indian feast spread with biryani, dosa, butter paneer, naan, and chaat"
          loading="eager"
          className="absolute inset-0 h-full w-full object-cover object-center scale-[1.01]"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-slate-950/75 to-slate-950/30"
          aria-hidden="true"
        />

        <div className="relative z-10 px-6 py-10 sm:px-10 sm:py-12 lg:py-14 max-w-3xl space-y-5">
          <div className="space-y-2.5">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.1] text-balance max-w-xl">
              Hungry? Order fast, safe &amp; delicious.
            </h1>
            <p className="text-sm sm:text-base text-slate-200 font-medium leading-relaxed">
              {subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenGenie()}
              className="inline-flex items-center gap-2 rounded-full bg-[#FC8019] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/30 transition hover:bg-[#E86D0A] cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              Ask Genie to Order
            </button>
          </div>

          {/* Quick-filter chips */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ maxPrice: filters.maxPrice === 300 ? 0 : 300 });
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                filters.maxPrice === 300
                  ? 'bg-white text-slate-900'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              Under ₹300
            </button>
            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ maxEta: filters.maxEta === 30 ? 0 : 30 });
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                filters.maxEta === 30
                  ? 'bg-white text-slate-900'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              Fast Delivery &lt; 30 min
            </button>
            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ minRating: filters.minRating === 4.5 ? 0 : 4.5 });
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                filters.minRating === 4.5
                  ? 'bg-white text-slate-900'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              Top Rated 4.5+
            </button>
            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ jain: !filters.jain });
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                filters.jain
                  ? 'bg-[#16A34A] text-white'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              <Leaf className="h-3 w-3" />
              Jain Friendly
            </button>
            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ spicy: !filters.spicy });
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-sm transition cursor-pointer ${
                filters.spicy
                  ? 'bg-amber-500 text-white'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              <Flame className="h-3 w-3" />
              Spicy Picks
            </button>
          </div>
        </div>
      </section>

      {/* What's on your mind? Circular cuisine strip */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            What&apos;s on your mind?
          </h2>
          {filters.cuisine && (
            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ cuisine: '' });
              }}
              className="text-xs font-bold text-[#FC8019] hover:underline cursor-pointer"
            >
              Show all cuisines
            </button>
          )}
        </div>

        <div className="flex items-start gap-5 sm:gap-7 overflow-x-auto pb-2 no-scrollbar">
          {cuisines.map((c) => {
            const active = filters.cuisine.toLowerCase() === c.name.toLowerCase();
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => {
                  setVisibleCount(PAGE_SIZE);
                  onChangeFilters({ cuisine: active ? '' : c.name });
                }}
                className="group flex flex-col items-center gap-2 shrink-0 cursor-pointer"
              >
                <div
                  className={`h-20 w-20 sm:h-24 sm:w-24 overflow-hidden rounded-full border-[3px] transition-all duration-200 shadow-sm ${
                    active
                      ? 'border-[#FC8019] scale-105 shadow-md shadow-orange-500/20'
                      : 'border-white group-hover:border-orange-200 group-hover:scale-105'
                  }`}
                >
                  <SafeFoodImage
                    src={getCuisineImage(c.name)}
                    alt={c.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
                  />
                </div>
                <span
                  className={`text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-colors ${
                    active ? 'text-[#FC8019] font-bold' : 'text-slate-700 group-hover:text-slate-900'
                  }`}
                >
                  {c.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sticky Filter Bar + Restaurant Grid */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              {filters.cuisine
                ? `${filters.cuisine} near ${selectedCity === 'All Cities' ? 'you' : selectedCity}`
                : `Top restaurants in ${selectedCity === 'All Cities' ? 'India' : selectedCity}`}
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500 tabular-nums">
              {loading
                ? 'Finding kitchens near you…'
                : `${restaurants.length} restaurant${restaurants.length === 1 ? '' : 's'} available`}
            </p>
          </div>
        </div>

        {/* Sticky Filter Pill Bar */}
        <div className="sticky top-[112px] md:top-16 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 py-3 bg-white/95 backdrop-blur-md border-y border-slate-100">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="hidden sm:inline-flex items-center gap-1 pr-2 text-xs font-semibold text-slate-500 shrink-0">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters
            </span>

            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ pureVeg: !filters.pureVeg });
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                filters.pureVeg
                  ? 'border-[#16A34A] bg-emerald-50 text-[#16A34A]'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              Pure Veg
            </button>

            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ jain: !filters.jain });
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                filters.jain
                  ? 'border-[#16A34A] bg-emerald-50 text-[#16A34A]'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              Jain Friendly
            </button>

            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ minRating: filters.minRating === 4.0 ? 0 : 4.0 });
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                filters.minRating === 4.0
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              Ratings 4.0+
            </button>

            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ maxPrice: filters.maxPrice === 300 ? 0 : 300 });
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                filters.maxPrice === 300
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              Under ₹300
            </button>

            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ maxEta: filters.maxEta === 30 ? 0 : 30 });
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                filters.maxEta === 30
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              Under 30 mins
            </button>

            <button
              type="button"
              onClick={() => {
                setVisibleCount(PAGE_SIZE);
                onChangeFilters({ openOnly: !filters.openOnly });
              }}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                filters.openOnly
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              Open Now
            </button>

            <div className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 shrink-0">
              <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" />
              <select
                aria-label="Sort restaurants"
                value={filters.sort}
                onChange={(e) =>
                  onChangeFilters({ sort: e.target.value as HomeFilters['sort'] })
                }
                className="bg-transparent text-xs font-semibold text-slate-800 outline-none cursor-pointer"
              >
                <option value="rating">Top Rated</option>
                <option value="eta">Fastest Delivery</option>
                <option value="cost_asc">Cost: Low to High</option>
              </select>
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setVisibleCount(PAGE_SIZE);
                  onClearFilters();
                }}
                className="rounded-full px-3 py-1.5 text-xs font-bold text-[#FC8019] hover:bg-orange-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="space-y-3 animate-pulse">
                <div className="aspect-[16/10] w-full rounded-2xl bg-slate-200" />
                <div className="h-4 w-2/3 rounded bg-slate-200" />
                <div className="h-3 w-1/2 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-slate-50/70 px-6 py-16 text-center space-y-3">
            <h3 className="text-lg font-bold text-slate-900">No restaurants match your filters</h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Try loosening a filter, switching cities, or ask Genie to hunt down a custom dish for
              you.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onClearFilters}
                className="rounded-full border border-slate-300 bg-white px-5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                Clear Filters
              </button>
              <button
                type="button"
                onClick={() => onOpenGenie(searchQuery ? `Find me ${searchQuery}` : undefined)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#FC8019] px-5 py-2 text-xs font-bold text-white hover:bg-[#E86D0A] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask Genie Instead
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-8">
              {visibleRestaurants.map((r) => (
                <article
                  key={r.id}
                  onClick={() => onSelectRestaurant(r.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectRestaurant(r.id);
                    }
                  }}
                  className="group cursor-pointer rounded-2xl transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC8019]"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-slate-100 shadow-sm">
                    <SafeFoodImage
                      src={coverImageById.get(r.id) ?? ''}
                      alt={`${r.name} — ${r.cuisine}`}
                      cuisine={r.cuisine}
                      restaurantId={r.id}
                      retryKey={imageRetryKey}
                      className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                        !r.is_open ? 'grayscale opacity-75' : ''
                      }`}
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute top-2.5 left-2.5">
                      <RestaurantLogo
                        id={r.id}
                        name={r.name}
                        cuisine={r.cuisine}
                        size={40}
                        className="rounded-xl shadow-md"
                      />
                    </div>

                    {!r.is_open ? (
                      <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                        <span className="rounded-lg bg-slate-900/90 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-sm">
                          Closed · Opens {r.open_hours.split('-')[0] || '10:00'}
                        </span>
                      </div>
                    ) : (
                      <div className="absolute inset-x-3.5 bottom-3 flex items-center justify-between gap-2 text-white">
                        <span className="inline-flex items-center gap-1 text-sm font-extrabold tracking-tight tabular-nums drop-shadow-sm">
                          <Clock className="h-3.5 w-3.5" />
                          {r.eta_minutes} MINS
                        </span>
                        <span className="text-xs font-bold tracking-wider opacity-95 drop-shadow-sm">
                          {formatPriceBand(r.price_band)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <h3 className="text-base font-bold text-slate-900 group-hover:text-[#FC8019] transition-colors truncate">
                          {r.name}
                        </h3>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-1.5 py-0.5 text-xs font-bold text-white tabular-nums shrink-0">
                        <Star className="h-3 w-3 fill-white text-white" />
                        {r.rating.toFixed(1)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <span className="truncate">{r.cuisine}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        <MapPin className="h-3 w-3 text-slate-400" />
                        {r.city}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums shrink-0">{r.distance_km.toFixed(1)} km</span>
                    </div>

                    <p className="text-xs text-slate-500 line-clamp-1">{r.description}</p>

                    <div className="flex items-center gap-2 pt-0.5 text-xs text-slate-600 tabular-nums">
                      <span>₹{r.cost_for_two} for two</span>
                      {user && r.safe_dish_count > 0 && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-semibold text-[#16A34A]">
                            {r.safe_dish_count} safe dishes
                          </span>
                        </>
                      )}
                      {r.sample_match && searchQuery && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="truncate font-semibold text-[#FC8019]">
                            Serves {r.sample_match}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {remaining > 0 && (
              <div className="flex justify-center pt-4">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="rounded-full border border-slate-300 bg-white px-7 py-2.5 text-sm font-bold text-slate-800 shadow-xs transition hover:border-[#FC8019] hover:text-[#FC8019] cursor-pointer"
                >
                  Show More ({remaining} left)
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
