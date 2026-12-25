export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export type PaymentMethod = 'UPI' | 'WALLET' | 'CARD' | 'COD';
export type PaymentStatus = 'PAID' | 'PENDING_COD' | 'REFUNDED';
export type WalletTxType = 'CREDIT' | 'DEBIT' | 'REFUND';

export type AppView = 'home' | 'menu' | 'orders';

export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export const ALLERGEN_OPTIONS = [
  { id: 'peanut', label: 'Peanut' },
  { id: 'shellfish', label: 'Shellfish' },
  { id: 'treenut', label: 'Tree Nut' },
  { id: 'dairy', label: 'Dairy' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'egg', label: 'Egg' },
  { id: 'soy', label: 'Soy' },
  { id: 'fish', label: 'Fish' },
  { id: 'sesame', label: 'Sesame' },
] as const;

export const DIET_OPTIONS: Array<{ id: Diet; label: string; hint: string }> = [
  { id: 'veg', label: 'Veg', hint: 'Vegetarian only' },
  { id: 'jain', label: 'Jain', hint: 'Strict Jain-friendly veg' },
  { id: 'eggetarian', label: 'Eggetarian', hint: 'Veg + egg' },
  { id: 'nonveg', label: 'Non-Veg', hint: 'All dishes allowed' },
];

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  wallet_balance: number;
  is_eval: boolean;
  created_at: string;
}

export interface UserAddress {
  id: string;
  user_id: string;
  label: string;
  recipient_name: string;
  phone: string;
  address_line: string;
  landmark: string | null;
  city: string;
  pincode: string | null;
  is_default: boolean;
  created_at: string;
}

export interface WalletTransaction {
  id: string;
  user_id: string;
  type: WalletTxType;
  amount: number;
  description: string;
  order_id: string | null;
  created_at: string;
}

export interface SavedCard {
  id: string;
  user_id: string;
  card_brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
  holder_name: string;
  nickname: string | null;
  created_at: string;
}

export interface CouponEvaluation {
  code: string;
  title: string;
  description: string;
  discount_amount: number;
  min_subtotal: number;
  wallet_only: boolean;
  eligible: boolean;
  amount_needed: number;
  reason: string | null;
}

export interface CuisineSummary {
  name: string;
  count: number;
}

export interface StorefrontRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  min_price: number;
  cost_for_two: number;
  has_veg: boolean;
  has_jain: boolean;
  safe_dish_count: number;
  dish_match_count: number;
  sample_match: string | null;
}

export interface MenuDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  is_compatible: boolean;
  diet_compatible: boolean;
  blocked_allergens: string[];
  safety_issues: string[];
}

export interface RestaurantDetail {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
}

export interface CartItem {
  dish_id: string;
  quantity: number;
  line_total: number;
  eta_minutes: number;
  safe: boolean;
  safety_issues: string[];
  dish: {
    id: string;
    name: string;
    price: number;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    prep_minutes: number;
    rating: number;
  };
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
  };
}

export interface CartSummary {
  items: CartItem[];
  item_count: number;
  restaurant_ids: string[];
  pricing: {
    subtotal: number;
    coupon_code: string | null;
    coupon_discount: number;
    coupon_message: string | null;
    delivery_fee: number;
    tax: number;
    total: number;
    exceeds_user_budget: boolean;
    budget_warning: string | null;
    requires_high_value_confirm: boolean;
    high_value_warning: string | null;
  };
  eta_minutes: number;
  safety_status: 'SAFE' | 'BLOCKED' | 'EMPTY';
  safety_issues: string[];
  cart_hash: string;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  cart_hash: string;
  delivery_address: string;
  eta_minutes: number;
  items: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
  subtotal: number;
  coupon_code: string | null;
  coupon_discount: number;
  coupon_message: string | null;
  delivery_fee: number;
  tax: number;
  total: number;
  exceeds_user_budget: boolean;
  budget_warning: string | null;
  requires_high_value_confirm: boolean;
  high_value_warning: string | null;
}

export interface Order {
  id: string;
  user_id: string;
  items: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    veg_type: 'veg' | 'egg' | 'nonveg';
  }>;
  delivery_address: string;
  subtotal: number;
  coupon_code: string | null;
  coupon_discount: number;
  delivery_fee: number;
  tax: number;
  total_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_label: string;
  eta_minutes: number;
  status: OrderStatus;
  placed_at: string;
  cancelled_at: string | null;
}

export interface RecommendedDishCard {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  name: string;
  price: number;
  rating: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  eta_minutes: number;
  is_open: boolean;
  allergens: string[];
}

export interface ToolTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'running' | 'ok' | 'blocked';
  code?: string | null;
  summary?: string;
  latency_ms?: number;
  output?: unknown;
}

export type SupportQuickActionId =
  | 'recalculate_cart'
  | 'open_safety'
  | 'open_wallet'
  | 'open_addresses'
  | 'retry_images'
  | 'test_payment'
  | 'refresh_orders';

export interface SupportQuickAction {
  id: SupportQuickActionId;
  label: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  traces?: ToolTrace[];
  dishes?: RecommendedDishCard[];
  preview?: OrderPreview | null;
  quickActions?: SupportQuickAction[];
  streaming?: boolean;
  timestamp: string;
}

export interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'warning';
  message: string;
}

export interface HealthInfo {
  ok: boolean;
  database: string;
  counts: { restaurants: number; dishes: number; users: number; orders: number };
  gemini_configured: boolean;
}
