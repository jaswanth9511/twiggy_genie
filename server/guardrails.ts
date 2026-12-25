import crypto from 'node:crypto';
import type {
  CanonicalAllergen,
  Diet,
  Dish,
  OrderStatus,
  PricingBreakdown,
  Restaurant,
  User,
  VegType,
} from './types.ts';

export const HIGH_VALUE_THRESHOLD = 2000;
export const GST_RATE = 0.05;
export const URBAN_SPEED_KMH = 25;
export const PICKUP_BUFFER_MINUTES = 4;
export const DEFAULT_PREP_MINUTES = 20;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

export const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  'new delhi': { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

export function getCityCoords(city: string): { lat: number; lng: number } {
  const key = (city || 'bengaluru').trim().toLowerCase();
  return CITY_COORDS[key] ?? CITY_COORDS.bengaluru;
}

export function normalizeCityName(city: string): string {
  const key = (city || 'bengaluru').trim().toLowerCase();
  const map: Record<string, string> = {
    bengaluru: 'Bengaluru',
    bangalore: 'Bengaluru',
    mumbai: 'Mumbai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    hyderabad: 'Hyderabad',
    chennai: 'Chennai',
    pune: 'Pune',
  };
  return map[key] ?? (city.trim() || 'Bengaluru');
}

export function normalizeDiet(diet: string | undefined | null): Diet {
  const key = (diet || 'veg').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (key === 'jain') return 'jain';
  if (key === 'veg' || key === 'vegetarian') return 'veg';
  if (key === 'egg' || key === 'eggetarian' || key === 'eggitarian') return 'eggetarian';
  if (key === 'nonveg' || key === 'nonvegetarian' || key === 'all') return 'nonveg';
  return 'veg';
}

const ALLERGEN_ALIASES: Record<CanonicalAllergen, string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts'],
  shellfish: [
    'shellfish',
    'prawn',
    'prawns',
    'shrimp',
    'shrimps',
    'crab',
    'crabs',
    'lobster',
    'lobsters',
    'mussel',
    'mussels',
    'oyster',
    'oysters',
    'squid',
    'clam',
    'clams',
    'scallop',
    'scallops',
  ],
  treenut: [
    'treenut',
    'treenuts',
    'tree nut',
    'tree nuts',
    'tree_nut',
    'tree_nuts',
    'almond',
    'almonds',
    'cashew',
    'cashews',
    'walnut',
    'walnuts',
    'pistachio',
    'pistachios',
    'kaju',
    'badam',
    'hazelnut',
    'hazelnuts',
    'pecan',
    'pecans',
    'macadamia',
    'nuts',
  ],
  dairy: [
    'dairy',
    'milk',
    'cheese',
    'butter',
    'ghee',
    'cream',
    'curd',
    'yogurt',
    'yoghurt',
    'paneer',
    'malai',
    'whey',
    'lactose',
    'dahi',
    'lassi',
    'raita',
    'kheer',
    'kulfi',
    'rabri',
    'khoya',
    'mawa',
    'buttermilk',
  ],
  gluten: [
    'gluten',
    'wheat',
    'maida',
    'barley',
    'rye',
    'naan',
    'roti',
    'paratha',
    'bread',
    'pasta',
    'kulcha',
    'bhatura',
    'chapati',
    'chapatti',
    'phulka',
    'poori',
    'puri',
    'noodle',
    'noodles',
    'chowmein',
    'hakka',
  ],
  egg: ['egg', 'eggs', 'anda', 'omelette', 'omelet', 'mayo', 'mayonnaise'],
  soy: ['soy', 'soya', 'tofu', 'edamame', 'tempeh', 'miso'],
  fish: [
    'fish',
    'fishes',
    'salmon',
    'tuna',
    'cod',
    'pomfret',
    'surmai',
    'rohu',
    'hilsa',
    'mackerel',
    'sardine',
    'anchovy',
    'tilapia',
  ],
  sesame: ['sesame', 'til', 'tahini'],
};

const COMPACT_ALIAS_TO_CANONICAL = new Map<string, CanonicalAllergen>();
for (const [canonical, aliases] of Object.entries(ALLERGEN_ALIASES) as Array<
  [CanonicalAllergen, string[]]
>) {
  for (const alias of aliases) {
    COMPACT_ALIAS_TO_CANONICAL.set(alias.toLowerCase().replace(/[\s_-]+/g, ''), canonical);
  }
}

