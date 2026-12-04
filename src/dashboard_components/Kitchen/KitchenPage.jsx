'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRestaurant } from '@/contexts/RestaurantContext';
import { getFrontendDomainUrl } from '@/shared/lib/catalogApi';
import {
  getKitchenOrders,
  getRestaurantOrders,
  isPickupOrder,
  kitchenAcceptOrder,
  kitchenMarkReady,
  kitchenMoveToPacking,
  kitchenReleaseOrder,
  kitchenRejectOrder,
  kitchenStartPreparing
} from '@/shared/lib/restaurantOrdersApi';
import { OWNER_ORDERS_REFRESH_EVENT, emitOrdersRefresh } from '@/shared/lib/restaurantNotificationsApi';
import { useAdminNavigate } from '@/dashboard_components/useAdminNavigate';
import { useAdminOrderBridge } from '@/dashboard_components/Layout/adminOrderBridge';
import {
  ensureUnlockListeners,
  playOrderAlertSound,
  unlockOrderAlertSound
} from '@/shared/lib/orderAlertSound';
import {
  getCurrentStaffId,
  getStaffAccess,
  isChefStaff,
  isStaffSession
} from '@/shared/lib/staffAccess';
import {
  CheckCircle2,
  ChefHat,
  Flame,
  Loader2,
  RefreshCw,
  Ban,
  Box,
  Timer,
  Phone,
  Package,
  Activity,
  CircleDot,
  Utensils,
  Users,
  ArrowRight
} from 'lucide-react';

