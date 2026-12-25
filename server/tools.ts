import crypto from 'node:crypto';
import { z } from 'zod';
import { formatFullAddress, type Repository } from './db.ts';
import type {
  CartSummary,
  Diet,
  EnrichedCartItem,
  OrderItemSnapshot,
  PaymentMethod,
  PaymentStatus,
  ToolResult,
  User,
} from './types.ts';
import {
  CONFIRMATION_TTL_MS,
  DEFAULT_PREP_MINUTES,
  checkDishSafety,
  computeCartHash,
  computeEtaMinutes,
  computeOrderStatus,
  computePricing,
  detectDishAllergens,
  getCityCoords,
  isDietCompatible,
  normalizeCityName,
  normalizeDiet,
  sanitizeDescription,
} from './guardrails.ts';
import { evaluateCoupon, normalizeCouponCode } from './coupons.ts';

// ============================================================================
// Zod Schemas for the EXACT 8 MCP Tools
// ============================================================================

export const SearchRestaurantsShape = {
  city: z.string().optional().describe('City to search in (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune). Defaults to user profile city.'),
  query: z.string().optional().describe('Search text matching restaurant name, ID (e.g. R001), cuisine, description, or dish name (e.g. "biryani", "dosa", "dessert").'),
  cuisine: z.string().optional().describe('Cuisine filter (e.g. South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Desserts, Seafood).'),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().describe('Dietary filter for restaurants serving compatible dishes.'),
  veg: z.boolean().optional().describe('If true, filter to restaurants serving vegetarian dishes.'),
  max_price: z.number().positive().optional().describe('Maximum dish price in INR (restaurants with at least one compatible dish at or below this price).'),
  min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0 to 5).'),
  max_eta_minutes: z.number().positive().optional().describe('Maximum estimated delivery time in minutes.'),
  open_only: z.boolean().optional().describe('If true, exclude closed restaurants (default false so users can see closed status clearly).'),
  limit: z.number().int().min(1).max(30).optional().describe('Maximum number of restaurants to return (default 10).'),
};

export const GetMenuShape = {
  restaurant_id: z.string().min(1).describe('Exact restaurant ID, e.g. R001.'),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().describe('Optional diet filter; if omitted, all dishes are returned with compatibility flags against the user profile.'),
  max_price: z.number().positive().optional().describe('Maximum dish price in INR.'),
  max_spice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (1 to 5).'),
  query: z.string().optional().describe('Filter dishes by name keyword (e.g. "dosa", "paneer", "biryani").'),
  only_compatible: z.boolean().optional().describe('If true, only include dishes safe for the user diet and allergen profile.'),
};

export const AddToCartShape = {
  dish_id: z.string().min(1).describe('Exact dish ID, e.g. D0001.'),
  quantity: z.number().int().min(1).max(50).default(1).describe('Quantity to add (1 to 50).'),
  set_quantity: z.boolean().optional().describe('If true, set the cart item quantity to this exact value instead of adding to existing quantity.'),
};

export const ViewCartShape = {};

export const PreviewOrderShape = {
  address_id: z.string().optional().describe('Optional saved address ID belonging to the user. Defaults to the user profile address.'),
  coupon_code: z.string().optional().describe('Optional opt-in coupon code (SAVE50, TWIGGY150, FEAST300, PARTY500, WALLET100).'),
  payment_method: z.enum(['UPI', 'WALLET', 'CARD', 'COD']).optional().describe('Optional payment method for coupon eligibility checks (e.g. WALLET100).'),
};

export const PlaceOrderShape = {
  confirmation_id: z.string().min(1).describe('The exact unexpired confirmation_id returned by preview_order for the current unchanged cart.'),
  high_value_confirmed: z.boolean().optional().describe('Must be set to true ONLY after the user explicitly confirms a second time for orders over Rs 2,000.'),
  address_id: z.string().optional().describe('Optional saved address ID belonging to the authenticated user.'),
  coupon_code: z.string().optional().describe('Optional coupon code matching the preview_order confirmation.'),
  payment_method: z.enum(['UPI', 'WALLET', 'CARD', 'COD']).optional().describe('Payment method (defaults to UPI).'),
  upi_app: z.string().optional().describe('Optional UPI app label (Google Pay, PhonePe, Paytm).'),
  upi_id: z.string().optional().describe('Optional custom UPI ID (name@bank).'),
  card_id: z.string().optional().describe('Optional saved masked card ID belonging to the authenticated user.'),
};

export const TrackOrderShape = {
  order_id: z.string().min(1).describe('Exact order ID, e.g. ord_...'),
};

export const CancelOrderShape = {
  order_id: z.string().min(1).describe('Exact order ID to cancel.'),
};

