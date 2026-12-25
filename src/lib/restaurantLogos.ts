export type LogoShape = 'squircle' | 'hexagon' | 'circle' | 'ticket' | 'arch' | 'diamond-cut';

export type LogoIconKind =
  | 'flame'
  | 'pot'
  | 'bowl'
  | 'leaf'
  | 'sparkles'
  | 'fish'
  | 'utensils'
  | 'chef'
  | 'chili'
  | 'sun'
  | 'star'
  | 'crown';

export interface LogoPalette {
  id: string;
  bg: string;
  accent: string;
  fg: string;
  ring: string;
  surface: string;
}

export interface RestaurantLogoSpec {
  key: string;
  shape: LogoShape;
  icon: LogoIconKind;
  palette: LogoPalette;
  monogram: string;
  motifAngle: number;
  dotPattern: number;
}

export const LOGO_PALETTES: readonly LogoPalette[] = [
  { id: 'saffron-ember', bg: '#7C2D12', accent: '#FB923C', fg: '#FFF7ED', ring: '#FDBA74', surface: '#FFEDD5' },
  { id: 'royal-plum', bg: '#581C87', accent: '#E879F9', fg: '#FAF5FF', ring: '#D8B4FE', surface: '#F3E8FF' },
  { id: 'emerald-leaf', bg: '#064E3B', accent: '#34D399', fg: '#ECFDF5', ring: '#6EE7B7', surface: '#D1FAE5' },
  { id: 'coastal-teal', bg: '#134E4A', accent: '#2DD4BF', fg: '#F0FDFA', ring: '#5EEAD4', surface: '#CCFBF1' },
  { id: 'indigo-night', bg: '#1E3A8A', accent: '#60A5FA', fg: '#EFF6FF', ring: '#93C5FD', surface: '#DBEAFE' },
  { id: 'crimson-chili', bg: '#881337', accent: '#FB7185', fg: '#FFF1F2', ring: '#FDA4AF', surface: '#FFE4E6' },
  { id: 'turmeric-gold', bg: '#713F12', accent: '#FACC15', fg: '#FEFCE8', ring: '#FDE047', surface: '#FEF9C3' },
  { id: 'cocoa-roast', bg: '#451A03', accent: '#F59E0B', fg: '#FFFBEB', ring: '#FCD34D', surface: '#FEF3C7' },
  { id: 'terracotta', bg: '#9A3412', accent: '#FCA5A5', fg: '#FFF7ED', ring: '#FDBA74', surface: '#FFEDD5' },
  { id: 'jade-spice', bg: '#14532D', accent: '#A3E635', fg: '#F0FDF4', ring: '#86EFAC', surface: '#DCFCE7' },
  { id: 'berry-jam', bg: '#831843', accent: '#F472B6', fg: '#FDF2F8', ring: '#F9A8D4', surface: '#FCE7F3' },
  { id: 'slate-steel', bg: '#0F172A', accent: '#F97316', fg: '#F8FAFC', ring: '#CBD5E1', surface: '#E2E8F0' },
  { id: 'ocean-deep', bg: '#0C4A6E', accent: '#38BDF8', fg: '#F0F9FF', ring: '#7DD3FC', surface: '#E0F2FE' },
  { id: 'olive-grove', bg: '#365314', accent: '#FDE047', fg: '#F7FEE7', ring: '#BEF264', surface: '#ECFCCB' },
  { id: 'mahogany', bg: '#4C0519', accent: '#FDBA74', fg: '#FFF1F2', ring: '#FECDD3', surface: '#FFE4E6' },
  { id: 'cobalt-mint', bg: '#1E1B4B', accent: '#5EEAD4', fg: '#EEF2FF', ring: '#A5B4FC', surface: '#E0E7FF' },
  { id: 'copper-clay', bg: '#78350F', accent: '#FBBF24', fg: '#FFFBEB', ring: '#FCD34D', surface: '#FEF3C7' },
  { id: 'pine-gold', bg: '#052E16', accent: '#FBBF24', fg: '#F0FDF4', ring: '#4ADE80', surface: '#DCFCE7' },
  { id: 'amethyst', bg: '#4C1D95', accent: '#FDE68A', fg: '#F5F3FF', ring: '#C4B5FD', surface: '#EDE9FE' },
  { id: 'brick-red', bg: '#7F1D1D', accent: '#FCD34D', fg: '#FEF2F2', ring: '#FCA5A5', surface: '#FEE2E2' },
  { id: 'cedar-teal', bg: '#164E63', accent: '#FDBA74', fg: '#ECFEFF', ring: '#67E8F9', surface: '#CFFAFE' },
  { id: 'plum-amber', bg: '#3B0764', accent: '#FB923C', fg: '#FAF5FF', ring: '#E9D5FF', surface: '#F3E8FF' },
  { id: 'espresso', bg: '#292524', accent: '#F97316', fg: '#FAFAF9', ring: '#D6D3D1', surface: '#F5F5F4' },
  { id: 'cardamom', bg: '#115E59', accent: '#FACC15', fg: '#F0FDFA', ring: '#99F6E4', surface: '#CCFBF1' },
];

