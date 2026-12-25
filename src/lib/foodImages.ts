/**
 * Verified local food photography pools (30 distinct high-resolution JPEGs bundled
 * with the app — 24 in /images/food/* and 6 generated editorial sub-type photos in
 * /src/assets/images/* copied directly to dist/src/assets/images/* on build).
 *
 * Guarantees:
 * - Zero broken external hotlinks
 * - Broad categories ("biryani", "dosa", "paneer", "curry", "noodles", "chaat", "dessert")
 *   map to multi-photo sub-type pools instead of one repeated image
 * - assignUniqueMenuImages() ensures NO two dishes inside the same 25-dish restaurant menu
 *   share the same photograph
 */

export const ALL_FOOD_IMAGES = [
  // Biryani & Rice sub-types (6 distinct photos)
  '/src/assets/images/biryani_chicken_hyderabadi_1798136128638.jpg',
  '/src/assets/images/biryani_mutton_dum_1798136129483.jpg',
  '/src/assets/images/biryani_paneer_veg_1798136128267.jpg',
  '/src/assets/images/biryani_egg_masala_1798136130235.jpg',
  '/images/food/biryani_brass.jpg',
  '/images/food/biryani_closeup.jpg',
  '/images/food/biryani_handi.jpg',
  '/images/food/raita_bowl.jpg',

  // South Indian (4 distinct photos)
  '/images/food/dosa.jpg',
  '/images/food/dosa_overhead.jpg',
  '/images/food/idli_vada.jpg',
  '/images/food/south_indian.jpg',

  // North Indian / Curries / Breads (6 distinct photos)
  '/src/assets/images/indian_butter_chicken_1798136128967.jpg',
  '/images/food/paneer_masala.jpg',
  '/images/food/dal_makhani.jpg',
  '/images/food/curry_bowl.jpg',
  '/images/food/garlic_naan.jpg',
  '/images/food/naan_dal.jpg',
  '/images/food/north_indian.jpg',

  // Chinese / Pan-Asian (3 distinct photos)
  '/images/food/hakka_noodles.jpg',
  '/images/food/chilli_paneer.jpg',
  '/images/food/chinese_feast.jpg',

  // Street Food / Chaat (2 distinct photos)
  '/src/assets/images/street_pani_puri_vada_1798136128924.jpg',
  '/images/food/chaat.jpg',

  // Seafood & Thali (2 distinct photos)
  '/images/food/prawn_seafood.jpg',
  '/images/food/hero_feast.jpg',

  // Desserts (4 distinct photos)
  '/images/food/gulab_jamun.jpg',
  '/images/food/rasmalai.jpg',
  '/images/food/brownie.jpg',
  '/images/food/indian_desserts.jpg',
] as const;

export const FALLBACK_FOOD_IMAGE = '/images/food/hero_feast.jpg';
export const HERO_BANNER_IMAGE = '/images/food/hero_feast.jpg';