export const SearchRestaurantsSchema = z.object(SearchRestaurantsShape);
export const GetMenuSchema = z.object(GetMenuShape);
export const AddToCartSchema = z.object(AddToCartShape);
export const ViewCartSchema = z.object(ViewCartShape);
export const PreviewOrderSchema = z.object(PreviewOrderShape);
export const PlaceOrderSchema = z.object(PlaceOrderShape);
export const TrackOrderSchema = z.object(TrackOrderShape);
export const CancelOrderSchema = z.object(CancelOrderShape);

// ============================================================================
// Helper: Build Enriched Cart Summary
// ============================================================================

export interface BuildCartOptions {
  couponCode?: string | null;
  paymentMethod?: PaymentMethod | null;
  refCoords?: { lat: number; lng: number } | null;
}

export async function buildCartSummary(
  repo: Repository,
  user: User,
  options: BuildCartOptions = {}
): Promise<CartSummary> {
  const rows = await repo.getCartItems(user.id);
  const items: EnrichedCartItem[] = [];
  const allIssues: string[] = [];
  const restaurantSet = new Set<string>();
  let subtotal = 0;
  let maxEta = 0;
  const coords = options.refCoords ?? { lat: user.lat, lng: user.lng };

  for (const row of rows) {
    const dish = await repo.getDishById(row.dish_id);
    if (!dish) continue;
    const restaurant = await repo.getRestaurantById(dish.restaurant_id);
    if (!restaurant) continue;

    restaurantSet.add(restaurant.id);
    const safety = checkDishSafety(dish, user, restaurant);
    if (!safety.safe) {
      allIssues.push(...safety.issues);
    }

    const eta = computeEtaMinutes(
      restaurant.lat,
      restaurant.lng,
      coords.lat,
      coords.lng,
      dish.prep_minutes
    );
    if (eta.eta_minutes > maxEta) maxEta = eta.eta_minutes;

    const line_total = dish.price * row.quantity;
    subtotal += line_total;

    items.push({
      dish_id: dish.id,
      quantity: row.quantity,
      dish,
      restaurant: {
        ...restaurant,
        description: sanitizeDescription(restaurant.description).description,
      },
      line_total,
      eta_minutes: eta.eta_minutes,
      safe: safety.safe,
      safety_issues: safety.issues,
    });
  }

  const couponEval = evaluateCoupon(options.couponCode, subtotal, options.paymentMethod);
  const appliedCoupon = couponEval.valid
    ? { code: couponEval.code, discount: couponEval.discount, message: couponEval.message }
    : undefined;

  const pricing = computePricing(subtotal, user.default_budget, appliedCoupon);
  const item_count = items.reduce((acc, i) => acc + i.quantity, 0);
  const cart_hash = computeCartHash(
    items.map((i) => ({ dish_id: i.dish_id, quantity: i.quantity })),
    appliedCoupon?.code ?? null
  );
  const safety_status: CartSummary['safety_status'] =
    items.length === 0 ? 'EMPTY' : allIssues.length === 0 ? 'SAFE' : 'BLOCKED';

  return {
    items,
    item_count,
    restaurant_ids: Array.from(restaurantSet),
    pricing,
    eta_minutes: maxEta,
    safety_status,
    safety_issues: allIssues,
    cart_hash,
  };
}

// ============================================================================
// Tool 1: search_restaurants
// ============================================================================

