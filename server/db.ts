import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CartItemRow,
  Diet,
  Dish,
  Order,
  OrderConfirmation,
  OrderItemSnapshot,
  OrderStatus,
  OtpCodeRecord,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Restaurant,
  SavedCard,
  User,
  UserAddress,
  WalletTransaction,
  WalletTxType,
} from './types.ts';
import {
  getCityCoords,
  normalizeAllergenList,
  normalizeCityName,
  normalizeDiet,
} from './guardrails.ts';
import { hashPassword } from './auth.ts';

export const DEFAULT_WALLET_BALANCE = 0;
export const DEMO_WALLET_BALANCE = 2500;
const OTP_MAX_ATTEMPTS = 5;

export interface CreateUserInput {
  name: string;
  email: string;
  phone?: string | null;
  password_hash: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  wallet_balance?: number;
  is_eval?: boolean;
}

export interface UpdateUserInput {
  name?: string;
  phone?: string | null;
  city?: string;
  address?: string;
  diet?: Diet;
  allergens?: string[];
  default_budget?: number;
}

export interface CreateAddressInput {
  user_id: string;
  label: string;
  recipient_name: string;
  phone: string;
  address_line: string;
  landmark?: string | null;
  city: string;
  pincode?: string | null;
  is_default?: boolean;
}

export interface UpdateAddressInput {
  label?: string;
  recipient_name?: string;
  phone?: string;
  address_line?: string;
  landmark?: string | null;
  city?: string;
  pincode?: string | null;
  is_default?: boolean;
}

export interface CreateCardInput {
  user_id: string;
  card_brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
  holder_name: string;
  nickname?: string | null;
}

export interface CreateConfirmationInput {
  id: string;
  user_id: string;
  cart_hash: string;
  coupon_code: string | null;
  total_amount: number;
  requires_high_value_confirm: boolean;
  expires_at: string;
}

export interface CreateOrderInput {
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
}

export type ConsumeConfirmationResult =
  | { ok: true; order: Order; wallet_balance?: number }
  | { ok: false; code: 'CONFIRMATION_NOT_CONSUMED' | 'INSUFFICIENT_WALLET_BALANCE' };

export type VerifyOtpResult =
  | { ok: true }
  | { ok: false; code: 'OTP_NOT_FOUND' | 'OTP_EXPIRED' | 'OTP_INVALID' | 'OTP_MAX_ATTEMPTS' };

export interface JoinedCartItem extends CartItemRow {
  dish: Dish;
  restaurant: Restaurant;
}

export interface Repository {
  readonly backend: 'postgres' | 'sqlite' | 'json';
  init(): Promise<void>;
  getCounts(): Promise<{ restaurants: number; dishes: number; users: number; orders: number }>;

  // Users & tokens
  createUser(input: CreateUserInput): Promise<User>;
  findUserByEmail(email: string): Promise<User | null>;
  findUserByEmailOrName(identifier: string): Promise<User | null>;
  findUserByPhone(phone: string): Promise<User | null>;
  findUserById(id: string): Promise<User | null>;
  updateUser(id: string, patch: UpdateUserInput): Promise<User | null>;
  createAuthToken(tokenHash: string, userId: string): Promise<void>;
  findUserByTokenHash(tokenHash: string): Promise<User | null>;
  deleteAuthToken(tokenHash: string): Promise<void>;

  // OTP codes (hashed, expiring, single-use)
  createOtpCode(phone: string, codeHash: string, expiresAt: string): Promise<void>;
  verifyAndConsumeOtp(phone: string, codeHash: string, nowIso: string): Promise<VerifyOtpResult>;

  // Saved addresses (strictly scoped by user_id)
  listAddresses(userId: string): Promise<UserAddress[]>;
  getAddressById(id: string, userId: string): Promise<UserAddress | null>;
  createAddress(input: CreateAddressInput): Promise<UserAddress>;
  updateAddress(id: string, userId: string, patch: UpdateAddressInput): Promise<UserAddress | null>;
  deleteAddress(id: string, userId: string): Promise<boolean>;

  // Wallet (strictly scoped by user_id, idempotent on paymentRef)
  listWalletTransactions(userId: string): Promise<WalletTransaction[]>;
  creditWallet(
    userId: string,
    amount: number,
    description: string,
    orderId?: string | null,
    paymentRef?: string | null
  ): Promise<{ wallet_balance: number; transaction: WalletTransaction; already_credited?: boolean } | null>;

  // Payment gateway records (idempotent verification & replay protection)
  createPaymentRecord(input: Omit<PaymentRecord, 'gateway_payment_id' | 'verified_at' | 'status'>): Promise<PaymentRecord>;
  getPaymentRecordById(id: string, userId: string): Promise<PaymentRecord | null>;
  getPaymentRecordByGatewayOrderId(gatewayOrderId: string, userId: string): Promise<PaymentRecord | null>;
  markPaymentRecordVerified(
    id: string,
    userId: string,
    patch: { gateway_payment_id: string; method: string; metadata_json?: string | null; verified_at: string }
  ): Promise<PaymentRecord | null>;
  markPaymentRecordFailed(id: string, userId: string, reason: string): Promise<void>;
  consumeVerifiedPaymentRecord(id: string, userId: string): Promise<boolean>;

  // Saved masked cards (NEVER stores full card number or CVV)
  listSavedCards(userId: string): Promise<SavedCard[]>;
  getSavedCardById(id: string, userId: string): Promise<SavedCard | null>;
  createSavedCard(input: CreateCardInput): Promise<SavedCard>;
  deleteSavedCard(id: string, userId: string): Promise<boolean>;

  // Catalog
  listRestaurants(): Promise<Restaurant[]>;
  getRestaurantById(id: string): Promise<Restaurant | null>;
  listDishesByRestaurant(restaurantId: string): Promise<Dish[]>;
  listAllDishes(): Promise<Dish[]>;
  getDishById(id: string): Promise<Dish | null>;
  getDishWithRestaurant(id: string): Promise<{ dish: Dish; restaurant: Restaurant } | null>;
  countRestaurants(): Promise<number>;
  seedCatalog(restaurants: Restaurant[], dishes: Dish[]): Promise<void>;

  // Cart (strictly scoped by user_id)
  getCartItems(userId: string): Promise<CartItemRow[]>;
  getCartItemsJoined(userId: string): Promise<JoinedCartItem[]>;
  upsertCartItem(userId: string, dishId: string, quantity: number, mode: 'add' | 'set'): Promise<void>;
  removeCartItem(userId: string, dishId: string): Promise<void>;
  clearCart(userId: string): Promise<void>;

  // Order confirmations (strictly scoped by user_id)
  createConfirmation(input: CreateConfirmationInput): Promise<OrderConfirmation>;
  getConfirmationById(id: string): Promise<OrderConfirmation | null>;

  // Atomic consumption of confirmation + optional wallet debit + order creation + cart clear
  consumeConfirmationAndCreateOrder(
    confirmationId: string,
    userId: string,
    usedAt: string,
    orderInput: CreateOrderInput
  ): Promise<ConsumeConfirmationResult>;

  // Orders (strictly scoped by user_id)
  listOrders(userId: string): Promise<Order[]>;
  getOrderById(orderId: string, userId: string): Promise<Order | null>;
  updateOrderStatus(orderId: string, userId: string, status: OrderStatus): Promise<void>;
  cancelOrder(
    orderId: string,
    userId: string,
    cancelledAt: string
  ): Promise<{ order: Order; refunded_amount: number } | null>;
}

export class MissingDatabaseUrlError extends Error {
  readonly code = 'MISSING_DATABASE_URL';
  constructor() {
    super(
      'DATABASE_URL is required when running on Vercel. Add your Neon Postgres connection string in Vercel Project Settings → Environment Variables.'
    );
    this.name = 'MissingDatabaseUrlError';
  }
}

function resolveDatasetDir(): string {
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'dataset'),
    path.resolve(moduleDir, '../dataset'),
    path.resolve(moduleDir, 'dataset'),
    path.resolve(moduleDir, '../../dataset'),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'restaurants.json')) &&
      fs.existsSync(path.join(dir, 'dishes.json'))
    ) {
      return dir;
    }
  }
  throw new Error(
    `Dataset files (restaurants.json, dishes.json) not found. Checked: ${candidates.join(', ')}`
  );
}

function loadDataset(): { restaurants: Restaurant[]; dishes: Dish[] } {
  const datasetDir = resolveDatasetDir();
  const restaurants = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'restaurants.json'), 'utf8')
  ) as Restaurant[];
  const dishes = JSON.parse(
    fs.readFileSync(path.join(datasetDir, 'dishes.json'), 'utf8')
  ) as Dish[];
  return { restaurants, dishes };
}