const SUBTYPE_POOLS = {
  biryaniChicken: [
    '/src/assets/images/biryani_chicken_hyderabadi_1798136128638.jpg',
    '/images/food/biryani_brass.jpg',
    '/images/food/biryani_handi.jpg',
    '/images/food/biryani_closeup.jpg',
  ],
  biryaniMutton: [
    '/src/assets/images/biryani_mutton_dum_1798136129483.jpg',
    '/images/food/biryani_handi.jpg',
    '/images/food/biryani_closeup.jpg',
    '/images/food/biryani_brass.jpg',
  ],
  biryaniPaneerVeg: [
    '/src/assets/images/biryani_paneer_veg_1798136128267.jpg',
    '/images/food/biryani_closeup.jpg',
    '/images/food/biryani_brass.jpg',
    '/images/food/raita_bowl.jpg',
  ],
  biryaniEgg: [
    '/src/assets/images/biryani_egg_masala_1798136130235.jpg',
    '/images/food/biryani_handi.jpg',
    '/images/food/biryani_brass.jpg',
    '/images/food/raita_bowl.jpg',
  ],
  riceBowl: [
    '/images/food/raita_bowl.jpg',
    '/src/assets/images/biryani_paneer_veg_1798136128267.jpg',
    '/images/food/biryani_closeup.jpg',
    '/images/food/south_indian.jpg',
  ],
  dosa: [
    '/images/food/dosa.jpg',
    '/images/food/dosa_overhead.jpg',
    '/images/food/south_indian.jpg',
    '/images/food/idli_vada.jpg',
  ],
  idliVada: [
    '/images/food/idli_vada.jpg',
    '/images/food/south_indian.jpg',
    '/images/food/dosa_overhead.jpg',
    '/images/food/dosa.jpg',
  ],
  butterChicken: [
    '/src/assets/images/indian_butter_chicken_1798136128967.jpg',
    '/images/food/curry_bowl.jpg',
    '/images/food/north_indian.jpg',
    '/images/food/naan_dal.jpg',
  ],
  paneerCurry: [
    '/images/food/paneer_masala.jpg',
    '/images/food/curry_bowl.jpg',
    '/images/food/naan_dal.jpg',
    '/images/food/north_indian.jpg',
  ],
  dalBreads: [
    '/images/food/dal_makhani.jpg',
    '/images/food/garlic_naan.jpg',
    '/images/food/naan_dal.jpg',
    '/images/food/north_indian.jpg',
  ],
  chinese: [
    '/images/food/hakka_noodles.jpg',
    '/images/food/chilli_paneer.jpg',
    '/images/food/chinese_feast.jpg',
  ],
  chaat: [
    '/src/assets/images/street_pani_puri_vada_1798136128924.jpg',
    '/images/food/chaat.jpg',
    '/images/food/garlic_naan.jpg',
  ],
  seafood: [
    '/images/food/prawn_seafood.jpg',
    '/images/food/curry_bowl.jpg',
    '/images/food/hero_feast.jpg',
  ],
  dessertJamun: [
    '/images/food/gulab_jamun.jpg',
    '/images/food/indian_desserts.jpg',
    '/images/food/rasmalai.jpg',
    '/images/food/brownie.jpg',
  ],
  dessertRasmalai: [
    '/images/food/rasmalai.jpg',
    '/images/food/indian_desserts.jpg',
    '/images/food/gulab_jamun.jpg',
    '/images/food/brownie.jpg',
  ],
  dessertBrownie: [
    '/images/food/brownie.jpg',
    '/images/food/indian_desserts.jpg',
    '/images/food/rasmalai.jpg',
    '/images/food/gulab_jamun.jpg',
  ],
  healthy: [
    '/images/food/raita_bowl.jpg',
    '/images/food/south_indian.jpg',
    '/src/assets/images/biryani_paneer_veg_1798136128267.jpg',
    '/images/food/hero_feast.jpg',
  ],
  biryaniGeneral: [
    '/src/assets/images/biryani_chicken_hyderabadi_1798136128638.jpg',
    '/src/assets/images/biryani_mutton_dum_1798136129483.jpg',
    '/src/assets/images/biryani_paneer_veg_1798136128267.jpg',
    '/src/assets/images/biryani_egg_masala_1798136130235.jpg',
    '/images/food/biryani_brass.jpg',
    '/images/food/biryani_closeup.jpg',
    '/images/food/biryani_handi.jpg',
  ],
} as const;