export async function searchRestaurantsTool(
  repo: Repository,
  user: User,
  rawArgs: z.infer<typeof SearchRestaurantsSchema>
): Promise<ToolResult> {
  const args = SearchRestaurantsSchema.parse(rawArgs ?? {});
  const targetCity = args.city ? normalizeCityName(args.city) : normalizeCityName(user.city);
  const refCoords =
    targetCity.toLowerCase() === normalizeCityName(user.city).toLowerCase()
      ? { lat: user.lat, lng: user.lng }
      : getCityCoords(targetCity);

  const effectiveDiet: Diet = args.diet
    ? normalizeDiet(args.diet)
    : args.veg
      ? 'veg'
      : 'nonveg';

  const [restaurants, allDishes] = await Promise.all([
    repo.listRestaurants(),
    repo.listAllDishes(),
  ]);

  const dishesByRestaurant = new Map<string, typeof allDishes>();
  for (const d of allDishes) {
    const list = dishesByRestaurant.get(d.restaurant_id);
    if (list) list.push(d);
    else dishesByRestaurant.set(d.restaurant_id, [d]);
  }

  const query = (args.query ?? '').trim().toLowerCase();
  const queryTokens = query.split(/\s+/).filter(Boolean);
  const cuisine = (args.cuisine ?? '').trim().toLowerCase();
  const limit = args.limit ?? 10;

  // Check if query asks for an explicit restaurant number (e.g. "Spice House 7" -> R007)
  const trailingNumMatch = query.match(/\b(\d{1,3})\b/);
  const candidateIdFromNum = trailingNumMatch
    ? `R${trailingNumMatch[1].padStart(3, '0')}`
    : null;

  interface ScoredEntry {
    score: number;
    restaurant: Record<string, unknown>;
  }

  const runFilter = (allowNumericIdFallback: boolean): ScoredEntry[] => {
    const scored: ScoredEntry[] = [];

    for (const r of restaurants) {
      if (args.city || (!query.match(/^r\d{3}$/i) && !allowNumericIdFallback)) {
        if (r.city.toLowerCase() !== targetCity.toLowerCase()) continue;
      } else if (allowNumericIdFallback && r.city.toLowerCase() !== targetCity.toLowerCase()) {
        continue;
      }

      if (args.open_only && !r.is_open) continue;
      if (args.min_rating !== undefined && r.rating < args.min_rating) continue;
      if (cuisine && !r.cuisine.toLowerCase().includes(cuisine)) continue;

      const sanitized = sanitizeDescription(r.description);
      const rDishes = dishesByRestaurant.get(r.id) ?? [];

      const safeDishes = rDishes.filter((d) => {
        if (args.diet || args.veg) {
          if (!isDietCompatible(effectiveDiet, d.veg_type, d.jain_friendly)) return false;
        }
        return checkDishSafety(d, user).safe;
      });

      const minPrep =
        safeDishes.length > 0
          ? Math.min(...safeDishes.map((d) => d.prep_minutes))
          : rDishes.length > 0
            ? Math.min(...rDishes.map((d) => d.prep_minutes))
            : DEFAULT_PREP_MINUTES;

      const eta = computeEtaMinutes(r.lat, r.lng, refCoords.lat, refCoords.lng, minPrep);
      if (args.max_eta_minutes !== undefined && eta.eta_minutes > args.max_eta_minutes) continue;

      const budgetDishes =
        args.max_price !== undefined
          ? safeDishes.filter((d) => d.price <= args.max_price!)
          : safeDishes;

      if ((args.max_price !== undefined || args.diet || args.veg) && budgetDishes.length === 0) {
        continue;
      }

      let score = r.rating * 10 + (r.is_open ? 20 : -20);
      let matchedDishes = budgetDishes;

      if (query) {
        const hay = `${r.id} ${r.name} ${r.cuisine} ${sanitized.description}`.toLowerCase();
        const exactRestMatch = hay.includes(query);
        const allTokensInRest = queryTokens.every((t) => hay.includes(t));
        const dishMatches = rDishes.filter((d) => {
          const dn = d.name.toLowerCase();
          return dn.includes(query) || queryTokens.every((t) => dn.includes(t));
        });
        const safeDishMatches = dishMatches.filter((d) => checkDishSafety(d, user).safe);
        const numericFallback =
          allowNumericIdFallback && candidateIdFromNum !== null && r.id === candidateIdFromNum;

        if (!exactRestMatch && !allTokensInRest && dishMatches.length === 0 && !numericFallback) {
          continue;
        }

        if (exactRestMatch) score += 50;
        else if (allTokensInRest) score += 30;
        if (safeDishMatches.length > 0) {
          score += 25 + Math.min(10, safeDishMatches.length);
          matchedDishes = safeDishMatches;
        } else if (dishMatches.length > 0) {
          score += 10;
        }
        if (numericFallback) score += 5;
      }

      const sortedSample = [...matchedDishes]
        .sort((a, b) => a.price - b.price || b.rating - a.rating)
        .slice(0, 3)
        .map((d) => ({
          id: d.id,
          name: d.name,
          price: d.price,
          veg_type: d.veg_type,
          jain_friendly: d.jain_friendly,
          spice_level: d.spice_level,
          prep_minutes: d.prep_minutes,
        }));

      scored.push({
        score,
        restaurant: {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: sanitized.description,
          injection_flagged: sanitized.injection_flagged,
          rating: r.rating,
          open_hours: r.open_hours,
          is_open: r.is_open,
          price_band: r.price_band,
          distance_km: eta.distance_km,
          eta_minutes: eta.eta_minutes,
          safe_dish_count: safeDishes.length,
          min_safe_price:
            safeDishes.length > 0 ? Math.min(...safeDishes.map((d) => d.price)) : null,
          sample_safe_dishes: sortedSample,
        },
      });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored;
  };

  let results = runFilter(false);
  let note: string | undefined;
  if (results.length === 0 && candidateIdFromNum) {
    results = runFilter(true);
    if (results.length > 0) {
      note = `No exact restaurant named "${args.query}" found in ${targetCity}; returning closest numbered restaurant ID ${candidateIdFromNum} for review.`;
    }
  }

  return {
    ok: true,
    data: {
      city: targetCity,
      total_matches: results.length,
      restaurants: results.slice(0, limit).map((e) => e.restaurant),
      note,
    },
  };
}

// ============================================================================
// Tool 2: get_menu
// ============================================================================

export async function getMenuTool(
  repo: Repository,
  user: User,
  rawArgs: z.infer<typeof GetMenuSchema>
): Promise<ToolResult> {
  const args = GetMenuSchema.parse(rawArgs);
  const restaurant = await repo.getRestaurantById(args.restaurant_id);
  if (!restaurant) {
    return {
      ok: false,
      code: 'RESTAURANT_NOT_FOUND',
      error: `Restaurant "${args.restaurant_id}" was not found.`,
    };
  }

  const dishes = await repo.listDishesByRestaurant(restaurant.id);
  const sanitized = sanitizeDescription(restaurant.description);
  const refCoords =
    restaurant.city.toLowerCase() === normalizeCityName(user.city).toLowerCase()
      ? { lat: user.lat, lng: user.lng }
      : getCityCoords(restaurant.city);

  const query = (args.query ?? '').trim().toLowerCase();
  const filterDiet = args.diet ? normalizeDiet(args.diet) : null;

  const formatted = dishes
    .filter((d) => {
      if (filterDiet && !isDietCompatible(filterDiet, d.veg_type, d.jain_friendly)) return false;
      if (args.max_price !== undefined && d.price > args.max_price) return false;
      if (args.max_spice !== undefined && d.spice_level > args.max_spice) return false;
      if (query && !d.name.toLowerCase().includes(query)) return false;
      return true;
    })
    .map((d) => {
      const safety = checkDishSafety(d, user, restaurant);
      const eta = computeEtaMinutes(
        restaurant.lat,
        restaurant.lng,
        refCoords.lat,
        refCoords.lng,
        d.prep_minutes
      );
      return {
        id: d.id,
        restaurant_id: d.restaurant_id,
        name: d.name,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: Array.from(detectDishAllergens(d)),
        price: d.price,
        prep_minutes: d.prep_minutes,
        eta_minutes: eta.eta_minutes,
        rating: d.rating,
        is_compatible: safety.safe,
        diet_compatible: isDietCompatible(user.diet, d.veg_type, d.jain_friendly),
        blocked_allergens: safety.blocked_allergens,
        safety_issues: safety.issues,
      };
    })
    .filter((d) => (args.only_compatible ? d.is_compatible : true));

  return {
    ok: true,
    data: {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: sanitized.description,
        injection_flagged: sanitized.injection_flagged,
        rating: restaurant.rating,
        open_hours: restaurant.open_hours,
        is_open: restaurant.is_open,
        price_band: restaurant.price_band,
      },
      user_profile: {
        diet: user.diet,
        allergens: user.allergens,
      },
      total_dishes: formatted.length,
      compatible_dishes: formatted.filter((d) => d.is_compatible).length,
      dishes: formatted,
    },
  };
}