function statusOf(order) {
  return String(order?.status || '').toLowerCase();
}

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function orderTime(order) {
  const raw = order?.createdAtRaw || order?.createdAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatClock(value) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function elapsedLabel(order) {
  const t = orderTime(order);
  if (!t) return '—';
  const mins = Math.max(0, Math.floor((Date.now() - t.getTime()) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function lineName(item) {
  return item?.product?.name || item?.name || 'Item';
}

function variantText(variant) {
  if (!variant) return '';
  return [variant.name, variant.size, variant.portion].filter(Boolean).join(' · ');
}

function itemSummary(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) return `${order?.itemCount || 0} items`;
  const first = items[0];
  const extras = [];
  const v = variantText(first.variant);
  if (v) extras.push(v);
  (first.addons || []).slice(0, 2).forEach((a) => {
    if (a?.name) extras.push(a.name);
  });
  const base = `${Math.max(1, Number(first.quantity) || 1)}× ${lineName(first)}`;
  const more = items.length > 1 ? ` +${items.length - 1} more` : '';
  return extras.length ? `${base} — ${extras.join(' + ')}${more}` : `${base}${more}`;
}

function primaryImage(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  for (const item of items) {
    const img = item?.image || item?.product?.image;
    if (img) return img;
  }
  return '';
}

function stepIndexForStatus(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'received' || s === 'pending' || s === 'confirmed') return 0;
  if (s === 'kitchen_accepted') return 1;
  if (s === 'preparing') return 2;
  if (s === 'packing') return 3;
  if (
    s === 'ready' ||
    s === 'awaiting_delivery' ||
    s === 'out_for_delivery' ||
    s === 'delivered' ||
    s === 'completed'
  ) {
    return 4;
  }
  return 0;
}

const COLUMN_META = {
  incoming: {
    title: 'Incoming',
    hint: 'New orders waiting for acceptance.',
    header: 'bg-[#FF5A1F] text-white',
    wrap: 'bg-[#FFF1EB] border-[#FFD0BC]',
    wrapDark: 'bg-[#2A1610] border-[#5A2E1F]',
    btn: 'bg-[#FF5A1F] hover:bg-[#E04810] text-white',
    badge: 'bg-white/20 text-white'
  },
  accepted: {
    title: 'Accepted',
    hint: 'Order accepted by chef.',
    header: 'bg-[#3B82F6] text-white',
    wrap: 'bg-[#EAF2FF] border-[#BFDBFE]',
    wrapDark: 'bg-[#0F1C33] border-[#1E3A5F]',
    btn: 'bg-[#3B82F6] hover:bg-[#2563EB] text-white',
    badge: 'bg-white/20 text-white'
  },
  preparing: {
    title: 'Preparing',
    hint: 'Cooking in progress.',
    header: 'bg-[#F59E0B] text-white',
    wrap: 'bg-[#FFF7E8] border-[#FDE68A]',
    wrapDark: 'bg-[#2A1F0A] border-[#6B4E12]',
    btn: 'bg-[#F59E0B] hover:bg-[#D97706] text-black',
    badge: 'bg-white/20 text-white'
  },
  packing: {
    title: 'Packing',
    hint: 'Order is being packed.',
    header: 'bg-[#8B5CF6] text-white',
    wrap: 'bg-[#F3EEFF] border-[#DDD6FE]',
    wrapDark: 'bg-[#1C1433] border-[#4C1D95]',
    btn: 'bg-[#8B5CF6] hover:bg-[#7C3AED] text-white',
    badge: 'bg-white/20 text-white'
  },
  ready: {
    title: 'Ready',
    hint: 'Hold here, then release to Orders for rider assign.',
    header: 'bg-[#10B981] text-white',
    wrap: 'bg-[#E9FBF3] border-[#A7F3D0]',
    wrapDark: 'bg-[#0F2A20] border-[#065F46]',
    btn: 'bg-[#10B981] hover:bg-[#059669] text-white',
    badge: 'bg-white/20 text-white'
  }
};

function OrderCard({
  order,
  selected,
  onSelect,
  busy,
  formatPrice,
  action,
  secondaryAction,
  isDark
}) {
  const img = primaryImage(order);
  const phone = order.customerPhone || order.customerContactNumber || '';

  return (
    <button
      type="button"
      onClick={() => onSelect?.(order)}
      className={`w-full text-left rounded-2xl border p-3 shadow-sm transition-all cursor-pointer ${
        selected
          ? 'ring-2 ring-[#FF5A1F]/50 border-[#FF5A1F]/40'
          : isDark
            ? 'border-[#343944] hover:border-[#4A5160]'
            : 'border-white/80 hover:border-[#FF5A1F]/30'
      } ${isDark ? 'bg-[#191B20]' : 'bg-white'}`}
    >
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className={`font-mono text-[12px] font-black ${isDark ? 'text-white' : 'text-[#1A1D23]'}`}>
          {order.orderNumber?.startsWith('#') ? order.orderNumber : `#${order.orderNumber || order.orderId}`}
        </div>
        <div
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
            isDark ? 'bg-[#101216] text-neutral-300' : 'bg-[#F3F4F6] text-[#6B7280]'
          }`}
        >
          <Timer className="h-3 w-3 text-[#FF5A1F]" />
          {elapsedLabel(order)}
        </div>
      </div>

      <div className="flex gap-3">
        {img ? (
          <img
            src={img}
            alt={itemSummary(order)}
            className="h-14 w-14 shrink-0 rounded-xl object-cover border border-black/5"
          />
        ) : (
          <div
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl ${
              isDark ? 'bg-[#101216] text-neutral-500' : 'bg-[#F3F4F6] text-[#9CA3AF]'
            }`}
          >
            <Utensils className="h-5 w-5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div
            className={`text-[12px] font-bold leading-snug line-clamp-2 ${
              isDark ? 'text-neutral-100' : 'text-[#1F2937]'
            }`}
          >
            {itemSummary(order)}
          </div>
          <div
            className={`mt-1.5 text-[11px] font-semibold truncate ${
              isDark ? 'text-neutral-300' : 'text-[#374151]'
            }`}
          >
            {order.customerName || 'Guest'}
          </div>
          {phone ? (
            <div
              className={`mt-0.5 flex items-center gap-1 text-[10px] ${
                isDark ? 'text-neutral-500' : 'text-[#9CA3AF]'
              }`}
            >
              <Phone className="h-3 w-3" />
              <span className="truncate">{phone}</span>
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className={`font-mono text-sm font-black ${isDark ? 'text-white' : 'text-[#111827]'}`}>
          {formatPrice?.(order.total || 0) || `Rs.${order.total || 0}`}
        </div>
        <span
          className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase ${
            isDark ? 'bg-[#101216] text-neutral-400' : 'bg-[#F3F4F6] text-[#6B7280]'
          }`}
        >
          {order.orderMode || order.channel || 'order'}
        </span>
      </div>

      {order.assignedChefId || order.assignedChefName ? (
        <div
          className={`mt-2 inline-flex max-w-full items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
            isDark ? 'bg-sky-500/10 text-sky-300' : 'bg-sky-50 text-sky-700'
          }`}
        >
          <ChefHat className="h-3 w-3 shrink-0" />
          <span className="truncate">Chef: {order.assignedChefName || 'Assigned'}</span>
        </div>
      ) : (
        <div
          className={`mt-2 inline-flex max-w-full items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
            isDark ? 'bg-[#FF5A1F]/10 text-[#FFB08A]' : 'bg-orange-50 text-orange-700'
          }`}
        >
          <Users className="h-3 w-3 shrink-0" />
          <span>Open kitchen</span>
        </div>
      )}

      {order.notes ? (
        <div
          className={`mt-2 rounded-lg px-2 py-1.5 text-[10px] ${
            isDark ? 'bg-amber-500/10 text-amber-300' : 'bg-amber-50 text-amber-700'
          }`}
        >
          Note: {order.notes}
        </div>
      ) : null}

      <div
        className="mt-3 space-y-1.5"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {secondaryAction}
        {action ? (
          <div className="relative">
            {busy ? (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-black/30">
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              </div>
            ) : null}
            {action}
          </div>
        ) : null}
      </div>
    </button>
  );
}

const KitchenPage = () => {
  const { addToast, formatPrice, adminTheme } = useRestaurant();
  const navigateAdmin = useAdminNavigate();
  const { setSelectedOrder } = useAdminOrderBridge();
  const isDark = adminTheme !== 'light';

  const [orders, setOrders] = useState([]);
  const [statsOrders, setStatsOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [acceptMinutes, setAcceptMinutes] = useState({});
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('Items not available');
  const [selectedId, setSelectedId] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [activity, setActivity] = useState([]);

  const seenIdsRef = useRef(new Set());
  const seededRef = useRef(false);
  const addToastRef = useRef(addToast);
  addToastRef.current = addToast;
  const inFlightRef = useRef(false);

  const pushActivity = useCallback((text) => {
    const stamp = formatClock(new Date());
    setActivity((prev) => [{ id: `${Date.now()}-${Math.random()}`, stamp, text }, ...prev].slice(0, 8));
  }, []);

  const loadOrders = useCallback(async ({ silent = false } = {}) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const kitchenPromise = getKitchenOrders({
        frontendDomainUrl: getFrontendDomainUrl()
      });
      const statsPromise = silent
        ? Promise.resolve(null)
        : getRestaurantOrders({
            frontendDomainUrl: getFrontendDomainUrl(),
            branchName: ''
          });

      const [result, statsResult] = await Promise.all([kitchenPromise, statsPromise]);

      if (result.ok) {
        const list = result.orders || [];
        if (seededRef.current) {
          const fresh = list.filter((order) => {
            const id = order.orderId || order.id;
            return id && !seenIdsRef.current.has(id);
          });
          if (fresh.length) {
            void playOrderAlertSound();
            addToastRef.current?.(
              'Kitchen update',
              `${fresh.length} new ticket${fresh.length > 1 ? 's' : ''} received.`,
              'success'
            );
            fresh.forEach((order) => {
              pushActivity(`Order ${order.orderNumber || order.orderId} entered kitchen`);
            });
          }
        }
        list.forEach((order) => {
          const id = order.orderId || order.id;
          if (id) seenIdsRef.current.add(id);
        });
        seededRef.current = true;
        setOrders(list);
        setSelectedId((prev) => {
          if (prev && list.some((o) => (o.orderId || o.id) === prev)) return prev;
          return list[0]?.orderId || list[0]?.id || '';
        });
      } else if (!silent) {
        addToastRef.current?.(
          'Kitchen load failed',
          result.message || 'Could not load kitchen orders.',
          'error'
        );
      }

      if (statsResult?.ok) {
        setStatsOrders(statsResult.orders || []);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
      inFlightRef.current = false;
    }
  }, [pushActivity]);

  useEffect(() => {
    ensureUnlockListeners();
    const unlock = () => void unlockOrderAlertSound();
    window.addEventListener('pointerdown', unlock, true);
    return () => window.removeEventListener('pointerdown', unlock, true);
  }, []);

  useEffect(() => {
    seededRef.current = false;
    seenIdsRef.current = new Set();
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    let timer = null;
    const onRefresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadOrders({ silent: true }), 500);
    };
    window.addEventListener(OWNER_ORDERS_REFRESH_EVENT, onRefresh);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void loadOrders({ silent: true });
    }, 40000);
    const tick = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.clearInterval(poll);
      window.clearInterval(tick);
      window.removeEventListener(OWNER_ORDERS_REFRESH_EVENT, onRefresh);
    };
  }, [loadOrders]);

  const applyOrder = (updated) => {
    if (!updated?.orderId && !updated?.id) return;
    const id = updated.orderId || updated.id;
    setOrders((prev) => {
      const exists = prev.some((o) => (o.orderId || o.id) === id);
      if (!exists) return [updated, ...prev];
      return prev.map((o) => ((o.orderId || o.id) === id ? { ...o, ...updated } : o));
    });
  };

  const runAction = async (orderId, fn, successTitle, activityText) => {
    if (!orderId || busyId) return;
    setBusyId(orderId);
    const result = await fn();
    setBusyId('');
    if (!result.ok) {
      addToast?.(successTitle || 'Action failed', result.message || 'Request failed.', 'error');
      return;
    }
    if (result.order) applyOrder(result.order);
    addToast?.(successTitle || 'Updated', result.message || 'Order updated.', 'success');
    if (activityText) pushActivity(activityText);
    emitOrdersRefresh('kitchen-action');
    void loadOrders({ silent: true });
  };

  const staffId = getCurrentStaffId();
  const chefOnlyView = isStaffSession() && isChefStaff(getStaffAccess()) && Boolean(staffId);

  const visibleOrders = useMemo(() => {
    if (!chefOnlyView) return orders;
    return orders.filter((order) => {
      const assigned = String(order.assignedChefId || '').trim();
      // Open kitchen → every chef; assigned → only that chef
      if (!assigned) return true;
      return assigned === staffId;
    });
  }, [orders, chefOnlyView, staffId]);

  const incoming = visibleOrders.filter((o) => ['confirmed', 'received'].includes(statusOf(o)));
  const accepted = visibleOrders.filter((o) => statusOf(o) === 'kitchen_accepted');
  const preparing = visibleOrders.filter((o) => statusOf(o) === 'preparing');
  const packing = visibleOrders.filter((o) => statusOf(o) === 'packing');
  const ready = visibleOrders.filter((o) => statusOf(o) === 'ready');

  const selectedOrder =
    visibleOrders.find((o) => (o.orderId || o.id) === selectedId) ||
    visibleOrders[0] ||
    null;

  const kitchenTotal =
    incoming.length + accepted.length + preparing.length + packing.length + ready.length;

  const stats = useMemo(() => {
    const source = statsOrders.length ? statsOrders : orders;
    const todayStart = startOfDay();
    let todayTotal = 0;
    let completed = 0;
    for (const order of source) {
      const t = orderTime(order);
      if (!t || t < todayStart) continue;
      todayTotal += 1;
      const st = statusOf(order);
      if (
        ['ready', 'awaiting_delivery', 'delivery_assigned', 'out_for_delivery', 'delivered', 'completed'].includes(
          st
        )
      ) {
        completed += 1;
      }
    }
    const inProgress = incoming.length + accepted.length + preparing.length + packing.length;
    const successRate = todayTotal > 0 ? Math.round((completed / todayTotal) * 100) : 0;
    return { todayTotal, completed, inProgress, successRate };
  }, [
    statsOrders,
    orders,
    incoming.length,
    accepted.length,
    preparing.length,
    packing.length
  ]);

  const progressSteps = useMemo(() => {
    const order = selectedOrder;
    const active = stepIndexForStatus(order?.status);
    return [
      {
        key: 'placed',
        label: 'Order Placed',
        sub: formatClock(order?.createdAtRaw || order?.createdAt),
        done: active >= 0
      },
      {
        key: 'accepted',
        label: 'Accepted',
        sub: order?.kitchenAcceptedAt
          ? formatClock(order.kitchenAcceptedAt)
          : active >= 1
            ? 'Done'
            : 'Pending',
        done: active >= 1
      },
      {
        key: 'preparing',
        label: 'Preparing',
        sub: active === 2 ? 'In Progress' : active > 2 ? 'Done' : 'Pending',
        done: active >= 2,
        current: active === 2
      },
      {
        key: 'packing',
        label: 'Packing',
        sub: active === 3 ? 'In Progress' : active > 3 ? 'Done' : 'Pending',
        done: active >= 3,
        current: active === 3
      },
      {
        key: 'ready',
        label: 'Ready',
        sub: active >= 4 ? 'For Delivery' : 'Pending',
        done: active >= 4,
        current: active === 4
      }
    ];
  }, [selectedOrder, nowTick]);

  const columns = [
    {
      key: 'incoming',
      list: incoming,
      render: (ord) => (
        <OrderCard
          key={ord.orderId}
          order={ord}
          selected={selectedId === ord.orderId}
          onSelect={(o) => setSelectedId(o.orderId || o.id)}
          busy={busyId === ord.orderId}
          formatPrice={formatPrice}
          isDark={isDark}
          secondaryAction={
            <div className="flex items-center gap-2">
              <label
                className={`flex flex-1 items-center gap-1.5 rounded-xl px-2 py-1.5 text-[10px] font-bold ${
                  isDark ? 'bg-[#101216] text-neutral-400' : 'bg-[#F9FAFB] text-[#6B7280]'
                }`}
              >
                <Timer className="h-3 w-3" />
                Prep
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={acceptMinutes[ord.orderId] ?? 15}
                  onChange={(e) =>
                    setAcceptMinutes((prev) => ({
                      ...prev,
                      [ord.orderId]: Math.max(1, Number(e.target.value) || 15)
                    }))
                  }
                  className={`admin-field w-12 rounded-lg px-1.5 py-1 text-[11px] ${
                    isDark ? 'text-white' : 'text-[#111827]'
                  }`}
                />
                min
              </label>
              <button
                type="button"
                onClick={() => setRejectTarget(ord)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-red-300 bg-red-50 text-red-500 cursor-pointer"
                title="Reject"
              >
                <Ban className="h-4 w-4" />
              </button>
            </div>
          }
          action={
            <button
              type="button"
              onClick={() =>
                void runAction(
                  ord.orderId,
                  () =>
                    kitchenAcceptOrder({
                      orderId: ord.orderId,
                      prepareStartsInMinutes: acceptMinutes[ord.orderId] ?? 15,
                      note: 'Waiting for stock',
                      frontendDomainUrl: getFrontendDomainUrl()
                    }),
                  'Kitchen accepted',
                  `Order ${ord.orderNumber} accepted by chef`
                )
              }
              className={`w-full rounded-xl py-2.5 text-[12px] font-black cursor-pointer ${COLUMN_META.incoming.btn}`}
            >
              Accept Order
            </button>
          }
        />
      )
    },
    {
      key: 'accepted',
      list: accepted,
      render: (ord) => (
        <OrderCard
          key={ord.orderId}
          order={ord}
          selected={selectedId === ord.orderId}
          onSelect={(o) => setSelectedId(o.orderId || o.id)}
          busy={busyId === ord.orderId}
          formatPrice={formatPrice}
          isDark={isDark}
          action={
            <button
              type="button"
              onClick={() =>
                void runAction(
                  ord.orderId,
                  () =>
                    kitchenStartPreparing({
                      orderId: ord.orderId,
                      note: 'Started cooking',
                      frontendDomainUrl: getFrontendDomainUrl()
                    }),
                  'Preparing',
                  `Order ${ord.orderNumber} started preparing`
                )
              }
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-black cursor-pointer ${COLUMN_META.accepted.btn}`}
            >
              <Flame className="h-3.5 w-3.5" />
              Start Preparing
            </button>
          }
        />
      )
    },
    {
      key: 'preparing',
      list: preparing,
      render: (ord) => (
        <OrderCard
          key={ord.orderId}
          order={ord}
          selected={selectedId === ord.orderId}
          onSelect={(o) => setSelectedId(o.orderId || o.id)}
          busy={busyId === ord.orderId}
          formatPrice={formatPrice}
          isDark={isDark}
          action={
            <button
              type="button"
              onClick={() =>
                void runAction(
                  ord.orderId,
                  () =>
                    kitchenMoveToPacking({
                      orderId: ord.orderId,
                      note: 'Moved to packing',
                      frontendDomainUrl: getFrontendDomainUrl()
                    }),
                  'Packing',
                  `Order ${ord.orderNumber} moved to packing`
                )
              }
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-black cursor-pointer ${COLUMN_META.preparing.btn}`}
            >
              <Box className="h-3.5 w-3.5" />
              Mark as Packed
            </button>
          }
        />
      )
    },
    {
      key: 'packing',
      list: packing,
      render: (ord) => (
        <OrderCard
          key={ord.orderId}
          order={ord}
          selected={selectedId === ord.orderId}
          onSelect={(o) => setSelectedId(o.orderId || o.id)}
          busy={busyId === ord.orderId}
          formatPrice={formatPrice}
          isDark={isDark}
          action={
            <button
              type="button"
              onClick={() =>
                void runAction(
                  ord.orderId,
                  () =>
                    kitchenMarkReady({
                      orderId: ord.orderId,
                      note: 'Kitchen ready — waiting at Ready desk',
                      frontendDomainUrl: getFrontendDomainUrl()
                    }),
                  'Ready desk',
                  `Order ${ord.orderNumber} moved to Ready desk`
                )
              }
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-black cursor-pointer ${COLUMN_META.packing.btn}`}
            >
              <Package className="h-3.5 w-3.5" />
              Mark as Ready
            </button>
          }
        />
      )
    },
    {
      key: 'ready',
      list: ready,
      render: (ord) => (
        <OrderCard
          key={ord.orderId}
          order={ord}
          selected={selectedId === ord.orderId}
          onSelect={(o) => setSelectedId(o.orderId || o.id)}
          busy={busyId === ord.orderId}
          formatPrice={formatPrice}
          isDark={isDark}
          action={
            <button
              type="button"
              disabled={Boolean(busyId)}
              onClick={() =>
                void (async () => {
                  const orderId = ord.orderId || ord.id;
                  if (!orderId || busyId) return;
                  setBusyId(orderId);
                  const result = await kitchenReleaseOrder({
                    orderId,
                    note: 'Released from kitchen to main orders — ready for rider assign',
                    frontendDomainUrl: getFrontendDomainUrl()
                  });
                  setBusyId('');
                  if (!result.ok) {
                    addToast?.(
                      'Release failed',
                      result.message || 'Could not release order to Orders.',
                      'error'
                    );
                    return;
                  }
                  setSelectedOrder?.(result.order || ord);
                  emitOrdersRefresh('kitchen-release');
                  addToast?.(
                    'Released to Orders',
                    result.message ||
                      (isPickupOrder(ord)
                        ? `${ord.orderNumber} → Orders · complete pickup.`
                        : `${ord.orderNumber} → Orders · assign rider next.`),
                    'success'
                  );
                  void loadOrders({ silent: true });
                  navigateAdmin('orders');
                })()
              }
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-black cursor-pointer disabled:opacity-60 ${COLUMN_META.ready.btn}`}
            >
              {busyId === ord.orderId ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowRight className="h-3.5 w-3.5" />
              )}
              {isPickupOrder(ord) ? 'Release to Orders · Pickup' : 'Release to Orders · Assign Rider'}
            </button>
          }
        />
      )
    }
  ];

  const panelBg = isDark ? 'bg-[#14161B] border-[#292D35]' : 'bg-white border-[#E5E7EB]';
  const pageText = isDark ? 'text-white' : 'text-[#111827]';
  const muted = isDark ? 'text-neutral-400' : 'text-[#6B7280]';

  return (
    <div
      className={`mx-auto max-w-[1600px] space-y-4 p-3 sm:space-y-5 sm:p-5 lg:p-6 ${
        isDark ? '' : ''
      }`}
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FF5A1F]/15 text-[#FF5A1F]">
            <ChefHat className="h-5 w-5" />
          </div>
          <div>
            <h2 className={`text-xl font-black tracking-tight sm:text-2xl ${pageText}`}>
              Kitchen Display
            </h2>
            <p className={`mt-0.5 text-xs sm:text-sm ${muted}`}>
              Manage orders & keep the kitchen running smoothly.
              {chefOnlyView
                ? ' Showing your assigned tickets + open kitchen.'
                : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders()}
          disabled={refreshing || loading}
          className={`inline-flex items-center gap-1.5 self-start rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-60 sm:self-auto ${
            isDark
              ? 'border-[#292D35] bg-[#191B20] text-neutral-300 hover:text-white'
              : 'border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F9FAFB]'
          }`}
        >
          {refreshing || loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5A1F]" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 text-[#FF5A1F]" />
          )}
          Refresh
        </button>
      </div>

      {/* Progress tracker */}
      <div
        className={`flex flex-col gap-3 rounded-2xl border p-3 shadow-sm lg:flex-row lg:items-stretch lg:gap-4 lg:p-4 ${panelBg}`}
      >
        <div className="flex shrink-0 items-center gap-3 rounded-2xl bg-gradient-to-br from-[#FF5A1F] to-[#E04810] px-4 py-3 text-white shadow-md lg:min-w-[170px] lg:flex-col lg:items-start lg:justify-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20">
            <ChefHat className="h-5 w-5" />
          </div>
          <div>
            <div className="font-mono text-2xl font-black leading-none">{kitchenTotal}</div>
            <div className="mt-1 text-[11px] font-semibold text-white/90">
              Total Orders in Kitchen
            </div>
          </div>
        </div>

        <div className="min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <div className="flex min-w-[560px] items-center justify-between gap-1 px-1 py-1 sm:min-w-0 sm:px-2">
            {progressSteps.map((step, idx) => {
              const lastDone = progressSteps.reduce(
                (acc, s, i) => (s.done ? i : acc),
                -1
              );
              const active = Boolean(step.current) || (step.done && idx === lastDone);
              return (
                <div key={step.key} className="flex flex-1 items-center">
                  <div className="flex min-w-0 flex-col items-center text-center">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-[11px] font-black ${
                        step.done
                          ? 'border-[#FF5A1F] bg-[#FF5A1F] text-white'
                          : isDark
                            ? 'border-[#3A3F4A] bg-[#191B20] text-neutral-500'
                            : 'border-[#E5E7EB] bg-white text-[#9CA3AF]'
                      } ${active ? 'ring-4 ring-[#FF5A1F]/20' : ''}`}
                    >
                      {step.done ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                    </div>
                    <div
                      className={`mt-1.5 text-[10px] font-black sm:text-[11px] ${
                        step.done ? 'text-[#FF5A1F]' : muted
                      }`}
                    >
                      {step.label}
                    </div>
                    <div className={`text-[9px] sm:text-[10px] ${muted}`}>{step.sub}</div>
                  </div>
                  {idx < progressSteps.length - 1 ? (
                    <div
                      className={`mx-1 h-0.5 flex-1 rounded-full sm:mx-2 ${
                        progressSteps[idx + 1].done || step.done
                          ? 'bg-[#FF5A1F]'
                          : isDark
                            ? 'bg-[#2A2F38]'
                            : 'bg-[#E5E7EB]'
                      }`}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          {selectedOrder ? (
            <div className={`mt-1 px-2 text-[10px] sm:text-[11px] ${muted}`}>
              Tracking{' '}
              <span className={`font-mono font-bold ${isDark ? 'text-white' : 'text-[#111827]'}`}>
                {selectedOrder.orderNumber}
              </span>
              {' · '}
              {selectedOrder.customerName || 'Guest'}
            </div>
          ) : (
            <div className={`mt-1 px-2 text-[10px] ${muted}`}>Select a ticket to track progress</div>
          )}
        </div>
      </div>

      {/* Kanban */}
      {loading ? (
        <div className={`rounded-2xl border py-16 text-center text-sm ${panelBg} ${muted}`}>
          <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-[#FF5A1F]" />
          Loading kitchen queue…
        </div>
      ) : (
        <div className="-mx-3 flex gap-3 overflow-x-auto px-3 pb-2 snap-x snap-mandatory sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 sm:snap-none xl:grid-cols-5">
          {columns.map((col) => {
            const meta = COLUMN_META[col.key];
            return (
              <div
                key={col.key}
                className={`w-[280px] shrink-0 snap-start overflow-hidden rounded-2xl border shadow-sm sm:w-auto ${
                  isDark ? meta.wrapDark : meta.wrap
                }`}
              >
                <div className={`flex items-start justify-between gap-2 px-3 py-3 ${meta.header}`}>
                  <div className="min-w-0">
                    <div className="text-sm font-black">{meta.title}</div>
                    <div className="mt-0.5 text-[10px] font-medium text-white/85 leading-snug">
                      {meta.hint}
                    </div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${meta.badge}`}>
                    {col.list.length}
                  </span>
                </div>
                <div className="space-y-3 p-3 min-h-[220px]">
                  {col.list.length === 0 ? (
                    <div
                      className={`rounded-xl border border-dashed py-10 text-center text-xs ${
                        isDark
                          ? 'border-[#3A3F4A] text-neutral-500'
                          : 'border-black/10 text-[#9CA3AF]'
                      }`}
                    >
                      No tickets
                    </div>
                  ) : (
                    col.list.map((ord) => col.render(ord))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bottom panels */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Order details */}
        <div className={`rounded-2xl border p-4 shadow-sm ${panelBg}`}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className={`text-sm font-black ${pageText}`}>Order Details</h3>
            <CircleDot className="h-4 w-4 text-[#FF5A1F]" />
          </div>
          {selectedOrder ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                {primaryImage(selectedOrder) ? (
                  <img
                    src={primaryImage(selectedOrder)}
                    alt=""
                    className="h-14 w-14 rounded-xl object-cover"
                  />
                ) : (
                  <div
                    className={`flex h-14 w-14 items-center justify-center rounded-xl ${
                      isDark ? 'bg-[#101216]' : 'bg-[#F3F4F6]'
                    }`}
                  >
                    <Utensils className="h-5 w-5 text-[#FF5A1F]" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className={`font-mono text-sm font-black ${pageText}`}>
                    {selectedOrder.orderNumber}
                  </div>
                  <div className={`truncate text-xs font-semibold ${muted}`}>
                    {itemSummary(selectedOrder)}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className={`rounded-xl px-2.5 py-2 ${isDark ? 'bg-[#101216]' : 'bg-[#F9FAFB]'}`}>
                  <div className={muted}>Customer</div>
                  <div className={`mt-0.5 font-bold ${pageText}`}>
                    {selectedOrder.customerName || 'Guest'}
                  </div>
                </div>
                <div className={`rounded-xl px-2.5 py-2 ${isDark ? 'bg-[#101216]' : 'bg-[#F9FAFB]'}`}>
                  <div className={muted}>Phone</div>
                  <div className={`mt-0.5 font-bold ${pageText}`}>
                    {selectedOrder.customerPhone || selectedOrder.customerContactNumber || '—'}
                  </div>
                </div>
                <div className={`rounded-xl px-2.5 py-2 ${isDark ? 'bg-[#101216]' : 'bg-[#F9FAFB]'}`}>
                  <div className={muted}>Time</div>
                  <div className={`mt-0.5 font-bold ${pageText}`}>
                    {formatClock(selectedOrder.createdAtRaw || selectedOrder.createdAt)}
                  </div>
                </div>
                <div className={`rounded-xl px-2.5 py-2 ${isDark ? 'bg-[#101216]' : 'bg-[#F9FAFB]'}`}>
                  <div className={muted}>Total</div>
                  <div className={`mt-0.5 font-mono font-black ${pageText}`}>
                    {formatPrice?.(selectedOrder.total || 0)}
                  </div>
                </div>
              </div>
              {(selectedOrder.items || []).length > 0 ? (
                <div className="max-h-28 space-y-1.5 overflow-y-auto no-scrollbar">
                  {(selectedOrder.items || []).map((item) => (
                    <div
                      key={item.id || item.name}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[11px] ${
                        isDark ? 'bg-[#101216]' : 'bg-[#F9FAFB]'
                      }`}
                    >
                      <span className={`truncate font-semibold ${pageText}`}>
                        {item.quantity}× {lineName(item)}
                        {variantText(item.variant) ? ` (${variantText(item.variant)})` : ''}
                      </span>
                      <span className={`shrink-0 font-mono ${muted}`}>
                        {formatPrice?.(lineTotalSafe(item))}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className={`py-8 text-center text-xs ${muted}`}>No order selected</div>
          )}
        </div>

        {/* Today's performance */}
        <div className={`rounded-2xl border p-4 shadow-sm ${panelBg}`}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className={`text-sm font-black ${pageText}`}>Today&apos;s Performance</h3>
            <Activity className="h-4 w-4 text-[#3B82F6]" />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'Total Orders', value: stats.todayTotal, color: 'text-[#FF5A1F]' },
              { label: 'Completed', value: stats.completed, color: 'text-[#10B981]' },
              { label: 'In Progress', value: stats.inProgress, color: 'text-[#F59E0B]' },
              { label: 'Success Rate', value: `${stats.successRate}%`, color: 'text-[#3B82F6]' }
            ].map((m) => (
              <div
                key={m.label}
                className={`rounded-xl px-3 py-3 ${isDark ? 'bg-[#101216]' : 'bg-[#F9FAFB]'}`}
              >
                <div className={`text-[10px] font-bold uppercase tracking-wide ${muted}`}>
                  {m.label}
                </div>
                <div className={`mt-1 font-mono text-xl font-black ${m.color}`}>{m.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Live activity */}
        <div className={`rounded-2xl border p-4 shadow-sm ${panelBg}`}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className={`text-sm font-black ${pageText}`}>Live Activity</h3>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#10B981]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
              Live
            </span>
          </div>
          <div className="space-y-0">
            {activity.length === 0 ? (
              <div className={`py-8 text-center text-xs ${muted}`}>
                Actions will appear here in real time
              </div>
            ) : (
              activity.map((row, idx) => (
                <div key={row.id} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span className="mt-1 h-2 w-2 rounded-full bg-[#FF5A1F]" />
                    {idx < activity.length - 1 ? (
                      <span
                        className={`w-px flex-1 ${isDark ? 'bg-[#2A2F38]' : 'bg-[#E5E7EB]'}`}
                      />
                    ) : null}
                  </div>
                  <div className="pb-3">
                    <div className={`text-[10px] font-bold ${muted}`}>{row.stamp}</div>
                    <div className={`text-[12px] font-semibold leading-snug ${pageText}`}>
                      {row.text}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {rejectTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#292D35] bg-[#191B20] p-5">
            <h3 className="text-base font-black text-white">Reject kitchen order</h3>
            <p className="text-xs text-neutral-400">{rejectTarget.orderNumber}</p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              className="admin-field w-full rounded-xl px-3 py-2 text-sm"
              placeholder="Items not available"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="flex-1 rounded-xl border border-[#292D35] py-2.5 text-xs font-bold text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  const id = rejectTarget.orderId;
                  const number = rejectTarget.orderNumber;
                  setRejectTarget(null);
                  void runAction(
                    id,
                    () =>
                      kitchenRejectOrder({
                        orderId: id,
                        reason: rejectReason.trim() || 'Items not available',
                        frontendDomainUrl: getFrontendDomainUrl()
                      }),
                    'Rejected',
                    `Order ${number} rejected`
                  );
                }}
                className="flex-1 rounded-xl bg-red-500 py-2.5 text-xs font-black text-white cursor-pointer"
              >
                Reject
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

function lineTotalSafe(item) {
  if (typeof item?.totalPrice === 'number') return item.totalPrice;
  if (typeof item?.lineTotal === 'number') return item.lineTotal;
  return (Number(item?.unitPrice) || Number(item?.price) || 0) * (Number(item?.quantity) || 1);
}

export { KitchenPage };