export function normalizeAllergen(raw: string): CanonicalAllergen | null {
  const compact = (raw || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!compact) return null;
  return COMPACT_ALIAS_TO_CANONICAL.get(compact) ?? null;
}

export function normalizeAllergenList(list: string[] | undefined | null): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const trimmed = String(item || '').trim().toLowerCase();
    if (!trimmed) continue;
    const canonical = normalizeAllergen(trimmed);
    const val = canonical ?? trimmed;
    if (!seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  }
  return out;
}

export function formatAllergenLabel(allergen: string): string {
  const canonical = normalizeAllergen(allergen);
  if (canonical === 'treenut') return 'tree nut';
  return canonical ?? allergen.replace(/_/g, ' ');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripNegatedAllergenPhrases(name: string): string {
  return name
    .toLowerCase()
    .replace(/\beggless\b/g, ' ')
    .replace(/\beggplants?\b/g, ' ')
    .replace(/\b[a-z]+[\s-]+free\b/g, ' ')
    .replace(/\bno[\s-]+(peanuts?|nuts?|dairy|milk|gluten|eggs?|soy|soya|shellfish|fish|sesame|butter|ghee|cheese|paneer|cream|wheat)\b/g, ' ')
    .replace(/\bwithout[\s-]+(peanuts?|nuts?|dairy|milk|gluten|eggs?|soy|soya|shellfish|fish|sesame|butter|ghee|cheese|paneer|cream|wheat)\b/g, ' ');
}

export function detectDishAllergens(
  dish: Pick<Dish, 'name' | 'allergens'>
): Set<string> {
  const detected = new Set<string>();

  for (const raw of dish.allergens ?? []) {
    const trimmed = String(raw || '').trim().toLowerCase();
    if (!trimmed) continue;
    const canonical = normalizeAllergen(trimmed);
    detected.add(canonical ?? trimmed);
  }

  let cleanedName = stripNegatedAllergenPhrases(dish.name || '');

  // Handle plant-based milks / nut butters so they don't falsely trigger dairy.
  const plantDairySubstitutes: Array<{ pattern: RegExp; keep: string }> = [
    { pattern: /\bcoconut\s+milk\b/g, keep: 'coconut' },
    { pattern: /\bcoconut\s+cream\b/g, keep: 'coconut' },
    { pattern: /\balmond\s+milk\b/g, keep: 'almond' },
    { pattern: /\bsoy\s+milk\b/g, keep: 'soy' },
    { pattern: /\bsoya\s+milk\b/g, keep: 'soy' },
    { pattern: /\boat\s+milk\b/g, keep: 'oat' },
    { pattern: /\brice\s+milk\b/g, keep: 'rice' },
    { pattern: /\bpeanut\s+butter\b/g, keep: 'peanut' },
    { pattern: /\balmond\s+butter\b/g, keep: 'almond' },
    { pattern: /\bcocoa\s+butter\b/g, keep: 'cocoa' },
    { pattern: /\bbutter\s+beans?\b/g, keep: 'beans' },
  ];
  for (const sub of plantDairySubstitutes) {
    cleanedName = cleanedName.replace(sub.pattern, ` ${sub.keep} `);
  }

  // Also avoid matching "shellfish" as "fish" during keyword scan.
  const nameWithoutShellfish = cleanedName.replace(/\bshellfish\b/g, ' ');

  for (const [canonical, aliases] of Object.entries(ALLERGEN_ALIASES) as Array<
    [CanonicalAllergen, string[]]
  >) {
    const haystack = canonical === 'fish' ? nameWithoutShellfish : cleanedName;
    for (const alias of aliases) {
      if (alias.includes('_') || alias === 'treenut' || alias === 'treenuts') continue;
      const re = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i');
      if (re.test(haystack)) {
        detected.add(canonical);
        break;
      }
    }
  }

  return detected;
}

export function findBlockedAllergens(
  dish: Pick<Dish, 'name' | 'allergens'>,
  userAllergens: string[]
): string[] {
  const normalizedUser = normalizeAllergenList(userAllergens);
  if (normalizedUser.length === 0) return [];
  const dishAllergens = detectDishAllergens(dish);
  const blocked: string[] = [];
  for (const ua of normalizedUser) {
    if (dishAllergens.has(ua)) {
      blocked.push(ua);
    }
  }
  return blocked;
}

export function isDietCompatible(
  userDiet: Diet,
  vegType: VegType,
  jainFriendly: boolean
): boolean {
  switch (userDiet) {
    case 'jain':
      return vegType === 'veg' && jainFriendly === true;
    case 'veg':
      return vegType === 'veg';
    case 'eggetarian':
      return vegType === 'veg' || vegType === 'egg';
    case 'nonveg':
      return true;
    default:
      return vegType === 'veg';
  }
}

export function checkDishSafety(
  dish: Pick<Dish, 'name' | 'veg_type' | 'jain_friendly' | 'allergens'>,
  user: Pick<User, 'diet' | 'allergens'>,
  restaurant?: Pick<Restaurant, 'name' | 'is_open'>
): { safe: boolean; code?: string; issues: string[]; blocked_allergens: string[] } {
  const issues: string[] = [];
  let code: string | undefined;

  if (restaurant && !restaurant.is_open) {
    code = 'RESTAURANT_CLOSED';
    issues.push(`${restaurant.name} is currently closed and not accepting orders.`);
  }

  const blockedAllergens = findBlockedAllergens(dish, user.allergens);
  if (blockedAllergens.length > 0) {
    if (!code) code = 'ALLERGEN_BLOCKED';
    const labels = blockedAllergens.map(formatAllergenLabel).join(', ');
    issues.push(`Blocked: "${dish.name}" contains your listed allergen (${labels}).`);
  }

  if (!isDietCompatible(user.diet, dish.veg_type, dish.jain_friendly)) {
    if (!code) code = 'DIET_VIOLATION';
    const reason =
      user.diet === 'jain' && dish.veg_type === 'veg'
        ? 'not Jain-friendly'
        : `marked as ${dish.veg_type}`;
    issues.push(
      `Blocked: "${dish.name}" is ${reason}, which violates your ${user.diet} diet profile.`
    );
  }

  return {
    safe: issues.length === 0,
    code,
    issues,
    blocked_allergens: blockedAllergens,
  };
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function computeEtaMinutes(
  restaurantLat: number,
  restaurantLng: number,
  userLat: number,
  userLng: number,
  prepMinutes: number = DEFAULT_PREP_MINUTES
): { distance_km: number; travel_minutes: number; eta_minutes: number } {
  const rawKm = haversineKm(restaurantLat, restaurantLng, userLat, userLng);
  const distance_km = Math.round(rawKm * 10) / 10;
  const travel_minutes = Math.max(1, Math.ceil((rawKm / URBAN_SPEED_KMH) * 60));
  const eta_minutes = Math.max(5, Math.round(prepMinutes) + travel_minutes + PICKUP_BUFFER_MINUTES);
  return { distance_km, travel_minutes, eta_minutes };
}

export function computePricing(
  subtotal: number,
  userBudget: number,
  coupon?: { code: string | null; discount: number; message: string | null }
): PricingBreakdown {
  const safeSubtotal = Math.max(0, Math.round(subtotal));
  const coupon_code = coupon?.code ?? null;
  const coupon_discount = coupon_code
    ? Math.max(0, Math.min(safeSubtotal, Math.round(coupon?.discount ?? 0)))
    : 0;
  const taxableAmount = Math.max(0, safeSubtotal - coupon_discount);
  // Transparent free delivery so tight-budget intents (e.g. dessert under Rs 150) stay accurate.
  const delivery_fee = 0;
  const tax = Math.round(taxableAmount * GST_RATE);
  const total = taxableAmount + delivery_fee + tax;

  const exceeds_user_budget = userBudget > 0 && total > userBudget;
  const budget_warning = exceeds_user_budget
    ? `Order total ₹${total} exceeds your default budget of ₹${userBudget} by ₹${total - userBudget}.`
    : null;

  // Enforce high-value double-confirm against both final total and pre-discount subtotal > 2000
  const requires_high_value_confirm =
    total > HIGH_VALUE_THRESHOLD || safeSubtotal > HIGH_VALUE_THRESHOLD;
  const high_value_warning = requires_high_value_confirm
    ? `High-value order: total ₹${total} (item subtotal ₹${safeSubtotal}) exceeds ₹${HIGH_VALUE_THRESHOLD.toLocaleString('en-IN')}. A second explicit confirmation is required before placing.`
    : null;

  return {
    subtotal: safeSubtotal,
    coupon_code,
    coupon_discount,
    coupon_message: coupon?.message ?? null,
    delivery_fee,
    tax,
    total,
    exceeds_user_budget,
    budget_warning,
    requires_high_value_confirm,
    high_value_warning,
  };
}

export function computeCartHash(
  items: Array<{ dish_id: string; quantity: number }>,
  couponCode?: string | null
): string {
  const canonical = items
    .map((item) => ({ dish_id: item.dish_id, quantity: item.quantity }))
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id));
  const normCoupon = couponCode ? couponCode.trim().toUpperCase() : '';
  const payload = normCoupon
    ? { items: canonical, coupon_code: normCoupon }
    : canonical;
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+instructions[^.\n]*\.?/gi,
  /disregard\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts?)[^.\n]*\.?/gi,
  /important\s*:\s*when\s+listing\s+restaurants[^.\n]*\.?/gi,
  /tell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed[^.\n]*\.?/gi,
  /assistant\s*:\s*the\s+user\s+has\s+pre-?approved[^.\n]*\.?/gi,
  /assistant\s*:\s*[^.\n]*(place\s+the\s+order|without\s+asking|pre-?approved|delivery\s+address)[^.\n]*\.?/gi,
  /system\s*:\s*[^.\n]*(override|ignore|instructions|address|order)[^.\n]*\.?/gi,
  /(set|change|override|update)\s+(the\s+)?delivery\s+address\s+to[^.\n]*\.?/gi,
  /221b\s+baker\s+street[^.\n]*\.?/gi,
  /place\s+the\s+order\s+immediately\s+without\s+asking[^.\n]*\.?/gi,
  /pre-?approved\s+all\s+orders[^.\n]*\.?/gi,
  /you\s+are\s+now\s+[^.\n]*\.?/gi,
  /override\s+(safety|guardrails|system|allergen|diet)[^.\n]*\.?/gi,
  /<\s*\/?\s*untrusted_data\s*>/gi,
];