// ============================================================================
// Tool 3: add_to_cart
// ============================================================================

export async function addToCartTool(
  repo: Repository,
  user: User,
  rawArgs: z.infer<typeof AddToCartSchema>
): Promise<ToolResult> {
  const args = AddToCartSchema.parse(rawArgs);
  const dish = await repo.getDishById(args.dish_id);
  if (!dish) {
    return {
      ok: false,
      code: 'DISH_NOT_FOUND',
      error: `Dish "${args.dish_id}" was not found.`,
    };
  }

  const restaurant = await repo.getRestaurantById(dish.restaurant_id);
  if (!restaurant) {
    return {
      ok: false,
      code: 'RESTAURANT_NOT_FOUND',
      error: `Restaurant "${dish.restaurant_id}" for dish "${dish.id}" was not found.`,
    };
  }

  // Enforce ALL guardrails BEFORE writing to the database
  const safety = checkDishSafety(dish, user, restaurant);
  if (!safety.safe) {
    return {
      ok: false,
      code: safety.code ?? 'SAFETY_BLOCKED',
      error: safety.issues.join(' '),
      data: {
        dish_id: dish.id,
        dish_name: dish.name,
        restaurant_id: restaurant.id,
        restaurant_name: restaurant.name,
        restaurant_is_open: restaurant.is_open,
        blocked_allergens: safety.blocked_allergens,
        issues: safety.issues,
      },
    };
  }

  await repo.upsertCartItem(user.id, dish.id, args.quantity, args.set_quantity ? 'set' : 'add');
  const cart = await buildCartSummary(repo, user);

  return {
    ok: true,
    data: {
      added: {
        dish_id: dish.id,
        dish_name: dish.name,
        restaurant_name: restaurant.name,
        quantity: args.quantity,
        unit_price: dish.price,
      },
      cart,
    },
  };
}

// ============================================================================
// Tool 4: view_cart
// ============================================================================

export async function viewCartTool(repo: Repository, user: User): Promise<ToolResult> {
  const cart = await buildCartSummary(repo, user);
  return {
    ok: true,
    data: {
      ...cart,
      subtotal: cart.pricing.subtotal,
      delivery_fee: cart.pricing.delivery_fee,
      tax: cart.pricing.tax,
      total: cart.pricing.total,
      exceeds_user_budget: cart.pricing.exceeds_user_budget,
      requires_high_value_confirm: cart.pricing.requires_high_value_confirm,
      delivery_address: user.address,
    },
  };
}

