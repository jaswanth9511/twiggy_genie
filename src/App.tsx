import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  ApiError,
  addToCartApi,
  cancelOrderApi,
  createAddressApi,
  createSavedCardApi,
  deleteAddressApi,
  deleteSavedCardApi,
  fetchAddressesApi,
  fetchCartApi,
  fetchCouponsApi,
  fetchCuisinesApi,
  fetchOrdersApi,
  fetchRestaurantMenuApi,
  fetchRestaurantsApi,
  fetchSavedCardsApi,
  fetchWalletApi,
  logoutApi,
  placeOrderApi,
  previewOrderApi,
  removeCartItemApi,
  resetChatApi,
  streamChatApi,
  updateAddressApi,
  updateCartItemApi,
  updateProfileApi,
} from './api';
import type { SafeCardPayload } from './components/AddCardForm';
import type { AddressFormValues } from './components/AddressForm';
import { AuthModal } from './components/AuthModal';
import { CartDrawer } from './components/CartDrawer';
import { GenieDrawer } from './components/GenieDrawer';
import { Header } from './components/Header';
import { HomeView, type HomeFilters } from './components/HomeView';
import { LocationProfileModal, type ProfileTab } from './components/LocationProfileModal';
import { MenuView } from './components/MenuView';
import { OrderTrackingView } from './components/OrderTrackingView';
import {
  PaymentGatewayModal,
  type GatewaySuccessResult,
} from './components/PaymentGatewayModal';
import { ToastContainer } from './components/Toast';
import type {
  AppView,
  CartSummary,
  ChatMessage,
  SupportQuickActionId,
  CouponEvaluation,
  CuisineSummary,
  Diet,
  MenuDish,
  Order,
  OrderPreview,
  PaymentMethod,
  PublicUser,
  RecommendedDishCard,
  RestaurantDetail,
  SavedCard,
  StorefrontRestaurant,
  ToastItem,
  UserAddress,
  WalletTransaction,
} from './types';

const DEFAULT_FILTERS: HomeFilters = {
  cuisine: '',
  pureVeg: false,
  jain: false,
  spicy: false,
  minRating: 0,
  maxPrice: 0,
  maxEta: 0,
  openOnly: false,
  sort: 'rating',
};

