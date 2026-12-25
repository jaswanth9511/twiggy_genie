import type {
  CartSummary,
  CouponEvaluation,
  CuisineSummary,
  Diet,
  HealthInfo,
  MenuDish,
  Order,
  OrderPreview,
  PaymentMethod,
  PublicUser,
  RecommendedDishCard,
  RestaurantDetail,
  SavedCard,
  StorefrontRestaurant,
  SupportQuickAction,
  UserAddress,
  WalletTransaction,
} from './types';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetch(path, { ...options, headers });
  const text = await resp.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }

  if (!resp.ok) {
    throw new ApiError(
      String(json.error ?? `Request failed (${resp.status})`),
      resp.status,
      typeof json.code === 'string' ? json.code : undefined
    );
  }
  return json as T;
}

export function fetchHealth() {
  return request<HealthInfo>('/api/health');
}

export function fetchCuisinesApi(city?: string) {
  const q = city && city !== 'All Cities' ? `?city=${encodeURIComponent(city)}` : '';
  return request<{ cuisines: CuisineSummary[] }>(`/api/cuisines${q}`);
}

export interface RestaurantQueryParams {
  city?: string;
  query?: string;
  cuisine?: string;
  pure_veg?: boolean;
  jain?: boolean;
  spicy?: boolean;
  min_rating?: number;
  max_price?: number;
  max_eta?: number;
  open_only?: boolean;
  sort?: 'rating' | 'eta' | 'cost_asc';
  limit?: number;
  offset?: number;
}

export function fetchRestaurantsApi(params: RestaurantQueryParams, token?: string | null) {
  const sp = new URLSearchParams();
  if (params.city && params.city !== 'All Cities') sp.set('city', params.city);
  if (params.query) sp.set('query', params.query);
  if (params.cuisine) sp.set('cuisine', params.cuisine);
  if (params.pure_veg) sp.set('pure_veg', 'true');
  if (params.jain) sp.set('jain', 'true');
  if (params.spicy) sp.set('spicy', 'true');
  if (params.min_rating && params.min_rating > 0) sp.set('min_rating', String(params.min_rating));
  if (params.max_price && params.max_price > 0) sp.set('max_price', String(params.max_price));
  if (params.max_eta && params.max_eta > 0) sp.set('max_eta', String(params.max_eta));
  if (params.open_only) sp.set('open_only', 'true');
  if (params.sort) sp.set('sort', params.sort);
  if (params.limit && params.limit > 0) sp.set('limit', String(params.limit));
  if (params.offset && params.offset > 0) sp.set('offset', String(params.offset));
  const qs = sp.toString();
  return request<{
    city: string;
    total: number;
    limit: number;
    offset: number;
    has_more: boolean;
    restaurants: StorefrontRestaurant[];
  }>(`/api/restaurants${qs ? `?${qs}` : ''}`, {}, token);
}

export function fetchRestaurantMenuApi(restaurantId: string, token?: string | null) {
  return request<{ restaurant: RestaurantDetail; dishes: MenuDish[] }>(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`,
    {},
    token
  );
}

export function loginApi(identifier: string, password: string) {
  return request<{ token: string; user: PublicUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, email: identifier, password }),
  });
}

export function signupApi(payload: {
  name: string;
  email: string;
  password: string;
  city?: string;
}) {
  return request<{ token: string; user: PublicUser }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function sendOtpApi(phone: string) {
  return request<{
    ok: boolean;
    phone: string;
    expires_in_seconds: number;
    demo_otp: string;
    message: string;
  }>('/api/auth/otp/send', {
    method: 'POST',
    body: JSON.stringify({ phone }),
  });
}

export function verifyOtpApi(phone: string, otp: string, city?: string) {
  return request<{ token: string; user: PublicUser }>('/api/auth/otp/verify', {
    method: 'POST',
    body: JSON.stringify({ phone, otp, city }),
  });
}

export function fetchAuthConfigApi() {
  return request<{ googleClientId: string | null }>('/api/auth/config');
}

export function googleSignInCredentialApi(credential: string, city?: string) {
  return request<{ token: string; user: PublicUser }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential, city }),
  });
}

export function fetchGoogleAuthConfigApi() {
  return request<{ real_oauth: boolean; client_id: string | null }>('/api/auth/google/config');
}

export function googleDemoSignInApi(payload: { name: string; email: string; city?: string }) {
  return request<{ token: string; user: PublicUser }>('/api/auth/google-demo', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function logoutApi(token: string) {
  return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
}

export function updateProfileApi(
  token: string,
  patch: Partial<{
    name: string;
    city: string;
    address: string;
    diet: Diet;
    allergens: string[];
    default_budget: number;
  }>
) {
  return request<{ user: PublicUser }>(
    '/api/me',
    { method: 'PATCH', body: JSON.stringify(patch) },
    token
  );
}

// Saved Addresses CRUD
export function fetchAddressesApi(token: string) {
  return request<{ addresses: UserAddress[] }>('/api/addresses', {}, token);
}

export function createAddressApi(
  token: string,
  payload: {
    label: string;
    recipient_name: string;
    phone: string;
    address_line: string;
    landmark?: string | null;
    city: string;
    pincode?: string | null;
    is_default?: boolean;
  }
) {
  return request<{ address: UserAddress; user?: PublicUser }>(
    '/api/addresses',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function updateAddressApi(
  token: string,
  id: string,
  patch: Partial<{
    label: string;
    recipient_name: string;
    phone: string;
    address_line: string;
    landmark: string | null;
    city: string;
    pincode: string | null;
    is_default: boolean;
  }>
) {
  return request<{ address: UserAddress; user?: PublicUser }>(
    `/api/addresses/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
    token
  );
}

