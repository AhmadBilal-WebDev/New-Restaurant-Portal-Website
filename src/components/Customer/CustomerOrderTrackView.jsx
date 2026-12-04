'use client';

import {
  ArrowLeft,
  BadgeCheck,
  Bike,
  Box,
  Check,
  ChefHat,
  ClipboardList,
  Headphones,
  MapPin,
  MessageCircle,
  PackageCheck,
  Phone,
  RefreshCw,
  Star,
  Store
} from 'lucide-react';

const DELIVERY_STEPS = [
  { key: 'placed', label: 'Order Placed', icon: ClipboardList },
  { key: 'confirmed', label: 'Order Confirmed', icon: Check },
  { key: 'kitchen_accepted', label: 'Kitchen Accepted', icon: ChefHat },
  { key: 'preparing', label: 'Preparing Your Food', icon: ChefHat },
  { key: 'packing', label: 'Packing', icon: Box },
  { key: 'ready', label: 'Ready', icon: PackageCheck },
  { key: 'awaiting_delivery', label: 'Finding Your Rider', icon: Bike },
  { key: 'out_for_delivery', label: 'Out for Delivery', icon: Bike },
  { key: 'delivered', label: 'Delivered', icon: PackageCheck }
];

const PICKUP_STEPS = [
  { key: 'placed', label: 'Order Placed', icon: ClipboardList },
  { key: 'confirmed', label: 'Order Confirmed', icon: Check },
  { key: 'kitchen_accepted', label: 'Kitchen Accepted', icon: ChefHat },
  { key: 'preparing', label: 'Preparing Your Food', icon: ChefHat },
  { key: 'packing', label: 'Packing', icon: Box },
  { key: 'ready', label: 'Ready for Pickup', icon: PackageCheck },
  { key: 'awaiting_delivery', label: 'Ready at Counter', icon: PackageCheck },
  { key: 'delivered', label: 'Picked Up', icon: PackageCheck }
];

function isPickupMode(order) {
  const mode = String(order?.orderMode || order?.channel || '').toLowerCase();
  return mode.includes('pickup') || mode === 'takeaway' || mode === 'take_away';
}

function normalizeStatus(status) {
  const s = String(status || 'received').toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'pending' || s === 'received' || s === 'placed') return 'placed';
  if (s === 'confirmed') return 'confirmed';
  if (s === 'kitchen_accepted' || s === 'kitchenaccepted') return 'kitchen_accepted';
  if (s === 'preparing' || s === 'cooking') return 'preparing';
  if (s === 'packing' || s === 'packed') return 'packing';
  if (s === 'ready') return 'ready';
  if (
    s === 'awaiting_delivery' ||
    s === 'awaiting_rider' ||
    s === 'delivery_assigned' ||
    s === 'rider_assigned'
  ) {
    return 'awaiting_delivery';
  }
  if (
    s === 'out_for_delivery' ||
    s === 'on_the_way' ||
    s === 'on_delivery' ||
    s === 'dispatched'
  ) {
    return 'out_for_delivery';
  }
  if (s === 'delivered' || s === 'completed') return 'delivered';
  if (s === 'cancelled' || s === 'canceled' || s === 'rejected') return 'cancelled';
  return 'placed';
}

function stepIndexForStatus(status, steps) {
  const key = normalizeStatus(status);
  if (key === 'cancelled') return 0;
  // Pickup has no out_for_delivery — treat that as awaiting/ready progress.
  let mapped = key;
  if (key === 'out_for_delivery' && !steps.some((s) => s.key === 'out_for_delivery')) {
    mapped = steps.some((s) => s.key === 'awaiting_delivery') ? 'awaiting_delivery' : 'ready';
  }
  const idx = steps.findIndex((step) => step.key === mapped);
  return idx >= 0 ? idx : 0;
}