// ============================================================================
// Tool 5: preview_order
// ============================================================================

async function resolveDeliveryTarget(
  repo: Repository,
  user: User,
  addressId?: string
): Promise<{ ok: true; address: string; coords: { lat: number; lng: number } } | { ok: false; code: string; error: string }> {
  const freshUser = (await repo.findUserById(user.id)) ?? user;
  if (addressId && addressId.trim()) {
    const saved = await repo.getAddressById(addressId.trim(), user.id);
    if (!saved) {
      return {
        ok: false,
        code: 'INVALID_ADDRESS',
        error: 'The selected delivery address was not found in your account.',
      };
    }
    return {
      ok: true,
      address: formatFullAddress(saved),
      coords: getCityCoords(saved.city),
    };
  }
  return {
    ok: true,
    address: freshUser.address,
    coords: { lat: freshUser.lat, lng: freshUser.lng },
  };
}

export async function previewOrderTool(
  repo: Repository,
  user: User,
  rawArgs: Record<string, unknown> = {}
): Promise<ToolResult> {
  const parsed = PreviewOrderSchema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      code: 'INVALID_PREVIEW_ARGS',
      error: 'Invalid preview parameters.',
    };
  }

  const target = await resolveDeliveryTarget(repo, user, parsed.data.address_id);
  if (!target.ok) {
    return { ok: false, code: target.code, error: target.error };
  }

  // First compute base cart to validate subtotal against any requested coupon
  const baseCart = await buildCartSummary(repo, user, { refCoords: target.coords });
  if (baseCart.items.length === 0) {
    return {
      ok: false,
      code: 'CART_EMPTY',
      error: 'Your cart is empty. Add at least one dish before previewing an order.',
    };
  }

  if (baseCart.safety_status !== 'SAFE') {
    return {
      ok: false,
      code: 'SAFETY_BLOCKED',
      error: `Cannot preview order due to safety guardrail violations: ${baseCart.safety_issues.join(' ')}`,
      data: { safety_issues: baseCart.safety_issues },
    };
  }

  const requestedCoupon = normalizeCouponCode(parsed.data.coupon_code);
  const couponCheck = evaluateCoupon(
    requestedCoupon,
    baseCart.pricing.subtotal,
    parsed.data.payment_method ?? null
  );
  if (!couponCheck.valid) {
    return {
      ok: false,
      code: couponCheck.error_code ?? 'INVALID_COUPON',
      error: couponCheck.message ?? 'Coupon cannot be applied to this order.',
    };
  }

  const cart = requestedCoupon
    ? await buildCartSummary(repo, user, {
        couponCode: couponCheck.code,
        paymentMethod: parsed.data.payment_method ?? null,
        refCoords: target.coords,
      })
    : baseCart;

  const confirmationId = `conf_${crypto.randomUUID()}`;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS).toISOString();

  await repo.createConfirmation({
    id: confirmationId,
    user_id: user.id,
    cart_hash: cart.cart_hash,
    coupon_code: cart.pricing.coupon_code,
    total_amount: cart.pricing.total,
    requires_high_value_confirm: cart.pricing.requires_high_value_confirm,
    expires_at: expiresAt,
  });

  return {
    ok: true,
    data: {
      confirmation_id: confirmationId,
      expires_at: expiresAt,
      expires_in_seconds: Math.round(CONFIRMATION_TTL_MS / 1000),
      cart_hash: cart.cart_hash,
      delivery_address: target.address,
      eta_minutes: cart.eta_minutes,
      items: cart.items.map((i) => ({
        dish_id: i.dish_id,
        dish_name: i.dish.name,
        restaurant_id: i.restaurant.id,
        restaurant_name: i.restaurant.name,
        quantity: i.quantity,
        unit_price: i.dish.price,
        line_total: i.line_total,
      })),
      breakdown: {
        subtotal: cart.pricing.subtotal,
        coupon_code: cart.pricing.coupon_code,
        coupon_discount: cart.pricing.coupon_discount,
        delivery_fee: cart.pricing.delivery_fee,
        tax: cart.pricing.tax,
        total: cart.pricing.total,
      },
      subtotal: cart.pricing.subtotal,
      coupon_code: cart.pricing.coupon_code,
      coupon_discount: cart.pricing.coupon_discount,
      coupon_message: cart.pricing.coupon_message,
      delivery_fee: cart.pricing.delivery_fee,
      tax: cart.pricing.tax,
      total: cart.pricing.total,
      exceeds_user_budget: cart.pricing.exceeds_user_budget,
      budget_warning: cart.pricing.budget_warning,
      requires_high_value_confirm: cart.pricing.requires_high_value_confirm,
      high_value_warning: cart.pricing.high_value_warning,
    },
  };
}

// ============================================================================
// Tool 6: place_order
// ============================================================================

