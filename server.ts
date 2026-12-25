import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import {
  MissingDatabaseUrlError,
  initRepository,
  isRunningOnVercel,
  type Repository,
} from './server/db.ts';
import {
  type AuthenticatedRequest,
  createRequireAuth,
  extractBearerToken,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  toPublicUser,
  verifyPassword,
} from './server/auth.ts';
import { createMcpHandler } from './server/mcp.ts';
import {
  TOOL_METADATA,
  addToCartTool,
  buildCartSummary,
  cancelOrderTool,
  placeOrderTool,
  previewOrderTool,
  refreshOrderStatus,
  trackOrderTool,
} from './server/tools.ts';
import { clearUserChatSession, createChatHandler } from './server/genie.ts';
import { createTranscribeHandler } from './server/transcribe.ts';
import {
  checkDishSafety,
  computeEtaMinutes,
  detectDishAllergens,
  getCityCoords,
  isDietCompatible,
  normalizeAllergenList,
  normalizeCityName,
  normalizeDiet,
  sanitizeDescription,
} from './server/guardrails.ts';
import { listCouponsForCart } from './server/coupons.ts';
import {
  POPULAR_INDIAN_BANKS,
  createRazorpayRemoteOrder,
  getRazorpayConfig,
  validateMaskedCardMeta,
  validateUpiVpa,
  validateWalletTopupAmount,
  verifyRazorpaySignature,
} from './server/payments.ts';
import type { Order, PaymentMethod } from './server/types.ts';

function readCliFlag(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(`${flag}=`)) return args[i].slice(flag.length + 1);
  }
  return undefined;
}

const cliPort = readCliFlag('--port');
const envPort = process.env.PORT;
const nginxPort = process.env.NGINX_PORT;
const defaultAppPort = process.env.DEFAULT_APP_PORT;
const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = Number(
  cliPort ||
    (!IS_PROD && envPort && nginxPort && envPort === nginxPort && defaultAppPort
      ? defaultAppPort
      : envPort) ||
    3000
);
const HOST = readCliFlag('--host') || process.env.HOST || '0.0.0.0';

const EvalTokenSchema = z.object({
  diet: z.string().optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default('Bengaluru'),
  budget: z.number().nonnegative().optional().default(500),
  name: z.string().max(100).optional(),
  address: z.string().max(240).optional(),
});

const OTP_TTL_MS = 5 * 60 * 1000;

const SignupSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  email: z.string().email('Valid email is required').max(160),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  city: z.string().min(1).max(60).optional(),
  address: z.string().max(240).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().min(50).max(50000).optional(),
});

const LoginSchema = z.object({
  email: z.string().min(1).optional(),
  identifier: z.string().min(1).optional(),
  password: z.string().min(1),
});

const OtpSendSchema = z.object({
  phone: z
    .string()
    .transform((s) => s.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, ''))
    .refine((s) => /^[6-9]\d{9}$/.test(s), 'Enter a valid 10-digit Indian mobile number.'),
});

const OtpVerifySchema = z.object({
  phone: z
    .string()
    .transform((s) => s.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, ''))
    .refine((s) => /^[6-9]\d{9}$/.test(s), 'Enter a valid 10-digit Indian mobile number.'),
  otp: z.string().regex(/^\d{6}$/, 'Enter the 6-digit OTP.'),
  city: z.string().max(60).optional(),
});

const GoogleDemoSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email().max(160),
  city: z.string().max(60).optional(),
});

const GoogleCredentialSchema = z.object({
  credential: z.string().min(20, 'Missing Google credential token.'),
  city: z.string().max(60).optional(),
});

const AddressCreateSchema = z.object({
  label: z.string().min(1, 'Label is required').max(40).default('Home'),
  recipient_name: z.string().min(1, 'Recipient name is required').max(100),
  phone: z
    .string()
    .transform((s) => s.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, ''))
    .refine((s) => /^[6-9]\d{9}$/.test(s), 'Enter a valid 10-digit phone number.'),
  address_line: z.string().min(4, 'Street / flat address is required').max(240),
  landmark: z.string().max(120).optional().nullable(),
  city: z.string().min(1, 'City is required').max(60),
  pincode: z
    .string()
    .optional()
    .nullable()
    .refine((v) => !v || /^\d{6}$/.test(v.trim()), 'Pincode must be 6 digits.'),
  is_default: z.boolean().optional(),
});

const AddressUpdateSchema = AddressCreateSchema.partial();

const WalletTopupSchema = z.object({
  amount: z.number().int().min(50, 'Minimum top-up is ₹50').max(10000, 'Maximum top-up is ₹10,000'),
});

// Strict schema: NEVER accept full card numbers or CVV!
const SavedCardCreateSchema = z
  .object({
    card_brand: z.enum(['Visa', 'Mastercard', 'RuPay', 'Amex', 'Card']),
    last4: z.string().regex(/^\d{4}$/, 'Only last 4 digits are allowed.'),
    exp_month: z.number().int().min(1).max(12),
    exp_year: z.number().int().min(2024).max(2050),
    holder_name: z.string().min(2, 'Cardholder name is required').max(100),
    nickname: z.string().max(40).optional().nullable(),
  })
  .strict();

const UpdateProfileSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  city: z.string().min(1).max(60).optional(),
  address: z.string().min(2).max(240).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().min(50).max(50000).optional(),
});

const AddCartBodySchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int().min(1).max(50).default(1),
  set_quantity: z.boolean().optional(),
  coupon_code: z.string().max(40).optional().nullable(),
  payment_method: z.string().max(20).optional().nullable(),
  address_id: z.string().max(80).optional().nullable(),
});

const PatchCartBodySchema = z.object({
  quantity: z.number().int().min(0).max(50),
  coupon_code: z.string().max(40).optional().nullable(),
  payment_method: z.string().max(20).optional().nullable(),
  address_id: z.string().max(80).optional().nullable(),
});

function setServerTiming(res: Response, dbMs: number) {
  res.setHeader('Server-Timing', `db;dur=${Math.max(0, dbMs).toFixed(1)}`);
}

function parsePaymentMethod(raw: unknown): PaymentMethod | null {
  const upper = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return upper === 'UPI' || upper === 'WALLET' || upper === 'CARD' || upper === 'COD'
    ? upper
    : null;
}

const googleOAuthClients = new Map<string, OAuth2Client>();
function getGoogleOAuthClient(clientId: string): OAuth2Client {
  let client = googleOAuthClients.get(clientId);
  if (!client) {
    client = new OAuth2Client(clientId);
    googleOAuthClients.set(clientId, client);
  }
  return client;
}

