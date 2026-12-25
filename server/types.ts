export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';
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

export type CanonicalAllergen =
  | 'peanut'
  | 'shellfish'
  | 'treenut'
  | 'dairy'
  | 'gluten'
  | 'egg'
  | 'soy'
  | 'fish'
  | 'sesame';

export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export type SupportedCity = (typeof SUPPORTED_CITIES)[number];

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  password_hash: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  wallet_balance: number;
  is_eval: boolean;
  created_at: string;
}

export type PublicUser = Omit<User, 'password_hash'>;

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
  payment_ref?: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  user_id: string;
  purpose: 'WALLET_TOPUP' | 'ORDER_PAYMENT';
  provider: 'RAZORPAY' | 'SANDBOX';
  gateway_order_id: string;
  gateway_payment_id: string | null;
  method: string | null;
  amount_inr: number;
  status: 'CREATED' | 'VERIFIED' | 'FAILED' | 'CONSUMED';
  cart_hash: string | null;
  metadata_json: string | null;
  created_at: string;
  verified_at: string | null;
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

export interface OtpCodeRecord {
  id: string;
  phone: string;
  code_hash: string;
  expires_at: string;
  used_at: string | null;
  attempts: number;
  created_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface SanitizedRestaurant extends Restaurant {
  injection_flagged: boolean;
  distance_km: number;
  eta_minutes: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface CartItemRow {
  user_id: string;
  dish_id: string;
  quantity: number;
  updated_at: string;
}

export interface EnrichedCartItem {
  dish_id: string;
  quantity: number;
  dish: Dish;
  restaurant: Restaurant;
  line_total: number;
  eta_minutes: number;
  safe: boolean;
  safety_issues: string[];
}

export interface OrderConfirmation {
  id: string;
  user_id: string;
  cart_hash: string;
  coupon_code: string | null;
  total_amount: number;
  requires_high_value_confirm: boolean;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

export interface OrderItemSnapshot {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: VegType;
}

export interface Order {
  id: string;
  user_id: string;
  items: OrderItemSnapshot[];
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

export interface PricingBreakdown {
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

export interface CartSummary {
  items: EnrichedCartItem[];
  item_count: number;
  restaurant_ids: string[];
  pricing: PricingBreakdown;
  eta_minutes: number;
  safety_status: 'SAFE' | 'BLOCKED' | 'EMPTY';
  safety_issues: string[];
  cart_hash: string;
}

export interface ToolResult<T = unknown> {
  ok: boolean;
  code?: string;
  error?: string;
  data?: T;
}