function formatOrderWhen(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatTimeOnly(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function buildTimeline(order, currentIdx) {
  const history = Array.isArray(order?.statusHistory) ? order.statusHistory : [];
  if (history.length) {
    return history.map((entry, index) => ({
      id: entry.id || `${entry.status}-${index}`,
      label: String(entry.status || '')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase()),
      at: entry.at || entry.createdAt || entry.time || '',
      note: entry.note || '',
      active: index === history.length - 1
    }));
  }

  const created = order?.createdAt;
  return TRACK_STEPS.slice(0, currentIdx + 1).map((step, index) => ({
    id: step.key,
    label: step.label,
    at: index === 0 ? created : '',
    note: '',
    active: index === currentIdx
  }));
}

function itemLineTotal(item) {
  if (typeof item?.lineTotal === 'number') return item.lineTotal;
  return (Number(item?.price) || 0) * (Number(item?.quantity) || 1);
}

function CustomerOrderTrackView({
  order,
  rider,
  config,
  formatPrice,
  loadingDetail = false,
  onBack,
  onRefresh,
  onReorder,
  onContactSupport
}) {
  if (!order) return null;

  const pickup = isPickupMode(order);
  const TRACK_STEPS = pickup ? PICKUP_STEPS : DELIVERY_STEPS;
  const currentIdx = stepIndexForStatus(order.status, TRACK_STEPS);
  const timeline = buildTimeline(order, currentIdx);
  const etaMins =
    order.prepareStartsInMinutes ||
    order.estimatedMinutes ||
    order.etaMinutes ||
    35;
  const restaurantName = order.branchName || config?.name || 'Restaurant';
  const restaurantLogo = config?.logo || config?.brandLogo || '';
  const address =
    order.deliveryAddress ||
    order.customerAddress ||
    order.selectedArea ||
    'Address not provided';
  const items = Array.isArray(order.items) ? order.items : [];
  const subtotal = order.subtotal || items.reduce((sum, item) => sum + itemLineTotal(item), 0);
  const deliveryFee = order.deliveryFee || 0;
  const total = order.total || order.grandTotal || subtotal + deliveryFee;
  const riderName =
    order.assignedRiderName || rider?.name || 'Rider will be assigned soon';
  const riderPhone = order.assignedRiderPhone || rider?.phone || '';
  const riderImage = order.assignedRiderImage || rider?.image || rider?.photo || '';
  const isLive = !['delivered', 'completed', 'cancelled'].includes(
    String(order.status || '').toLowerCase()
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-bold text-[#666] transition hover:text-[#E51B23]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Orders
      </button>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-['Outfit'] text-2xl font-black tracking-tight text-[#191919] sm:text-[28px]">
            Order #{order.orderNumber || order.orderId}
          </h2>
          <p className="mt-1 text-sm text-[#777]">
            Placed on {formatOrderWhen(order.createdAt)}
          </p>
        </div>
        <div className="inline-flex items-center gap-2 self-start rounded-full border border-[#FFE0C2] bg-[#FFF4E8] px-3.5 py-2 text-xs font-extrabold text-[#E86A17]">
          <span className="h-2 w-2 rounded-full bg-[#E86A17]" />
          {pickup ? `Pickup ready in ~${etaMins} min` : `Estimated Delivery: ${etaMins} min`}
        </div>
      </div>

      {/* Horizontal tracker */}
      <div className="rounded-2xl border border-[#ECECEC] bg-white p-4 sm:p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#555]">
            {isLive ? (
              <>
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </span>
                Live Tracking
              </>
            ) : (
              <span className="capitalize text-[#777]">Status: {order.status}</span>
            )}
            {loadingDetail ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#E51B23]" />
            ) : null}
          </div>
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E8E8E8] px-2.5 py-1.5 text-[11px] font-bold text-[#555] hover:border-[#E51B23]/40 hover:text-[#E51B23]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          ) : null}
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="flex min-w-[640px] items-start justify-between gap-1">
            {TRACK_STEPS.map((step, index) => {
              const Icon = step.icon;
              const done = index < currentIdx;
              const current = index === currentIdx;
              const pending = index > currentIdx;
              return (
                <div key={step.key} className="relative flex flex-1 flex-col items-center">
                  {index < TRACK_STEPS.length - 1 ? (
                    <div
                      className={`absolute top-5 left-[calc(50%+20px)] right-[calc(-50%+20px)] h-[3px] ${
                        index < currentIdx ? 'bg-[#22C55E]' : 'bg-[#E8E8E8]'
                      }`}
                    />
                  ) : null}
                  <div
                    className={`relative z-[1] flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                      done
                        ? 'border-[#22C55E] bg-[#22C55E] text-white'
                        : current
                          ? 'border-[#F47B20] bg-[#F47B20] text-white shadow-md shadow-[#F47B20]/35'
                          : 'border-[#E5E5E5] bg-[#F5F5F5] text-[#A3A3A3]'
                    }`}
                  >
                    {done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                  </div>
                  <p
                    className={`mt-2 max-w-[88px] text-center text-[10px] font-bold leading-snug sm:text-[11px] ${
                      current
                        ? 'text-[#F47B20]'
                        : done
                          ? 'text-[#16A34A]'
                          : pending
                            ? 'text-[#A3A3A3]'
                            : 'text-[#555]'
                    }`}
                  >
                    {step.label}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Left column */}
        <div className="space-y-4 xl:col-span-8">
          {/* Map illustration */}
          <div className="relative overflow-hidden rounded-2xl border border-[#E8E8E8] bg-[#EEF3F0] shadow-sm">
            <div className="absolute inset-0 opacity-40">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_30%,#d7e6dc,transparent_45%),radial-gradient(circle_at_80%_70%,#dce8f2,transparent_40%)]" />
              <div
                className="absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    'linear-gradient(#c9d5ce 1px, transparent 1px), linear-gradient(90deg, #c9d5ce 1px, transparent 1px)',
                  backgroundSize: '28px 28px'
                }}
              />
            </div>

            <div className="relative h-[240px] sm:h-[280px] p-4 sm:p-6">
              <div className="absolute left-[12%] top-[28%] flex flex-col items-center gap-1">
                <div className="rounded-full bg-[#E51B23] p-2.5 text-white shadow-lg shadow-[#E51B23]/30">
                  <Store className="h-4 w-4" />
                </div>
                <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-[#191919] shadow">
                  Restaurant
                </span>
              </div>

              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <path
                  d="M18 35 C 35 20, 55 55, 78 68"
                  fill="none"
                  stroke="#F47B20"
                  strokeWidth="1.2"
                  strokeDasharray="2.5 2"
                  opacity="0.9"
                />
              </svg>

              <div className="absolute left-[48%] top-[42%] -translate-x-1/2">
                <div className="flex flex-col items-center gap-1">
                  <div className="rounded-full bg-[#F47B20] p-2 text-white shadow-lg animate-pulse">
                    <Bike className="h-4 w-4" />
                  </div>
                  <span className="rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-extrabold text-[#E86A17] shadow">
                    {pickup
                      ? `Almost ready ≈ ${Math.max(5, Math.round(etaMins / 2))} min`
                      : `Rider on the way ≈ ${Math.max(8, Math.round(etaMins / 3))} min`}
                  </span>
                </div>
              </div>

              <div className="absolute right-[14%] bottom-[22%] flex flex-col items-center gap-1">
                <div className="rounded-full bg-[#2563EB] p-2.5 text-white shadow-lg">
                  <MapPin className="h-4 w-4" />
                </div>
                <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-[#191919] shadow">
                  {pickup ? 'Pickup Counter' : 'Your Location'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {/* Timeline */}
            <div className="rounded-2xl border border-[#ECECEC] bg-white p-4 shadow-sm">
              <h3 className="text-sm font-black text-[#191919]">Order Timeline</h3>
              <ul className="mt-3 space-y-3">
                {timeline.map((entry) => (
                  <li key={entry.id} className="flex gap-2.5">
                    <div className="mt-1 flex flex-col items-center">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          entry.active ? 'bg-[#F47B20]' : 'bg-[#22C55E]'
                        }`}
                      />
                      <span className="mt-1 w-px flex-1 bg-[#E8E8E8]" />
                    </div>
                    <div
                      className={`min-w-0 flex-1 rounded-xl px-2.5 py-2 ${
                        entry.active ? 'bg-[#FFF4E8]' : 'bg-transparent'
                      }`}
                    >
                      <p
                        className={`text-xs font-bold ${
                          entry.active ? 'text-[#E86A17]' : 'text-[#191919]'
                        }`}
                      >
                        {entry.label}
                      </p>
                      {entry.at ? (
                        <p className="text-[10px] text-[#888]">{formatTimeOnly(entry.at)}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Rider */}
            <div className="rounded-2xl border border-[#ECECEC] bg-white p-4 shadow-sm">
              <h3 className="text-sm font-black text-[#191919]">Rider Details</h3>
              <div className="mt-3 flex items-center gap-3">
                {riderImage ? (
                  <img
                    src={riderImage}
                    alt={riderName}
                    className="h-12 w-12 rounded-full object-cover border border-[#E8E8E8]"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF4E8] text-sm font-black text-[#E86A17]">
                    {(riderName || 'R').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#191919]">{riderName}</p>
                  <p className="text-[11px] text-emerald-600 font-semibold">
                    {rider || order.assignedRiderId ? 'Online' : 'Assigning…'}
                  </p>
                  {(rider?.rating || order.riderRating) && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#555]">
                      <Star className="h-3 w-3 fill-[#F5B82E] text-[#F5B82E]" />
                      {rider?.rating || order.riderRating}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <a
                  href={riderPhone ? `tel:${riderPhone.replace(/\s/g, '')}` : undefined}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[11px] font-extrabold ${
                    riderPhone
                      ? 'bg-[#E51B23] text-white hover:bg-[#C4161E]'
                      : 'pointer-events-none bg-[#F0F0F0] text-[#999]'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" />
                  Call Rider
                </a>
                <button
                  type="button"
                  disabled={!riderPhone}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E8E8E8] px-2 py-2.5 text-[11px] font-extrabold text-[#333] hover:border-[#E51B23]/40 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Chat
                </button>
              </div>
            </div>

            {/* Address */}
            <div className="rounded-2xl border border-[#ECECEC] bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-black text-[#191919]">Delivery Address</h3>
              </div>
              <div className="mt-3 flex gap-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#EEF3F0] text-[#E51B23]">
                  <MapPin className="h-6 w-6" />
                </div>
                <p className="text-xs font-semibold leading-relaxed text-[#444]">{address}</p>
              </div>
              {order.selectedArea ? (
                <p className="mt-2 text-[11px] text-[#888]">Area: {order.selectedArea}</p>
              ) : null}
              <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                  Expected Delivery
                </p>
                <p className="mt-0.5 text-xs font-extrabold text-emerald-800">
                  {isLive ? 'Your order is on the way!' : 'Order completed'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right sidebar */}
        <div className="space-y-4 xl:col-span-4">
          <div className="rounded-2xl border border-[#ECECEC] bg-white p-4 shadow-sm">
            <h3 className="text-sm font-black text-[#191919]">Order Details</h3>
            <div className="mt-3 space-y-3">
              {items.length === 0 ? (
                <p className="text-xs text-[#888]">No items listed for this order.</p>
              ) : (
                items.map((item, index) => (
                  <div
                    key={`${item.productId || item.name}-${index}`}
                    className="flex gap-3 border-b border-[#F3F3F3] pb-3 last:border-0 last:pb-0"
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="h-14 w-14 rounded-xl object-cover border border-[#EFEFEF]"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#FFF5F5] text-[#E51B23]">
                        <Store className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#191919]">{item.name}</p>
                      <p className="text-[11px] text-[#888]">Qty: {item.quantity || 1}</p>
                      {item.variant?.name ? (
                        <p className="text-[10px] text-[#999]">{item.variant.name}</p>
                      ) : null}
                    </div>
                    <p className="shrink-0 text-sm font-black text-[#191919]">
                      {formatPrice?.(itemLineTotal(item))}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 space-y-1.5 border-t border-[#F0F0F0] pt-3 text-xs text-[#666]">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-bold text-[#191919]">{formatPrice?.(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery Fee</span>
                <span className="font-bold text-[#191919]">{formatPrice?.(deliveryFee)}</span>
              </div>
              {(order.tax || 0) > 0 ? (
                <div className="flex justify-between">
                  <span>Tax</span>
                  <span className="font-bold text-[#191919]">{formatPrice?.(order.tax)}</span>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-[#F0F0F0] pt-2 text-sm font-black text-[#191919]">
                <span>Total Amount</span>
                <span className="text-[#E51B23]">{formatPrice?.(total)}</span>
              </div>
            </div>

            {onReorder ? (
              <button
                type="button"
                onClick={() => onReorder(items)}
                className="mt-4 w-full cursor-pointer rounded-xl border border-[#E51B23] py-2.5 text-xs font-extrabold text-[#E51B23] transition hover:bg-[#E51B23] hover:text-white"
              >
                Reorder
              </button>
            ) : null}
          </div>

          <div className="rounded-2xl border border-[#ECECEC] bg-white p-4 shadow-sm">
            <h3 className="text-sm font-black text-[#191919]">Restaurant</h3>
            <div className="mt-3 flex items-center gap-3">
              {restaurantLogo ? (
                <img
                  src={restaurantLogo}
                  alt={restaurantName}
                  className="h-12 w-12 rounded-xl object-cover border border-[#EFEFEF]"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E51B23] text-white">
                  <Store className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-sm font-bold text-[#191919]">
                  <span className="truncate">{restaurantName}</span>
                  <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-500" />
                </p>
                <p className="text-[11px] text-[#888]">
                  {(order.orderMode || 'delivery').toString()} ·{' '}
                  {(order.paymentMethod || 'cod').toString().toUpperCase()}
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#FFD7B8] bg-gradient-to-br from-[#FFF4E8] to-[#FFE8D2] p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#F47B20] text-white shadow-md">
                <Headphones className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[#191919]">Need Help?</h3>
                <p className="mt-0.5 text-[11px] leading-snug text-[#7A5A3A]">
                  Questions about this order? Our support team is here.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onContactSupport}
              className="mt-3 w-full cursor-pointer rounded-xl bg-[#F47B20] py-2.5 text-xs font-extrabold text-white transition hover:bg-[#E06A12]"
            >
              Contact Support
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export {
  CustomerOrderTrackView,
  normalizeStatus,
  stepIndexForStatus,
  DELIVERY_STEPS,
  PICKUP_STEPS
};