function mountApiRoutes(app: express.Router, repo: Repository) {
  const requireAuth = createRequireAuth(repo);

  // --------------------------------------------------------------------------
  // Storefront Read-Only Catalog Routes (always sanitized, optional Bearer safety check)
  // --------------------------------------------------------------------------

  const handleListCuisines = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const t0 = performance.now();
      const rawToken = extractBearerToken(req);
      const cityParam = typeof req.query.city === 'string' ? req.query.city.trim() : '';
      const restaurants = await repo.listRestaurants();
      const filtered = cityParam
        ? restaurants.filter((r) => r.city.toLowerCase() === normalizeCityName(cityParam).toLowerCase())
        : restaurants;
      const counts = new Map<string, number>();
      for (const r of filtered) {
        counts.set(r.cuisine, (counts.get(r.cuisine) ?? 0) + 1);
      }
      const cuisines = Array.from(counts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      setServerTiming(res, performance.now() - t0);
      res.setHeader(
        'Cache-Control',
        rawToken ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=600'
      );
      res.json({ cuisines });
    } catch (err) {
      next(err);
    }
  };

  app.get('/api/cuisines', handleListCuisines);
  app.get('/api/catalog/cuisines', handleListCuisines);

  const handleListRestaurants = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const t0 = performance.now();
      const rawToken = extractBearerToken(req);
      const authUser = rawToken ? await repo.findUserByTokenHash(hashToken(rawToken)) : null;
      const cityParam =
        typeof req.query.city === 'string' && req.query.city.trim()
          ? normalizeCityName(req.query.city)
          : authUser?.city
            ? normalizeCityName(authUser.city)
            : '';
      const query = typeof req.query.query === 'string' ? req.query.query.trim().toLowerCase() : '';
      const cuisine = typeof req.query.cuisine === 'string' ? req.query.cuisine.trim().toLowerCase() : '';
      const pureVeg = req.query.pure_veg === 'true';
      const jainOnly = req.query.jain === 'true';
      const spicyOnly = req.query.spicy === 'true';
      const openOnly = req.query.open_only === 'true';
      const minRating = Number(req.query.min_rating || 0) || 0;
      const maxPrice = Number(req.query.max_price || 0) || 0;
      const maxEta = Number(req.query.max_eta || 0) || 0;
      const sort = typeof req.query.sort === 'string' ? req.query.sort : 'rating';
      const parsedLimit = Number(req.query.limit);
      const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(120, Math.floor(parsedLimit)) : 24;
      const parsedOffset = Number(req.query.offset);
      const offset = Number.isFinite(parsedOffset) && parsedOffset >= 0 ? Math.floor(parsedOffset) : 0;

      const [restaurants, allDishes] = await Promise.all([
        repo.listRestaurants(),
        repo.listAllDishes(),
      ]);

      const dishesByRest = new Map<string, typeof allDishes>();
      for (const d of allDishes) {
        const arr = dishesByRest.get(d.restaurant_id);
        if (arr) arr.push(d);
        else dishesByRest.set(d.restaurant_id, [d]);
      }

      const results: Array<{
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
      }> = [];
      for (const r of restaurants) {
        if (cityParam && r.city.toLowerCase() !== cityParam.toLowerCase()) continue;
        if (openOnly && !r.is_open) continue;
        if (minRating > 0 && r.rating < minRating) continue;
        if (cuisine && !r.cuisine.toLowerCase().includes(cuisine)) continue;

        const rDishes = dishesByRest.get(r.id) ?? [];
        const hasVeg = rDishes.some((d) => d.veg_type === 'veg');
        const hasJain = rDishes.some((d) => d.veg_type === 'veg' && d.jain_friendly);
        const hasSpicy = rDishes.some((d) => d.spice_level >= 4);
        if (pureVeg && !hasVeg) continue;
        if (jainOnly && !hasJain) continue;
        if (spicyOnly && !hasSpicy) continue;

        const minPrice = rDishes.length > 0 ? Math.min(...rDishes.map((d) => d.price)) : 200;
        const avgPrice =
          rDishes.length > 0
            ? Math.round(rDishes.reduce((s, d) => s + d.price, 0) / rDishes.length)
            : 250;
        if (maxPrice > 0 && !rDishes.some((d) => d.price <= maxPrice)) continue;

        const minPrep = rDishes.length > 0 ? Math.min(...rDishes.map((d) => d.prep_minutes)) : 20;
        const localCoords =
          authUser && r.city.toLowerCase() === authUser.city.toLowerCase()
            ? { lat: authUser.lat, lng: authUser.lng }
            : getCityCoords(r.city);
        const eta = computeEtaMinutes(r.lat, r.lng, localCoords.lat, localCoords.lng, minPrep);
        if (maxEta > 0 && eta.eta_minutes > maxEta) continue;

        const sanitized = sanitizeDescription(r.description);
        let dishMatchCount = 0;
        let sampleMatchName: string | null = null;
        if (query) {
          const hay = `${r.name} ${r.cuisine} ${r.city} ${sanitized.description}`.toLowerCase();
          const restMatches = hay.includes(query);
          const matchingDishes = rDishes.filter((d) => d.name.toLowerCase().includes(query));
          dishMatchCount = matchingDishes.length;
          sampleMatchName = matchingDishes[0]?.name ?? null;
          if (!restMatches && dishMatchCount === 0) continue;
        }

        const safeDishCount = authUser
          ? rDishes.filter((d) => checkDishSafety(d, authUser).safe).length
          : rDishes.length;

        results.push({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: sanitized.description,
          rating: r.rating,
          open_hours: r.open_hours,
          is_open: r.is_open,
          price_band: r.price_band,
          distance_km: eta.distance_km,
          eta_minutes: eta.eta_minutes,
          min_price: minPrice,
          cost_for_two: Math.round((avgPrice * 2) / 50) * 50,
          has_veg: hasVeg,
          has_jain: hasJain,
          safe_dish_count: safeDishCount,
          dish_match_count: dishMatchCount,
          sample_match: sampleMatchName,
        });
      }

      results.sort((a, b) => {
        if (sort === 'eta') return a.eta_minutes - b.eta_minutes || b.rating - a.rating;
        if (sort === 'cost_asc') return a.cost_for_two - b.cost_for_two || b.rating - a.rating;
        // Open restaurants first when sorting by rating
        if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
        return b.rating - a.rating || a.eta_minutes - b.eta_minutes;
      });

      const page = results.slice(offset, offset + limit);
      const hasMore = offset + page.length < results.length;

      setServerTiming(res, performance.now() - t0);
      res.setHeader(
        'Cache-Control',
        rawToken ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=600'
      );
      res.json({
        city: cityParam || 'All Cities',
        total: results.length,
        limit,
        offset,
        has_more: hasMore,
        restaurants: page,
      });
    } catch (err) {
      next(err);
    }
  };

  app.get('/api/restaurants', handleListRestaurants);
  app.get('/api/catalog/restaurants', handleListRestaurants);

  const handleGetRestaurantMenu = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const t0 = performance.now();
      const rawToken = extractBearerToken(req);
      const authUser = rawToken ? await repo.findUserByTokenHash(hashToken(rawToken)) : null;
      const restaurant = await repo.getRestaurantById(req.params.id);
      if (!restaurant) {
        setServerTiming(res, performance.now() - t0);
        res.status(404).json({ error: 'Restaurant not found.' });
        return;
      }
      const dishes = await repo.listDishesByRestaurant(restaurant.id);
      const refCoords =
        authUser && restaurant.city.toLowerCase() === authUser.city.toLowerCase()
          ? { lat: authUser.lat, lng: authUser.lng }
          : getCityCoords(restaurant.city);
      const sanitized = sanitizeDescription(restaurant.description);
      const minPrep = dishes.length > 0 ? Math.min(...dishes.map((d) => d.prep_minutes)) : 20;
      const restEta = computeEtaMinutes(
        restaurant.lat,
        restaurant.lng,
        refCoords.lat,
        refCoords.lng,
        minPrep
      );

      const formattedDishes = dishes.map((d) => {
        const eta = computeEtaMinutes(
          restaurant.lat,
          restaurant.lng,
          refCoords.lat,
          refCoords.lng,
          d.prep_minutes
        );
        const safety = authUser ? checkDishSafety(d, authUser, restaurant) : null;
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
          is_compatible: safety ? safety.safe : restaurant.is_open,
          diet_compatible: authUser
            ? isDietCompatible(authUser.diet, d.veg_type, d.jain_friendly)
            : true,
          blocked_allergens: safety ? safety.blocked_allergens : [],
          safety_issues: safety ? safety.issues : [],
        };
      });

      setServerTiming(res, performance.now() - t0);
      res.setHeader(
        'Cache-Control',
        rawToken ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=600'
      );
      res.json({
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          description: sanitized.description,
          rating: restaurant.rating,
          open_hours: restaurant.open_hours,
          is_open: restaurant.is_open,
          price_band: restaurant.price_band,
          distance_km: restEta.distance_km,
          eta_minutes: restEta.eta_minutes,
        },
        dishes: formattedDishes,
      });
    } catch (err) {
      next(err);
    }
  };

  app.get('/api/restaurants/:id/menu', handleGetRestaurantMenu);
  app.get('/api/catalog/restaurants/:id/menu', handleGetRestaurantMenu);

  // --------------------------------------------------------------------------
  // Hackathon Contract: POST /api/eval/token
  // --------------------------------------------------------------------------
  app.post('/api/eval/token', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = EvalTokenSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid eval profile payload.',
          details: parsed.error.flatten(),
        });
        return;
      }

      const city = normalizeCityName(parsed.data.city);
      const diet = normalizeDiet(parsed.data.diet);
      const allergens = normalizeAllergenList(parsed.data.allergens);
      const budget = Math.max(0, Math.round(parsed.data.budget));
      const uniqueId = crypto.randomUUID();

      const user = await repo.createUser({
        name: parsed.data.name?.trim() || `Eval User ${uniqueId.slice(0, 6)}`,
        email: `eval_${uniqueId}@eval.twiggy.local`,
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
        city,
        address: parsed.data.address?.trim() || `${city} City Center`,
        diet,
        allergens,
        default_budget: budget,
        is_eval: true,
      });

      const token = generateOpaqueToken();
      await repo.createAuthToken(hashToken(token), user.id);

      res.status(200).json({
        token,
        user_id: user.id,
        profile: {
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          address: user.address,
          budget: user.default_budget,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // Auth & User Profile
  // --------------------------------------------------------------------------
  app.post('/api/auth/signup', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = SignupSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid signup data.',
          details: parsed.error.flatten(),
        });
        return;
      }

      const existing = await repo.findUserByEmail(parsed.data.email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const city = normalizeCityName(parsed.data.city || 'Bengaluru');
      const user = await repo.createUser({
        name: parsed.data.name,
        email: parsed.data.email,
        password_hash: hashPassword(parsed.data.password),
        city,
        address: parsed.data.address?.trim() || `${city} City Center`,
        diet: parsed.data.diet ?? 'nonveg',
        allergens: parsed.data.allergens ?? [],
        default_budget: parsed.data.default_budget ?? 1000,
        wallet_balance: 0,
        is_eval: false,
      });

      const token = generateOpaqueToken();
      await repo.createAuthToken(hashToken(token), user.id);

      res.status(201).json({
        token,
        user: toPublicUser(user),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = LoginSchema.safeParse(req.body ?? {});
      const identifier = (parsed.success ? parsed.data.identifier || parsed.data.email : '')?.trim();
      if (!parsed.success || !identifier) {
        res.status(400).json({ error: 'Please enter your email or username and password.' });
        return;
      }

      const user = await repo.findUserByEmailOrName(identifier);
      if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
        res.status(401).json({ error: 'Invalid email/username or password.' });
        return;
      }

      const token = generateOpaqueToken();
      await repo.createAuthToken(hashToken(token), user.id);

      res.json({
        token,
        user: toPublicUser(user),
      });
    } catch (err) {
      next(err);
    }
  });

  // Mobile Number + Demo OTP Auth (hashed, 5-min expiry, single-use)
  app.post('/api/auth/otp/send', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = OtpSendSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Enter a valid 10-digit Indian mobile number.',
        });
        return;
      }
      const otp = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
      await repo.createOtpCode(parsed.data.phone, hashToken(otp), expiresAt);

      res.json({
        ok: true,
        phone: parsed.data.phone,
        expires_in_seconds: Math.round(OTP_TTL_MS / 1000),
        demo_otp: otp,
        message: 'Demo OTP generated (no SMS sent).',
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/otp/verify', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = OtpVerifySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid OTP verification details.',
        });
        return;
      }

      const check = await repo.verifyAndConsumeOtp(
        parsed.data.phone,
        hashToken(parsed.data.otp),
        new Date().toISOString()
      );
      if (!check.ok) {
        const msgMap: Record<string, string> = {
          OTP_NOT_FOUND: 'No active OTP found. Please request a new OTP.',
          OTP_EXPIRED: 'This OTP has expired. Please request a new one.',
          OTP_MAX_ATTEMPTS: 'Too many incorrect attempts. Please request a new OTP.',
          OTP_INVALID: 'Incorrect OTP. Please double-check and try again.',
        };
        res.status(401).json({ error: msgMap[check.code] ?? 'Invalid OTP.', code: check.code });
        return;
      }

      let user = await repo.findUserByPhone(parsed.data.phone);
      if (!user) {
        const city = normalizeCityName(parsed.data.city || 'Bengaluru');
        user = await repo.createUser({
          name: `Guest ${parsed.data.phone.slice(-4)}`,
          email: `mobile_${parsed.data.phone}@twiggy.local`,
          phone: parsed.data.phone,
          password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
          city,
          address: `${city} City Center`,
          diet: 'nonveg',
          allergens: [],
          default_budget: 1000,
          wallet_balance: 0,
          is_eval: false,
        });
      }

      const token = generateOpaqueToken();
      await repo.createAuthToken(hashToken(token), user.id);

      res.json({
        token,
        user: toPublicUser(user),
      });
    } catch (err) {
      next(err);
    }
  });

  // Google Sign-In Configuration (real client ID when configured)
  app.get('/api/auth/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || null;
    res.json({ googleClientId });
  });

  app.get('/api/auth/google/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
    res.json({
      real_oauth: Boolean(clientId),
      client_id: clientId || null,
    });
  });

  app.post('/api/auth/google', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
      if (!clientId) {
        res.status(503).json({
          error: 'Google Sign-In is not configured on the server yet.',
          code: 'GOOGLE_AUTH_UNCONFIGURED',
        });
        return;
      }

      const parsed = GoogleCredentialSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid Google credential.' });
        return;
      }

      let email = '';
      let displayName = '';
      let emailVerified = false;
      let aud = '';
      let expSeconds = 0;

      try {
        const oauthClient = getGoogleOAuthClient(clientId);
        const ticket = await oauthClient.verifyIdToken({
          idToken: parsed.data.credential,
          audience: clientId,
        });
        const payload = ticket.getPayload();
        if (!payload) {
          res.status(401).json({ error: 'Could not verify Google ID token.' });
          return;
        }
        email = (payload.email ?? '').trim().toLowerCase();
        displayName = (payload.name ?? '').trim();
        emailVerified = payload.email_verified === true;
        aud = typeof payload.aud === 'string' ? payload.aud : '';
        expSeconds = typeof payload.exp === 'number' ? payload.exp : 0;
      } catch (verifyErr) {
        const msg = verifyErr instanceof Error ? verifyErr.message : '';
        // Only fall back to tokeninfo if fetching certs failed due to network/transport issues
        const isTransportIssue =
          /fetch|network|ENOTFOUND|ECONNRESET|ETIMEDOUT|timeout|socket/i.test(msg);
        if (!isTransportIssue) {
          res.status(401).json({ error: 'Google token verification failed. Please sign in again.' });
          return;
        }
        const infoResp = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(parsed.data.credential)}`
        );
        if (!infoResp.ok) {
          res.status(401).json({ error: 'Google token verification failed.' });
          return;
        }
        const info = (await infoResp.json()) as Record<string, string>;
        email = (info.email ?? '').trim().toLowerCase();
        displayName = (info.name ?? '').trim();
        emailVerified = info.email_verified === 'true';
        aud = (info.aud ?? '').trim();
        expSeconds = Number(info.exp || 0);
      }

      const nowSeconds = Math.floor(Date.now() / 1000);
      if (aud !== clientId) {
        res.status(401).json({ error: 'Google token audience mismatch.' });
        return;
      }
      if (!expSeconds || expSeconds <= nowSeconds) {
        res.status(401).json({ error: 'Google token has expired. Please try again.' });
        return;
      }
      if (!emailVerified || !email) {
        res.status(401).json({ error: 'Google account email must be verified.' });
        return;
      }

      let user = await repo.findUserByEmail(email);
      if (!user) {
        const city = normalizeCityName(parsed.data.city || 'Bengaluru');
        user = await repo.createUser({
          name: displayName || email.split('@')[0] || 'Twiggy Guest',
          email,
          password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
          city,
          address: `${city} City Center`,
          diet: 'nonveg',
          allergens: [],
          default_budget: 1000,
          wallet_balance: 0,
          is_eval: false,
        });
      }

      const token = generateOpaqueToken();
      await repo.createAuthToken(hashToken(token), user.id);

      res.json({
        token,
        user: toPublicUser(user),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/google-demo', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = GoogleDemoSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid Google account selection.' });
        return;
      }
      const email = parsed.data.email.trim().toLowerCase();
      let user = await repo.findUserByEmail(email);
      if (!user) {
        const city = normalizeCityName(parsed.data.city || 'Bengaluru');
        user = await repo.createUser({
          name: parsed.data.name.trim(),
          email,
          password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
          city,
          address: `${city} City Center`,
          diet: 'nonveg',
          allergens: [],
          default_budget: 1000,
          wallet_balance: 0,
          is_eval: false,
        });
      }

      const token = generateOpaqueToken();
      await repo.createAuthToken(hashToken(token), user.id);

      res.json({
        token,
        user: toPublicUser(user),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const token = extractBearerToken(req);
      if (token) {
        await repo.deleteAuthToken(hashToken(token));
      }
      if (req.authUser) {
        clearUserChatSession(req.authUser.id);
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: toPublicUser(req.authUser!) });
  });

  app.patch('/api/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = UpdateProfileSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile update.' });
        return;
      }
      const updated = await repo.updateUser(req.authUser!.id, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ user: toPublicUser(updated) });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // Saved Addresses CRUD (strictly scoped by user_id)
  // --------------------------------------------------------------------------
  app.get('/api/addresses', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const addresses = await repo.listAddresses(req.authUser!.id);
      res.json({ addresses });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/addresses', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = AddressCreateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid address details.' });
        return;
      }
      const address = await repo.createAddress({
        user_id: req.authUser!.id,
        ...parsed.data,
      });
      const freshUser = await repo.findUserById(req.authUser!.id);
      res.status(201).json({ address, user: freshUser ? toPublicUser(freshUser) : undefined });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/addresses/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = AddressUpdateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid address update.' });
        return;
      }
      const address = await repo.updateAddress(req.params.id, req.authUser!.id, parsed.data);
      if (!address) {
        res.status(404).json({ error: 'Address not found.' });
        return;
      }
      const freshUser = await repo.findUserById(req.authUser!.id);
      res.json({ address, user: freshUser ? toPublicUser(freshUser) : undefined });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/addresses/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const ok = await repo.deleteAddress(req.params.id, req.authUser!.id);
      if (!ok) {
        res.status(404).json({ error: 'Address not found.' });
        return;
      }
      const freshUser = await repo.findUserById(req.authUser!.id);
      res.json({ ok: true, user: freshUser ? toPublicUser(freshUser) : undefined });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // Twiggy Wallet (DB-backed balance + ledger)
  // --------------------------------------------------------------------------
  app.get('/api/wallet', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const [freshUser, transactions] = await Promise.all([
        repo.findUserById(req.authUser!.id),
        repo.listWalletTransactions(req.authUser!.id),
      ]);
      res.json({
        wallet_balance: freshUser?.wallet_balance ?? req.authUser!.wallet_balance,
        transactions,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/wallet/topup', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    res.status(402).json({
      error:
        'Direct instant wallet credits are disabled. Complete payment through the Twiggy Payment Gateway (/api/payments/create-order and /api/payments/verify).',
      code: 'PAYMENT_VERIFICATION_REQUIRED',
    });
  });

  // --------------------------------------------------------------------------
  // Payment Gateway Routes (Razorpay Test Mode + Graceful Sandbox Fallback)
  // --------------------------------------------------------------------------
  app.get('/api/payments/config', (_req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    res.json({
      razorpay_enabled: cfg.enabled,
      key_id: cfg.keyId,
      mode: cfg.mode,
      banks: POPULAR_INDIAN_BANKS,
      min_topup: 50,
      max_topup: 10000,
    });
  });

  app.post(
    '/api/payments/create-order',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const purpose =
          body.purpose === 'WALLET_TOPUP' || body.purpose === 'ORDER_PAYMENT'
            ? body.purpose
            : null;
        if (!purpose) {
          res.status(400).json({ error: 'Invalid payment purpose.' });
          return;
        }

        let amountInr = 0;
        let cartHash: string | null = null;
        const couponCode =
          typeof body.coupon_code === 'string' ? body.coupon_code.trim() || null : null;

        if (purpose === 'WALLET_TOPUP') {
          const validAmt = validateWalletTopupAmount(body.amount);
          if (!validAmt) {
            res
              .status(400)
              .json({ error: 'Enter a whole rupee amount between ₹50 and ₹10,000.' });
            return;
          }
          amountInr = validAmt;
        } else {
          // Server-authoritative cart math: NEVER trust a client-supplied order total.
          let refCoords: { lat: number; lng: number } | null = null;
          if (typeof body.address_id === 'string' && body.address_id.trim()) {
            const saved = await repo.getAddressById(body.address_id.trim(), req.authUser!.id);
            if (saved) refCoords = getCityCoords(saved.city);
          }
          const pmRaw =
            typeof body.payment_method === 'string' ? body.payment_method.toUpperCase() : '';
          const pm: PaymentMethod | null =
            pmRaw === 'UPI' || pmRaw === 'CARD' || pmRaw === 'WALLET' || pmRaw === 'COD'
              ? pmRaw
              : null;
          const cart = await buildCartSummary(repo, req.authUser!, {
            couponCode,
            paymentMethod: pm,
            refCoords,
          });
          if (cart.items.length === 0) {
            res.status(422).json({ error: 'Your cart is empty. Add items before paying.' });
            return;
          }
          amountInr = cart.pricing.total;
          cartHash = cart.cart_hash;
        }

        const recordId = `payrec_${crypto.randomUUID().slice(0, 12)}`;
        const cfg = getRazorpayConfig();
        let gatewayOrderId = `sbx_order_${crypto.randomBytes(6).toString('hex')}`;
        let provider: 'RAZORPAY' | 'SANDBOX' = 'SANDBOX';

        if (cfg.enabled && cfg.keyId && cfg.keySecret) {
          const rzpOrder = await createRazorpayRemoteOrder({
            keyId: cfg.keyId,
            keySecret: cfg.keySecret,
            amountInr,
            receipt: recordId,
            notes: {
              purpose,
              user_id: req.authUser!.id,
            },
          });
          gatewayOrderId = rzpOrder.id;
          provider = 'RAZORPAY';
        }

        await repo.createPaymentRecord({
          id: recordId,
          user_id: req.authUser!.id,
          purpose,
          provider,
          gateway_order_id: gatewayOrderId,
          method: null,
          amount_inr: amountInr,
          cart_hash: cartHash,
          metadata_json: couponCode ? JSON.stringify({ coupon_code: couponCode }) : null,
          created_at: new Date().toISOString(),
        });

        res.status(201).json({
          payment_record_id: recordId,
          gateway_order_id: gatewayOrderId,
          provider,
          key_id: provider === 'RAZORPAY' ? cfg.keyId : null,
          amount_inr: amountInr,
          amount_paise: Math.round(amountInr * 100),
          currency: 'INR',
          purpose,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/payments/verify',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const recordId =
          typeof body.payment_record_id === 'string' ? body.payment_record_id.trim() : '';
        const gatewayOrderId =
          typeof body.razorpay_order_id === 'string'
            ? body.razorpay_order_id.trim()
            : typeof body.gateway_order_id === 'string'
              ? body.gateway_order_id.trim()
              : '';

        const record = recordId
          ? await repo.getPaymentRecordById(recordId, req.authUser!.id)
          : gatewayOrderId
            ? await repo.getPaymentRecordByGatewayOrderId(gatewayOrderId, req.authUser!.id)
            : null;

        if (!record) {
          res.status(404).json({ error: 'Payment session not found.' });
          return;
        }
        if (record.status === 'FAILED') {
          res.status(409).json({ error: 'This payment attempt failed. Please start a new payment.' });
          return;
        }

        const nowIso = new Date().toISOString();
        let verifiedPaymentId = record.gateway_payment_id || '';
        let methodLabel = record.method || 'UPI';
        let paymentLabel = methodLabel;
        let metaObj: Record<string, unknown> = {};

        if (record.status === 'CREATED') {
          if (record.provider === 'RAZORPAY') {
            const cfg = getRazorpayConfig();
            const rzpOrderId =
              typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
            const rzpPaymentId =
              typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
            const rzpSig =
              typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';
            if (
              !cfg.keySecret ||
              rzpOrderId !== record.gateway_order_id ||
              !verifyRazorpaySignature(rzpOrderId, rzpPaymentId, rzpSig, cfg.keySecret)
            ) {
              await repo.markPaymentRecordFailed(record.id, req.authUser!.id, 'Invalid Razorpay signature');
              res.status(400).json({ error: 'Payment signature verification failed.' });
              return;
            }
            verifiedPaymentId = rzpPaymentId;
            methodLabel =
              typeof body.method === 'string' ? body.method.toUpperCase() : 'RAZORPAY';
            paymentLabel = `Razorpay Test (${rzpPaymentId.slice(-6)})`;
          } else {
            // Sandbox Gateway Verification
            const method =
              typeof body.method === 'string' ? body.method.trim().toUpperCase() : '';
            if (method === 'UPI') {
              const vpaCheck = validateUpiVpa(String(body.upi_id || ''));
              if (!vpaCheck.ok) {
                res.status(400).json({ error: vpaCheck.error });
                return;
              }
              if (vpaCheck.shouldFail || body.simulate_failure === true) {
                await repo.markPaymentRecordFailed(
                  record.id,
                  req.authUser!.id,
                  `UPI payment declined for ${vpaCheck.vpa}`
                );
                res.status(402).json({
                  error: `Payment declined by UPI handle (${vpaCheck.vpa}). No money was charged — please try another UPI ID or payment method.`,
                  code: 'PAYMENT_DECLINED',
                });
                return;
              }
              methodLabel = 'UPI';
              paymentLabel = `UPI · ${vpaCheck.vpa}`;
              metaObj = { upi_id: vpaCheck.vpa };
            } else if (method === 'CARD') {
              const cardCheck = validateMaskedCardMeta(
                (body.card && typeof body.card === 'object' ? body.card : {}) as Record<
                  string,
                  unknown
                >
              );
              if (!cardCheck.ok) {
                res.status(400).json({ error: cardCheck.error });
                return;
              }
              if (body.otp_approved !== true) {
                await repo.markPaymentRecordFailed(
                  record.id,
                  req.authUser!.id,
                  'Bank OTP cancelled'
                );
                res.status(402).json({
                  error: 'Bank OTP authentication was cancelled. No money was charged.',
                  code: 'OTP_CANCELLED',
                });
                return;
              }
              methodLabel = 'CARD';
              paymentLabel = `${cardCheck.brand} •••• ${cardCheck.last4}`;
              metaObj = {
                card_brand: cardCheck.brand,
                last4: cardCheck.last4,
                exp_month: cardCheck.expMonth,
                exp_year: cardCheck.expYear,
              };
            } else if (method === 'NETBANKING') {
              const bank = typeof body.bank === 'string' ? body.bank.trim() : '';
              if (!bank) {
                res.status(400).json({ error: 'Select a bank to complete NetBanking payment.' });
                return;
              }
              if (body.approved !== true) {
                await repo.markPaymentRecordFailed(
                  record.id,
                  req.authUser!.id,
                  'NetBanking approval cancelled'
                );
                res.status(402).json({
                  error: 'NetBanking authorization was cancelled. No money was charged.',
                  code: 'NETBANKING_CANCELLED',
                });
                return;
              }
              methodLabel = 'NETBANKING';
              paymentLabel = `NetBanking · ${bank}`;
              metaObj = { bank };
            } else {
              res.status(400).json({ error: 'Choose UPI, Card, or NetBanking.' });
              return;
            }
            verifiedPaymentId = `sbx_pay_${crypto.randomBytes(6).toString('hex')}`;
          }

          await repo.markPaymentRecordVerified(record.id, req.authUser!.id, {
            gateway_payment_id: verifiedPaymentId,
            method: methodLabel,
            metadata_json: JSON.stringify({ ...metaObj, payment_label: paymentLabel }),
            verified_at: nowIso,
          });
        } else if (record.metadata_json) {
          try {
            const parsedMeta = JSON.parse(record.metadata_json) as { payment_label?: string };
            if (parsedMeta.payment_label) paymentLabel = parsedMeta.payment_label;
          } catch {
            // keep default label
          }
        }

        if (record.purpose === 'WALLET_TOPUP') {
          const credited = await repo.creditWallet(
            req.authUser!.id,
            record.amount_inr,
            `Wallet top-up via ${paymentLabel}`,
            null,
            record.id
          );
          if (!credited) {
            res.status(404).json({ error: 'User not found.' });
            return;
          }
          res.json({
            ok: true,
            purpose: 'WALLET_TOPUP',
            verified_payment_id: record.id,
            gateway_payment_id: verifiedPaymentId,
            payment_label: paymentLabel,
            wallet_balance: credited.wallet_balance,
            transaction: credited.transaction,
            already_credited: Boolean(credited.already_credited),
          });
          return;
        }

        res.json({
          ok: true,
          purpose: 'ORDER_PAYMENT',
          verified_payment_id: record.id,
          gateway_payment_id: verifiedPaymentId,
          method: methodLabel,
          payment_label: paymentLabel,
          amount_inr: record.amount_inr,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // --------------------------------------------------------------------------
  // Saved Masked Cards (STRICT: NEVER store full card number or CVV)
  // --------------------------------------------------------------------------
  app.get('/api/cards', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const cards = await repo.listSavedCards(req.authUser!.id);
      res.json({ cards });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/cards', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = SavedCardCreateSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error:
            'Only masked card metadata (brand, last 4 digits, expiry, cardholder name) is accepted. Never send full card numbers or CVV.',
        });
        return;
      }
      const card = await repo.createSavedCard({
        user_id: req.authUser!.id,
        ...parsed.data,
      });
      res.status(201).json({ card });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/cards/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const ok = await repo.deleteSavedCard(req.params.id, req.authUser!.id);
      if (!ok) {
        res.status(404).json({ error: 'Card not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // Server-Validated Tiered Coupons
  // --------------------------------------------------------------------------
  app.get('/api/coupons', (req: Request, res: Response) => {
    const subtotal = Math.max(0, Number(req.query.subtotal || 0) || 0);
    const pmRaw = typeof req.query.payment_method === 'string' ? req.query.payment_method.toUpperCase() : '';
    const pm: PaymentMethod | null =
      pmRaw === 'UPI' || pmRaw === 'WALLET' || pmRaw === 'CARD' || pmRaw === 'COD' ? pmRaw : null;
    res.json({ coupons: listCouponsForCart(subtotal, pm) });
  });

  // --------------------------------------------------------------------------
  // Commerce REST Routes (same code-enforced guardrails as MCP tools)
  // --------------------------------------------------------------------------
  const resolveCartOptions = async (req: AuthenticatedRequest, source: Record<string, unknown>) => {
    const rawCoupon =
      typeof source.coupon_code === 'string'
        ? source.coupon_code.trim() || null
        : typeof req.query.coupon_code === 'string'
          ? req.query.coupon_code.trim() || null
          : null;
    const paymentMethod =
      parsePaymentMethod(source.payment_method) ?? parsePaymentMethod(req.query.payment_method);
    const rawAddressId =
      typeof source.address_id === 'string'
        ? source.address_id.trim()
        : typeof req.query.address_id === 'string'
          ? req.query.address_id.trim()
          : '';
    let refCoords: { lat: number; lng: number } | null = null;
    if (rawAddressId) {
      const saved = await repo.getAddressById(rawAddressId, req.authUser!.id);
      if (saved) refCoords = getCityCoords(saved.city);
    }
    return { couponCode: rawCoupon, paymentMethod, refCoords };
  };

  app.get('/api/cart', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const t0 = performance.now();
      const cartOpts = await resolveCartOptions(req, {});
      const cart = await buildCartSummary(repo, req.authUser!, cartOpts);
      setServerTiming(res, performance.now() - t0);
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({ cart });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/cart', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const t0 = performance.now();
      const parsed = AddCartBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid cart payload.' });
        return;
      }
      const cartOpts = await resolveCartOptions(req, parsed.data as Record<string, unknown>);
      const result = await addToCartTool(
        repo,
        req.authUser!,
        {
          dish_id: parsed.data.dish_id,
          quantity: parsed.data.quantity,
          set_quantity: parsed.data.set_quantity,
        },
        cartOpts
      );
      setServerTiming(res, performance.now() - t0);
      if (!result.ok) {
        const status = result.code === 'DISH_NOT_FOUND' ? 404 : 422;
        res.status(status).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/cart/:dishId', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const t0 = performance.now();
      const parsed = PatchCartBodySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Quantity must be an integer between 0 and 50.' });
        return;
      }
      const cartOpts = await resolveCartOptions(req, parsed.data as Record<string, unknown>);
      const dishId = req.params.dishId;
      if (parsed.data.quantity === 0) {
        await repo.removeCartItem(req.authUser!.id, dishId);
        const cart = await buildCartSummary(repo, req.authUser!, cartOpts);
        setServerTiming(res, performance.now() - t0);
        res.json({ ok: true, data: { cart } });
        return;
      }
      const result = await addToCartTool(
        repo,
        req.authUser!,
        {
          dish_id: dishId,
          quantity: parsed.data.quantity,
          set_quantity: true,
        },
        cartOpts
      );
      setServerTiming(res, performance.now() - t0);
      if (!result.ok) {
        const status = result.code === 'DISH_NOT_FOUND' ? 404 : 422;
        res.status(status).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/cart/:dishId', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const t0 = performance.now();
      const cartOpts = await resolveCartOptions(req, (req.body ?? {}) as Record<string, unknown>);
      await repo.removeCartItem(req.authUser!.id, req.params.dishId);
      const cart = await buildCartSummary(repo, req.authUser!, cartOpts);
      setServerTiming(res, performance.now() - t0);
      res.json({ ok: true, cart });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/preview', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await previewOrderTool(repo, req.authUser!, (req.body ?? {}) as Record<string, unknown>);
      if (!result.ok) {
        res.status(422).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const body = { ...((req.body ?? {}) as Record<string, unknown>) };
      const verifiedPaymentId =
        typeof body.verified_payment_id === 'string' ? body.verified_payment_id.trim() : '';
      let consumedPaymentId = '';
      if (verifiedPaymentId) {
        const payRec = await repo.getPaymentRecordById(verifiedPaymentId, req.authUser!.id);
        if (!payRec || payRec.purpose !== 'ORDER_PAYMENT' || payRec.status !== 'VERIFIED') {
          res.status(402).json({
            error: 'Verified payment session is missing, expired, or already used.',
            code: 'INVALID_PAYMENT_VERIFICATION',
          });
          return;
        }
        // Check cart total against payment record to prevent cart-tampering after payment
        let refCoords: { lat: number; lng: number } | null = null;
        if (typeof body.address_id === 'string' && body.address_id.trim()) {
          const saved = await repo.getAddressById(body.address_id.trim(), req.authUser!.id);
          if (saved) refCoords = getCityCoords(saved.city);
        }
        const rawPm =
          typeof body.payment_method === 'string' ? body.payment_method.toUpperCase() : '';
        const pmForCheck: PaymentMethod | null =
          rawPm === 'UPI' || rawPm === 'CARD' || rawPm === 'WALLET' || rawPm === 'COD'
            ? rawPm
            : null;
        const currentCart = await buildCartSummary(repo, req.authUser!, {
          couponCode: typeof body.coupon_code === 'string' ? body.coupon_code.trim() || null : null,
          paymentMethod: pmForCheck,
          refCoords,
        });
        if (payRec.cart_hash && currentCart.pricing.total !== payRec.amount_inr) {
          res.status(409).json({
            error: 'Your cart total changed after payment. Please retry checkout.',
            code: 'PAYMENT_AMOUNT_MISMATCH',
          });
          return;
        }
        const okConsume = await repo.consumeVerifiedPaymentRecord(payRec.id, req.authUser!.id);
        if (!okConsume) {
          res.status(409).json({ error: 'This payment was already used for another order.' });
          return;
        }
        consumedPaymentId = payRec.id;
        // Map NETBANKING to CARD/UPI-compatible paid label inside orders while preserving /mcp schema
        if (body.payment_method === 'NETBANKING') {
          body.payment_method = 'UPI';
        }
        if (payRec.metadata_json) {
          try {
            const meta = JSON.parse(payRec.metadata_json) as { payment_label?: string };
            if (meta.payment_label && !body.payment_label) {
              body.payment_label = meta.payment_label;
            }
          } catch {
            // ignore bad meta JSON
          }
        }
      }
      const result = await placeOrderTool(repo, req.authUser!, body);
      if (!result.ok) {
        const status =
          result.code === 'CONFIRMATION_REQUIRED' ||
          result.code === 'INVALID_CONFIRMATION' ||
          result.code === 'CONFIRMATION_EXPIRED' ||
          result.code === 'CONFIRMATION_ALREADY_USED' ||
          result.code === 'CART_MODIFIED' ||
          result.code === 'HIGH_VALUE_CONFIRM_REQUIRED'
            ? 409
            : 422;
        if (consumedPaymentId) {
          await repo.markPaymentRecordVerified(consumedPaymentId, req.authUser!.id, {
            gateway_payment_id: consumedPaymentId,
            method: String(body.payment_method || 'UPI'),
            verified_at: new Date().toISOString(),
          });
        }
        res.status(status).json(result);
        return;
      }
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/orders', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orders = await repo.listOrders(req.authUser!.id);
      const updated: Order[] = [];
      for (const o of orders) {
        const refreshed = await refreshOrderStatus(repo, req.authUser!.id, o.id);
        if (refreshed) updated.push(refreshed.order);
      }
      res.json({ orders: updated });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/orders/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await trackOrderTool(repo, req.authUser!, { order_id: req.params.id });
      if (!result.ok) {
        res.status(404).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await cancelOrderTool(repo, req.authUser!, { order_id: req.params.id });
      if (!result.ok) {
        const status = result.code === 'ORDER_NOT_FOUND' ? 404 : 409;
        res.status(status).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // --------------------------------------------------------------------------
  // Remote MCP Server (Streamable HTTP, stateless per request)
  // --------------------------------------------------------------------------
  app.all(['/mcp', '/mcp/*'], requireAuth, createMcpHandler(repo));

  // --------------------------------------------------------------------------
  // Genie AI Assistant (Streaming SSE -> /mcp)
  // --------------------------------------------------------------------------
  app.post('/api/chat', requireAuth, createChatHandler(repo, PORT));

  app.post('/api/chat/reset', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const sessionId =
      typeof req.body?.session_id === 'string' ? req.body.session_id : undefined;
    clearUserChatSession(req.authUser!.id, sessionId);
    res.json({ ok: true });
  });

  // Voice transcription (Gemini v1beta Interactions API, 5 MB WAV limit)
  app.post('/api/transcribe', requireAuth, createTranscribeHandler(repo));
}

function isApiOrMcpPath(pathname: string): boolean {
  return pathname.startsWith('/api/') || pathname === '/mcp' || pathname.startsWith('/mcp/');
}

function isOpenBearerCorsPath(pathname: string): boolean {
  return (
    pathname === '/mcp' ||
    pathname.startsWith('/mcp/') ||
    pathname === '/api/eval/token'
  );
}

export function createApp(options: { attachVite?: boolean } = {}): express.Express {
  const onVercel = isRunningOnVercel();
  const attachVite = Boolean(options.attachVite) && !IS_PROD && !onVercel;

  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const buildCorsOptions = (allowAnyOrigin: boolean): cors.CorsOptions => ({
    origin(origin, callback) {
      // Allow non-browser clients (curl, MCP Inspector, Claude Desktop, automated test runners)
      if (!origin || allowAnyOrigin) {
        callback(null, true);
        return;
      }
      if (
        allowedOrigins.length === 0 ||
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Mcp-Session-Id'],
    exposedHeaders: ['Mcp-Session-Id'],
    credentials: false,
  });

  const openCorsMiddleware = cors(buildCorsOptions(true));
  const standardCorsMiddleware = cors(buildCorsOptions(false));

  const dynamicCors: express.RequestHandler = (req, res, next) => {
    if (isOpenBearerCorsPath(req.path)) {
      openCorsMiddleware(req, res, next);
      return;
    }
    standardCorsMiddleware(req, res, next);
  };

  app.use(dynamicCors);
  app.options('*', dynamicCors);

  // Allow Google Sign-In popup communication on HTML page responses without affecting /api or /mcp CORS
  app.use((req, res, next) => {
    if (!isApiOrMcpPath(req.path)) {
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    }
    next();
  });

  // Allow up to 8 MB JSON specifically for base64-encoded 5 MB WAV uploads to /api/transcribe.
  app.use('/api/transcribe', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '1mb' }));

  // Single cached startup promise shared by concurrent requests (safe on Vercel cold starts)
  let repo: Repository | null = null;
  let apiRouter: express.Router | null = null;
  let repoError: unknown = null;
  let routerBuildPromise: Promise<express.Router> | null = null;
  let cachedCounts = { restaurants: 120, dishes: 3000, users: 0, orders: 0 };
  let countsUpdatedAt = 0;
  let countsRefreshInFlight: Promise<void> | null = null;

  const refreshCountsCache = () => {
    if (!repo) return Promise.resolve();
    if (!countsRefreshInFlight) {
      const currentRepo = repo;
      countsRefreshInFlight = currentRepo
        .getCounts()
        .then((fresh) => {
          cachedCounts = fresh;
          countsUpdatedAt = Date.now();
        })
        .catch(() => {
          // Keep last known counts if database is briefly waking up
        })
        .finally(() => {
          countsRefreshInFlight = null;
        });
    }
    return countsRefreshInFlight;
  };

  const ensureApiRouter = (): Promise<express.Router> => {
    if (apiRouter) {
      return Promise.resolve(apiRouter);
    }
    if (!routerBuildPromise) {
      repoError = null;
      routerBuildPromise = initRepository()
        .then((initialized) => {
          repo = initialized;
          const router = express.Router();
          mountApiRoutes(router, initialized);
          apiRouter = router;
          repoError = null;
          void refreshCountsCache().then(() => {
            console.log(
              `[Twiggy Genie] DB ready: ${initialized.backend} (${cachedCounts.restaurants} restaurants, ${cachedCounts.dishes} dishes)`
            );
          });
          return router;
        })
        .catch((err) => {
          repoError = err;
          routerBuildPromise = null;
          console.error('[Twiggy Genie] Database initialization failed:', err);
          throw err;
        });
    }
    return routerBuildPromise;
  };

  // Pre-warm DB immediately when running as a long-lived local/Preview server
  if (!onVercel) {
    void ensureApiRouter().catch(() => {
      // Handled per-request and surfaced via /api/health
    });
  }

  // --------------------------------------------------------------------------
  // Health & Public MCP Metadata
  // --------------------------------------------------------------------------
  app.get('/api/health', async (_req: Request, res: Response) => {
    const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());
    if (onVercel && !hasDatabaseUrl) {
      res.status(503).json({
        ok: false,
        service: 'twiggy-genie',
        code: 'MISSING_DATABASE_URL',
        database: 'unconfigured',
        error:
          'DATABASE_URL is not configured on Vercel. Add your Neon Postgres connection string in Vercel Project Settings → Environment Variables.',
        gemini_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (onVercel && !repo) {
      try {
        await ensureApiRouter();
        await refreshCountsCache();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Database initialization failed.';
        const code = err instanceof MissingDatabaseUrlError ? err.code : 'DATABASE_UNAVAILABLE';
        res.status(503).json({
          ok: false,
          service: 'twiggy-genie',
          code,
          database: 'error',
          error: message,
          gemini_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          timestamp: new Date().toISOString(),
        });
        return;
      }
    } else if (repo && Date.now() - countsUpdatedAt > 15000) {
      void refreshCountsCache();
    }

    res.json({
      ok: !repoError,
      service: 'twiggy-genie',
      database: repo ? repo.backend : repoError ? 'error' : 'initializing',
      counts: cachedCounts,
      gemini_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      runtime: onVercel ? 'vercel-serverless' : 'node-server',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/mcp/tools', (_req: Request, res: Response) => {
    res.json({
      endpoint: '/mcp',
      transport: 'streamable-http',
      stateless: true,
      tools: TOOL_METADATA,
    });
  });

  // Dispatch all remaining /api/* and /mcp/* requests through the initialized router
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!isApiOrMcpPath(req.path)) {
      next();
      return;
    }
    if (apiRouter) {
      apiRouter(req, res, next);
      return;
    }
    ensureApiRouter()
      .then((router) => {
        router(req, res, next);
      })
      .catch((err) => {
        next(err);
      });
  });

  // --------------------------------------------------------------------------
  // Frontend: Vite middleware in dev (non-blocking boot), static dist/ in prod
  // (Vercel serves static dist/ assets and SPA fallback directly via CDN)
  // --------------------------------------------------------------------------
  let viteMiddleware: express.RequestHandler | null = null;
  let viteError: unknown = null;
  let viteReady: Promise<void> = Promise.resolve();

  if (attachVite) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    if (hmrDisabled) {
      // Vite 8 injects /@vite/client with hmrPort=24678 even when hmr/ws are false;
      // serve a minimal stub with the 5 client exports so styles still mount cleanly
      // without triggering uncaught WebSocket errors in the browser.
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript').send(
          [
            'export class ErrorOverlay {}',
            'export function createHotContext() {',
            '  return { accept(){}, prune(){}, dispose(){}, invalidate(){}, on(){}, off(){}, send(){}, data: {} };',
            '}',
            'export function injectQuery(url) { return url; }',
            'export function updateStyle(id, css) {',
            '  let el = document.querySelector(`style[data-vite-dev-id="${id}"]`);',
            '  if (!el) {',
            '    el = document.createElement("style");',
            '    el.setAttribute("data-vite-dev-id", id);',
            '    document.head.appendChild(el);',
            '  }',
            '  el.textContent = css;',
            '}',
            'export function removeStyle(id) {',
            '  document.querySelector(`style[data-vite-dev-id="${id}"]`)?.remove();',
            '}',
          ].join('\n')
        );
      });
    }

    viteReady = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr: !hmrDisabled,
          ws: hmrDisabled ? false : undefined,
          watch: hmrDisabled ? null : {},
        },
        appType: 'spa',
      });
      viteMiddleware = vite.middlewares;
    })().catch((err) => {
      viteError = err;
      console.error('[Twiggy Genie] Vite middleware failed to initialize:', err);
    });

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (isApiOrMcpPath(req.path)) {
        next();
        return;
      }
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
        return;
      }
      if (viteError) {
        next(viteError);
        return;
      }
      viteReady.then(() => {
        if (viteMiddleware) {
          viteMiddleware(req, res, next);
        } else {
          next(viteError ?? new Error('Frontend dev server not ready'));
        }
      });
    });
  } else if (IS_PROD && !onVercel) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req: Request, res: Response, next: NextFunction) => {
        if (isApiOrMcpPath(req.path)) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Centralized error handler (never leaks stack traces)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof MissingDatabaseUrlError) {
      if (!res.headersSent) {
        res.status(503).json({
          ok: false,
          error: err.message,
          code: err.code,
        });
      }
      return;
    }
    const maybe = err as { type?: string; status?: number; statusCode?: number } | null;
    if (maybe?.type === 'entity.too.large' || maybe?.status === 413 || maybe?.statusCode === 413) {
      if (!res.headersSent) {
        res.status(413).json({
          error: 'Audio recording exceeds the 5 MB limit. Please record a shorter clip.',
          code: 'PAYLOAD_TOO_LARGE',
        });
      }
      return;
    }
    console.error('[Server] Unhandled error:', err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.', code: 'INTERNAL_ERROR' });
    }
  });

  return app;
}

const isMainModule = (() => {
  if (isRunningOnVercel()) return false;
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return path.resolve(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

export const app = createApp({ attachVite: isMainModule && !IS_PROD });

if (isMainModule) {
  const server = app.listen(PORT, HOST, () => {
    console.log(
      `[Twiggy Genie] Local: http://localhost:${PORT}/ | Listening on http://${HOST}:${PORT} (${IS_PROD ? 'prod' : 'dev'}) | MCP: /mcp`
    );
  });
  server.on('error', (err) => {
    console.error('[Twiggy Genie] Failed to bind server:', err.message);
    process.exit(1);
  });

  const shutdown = (signal: string) => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
    console.log(`[Twiggy Genie] Received ${signal}, shutting down.`);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    console.error(
      '[Twiggy Genie] Unhandled promise rejection:',
      reason instanceof Error ? reason.message : reason
    );
  });
}

export default app;
