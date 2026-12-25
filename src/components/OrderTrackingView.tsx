import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  MapPin,
  Package,
  RotateCcw,
  ShoppingBag,
  Tag,
  XCircle,
} from 'lucide-react';
import type { Order, OrderStatus, PaymentStatus, PublicUser } from '../types';

const STEPS: Array<{ id: OrderStatus; label: string; short: string }> = [
  { id: 'PLACED', label: 'Order Placed', short: 'Placed' },
  { id: 'ACCEPTED', label: 'Confirmed', short: 'Accepted' },
  { id: 'PREPARING', label: 'Preparing', short: 'Cooking' },
  { id: 'OUT_FOR_DELIVERY', label: 'On the Way', short: 'Riding' },
  { id: 'DELIVERED', label: 'Delivered', short: 'Done' },
];

const STATUS_INDEX: Record<OrderStatus, number> = {
  PLACED: 0,
  ACCEPTED: 1,
  PREPARING: 2,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
  CANCELLED: -1,
};

function statusHeadline(status: OrderStatus, etaMinutes: number): string {
  switch (status) {
    case 'PLACED':
      return 'Order received by the kitchen';
    case 'ACCEPTED':
      return 'Restaurant accepted your order';
    case 'PREPARING':
      return 'Freshly cooking your meal';
    case 'OUT_FOR_DELIVERY':
      return `Out for delivery · arriving soon`;
    case 'DELIVERED':
      return 'Delivered — enjoy your meal!';
    case 'CANCELLED':
      return 'Order cancelled';
    default:
      return `Estimated delivery in ~${etaMinutes} mins`;
  }
}

function formatPlacedTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function PaymentBadge({ status }: { status?: PaymentStatus }) {
  const s = status || 'PAID';
  if (s === 'REFUNDED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-[#16A34A]">
        <RotateCcw className="h-2.5 w-2.5" />
        REFUNDED
      </span>
    );
  }
  if (s === 'PENDING_COD') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
        <Clock className="h-2.5 w-2.5" />
        PENDING COD
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-[#16A34A]">
      <CheckCircle2 className="h-2.5 w-2.5" />
      PAID
    </span>
  );
}