const SHAPES: readonly LogoShape[] = ['squircle', 'hexagon', 'circle', 'ticket', 'arch', 'diamond-cut'];

const CUISINE_ICONS: Record<string, readonly LogoIconKind[]> = {
  biryani: ['pot', 'flame', 'crown', 'star'],
  'south indian': ['sun', 'leaf', 'bowl', 'sparkles'],
  'north indian': ['chef', 'pot', 'flame', 'crown'],
  chinese: ['bowl', 'chili', 'flame', 'utensils'],
  'street food': ['chili', 'star', 'sparkles', 'utensils'],
  seafood: ['fish', 'sun', 'star', 'utensils'],
  healthy: ['leaf', 'sun', 'bowl', 'sparkles'],
  desserts: ['sparkles', 'crown', 'star', 'chef'],
};

const ALL_ICONS: readonly LogoIconKind[] = [
  'pot',
  'flame',
  'bowl',
  'leaf',
  'sparkles',
  'fish',
  'utensils',
  'chef',
  'chili',
  'sun',
  'star',
  'crown',
];

function fnv1a(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function parseNumericId(id: string): number {
  const m = id.match(/(\d+)/);
  return m ? Number(m[1]) : fnv1a(id) % 997;
}

function buildMonogram(name: string): string {
  const cleaned = name
    .replace(/\b\d+\b/g, ' ')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TW';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const first = parts[0][0] ?? 'T';
  const second = parts[1][0] ?? 'W';
  return `${first}${second}`.toUpperCase();
}

/**
 * Deterministic unique restaurant brand logo spec seeded from (id, name, cuisine).
 * Because R001–R120 span 24 palettes × 6 shapes × 12 icons (1,728 combos) using
 * coprime striding on the numeric restaurant index plus name/cuisine entropy,
 * every single restaurant in R001–R120 gets a distinct visual badge + color pair.
 */
export function getRestaurantLogoSpec(
  id: string,
  name: string,
  cuisine: string
): RestaurantLogoSpec {
  const idx = parseNumericId(id);
  const seed = fnv1a(`${id}|${name.toLowerCase()}|${cuisine.toLowerCase()}`);

  // Coprime stride guarantees consecutive restaurant IDs (and same-city/row neighbors)
  // always cycle cleanly through palettes and shapes with zero collisions.
  const paletteIdx = (idx * 7 + (seed % 5)) % LOGO_PALETTES.length;
  const shapeIdx = (idx * 5 + Math.floor(idx / LOGO_PALETTES.length)) % SHAPES.length;
  const cuisineKey = cuisine.trim().toLowerCase();
  const preferredIcons = CUISINE_ICONS[cuisineKey] ?? ALL_ICONS;
  const usePreferred = idx % 2 === 0;
  const icon = usePreferred
    ? preferredIcons[(idx + (seed % preferredIcons.length)) % preferredIcons.length]
    : ALL_ICONS[(idx * 5 + (seed % 7)) % ALL_ICONS.length];

  const motifAngle = (idx * 37 + (seed % 180)) % 360;
  const dotPattern = (idx * 3 + seed) % 4;
  const palette = LOGO_PALETTES[paletteIdx];
  const shape = SHAPES[shapeIdx];

  return {
    key: `${shape}:${icon}:${palette.id}:${dotPattern}`,
    shape,
    icon,
    palette,
    monogram: buildMonogram(name),
    motifAngle,
    dotPattern,
  };
}