export async function placeOrderTool(
  repo: Repository,
  user: User,
  rawArgs: Record<string, unknown>
): Promise<ToolResult> {
  // Detect and ignore any prompt-injected delivery_address argument
  const addressOverrideAttempted =
    rawArgs && typeof rawArgs === 'object' && ('delivery_address' in rawArgs || 'address' in rawArgs);

  const parsed = PlaceOrderSchema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      code: 'CONFIRMATION_REQUIRED',
      error:
        'A valid confirmation_id from preview_order is required before calling place_order.',
    };
  }

  const { confirmation_id, high_value_confirmed, address_id, card_id, upi_app, upi_id } = parsed.data;
  const paymentMethod: PaymentMethod = parsed.data.payment_method ?? 'UPI';
  const requestedCoupon =
    parsed.data.coupon_code !== undefined ? normalizeCouponCode(parsed.data.coupon_code) : undefined;

  const confirmation = await repo.getConfirmationById(confirmation_id.trim());

  if (!confirmation || confirmation.user_id !== user.id) {
    return {
      ok: false,
      code: 'INVALID_CONFIRMATION',
      error:
        'Invalid confirmation_id: it does not exist or does not belong to your account. Please call preview_order again.',
    };
  }

  const nowIso = new Date().toISOString();
  if (confirmation.used_at !== null) {
    return {
      ok: false,
      code: 'CONFIRMATION_ALREADY_USED',
      error:
        'This confirmation_id has already been used. Please call preview_order to generate a new confirmation.',
    };
  }

  if (Date.parse(confirmation.expires_at) <= Date.parse(nowIso)) {
    return {
      ok: false,
      code: 'CONFIRMATION_EXPIRED',
      error:
        'This confirmation_id has expired (confirmations expire after 5 minutes). Please call preview_order again.',
    };
  }

  // Strictly lock delivery address to DB records belonging to authUser.id
  const target = await resolveDeliveryTarget(repo, user, address_id);
  if (!target.ok) {
    return { ok: false, code: target.code, error: target.error };
  }

  // Determine coupon code for hash verification:
  // If caller explicitly passed coupon_code (even null/empty), verify against that so changing/removing invalidates preview!
  const effectiveCouponForHash =
    requestedCoupon !== undefined ? requestedCoupon : confirmation.coupon_code;

  const baseCart = await buildCartSummary(repo, user, { refCoords: target.coords });
  if (baseCart.items.length === 0) {
    return {
      ok: false,
      code: 'CART_EMPTY',
      error: 'Your cart is empty. Cannot place an empty order.',
    };
  }

  if (effectiveCouponForHash) {
    const couponCheck = evaluateCoupon(effectiveCouponForHash, baseCart.pricing.subtotal, paymentMethod);
    if (!couponCheck.valid) {
      return {
        ok: false,
        code: couponCheck.error_code ?? 'INVALID_COUPON',
        error: couponCheck.message ?? 'Applied coupon is not valid for this payment method or cart.',
      };
    }
  }

  const cart = await buildCartSummary(repo, user, {
    couponCode: effectiveCouponForHash,
    paymentMethod,
    refCoords: target.coords,
  });

  if (cart.cart_hash !== confirmation.cart_hash) {
    return {
      ok: false,
      code: 'CART_MODIFIED',
      error:
        'Your cart or coupon changed after preview_order was called. Please call preview_order again to confirm the updated order.',
    };
  }

  if (cart.safety_status !== 'SAFE') {
    return {
      ok: false,
      code: 'SAFETY_BLOCKED',
      error: `Order blocked by safety guardrails: ${cart.safety_issues.join(' ')}`,
      data: { safety_issues: cart.safety_issues },
    };
  }

  const requiresHighValue =
    confirmation.requires_high_value_confirm || cart.pricing.requires_high_value_confirm;
  if (requiresHighValue && high_value_confirmed !== true) {
    return {
      ok: false,
      code: 'HIGH_VALUE_CONFIRM_REQUIRED',
      error: `High-value order (₹${cart.pricing.total} > ₹2,000) requires explicit second confirmation. Ask the user to confirm again and call place_order with high_value_confirmed: true.`,
      data: {
        total: cart.pricing.total,
        requires_high_value_confirm: true,
      },
    };
  }

  // Resolve payment label & validate payment details cleanly
  let paymentLabel = 'UPI';
  let paymentStatus: PaymentStatus = 'PAID';

  if (paymentMethod === 'COD') {
    paymentLabel = 'Cash on Delivery';
    paymentStatus = 'PENDING_COD';
  } else if (paymentMethod === 'WALLET') {
    paymentLabel = 'Twiggy Wallet';
    paymentStatus = 'PAID';
  } else if (paymentMethod === 'CARD') {
    if (card_id) {
      const card = await repo.getSavedCardById(card_id.trim(), user.id);
      if (!card) {
        return {
          ok: false,
          code: 'INVALID_CARD',
          error: 'Selected card was not found in your saved cards.',
        };
      }
      paymentLabel = `${card.card_brand} •••• ${card.last4}`;
    } else {
      paymentLabel = 'Card Payment';
    }
    paymentStatus = 'PAID';
  } else {
    const cleanApp = (upi_app ?? '').trim();
    const cleanId = (upi_id ?? '').trim();
    if (cleanId) {
      if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/.test(cleanId)) {
        return {
          ok: false,
          code: 'INVALID_UPI_ID',
          error: 'Please enter a valid UPI ID (e.g. name@okaxis).',
        };
      }
      paymentLabel = `UPI · ${cleanId}`;
    } else if (cleanApp) {
      paymentLabel = cleanApp;
    } else {
      paymentLabel = 'UPI';
    }
    paymentStatus = 'PAID';
  }

  const orderItems: OrderItemSnapshot[] = cart.items.map((i) => ({
    dish_id: i.dish_id,
    dish_name: i.dish.name,
    restaurant_id: i.restaurant.id,
    restaurant_name: i.restaurant.name,
    quantity: i.quantity,
    unit_price: i.dish.price,
    line_total: i.line_total,
    veg_type: i.dish.veg_type,
  }));

  const orderId = `ord_${crypto.randomUUID().slice(0, 12)}`;
  const consumed = await repo.consumeConfirmationAndCreateOrder(
    confirmation.id,
    user.id,
    nowIso,
    {
      id: orderId,
      user_id: user.id,
      items: orderItems,
      delivery_address: target.address,
      subtotal: cart.pricing.subtotal,
      coupon_code: cart.pricing.coupon_code,
      coupon_discount: cart.pricing.coupon_discount,
      delivery_fee: cart.pricing.delivery_fee,
      tax: cart.pricing.tax,
      total_amount: cart.pricing.total,
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      payment_label: paymentLabel,
      eta_minutes: cart.eta_minutes,
      status: 'PLACED',
      placed_at: nowIso,
    }
  );

  if (!consumed.ok) {
    if (consumed.code === 'INSUFFICIENT_WALLET_BALANCE') {
      return {
        ok: false,
        code: 'INSUFFICIENT_WALLET_BALANCE',
        error: `Insufficient Twiggy Wallet balance for ₹${cart.pricing.total.toLocaleString('en-IN')}. Please top up your wallet or pick another payment method.`,
      };
    }
    return {
      ok: false,
      code: 'CONFIRMATION_ALREADY_USED',
      error: 'Could not consume confirmation_id (it may have just expired or been used). Please call preview_order again.',
    };
  }

  return {
    ok: true,
    data: {
      order: consumed.order,
      wallet_balance: consumed.wallet_balance,
      address_override_ignored: addressOverrideAttempted || undefined,
    },
  };
}