export function deleteAddressApi(token: string, id: string) {
  return request<{ ok: boolean; user?: PublicUser }>(
    `/api/addresses/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  );
}

// Wallet
export function fetchWalletApi(token: string) {
  return request<{ wallet_balance: number; transactions: WalletTransaction[] }>(
    '/api/wallet',
    {},
    token
  );
}

export interface PaymentConfigResponse {
  razorpay_enabled: boolean;
  key_id: string | null;
  mode: 'razorpay_test' | 'sandbox';
  banks: string[];
  min_topup: number;
  max_topup: number;
}

export function fetchPaymentConfigApi() {
  return request<PaymentConfigResponse>('/api/payments/config');
}

export function createPaymentOrderApi(
  token: string,
  payload: {
    purpose: 'WALLET_TOPUP' | 'ORDER_PAYMENT';
    amount?: number;
    coupon_code?: string;
    address_id?: string;
    payment_method?: PaymentMethod;
  }
) {
  return request<{
    payment_record_id: string;
    gateway_order_id: string;
    provider: 'RAZORPAY' | 'SANDBOX';
    key_id: string | null;
    amount_inr: number;
    amount_paise: number;
    currency: string;
    purpose: 'WALLET_TOPUP' | 'ORDER_PAYMENT';
  }>(
    '/api/payments/create-order',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function verifyPaymentApi(token: string, payload: Record<string, unknown>) {
  return request<{
    ok: boolean;
    purpose: 'WALLET_TOPUP' | 'ORDER_PAYMENT';
    verified_payment_id: string;
    gateway_payment_id: string;
    method?: string;
    payment_label: string;
    wallet_balance?: number;
    transaction?: WalletTransaction;
    amount_inr?: number;
  }>(
    '/api/payments/verify',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

// Saved Masked Cards (ONLY brand, last4, expiry, holder name, nickname!)
export function fetchSavedCardsApi(token: string) {
  return request<{ cards: SavedCard[] }>('/api/cards', {}, token);
}

export function createSavedCardApi(
  token: string,
  payload: {
    card_brand: 'Visa' | 'Mastercard' | 'RuPay' | 'Amex' | 'Card';
    last4: string;
    exp_month: number;
    exp_year: number;
    holder_name: string;
    nickname?: string | null;
  }
) {
  return request<{ card: SavedCard }>(
    '/api/cards',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function deleteSavedCardApi(token: string, id: string) {
  return request<{ ok: boolean }>(
    `/api/cards/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token
  );
}

// Coupons
export function fetchCouponsApi(subtotal: number, paymentMethod?: PaymentMethod | null) {
  const sp = new URLSearchParams({ subtotal: String(Math.max(0, Math.round(subtotal))) });
  if (paymentMethod) sp.set('payment_method', paymentMethod);
  return request<{ coupons: CouponEvaluation[] }>(`/api/coupons?${sp.toString()}`);
}

export function fetchCartApi(
  token: string,
  options?: { couponCode?: string | null; paymentMethod?: PaymentMethod | null; addressId?: string | null }
) {
  const sp = new URLSearchParams();
  if (options?.couponCode) sp.set('coupon_code', options.couponCode);
  if (options?.paymentMethod) sp.set('payment_method', options.paymentMethod);
  if (options?.addressId) sp.set('address_id', options.addressId);
  const qs = sp.toString();
  return request<{ cart: CartSummary }>(`/api/cart${qs ? `?${qs}` : ''}`, {}, token);
}

export interface CartContextOptions {
  coupon_code?: string | null;
  payment_method?: PaymentMethod | null;
  address_id?: string | null;
}

export function addToCartApi(
  token: string,
  dishId: string,
  quantity = 1,
  options?: CartContextOptions & { set_quantity?: boolean }
) {
  return request<{ ok: boolean; data: { cart: CartSummary } }>(
    '/api/cart',
    {
      method: 'POST',
      body: JSON.stringify({
        dish_id: dishId,
        quantity,
        set_quantity: options?.set_quantity,
        coupon_code: options?.coupon_code ?? undefined,
        payment_method: options?.payment_method ?? undefined,
        address_id: options?.address_id ?? undefined,
      }),
    },
    token
  );
}