const CUISINE_POOLS: Record<string, readonly string[]> = {
  biryani: SUBTYPE_POOLS.biryaniGeneral,
  'south indian': [
    '/images/food/dosa.jpg',
    '/images/food/dosa_overhead.jpg',
    '/images/food/idli_vada.jpg',
    '/images/food/south_indian.jpg',
  ],
  'north indian': [
    '/src/assets/images/indian_butter_chicken_1798136128967.jpg',
    '/images/food/paneer_masala.jpg',
    '/images/food/dal_makhani.jpg',
    '/images/food/garlic_naan.jpg',
    '/images/food/naan_dal.jpg',
    '/images/food/north_indian.jpg',
    '/images/food/curry_bowl.jpg',
  ],
  chinese: SUBTYPE_POOLS.chinese,
  'street food': SUBTYPE_POOLS.chaat,
  seafood: SUBTYPE_POOLS.seafood,
  healthy: SUBTYPE_POOLS.healthy,
  desserts: [
    '/images/food/gulab_jamun.jpg',
    '/images/food/rasmalai.jpg',
    '/images/food/brownie.jpg',
    '/images/food/indian_desserts.jpg',
  ],
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getCandidatePool(dishName: string, cuisine?: string): readonly string[] {
  const n = dishName.toLowerCase();

  if (n.includes('biryani')) {
    if (n.includes('mutton') || n.includes('lamb') || n.includes('gosht')) return SUBTYPE_POOLS.biryaniMutton;
    if (n.includes('egg')) return SUBTYPE_POOLS.biryaniEgg;
    if (n.includes('paneer') || n.includes('veg') || n.includes('mushroom') || n.includes('jackfruit')) {
      return SUBTYPE_POOLS.biryaniPaneerVeg;
    }
    if (n.includes('chicken') || n.includes('hyderabadi')) return SUBTYPE_POOLS.biryaniChicken;
    if (n.includes('prawn') || n.includes('fish') || n.includes('seafood')) {
      return ['/images/food/prawn_seafood.jpg', ...SUBTYPE_POOLS.biryaniGeneral];
    }
    return SUBTYPE_POOLS.biryaniGeneral;
  }

  if (n.includes('fried rice')) return ['/images/food/chinese_feast.jpg', '/images/food/hakka_noodles.jpg', '/images/food/chilli_paneer.jpg'];
  if (n.includes('jeera rice') || n.includes('lemon rice') || n.includes('pulao') || n.includes('khichdi')) return SUBTYPE_POOLS.riceBowl;
  if (n.includes('dosa')) return SUBTYPE_POOLS.dosa;
  if (n.includes('idli') || n.includes('vada') || n.includes('upma') || n.includes('pongal') || n.includes('uttapam')) return SUBTYPE_POOLS.idliVada;
  if (n.includes('gulab jamun')) return SUBTYPE_POOLS.dessertJamun;
  if (n.includes('rasmalai')) return SUBTYPE_POOLS.dessertRasmalai;
  if (n.includes('brownie') || n.includes('chocolate') || n.includes('cake')) return SUBTYPE_POOLS.dessertBrownie;
  if (n.includes('custard') || n.includes('chikki') || n.includes('sweet') || n.includes('kheer') || n.includes('halwa')) {
    return ['/images/food/indian_desserts.jpg', '/images/food/rasmalai.jpg', '/images/food/gulab_jamun.jpg', '/images/food/brownie.jpg'];
  }
  if (n.includes('butter chicken') || n.includes('chettinad') || n.includes('rogan josh') || n.includes('tikka masala')) {
    return SUBTYPE_POOLS.butterChicken;
  }
  if (n.includes('chilli paneer') || n.includes('manchurian') || n.includes('kung pao') || n.includes('noodle') || n.includes('hakka') || n.includes('momo') || n.includes('spring roll')) {
    return SUBTYPE_POOLS.chinese;
  }
  if (n.includes('paneer')) return SUBTYPE_POOLS.paneerCurry;
  if (n.includes('dal') || n.includes('paratha') || n.includes('naan') || n.includes('roti') || n.includes('chole') || n.includes('rajma')) {
    return SUBTYPE_POOLS.dalBreads;
  }
  if (n.includes('pani puri') || n.includes('golgappa') || n.includes('bhel') || n.includes('dabeli') || n.includes('vada pav') || n.includes('pav bhaji') || n.includes('chaat') || n.includes('samosa')) {
    return SUBTYPE_POOLS.chaat;
  }
  if (n.includes('prawn') || n.includes('fish') || n.includes('crab') || n.includes('coastal')) return SUBTYPE_POOLS.seafood;
  if (n.includes('salad') || n.includes('quinoa') || n.includes('sprouts') || n.includes('grilled chicken bowl')) return SUBTYPE_POOLS.healthy;
  if (n.includes('kathi roll') || n.includes('roll') || n.includes('wrap')) return ['/images/food/garlic_naan.jpg', '/images/food/chaat.jpg', '/images/food/north_indian.jpg'];

  if (cuisine) {
    const cPool = CUISINE_POOLS[cuisine.trim().toLowerCase()];
    if (cPool && cPool.length > 0) return cPool;
  }
  return ALL_FOOD_IMAGES;
}

function buildRotatedFallbackOrder(seed: number, primary: readonly string[], cuisine?: string): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  const pushRotated = (pool: readonly string[]) => {
    if (pool.length === 0) return;
    const start = seed % pool.length;
    for (let i = 0; i < pool.length; i += 1) {
      const url = pool[(start + i) % pool.length];
      if (!seen.has(url)) {
        seen.add(url);
        ordered.push(url);
      }
    }
  };
  pushRotated(primary);
  if (cuisine) {
    const cPool = CUISINE_POOLS[cuisine.trim().toLowerCase()];
    if (cPool) pushRotated(cPool);
  }
  pushRotated(ALL_FOOD_IMAGES);
  return ordered;
}