function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  // Auth state (Bearer token strictly in memory — never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);

  // Navigation & storefront discovery state
  const [view, setView] = useState<AppView>('home');
  const [selectedCity, setSelectedCity] = useState<string>('All Cities');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filters, setFilters] = useState<HomeFilters>(DEFAULT_FILTERS);
  const [cuisines, setCuisines] = useState<CuisineSummary[]>([]);
  const [restaurants, setRestaurants] = useState<StorefrontRestaurant[]>([]);
  const [totalRestaurants, setTotalRestaurants] = useState(0);
  const [hasMoreRestaurants, setHasMoreRestaurants] = useState(false);
  const [loadingMoreRestaurants, setLoadingMoreRestaurants] = useState(false);
  const [restaurantsLoading, setRestaurantsLoading] = useState(true);

  // Restaurant menu state + client in-memory cache
  const [activeRestaurantId, setActiveRestaurantId] = useState<string | null>(null);
  const [restaurantDetail, setRestaurantDetail] = useState<RestaurantDetail | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const menuCacheRef = useRef<Map<string, { restaurant: RestaurantDetail; dishes: MenuDish[] }>>(
    new Map()
  );

  // Addresses, Wallet, Saved Cards
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [walletBusy, setWalletBusy] = useState(false);
  const [savedCards, setSavedCards] = useState<SavedCard[]>([]);

  // Cart, Coupons, Payment & 2-step checkout state
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [coupons, setCoupons] = useState<CouponEvaluation[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [cartBusyId, setCartBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [placeLoading, setPlaceLoading] = useState(false);

  // Orders & live tracking
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Ask Genie concierge state
  const [genieOpen, setGenieOpen] = useState(false);
  const [genieSessionId, setGenieSessionId] = useState(() => makeId('session'));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  // Modals & Drawers
  const [cartOpen, setCartOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [profileInitialTab, setProfileInitialTab] = useState<ProfileTab>('location');
  const [authOpen, setAuthOpen] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [imageRetryKey, setImageRetryKey] = useState(0);
  const [gatewayState, setGatewayState] = useState<{
    open: boolean;
    purpose: 'ORDER_PAYMENT' | 'WALLET_TOPUP';
    amount: number;
    initialMethod?: 'UPI' | 'CARD' | 'NETBANKING' | 'WALLET' | 'COD';
  }>({ open: false, purpose: 'WALLET_TOPUP', amount: 500 });
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toastTimers = useRef<number[]>([]);
  // Instant optimistic cart refs (serialized per-dish queue + debounce + version counter)
  const serverCartRef = useRef<CartSummary | null>(null);
  const pendingTargetsRef = useRef<Map<string, number>>(new Map());
  const pendingVersionsRef = useRef<Map<string, number>>(new Map());
  const flushTimersRef = useRef<Map<string, number>>(new Map());
  const inFlightRef = useRef<Map<string, boolean>>(new Map());
  const dishMetaRef = useRef<
    Map<string, { name: string; price: number; veg_type?: MenuDish['veg_type']; jain_friendly?: boolean; spice_level?: number; allergens?: string[]; prep_minutes?: number; rating?: number; restaurant?: RestaurantDetail }>
  >(new Map());
  const cartContextRef = useRef<{
    couponCode: string | null;
    paymentMethod: PaymentMethod;
    addressId: string | null;
    userBudget: number;
  }>({ couponCode: null, paymentMethod: 'UPI', addressId: null, userBudget: 1000 });
  const restaurantsReqIdRef = useRef(0);

  useEffect(() => {
    cartContextRef.current = {
      couponCode: appliedCoupon,
      paymentMethod,
      addressId: selectedAddressId,
      userBudget: user?.default_budget ?? 1000,
    };
  }, [appliedCoupon, paymentMethod, selectedAddressId, user?.default_budget]);

  useEffect(() => {
    const timers = flushTimersRef.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const pushToast = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
    toastTimers.current.push(timer);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    return () => {
      for (const t of toastTimers.current) window.clearTimeout(t);
    };
  }, []);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Fetch cuisines for the selected city
  useEffect(() => {
    let cancelled = false;
    fetchCuisinesApi(selectedCity)
      .then((res) => {
        if (!cancelled) setCuisines(res.cuisines);
      })
      .catch(() => {
        if (!cancelled) setCuisines([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCity]);

  // Fetch paginated restaurants grid (initial 24 summary cards only)
  const RESTAURANT_PAGE_SIZE = 24;
  const loadRestaurants = useCallback(async () => {
    const reqId = ++restaurantsReqIdRef.current;
    setRestaurantsLoading(true);
    try {
      const res = await fetchRestaurantsApi(
        {
          city: selectedCity,
          query: debouncedQuery || undefined,
          cuisine: filters.cuisine || undefined,
          pure_veg: filters.pureVeg,
          jain: filters.jain,
          spicy: filters.spicy,
          min_rating: filters.minRating,
          max_price: filters.maxPrice,
          max_eta: filters.maxEta,
          open_only: filters.openOnly,
          sort: filters.sort,
          limit: RESTAURANT_PAGE_SIZE,
          offset: 0,
        },
        token
      );
      if (reqId !== restaurantsReqIdRef.current) return;
      setRestaurants(res.restaurants);
      setTotalRestaurants(res.total);
      setHasMoreRestaurants(res.has_more);
    } catch {
      if (reqId === restaurantsReqIdRef.current) {
        pushToast('error', 'Could not load restaurants. Please try again.');
      }
    } finally {
      if (reqId === restaurantsReqIdRef.current) {
        setRestaurantsLoading(false);
      }
    }
  }, [selectedCity, debouncedQuery, filters, token, pushToast]);

  const loadMoreRestaurants = useCallback(async () => {
    if (loadingMoreRestaurants || !hasMoreRestaurants) return;
    setLoadingMoreRestaurants(true);
    try {
      const res = await fetchRestaurantsApi(
        {
          city: selectedCity,
          query: debouncedQuery || undefined,
          cuisine: filters.cuisine || undefined,
          pure_veg: filters.pureVeg,
          jain: filters.jain,
          spicy: filters.spicy,
          min_rating: filters.minRating,
          max_price: filters.maxPrice,
          max_eta: filters.maxEta,
          open_only: filters.openOnly,
          sort: filters.sort,
          limit: RESTAURANT_PAGE_SIZE,
          offset: restaurants.length,
        },
        token
      );
      setRestaurants((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        const next = [...prev];
        for (const r of res.restaurants) {
          if (!seen.has(r.id)) next.push(r);
        }
        return next;
      });
      setTotalRestaurants(res.total);
      setHasMoreRestaurants(res.has_more);
    } catch {
      pushToast('error', 'Could not load more restaurants.');
    } finally {
      setLoadingMoreRestaurants(false);
    }
  }, [
    loadingMoreRestaurants,
    hasMoreRestaurants,
    selectedCity,
    debouncedQuery,
    filters,
    restaurants.length,
    token,
    pushToast,
  ]);

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  // Fetch restaurant menu (with client in-memory cache so revisiting menus is instant)
  const loadMenu = useCallback(
    async (restaurantId: string, authToken: string | null) => {
      const profileKey = authToken && user
        ? `${user.id}:${user.diet}:${user.allergens.join(',')}`
        : 'anon';
      const cacheKey = `${restaurantId}:${profileKey}`;
      const cached = menuCacheRef.current.get(cacheKey);
      if (cached) {
        setRestaurantDetail(cached.restaurant);
        setMenuDishes(cached.dishes);
        setMenuLoading(false);
        return;
      }
      setMenuLoading(true);
      try {
        const res = await fetchRestaurantMenuApi(restaurantId, authToken);
        menuCacheRef.current.set(cacheKey, {
          restaurant: res.restaurant,
          dishes: res.dishes,
        });
        setRestaurantDetail(res.restaurant);
        setMenuDishes(res.dishes);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Could not load menu for this restaurant.'
        );
      } finally {
        setMenuLoading(false);
      }
    },
    [pushToast, user]
  );

  // Re-fetch open menu when auth token / user profile updates so compatibility pills stay accurate
  useEffect(() => {
    if (view === 'menu' && activeRestaurantId) {
      void loadMenu(activeRestaurantId, token);
    }
  }, [view, activeRestaurantId, token, user?.diet, user?.allergens, loadMenu]);

  // Overlay any in-flight optimistic dish target quantities onto a confirmed server cart
  const buildProjectedCart = useCallback(
    (baseCart: CartSummary | null): CartSummary | null => {
      const pending = pendingTargetsRef.current;
      if (!baseCart && pending.size === 0) return null;

      const items = [...(baseCart?.items ?? [])].map((i) => ({ ...i }));
      for (const [dishId, targetQty] of pending.entries()) {
        const idx = items.findIndex((i) => i.dish_id === dishId);
        if (targetQty <= 0) {
          if (idx !== -1) items.splice(idx, 1);
          continue;
        }
        if (idx !== -1) {
          const existing = items[idx];
          items[idx] = {
            ...existing,
            quantity: targetQty,
            line_total: existing.dish.price * targetQty,
          };
        } else {
          const meta = dishMetaRef.current.get(dishId);
          if (meta) {
            items.push({
              dish_id: dishId,
              quantity: targetQty,
              dish: {
                id: dishId,
                name: meta.name,
                veg_type: meta.veg_type ?? 'veg',
                jain_friendly: meta.jain_friendly ?? false,
                spice_level: meta.spice_level ?? 2,
                allergens: meta.allergens ?? [],
                price: meta.price,
                prep_minutes: meta.prep_minutes ?? 20,
                rating: meta.rating ?? 4.2,
              },
              restaurant: {
                id: meta.restaurant?.id ?? '',
                name: meta.restaurant?.name ?? 'Restaurant',
                city: meta.restaurant?.city ?? selectedCity,
                cuisine: meta.restaurant?.cuisine ?? '',
                is_open: meta.restaurant?.is_open ?? true,
              },
              line_total: meta.price * targetQty,
              eta_minutes: meta.restaurant?.eta_minutes ?? 30,
              safe: true,
              safety_issues: [],
            });
          }
        }
      }

      const subtotal = items.reduce((s, i) => s + i.line_total, 0);
      const item_count = items.reduce((s, i) => s + i.quantity, 0);
      const couponDiscount =
        items.length === 0 ? 0 : Math.min(baseCart?.pricing.coupon_discount ?? 0, subtotal);
      const deliveryFee = items.length === 0 ? 0 : subtotal >= 499 ? 0 : 39;
      const taxable = Math.max(0, subtotal - couponDiscount);
      const tax = items.length === 0 ? 0 : Math.round(taxable * 0.05);
      const total = taxable + deliveryFee + tax;
      const userBudget = cartContextRef.current.userBudget;

      return {
        items,
        item_count,
        restaurant_ids: Array.from(new Set(items.map((i) => i.restaurant.id).filter(Boolean))),
        pricing: {
          subtotal,
          coupon_code: items.length === 0 ? null : baseCart?.pricing.coupon_code ?? null,
          coupon_discount: couponDiscount,
          coupon_message: items.length === 0 ? null : baseCart?.pricing.coupon_message ?? null,
          delivery_fee: deliveryFee,
          tax,
          total,
          exceeds_user_budget: total > userBudget,
          budget_warning:
            total > userBudget ? `Total ₹${total} exceeds your budget ₹${userBudget}.` : null,
          requires_high_value_confirm: total > 2000,
          high_value_warning:
            total > 2000
              ? 'Orders above ₹2,000 require one extra confirmation.'
              : null,
        },
        eta_minutes: items.reduce((m, i) => Math.max(m, i.eta_minutes), 0),
        safety_status:
          items.length === 0
            ? 'EMPTY'
            : items.some((i) => !i.safe)
              ? 'BLOCKED'
              : 'SAFE',
        safety_issues: items.flatMap((i) => i.safety_issues),
        cart_hash: baseCart?.cart_hash ?? '',
      };
    },
    [selectedCity]
  );

  const commitServerCart = useCallback(
    (nextServerCart: CartSummary) => {
      serverCartRef.current = nextServerCart;
      setCart(buildProjectedCart(nextServerCart));
    },
    [buildProjectedCart]
  );

  // Data loaders for signed-in user
  const refreshCart = useCallback(
    async (
      authToken: string,
      opts?: { couponCode?: string | null; paymentMethod?: PaymentMethod; addressId?: string | null }
    ) => {
      try {
        const res = await fetchCartApi(authToken, {
          couponCode: opts?.couponCode !== undefined ? opts.couponCode : appliedCoupon,
          paymentMethod: opts?.paymentMethod ?? paymentMethod,
          addressId: opts?.addressId !== undefined ? opts.addressId : selectedAddressId,
        });
        commitServerCart(res.cart);
      } catch {
        // Ignore silent background refresh errors
      }
    },
    [appliedCoupon, paymentMethod, selectedAddressId, commitServerCart]
  );

  const refreshAddresses = useCallback(async (authToken: string) => {
    try {
      const res = await fetchAddressesApi(authToken);
      setAddresses(res.addresses);
      setSelectedAddressId((prev) => {
        if (prev && res.addresses.some((a) => a.id === prev)) return prev;
        const def = res.addresses.find((a) => a.is_default) ?? res.addresses[0];
        return def?.id ?? null;
      });
    } catch {
      // Ignore background errors
    }
  }, []);

  const refreshWallet = useCallback(async (authToken: string) => {
    try {
      const res = await fetchWalletApi(authToken);
      setWalletBalance(res.wallet_balance);
      setWalletTransactions(res.transactions);
      setUser((prev) => (prev ? { ...prev, wallet_balance: res.wallet_balance } : prev));
    } catch {
      // Ignore background errors
    }
  }, []);

  const refreshCards = useCallback(async (authToken: string) => {
    try {
      const res = await fetchSavedCardsApi(authToken);
      setSavedCards(res.cards);
    } catch {
      // Ignore background errors
    }
  }, []);

  const refreshOrders = useCallback(async (authToken: string, showSpinner = false) => {
    if (showSpinner) setOrdersLoading(true);
    try {
      const res = await fetchOrdersApi(authToken);
      setOrders(res.orders);
    } catch {
      // Ignore silent polling errors
    } finally {
      if (showSpinner) setOrdersLoading(false);
    }
  }, []);

  // Load account data in parallel when signed in (never blocks app shell)
  useEffect(() => {
    if (!token) {
      serverCartRef.current = null;
      pendingTargetsRef.current.clear();
      pendingVersionsRef.current.clear();
      for (const timer of flushTimersRef.current.values()) window.clearTimeout(timer);
      flushTimersRef.current.clear();
      inFlightRef.current.clear();
      setCart(null);
      setPreview(null);
      setOrders([]);
      setAddresses([]);
      setSelectedAddressId(null);
      setSavedCards([]);
      setWalletBalance(0);
      setWalletTransactions([]);
      setAppliedCoupon(null);
      return;
    }
    void Promise.allSettled([
      refreshAddresses(token),
      refreshWallet(token),
      refreshCards(token),
      refreshCart(token, { couponCode: null, paymentMethod: 'UPI', addressId: null }),
      refreshOrders(token, true),
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Refresh available coupons whenever cart subtotal or payment method changes
  const cartSubtotal = cart?.pricing.subtotal ?? 0;
  useEffect(() => {
    let cancelled = false;
    fetchCouponsApi(cartSubtotal, paymentMethod)
      .then((res) => {
        if (!cancelled) setCoupons(res.coupons);
      })
      .catch(() => {
        if (!cancelled) setCoupons([]);
      });
    return () => {
      cancelled = true;
    };
  }, [cartSubtotal, paymentMethod]);

  // If WALLET100 is applied and user switches away from Wallet, drop coupon cleanly
  useEffect(() => {
    if (appliedCoupon === 'WALLET100' && paymentMethod !== 'WALLET') {
      setAppliedCoupon(null);
      setPreview(null);
      if (token) void refreshCart(token, { couponCode: null, paymentMethod });
      pushToast('warning', 'WALLET100 removed — it applies only to Twiggy Wallet orders.');
    }
  }, [appliedCoupon, paymentMethod, token, refreshCart, pushToast]);

  // Live order polling only while an active order exists AND tab is visible
  const activeOrderCount = useMemo(
    () => orders.filter((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED').length,
    [orders]
  );

  useEffect(() => {
    if (!token || activeOrderCount === 0) return;
    const tick = () => {
      if (!document.hidden) {
        void refreshOrders(token, false);
      }
    };
    const timer = window.setInterval(tick, 4000);
    const onVisibility = () => {
      if (!document.hidden) void refreshOrders(token, false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [token, activeOrderCount, refreshOrders]);

  // Navigation handlers
  const handleGoHome = () => {
    setView('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectRestaurant = (restaurantId: string) => {
    setActiveRestaurantId(restaurantId);
    setView('menu');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenOrders = () => {
    setView('orders');
    if (token) void refreshOrders(token, true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenLocation = (tab: ProfileTab = 'location') => {
    setProfileInitialTab(tab);
    setLocationOpen(true);
  };

  // Auth handlers
  const handleAuthenticated = (nextToken: string, nextUser: PublicUser) => {
    setToken(nextToken);
    setUser(nextUser);
    setWalletBalance(nextUser.wallet_balance ?? 0);
    if (nextUser.city) setSelectedCity(nextUser.city);
    setMessages([]);
    setGenieSessionId(makeId('session'));
    pushToast('success', `Welcome, ${nextUser.name.split(' ')[0]}!`);
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await logoutApi(token);
      } catch {
        // Proceed with client logout
      }
    }
    setToken(null);
    setUser(null);
    setCart(null);
    setPreview(null);
    setOrders([]);
    setAddresses([]);
    setSelectedAddressId(null);
    setSavedCards([]);
    setWalletBalance(0);
    setWalletTransactions([]);
    setAppliedCoupon(null);
    setPaymentMethod('UPI');
    setMessages([]);
    menuCacheRef.current.clear();
    setSelectedCity('All Cities');
    pushToast('success', 'Signed out.');
  };

  // Profile / City update
  const handleSaveProfile = async (patch: {
    city: string;
    address: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }) => {
    if (!token) return;
    setProfileSaving(true);
    try {
      const res = await updateProfileApi(token, patch);
      setUser(res.user);
      setSelectedCity(res.user.city);
      setPreview(null);
      await refreshCart(token);
      pushToast('success', 'Preferences updated.');
    } finally {
      setProfileSaving(false);
    }
  };

  // Address CRUD handlers
  const handleCreateAddress = async (values: AddressFormValues) => {
    if (!token) return;
    const res = await createAddressApi(token, values);
    if (res.user) {
      setUser(res.user);
      setSelectedCity(res.user.city);
    }
    await refreshAddresses(token);
    setSelectedAddressId(res.address.id);
    setPreview(null);
    await refreshCart(token, { addressId: res.address.id });
    pushToast('success', `Saved "${res.address.label}" address.`);
  };

  const handleSelectAddress = (id: string) => {
    setSelectedAddressId(id);
    setPreview(null);
    if (token) {
      void refreshCart(token, { addressId: id });
    }
  };

  const handleSetDefaultAddress = async (id: string) => {
    if (!token) return;
    try {
      const res = await updateAddressApi(token, id, { is_default: true });
      if (res.user) {
        setUser(res.user);
        setSelectedCity(res.user.city);
      }
      await refreshAddresses(token);
      setSelectedAddressId(id);
      setPreview(null);
      await refreshCart(token, { addressId: id });
      pushToast('success', 'Default address updated.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update address.');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    if (!token) return;
    try {
      const res = await deleteAddressApi(token, id);
      if (res.user) setUser(res.user);
      await refreshAddresses(token);
      setPreview(null);
      await refreshCart(token);
      pushToast('success', 'Address removed.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not delete address.');
    }
  };

  // Wallet top-up ALWAYS routes through the Payment Gateway modal (no instant free credits)
  const handleTopupWallet = async (amount: number) => {
    if (!token) {
      setAuthOpen(true);
      return;
    }
    setGatewayState({
      open: true,
      purpose: 'WALLET_TOPUP',
      amount: Math.max(50, Math.min(10000, Math.round(amount || 500))),
      initialMethod: 'UPI',
    });
  };

  const handleOpenPaymentGateway = (suggestedMethod: PaymentMethod) => {
    if (!token || !preview) return;
    setGatewayState({
      open: true,
      purpose: 'ORDER_PAYMENT',
      amount: preview.total,
      initialMethod: suggestedMethod,
    });
  };

  const handleGatewaySuccess = async (result: GatewaySuccessResult) => {
    if (!token) return;
    if (gatewayState.purpose === 'WALLET_TOPUP') {
      setWalletBusy(true);
      try {
        if (typeof result.wallet_balance === 'number') {
          setWalletBalance(result.wallet_balance);
          setUser((prev) =>
            prev ? { ...prev, wallet_balance: result.wallet_balance! } : prev
          );
        }
        await refreshWallet(token);
        setGatewayState((prev) => ({ ...prev, open: false }));
        pushToast('success', `Wallet topped up via ${result.payment_label}.`);
      } finally {
        setWalletBusy(false);
      }
      return;
    }

    if (!preview) {
      setGatewayState((prev) => ({ ...prev, open: false }));
      return;
    }
    setGatewayState((prev) => ({ ...prev, open: false }));
    await handlePlaceOrder({
      confirmation_id: preview.confirmation_id,
      high_value_confirmed: preview.requires_high_value_confirm ? true : undefined,
      payment_method: result.method === 'NETBANKING' ? 'UPI' : result.method,
      verified_payment_id: result.verified_payment_id,
      payment_label: result.payment_label,
    });
  };

  // Saved Cards handlers (ONLY masked fields ever leave browser)
  const handleCreateCard = async (card: SafeCardPayload) => {
    if (!token) return;
    await createSavedCardApi(token, card);
    await refreshCards(token);
    pushToast('success', `Saved ${card.card_brand} •••• ${card.last4}.`);
  };

  const handleDeleteCard = async (id: string) => {
    if (!token) return;
    try {
      await deleteSavedCardApi(token, id);
      await refreshCards(token);
      pushToast('success', 'Card removed.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not remove card.');
    }
  };

  // Coupons handlers (strictly opt-in; changing invalidates preview)
  const handleApplyCoupon = (code: string) => {
    setAppliedCoupon(code);
    setPreview(null);
    if (token) {
      void refreshCart(token, { couponCode: code });
    }
    pushToast('success', `Coupon ${code} applied!`);
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setPreview(null);
    if (token) {
      void refreshCart(token, { couponCode: null });
    }
    pushToast('success', 'Coupon removed.');
  };

  const handleChangePaymentMethod = (method: PaymentMethod) => {
    setPaymentMethod(method);
    setPreview(null);
    if (token) {
      void refreshCart(token, {
        paymentMethod: method,
        couponCode: method !== 'WALLET' && appliedCoupon === 'WALLET100' ? null : appliedCoupon,
      });
    }
  };

  // Instant optimistic cart mutations + serialized per-dish 140ms debounced queue
  const flushDishQueue = useCallback(
    async (dishId: string, authToken: string) => {
      if (inFlightRef.current.get(dishId)) return;
      const targetQty = pendingTargetsRef.current.get(dishId);
      if (targetQty === undefined) return;
      const sentVersion = pendingVersionsRef.current.get(dishId) ?? 0;

      inFlightRef.current.set(dishId, true);
      const ctx = cartContextRef.current;
      const cartOpts = {
        coupon_code: ctx.couponCode,
        payment_method: ctx.paymentMethod,
        address_id: ctx.addressId,
      };
      const isNewServerItem = !(serverCartRef.current?.items.some((i) => i.dish_id === dishId));

      try {
        let confirmedCart: CartSummary | null = null;
        if (targetQty <= 0) {
          const res = await removeCartItemApi(authToken, dishId, cartOpts);
          confirmedCart = res.cart;
        } else if (isNewServerItem) {
          const res = await addToCartApi(authToken, dishId, targetQty, {
            ...cartOpts,
            set_quantity: true,
          });
          confirmedCart = res.data.cart;
        } else {
          const res = await updateCartItemApi(authToken, dishId, targetQty, cartOpts);
          confirmedCart = res.data?.cart ?? res.cart ?? null;
        }

        const latestVersion = pendingVersionsRef.current.get(dishId) ?? 0;
        if (latestVersion === sentVersion) {
          pendingTargetsRef.current.delete(dishId);
        }
        if (confirmedCart) {
          serverCartRef.current = confirmedCart;
          setCart(buildProjectedCart(confirmedCart));
        }
      } catch (err) {
        // Guardrail rejection or server error: revert ONLY this failing dish immediately
        pendingTargetsRef.current.delete(dishId);
        const oldTimer = flushTimersRef.current.get(dishId);
        if (oldTimer) {
          window.clearTimeout(oldTimer);
          flushTimersRef.current.delete(dishId);
        }
        setCart(buildProjectedCart(serverCartRef.current));
        const msg =
          err instanceof ApiError
            ? err.message
            : 'Blocked by safety check — could not update dish.';
        pushToast('error', msg);
      } finally {
        inFlightRef.current.set(dishId, false);
        const latestVersion = pendingVersionsRef.current.get(dishId) ?? 0;
        if (pendingTargetsRef.current.has(dishId) && latestVersion !== sentVersion) {
          void flushDishQueue(dishId, authToken);
        } else {
          setCartBusyId((prev) => (prev === dishId ? null : prev));
        }
      }
    },
    [buildProjectedCart, pushToast]
  );

  const queueDishTarget = useCallback(
    (dishId: string, nextQty: number, authToken: string) => {
      const clampedQty = Math.max(0, Math.min(50, nextQty));
      const nextVersion = (pendingVersionsRef.current.get(dishId) ?? 0) + 1;
      pendingVersionsRef.current.set(dishId, nextVersion);
      pendingTargetsRef.current.set(dishId, clampedQty);
      setPreview(null);
      // Same-frame optimistic UI update (0ms perceived delay)
      setCart(buildProjectedCart(serverCartRef.current));

      const existingTimer = flushTimersRef.current.get(dishId);
      if (existingTimer) window.clearTimeout(existingTimer);
      const timer = window.setTimeout(() => {
        flushTimersRef.current.delete(dishId);
        void flushDishQueue(dishId, authToken);
      }, 140);
      flushTimersRef.current.set(dishId, timer);
    },
    [buildProjectedCart, flushDishQueue]
  );

  const getCurrentDisplayedQty = useCallback((dishId: string): number => {
    const pending = pendingTargetsRef.current.get(dishId);
    if (pending !== undefined) return pending;
    return serverCartRef.current?.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;
  }, []);

  const handleAddDish = (
    dishId: string,
    dishName: string,
    meta?: {
      price?: number;
      veg_type?: MenuDish['veg_type'];
      jain_friendly?: boolean;
      spice_level?: number;
      allergens?: string[];
      prep_minutes?: number;
      rating?: number;
      restaurant?: RestaurantDetail;
    }
  ) => {
    if (!token || !user) {
      pushToast('warning', 'Sign in to add dishes to your cart.');
      setAuthOpen(true);
      return;
    }
    if (meta?.price !== undefined) {
      dishMetaRef.current.set(dishId, {
        name: dishName,
        price: meta.price,
        veg_type: meta.veg_type,
        jain_friendly: meta.jain_friendly,
        spice_level: meta.spice_level,
        allergens: meta.allergens,
        prep_minutes: meta.prep_minutes,
        rating: meta.rating,
        restaurant: meta.restaurant,
      });
    }
    const nextQty = getCurrentDisplayedQty(dishId) + 1;
    queueDishTarget(dishId, nextQty, token);
  };

  const handleUpdateQty = (dishId: string, quantity: number) => {
    if (!token) return;
    queueDishTarget(dishId, quantity, token);
  };

  const handleRemoveCartItem = (dishId: string) => {
    if (!token) return;
    queueDishTarget(dishId, 0, token);
  };

  // 2-step checkout
  const handlePreviewOrder = async () => {
    if (!token) return;
    setPreviewLoading(true);
    try {
      const res = await previewOrderApi(token, {
        address_id: selectedAddressId ?? undefined,
        coupon_code: appliedCoupon,
        payment_method: paymentMethod,
      });
      setPreview(res.data);
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not review order.'
      );
    } finally {
      setPreviewLoading(false);
    }
  };

  const handlePlaceOrder = async (payload: {
    confirmation_id: string;
    high_value_confirmed?: boolean;
    payment_method: PaymentMethod;
    upi_app?: string;
    upi_id?: string;
    card_id?: string;
    verified_payment_id?: string;
    payment_label?: string;
  }) => {
    if (!token) return;
    setPlaceLoading(true);
    try {
      const res = await placeOrderApi(token, {
        ...payload,
        address_id: selectedAddressId ?? undefined,
        coupon_code: appliedCoupon,
      });
      pendingTargetsRef.current.clear();
      pendingVersionsRef.current.clear();
      for (const timer of flushTimersRef.current.values()) window.clearTimeout(timer);
      flushTimersRef.current.clear();
      setPreview(null);
      setAppliedCoupon(null);
      setCartOpen(false);
      if (typeof res.data.wallet_balance === 'number') {
        setWalletBalance(res.data.wallet_balance);
        setUser((prev) =>
          prev ? { ...prev, wallet_balance: res.data.wallet_balance! } : prev
        );
      }
      await Promise.all([
        refreshCart(token, { couponCode: null }),
        refreshOrders(token, false),
        payload.payment_method === 'WALLET' ? refreshWallet(token) : Promise.resolve(),
      ]);
      setOrders((prev) => {
        const exists = prev.some((o) => o.id === res.data.order.id);
        return exists ? prev : [res.data.order, ...prev];
      });
      setView('orders');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      pushToast('success', 'Order placed! Live tracking started.');
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not place order.'
      );
    } finally {
      setPlaceLoading(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!token) return;
    setCancellingId(orderId);
    try {
      const res = await cancelOrderApi(token, orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.data.order : o)));
      if (res.data.refunded_amount && res.data.refunded_amount > 0) {
        await refreshWallet(token);
        pushToast(
          'success',
          `Order cancelled. Refunded ₹${res.data.refunded_amount.toLocaleString('en-IN')} to Twiggy Wallet!`
        );
      } else {
        pushToast('success', 'Order cancelled.');
      }
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not cancel order.'
      );
    } finally {
      setCancellingId(null);
    }
  };

  // Ask Genie drawer chat
  const handleSendGenie = useCallback(
    async (text: string) => {
      if (!token || !user || sending) return;
      const userMsg: ChatMessage = {
        id: makeId('u'),
        role: 'user',
        text,
        timestamp: new Date().toISOString(),
      };
      const assistantId = makeId('a');
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        text: '',
        traces: [],
        dishes: [],
        preview: null,
        streaming: true,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setSending(true);

      try {
        await streamChatApi(token, text, genieSessionId, {
          onToolStart: (data) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id !== assistantId
                  ? m
                  : {
                      ...m,
                      traces: [
                        ...(m.traces ?? []),
                        {
                          id: data.id,
                          name: data.name,
                          args: data.args,
                          status: 'running',
                        },
                      ],
                    }
              )
            );
          },
          onToolResult: (data) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id !== assistantId
                  ? m
                  : {
                      ...m,
                      traces: (m.traces ?? []).map((t) =>
                        t.id === data.id
                          ? {
                              ...t,
                              status: data.ok ? 'ok' : 'blocked',
                              code: data.code,
                              summary: data.summary,
                              latency_ms: data.latency_ms,
                              output: data.output,
                            }
                          : t
                      ),
                    }
              )
            );
          },
          onDishes: (data) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id !== assistantId
                  ? m
                  : {
                      ...m,
                      dishes: data.dishes,
                    }
              )
            );
          },
          onPreview: (data) => {
            setPreview(data);
            setMessages((prev) =>
              prev.map((m) =>
                m.id !== assistantId ? m : { ...m, preview: data }
              )
            );
          },
          onOrder: (order) => {
            setPreview(null);
            setOrders((prev) => {
              const exists = prev.some((o) => o.id === order.id);
              return exists ? prev : [order, ...prev];
            });
            void refreshCart(token);
            void refreshOrders(token, false);
            pushToast('success', 'Order placed by Genie!');
          },
          onCartUpdated: () => {
            void refreshCart(token);
          },
          onQuickActions: (data) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id !== assistantId ? m : { ...m, quickActions: data.actions }
              )
            );
          },
          onMessage: (data) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id !== assistantId ? m : { ...m, text: data.text }
              )
            );
          },
          onError: (data) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id !== assistantId
                  ? m
                  : {
                      ...m,
                      role: 'error',
                      text: data.error,
                      streaming: false,
                    }
              )
            );
          },
          onDone: () => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id !== assistantId ? m : { ...m, streaming: false }
              )
            );
          },
        });
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id !== assistantId
              ? m
              : {
                  ...m,
                  role: 'error',
                  text: err instanceof Error ? err.message : 'Something went wrong.',
                  streaming: false,
                }
          )
        );
      } finally {
        setSending(false);
        setMessages((prev) =>
          prev.map((m) =>
            m.id !== assistantId ? m : { ...m, streaming: false }
          )
        );
      }
    },
    [token, user, sending, genieSessionId, refreshCart, refreshOrders, pushToast]
  );

  const handleOpenGenie = (prompt?: string) => {
    setGenieOpen(true);
    if (prompt && token && user) {
      setPendingPrompt(prompt);
    }
  };

  useEffect(() => {
    if (genieOpen && pendingPrompt && token && user && !sending) {
      const text = pendingPrompt;
      setPendingPrompt(null);
      void handleSendGenie(text);
    }
  }, [genieOpen, pendingPrompt, token, user, sending, handleSendGenie]);

  const handleResetGenie = async () => {
    if (token) {
      try {
        await resetChatApi(token, genieSessionId);
      } catch {
        // Ignore
      }
    }
    setMessages([]);
    setGenieSessionId(makeId('session'));
  };

  const handleQuickAddFromGenie = (dish: RecommendedDishCard) => {
    handleAddDish(dish.id, dish.name, {
      price: dish.price,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      rating: dish.rating,
    });
  };

  const latestAssistantPreview = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].preview) return messages[i].preview ?? null;
    }
    return null;
  }, [messages]);

  const defaultAddressLabel = useMemo(() => {
    const active = addresses.find((a) => a.id === selectedAddressId) ?? addresses.find((a) => a.is_default);
    return active?.label ?? null;
  }, [addresses, selectedAddressId]);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <Header
        user={user}
        selectedCity={selectedCity}
        defaultAddressLabel={defaultAddressLabel}
        walletBalance={walletBalance}
        view={view}
        searchQuery={searchQuery}
        cartCount={cart?.item_count ?? 0}
        cartSubtotal={cart?.pricing.subtotal ?? 0}
        activeOrderCount={activeOrderCount}
        onGoHome={handleGoHome}
        onSearchChange={setSearchQuery}
        onOpenLocation={handleOpenLocation}
        onOpenOrders={handleOpenOrders}
        onOpenCart={() => setCartOpen(true)}
        onOpenGenie={() => handleOpenGenie()}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={() => void handleLogout()}
      />

      <main>
        {view === 'home' && (
          <HomeView
            user={user}
            selectedCity={selectedCity}
            cuisines={cuisines}
            restaurants={restaurants}
            totalRestaurants={totalRestaurants}
            hasMore={hasMoreRestaurants}
            loadingMore={loadingMoreRestaurants}
            loading={restaurantsLoading}
            searchQuery={debouncedQuery}
            filters={filters}
            onChangeFilters={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
            onClearFilters={() => {
              setFilters(DEFAULT_FILTERS);
              setSearchQuery('');
              setDebouncedQuery('');
            }}
            onLoadMore={() => void loadMoreRestaurants()}
            onSelectRestaurant={handleSelectRestaurant}
            onOpenGenie={handleOpenGenie}
            imageRetryKey={imageRetryKey}
          />
        )}

        {view === 'menu' && restaurantDetail && (
          <MenuView
            restaurant={restaurantDetail}
            dishes={menuDishes}
            loading={menuLoading}
            user={user}
            cart={cart}
            cartBusyId={cartBusyId}
            onBack={handleGoHome}
            onAdd={(dish) =>
              handleAddDish(dish.id, dish.name, {
                price: dish.price,
                veg_type: dish.veg_type,
                jain_friendly: dish.jain_friendly,
                spice_level: dish.spice_level,
                allergens: dish.allergens,
                prep_minutes: dish.prep_minutes,
                rating: dish.rating,
                restaurant: restaurantDetail,
              })
            }
            onUpdateQty={(dishId, qty) => handleUpdateQty(dishId, qty)}
            imageRetryKey={imageRetryKey}
          />
        )}

        {view === 'menu' && !restaurantDetail && menuLoading && (
          <div className="mx-auto max-w-[1160px] px-4 sm:px-6 py-10 space-y-6 animate-pulse">
            <div className="h-56 rounded-3xl bg-slate-200" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-36 rounded-2xl bg-slate-100" />
              ))}
            </div>
          </div>
        )}

        {view === 'orders' && (
          <OrderTrackingView
            user={user}
            orders={orders}
            loading={ordersLoading}
            cancellingId={cancellingId}
            onBack={handleGoHome}
            onCancelOrder={(orderId) => void handleCancelOrder(orderId)}
            onOpenAuth={() => setAuthOpen(true)}
          />
        )}
      </main>

      {/* Subtle Footer */}
      <footer className="border-t border-slate-100 bg-slate-50/60 py-8 px-4 sm:px-6">
        <div className="mx-auto flex max-w-[1320px] flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <p className="font-semibold text-slate-700">
            Twiggy — Fresh, safe food delivery across 6 cities
          </p>
          <p>Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune</p>
        </div>
      </footer>

      {/* Floating Ask Genie Concierge Pill */}
      {!genieOpen && !cartOpen && (
        <button
          type="button"
          onClick={() => handleOpenGenie()}
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-[#FC8019] px-5 py-3 text-sm font-extrabold text-white shadow-xl shadow-orange-500/35 transition hover:scale-105 hover:bg-[#E86D0A] cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          <span>Ask Genie</span>
        </button>
      )}

      {/* Drawers & Modals */}
      <CartDrawer
        open={cartOpen}
        user={user}
        selectedCity={selectedCity}
        cart={cart}
        preview={preview}
        busyDishId={cartBusyId}
        previewLoading={previewLoading}
        placeLoading={placeLoading}
        addresses={addresses}
        selectedAddressId={selectedAddressId}
        onSelectAddress={handleSelectAddress}
        onCreateAddress={handleCreateAddress}
        coupons={coupons}
        appliedCoupon={appliedCoupon}
        onApplyCoupon={handleApplyCoupon}
        onRemoveCoupon={handleRemoveCoupon}
        walletBalance={walletBalance}
        walletBusy={walletBusy}
        onTopupWallet={handleTopupWallet}
        savedCards={savedCards}
        onCreateCard={handleCreateCard}
        onDeleteCard={handleDeleteCard}
        paymentMethod={paymentMethod}
        onChangePaymentMethod={handleChangePaymentMethod}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(dishId, qty) => void handleUpdateQty(dishId, qty)}
        onRemove={(dishId) => void handleRemoveCartItem(dishId)}
        onPreviewOrder={() => void handlePreviewOrder()}
        onClearPreview={() => setPreview(null)}
        onPlaceOrder={(payload) => void handlePlaceOrder(payload)}
        onOpenPaymentGateway={handleOpenPaymentGateway}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenGenie={handleOpenGenie}
      />

      <GenieDrawer
        open={genieOpen}
        user={user}
        token={token}
        messages={messages}
        sending={sending}
        cartBusyId={cartBusyId}
        pendingPreview={latestAssistantPreview}
        onClose={() => setGenieOpen(false)}
        onSend={(text) => void handleSendGenie(text)}
        onReset={() => void handleResetGenie()}
        onQuickAdd={handleQuickAddFromGenie}
        onQuickAction={(actionId: SupportQuickActionId) => {
          switch (actionId) {
            case 'recalculate_cart':
              setPreview(null);
              if (token) void refreshCart(token);
              setGenieOpen(false);
              setCartOpen(true);
              pushToast('success', 'Cart totals recalculated on the server.');
              break;
            case 'open_safety':
              setGenieOpen(false);
              handleOpenLocation('location');
              break;
            case 'open_wallet':
              setGenieOpen(false);
              handleOpenLocation('wallet');
              break;
            case 'open_addresses':
              setGenieOpen(false);
              handleOpenLocation('addresses');
              break;
            case 'retry_images':
              setImageRetryKey((k) => k + 1);
              pushToast('success', 'Reloading restaurant logos and dish photos.');
              break;
            case 'test_payment':
              setGenieOpen(false);
              setCartOpen(true);
              break;
            case 'refresh_orders':
              setGenieOpen(false);
              handleOpenOrders();
              break;
          }
        }}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <LocationProfileModal
        open={locationOpen}
        initialTab={profileInitialTab}
        user={user}
        selectedCity={selectedCity}
        saving={profileSaving}
        addresses={addresses}
        onCreateAddress={handleCreateAddress}
        onSetDefaultAddress={handleSetDefaultAddress}
        onDeleteAddress={handleDeleteAddress}
        walletBalance={walletBalance}
        walletTransactions={walletTransactions}
        walletBusy={walletBusy}
        onTopupWallet={handleTopupWallet}
        savedCards={savedCards}
        onCreateCard={handleCreateCard}
        onDeleteCard={handleDeleteCard}
        onClose={() => setLocationOpen(false)}
        onSelectCity={(city) => {
          setSelectedCity(city);
          setFilters((prev) => ({ ...prev, cuisine: '' }));
        }}
        onSaveProfile={handleSaveProfile}
      />

      {token && (
        <PaymentGatewayModal
          open={gatewayState.open}
          token={token}
          purpose={gatewayState.purpose}
          amount={gatewayState.amount}
          couponCode={appliedCoupon}
          addressId={selectedAddressId}
          userName={user?.name}
          userEmail={user?.email}
          userPhone={user?.phone ?? undefined}
          walletBalance={walletBalance}
          initialMethod={gatewayState.initialMethod}
          onClose={() => setGatewayState((prev) => ({ ...prev, open: false }))}
          onSuccess={(result) => handleGatewaySuccess(result)}
          onSwitchToWalletTopup={(shortfall) =>
            setGatewayState({
              open: true,
              purpose: 'WALLET_TOPUP',
              amount: Math.max(50, shortfall),
              initialMethod: 'UPI',
            })
          }
        />
      )}

      <AuthModal
        open={authOpen}
        defaultCity={selectedCity}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