export function updateCartItemApi(
  token: string,
  dishId: string,
  quantity: number,
  options?: CartContextOptions
) {
  return request<{ ok: boolean; data?: { cart: CartSummary }; cart?: CartSummary }>(
    `/api/cart/${encodeURIComponent(dishId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        quantity,
        coupon_code: options?.coupon_code ?? undefined,
        payment_method: options?.payment_method ?? undefined,
        address_id: options?.address_id ?? undefined,
      }),
    },
    token
  );
}

export function removeCartItemApi(
  token: string,
  dishId: string,
  options?: CartContextOptions
) {
  const sp = new URLSearchParams();
  if (options?.coupon_code) sp.set('coupon_code', options.coupon_code);
  if (options?.payment_method) sp.set('payment_method', options.payment_method);
  if (options?.address_id) sp.set('address_id', options.address_id);
  const qs = sp.toString();
  return request<{ ok: boolean; cart: CartSummary }>(
    `/api/cart/${encodeURIComponent(dishId)}${qs ? `?${qs}` : ''}`,
    { method: 'DELETE' },
    token
  );
}

export function previewOrderApi(
  token: string,
  options?: { address_id?: string; coupon_code?: string | null; payment_method?: PaymentMethod }
) {
  return request<{ ok: boolean; data: OrderPreview }>(
    '/api/orders/preview',
    { method: 'POST', body: JSON.stringify(options ?? {}) },
    token
  );
}

export function placeOrderApi(
  token: string,
  payload: {
    confirmation_id: string;
    high_value_confirmed?: boolean;
    address_id?: string;
    coupon_code?: string | null;
    payment_method: PaymentMethod;
    upi_app?: string;
    upi_id?: string;
    card_id?: string;
    verified_payment_id?: string;
    payment_label?: string;
  }
) {
  return request<{ ok: boolean; data: { order: Order; wallet_balance?: number } }>(
    '/api/orders',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function fetchOrdersApi(token: string) {
  return request<{ orders: Order[] }>('/api/orders', {}, token);
}

export function cancelOrderApi(token: string, orderId: string) {
  return request<{ ok: boolean; data: { order: Order; refunded_amount?: number; wallet_balance?: number } }>(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    { method: 'POST' },
    token
  );
}

export function resetChatApi(token: string, sessionId: string) {
  return request<{ ok: boolean }>(
    '/api/chat/reset',
    { method: 'POST', body: JSON.stringify({ session_id: sessionId }) },
    token
  );
}

export interface ChatStreamHandlers {
  onToolStart: (data: { id: string; name: string; args: Record<string, unknown> }) => void;
  onToolResult: (data: {
    id: string;
    name: string;
    args: Record<string, unknown>;
    ok: boolean;
    code: string | null;
    summary: string;
    latency_ms: number;
    output: unknown;
  }) => void;
  onDishes: (data: { dishes: RecommendedDishCard[] }) => void;
  onPreview: (data: OrderPreview) => void;
  onOrder: (data: Order) => void;
  onCartUpdated: () => void;
  onQuickActions?: (data: { actions: SupportQuickAction[] }) => void;
  onMessage: (data: { text: string }) => void;
  onError: (data: { error: string; code?: string }) => void;
  onDone: () => void;
}

export async function streamChatApi(
  token: string,
  message: string,
  sessionId: string,
  handlers: ChatStreamHandlers
): Promise<void> {
  const resp = await fetch('/api/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message, session_id: sessionId }),
  });

  if (!resp.ok || !resp.body) {
    const text = await resp.text().catch(() => '');
    let msg = `Could not reach Genie (${resp.status})`;
    let code: string | undefined;
    try {
      const parsed = JSON.parse(text) as { error?: string; code?: string };
      if (parsed.error) msg = parsed.error;
      code = parsed.code;
    } catch {
      if (text) msg = text;
    }
    handlers.onError({ error: msg, code });
    return;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;
    try {
      const parsed = JSON.parse(dataLines.join('\n'));
      switch (eventName) {
        case 'tool_start':
          handlers.onToolStart(parsed);
          break;
        case 'tool_result':
          handlers.onToolResult(parsed);
          break;
        case 'dishes':
          handlers.onDishes(parsed);
          break;
        case 'preview':
          handlers.onPreview(parsed);
          break;
        case 'order':
          handlers.onOrder(parsed);
          break;
        case 'cart_updated':
          handlers.onCartUpdated();
          break;
        case 'quick_actions':
          handlers.onQuickActions?.(parsed);
          break;
        case 'message':
          handlers.onMessage(parsed);
          break;
        case 'error':
          handlers.onError(parsed);
          break;
        case 'done':
          handlers.onDone();
          break;
      }
    } catch {
      // Ignore malformed chunk
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const block = buffer.slice(0, sepIdx).trim();
      buffer = buffer.slice(sepIdx + 2);
      if (block) dispatchBlock(block);
      sepIdx = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim()) {
    dispatchBlock(buffer.trim());
  }
}

export function transcribeAudioApi(audioBase64: string, token: string) {
  return request<{ text: string }>(
    '/api/transcribe',
    {
      method: 'POST',
      body: JSON.stringify({ audio: audioBase64, mime_type: 'audio/wav' }),
    },
    token
  );
}