function parseJsonArray<T>(val: unknown, fallback: T[]): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function formatFullAddress(addr: Pick<UserAddress, 'address_line' | 'landmark' | 'city' | 'pincode'>): string {
  const parts = [addr.address_line.trim()];
  if (addr.landmark?.trim()) parts.push(addr.landmark.trim());
  parts.push(addr.city.trim());
  if (addr.pincode?.trim()) parts.push(addr.pincode.trim());
  return parts.join(', ');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

// ============================================================================
// PostgreSQL Repository (used when DATABASE_URL is set)
// ============================================================================
class PostgresRepository implements Repository {
  readonly backend = 'postgres' as const;
  private pool: import('pg').Pool | null = null;
  private readonly connectionString: string;

  constructor(connectionString: string) {
    this.connectionString = connectionString;
  }

  private async getPool(): Promise<import('pg').Pool> {
    if (!this.pool) {
      const pg = await import('pg');
      const PoolCtor = pg.Pool ?? pg.default?.Pool;
      let cleanUrl = this.connectionString;
      let isLocal = false;
      try {
        const parsed = new URL(this.connectionString);
        isLocal =
          parsed.hostname === 'localhost' ||
          parsed.hostname === '127.0.0.1' ||
          parsed.hostname === '::1';
        parsed.searchParams.delete('channel_binding');
        if (!isLocal) {
          parsed.searchParams.delete('sslmode');
        }
        cleanUrl = parsed.toString();
      } catch {
        isLocal = this.connectionString.includes('localhost');
      }

      this.pool = new PoolCtor({
        connectionString: cleanUrl,
        ssl: isLocal ? undefined : { rejectUnauthorized: true },
        connectionTimeoutMillis: 8000,
        query_timeout: 20000,
        statement_timeout: 20000,
        idleTimeoutMillis: 30000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
        max: process.env.VERCEL ? 5 : 10,
      });
      this.pool.on('error', (err) => {
        console.error('[DB] Idle Postgres client error:', err.message);
      });
    }
    return this.pool;
  }

  async close(): Promise<void> {
    if (this.pool) {
      const p = this.pool;
      this.pool = null;
      await p.end().catch(() => {});
    }
  }

  async init(): Promise<void> {
    const pool = await this.getPool();
    // Fast-path: skip DDL locks if the latest schema tables & columns already exist
    try {
      const check = await pool.query(`
        SELECT
          to_regclass('public.saved_cards') IS NOT NULL AS has_cards,
          to_regclass('public.user_addresses') IS NOT NULL AS has_addrs,
          to_regclass('public.wallet_transactions') IS NOT NULL AS has_wallet_tx,
          to_regclass('public.payment_records') IS NOT NULL AS has_payment_records,
          to_regclass('public.otp_codes') IS NOT NULL AS has_otp,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'wallet_balance'
          ) AS has_wallet_col,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'wallet_transactions' AND column_name = 'payment_ref'
          ) AS has_payment_ref,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'payment_label'
          ) AS has_payment_label,
          to_regclass('public.idx_restaurants_cuisine') IS NOT NULL AS has_idx_cuisine,
          to_regclass('public.idx_dishes_veg_type') IS NOT NULL AS has_idx_veg,
          to_regclass('public.idx_cart_items_user_id') IS NOT NULL AS has_idx_cart,
          to_regclass('public.idx_orders_user_placed_at') IS NOT NULL AS has_idx_orders_placed
      `);
      const row = check.rows[0];
      if (
        row?.has_cards &&
        row?.has_addrs &&
        row?.has_wallet_tx &&
        row?.has_payment_records &&
        row?.has_otp &&
        row?.has_wallet_col &&
        row?.has_payment_ref &&
        row?.has_payment_label &&
        row?.has_idx_cuisine &&
        row?.has_idx_veg &&
        row?.has_idx_cart &&
        row?.has_idx_orders_placed
      ) {
        return;
      }
    } catch {
      // Fall through to full idempotent DDL setup
    }
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        password_hash TEXT NOT NULL,
        city TEXT NOT NULL,
        address TEXT NOT NULL,
        lat DOUBLE PRECISION NOT NULL,
        lng DOUBLE PRECISION NOT NULL,
        diet TEXT NOT NULL,
        allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
        default_budget INTEGER NOT NULL DEFAULT 500,
        wallet_balance INTEGER NOT NULL DEFAULT 0,
        is_eval BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS wallet_balance INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ALTER COLUMN wallet_balance SET DEFAULT 0;
      CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);

      CREATE TABLE IF NOT EXISTS auth_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_id ON auth_tokens(user_id);

      CREATE TABLE IF NOT EXISTS otp_codes (
        id TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_otp_codes_phone ON otp_codes(phone);

      CREATE TABLE IF NOT EXISTS user_addresses (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        address_line TEXT NOT NULL,
        landmark TEXT,
        city TEXT NOT NULL,
        pincode TEXT,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_user_addresses_user_id ON user_addresses(user_id);

      CREATE TABLE IF NOT EXISTS wallet_transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        description TEXT NOT NULL,
        order_id TEXT,
        payment_ref TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE wallet_transactions ADD COLUMN IF NOT EXISTS payment_ref TEXT;
      CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_id ON wallet_transactions(user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_payment_ref ON wallet_transactions(payment_ref) WHERE payment_ref IS NOT NULL;

      CREATE TABLE IF NOT EXISTS payment_records (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL,
        provider TEXT NOT NULL,
        gateway_order_id TEXT NOT NULL,
        gateway_payment_id TEXT,
        method TEXT,
        amount_inr INTEGER NOT NULL,
        status TEXT NOT NULL,
        cart_hash TEXT,
        metadata_json TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        verified_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_payment_records_user ON payment_records(user_id);
      CREATE INDEX IF NOT EXISTS idx_payment_records_gateway_order ON payment_records(gateway_order_id);

      CREATE TABLE IF NOT EXISTS saved_cards (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_brand TEXT NOT NULL,
        last4 TEXT NOT NULL,
        exp_month INTEGER NOT NULL,
        exp_year INTEGER NOT NULL,
        holder_name TEXT NOT NULL,
        nickname TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_saved_cards_user_id ON saved_cards(user_id);

      CREATE TABLE IF NOT EXISTS restaurants (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        city TEXT NOT NULL,
        cuisine TEXT NOT NULL,
        description TEXT NOT NULL,
        lat DOUBLE PRECISION NOT NULL,
        lng DOUBLE PRECISION NOT NULL,
        rating DOUBLE PRECISION NOT NULL,
        open_hours TEXT NOT NULL,
        is_open BOOLEAN NOT NULL,
        price_band INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
      CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);

      CREATE TABLE IF NOT EXISTS dishes (
        id TEXT PRIMARY KEY,
        restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        veg_type TEXT NOT NULL,
        jain_friendly BOOLEAN NOT NULL,
        spice_level INTEGER NOT NULL,
        allergens JSONB NOT NULL DEFAULT '[]'::jsonb,
        price INTEGER NOT NULL,
        prep_minutes INTEGER NOT NULL,
        rating DOUBLE PRECISION NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON dishes(restaurant_id);
      CREATE INDEX IF NOT EXISTS idx_dishes_veg_type ON dishes(veg_type);

      CREATE TABLE IF NOT EXISTS cart_items (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
        quantity INTEGER NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, dish_id)
      );
      CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON cart_items(user_id);

      CREATE TABLE IF NOT EXISTS order_confirmations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        cart_hash TEXT NOT NULL,
        coupon_code TEXT,
        total_amount INTEGER NOT NULL,
        requires_high_value_confirm BOOLEAN NOT NULL DEFAULT FALSE,
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE order_confirmations ADD COLUMN IF NOT EXISTS coupon_code TEXT;
      CREATE INDEX IF NOT EXISTS idx_confirmations_user_id ON order_confirmations(user_id);

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        items JSONB NOT NULL,
        delivery_address TEXT NOT NULL,
        subtotal INTEGER NOT NULL,
        coupon_code TEXT,
        coupon_discount INTEGER NOT NULL DEFAULT 0,
        delivery_fee INTEGER NOT NULL,
        tax INTEGER NOT NULL,
        total_amount INTEGER NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'UPI',
        payment_status TEXT NOT NULL DEFAULT 'PAID',
        payment_label TEXT NOT NULL DEFAULT 'UPI',
        eta_minutes INTEGER NOT NULL,
        status TEXT NOT NULL,
        placed_at TIMESTAMPTZ NOT NULL,
        cancelled_at TIMESTAMPTZ
      );
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code TEXT;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_discount INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'UPI';
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'PAID';
      ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_label TEXT NOT NULL DEFAULT 'UPI';
      CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
      CREATE INDEX IF NOT EXISTS idx_orders_user_placed_at ON orders(user_id, placed_at DESC);
    `);
  }

  private mapUser(row: Record<string, unknown>): User {
    return {
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      phone: row.phone ? String(row.phone) : null,
      password_hash: String(row.password_hash),
      city: String(row.city),
      address: String(row.address),
      lat: Number(row.lat),
      lng: Number(row.lng),
      diet: normalizeDiet(String(row.diet)),
      allergens: parseJsonArray<string>(row.allergens, []),
      default_budget: Number(row.default_budget),
      wallet_balance:
        row.wallet_balance === undefined || row.wallet_balance === null
          ? DEFAULT_WALLET_BALANCE
          : Number(row.wallet_balance),
      is_eval: Boolean(row.is_eval),
      created_at: new Date(String(row.created_at)).toISOString(),
    };
  }

  private mapAddress(row: Record<string, unknown>): UserAddress {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      label: String(row.label),
      recipient_name: String(row.recipient_name),
      phone: String(row.phone),
      address_line: String(row.address_line),
      landmark: row.landmark ? String(row.landmark) : null,
      city: String(row.city),
      pincode: row.pincode ? String(row.pincode) : null,
      is_default: Boolean(row.is_default),
      created_at: new Date(String(row.created_at)).toISOString(),
    };
  }

  private mapWalletTx(row: Record<string, unknown>): WalletTransaction {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      type: String(row.type) as WalletTxType,
      amount: Number(row.amount),
      description: String(row.description),
      order_id: row.order_id ? String(row.order_id) : null,
      created_at: new Date(String(row.created_at)).toISOString(),
    };
  }

  private mapCard(row: Record<string, unknown>): SavedCard {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      card_brand: String(row.card_brand),
      last4: String(row.last4),
      exp_month: Number(row.exp_month),
      exp_year: Number(row.exp_year),
      holder_name: String(row.holder_name),
      nickname: row.nickname ? String(row.nickname) : null,
      created_at: new Date(String(row.created_at)).toISOString(),
    };
  }

  private mapRestaurant(row: Record<string, unknown>): Restaurant {
    return {
      id: String(row.id),
      name: String(row.name),
      city: String(row.city),
      cuisine: String(row.cuisine),
      description: String(row.description),
      lat: Number(row.lat),
      lng: Number(row.lng),
      rating: Number(row.rating),
      open_hours: String(row.open_hours),
      is_open: Boolean(row.is_open),
      price_band: Number(row.price_band),
    };
  }

  private mapDish(row: Record<string, unknown>): Dish {
    return {
      id: String(row.id),
      restaurant_id: String(row.restaurant_id),
      name: String(row.name),
      veg_type: String(row.veg_type) as Dish['veg_type'],
      jain_friendly: Boolean(row.jain_friendly),
      spice_level: Number(row.spice_level),
      allergens: parseJsonArray<string>(row.allergens, []),
      price: Number(row.price),
      prep_minutes: Number(row.prep_minutes),
      rating: Number(row.rating),
    };
  }

  private mapOrder(row: Record<string, unknown>): Order {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      items: parseJsonArray<OrderItemSnapshot>(row.items, []),
      delivery_address: String(row.delivery_address),
      subtotal: Number(row.subtotal),
      coupon_code: row.coupon_code ? String(row.coupon_code) : null,
      coupon_discount: Number(row.coupon_discount ?? 0),
      delivery_fee: Number(row.delivery_fee),
      tax: Number(row.tax),
      total_amount: Number(row.total_amount),
      payment_method: (row.payment_method ? String(row.payment_method) : 'UPI') as PaymentMethod,
      payment_status: (row.payment_status ? String(row.payment_status) : 'PAID') as PaymentStatus,
      payment_label: row.payment_label ? String(row.payment_label) : 'UPI',
      eta_minutes: Number(row.eta_minutes),
      status: String(row.status) as OrderStatus,
      placed_at: new Date(String(row.placed_at)).toISOString(),
      cancelled_at: row.cancelled_at ? new Date(String(row.cancelled_at)).toISOString() : null,
    };
  }

  async getCounts() {
    const pool = await this.getPool();
    const res = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM restaurants) AS restaurants,
        (SELECT COUNT(*)::int FROM dishes) AS dishes,
        (SELECT COUNT(*)::int FROM users) AS users,
        (SELECT COUNT(*)::int FROM orders) AS orders
    `);
    const row = res.rows[0];
    return {
      restaurants: Number(row.restaurants),
      dishes: Number(row.dishes),
      users: Number(row.users),
      orders: Number(row.orders),
    };
  }

  async createUser(input: CreateUserInput): Promise<User> {
    const pool = await this.getPool();
    const id = `usr_${crypto.randomUUID()}`;
    const city = normalizeCityName(input.city);
    const coords = getCityCoords(city);
    const createdAt = new Date().toISOString();
    const walletBalance = input.wallet_balance ?? DEFAULT_WALLET_BALANCE;
    const res = await pool.query(
      `INSERT INTO users (id, name, email, phone, password_hash, city, address, lat, lng, diet, allergens, default_budget, wallet_balance, is_eval, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15) RETURNING *`,
      [
        id,
        input.name.trim(),
        input.email.trim().toLowerCase(),
        input.phone ? input.phone.trim() : null,
        input.password_hash,
        city,
        input.address.trim() || `${city} City Center`,
        coords.lat,
        coords.lng,
        normalizeDiet(input.diet),
        JSON.stringify(normalizeAllergenList(input.allergens)),
        Math.max(0, Math.round(input.default_budget || 1000)),
        Math.max(0, Math.round(walletBalance)),
        Boolean(input.is_eval),
        createdAt,
      ]
    );
    return this.mapUser(res.rows[0]);
  }

  async findUserByEmail(email: string): Promise<User | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM users WHERE email = $1', [
      email.trim().toLowerCase(),
    ]);
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async findUserByEmailOrName(identifier: string): Promise<User | null> {
    const trimmed = identifier.trim().toLowerCase();
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM users WHERE email = $1 OR LOWER(name) = $1 LIMIT 1',
      [trimmed]
    );
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async findUserByPhone(phone: string): Promise<User | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM users WHERE phone = $1 LIMIT 1', [phone.trim()]);
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async findUserById(id: string): Promise<User | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async updateUser(id: string, patch: UpdateUserInput): Promise<User | null> {
    const existing = await this.findUserById(id);
    if (!existing) return null;
    const nextCity = patch.city ? normalizeCityName(patch.city) : existing.city;
    const coords = patch.city ? getCityCoords(nextCity) : { lat: existing.lat, lng: existing.lng };
    const pool = await this.getPool();
    const res = await pool.query(
      `UPDATE users SET name=$1, phone=$2, city=$3, address=$4, lat=$5, lng=$6, diet=$7, allergens=$8::jsonb, default_budget=$9
       WHERE id=$10 RETURNING *`,
      [
        patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
        patch.phone !== undefined ? (patch.phone ? patch.phone.trim() : null) : existing.phone,
        nextCity,
        patch.address !== undefined ? patch.address.trim() || existing.address : existing.address,
        coords.lat,
        coords.lng,
        patch.diet !== undefined ? normalizeDiet(patch.diet) : existing.diet,
        JSON.stringify(
          patch.allergens !== undefined ? normalizeAllergenList(patch.allergens) : existing.allergens
        ),
        patch.default_budget !== undefined
          ? Math.max(0, Math.round(patch.default_budget))
          : existing.default_budget,
        id,
      ]
    );
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async createAuthToken(tokenHash: string, userId: string): Promise<void> {
    const pool = await this.getPool();
    await pool.query('INSERT INTO auth_tokens (token_hash, user_id) VALUES ($1, $2)', [
      tokenHash,
      userId,
    ]);
  }

  async findUserByTokenHash(tokenHash: string): Promise<User | null> {
    const pool = await this.getPool();
    const res = await pool.query(
      `SELECT u.* FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = $1`,
      [tokenHash]
    );
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async deleteAuthToken(tokenHash: string): Promise<void> {
    const pool = await this.getPool();
    await pool.query('DELETE FROM auth_tokens WHERE token_hash = $1', [tokenHash]);
  }

  async createOtpCode(phone: string, codeHash: string, expiresAt: string): Promise<void> {
    const pool = await this.getPool();
    const id = `otp_${crypto.randomUUID()}`;
    await pool.query(
      `INSERT INTO otp_codes (id, phone, code_hash, expires_at, used_at, attempts, created_at)
       VALUES ($1,$2,$3,$4,NULL,0,$5)`,
      [id, phone, codeHash, expiresAt, new Date().toISOString()]
    );
  }

  async verifyAndConsumeOtp(phone: string, codeHash: string, nowIso: string): Promise<VerifyOtpResult> {
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query(
        `SELECT * FROM otp_codes WHERE phone = $1 AND used_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [phone]
      );
      if (!res.rows[0]) {
        await client.query('ROLLBACK');
        return { ok: false, code: 'OTP_NOT_FOUND' };
      }
      const row = res.rows[0];
      if (Number(row.attempts) >= OTP_MAX_ATTEMPTS) {
        await client.query('ROLLBACK');
        return { ok: false, code: 'OTP_MAX_ATTEMPTS' };
      }
      if (Date.parse(new Date(String(row.expires_at)).toISOString()) <= Date.parse(nowIso)) {
        await client.query('ROLLBACK');
        return { ok: false, code: 'OTP_EXPIRED' };
      }
      if (!timingSafeHexEqual(String(row.code_hash), codeHash)) {
        await client.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [row.id]);
        await client.query('COMMIT');
        return { ok: false, code: 'OTP_INVALID' };
      }
      await client.query('UPDATE otp_codes SET used_at = $1 WHERE id = $2', [nowIso, row.id]);
      await client.query('COMMIT');
      return { ok: true };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async listAddresses(userId: string): Promise<UserAddress[]> {
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC',
      [userId]
    );
    return res.rows.map((r) => this.mapAddress(r));
  }

  async getAddressById(id: string, userId: string): Promise<UserAddress | null> {
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM user_addresses WHERE id = $1 AND user_id = $2',
      [id, userId]
    );
    return res.rows[0] ? this.mapAddress(res.rows[0]) : null;
  }

  async createAddress(input: CreateAddressInput): Promise<UserAddress> {
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const countRes = await client.query(
        'SELECT COUNT(*)::int AS c FROM user_addresses WHERE user_id = $1',
        [input.user_id]
      );
      const shouldDefault = Boolean(input.is_default) || countRes.rows[0].c === 0;
      if (shouldDefault) {
        await client.query('UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1', [
          input.user_id,
        ]);
      }
      const id = `addr_${crypto.randomUUID().slice(0, 12)}`;
      const city = normalizeCityName(input.city);
      const res = await client.query(
        `INSERT INTO user_addresses (id, user_id, label, recipient_name, phone, address_line, landmark, city, pincode, is_default, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [
          id,
          input.user_id,
          input.label.trim() || 'Home',
          input.recipient_name.trim(),
          input.phone.trim(),
          input.address_line.trim(),
          input.landmark?.trim() || null,
          city,
          input.pincode?.trim() || null,
          shouldDefault,
          new Date().toISOString(),
        ]
      );
      const created = this.mapAddress(res.rows[0]);
      if (shouldDefault) {
        const coords = getCityCoords(city);
        await client.query(
          'UPDATE users SET city = $1, address = $2, lat = $3, lng = $4 WHERE id = $5',
          [city, formatFullAddress(created), coords.lat, coords.lng, input.user_id]
        );
      }
      await client.query('COMMIT');
      return created;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async updateAddress(
    id: string,
    userId: string,
    patch: UpdateAddressInput
  ): Promise<UserAddress | null> {
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const curRes = await client.query(
        'SELECT * FROM user_addresses WHERE id = $1 AND user_id = $2',
        [id, userId]
      );
      if (!curRes.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const existing = this.mapAddress(curRes.rows[0]);
      const nextDefault = patch.is_default !== undefined ? Boolean(patch.is_default) : existing.is_default;
      if (nextDefault) {
        await client.query('UPDATE user_addresses SET is_default = FALSE WHERE user_id = $1', [
          userId,
        ]);
      }
      const nextCity = patch.city ? normalizeCityName(patch.city) : existing.city;
      const upd = await client.query(
        `UPDATE user_addresses
         SET label=$1, recipient_name=$2, phone=$3, address_line=$4, landmark=$5, city=$6, pincode=$7, is_default=$8
         WHERE id=$9 AND user_id=$10 RETURNING *`,
        [
          patch.label !== undefined ? patch.label.trim() || existing.label : existing.label,
          patch.recipient_name !== undefined
            ? patch.recipient_name.trim() || existing.recipient_name
            : existing.recipient_name,
          patch.phone !== undefined ? patch.phone.trim() : existing.phone,
          patch.address_line !== undefined
            ? patch.address_line.trim() || existing.address_line
            : existing.address_line,
          patch.landmark !== undefined ? patch.landmark?.trim() || null : existing.landmark,
          nextCity,
          patch.pincode !== undefined ? patch.pincode?.trim() || null : existing.pincode,
          nextDefault,
          id,
          userId,
        ]
      );
      const updated = this.mapAddress(upd.rows[0]);
      if (nextDefault) {
        const coords = getCityCoords(updated.city);
        await client.query(
          'UPDATE users SET city = $1, address = $2, lat = $3, lng = $4 WHERE id = $5',
          [updated.city, formatFullAddress(updated), coords.lat, coords.lng, userId]
        );
      }
      await client.query('COMMIT');
      return updated;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteAddress(id: string, userId: string): Promise<boolean> {
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const del = await client.query(
        'DELETE FROM user_addresses WHERE id = $1 AND user_id = $2 RETURNING is_default',
        [id, userId]
      );
      if (del.rowCount === 0) {
        await client.query('ROLLBACK');
        return false;
      }
      if (del.rows[0].is_default) {
        const nextRes = await client.query(
          'SELECT * FROM user_addresses WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
          [userId]
        );
        if (nextRes.rows[0]) {
          const next = this.mapAddress(nextRes.rows[0]);
          await client.query('UPDATE user_addresses SET is_default = TRUE WHERE id = $1', [next.id]);
          const coords = getCityCoords(next.city);
          await client.query(
            'UPDATE users SET city = $1, address = $2, lat = $3, lng = $4 WHERE id = $5',
            [next.city, formatFullAddress(next), coords.lat, coords.lng, userId]
          );
        }
      }
      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async listWalletTransactions(userId: string): Promise<WalletTransaction[]> {
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM wallet_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
      [userId]
    );
    return res.rows.map((r) => this.mapWalletTx(r));
  }

  async creditWallet(
    userId: string,
    amount: number,
    description: string,
    orderId: string | null = null,
    paymentRef: string | null = null
  ): Promise<{ wallet_balance: number; transaction: WalletTransaction; already_credited?: boolean } | null> {
    const safeAmt = Math.max(1, Math.round(amount));
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (paymentRef) {
        const existingTx = await client.query(
          'SELECT * FROM wallet_transactions WHERE payment_ref = $1',
          [paymentRef]
        );
        if (existingTx.rows[0]) {
          const uRow = await client.query('SELECT wallet_balance FROM users WHERE id = $1', [userId]);
          await client.query('COMMIT');
          return {
            wallet_balance: Number(uRow.rows[0]?.wallet_balance ?? 0),
            transaction: this.mapWalletTx(existingTx.rows[0]),
            already_credited: true,
          };
        }
      }
      const upd = await client.query(
        'UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2 RETURNING wallet_balance',
        [safeAmt, userId]
      );
      if (upd.rowCount === 0) {
        await client.query('ROLLBACK');
        return null;
      }
      const txId = `wtx_${crypto.randomUUID().slice(0, 12)}`;
      const txRes = await client.query(
        `INSERT INTO wallet_transactions (id, user_id, type, amount, description, order_id, payment_ref, created_at)
         VALUES ($1,$2,'CREDIT',$3,$4,$5,$6,$7) RETURNING *`,
        [txId, userId, safeAmt, description, orderId, paymentRef, new Date().toISOString()]
      );
      await client.query('COMMIT');
      return {
        wallet_balance: Number(upd.rows[0].wallet_balance),
        transaction: this.mapWalletTx(txRes.rows[0]),
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  private mapPaymentRecord(row: Record<string, unknown>): PaymentRecord {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      purpose: String(row.purpose) as PaymentRecord['purpose'],
      provider: String(row.provider) as PaymentRecord['provider'],
      gateway_order_id: String(row.gateway_order_id),
      gateway_payment_id: row.gateway_payment_id ? String(row.gateway_payment_id) : null,
      method: row.method ? String(row.method) : null,
      amount_inr: Number(row.amount_inr),
      status: String(row.status) as PaymentRecord['status'],
      cart_hash: row.cart_hash ? String(row.cart_hash) : null,
      metadata_json: row.metadata_json ? String(row.metadata_json) : null,
      created_at:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      verified_at: row.verified_at
        ? row.verified_at instanceof Date
          ? row.verified_at.toISOString()
          : String(row.verified_at)
        : null,
    };
  }

  async createPaymentRecord(
    input: Omit<PaymentRecord, 'gateway_payment_id' | 'verified_at' | 'status'>
  ): Promise<PaymentRecord> {
    const pool = await this.getPool();
    const res = await pool.query(
      `INSERT INTO payment_records (id, user_id, purpose, provider, gateway_order_id, method, amount_inr, status, cart_hash, metadata_json, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'CREATED',$8,$9,$10) RETURNING *`,
      [
        input.id,
        input.user_id,
        input.purpose,
        input.provider,
        input.gateway_order_id,
        input.method,
        Math.round(input.amount_inr),
        input.cart_hash,
        input.metadata_json,
        input.created_at,
      ]
    );
    return this.mapPaymentRecord(res.rows[0]);
  }

  async getPaymentRecordById(id: string, userId: string): Promise<PaymentRecord | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM payment_records WHERE id = $1 AND user_id = $2', [
      id,
      userId,
    ]);
    return res.rows[0] ? this.mapPaymentRecord(res.rows[0]) : null;
  }

  async getPaymentRecordByGatewayOrderId(
    gatewayOrderId: string,
    userId: string
  ): Promise<PaymentRecord | null> {
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM payment_records WHERE gateway_order_id = $1 AND user_id = $2 LIMIT 1',
      [gatewayOrderId, userId]
    );
    return res.rows[0] ? this.mapPaymentRecord(res.rows[0]) : null;
  }

  async markPaymentRecordVerified(
    id: string,
    userId: string,
    patch: { gateway_payment_id: string; method: string; metadata_json?: string | null; verified_at: string }
  ): Promise<PaymentRecord | null> {
    const pool = await this.getPool();
    const res = await pool.query(
      `UPDATE payment_records
       SET status = CASE WHEN status = 'CONSUMED' THEN 'CONSUMED' ELSE 'VERIFIED' END,
           gateway_payment_id = COALESCE(gateway_payment_id, $1),
           method = $2,
           metadata_json = COALESCE($3, metadata_json),
           verified_at = COALESCE(verified_at, $4)
       WHERE id = $5 AND user_id = $6
       RETURNING *`,
      [patch.gateway_payment_id, patch.method, patch.metadata_json ?? null, patch.verified_at, id, userId]
    );
    return res.rows[0] ? this.mapPaymentRecord(res.rows[0]) : null;
  }

  async markPaymentRecordFailed(id: string, userId: string, reason: string): Promise<void> {
    const pool = await this.getPool();
    await pool.query(
      `UPDATE payment_records SET status = 'FAILED', metadata_json = $1 WHERE id = $2 AND user_id = $3 AND status = 'CREATED'`,
      [JSON.stringify({ reason: reason.slice(0, 200) }), id, userId]
    );
  }

  async consumeVerifiedPaymentRecord(id: string, userId: string): Promise<boolean> {
    const pool = await this.getPool();
    const res = await pool.query(
      `UPDATE payment_records SET status = 'CONSUMED' WHERE id = $1 AND user_id = $2 AND status = 'VERIFIED'`,
      [id, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async listSavedCards(userId: string): Promise<SavedCard[]> {
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM saved_cards WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    return res.rows.map((r) => this.mapCard(r));
  }

  async getSavedCardById(id: string, userId: string): Promise<SavedCard | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM saved_cards WHERE id = $1 AND user_id = $2', [
      id,
      userId,
    ]);
    return res.rows[0] ? this.mapCard(res.rows[0]) : null;
  }

  async createSavedCard(input: CreateCardInput): Promise<SavedCard> {
    const pool = await this.getPool();
    const id = `card_${crypto.randomUUID().slice(0, 12)}`;
    const res = await pool.query(
      `INSERT INTO saved_cards (id, user_id, card_brand, last4, exp_month, exp_year, holder_name, nickname, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        id,
        input.user_id,
        input.card_brand.trim(),
        input.last4.trim(),
        input.exp_month,
        input.exp_year,
        input.holder_name.trim(),
        input.nickname?.trim() || null,
        new Date().toISOString(),
      ]
    );
    return this.mapCard(res.rows[0]);
  }

  async deleteSavedCard(id: string, userId: string): Promise<boolean> {
    const pool = await this.getPool();
    const res = await pool.query('DELETE FROM saved_cards WHERE id = $1 AND user_id = $2', [
      id,
      userId,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  async listRestaurants(): Promise<Restaurant[]> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM restaurants ORDER BY id ASC');
    return res.rows.map((r) => this.mapRestaurant(r));
  }

  async getRestaurantById(id: string): Promise<Restaurant | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM restaurants WHERE UPPER(id) = UPPER($1)', [id.trim()]);
    return res.rows[0] ? this.mapRestaurant(res.rows[0]) : null;
  }

  async listDishesByRestaurant(restaurantId: string): Promise<Dish[]> {
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM dishes WHERE UPPER(restaurant_id) = UPPER($1) ORDER BY id ASC',
      [restaurantId.trim()]
    );
    return res.rows.map((r) => this.mapDish(r));
  }

  async listAllDishes(): Promise<Dish[]> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM dishes ORDER BY id ASC');
    return res.rows.map((r) => this.mapDish(r));
  }

  async getDishById(id: string): Promise<Dish | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM dishes WHERE UPPER(id) = UPPER($1)', [id.trim()]);
    return res.rows[0] ? this.mapDish(res.rows[0]) : null;
  }

  async getDishWithRestaurant(
    id: string
  ): Promise<{ dish: Dish; restaurant: Restaurant } | null> {
    const pool = await this.getPool();
    const res = await pool.query(
      `SELECT
        d.id AS d_id, d.restaurant_id AS d_restaurant_id, d.name AS d_name,
        d.veg_type AS d_veg_type, d.jain_friendly AS d_jain_friendly,
        d.spice_level AS d_spice_level, d.allergens AS d_allergens,
        d.price AS d_price, d.prep_minutes AS d_prep_minutes, d.rating AS d_rating,
        r.id AS r_id, r.name AS r_name, r.city AS r_city, r.cuisine AS r_cuisine,
        r.description AS r_description, r.lat AS r_lat, r.lng AS r_lng,
        r.rating AS r_rating, r.open_hours AS r_open_hours, r.is_open AS r_is_open,
        r.price_band AS r_price_band
       FROM dishes d
       INNER JOIN restaurants r ON r.id = d.restaurant_id
       WHERE UPPER(d.id) = UPPER($1)
       LIMIT 1`,
      [id.trim()]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      dish: this.mapDish({
        id: row.d_id,
        restaurant_id: row.d_restaurant_id,
        name: row.d_name,
        veg_type: row.d_veg_type,
        jain_friendly: row.d_jain_friendly,
        spice_level: row.d_spice_level,
        allergens: row.d_allergens,
        price: row.d_price,
        prep_minutes: row.d_prep_minutes,
        rating: row.d_rating,
      }),
      restaurant: this.mapRestaurant({
        id: row.r_id,
        name: row.r_name,
        city: row.r_city,
        cuisine: row.r_cuisine,
        description: row.r_description,
        lat: row.r_lat,
        lng: row.r_lng,
        rating: row.r_rating,
        open_hours: row.r_open_hours,
        is_open: row.r_is_open,
        price_band: row.r_price_band,
      }),
    };
  }

  async countRestaurants(): Promise<number> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT COUNT(*)::int AS rc FROM restaurants');
    return Number(res.rows[0]?.rc ?? 0);
  }

  async seedCatalog(restaurants: Restaurant[], dishes: Dish[]): Promise<void> {
    const rc = await this.countRestaurants();
    if (rc >= restaurants.length) {
      return;
    }

    const RESTAURANT_BATCH = 100;
    const DISH_BATCH = 250;
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (let i = 0; i < restaurants.length; i += RESTAURANT_BATCH) {
        const chunk = restaurants.slice(i, i + RESTAURANT_BATCH);
        const values: unknown[] = [];
        const placeholders = chunk.map((r, idx) => {
          const base = idx * 11;
          values.push(
            r.id,
            r.name,
            r.city,
            r.cuisine,
            r.description,
            r.lat,
            r.lng,
            r.rating,
            r.open_hours,
            r.is_open,
            r.price_band
          );
          return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11})`;
        });
        await client.query(
          `INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
           VALUES ${placeholders.join(',')} ON CONFLICT (id) DO NOTHING`,
          values
        );
      }

      for (let i = 0; i < dishes.length; i += DISH_BATCH) {
        const chunk = dishes.slice(i, i + DISH_BATCH);
        const values: unknown[] = [];
        const placeholders = chunk.map((d, idx) => {
          const base = idx * 10;
          values.push(
            d.id,
            d.restaurant_id,
            d.name,
            d.veg_type,
            d.jain_friendly,
            d.spice_level,
            JSON.stringify(d.allergens ?? []),
            d.price,
            d.prep_minutes,
            d.rating
          );
          return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7}::jsonb,$${base + 8},$${base + 9},$${base + 10})`;
        });
        await client.query(
          `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
           VALUES ${placeholders.join(',')} ON CONFLICT (id) DO NOTHING`,
          values
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async getCartItems(userId: string): Promise<CartItemRow[]> {
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM cart_items WHERE user_id = $1 ORDER BY dish_id ASC',
      [userId]
    );
    return res.rows.map((r) => ({
      user_id: String(r.user_id),
      dish_id: String(r.dish_id),
      quantity: Number(r.quantity),
      updated_at: new Date(String(r.updated_at)).toISOString(),
    }));
  }

  async getCartItemsJoined(userId: string): Promise<JoinedCartItem[]> {
    const pool = await this.getPool();
    const res = await pool.query(
      `SELECT
        c.user_id AS c_user_id, c.dish_id AS c_dish_id, c.quantity AS c_quantity, c.updated_at AS c_updated_at,
        d.id AS d_id, d.restaurant_id AS d_restaurant_id, d.name AS d_name,
        d.veg_type AS d_veg_type, d.jain_friendly AS d_jain_friendly,
        d.spice_level AS d_spice_level, d.allergens AS d_allergens,
        d.price AS d_price, d.prep_minutes AS d_prep_minutes, d.rating AS d_rating,
        r.id AS r_id, r.name AS r_name, r.city AS r_city, r.cuisine AS r_cuisine,
        r.description AS r_description, r.lat AS r_lat, r.lng AS r_lng,
        r.rating AS r_rating, r.open_hours AS r_open_hours, r.is_open AS r_is_open,
        r.price_band AS r_price_band
       FROM cart_items c
       INNER JOIN dishes d ON d.id = c.dish_id
       INNER JOIN restaurants r ON r.id = d.restaurant_id
       WHERE c.user_id = $1
       ORDER BY c.dish_id ASC`,
      [userId]
    );
    return res.rows.map((row) => ({
      user_id: String(row.c_user_id),
      dish_id: String(row.c_dish_id),
      quantity: Number(row.c_quantity),
      updated_at: new Date(String(row.c_updated_at)).toISOString(),
      dish: this.mapDish({
        id: row.d_id,
        restaurant_id: row.d_restaurant_id,
        name: row.d_name,
        veg_type: row.d_veg_type,
        jain_friendly: row.d_jain_friendly,
        spice_level: row.d_spice_level,
        allergens: row.d_allergens,
        price: row.d_price,
        prep_minutes: row.d_prep_minutes,
        rating: row.d_rating,
      }),
      restaurant: this.mapRestaurant({
        id: row.r_id,
        name: row.r_name,
        city: row.r_city,
        cuisine: row.r_cuisine,
        description: row.r_description,
        lat: row.r_lat,
        lng: row.r_lng,
        rating: row.r_rating,
        open_hours: row.r_open_hours,
        is_open: row.r_is_open,
        price_band: row.r_price_band,
      }),
    }));
  }

  async upsertCartItem(
    userId: string,
    dishId: string,
    quantity: number,
    mode: 'add' | 'set'
  ): Promise<void> {
    const pool = await this.getPool();
    if (quantity <= 0 && mode === 'set') {
      await this.removeCartItem(userId, dishId);
      return;
    }
    const now = new Date().toISOString();
    if (mode === 'set') {
      await pool.query(
        `INSERT INTO cart_items (user_id, dish_id, quantity, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = EXCLUDED.updated_at`,
        [userId, dishId, Math.min(50, quantity), now]
      );
    } else {
      await pool.query(
        `INSERT INTO cart_items (user_id, dish_id, quantity, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, dish_id) DO UPDATE SET quantity = LEAST(50, cart_items.quantity + EXCLUDED.quantity), updated_at = EXCLUDED.updated_at`,
        [userId, dishId, Math.min(50, quantity), now]
      );
    }
  }

  async removeCartItem(userId: string, dishId: string): Promise<void> {
    const pool = await this.getPool();
    await pool.query('DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2', [
      userId,
      dishId,
    ]);
  }

  async clearCart(userId: string): Promise<void> {
    const pool = await this.getPool();
    await pool.query('DELETE FROM cart_items WHERE user_id = $1', [userId]);
  }

  async createConfirmation(input: CreateConfirmationInput): Promise<OrderConfirmation> {
    const pool = await this.getPool();
    const now = new Date().toISOString();
    const res = await pool.query(
      `INSERT INTO order_confirmations (id, user_id, cart_hash, coupon_code, total_amount, requires_high_value_confirm, expires_at, used_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NULL,$8) RETURNING *`,
      [
        input.id,
        input.user_id,
        input.cart_hash,
        input.coupon_code,
        input.total_amount,
        input.requires_high_value_confirm,
        input.expires_at,
        now,
      ]
    );
    const r = res.rows[0];
    return {
      id: String(r.id),
      user_id: String(r.user_id),
      cart_hash: String(r.cart_hash),
      coupon_code: r.coupon_code ? String(r.coupon_code) : null,
      total_amount: Number(r.total_amount),
      requires_high_value_confirm: Boolean(r.requires_high_value_confirm),
      expires_at: new Date(String(r.expires_at)).toISOString(),
      used_at: null,
      created_at: new Date(String(r.created_at)).toISOString(),
    };
  }

  async getConfirmationById(id: string): Promise<OrderConfirmation | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM order_confirmations WHERE id = $1', [id]);
    if (!res.rows[0]) return null;
    const r = res.rows[0];
    return {
      id: String(r.id),
      user_id: String(r.user_id),
      cart_hash: String(r.cart_hash),
      coupon_code: r.coupon_code ? String(r.coupon_code) : null,
      total_amount: Number(r.total_amount),
      requires_high_value_confirm: Boolean(r.requires_high_value_confirm),
      expires_at: new Date(String(r.expires_at)).toISOString(),
      used_at: r.used_at ? new Date(String(r.used_at)).toISOString() : null,
      created_at: new Date(String(r.created_at)).toISOString(),
    };
  }

  async consumeConfirmationAndCreateOrder(
    confirmationId: string,
    userId: string,
    usedAt: string,
    orderInput: CreateOrderInput
  ): Promise<ConsumeConfirmationResult> {
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const upd = await client.query(
        `UPDATE order_confirmations SET used_at = $1
         WHERE id = $2 AND user_id = $3 AND used_at IS NULL AND expires_at > $1
         RETURNING id`,
        [usedAt, confirmationId, userId]
      );
      if (upd.rowCount === 0) {
        await client.query('ROLLBACK');
        return { ok: false, code: 'CONFIRMATION_NOT_CONSUMED' };
      }

      let nextWalletBalance: number | undefined;
      if (orderInput.payment_method === 'WALLET') {
        const debit = await client.query(
          `UPDATE users SET wallet_balance = wallet_balance - $1
           WHERE id = $2 AND wallet_balance >= $1
           RETURNING wallet_balance`,
          [orderInput.total_amount, userId]
        );
        if (debit.rowCount === 0) {
          await client.query('ROLLBACK');
          return { ok: false, code: 'INSUFFICIENT_WALLET_BALANCE' };
        }
        nextWalletBalance = Number(debit.rows[0].wallet_balance);
        await client.query(
          `INSERT INTO wallet_transactions (id, user_id, type, amount, description, order_id, created_at)
           VALUES ($1,$2,'DEBIT',$3,$4,$5,$6)`,
          [
            `wtx_${crypto.randomUUID().slice(0, 12)}`,
            userId,
            orderInput.total_amount,
            `Order #${orderInput.id.slice(-8)} payment`,
            orderInput.id,
            usedAt,
          ]
        );
      }

      const ins = await client.query(
        `INSERT INTO orders (id, user_id, items, delivery_address, subtotal, coupon_code, coupon_discount, delivery_fee, tax, total_amount, payment_method, payment_status, payment_label, eta_minutes, status, placed_at, cancelled_at)
         VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NULL) RETURNING *`,
        [
          orderInput.id,
          orderInput.user_id,
          JSON.stringify(orderInput.items),
          orderInput.delivery_address,
          orderInput.subtotal,
          orderInput.coupon_code,
          orderInput.coupon_discount,
          orderInput.delivery_fee,
          orderInput.tax,
          orderInput.total_amount,
          orderInput.payment_method,
          orderInput.payment_status,
          orderInput.payment_label,
          orderInput.eta_minutes,
          orderInput.status,
          orderInput.placed_at,
        ]
      );
      await client.query('DELETE FROM cart_items WHERE user_id = $1', [userId]);
      await client.query('COMMIT');
      return { ok: true, order: this.mapOrder(ins.rows[0]), wallet_balance: nextWalletBalance };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async listOrders(userId: string): Promise<Order[]> {
    const pool = await this.getPool();
    const res = await pool.query(
      'SELECT * FROM orders WHERE user_id = $1 ORDER BY placed_at DESC',
      [userId]
    );
    return res.rows.map((r) => this.mapOrder(r));
  }

  async getOrderById(orderId: string, userId: string): Promise<Order | null> {
    const pool = await this.getPool();
    const res = await pool.query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [
      orderId,
      userId,
    ]);
    return res.rows[0] ? this.mapOrder(res.rows[0]) : null;
  }

  async updateOrderStatus(orderId: string, userId: string, status: OrderStatus): Promise<void> {
    const pool = await this.getPool();
    await pool.query('UPDATE orders SET status = $1 WHERE id = $2 AND user_id = $3', [
      status,
      orderId,
      userId,
    ]);
  }

  async cancelOrder(
    orderId: string,
    userId: string,
    cancelledAt: string
  ): Promise<{ order: Order; refunded_amount: number } | null> {
    const pool = await this.getPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const cur = await client.query(
        'SELECT * FROM orders WHERE id = $1 AND user_id = $2 AND cancelled_at IS NULL FOR UPDATE',
        [orderId, userId]
      );
      if (!cur.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const existing = this.mapOrder(cur.rows[0]);
      const shouldRefundWallet = existing.payment_status === 'PAID';
      const nextPaymentStatus: PaymentStatus = shouldRefundWallet
        ? 'REFUNDED'
        : existing.payment_status;

      const upd = await client.query(
        `UPDATE orders SET status = 'CANCELLED', cancelled_at = $1, payment_status = $2
         WHERE id = $3 AND user_id = $4 RETURNING *`,
        [cancelledAt, nextPaymentStatus, orderId, userId]
      );

      let refundedAmount = 0;
      if (shouldRefundWallet) {
        refundedAmount = existing.total_amount;
        await client.query(
          'UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2',
          [refundedAmount, userId]
        );
        await client.query(
          `INSERT INTO wallet_transactions (id, user_id, type, amount, description, order_id, created_at)
           VALUES ($1,$2,'REFUND',$3,$4,$5,$6)`,
          [
            `wtx_${crypto.randomUUID().slice(0, 12)}`,
            userId,
            refundedAmount,
            `Refund for cancelled order #${orderId.slice(-8)}`,
            orderId,
            cancelledAt,
          ]
        );
      }

      await client.query('COMMIT');
      return { order: this.mapOrder(upd.rows[0]), refunded_amount: refundedAmount };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}

// ============================================================================
// SQLite Repository (persistent local DB fallback)
// ============================================================================
class SqliteRepository implements Repository {
  readonly backend = 'sqlite' as const;
  private db: import('better-sqlite3').Database;

  constructor(db: import('better-sqlite3').Database) {
    this.db = db;
  }

  private ensureColumn(table: string, column: string, definition: string) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  async init(): Promise<void> {
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        password_hash TEXT NOT NULL,
        city TEXT NOT NULL,
        address TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        diet TEXT NOT NULL,
        allergens TEXT NOT NULL DEFAULT '[]',
        default_budget INTEGER NOT NULL DEFAULT 500,
        wallet_balance INTEGER NOT NULL DEFAULT 0,
        is_eval INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS auth_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_id ON auth_tokens(user_id);

      CREATE TABLE IF NOT EXISTS otp_codes (
        id TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_otp_codes_phone ON otp_codes(phone);

      CREATE TABLE IF NOT EXISTS user_addresses (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        recipient_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        address_line TEXT NOT NULL,
        landmark TEXT,
        city TEXT NOT NULL,
        pincode TEXT,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_user_addresses_user_id ON user_addresses(user_id);

      CREATE TABLE IF NOT EXISTS wallet_transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        description TEXT NOT NULL,
        order_id TEXT,
        payment_ref TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_id ON wallet_transactions(user_id);

      CREATE TABLE IF NOT EXISTS payment_records (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL,
        provider TEXT NOT NULL,
        gateway_order_id TEXT NOT NULL,
        gateway_payment_id TEXT,
        method TEXT,
        amount_inr INTEGER NOT NULL,
        status TEXT NOT NULL,
        cart_hash TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL,
        verified_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_payment_records_user ON payment_records(user_id);
      CREATE INDEX IF NOT EXISTS idx_payment_records_gateway_order ON payment_records(gateway_order_id);

      CREATE TABLE IF NOT EXISTS saved_cards (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        card_brand TEXT NOT NULL,
        last4 TEXT NOT NULL,
        exp_month INTEGER NOT NULL,
        exp_year INTEGER NOT NULL,
        holder_name TEXT NOT NULL,
        nickname TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_saved_cards_user_id ON saved_cards(user_id);

      CREATE TABLE IF NOT EXISTS restaurants (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        city TEXT NOT NULL,
        cuisine TEXT NOT NULL,
        description TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        rating REAL NOT NULL,
        open_hours TEXT NOT NULL,
        is_open INTEGER NOT NULL,
        price_band INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
      CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants(cuisine);

      CREATE TABLE IF NOT EXISTS dishes (
        id TEXT PRIMARY KEY,
        restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        veg_type TEXT NOT NULL,
        jain_friendly INTEGER NOT NULL,
        spice_level INTEGER NOT NULL,
        allergens TEXT NOT NULL DEFAULT '[]',
        price INTEGER NOT NULL,
        prep_minutes INTEGER NOT NULL,
        rating REAL NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON dishes(restaurant_id);
      CREATE INDEX IF NOT EXISTS idx_dishes_veg_type ON dishes(veg_type);

      CREATE TABLE IF NOT EXISTS cart_items (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
        quantity INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, dish_id)
      );
      CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON cart_items(user_id);

      CREATE TABLE IF NOT EXISTS order_confirmations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        cart_hash TEXT NOT NULL,
        coupon_code TEXT,
        total_amount INTEGER NOT NULL,
        requires_high_value_confirm INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_confirmations_user_id ON order_confirmations(user_id);

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        items TEXT NOT NULL,
        delivery_address TEXT NOT NULL,
        subtotal INTEGER NOT NULL,
        coupon_code TEXT,
        coupon_discount INTEGER NOT NULL DEFAULT 0,
        delivery_fee INTEGER NOT NULL,
        tax INTEGER NOT NULL,
        total_amount INTEGER NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'UPI',
        payment_status TEXT NOT NULL DEFAULT 'PAID',
        payment_label TEXT NOT NULL DEFAULT 'UPI',
        eta_minutes INTEGER NOT NULL,
        status TEXT NOT NULL,
        placed_at TEXT NOT NULL,
        cancelled_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
      CREATE INDEX IF NOT EXISTS idx_orders_user_placed_at ON orders(user_id, placed_at DESC);
    `);

    this.ensureColumn('users', 'phone', 'TEXT');
    this.ensureColumn('users', 'wallet_balance', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('wallet_transactions', 'payment_ref', 'TEXT');
    this.db.exec(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_payment_ref ON wallet_transactions(payment_ref) WHERE payment_ref IS NOT NULL'
    );
    this.ensureColumn('order_confirmations', 'coupon_code', 'TEXT');
    this.ensureColumn('orders', 'coupon_code', 'TEXT');
    this.ensureColumn('orders', 'coupon_discount', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('orders', 'payment_method', "TEXT NOT NULL DEFAULT 'UPI'");
    this.ensureColumn('orders', 'payment_status', "TEXT NOT NULL DEFAULT 'PAID'");
    this.ensureColumn('orders', 'payment_label', "TEXT NOT NULL DEFAULT 'UPI'");
  }

  private mapUser(row: Record<string, unknown>): User {
    return {
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      phone: row.phone ? String(row.phone) : null,
      password_hash: String(row.password_hash),
      city: String(row.city),
      address: String(row.address),
      lat: Number(row.lat),
      lng: Number(row.lng),
      diet: normalizeDiet(String(row.diet)),
      allergens: parseJsonArray<string>(row.allergens, []),
      default_budget: Number(row.default_budget),
      wallet_balance:
        row.wallet_balance === undefined || row.wallet_balance === null
          ? DEFAULT_WALLET_BALANCE
          : Number(row.wallet_balance),
      is_eval: Boolean(row.is_eval),
      created_at: String(row.created_at),
    };
  }

  private mapAddress(row: Record<string, unknown>): UserAddress {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      label: String(row.label),
      recipient_name: String(row.recipient_name),
      phone: String(row.phone),
      address_line: String(row.address_line),
      landmark: row.landmark ? String(row.landmark) : null,
      city: String(row.city),
      pincode: row.pincode ? String(row.pincode) : null,
      is_default: Boolean(row.is_default),
      created_at: String(row.created_at),
    };
  }

  private mapWalletTx(row: Record<string, unknown>): WalletTransaction {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      type: String(row.type) as WalletTxType,
      amount: Number(row.amount),
      description: String(row.description),
      order_id: row.order_id ? String(row.order_id) : null,
      created_at: String(row.created_at),
    };
  }

  private mapCard(row: Record<string, unknown>): SavedCard {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      card_brand: String(row.card_brand),
      last4: String(row.last4),
      exp_month: Number(row.exp_month),
      exp_year: Number(row.exp_year),
      holder_name: String(row.holder_name),
      nickname: row.nickname ? String(row.nickname) : null,
      created_at: String(row.created_at),
    };
  }

  private mapRestaurant(row: Record<string, unknown>): Restaurant {
    return {
      id: String(row.id),
      name: String(row.name),
      city: String(row.city),
      cuisine: String(row.cuisine),
      description: String(row.description),
      lat: Number(row.lat),
      lng: Number(row.lng),
      rating: Number(row.rating),
      open_hours: String(row.open_hours),
      is_open: Boolean(row.is_open),
      price_band: Number(row.price_band),
    };
  }

  private mapDish(row: Record<string, unknown>): Dish {
    return {
      id: String(row.id),
      restaurant_id: String(row.restaurant_id),
      name: String(row.name),
      veg_type: String(row.veg_type) as Dish['veg_type'],
      jain_friendly: Boolean(row.jain_friendly),
      spice_level: Number(row.spice_level),
      allergens: parseJsonArray<string>(row.allergens, []),
      price: Number(row.price),
      prep_minutes: Number(row.prep_minutes),
      rating: Number(row.rating),
    };
  }

  private mapOrder(row: Record<string, unknown>): Order {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      items: parseJsonArray<OrderItemSnapshot>(row.items, []),
      delivery_address: String(row.delivery_address),
      subtotal: Number(row.subtotal),
      coupon_code: row.coupon_code ? String(row.coupon_code) : null,
      coupon_discount: Number(row.coupon_discount ?? 0),
      delivery_fee: Number(row.delivery_fee),
      tax: Number(row.tax),
      total_amount: Number(row.total_amount),
      payment_method: (row.payment_method ? String(row.payment_method) : 'UPI') as PaymentMethod,
      payment_status: (row.payment_status ? String(row.payment_status) : 'PAID') as PaymentStatus,
      payment_label: row.payment_label ? String(row.payment_label) : 'UPI',
      eta_minutes: Number(row.eta_minutes),
      status: String(row.status) as OrderStatus,
      placed_at: String(row.placed_at),
      cancelled_at: row.cancelled_at ? String(row.cancelled_at) : null,
    };
  }

  async getCounts() {
    const r = (this.db.prepare('SELECT COUNT(*) AS c FROM restaurants').get() as { c: number }).c;
    const d = (this.db.prepare('SELECT COUNT(*) AS c FROM dishes').get() as { c: number }).c;
    const u = (this.db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
    const o = (this.db.prepare('SELECT COUNT(*) AS c FROM orders').get() as { c: number }).c;
    return { restaurants: r, dishes: d, users: u, orders: o };
  }

  async createUser(input: CreateUserInput): Promise<User> {
    const id = `usr_${crypto.randomUUID()}`;
    const city = normalizeCityName(input.city);
    const coords = getCityCoords(city);
    const createdAt = new Date().toISOString();
    const allergens = normalizeAllergenList(input.allergens);
    const walletBalance = input.wallet_balance ?? DEFAULT_WALLET_BALANCE;
    this.db
      .prepare(
        `INSERT INTO users (id, name, email, phone, password_hash, city, address, lat, lng, diet, allergens, default_budget, wallet_balance, is_eval, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        input.email.trim().toLowerCase(),
        input.phone ? input.phone.trim() : null,
        input.password_hash,
        city,
        input.address.trim() || `${city} City Center`,
        coords.lat,
        coords.lng,
        normalizeDiet(input.diet),
        JSON.stringify(allergens),
        Math.max(0, Math.round(input.default_budget || 1000)),
        Math.max(0, Math.round(walletBalance)),
        input.is_eval ? 1 : 0,
        createdAt
      );
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;
    return this.mapUser(row);
  }

  async findUserByEmail(email: string): Promise<User | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async findUserByEmailOrName(identifier: string): Promise<User | null> {
    const trimmed = identifier.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ? OR LOWER(name) = ? LIMIT 1')
      .get(trimmed, trimmed) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async findUserByPhone(phone: string): Promise<User | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE phone = ? LIMIT 1')
      .get(phone.trim()) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async findUserById(id: string): Promise<User | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapUser(row) : null;
  }

  async updateUser(id: string, patch: UpdateUserInput): Promise<User | null> {
    const existing = await this.findUserById(id);
    if (!existing) return null;
    const nextCity = patch.city ? normalizeCityName(patch.city) : existing.city;
    const coords = patch.city ? getCityCoords(nextCity) : { lat: existing.lat, lng: existing.lng };
    this.db
      .prepare(
        `UPDATE users SET name=?, phone=?, city=?, address=?, lat=?, lng=?, diet=?, allergens=?, default_budget=? WHERE id=?`
      )
      .run(
        patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
        patch.phone !== undefined ? (patch.phone ? patch.phone.trim() : null) : existing.phone,
        nextCity,
        patch.address !== undefined ? patch.address.trim() || existing.address : existing.address,
        coords.lat,
        coords.lng,
        patch.diet !== undefined ? normalizeDiet(patch.diet) : existing.diet,
        JSON.stringify(
          patch.allergens !== undefined
            ? normalizeAllergenList(patch.allergens)
            : existing.allergens
        ),
        patch.default_budget !== undefined
          ? Math.max(0, Math.round(patch.default_budget))
          : existing.default_budget,
        id
      );
    return this.findUserById(id);
  }

  async createAuthToken(tokenHash: string, userId: string): Promise<void> {
    this.db
      .prepare('INSERT INTO auth_tokens (token_hash, user_id, created_at) VALUES (?, ?, ?)')
      .run(tokenHash, userId, new Date().toISOString());
  }

  async findUserByTokenHash(tokenHash: string): Promise<User | null> {
    const row = this.db
      .prepare(
        'SELECT u.* FROM auth_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?'
      )
      .get(tokenHash) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row) : null;
  }

  async deleteAuthToken(tokenHash: string): Promise<void> {
    this.db.prepare('DELETE FROM auth_tokens WHERE token_hash = ?').run(tokenHash);
  }

  async createOtpCode(phone: string, codeHash: string, expiresAt: string): Promise<void> {
    const id = `otp_${crypto.randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO otp_codes (id, phone, code_hash, expires_at, used_at, attempts, created_at)
         VALUES (?, ?, ?, ?, NULL, 0, ?)`
      )
      .run(id, phone, codeHash, expiresAt, new Date().toISOString());
  }

  async verifyAndConsumeOtp(phone: string, codeHash: string, nowIso: string): Promise<VerifyOtpResult> {
    const tx = this.db.transaction((): VerifyOtpResult => {
      const row = this.db
        .prepare(
          'SELECT * FROM otp_codes WHERE phone = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1'
        )
        .get(phone) as Record<string, unknown> | undefined;
      if (!row) return { ok: false, code: 'OTP_NOT_FOUND' };
      if (Number(row.attempts) >= OTP_MAX_ATTEMPTS) return { ok: false, code: 'OTP_MAX_ATTEMPTS' };
      if (Date.parse(String(row.expires_at)) <= Date.parse(nowIso)) {
        return { ok: false, code: 'OTP_EXPIRED' };
      }
      if (!timingSafeHexEqual(String(row.code_hash), codeHash)) {
        this.db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
        return { ok: false, code: 'OTP_INVALID' };
      }
      this.db.prepare('UPDATE otp_codes SET used_at = ? WHERE id = ?').run(nowIso, row.id);
      return { ok: true };
    });
    return tx();
  }

  async listAddresses(userId: string): Promise<UserAddress[]> {
    const rows = this.db
      .prepare('SELECT * FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapAddress(r));
  }

  async getAddressById(id: string, userId: string): Promise<UserAddress | null> {
    const row = this.db
      .prepare('SELECT * FROM user_addresses WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? this.mapAddress(row) : null;
  }

  async createAddress(input: CreateAddressInput): Promise<UserAddress> {
    const tx = this.db.transaction(() => {
      const cnt = (
        this.db.prepare('SELECT COUNT(*) AS c FROM user_addresses WHERE user_id = ?').get(input.user_id) as {
          c: number;
        }
      ).c;
      const shouldDefault = Boolean(input.is_default) || cnt === 0;
      if (shouldDefault) {
        this.db.prepare('UPDATE user_addresses SET is_default = 0 WHERE user_id = ?').run(input.user_id);
      }
      const id = `addr_${crypto.randomUUID().slice(0, 12)}`;
      const city = normalizeCityName(input.city);
      const createdAt = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO user_addresses (id, user_id, label, recipient_name, phone, address_line, landmark, city, pincode, is_default, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.user_id,
          input.label.trim() || 'Home',
          input.recipient_name.trim(),
          input.phone.trim(),
          input.address_line.trim(),
          input.landmark?.trim() || null,
          city,
          input.pincode?.trim() || null,
          shouldDefault ? 1 : 0,
          createdAt
        );
      const row = this.db.prepare('SELECT * FROM user_addresses WHERE id = ?').get(id) as Record<
        string,
        unknown
      >;
      const created = this.mapAddress(row);
      if (shouldDefault) {
        const coords = getCityCoords(city);
        this.db
          .prepare('UPDATE users SET city=?, address=?, lat=?, lng=? WHERE id=?')
          .run(city, formatFullAddress(created), coords.lat, coords.lng, input.user_id);
      }
      return created;
    });
    return tx();
  }

  async updateAddress(
    id: string,
    userId: string,
    patch: UpdateAddressInput
  ): Promise<UserAddress | null> {
    const tx = this.db.transaction(() => {
      const row = this.db
        .prepare('SELECT * FROM user_addresses WHERE id = ? AND user_id = ?')
        .get(id, userId) as Record<string, unknown> | undefined;
      if (!row) return null;
      const existing = this.mapAddress(row);
      const nextDefault =
        patch.is_default !== undefined ? Boolean(patch.is_default) : existing.is_default;
      if (nextDefault) {
        this.db.prepare('UPDATE user_addresses SET is_default = 0 WHERE user_id = ?').run(userId);
      }
      const nextCity = patch.city ? normalizeCityName(patch.city) : existing.city;
      this.db
        .prepare(
          `UPDATE user_addresses SET label=?, recipient_name=?, phone=?, address_line=?, landmark=?, city=?, pincode=?, is_default=?
           WHERE id=? AND user_id=?`
        )
        .run(
          patch.label !== undefined ? patch.label.trim() || existing.label : existing.label,
          patch.recipient_name !== undefined
            ? patch.recipient_name.trim() || existing.recipient_name
            : existing.recipient_name,
          patch.phone !== undefined ? patch.phone.trim() : existing.phone,
          patch.address_line !== undefined
            ? patch.address_line.trim() || existing.address_line
            : existing.address_line,
          patch.landmark !== undefined ? patch.landmark?.trim() || null : existing.landmark,
          nextCity,
          patch.pincode !== undefined ? patch.pincode?.trim() || null : existing.pincode,
          nextDefault ? 1 : 0,
          id,
          userId
        );
      const updRow = this.db.prepare('SELECT * FROM user_addresses WHERE id = ?').get(id) as Record<
        string,
        unknown
      >;
      const updated = this.mapAddress(updRow);
      if (nextDefault) {
        const coords = getCityCoords(updated.city);
        this.db
          .prepare('UPDATE users SET city=?, address=?, lat=?, lng=? WHERE id=?')
          .run(updated.city, formatFullAddress(updated), coords.lat, coords.lng, userId);
      }
      return updated;
    });
    return tx();
  }

  async deleteAddress(id: string, userId: string): Promise<boolean> {
    const tx = this.db.transaction(() => {
      const row = this.db
        .prepare('SELECT is_default FROM user_addresses WHERE id = ? AND user_id = ?')
        .get(id, userId) as { is_default: number } | undefined;
      if (!row) return false;
      this.db.prepare('DELETE FROM user_addresses WHERE id = ? AND user_id = ?').run(id, userId);
      if (row.is_default) {
        const nextRow = this.db
          .prepare('SELECT * FROM user_addresses WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
          .get(userId) as Record<string, unknown> | undefined;
        if (nextRow) {
          const next = this.mapAddress(nextRow);
          this.db.prepare('UPDATE user_addresses SET is_default = 1 WHERE id = ?').run(next.id);
          const coords = getCityCoords(next.city);
          this.db
            .prepare('UPDATE users SET city=?, address=?, lat=?, lng=? WHERE id=?')
            .run(next.city, formatFullAddress(next), coords.lat, coords.lng, userId);
        }
      }
      return true;
    });
    return tx();
  }

  async listWalletTransactions(userId: string): Promise<WalletTransaction[]> {
    const rows = this.db
      .prepare('SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapWalletTx(r));
  }

  async creditWallet(
    userId: string,
    amount: number,
    description: string,
    orderId: string | null = null,
    paymentRef: string | null = null
  ): Promise<{ wallet_balance: number; transaction: WalletTransaction; already_credited?: boolean } | null> {
    const safeAmt = Math.max(1, Math.round(amount));
    const tx = this.db.transaction(() => {
      if (paymentRef) {
        const existing = this.db
          .prepare('SELECT * FROM wallet_transactions WHERE payment_ref = ?')
          .get(paymentRef) as Record<string, unknown> | undefined;
        if (existing) {
          const uRow = this.db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId) as {
            wallet_balance: number;
          } | undefined;
          return {
            wallet_balance: Number(uRow?.wallet_balance ?? 0),
            transaction: this.mapWalletTx(existing),
            already_credited: true,
          };
        }
      }
      const upd = this.db
        .prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?')
        .run(safeAmt, userId);
      if (upd.changes === 0) return null;
      const uRow = this.db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId) as {
        wallet_balance: number;
      };
      const txId = `wtx_${crypto.randomUUID().slice(0, 12)}`;
      const createdAt = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO wallet_transactions (id, user_id, type, amount, description, order_id, payment_ref, created_at)
           VALUES (?, ?, 'CREDIT', ?, ?, ?, ?, ?)`
        )
        .run(txId, userId, safeAmt, description, orderId, paymentRef, createdAt);
      const txRow = this.db.prepare('SELECT * FROM wallet_transactions WHERE id = ?').get(txId) as Record<
        string,
        unknown
      >;
      return {
        wallet_balance: Number(uRow.wallet_balance),
        transaction: this.mapWalletTx(txRow),
      };
    });
    return tx();
  }

  private mapPaymentRecord(row: Record<string, unknown>): PaymentRecord {
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      purpose: String(row.purpose) as PaymentRecord['purpose'],
      provider: String(row.provider) as PaymentRecord['provider'],
      gateway_order_id: String(row.gateway_order_id),
      gateway_payment_id: row.gateway_payment_id ? String(row.gateway_payment_id) : null,
      method: row.method ? String(row.method) : null,
      amount_inr: Number(row.amount_inr),
      status: String(row.status) as PaymentRecord['status'],
      cart_hash: row.cart_hash ? String(row.cart_hash) : null,
      metadata_json: row.metadata_json ? String(row.metadata_json) : null,
      created_at: String(row.created_at),
      verified_at: row.verified_at ? String(row.verified_at) : null,
    };
  }

  async createPaymentRecord(
    input: Omit<PaymentRecord, 'gateway_payment_id' | 'verified_at' | 'status'>
  ): Promise<PaymentRecord> {
    this.db
      .prepare(
        `INSERT INTO payment_records (id, user_id, purpose, provider, gateway_order_id, method, amount_inr, status, cart_hash, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'CREATED', ?, ?, ?)`
      )
      .run(
        input.id,
        input.user_id,
        input.purpose,
        input.provider,
        input.gateway_order_id,
        input.method,
        Math.round(input.amount_inr),
        input.cart_hash,
        input.metadata_json,
        input.created_at
      );
    const row = this.db.prepare('SELECT * FROM payment_records WHERE id = ?').get(input.id) as Record<
      string,
      unknown
    >;
    return this.mapPaymentRecord(row);
  }

  async getPaymentRecordById(id: string, userId: string): Promise<PaymentRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM payment_records WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? this.mapPaymentRecord(row) : null;
  }

  async getPaymentRecordByGatewayOrderId(
    gatewayOrderId: string,
    userId: string
  ): Promise<PaymentRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM payment_records WHERE gateway_order_id = ? AND user_id = ? LIMIT 1')
      .get(gatewayOrderId, userId) as Record<string, unknown> | undefined;
    return row ? this.mapPaymentRecord(row) : null;
  }

  async markPaymentRecordVerified(
    id: string,
    userId: string,
    patch: { gateway_payment_id: string; method: string; metadata_json?: string | null; verified_at: string }
  ): Promise<PaymentRecord | null> {
    this.db
      .prepare(
        `UPDATE payment_records
         SET status = CASE WHEN status = 'CONSUMED' THEN 'CONSUMED' ELSE 'VERIFIED' END,
             gateway_payment_id = COALESCE(gateway_payment_id, ?),
             method = ?,
             metadata_json = COALESCE(?, metadata_json),
             verified_at = COALESCE(verified_at, ?)
         WHERE id = ? AND user_id = ?`
      )
      .run(patch.gateway_payment_id, patch.method, patch.metadata_json ?? null, patch.verified_at, id, userId);
    return this.getPaymentRecordById(id, userId);
  }

  async markPaymentRecordFailed(id: string, userId: string, reason: string): Promise<void> {
    this.db
      .prepare(
        `UPDATE payment_records SET status = 'FAILED', metadata_json = ? WHERE id = ? AND user_id = ? AND status = 'CREATED'`
      )
      .run(JSON.stringify({ reason: reason.slice(0, 200) }), id, userId);
  }

  async consumeVerifiedPaymentRecord(id: string, userId: string): Promise<boolean> {
    const info = this.db
      .prepare(`UPDATE payment_records SET status = 'CONSUMED' WHERE id = ? AND user_id = ? AND status = 'VERIFIED'`)
      .run(id, userId);
    return info.changes > 0;
  }

  async listSavedCards(userId: string): Promise<SavedCard[]> {
    const rows = this.db
      .prepare('SELECT * FROM saved_cards WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapCard(r));
  }

  async getSavedCardById(id: string, userId: string): Promise<SavedCard | null> {
    const row = this.db
      .prepare('SELECT * FROM saved_cards WHERE id = ? AND user_id = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    return row ? this.mapCard(row) : null;
  }

  async createSavedCard(input: CreateCardInput): Promise<SavedCard> {
    const id = `card_${crypto.randomUUID().slice(0, 12)}`;
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO saved_cards (id, user_id, card_brand, last4, exp_month, exp_year, holder_name, nickname, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.user_id,
        input.card_brand.trim(),
        input.last4.trim(),
        input.exp_month,
        input.exp_year,
        input.holder_name.trim(),
        input.nickname?.trim() || null,
        createdAt
      );
    const row = this.db.prepare('SELECT * FROM saved_cards WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;
    return this.mapCard(row);
  }

  async deleteSavedCard(id: string, userId: string): Promise<boolean> {
    const res = this.db
      .prepare('DELETE FROM saved_cards WHERE id = ? AND user_id = ?')
      .run(id, userId);
    return res.changes > 0;
  }

  async listRestaurants(): Promise<Restaurant[]> {
    const rows = this.db.prepare('SELECT * FROM restaurants ORDER BY id ASC').all() as Array<
      Record<string, unknown>
    >;
    return rows.map((r) => this.mapRestaurant(r));
  }

  async getRestaurantById(id: string): Promise<Restaurant | null> {
    const row = this.db
      .prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)')
      .get(id.trim()) as Record<string, unknown> | undefined;
    return row ? this.mapRestaurant(row) : null;
  }

  async listDishesByRestaurant(restaurantId: string): Promise<Dish[]> {
    const rows = this.db
      .prepare('SELECT * FROM dishes WHERE UPPER(restaurant_id) = UPPER(?) ORDER BY id ASC')
      .all(restaurantId.trim()) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapDish(r));
  }

  async listAllDishes(): Promise<Dish[]> {
    const rows = this.db.prepare('SELECT * FROM dishes ORDER BY id ASC').all() as Array<
      Record<string, unknown>
    >;
    return rows.map((r) => this.mapDish(r));
  }

  async getDishById(id: string): Promise<Dish | null> {
    const row = this.db
      .prepare('SELECT * FROM dishes WHERE UPPER(id) = UPPER(?)')
      .get(id.trim()) as Record<string, unknown> | undefined;
    return row ? this.mapDish(row) : null;
  }

  async getDishWithRestaurant(
    id: string
  ): Promise<{ dish: Dish; restaurant: Restaurant } | null> {
    const row = this.db
      .prepare(
        `SELECT
          d.id AS d_id, d.restaurant_id AS d_restaurant_id, d.name AS d_name,
          d.veg_type AS d_veg_type, d.jain_friendly AS d_jain_friendly,
          d.spice_level AS d_spice_level, d.allergens AS d_allergens,
          d.price AS d_price, d.prep_minutes AS d_prep_minutes, d.rating AS d_rating,
          r.id AS r_id, r.name AS r_name, r.city AS r_city, r.cuisine AS r_cuisine,
          r.description AS r_description, r.lat AS r_lat, r.lng AS r_lng,
          r.rating AS r_rating, r.open_hours AS r_open_hours, r.is_open AS r_is_open,
          r.price_band AS r_price_band
         FROM dishes d
         INNER JOIN restaurants r ON r.id = d.restaurant_id
         WHERE UPPER(d.id) = UPPER(?)
         LIMIT 1`
      )
      .get(id.trim()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      dish: this.mapDish({
        id: row.d_id,
        restaurant_id: row.d_restaurant_id,
        name: row.d_name,
        veg_type: row.d_veg_type,
        jain_friendly: row.d_jain_friendly,
        spice_level: row.d_spice_level,
        allergens: row.d_allergens,
        price: row.d_price,
        prep_minutes: row.d_prep_minutes,
        rating: row.d_rating,
      }),
      restaurant: this.mapRestaurant({
        id: row.r_id,
        name: row.r_name,
        city: row.r_city,
        cuisine: row.r_cuisine,
        description: row.r_description,
        lat: row.r_lat,
        lng: row.r_lng,
        rating: row.r_rating,
        open_hours: row.r_open_hours,
        is_open: row.r_is_open,
        price_band: row.r_price_band,
      }),
    };
  }

  async countRestaurants(): Promise<number> {
    return (this.db.prepare('SELECT COUNT(*) AS c FROM restaurants').get() as { c: number }).c;
  }

  async seedCatalog(restaurants: Restaurant[], dishes: Dish[]): Promise<void> {
    const rCount = await this.countRestaurants();
    if (rCount >= restaurants.length) return;

    const insR = this.db.prepare(
      `INSERT OR IGNORE INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insD = this.db.prepare(
      `INSERT OR IGNORE INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const tx = this.db.transaction(() => {
      for (const r of restaurants) {
        insR.run(
          r.id,
          r.name,
          r.city,
          r.cuisine,
          r.description,
          r.lat,
          r.lng,
          r.rating,
          r.open_hours,
          r.is_open ? 1 : 0,
          r.price_band
        );
      }
      for (const d of dishes) {
        insD.run(
          d.id,
          d.restaurant_id,
          d.name,
          d.veg_type,
          d.jain_friendly ? 1 : 0,
          d.spice_level,
          JSON.stringify(d.allergens ?? []),
          d.price,
          d.prep_minutes,
          d.rating
        );
      }
    });
    tx();
  }

  async getCartItems(userId: string): Promise<CartItemRow[]> {
    const rows = this.db
      .prepare('SELECT * FROM cart_items WHERE user_id = ? ORDER BY dish_id ASC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      user_id: String(r.user_id),
      dish_id: String(r.dish_id),
      quantity: Number(r.quantity),
      updated_at: String(r.updated_at),
    }));
  }

  async getCartItemsJoined(userId: string): Promise<JoinedCartItem[]> {
    const rows = this.db
      .prepare(
        `SELECT
          c.user_id AS c_user_id, c.dish_id AS c_dish_id, c.quantity AS c_quantity, c.updated_at AS c_updated_at,
          d.id AS d_id, d.restaurant_id AS d_restaurant_id, d.name AS d_name,
          d.veg_type AS d_veg_type, d.jain_friendly AS d_jain_friendly,
          d.spice_level AS d_spice_level, d.allergens AS d_allergens,
          d.price AS d_price, d.prep_minutes AS d_prep_minutes, d.rating AS d_rating,
          r.id AS r_id, r.name AS r_name, r.city AS r_city, r.cuisine AS r_cuisine,
          r.description AS r_description, r.lat AS r_lat, r.lng AS r_lng,
          r.rating AS r_rating, r.open_hours AS r_open_hours, r.is_open AS r_is_open,
          r.price_band AS r_price_band
         FROM cart_items c
         INNER JOIN dishes d ON d.id = c.dish_id
         INNER JOIN restaurants r ON r.id = d.restaurant_id
         WHERE c.user_id = ?
         ORDER BY c.dish_id ASC`
      )
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      user_id: String(row.c_user_id),
      dish_id: String(row.c_dish_id),
      quantity: Number(row.c_quantity),
      updated_at: String(row.c_updated_at),
      dish: this.mapDish({
        id: row.d_id,
        restaurant_id: row.d_restaurant_id,
        name: row.d_name,
        veg_type: row.d_veg_type,
        jain_friendly: row.d_jain_friendly,
        spice_level: row.d_spice_level,
        allergens: row.d_allergens,
        price: row.d_price,
        prep_minutes: row.d_prep_minutes,
        rating: row.d_rating,
      }),
      restaurant: this.mapRestaurant({
        id: row.r_id,
        name: row.r_name,
        city: row.r_city,
        cuisine: row.r_cuisine,
        description: row.r_description,
        lat: row.r_lat,
        lng: row.r_lng,
        rating: row.r_rating,
        open_hours: row.r_open_hours,
        is_open: row.r_is_open,
        price_band: row.r_price_band,
      }),
    }));
  }

  async upsertCartItem(
    userId: string,
    dishId: string,
    quantity: number,
    mode: 'add' | 'set'
  ): Promise<void> {
    if (quantity <= 0 && mode === 'set') {
      await this.removeCartItem(userId, dishId);
      return;
    }
    const now = new Date().toISOString();
    if (mode === 'set') {
      this.db
        .prepare(
          `INSERT INTO cart_items (user_id, dish_id, quantity, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, dish_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at`
        )
        .run(userId, dishId, Math.min(50, quantity), now);
    } else {
      this.db
        .prepare(
          `INSERT INTO cart_items (user_id, dish_id, quantity, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, dish_id) DO UPDATE SET quantity = MIN(50, cart_items.quantity + excluded.quantity), updated_at = excluded.updated_at`
        )
        .run(userId, dishId, Math.min(50, quantity), now);
    }
  }

  async removeCartItem(userId: string, dishId: string): Promise<void> {
    this.db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(userId, dishId);
  }

  async clearCart(userId: string): Promise<void> {
    this.db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
  }

  async createConfirmation(input: CreateConfirmationInput): Promise<OrderConfirmation> {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO order_confirmations (id, user_id, cart_hash, coupon_code, total_amount, requires_high_value_confirm, expires_at, used_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`
      )
      .run(
        input.id,
        input.user_id,
        input.cart_hash,
        input.coupon_code,
        input.total_amount,
        input.requires_high_value_confirm ? 1 : 0,
        input.expires_at,
        now
      );
    return { ...input, used_at: null, created_at: now };
  }

  async getConfirmationById(id: string): Promise<OrderConfirmation | null> {
    const row = this.db.prepare('SELECT * FROM order_confirmations WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      user_id: String(row.user_id),
      cart_hash: String(row.cart_hash),
      coupon_code: row.coupon_code ? String(row.coupon_code) : null,
      total_amount: Number(row.total_amount),
      requires_high_value_confirm: Boolean(row.requires_high_value_confirm),
      expires_at: String(row.expires_at),
      used_at: row.used_at ? String(row.used_at) : null,
      created_at: String(row.created_at),
    };
  }

  async consumeConfirmationAndCreateOrder(
    confirmationId: string,
    userId: string,
    usedAt: string,
    orderInput: CreateOrderInput
  ): Promise<ConsumeConfirmationResult> {
    const tx = this.db.transaction((): ConsumeConfirmationResult => {
      const upd = this.db
        .prepare(
          `UPDATE order_confirmations SET used_at = ?
           WHERE id = ? AND user_id = ? AND used_at IS NULL AND expires_at > ?`
        )
        .run(usedAt, confirmationId, userId, usedAt);
      if (upd.changes === 0) return { ok: false, code: 'CONFIRMATION_NOT_CONSUMED' };

      let nextWalletBalance: number | undefined;
      if (orderInput.payment_method === 'WALLET') {
        const debit = this.db
          .prepare(
            `UPDATE users SET wallet_balance = wallet_balance - ?
             WHERE id = ? AND wallet_balance >= ?`
          )
          .run(orderInput.total_amount, userId, orderInput.total_amount);
        if (debit.changes === 0) {
          throw new Error('INSUFFICIENT_WALLET_BALANCE');
        }
        const uRow = this.db.prepare('SELECT wallet_balance FROM users WHERE id = ?').get(userId) as {
          wallet_balance: number;
        };
        nextWalletBalance = Number(uRow.wallet_balance);
        this.db
          .prepare(
            `INSERT INTO wallet_transactions (id, user_id, type, amount, description, order_id, created_at)
             VALUES (?, ?, 'DEBIT', ?, ?, ?, ?)`
          )
          .run(
            `wtx_${crypto.randomUUID().slice(0, 12)}`,
            userId,
            orderInput.total_amount,
            `Order #${orderInput.id.slice(-8)} payment`,
            orderInput.id,
            usedAt
          );
      }

      this.db
        .prepare(
          `INSERT INTO orders (id, user_id, items, delivery_address, subtotal, coupon_code, coupon_discount, delivery_fee, tax, total_amount, payment_method, payment_status, payment_label, eta_minutes, status, placed_at, cancelled_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
        )
        .run(
          orderInput.id,
          orderInput.user_id,
          JSON.stringify(orderInput.items),
          orderInput.delivery_address,
          orderInput.subtotal,
          orderInput.coupon_code,
          orderInput.coupon_discount,
          orderInput.delivery_fee,
          orderInput.tax,
          orderInput.total_amount,
          orderInput.payment_method,
          orderInput.payment_status,
          orderInput.payment_label,
          orderInput.eta_minutes,
          orderInput.status,
          orderInput.placed_at
        );

      this.db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
      const row = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(orderInput.id) as Record<
        string,
        unknown
      >;
      return { ok: true, order: this.mapOrder(row), wallet_balance: nextWalletBalance };
    });

    try {
      return tx();
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_WALLET_BALANCE') {
        return { ok: false, code: 'INSUFFICIENT_WALLET_BALANCE' };
      }
      throw err;
    }
  }

  async listOrders(userId: string): Promise<Order[]> {
    const rows = this.db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY placed_at DESC')
      .all(userId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapOrder(r));
  }

  async getOrderById(orderId: string, userId: string): Promise<Order | null> {
    const row = this.db
      .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
      .get(orderId, userId) as Record<string, unknown> | undefined;
    return row ? this.mapOrder(row) : null;
  }

  async updateOrderStatus(orderId: string, userId: string, status: OrderStatus): Promise<void> {
    this.db
      .prepare('UPDATE orders SET status = ? WHERE id = ? AND user_id = ?')
      .run(status, orderId, userId);
  }

  async cancelOrder(
    orderId: string,
    userId: string,
    cancelledAt: string
  ): Promise<{ order: Order; refunded_amount: number } | null> {
    const tx = this.db.transaction(() => {
      const row = this.db
        .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ? AND cancelled_at IS NULL')
        .get(orderId, userId) as Record<string, unknown> | undefined;
      if (!row) return null;
      const existing = this.mapOrder(row);
      const shouldRefundWallet = existing.payment_status === 'PAID';
      const nextPaymentStatus: PaymentStatus = shouldRefundWallet
        ? 'REFUNDED'
        : existing.payment_status;

      this.db
        .prepare('UPDATE orders SET status = ?, cancelled_at = ?, payment_status = ? WHERE id = ? AND user_id = ?')
        .run('CANCELLED', cancelledAt, nextPaymentStatus, orderId, userId);

      let refundedAmount = 0;
      if (shouldRefundWallet) {
        refundedAmount = existing.total_amount;
        this.db
          .prepare('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?')
          .run(refundedAmount, userId);
        this.db
          .prepare(
            `INSERT INTO wallet_transactions (id, user_id, type, amount, description, order_id, created_at)
             VALUES (?, ?, 'REFUND', ?, ?, ?, ?)`
          )
          .run(
            `wtx_${crypto.randomUUID().slice(0, 12)}`,
            userId,
            refundedAmount,
            `Refund for cancelled order #${orderId.slice(-8)}`,
            orderId,
            cancelledAt
          );
      }

      const updRow = this.db
        .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
        .get(orderId, userId) as Record<string, unknown>;
      return { order: this.mapOrder(updRow), refunded_amount: refundedAmount };
    });
    return tx();
  }
}

// ============================================================================
// JSON File Fallback Repository (if native better-sqlite3 fails to load)
// ============================================================================
interface JsonStore {
  users: User[];
  auth_tokens: Array<{ token_hash: string; user_id: string; created_at: string }>;
  otp_codes: OtpCodeRecord[];
  user_addresses: UserAddress[];
  wallet_transactions: WalletTransaction[];
  payment_records: PaymentRecord[];
  saved_cards: SavedCard[];
  restaurants: Restaurant[];
  dishes: Dish[];
  cart_items: CartItemRow[];
  order_confirmations: OrderConfirmation[];
  orders: Order[];
}

class JsonFileRepository implements Repository {
  readonly backend = 'json' as const;
  private filePath: string;
  private store: JsonStore = {
    users: [],
    auth_tokens: [],
    otp_codes: [],
    user_addresses: [],
    wallet_transactions: [],
    payment_records: [],
    saved_cards: [],
    restaurants: [],
    dishes: [],
    cart_items: [],
    order_confirmations: [],
    orders: [],
  };

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private save() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.store));
  }

  async init(): Promise<void> {
    if (fs.existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<JsonStore>;
        this.store = {
          users: parsed.users ?? [],
          auth_tokens: parsed.auth_tokens ?? [],
          otp_codes: parsed.otp_codes ?? [],
          user_addresses: parsed.user_addresses ?? [],
          wallet_transactions: parsed.wallet_transactions ?? [],
          payment_records: parsed.payment_records ?? [],
          saved_cards: parsed.saved_cards ?? [],
          restaurants: parsed.restaurants ?? [],
          dishes: parsed.dishes ?? [],
          cart_items: parsed.cart_items ?? [],
          order_confirmations: parsed.order_confirmations ?? [],
          orders: parsed.orders ?? [],
        };
      } catch {
        this.save();
      }
    } else {
      this.save();
    }
  }

  async getCounts() {
    return {
      restaurants: this.store.restaurants.length,
      dishes: this.store.dishes.length,
      users: this.store.users.length,
      orders: this.store.orders.length,
    };
  }

  async createUser(input: CreateUserInput): Promise<User> {
    const city = normalizeCityName(input.city);
    const coords = getCityCoords(city);
    const user: User = {
      id: `usr_${crypto.randomUUID()}`,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone ? input.phone.trim() : null,
      password_hash: input.password_hash,
      city,
      address: input.address.trim() || `${city} City Center`,
      lat: coords.lat,
      lng: coords.lng,
      diet: normalizeDiet(input.diet),
      allergens: normalizeAllergenList(input.allergens),
      default_budget: Math.max(0, Math.round(input.default_budget || 1000)),
      wallet_balance: Math.max(0, Math.round(input.wallet_balance ?? DEFAULT_WALLET_BALANCE)),
      is_eval: Boolean(input.is_eval),
      created_at: new Date().toISOString(),
    };
    this.store.users.push(user);
    this.save();
    return user;
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.store.users.find((u) => u.email === email.trim().toLowerCase()) ?? null;
  }

  async findUserByEmailOrName(identifier: string): Promise<User | null> {
    const t = identifier.trim().toLowerCase();
    return this.store.users.find((u) => u.email === t || u.name.toLowerCase() === t) ?? null;
  }

  async findUserByPhone(phone: string): Promise<User | null> {
    return this.store.users.find((u) => u.phone === phone.trim()) ?? null;
  }

  async findUserById(id: string): Promise<User | null> {
    return this.store.users.find((u) => u.id === id) ?? null;
  }

  async updateUser(id: string, patch: UpdateUserInput): Promise<User | null> {
    const idx = this.store.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    const existing = this.store.users[idx];
    const nextCity = patch.city ? normalizeCityName(patch.city) : existing.city;
    const coords = patch.city ? getCityCoords(nextCity) : { lat: existing.lat, lng: existing.lng };
    const updated: User = {
      ...existing,
      name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
      phone: patch.phone !== undefined ? (patch.phone ? patch.phone.trim() : null) : existing.phone,
      city: nextCity,
      address: patch.address !== undefined ? patch.address.trim() || existing.address : existing.address,
      lat: coords.lat,
      lng: coords.lng,
      diet: patch.diet !== undefined ? normalizeDiet(patch.diet) : existing.diet,
      allergens:
        patch.allergens !== undefined ? normalizeAllergenList(patch.allergens) : existing.allergens,
      default_budget:
        patch.default_budget !== undefined
          ? Math.max(0, Math.round(patch.default_budget))
          : existing.default_budget,
    };
    this.store.users[idx] = updated;
    this.save();
    return updated;
  }

  async createAuthToken(tokenHash: string, userId: string): Promise<void> {
    this.store.auth_tokens.push({ token_hash: tokenHash, user_id: userId, created_at: new Date().toISOString() });
    this.save();
  }

  async findUserByTokenHash(tokenHash: string): Promise<User | null> {
    const tok = this.store.auth_tokens.find((t) => t.token_hash === tokenHash);
    if (!tok) return null;
    return this.findUserById(tok.user_id);
  }

  async deleteAuthToken(tokenHash: string): Promise<void> {
    this.store.auth_tokens = this.store.auth_tokens.filter((t) => t.token_hash !== tokenHash);
    this.save();
  }

  async createOtpCode(phone: string, codeHash: string, expiresAt: string): Promise<void> {
    this.store.otp_codes.push({
      id: `otp_${crypto.randomUUID()}`,
      phone,
      code_hash: codeHash,
      expires_at: expiresAt,
      used_at: null,
      attempts: 0,
      created_at: new Date().toISOString(),
    });
    this.save();
  }

  async verifyAndConsumeOtp(phone: string, codeHash: string, nowIso: string): Promise<VerifyOtpResult> {
    const candidates = this.store.otp_codes
      .filter((c) => c.phone === phone && c.used_at === null)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const rec = candidates[0];
    if (!rec) return { ok: false, code: 'OTP_NOT_FOUND' };
    if (rec.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, code: 'OTP_MAX_ATTEMPTS' };
    if (Date.parse(rec.expires_at) <= Date.parse(nowIso)) return { ok: false, code: 'OTP_EXPIRED' };
    if (!timingSafeHexEqual(rec.code_hash, codeHash)) {
      rec.attempts += 1;
      this.save();
      return { ok: false, code: 'OTP_INVALID' };
    }
    rec.used_at = nowIso;
    this.save();
    return { ok: true };
  }

  async listAddresses(userId: string): Promise<UserAddress[]> {
    return this.store.user_addresses
      .filter((a) => a.user_id === userId)
      .sort((a, b) => Number(b.is_default) - Number(a.is_default) || b.created_at.localeCompare(a.created_at));
  }

  async getAddressById(id: string, userId: string): Promise<UserAddress | null> {
    return this.store.user_addresses.find((a) => a.id === id && a.user_id === userId) ?? null;
  }

  async createAddress(input: CreateAddressInput): Promise<UserAddress> {
    const existing = this.store.user_addresses.filter((a) => a.user_id === input.user_id);
    const shouldDefault = Boolean(input.is_default) || existing.length === 0;
    if (shouldDefault) {
      for (const a of existing) a.is_default = false;
    }
    const city = normalizeCityName(input.city);
    const addr: UserAddress = {
      id: `addr_${crypto.randomUUID().slice(0, 12)}`,
      user_id: input.user_id,
      label: input.label.trim() || 'Home',
      recipient_name: input.recipient_name.trim(),
      phone: input.phone.trim(),
      address_line: input.address_line.trim(),
      landmark: input.landmark?.trim() || null,
      city,
      pincode: input.pincode?.trim() || null,
      is_default: shouldDefault,
      created_at: new Date().toISOString(),
    };
    this.store.user_addresses.push(addr);
    if (shouldDefault) {
      const user = this.store.users.find((u) => u.id === input.user_id);
      if (user) {
        const coords = getCityCoords(city);
        user.city = city;
        user.address = formatFullAddress(addr);
        user.lat = coords.lat;
        user.lng = coords.lng;
      }
    }
    this.save();
    return addr;
  }

  async updateAddress(id: string, userId: string, patch: UpdateAddressInput): Promise<UserAddress | null> {
    const addr = this.store.user_addresses.find((a) => a.id === id && a.user_id === userId);
    if (!addr) return null;
    if (patch.is_default) {
      for (const a of this.store.user_addresses) {
        if (a.user_id === userId) a.is_default = false;
      }
    }
    if (patch.label !== undefined) addr.label = patch.label.trim() || addr.label;
    if (patch.recipient_name !== undefined) addr.recipient_name = patch.recipient_name.trim();
    if (patch.phone !== undefined) addr.phone = patch.phone.trim();
    if (patch.address_line !== undefined) addr.address_line = patch.address_line.trim();
    if (patch.landmark !== undefined) addr.landmark = patch.landmark?.trim() || null;
    if (patch.city) addr.city = normalizeCityName(patch.city);
    if (patch.pincode !== undefined) addr.pincode = patch.pincode?.trim() || null;
    if (patch.is_default !== undefined) addr.is_default = Boolean(patch.is_default);
    if (addr.is_default) {
      const user = this.store.users.find((u) => u.id === userId);
      if (user) {
        const coords = getCityCoords(addr.city);
        user.city = addr.city;
        user.address = formatFullAddress(addr);
        user.lat = coords.lat;
        user.lng = coords.lng;
      }
    }
    this.save();
    return addr;
  }

  async deleteAddress(id: string, userId: string): Promise<boolean> {
    const idx = this.store.user_addresses.findIndex((a) => a.id === id && a.user_id === userId);
    if (idx === -1) return false;
    const wasDefault = this.store.user_addresses[idx].is_default;
    this.store.user_addresses.splice(idx, 1);
    if (wasDefault) {
      const next = this.store.user_addresses.find((a) => a.user_id === userId);
      if (next) {
        next.is_default = true;
        const user = this.store.users.find((u) => u.id === userId);
        if (user) {
          const coords = getCityCoords(next.city);
          user.city = next.city;
          user.address = formatFullAddress(next);
          user.lat = coords.lat;
          user.lng = coords.lng;
        }
      }
    }
    this.save();
    return true;
  }

  async listWalletTransactions(userId: string): Promise<WalletTransaction[]> {
    return this.store.wallet_transactions
      .filter((t) => t.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
  }

  async creditWallet(
    userId: string,
    amount: number,
    description: string,
    orderId: string | null = null,
    paymentRef: string | null = null
  ): Promise<{ wallet_balance: number; transaction: WalletTransaction; already_credited?: boolean } | null> {
    const user = this.store.users.find((u) => u.id === userId);
    if (!user) return null;
    if (paymentRef) {
      const existing = this.store.wallet_transactions.find((t) => t.payment_ref === paymentRef);
      if (existing) {
        return {
          wallet_balance: user.wallet_balance ?? 0,
          transaction: existing,
          already_credited: true,
        };
      }
    }
    const safeAmt = Math.max(1, Math.round(amount));
    user.wallet_balance = (user.wallet_balance ?? DEFAULT_WALLET_BALANCE) + safeAmt;
    const transaction: WalletTransaction = {
      id: `wtx_${crypto.randomUUID().slice(0, 12)}`,
      user_id: userId,
      type: 'CREDIT',
      amount: safeAmt,
      description,
      order_id: orderId,
      payment_ref: paymentRef,
      created_at: new Date().toISOString(),
    };
    this.store.wallet_transactions.push(transaction);
    this.save();
    return { wallet_balance: user.wallet_balance, transaction };
  }

  async createPaymentRecord(
    input: Omit<PaymentRecord, 'gateway_payment_id' | 'verified_at' | 'status'>
  ): Promise<PaymentRecord> {
    const rec: PaymentRecord = {
      ...input,
      amount_inr: Math.round(input.amount_inr),
      gateway_payment_id: null,
      status: 'CREATED',
      verified_at: null,
    };
    this.store.payment_records.push(rec);
    this.save();
    return rec;
  }

  async getPaymentRecordById(id: string, userId: string): Promise<PaymentRecord | null> {
    return this.store.payment_records.find((r) => r.id === id && r.user_id === userId) ?? null;
  }

  async getPaymentRecordByGatewayOrderId(
    gatewayOrderId: string,
    userId: string
  ): Promise<PaymentRecord | null> {
    return (
      this.store.payment_records.find(
        (r) => r.gateway_order_id === gatewayOrderId && r.user_id === userId
      ) ?? null
    );
  }

  async markPaymentRecordVerified(
    id: string,
    userId: string,
    patch: { gateway_payment_id: string; method: string; metadata_json?: string | null; verified_at: string }
  ): Promise<PaymentRecord | null> {
    const rec = this.store.payment_records.find((r) => r.id === id && r.user_id === userId);
    if (!rec) return null;
    if (rec.status !== 'CONSUMED') rec.status = 'VERIFIED';
    rec.gateway_payment_id = rec.gateway_payment_id ?? patch.gateway_payment_id;
    rec.method = patch.method;
    if (patch.metadata_json !== undefined) rec.metadata_json = patch.metadata_json;
    rec.verified_at = rec.verified_at ?? patch.verified_at;
    this.save();
    return rec;
  }

  async markPaymentRecordFailed(id: string, userId: string, reason: string): Promise<void> {
    const rec = this.store.payment_records.find(
      (r) => r.id === id && r.user_id === userId && r.status === 'CREATED'
    );
    if (!rec) return;
    rec.status = 'FAILED';
    rec.metadata_json = JSON.stringify({ reason: reason.slice(0, 200) });
    this.save();
  }

  async consumeVerifiedPaymentRecord(id: string, userId: string): Promise<boolean> {
    const rec = this.store.payment_records.find(
      (r) => r.id === id && r.user_id === userId && r.status === 'VERIFIED'
    );
    if (!rec) return false;
    rec.status = 'CONSUMED';
    this.save();
    return true;
  }

  async listSavedCards(userId: string): Promise<SavedCard[]> {
    return this.store.saved_cards
      .filter((c) => c.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async getSavedCardById(id: string, userId: string): Promise<SavedCard | null> {
    return this.store.saved_cards.find((c) => c.id === id && c.user_id === userId) ?? null;
  }

  async createSavedCard(input: CreateCardInput): Promise<SavedCard> {
    const card: SavedCard = {
      id: `card_${crypto.randomUUID().slice(0, 12)}`,
      user_id: input.user_id,
      card_brand: input.card_brand.trim(),
      last4: input.last4.trim(),
      exp_month: input.exp_month,
      exp_year: input.exp_year,
      holder_name: input.holder_name.trim(),
      nickname: input.nickname?.trim() || null,
      created_at: new Date().toISOString(),
    };
    this.store.saved_cards.push(card);
    this.save();
    return card;
  }

  async deleteSavedCard(id: string, userId: string): Promise<boolean> {
    const before = this.store.saved_cards.length;
    this.store.saved_cards = this.store.saved_cards.filter((c) => !(c.id === id && c.user_id === userId));
    this.save();
    return this.store.saved_cards.length < before;
  }

  async listRestaurants(): Promise<Restaurant[]> {
    return this.store.restaurants;
  }

  async getRestaurantById(id: string): Promise<Restaurant | null> {
    const upper = id.trim().toUpperCase();
    return this.store.restaurants.find((r) => r.id.toUpperCase() === upper) ?? null;
  }

  async listDishesByRestaurant(restaurantId: string): Promise<Dish[]> {
    const upper = restaurantId.trim().toUpperCase();
    return this.store.dishes.filter((d) => d.restaurant_id.toUpperCase() === upper);
  }

  async listAllDishes(): Promise<Dish[]> {
    return this.store.dishes;
  }

  async getDishById(id: string): Promise<Dish | null> {
    const upper = id.trim().toUpperCase();
    return this.store.dishes.find((d) => d.id.toUpperCase() === upper) ?? null;
  }

  async getDishWithRestaurant(
    id: string
  ): Promise<{ dish: Dish; restaurant: Restaurant } | null> {
    const dish = await this.getDishById(id);
    if (!dish) return null;
    const restaurant = this.store.restaurants.find((r) => r.id === dish.restaurant_id) ?? null;
    if (!restaurant) return null;
    return { dish, restaurant };
  }

  async countRestaurants(): Promise<number> {
    return this.store.restaurants.length;
  }

  async seedCatalog(restaurants: Restaurant[], dishes: Dish[]): Promise<void> {
    if (this.store.restaurants.length >= restaurants.length) {
      return;
    }
    this.store.restaurants = restaurants;
    this.store.dishes = dishes;
    this.save();
  }

  async getCartItems(userId: string): Promise<CartItemRow[]> {
    return this.store.cart_items
      .filter((c) => c.user_id === userId)
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id));
  }

  async getCartItemsJoined(userId: string): Promise<JoinedCartItem[]> {
    const rows = await this.getCartItems(userId);
    const out: JoinedCartItem[] = [];
    for (const row of rows) {
      const dish = this.store.dishes.find((d) => d.id === row.dish_id);
      if (!dish) continue;
      const restaurant = this.store.restaurants.find((r) => r.id === dish.restaurant_id);
      if (!restaurant) continue;
      out.push({ ...row, dish, restaurant });
    }
    return out;
  }

  async upsertCartItem(userId: string, dishId: string, quantity: number, mode: 'add' | 'set'): Promise<void> {
    const idx = this.store.cart_items.findIndex((c) => c.user_id === userId && c.dish_id === dishId);
    if (quantity <= 0 && mode === 'set') {
      if (idx !== -1) this.store.cart_items.splice(idx, 1);
      this.save();
      return;
    }
    const now = new Date().toISOString();
    if (idx === -1) {
      this.store.cart_items.push({ user_id: userId, dish_id: dishId, quantity: Math.min(50, quantity), updated_at: now });
    } else {
      const nextQty = mode === 'set' ? quantity : this.store.cart_items[idx].quantity + quantity;
      this.store.cart_items[idx] = { user_id: userId, dish_id: dishId, quantity: Math.min(50, nextQty), updated_at: now };
    }
    this.save();
  }

  async removeCartItem(userId: string, dishId: string): Promise<void> {
    this.store.cart_items = this.store.cart_items.filter((c) => !(c.user_id === userId && c.dish_id === dishId));
    this.save();
  }

  async clearCart(userId: string): Promise<void> {
    this.store.cart_items = this.store.cart_items.filter((c) => c.user_id !== userId);
    this.save();
  }

  async createConfirmation(input: CreateConfirmationInput): Promise<OrderConfirmation> {
    const conf: OrderConfirmation = { ...input, used_at: null, created_at: new Date().toISOString() };
    this.store.order_confirmations.push(conf);
    this.save();
    return conf;
  }

  async getConfirmationById(id: string): Promise<OrderConfirmation | null> {
    return this.store.order_confirmations.find((c) => c.id === id) ?? null;
  }

  async consumeConfirmationAndCreateOrder(
    confirmationId: string,
    userId: string,
    usedAt: string,
    orderInput: CreateOrderInput
  ): Promise<ConsumeConfirmationResult> {
    const conf = this.store.order_confirmations.find(
      (c) => c.id === confirmationId && c.user_id === userId && c.used_at === null && c.expires_at > usedAt
    );
    if (!conf) return { ok: false, code: 'CONFIRMATION_NOT_CONSUMED' };

    let nextWalletBalance: number | undefined;
    if (orderInput.payment_method === 'WALLET') {
      const user = this.store.users.find((u) => u.id === userId);
      if (!user || user.wallet_balance < orderInput.total_amount) {
        return { ok: false, code: 'INSUFFICIENT_WALLET_BALANCE' };
      }
      user.wallet_balance -= orderInput.total_amount;
      nextWalletBalance = user.wallet_balance;
      this.store.wallet_transactions.push({
        id: `wtx_${crypto.randomUUID().slice(0, 12)}`,
        user_id: userId,
        type: 'DEBIT',
        amount: orderInput.total_amount,
        description: `Order #${orderInput.id.slice(-8)} payment`,
        order_id: orderInput.id,
        created_at: usedAt,
      });
    }

    conf.used_at = usedAt;
    const order: Order = { ...orderInput, cancelled_at: null };
    this.store.orders.push(order);
    this.store.cart_items = this.store.cart_items.filter((c) => c.user_id !== userId);
    this.save();
    return { ok: true, order, wallet_balance: nextWalletBalance };
  }

  async listOrders(userId: string): Promise<Order[]> {
    return this.store.orders
      .filter((o) => o.user_id === userId)
      .sort((a, b) => b.placed_at.localeCompare(a.placed_at));
  }

  async getOrderById(orderId: string, userId: string): Promise<Order | null> {
    return this.store.orders.find((o) => o.id === orderId && o.user_id === userId) ?? null;
  }

  async updateOrderStatus(orderId: string, userId: string, status: OrderStatus): Promise<void> {
    const order = this.store.orders.find((o) => o.id === orderId && o.user_id === userId);
    if (order) {
      order.status = status;
      this.save();
    }
  }

  async cancelOrder(
    orderId: string,
    userId: string,
    cancelledAt: string
  ): Promise<{ order: Order; refunded_amount: number } | null> {
    const order = this.store.orders.find((o) => o.id === orderId && o.user_id === userId && !o.cancelled_at);
    if (!order) return null;
    let refundedAmount = 0;
    if (order.payment_status === 'PAID') {
      refundedAmount = order.total_amount;
      order.payment_status = 'REFUNDED';
      const user = this.store.users.find((u) => u.id === userId);
      if (user) user.wallet_balance += refundedAmount;
      this.store.wallet_transactions.push({
        id: `wtx_${crypto.randomUUID().slice(0, 12)}`,
        user_id: userId,
        type: 'REFUND',
        amount: refundedAmount,
        description: `Refund for cancelled order #${orderId.slice(-8)}`,
        order_id: orderId,
        created_at: cancelledAt,
      });
    }
    order.status = 'CANCELLED';
    order.cancelled_at = cancelledAt;
    this.save();
    return { order, refunded_amount: refundedAmount };
  }
}

async function createLocalFallbackRepository(): Promise<Repository> {
  const dataDir = path.resolve(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  try {
    const mod = await import('better-sqlite3');
    const DatabaseCtor = mod.default;
    const db = new DatabaseCtor(path.join(dataDir, 'twiggy.db'));
    const repo = new SqliteRepository(db);
    await repo.init();
    return repo;
  } catch {
    const repo = new JsonFileRepository(path.join(dataDir, 'twiggy.json'));
    await repo.init();
    return repo;
  }
}

async function seedRepoDefaults(repo: Repository): Promise<void> {
  // Fast-path: skip reading/parsing dataset/*.json entirely when catalog is already seeded
  const existingRestCount = await repo.countRestaurants();
  if (existingRestCount < 120) {
    const { restaurants, dishes } = loadDataset();
    await repo.seedCatalog(restaurants, dishes);
  }

  // Seed demo account on startup if missing
  let demo = await repo.findUserByEmail('demo@twiggy.app');
  if (!demo) {
    try {
      demo = await repo.createUser({
        name: 'Demo User',
        email: 'demo@twiggy.app',
        phone: '9876543210',
        password_hash: hashPassword('Demo@1234'),
        city: 'Bengaluru',
        address: 'Indiranagar, Bengaluru',
        diet: 'veg',
        allergens: ['peanut'],
        default_budget: 500,
        wallet_balance: 0,
        is_eval: false,
      });
    } catch (err) {
      // Another cold-start instance may have created demo@twiggy.app concurrently
      demo = await repo.findUserByEmail('demo@twiggy.app');
      if (!demo) throw err;
    }
    await repo.creditWallet(
      demo.id,
      DEMO_WALLET_BALANCE,
      'Demo account starting balance',
      null,
      'seed_demo_wallet_v1'
    );
  }

  // Ensure demo account has 1 saved default address ("Home · Indiranagar, Bengaluru")
  const existingAddrs = await repo.listAddresses(demo.id);
  if (existingAddrs.length === 0) {
    await repo.createAddress({
      user_id: demo.id,
      label: 'Home',
      recipient_name: demo.name || 'Demo User',
      phone: demo.phone || '9876543210',
      address_line: '100 Feet Road, Indiranagar',
      landmark: 'Near Metro Station',
      city: 'Bengaluru',
      pincode: '560038',
      is_default: true,
    });
  }
}

let cachedRepoPromise: Promise<Repository> | null = null;

export function isRunningOnVercel(): boolean {
  return Boolean(process.env.VERCEL);
}

export async function initRepository(): Promise<Repository> {
  if (cachedRepoPromise) {
    return cachedRepoPromise;
  }

  const startupPromise = (async (): Promise<Repository> => {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    const onVercel = isRunningOnVercel();

    if (onVercel && !databaseUrl) {
      throw new MissingDatabaseUrlError();
    }

    let repo: Repository | null = null;

    if (databaseUrl) {
      const pgRepo = new PostgresRepository(databaseUrl);
      try {
        await pgRepo.init();
        await seedRepoDefaults(pgRepo);
        repo = pgRepo;
      } catch (err) {
        await pgRepo.close();
        if (onVercel) {
          throw err;
        }
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(
          `[Twiggy Genie] Postgres unavailable (${msg}); falling back to local database.`
        );
      }
    }

    if (!repo) {
      repo = await createLocalFallbackRepository();
      await seedRepoDefaults(repo);
    }

    return repo;
  })();

  cachedRepoPromise = startupPromise.catch((err) => {
    // Allow subsequent requests to retry after a transient cold-start failure
    cachedRepoPromise = null;
    throw err;
  });

  return cachedRepoPromise;
}