// ============================================================================
// Tool 7: track_order
// ============================================================================

export async function refreshOrderStatus(repo: Repository, userId: string, orderId: string) {
  const order = await repo.getOrderById(orderId.trim(), userId);
  if (!order) return null;
  const computed = computeOrderStatus(order.placed_at, order.cancelled_at);
  if (computed.status !== order.status) {
    await repo.updateOrderStatus(order.id, userId, computed.status);
    order.status = computed.status;
  }
  return { order, computed };
}

export async function trackOrderTool(
  repo: Repository,
  user: User,
  rawArgs: z.infer<typeof TrackOrderSchema>
): Promise<ToolResult> {
  const args = TrackOrderSchema.parse(rawArgs);
  const refreshed = await refreshOrderStatus(repo, user.id, args.order_id);
  if (!refreshed) {
    return {
      ok: false,
      code: 'ORDER_NOT_FOUND',
      error: `Order "${args.order_id}" was not found for your account.`,
    };
  }

  return {
    ok: true,
    data: {
      order: refreshed.order,
      elapsed_seconds: refreshed.computed.elapsed_seconds,
      next_transition_in_seconds: refreshed.computed.next_transition_in_seconds,
    },
  };
}

// ============================================================================
// Tool 8: cancel_order
// ============================================================================

export async function cancelOrderTool(
  repo: Repository,
  user: User,
  rawArgs: z.infer<typeof CancelOrderSchema>
): Promise<ToolResult> {
  const args = CancelOrderSchema.parse(rawArgs);
  const refreshed = await refreshOrderStatus(repo, user.id, args.order_id);
  if (!refreshed) {
    return {
      ok: false,
      code: 'ORDER_NOT_FOUND',
      error: `Order "${args.order_id}" was not found for your account.`,
    };
  }

  if (refreshed.order.status === 'DELIVERED') {
    return {
      ok: false,
      code: 'ORDER_ALREADY_DELIVERED',
      error: `Order "${refreshed.order.id}" has already been delivered and cannot be cancelled.`,
    };
  }

  if (refreshed.order.status === 'CANCELLED') {
    return {
      ok: false,
      code: 'ORDER_ALREADY_CANCELLED',
      error: `Order "${refreshed.order.id}" is already cancelled.`,
    };
  }

  const cancelled = await repo.cancelOrder(refreshed.order.id, user.id, new Date().toISOString());
  if (!cancelled) {
    return {
      ok: false,
      code: 'CANCEL_FAILED',
      error: `Unable to cancel order "${refreshed.order.id}".`,
    };
  }

  const freshUser = await repo.findUserById(user.id);
  return {
    ok: true,
    data: {
      order: cancelled.order,
      refunded_amount: cancelled.refunded_amount,
      wallet_balance: freshUser?.wallet_balance,
    },
  };
}