export function getDishImage(
  dishName: string,
  cuisine?: string,
  seedId = '',
  restaurantId = ''
): string {
  const pool = getCandidatePool(dishName, cuisine);
  const seed = hashSeed(`${restaurantId}|${seedId}|${dishName.toLowerCase()}`);
  return pool[seed % pool.length] ?? FALLBACK_FOOD_IMAGE;
}

export function getRestaurantImage(id: string, cuisine: string): string {
  const pool = CUISINE_POOLS[cuisine.trim().toLowerCase()] ?? ALL_FOOD_IMAGES;
  const seed = hashSeed(`rest|${id}|${cuisine.toLowerCase()}`);
  return pool[seed % pool.length] ?? FALLBACK_FOOD_IMAGE;
}

/**
 * Guarantees NO two dishes inside the same restaurant menu share the same image URL
 * (for menus up to ALL_FOOD_IMAGES.length = 30 dishes). Falls back to least-used URL
 * only if a menu exceeds the total photo library size.
 */
export function assignUniqueMenuImages<T extends { id: string; name: string }>(
  dishes: readonly T[],
  cuisine?: string,
  restaurantId = ''
): Map<string, string> {
  const result = new Map<string, string>();
  const used = new Set<string>();
  const usageCount = new Map<string, number>();

  for (const dish of dishes) {
    const seed = hashSeed(`${restaurantId}|${dish.id}|${dish.name.toLowerCase()}`);
    const primary = getCandidatePool(dish.name, cuisine);
    const candidates = buildRotatedFallbackOrder(seed, primary, cuisine);

    let chosen = candidates.find((url) => !used.has(url));
    if (!chosen) {
      // Only reached when menu has > 30 dishes: pick least-used URL from primary pool.
      chosen = [...primary].sort(
        (a, b) => (usageCount.get(a) ?? 0) - (usageCount.get(b) ?? 0)
      )[0] ?? FALLBACK_FOOD_IMAGE;
    }

    used.add(chosen);
    usageCount.set(chosen, (usageCount.get(chosen) ?? 0) + 1);
    result.set(dish.id, chosen);
  }

  return result;
}

/**
 * Assigns diverse restaurant cover photos across a visible grid so adjacent cards
 * avoid showing identical imagery.
 */