function OrderStepBar({ status }: { status: OrderStatus }) {
  if (status === 'CANCELLED') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-[#DC2626]">
        <XCircle className="h-4 w-4 shrink-0" />
        This order was cancelled before delivery.
      </div>
    );
  }

  const currentIdx = STATUS_INDEX[status] ?? 0;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {STEPS.map((step, idx) => {
          const done = idx < currentIdx;
          const active = idx === currentIdx;
          return (
            <div key={step.id} className="flex flex-col items-center text-center gap-1.5">
              <div
                className={`h-2 w-full rounded-full transition-all duration-500 ${
                  done
                    ? 'bg-[#16A34A]'
                    : active
                      ? 'bg-[#FC8019] animate-pulse'
                      : 'bg-slate-200'
                }`}
              />
              <span
                className={`text-[10px] sm:text-xs font-bold leading-tight ${
                  done
                    ? 'text-[#16A34A]'
                    : active
                      ? 'text-[#FC8019]'
                      : 'text-slate-400'
                }`}
              >
                <span className="hidden sm:inline">{step.label}</span>
                <span className="sm:hidden">{step.short}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface Props {
  user: PublicUser | null;
  orders: Order[];
  loading: boolean;
  cancellingId: string | null;
  onBack: () => void;
  onCancelOrder: (orderId: string) => void;
  onOpenAuth: () => void;
}

export function OrderTrackingView({
  user,
  orders,
  loading,
  cancellingId,
  onBack,
  onCancelOrder,
  onOpenAuth,
}: Props) {
  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 sm:px-6 py-16 text-center space-y-4">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-orange-50 text-[#FC8019]">
          <Package className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">Track your orders</h1>
        <p className="text-sm text-slate-500 max-w-sm mx-auto">
          Sign in to view live delivery progress, past orders, and receipts.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onBack}
            className="rounded-full border border-slate-200 px-5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Browse Menu
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            className="rounded-full bg-[#FC8019] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#E86D0A] cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const activeOrders = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED'
  );
  const pastOrders = orders.filter(
    (o) => o.status === 'DELIVERED' || o.status === 'CANCELLED'
  );

  return (
    <div className="mx-auto max-w-[960px] px-4 sm:px-6 pb-24 pt-5 space-y-8">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition hover:text-[#FC8019] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to restaurants
        </button>
      </div>

      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Your Orders
        </h1>
        <p className="text-sm text-slate-500">
          Live status updates automatically for active deliveries.
        </p>
      </div>

      {loading && orders.length === 0 ? (
        <div className="space-y-4">
          <div className="h-56 rounded-3xl bg-slate-100 animate-pulse" />
          <div className="h-32 rounded-3xl bg-slate-100 animate-pulse" />
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-slate-50/70 px-6 py-16 text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white text-slate-400 shadow-xs">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">No orders yet</h2>
          <p className="text-sm text-slate-500 max-w-sm mx-auto">
            Pick a dish from any kitchen and we&apos;ll track every step from flame to doorstep.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-2 rounded-full bg-[#FC8019] px-6 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#E86D0A] cursor-pointer"
          >
            Explore Restaurants
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Active Orders */}
          {activeOrders.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
                Active Delivery ({activeOrders.length})
              </h2>

              {activeOrders.map((order) => {
                const restaurants = Array.from(
                  new Set(order.items.map((i) => i.restaurant_name))
                ).join(', ');
                const Icon =
                  order.status === 'OUT_FOR_DELIVERY'
                    ? Bike
                    : order.status === 'PREPARING'
                      ? ChefHat
                      : Clock;

                return (
                  <article
                    key={order.id}
                    className="overflow-hidden rounded-3xl border border-orange-200 bg-white shadow-md shadow-orange-500/5"
                  >
                    <div className="bg-gradient-to-r from-orange-50 via-amber-50/70 to-white px-5 sm:px-6 py-5 border-b border-orange-100">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FC8019] text-white shadow-sm">
                            <Icon className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="text-base sm:text-lg font-extrabold text-slate-900">
                              {statusHeadline(order.status, order.eta_minutes)}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {restaurants} · Order #{order.id.slice(-8)} · Placed{' '}
                              {formatPlacedTime(order.placed_at)}
                            </p>
                          </div>
                        </div>

                        <div className="rounded-2xl bg-white border border-orange-200 px-3.5 py-2 text-right shadow-xs">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            ETA
                          </p>
                          <p className="text-sm font-extrabold text-[#FC8019] tabular-nums">
                            ~{order.eta_minutes} mins
                          </p>
                        </div>
                      </div>

                      <div className="mt-5">
                        <OrderStepBar status={order.status} />
                      </div>
                    </div>

                    <div className="px-5 sm:px-6 py-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <div className="flex items-start gap-2">
                          <MapPin className="h-4 w-4 shrink-0 text-[#FC8019] mt-0.5" />
                          <span>
                            <strong className="text-slate-900">Delivering to:</strong>{' '}
                            {order.delivery_address}
                          </span>
                        </div>
                        <div className="inline-flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                            <CreditCard className="h-3.5 w-3.5 text-slate-400" />
                            {order.payment_label || order.payment_method}
                          </span>
                          <PaymentBadge status={order.payment_status} />
                        </div>
                      </div>

                      <div className="rounded-2xl bg-slate-50 p-4 space-y-2 text-xs">
                        {order.items.map((item) => (
                          <div key={item.dish_id} className="flex justify-between gap-3">
                            <span className="font-semibold text-slate-800">
                              {item.quantity} × {item.dish_name}
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums shrink-0">
                              ₹{item.line_total.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                        {order.coupon_code && order.coupon_discount > 0 && (
                          <div className="flex justify-between gap-3 text-[#16A34A] font-bold">
                            <span className="inline-flex items-center gap-1">
                              <Tag className="h-3 w-3" />
                              Coupon ({order.coupon_code})
                            </span>
                            <span className="tabular-nums">
                              -₹{order.coupon_discount.toLocaleString('en-IN')}
                            </span>
                          </div>
                        )}
                        <div className="border-t border-slate-200 pt-2 mt-2 flex justify-between text-sm font-extrabold text-slate-900">
                          <span>
                            {order.payment_status === 'PENDING_COD' ? 'Total Due (COD)' : 'Total Paid'}
                          </span>
                          <span className="tabular-nums">
                            ₹{order.total_amount.toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={cancellingId === order.id}
                          onClick={() => onCancelOrder(order.id)}
                          className="rounded-full border border-red-200 bg-white px-4 py-2 text-xs font-bold text-[#DC2626] transition hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                        >
                          {cancellingId === order.id ? 'Cancelling…' : 'Cancel Order'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {/* Past Orders */}
          {pastOrders.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">
                Past Orders ({pastOrders.length})
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pastOrders.map((order) => {
                  const restaurants = Array.from(
                    new Set(order.items.map((i) => i.restaurant_name))
                  ).join(', ');
                  const cancelled = order.status === 'CANCELLED';
                  const refundedWallet =
                    cancelled &&
                    order.payment_method === 'WALLET' &&
                    order.payment_status === 'REFUNDED';

                  return (
                    <article
                      key={order.id}
                      className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-slate-900">
                            {restaurants}
                          </h3>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {formatPlacedTime(order.placed_at)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${
                            cancelled
                              ? 'bg-red-50 text-[#DC2626]'
                              : 'bg-emerald-50 text-[#16A34A]'
                          }`}
                        >
                          {cancelled ? (
                            <XCircle className="h-3 w-3" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {cancelled ? 'Cancelled' : 'Delivered'}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 line-clamp-2">
                        {order.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-slate-600 font-semibold">
                          {order.payment_label || order.payment_method}
                        </span>
                        <PaymentBadge status={order.payment_status} />
                        {order.coupon_code && order.coupon_discount > 0 && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-[#16A34A] tabular-nums">
                            {order.coupon_code} (-₹{order.coupon_discount})
                          </span>
                        )}
                      </div>

                      {refundedWallet && (
                        <p className="rounded-xl bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-[#16A34A] tabular-nums">
                          Refunded ₹{order.total_amount.toLocaleString('en-IN')} to Twiggy Wallet
                        </p>
                      )}

                      <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                        <span className="text-slate-500">Order #{order.id.slice(-8)}</span>
                        <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                          ₹{order.total_amount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