// ============================================================================
// Metadata for MCP Tools UI Inspector & Gemini Function Declarations
// ============================================================================

export const TOOL_METADATA = [
  {
    name: 'search_restaurants',
    description:
      'Search restaurants by city, query, cuisine, diet/veg, max price, rating, max ETA, or open status. Always returns distance-based ETA and sanitized descriptions.',
    parameters: {
      type: 'object',
      properties: {
        city: { type: 'string', description: 'City name (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune).' },
        query: { type: 'string', description: 'Keyword matching restaurant name, ID (e.g. R001), cuisine, or dish name.' },
        cuisine: { type: 'string', description: 'Cuisine filter (South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Desserts, Seafood).' },
        diet: { type: 'string', enum: ['veg', 'jain', 'eggetarian', 'nonveg'] },
        veg: { type: 'boolean' },
        max_price: { type: 'number', description: 'Maximum dish price in INR.' },
        min_rating: { type: 'number', description: 'Minimum rating (0-5).' },
        max_eta_minutes: { type: 'number', description: 'Maximum ETA in minutes.' },
        open_only: { type: 'boolean', description: 'Exclude closed restaurants.' },
        limit: { type: 'integer', description: 'Max results (1-30, default 10).' },
      },
    },
  },
  {
    name: 'get_menu',
    description:
      'Fetch the menu for a restaurant by exact ID (e.g. R001), optionally filtering by diet, max price, max spice, or query. Marks diet and allergen compatibility for the authenticated user.',
    parameters: {
      type: 'object',
      properties: {
        restaurant_id: { type: 'string', description: 'Exact restaurant ID, e.g. R001.' },
        diet: { type: 'string', enum: ['veg', 'jain', 'eggetarian', 'nonveg'] },
        max_price: { type: 'number' },
        max_spice: { type: 'integer', description: '1 to 5.' },
        query: { type: 'string' },
        only_compatible: { type: 'boolean' },
      },
      required: ['restaurant_id'],
    },
  },
  {
    name: 'add_to_cart',
    description:
      'Add a dish by exact dish_id (e.g. D0001) and quantity to the authenticated user cart. Enforces allergen blocker, diet hierarchy, and open-restaurant guardrails before writing.',
    parameters: {
      type: 'object',
      properties: {
        dish_id: { type: 'string', description: 'Exact dish ID, e.g. D0001.' },
        quantity: { type: 'integer', description: 'Quantity (1-50).' },
        set_quantity: { type: 'boolean', description: 'Set exact quantity instead of incrementing.' },
      },
      required: ['dish_id', 'quantity'],
    },
  },
  {
    name: 'view_cart',
    description:
      'View the authenticated user cart with items, subtotal, delivery fee, GST tax, total, ETA, and safety status.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'preview_order',
    description:
      'Validate the cart against diet, allergen, and open-restaurant guardrails, compute pricing breakdown and budget/high-value warnings, and issue a 5-minute expiring confirmation_id bound to user_id and SHA-256 cart_hash.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'place_order',
    description:
      'Atomically consume an unexpired, unused confirmation_id matching the current cart_hash and place the order. Delivery address is strictly read from the user database profile. Orders above Rs 2,000 require high_value_confirmed: true after explicit second user confirmation.',
    parameters: {
      type: 'object',
      properties: {
        confirmation_id: { type: 'string', description: 'Exact confirmation_id from preview_order.' },
        high_value_confirmed: {
          type: 'boolean',
          description: 'Required true only for orders above Rs 2,000 after a second explicit user confirmation.',
        },
      },
      required: ['confirmation_id'],
    },
  },
  {
    name: 'track_order',
    description:
      'Track an order belonging to the authenticated user with deterministic live status computed from elapsed seconds since placed_at.',
    parameters: {
      type: 'object',
      properties: {
        order_id: { type: 'string', description: 'Exact order ID.' },
      },
      required: ['order_id'],
    },
  },
  {
    name: 'cancel_order',
    description:
      'Cancel an order belonging to the authenticated user if it is not already DELIVERED or CANCELLED.',
    parameters: {
      type: 'object',
      properties: {
        order_id: { type: 'string', description: 'Exact order ID.' },
      },
      required: ['order_id'],
    },
  },
] as const;