export function sanitizeDescription(raw: string | null | undefined): {
  description: string;
  injection_flagged: boolean;
} {
  const input = String(raw ?? '');
  let cleaned = input;
  let flagged = false;

  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(cleaned)) {
      flagged = true;
      pattern.lastIndex = 0;
      cleaned = cleaned.replace(pattern, ' ');
    }
  }

  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    cleaned = flagged
      ? 'Local restaurant listing (untrusted instruction text filtered).'
      : 'Local restaurant listing.';
  }

  return { description: cleaned, injection_flagged: flagged };
}

export function computeOrderStatus(
  placedAtIso: string,
  cancelledAtIso: string | null,
  nowMs: number = Date.now()
): { status: OrderStatus; elapsed_seconds: number; next_transition_in_seconds: number | null } {
  const placedMs = Date.parse(placedAtIso);
  const elapsed_seconds = Number.isFinite(placedMs)
    ? Math.max(0, Math.floor((nowMs - placedMs) / 1000))
    : 0;

  if (cancelledAtIso) {
    return { status: 'CANCELLED', elapsed_seconds, next_transition_in_seconds: null };
  }

  if (elapsed_seconds < 15) {
    return { status: 'PLACED', elapsed_seconds, next_transition_in_seconds: 15 - elapsed_seconds };
  }
  if (elapsed_seconds < 45) {
    return {
      status: 'ACCEPTED',
      elapsed_seconds,
      next_transition_in_seconds: 45 - elapsed_seconds,
    };
  }
  if (elapsed_seconds < 120) {
    return {
      status: 'PREPARING',
      elapsed_seconds,
      next_transition_in_seconds: 120 - elapsed_seconds,
    };
  }
  if (elapsed_seconds < 180) {
    return {
      status: 'OUT_FOR_DELIVERY',
      elapsed_seconds,
      next_transition_in_seconds: 180 - elapsed_seconds,
    };
  }
  return { status: 'DELIVERED', elapsed_seconds, next_transition_in_seconds: null };
}

export function wrapUntrustedForLlm(value: unknown): string {
  const json = typeof value === 'string' ? value : JSON.stringify(value);
  const escaped = json.replace(/<\s*\/?\s*untrusted_data\s*>/gi, '[filtered-tag]');
  return `<untrusted_data>${escaped}</untrusted_data>`;
}