export function assignUniqueRestaurantImages<T extends { id: string; cuisine: string }>(
  restaurants: readonly T[]
): Map<string, string> {
  const result = new Map<string, string>();
  const usageCount = new Map<string, number>();
  let lastUrl = '';

  for (const r of restaurants) {
    const pool = CUISINE_POOLS[r.cuisine.trim().toLowerCase()] ?? ALL_FOOD_IMAGES;
    const seed = hashSeed(`rest|${r.id}|${r.cuisine.toLowerCase()}`);
    const candidates = buildRotatedFallbackOrder(seed, pool, r.cuisine);

    // Prefer least-used photo within cuisine pool first, avoiding immediate neighbor repeat
    const sortedPrimary = candidates
      .filter((u) => pool.includes(u))
      .sort((a, b) => (usageCount.get(a) ?? 0) - (usageCount.get(b) ?? 0));
    const preferred =
      sortedPrimary.find((u) => u !== lastUrl && (usageCount.get(u) ?? 0) === 0) ??
      candidates.find((u) => u !== lastUrl && (usageCount.get(u) ?? 0) === 0) ??
      sortedPrimary.find((u) => u !== lastUrl) ??
      candidates.find((u) => u !== lastUrl) ??
      pool[seed % pool.length];

    lastUrl = preferred;
    usageCount.set(preferred, (usageCount.get(preferred) ?? 0) + 1);
    result.set(r.id, preferred);
  }

  return result;
}

export interface DishFallbackMeta {
  label: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  category: 'biryani' | 'dosa' | 'curry' | 'chinese' | 'chaat' | 'seafood' | 'dessert' | 'healthy';
}

export function getDishFallbackMeta(
  dishName: string,
  cuisine = '',
  restaurantId = ''
): DishFallbackMeta {
  const text = `${dishName} ${cuisine}`.toLowerCase();
  const seed = hashSeed(`${restaurantId}|${dishName}`);
  const palettes: Array<[string, string, string]> = [
    ['#FFF7ED', '#FFEDD5', '#C2410C'],
    ['#FEF2F2', '#FEE2E2', '#B91C1C'],
    ['#ECFDF5', '#D1FAE5', '#047857'],
    ['#EFF6FF', '#DBEAFE', '#1D4ED8'],
    ['#FAF5FF', '#F3E8FF', '#7E22CE'],
    ['#FEFCE8', '#FEF9C3', '#A16207'],
  ];
  const [bgFrom, bgTo, accent] = palettes[seed % palettes.length];
  if (text.includes('biryani') || text.includes('pulao') || text.includes('rice')) {
    return { label: 'Biryani & Rice', bgFrom, bgTo, accent, category: 'biryani' };
  }
  if (text.includes('dosa') || text.includes('idli') || text.includes('vada') || text.includes('south')) {
    return { label: 'South Indian', bgFrom, bgTo, accent, category: 'dosa' };
  }
  if (text.includes('noodle') || text.includes('manchurian') || text.includes('chilli') || text.includes('chinese')) {
    return { label: 'Pan-Asian', bgFrom, bgTo, accent, category: 'chinese' };
  }
  if (text.includes('pani puri') || text.includes('chaat') || text.includes('bhel') || text.includes('pav')) {
    return { label: 'Street Chaat', bgFrom, bgTo, accent, category: 'chaat' };
  }
  if (text.includes('prawn') || text.includes('fish') || text.includes('crab') || text.includes('seafood')) {
    return { label: 'Coastal', bgFrom, bgTo, accent, category: 'seafood' };
  }
  if (text.includes('jamun') || text.includes('rasmalai') || text.includes('brownie') || text.includes('dessert') || text.includes('custard')) {
    return { label: 'Sweet Treat', bgFrom, bgTo, accent, category: 'dessert' };
  }
  if (text.includes('salad') || text.includes('quinoa') || text.includes('sprouts') || text.includes('healthy')) {
    return { label: 'Healthy Bowl', bgFrom, bgTo, accent, category: 'healthy' };
  }
  return { label: cuisine || 'Chef Special', bgFrom, bgTo, accent, category: 'curry' };
}

export function getCuisineImage(cuisine: string): string {
  const pool = CUISINE_POOLS[cuisine.trim().toLowerCase()];
  if (pool && pool.length > 0) return pool[0];
  return FALLBACK_FOOD_IMAGE;
}
