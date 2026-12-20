'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRestaurant } from '@/contexts/RestaurantContext';
import { useBranchScope } from '@/shared/lib/useBranchScope';
import { getFrontendDomainUrl } from '@/shared/lib/catalogApi';
import {
  acceptOrderDelivery,
  getRestaurantOrdersForBranches,
  markOrderDelivered,
  rejectOrderDelivery
} from '@/shared/lib/restaurantOrdersApi';
import {
  formatEtaLabel,
  getOrderTracking,
  normalizeTracking
} from '@/shared/lib/deliveryTrackingApi';
import { useRiderLocationPublisher } from '@/shared/lib/useRiderLocationPublisher';
import { requestCurrentPosition } from '@/shared/lib/geolocation';
import { OWNER_ORDERS_REFRESH_EVENT, emitOrdersRefresh } from '@/shared/lib/restaurantNotificationsApi';
import {
  ensureUnlockListeners,
  playOrderAlertSound,
  unlockOrderAlertSound
} from '@/shared/lib/orderAlertSound';
import {
  getCurrentStaffId,
  getStaffAccess,
  isDeliveryStaff,
  isStaffSession
} from '@/shared/lib/staffAccess';
import { DeliveryTrackingMap } from '@/components/DeliveryTrackingMap';
import {
  Ban,
  Bike,
  CheckCircle2,
  Clock3,
  CreditCard,
  Loader2,
  MapPin,
  Navigation,
  Package,
  Phone,
  Radio,
  RefreshCw,
  Route,
  ShoppingBag,
  Timer,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X
} from 'lucide-react';

function statusOf(order) {
  return String(order?.status || '').toLowerCase();
}

function orderItemsCount(order) {
  if (typeof order?.itemCount === 'number' && order.itemCount > 0) return order.itemCount;
  if (Array.isArray(order?.items)) {
    return order.items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
  }
  return 0;
}

function relativeTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return date.toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
}

function paymentLabel(method) {
  const value = String(method || 'cod').toLowerCase();
  if (value === 'cod' || value.includes('cash')) return 'COD';
  if (value.includes('card')) return 'Card';
  if (value.includes('wallet')) return 'Wallet';
  return value.toUpperCase() || 'COD';
}

function PipelineDonut({ awaiting, enRoute, done }) {
  const total = Math.max(awaiting + enRoute + done, 1);
  const r = 42;
  const c = 2 * Math.PI * r;
  const segments = [
    { value: awaiting, color: '#818CF8', label: 'Awaiting' },
    { value: enRoute, color: '#FBBF24', label: 'En route' },
    { value: done, color: '#60A5FA', label: 'Done' }
  ];
  let offset = 0;

  return (
    <div className="flex items-center gap-5">
      <div className="relative h-[108px] w-[108px] shrink-0">
        <svg viewBox="0 0 108 108" className="h-full w-full -rotate-90">
          <circle cx="54" cy="54" r={r} fill="none" stroke="#23262E" strokeWidth="12" />
          {segments.map((seg) => {
            const len = (seg.value / total) * c;
            const dash = `${len} ${c - len}`;
            const el = (
              <circle
                key={seg.label}
                cx="54"
                cy="54"
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth="12"
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="text-xl font-black text-white">{awaiting + enRoute + done}</div>
          <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
            Tickets
          </div>
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-2.5">
        {segments.map((seg) => {
          const pct = Math.round((seg.value / total) * 100);
          return (
            <div key={seg.label}>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-bold text-neutral-300">{seg.label}</span>
                <span className="font-mono font-bold text-white">
                  {seg.value} · {pct}%
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#23262E]">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, background: seg.color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VolumeBars({ buckets }) {
  const max = Math.max(...buckets.map((b) => b.value), 1);
  return (
    <div className="flex h-[120px] items-end gap-2">
      {buckets.map((bucket) => (
        <div key={bucket.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          <span className="font-mono text-[10px] font-bold text-neutral-400">{bucket.value}</span>
          <div className="flex w-full flex-1 items-end">
            <div
              className="w-full rounded-t-md bg-gradient-to-t from-[#FF5A1F]/90 to-[#FF8A4C] transition-all duration-500"
              style={{ height: `${Math.max(bucket.value > 0 ? 8 : 2, (bucket.value / max) * 100)}%` }}
              title={`${bucket.label}: ${bucket.value}`}
            />
          </div>
          <span className="text-[9px] font-bold uppercase tracking-wide text-neutral-500">
            {bucket.label}
          </span>
        </div>
      ))}
    </div>
  );
}

const COLUMN_META = {
  awaiting: {
    title: 'Awaiting Accept',
    hint: 'Assigned tickets — accept to start GPS',
    accent: 'from-indigo-500/20 via-indigo-500/5 to-transparent',
    header: 'text-indigo-300',
    badge: 'bg-indigo-500/20 text-indigo-200 border-indigo-500/30',
    bar: 'bg-indigo-400'
  },
  enRoute: {
    title: 'Out for Delivery',
    hint: 'Live tracking · mark when handed over',
    accent: 'from-amber-500/20 via-amber-500/5 to-transparent',
    header: 'text-amber-300',
    badge: 'bg-amber-500/20 text-amber-100 border-amber-500/30',
    bar: 'bg-amber-400'
  },
  done: {
    title: 'Completed',
    hint: 'Recently delivered tickets',
    accent: 'from-sky-500/20 via-sky-500/5 to-transparent',
    header: 'text-sky-300',
    badge: 'bg-sky-500/20 text-sky-100 border-sky-500/30',
    bar: 'bg-sky-400'
  }
};

const DeliveryOpsPage = () => {
  const { addToast, formatPrice, adminTheme } = useRestaurant();
  const isLight = adminTheme === 'light';
  const { liveBranches, activeBranchFilter, isAllBranches } = useBranchScope();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('Unable to deliver');
  const [trackOrderId, setTrackOrderId] = useState('');
  const [trackSnapshot, setTrackSnapshot] = useState(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const seenAssignedRef = useRef(new Set());
  const seededRef = useRef(false);

  const resolveBranchApiName = useCallback((branch) => {
    if (!branch) return '';
    return (
      branch.shortName ||
      branch.branchCode ||
      branch.city ||
      branch.branchName ||
      branch.name ||
      ''
    ).trim();
  }, []);

  const branchNames = useMemo(() => {
    if (isAllBranches) return liveBranches.map(resolveBranchApiName).filter(Boolean);
    const active = liveBranches.find((b) => b.id === activeBranchFilter);
    const name = resolveBranchApiName(active);
    return name ? [name] : [];
  }, [liveBranches, activeBranchFilter, isAllBranches, resolveBranchApiName]);

  const addToastRef = useRef(addToast);
  addToastRef.current = addToast;
  const inFlightRef = useRef(false);
  const branchNamesRef = useRef(branchNames);
  branchNamesRef.current = branchNames;

  const staffId = getCurrentStaffId();
  const riderOnlyView =
    isStaffSession() && isDeliveryStaff(getStaffAccess()) && Boolean(staffId);

  const loadOrders = useCallback(async ({ silent = false } = {}) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const result = await getRestaurantOrdersForBranches({
        frontendDomainUrl: getFrontendDomainUrl(),
        branchNames: branchNamesRef.current
      });
      if (result.ok) {
        const list = (result.orders || []).filter((o) => {
          const s = statusOf(o);
          return (
            s === 'delivery_assigned' ||
            s === 'out_for_delivery' ||
            s === 'delivered'
          );
        });
        if (seededRef.current) {
          const fresh = list.filter((o) => {
            const id = o.orderId || o.id;
            return id && statusOf(o) === 'delivery_assigned' && !seenAssignedRef.current.has(id);
          });
          if (fresh.length) {
            void playOrderAlertSound();
            addToastRef.current?.(
              'New delivery ticket',
              `${fresh.length} order${fresh.length > 1 ? 's' : ''} ready for rider accept.`,
              'success'
            );
          }
        }
        list.forEach((o) => {
          if (statusOf(o) === 'delivery_assigned') {
            const id = o.orderId || o.id;
            if (id) seenAssignedRef.current.add(id);
          }
        });
        seededRef.current = true;
        setOrders(list);
      } else if (!silent) {
        addToastRef.current?.(
          'Delivery load failed',
          result.message || 'Could not load orders.',
          'error'
        );
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    ensureUnlockListeners();
    const unlock = () => void unlockOrderAlertSound();
    window.addEventListener('pointerdown', unlock, true);
    return () => window.removeEventListener('pointerdown', unlock, true);
  }, []);

  const branchKey = branchNames.join('|');
  useEffect(() => {
    seededRef.current = false;
    seenAssignedRef.current = new Set();
    void loadOrders();
  }, [loadOrders, branchKey]);

  useEffect(() => {
    let timer = null;
    const onRefresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadOrders({ silent: true }), 800);
    };
    window.addEventListener(OWNER_ORDERS_REFRESH_EVENT, onRefresh);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void loadOrders({ silent: true });
    }, 40000);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener(OWNER_ORDERS_REFRESH_EVENT, onRefresh);
    };
  }, [loadOrders]);

  const visibleOrders = useMemo(() => {
    if (!riderOnlyView) return orders;
    return orders.filter((order) => {
      const s = statusOf(order);
      const assigned = String(order.assignedRiderId || '').trim();
      if (s === 'delivery_assigned') {
        if (!assigned) return true;
        return assigned === staffId;
      }
      if (s === 'out_for_delivery' || s === 'delivered') {
        if (!assigned) return true;
        return assigned === staffId;
      }
      return false;
    });
  }, [orders, riderOnlyView, staffId]);

  const liveOrderIds = useMemo(
    () =>
      visibleOrders
        .filter((o) => statusOf(o) === 'out_for_delivery')
        .map((o) => o.orderId)
        .filter(Boolean),
    [visibleOrders]
  );

  const socketHintsByOrderId = useMemo(() => {
    if (!trackSnapshot?.orderId || !trackSnapshot?.socket) return {};
    return { [trackSnapshot.orderId]: trackSnapshot.socket };
  }, [trackSnapshot]);

  const { publishing, lastFix, socketConnected } = useRiderLocationPublisher({
    orderIds: liveOrderIds,
    enabled: liveOrderIds.length > 0,
    socketHintsByOrderId,
    clientHints: trackSnapshot?.clientHints || null,
    frontendDomainUrl: getFrontendDomainUrl(),
    onError: (message) => {
      if (message) {
        addToastRef.current?.('GPS', message, 'error');
      }
    },
    onLocation: (fix, tracking) => {
      if (!trackOrderId) return;
      if (tracking) {
        if (tracking.orderId && tracking.orderId !== trackOrderId) return;
        setTrackSnapshot(tracking);
        return;
      }
      // Local GPS fix while socket path has no tracking snapshot yet.
      if (!fix) return;
      setTrackSnapshot((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          riderLocation: {
            ...(prev.riderLocation || {}),
            latitude: fix.latitude,
            longitude: fix.longitude,
            heading: fix.heading,
            speed: fix.speed,
            accuracy: fix.accuracy,
            updatedAt: new Date().toISOString()
          }
        };
      });
    }
  });

  const openTracking = async (orderId) => {
    if (!orderId) return;
    setTrackOrderId(orderId);
    setTrackLoading(true);
    const result = await getOrderTracking({
      orderId,
      frontendDomainUrl: getFrontendDomainUrl()
    });
    setTrackLoading(false);
    if (result.ok && result.tracking) {
      setTrackSnapshot(result.tracking);
      return;
    }
    const order = visibleOrders.find((o) => o.orderId === orderId);
    if (order) {
      setTrackSnapshot(
        normalizeTracking({
          active: statusOf(order) === 'out_for_delivery',
          status: order.status,
          orderId: order.orderId,
          orderNumber: order.orderNumber,
          assignedRiderId: order.assignedRiderId,
          assignedRiderName: order.assignedRiderName,
          assignedRiderImage:
            order.assignedRiderImage ||
            order.rider?.profilePitcher ||
            order.rider?.profilePicture ||
            order.rider?.image ||
            '',
          customerName: order.customerName || '',
          customerGender: order.customerGender || order.customer?.gender || '',
          customerImage:
            order.customerImage ||
            order.customer?.profilePitcher ||
            order.customer?.profilePicture ||
            '',
          branchName: order.branchName || '',
          branchImage: order.branchImage || order.branch?.image || order.branch?.logo || '',
          destination: {
            latitude: order.latitude,
            longitude: order.longitude,
            address: order.customerAddress || order.deliveryAddress,
            name: order.customerName || ''
          },
          pickup: {
            latitude: order.pickupLatitude,
            longitude: order.pickupLongitude,
            label: order.branchName,
            image: order.branchImage || order.branch?.image || order.branch?.logo || ''
          },
          riderLocation: order.riderLocation,
          route: order.deliveryRoute
        })
      );
    } else {
      addToast?.('Tracking', result.message || 'Could not load tracking.', 'error');
      setTrackOrderId('');
    }
  };

  useEffect(() => {
    if (!trackOrderId) return undefined;
    let cancelled = false;
    let timer = null;

    const refresh = async () => {
      const result = await getOrderTracking({
        orderId: trackOrderId,
        frontendDomainUrl: getFrontendDomainUrl()
      });
      if (!cancelled && result.ok && result.tracking) {
        setTrackSnapshot(result.tracking);
      }
    };

    const schedule = () => {
      if (cancelled) return;
      // Socket publishing live → light safety poll. Otherwise faster HTTP fallback.
      const delay = socketConnected ? 60000 : 15000;
      timer = window.setTimeout(async () => {
        if (cancelled) return;
        if (document.visibilityState !== 'hidden') {
          await refresh();
        }
        schedule();
      }, delay);
    };

    schedule();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [trackOrderId, socketConnected]);

  const runAction = async (orderId, fn, title) => {
    if (!orderId || busyId) return;
    setBusyId(orderId);
    const result = await fn();
    setBusyId('');
    if (!result.ok) {
      addToast?.(title || 'Failed', result.message || 'Request failed.', 'error');
      return;
    }
    addToast?.(title || 'Updated', result.message || 'Order updated.', 'success');
    if (result.tracking) {
      setTrackSnapshot(normalizeTracking({ tracking: result.tracking }));
      setTrackOrderId(orderId);
    }
    if (String(title || '').toLowerCase() === 'delivered' && trackOrderId === orderId) {
      setTrackOrderId('');
      setTrackSnapshot(null);
    }
    emitOrdersRefresh('delivery-action');
    void loadOrders({ silent: true });
  };

  const handleAccept = async (order) => {
    const orderId = order.orderId;
    if (!orderId || busyId) return;
    setBusyId(orderId);

    const position = await requestCurrentPosition();
    const locationBody = position.ok
      ? {
          latitude: Number(position.latitude),
          longitude: Number(position.longitude),
          accuracy: position.accuracy,
          heading: 0,
          speed: 0
        }
      : {};

    if (!position.ok) {
      addToast?.(
        'GPS optional',
        position.message || 'Accepting without live GPS — enable location when possible.',
        'info'
      );
    }

    const result = await acceptOrderDelivery({
      orderId,
      note: 'Accepted for delivery',
      ...locationBody,
      frontendDomainUrl: getFrontendDomainUrl()
    });
    setBusyId('');

    if (!result.ok) {
      addToast?.('Accept failed', result.message || 'Could not accept ride.', 'error');
      return;
    }

    addToast?.('Out for delivery', result.message || 'Tracking started.', 'success');
    if (result.tracking) {
      setTrackSnapshot(normalizeTracking({ tracking: result.tracking }));
      setTrackOrderId(orderId);
    } else {
      void openTracking(orderId);
    }
    emitOrdersRefresh('delivery-accept');
    void loadOrders({ silent: true });
  };

  const awaitingAccept = visibleOrders.filter((o) => statusOf(o) === 'delivery_assigned');
  const outForDelivery = visibleOrders.filter((o) => statusOf(o) === 'out_for_delivery');
  const delivered = visibleOrders.filter((o) => statusOf(o) === 'delivered');
  const etaLabel = formatEtaLabel(trackSnapshot);

  const deliveredRevenue = useMemo(
    () => delivered.reduce((sum, o) => sum + (Number(o.total) || 0), 0),
    [delivered]
  );
  const activeValue = useMemo(
    () =>
      [...awaitingAccept, ...outForDelivery].reduce(
        (sum, o) => sum + (Number(o.total) || 0),
        0
      ),
    [awaitingAccept, outForDelivery]
  );
  const openPoolCount = awaitingAccept.filter((o) => !String(o.assignedRiderId || '').trim()).length;
  const codCount = visibleOrders.filter((o) =>
    String(o.paymentMethod || 'cod').toLowerCase().includes('cod') ||
    String(o.paymentMethod || '').toLowerCase().includes('cash')
  ).length;

  const hourBuckets = useMemo(() => {
    const labels = ['Morning', 'Midday', 'Evening', 'Night'];
    const counts = [0, 0, 0, 0];
    visibleOrders.forEach((order) => {
      const raw = order.createdAtRaw || order.createdAt || order.outForDeliveryAt || order.deliveredAt;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return;
      const h = d.getHours();
      if (h < 11) counts[0] += 1;
      else if (h < 16) counts[1] += 1;
      else if (h < 21) counts[2] += 1;
      else counts[3] += 1;
    });
    return labels.map((label, i) => ({ label, value: counts[i] }));
  }, [visibleOrders]);

  const OrderCard = ({ order, tone = 'awaiting', children }) => {
    const items = orderItemsCount(order);
    const phone = order.customerPhone || order.customerContactNumber || '';
    const when =
      relativeTime(order.outForDeliveryAt) ||
      relativeTime(order.riderAssignedAt || order.deliveryAssignedAt) ||
      relativeTime(order.createdAtRaw || order.createdAt);
    const pay = paymentLabel(order.paymentMethod);
    const isActiveTrack = trackOrderId === order.orderId;

    return (
      <div
        className={`relative overflow-hidden rounded-2xl border p-3.5 transition-all ${
          isActiveTrack
            ? 'border-[#FF5A1F]/50 bg-[#1C1410] shadow-lg shadow-[#FF5A1F]/10'
            : 'border-[#292D35] bg-[#191B20] hover:border-[#3A4250]'
        }`}
      >
        <div
          className={`absolute inset-x-0 top-0 h-0.5 ${
            tone === 'awaiting' ? 'bg-indigo-400' : tone === 'enRoute' ? 'bg-amber-400' : 'bg-sky-400'
          }`}
        />
        {busyId === order.orderId ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-black/45 backdrop-blur-[1px]">
            <Loader2 className="h-5 w-5 animate-spin text-[#FF5A1F]" />
          </div>
        ) : null}

        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-mono text-sm font-extrabold text-white">
                {order.orderNumber}
              </span>
              <span className="rounded-md border border-[#32363F] bg-[#121418] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-neutral-400">
                {order.orderMode || order.channel || 'delivery'}
              </span>
            </div>
            <div className="mt-1 truncate text-[12px] font-semibold text-neutral-300">
              {order.customerName || 'Guest'}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-neutral-500">
              {order.branchName || 'Branch'}
              {when ? ` · ${when}` : ''}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="font-mono text-sm font-black text-[#FF5A1F]">
              {formatPrice?.(order.total || 0)}
            </div>
            {items > 0 ? (
              <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-neutral-500">
                <ShoppingBag className="h-3 w-3" />
                {items} item{items > 1 ? 's' : ''}
              </div>
            ) : null}
          </div>
        </div>

        {order.customerAddress || order.deliveryAddress ? (
          <div className="mt-3 flex items-start gap-1.5 rounded-xl border border-[#292D35] bg-[#121418]/80 px-2.5 py-2 text-[11px] text-neutral-400">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF5A1F]" />
            <span className="line-clamp-2 leading-relaxed">
              {order.customerAddress || order.deliveryAddress}
            </span>
          </div>
        ) : null}

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-lg border border-[#292D35] bg-[#121418] px-2 py-1 text-[10px] font-bold text-neutral-300">
            {pay === 'COD' ? <Wallet className="h-3 w-3 text-amber-300" /> : <CreditCard className="h-3 w-3 text-sky-300" />}
            {pay}
          </span>
          {order.assignedRiderName ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-300">
              <Bike className="h-3 w-3" />
              {order.assignedRiderName}
            </span>
          ) : statusOf(order) === 'delivery_assigned' ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#FF5A1F]/25 bg-[#FF5A1F]/10 px-2 py-1 text-[10px] font-bold text-[#FFB08A]">
              <Users className="h-3 w-3" />
              Open pool
            </span>
          ) : null}
          {phone ? (
            <a
              href={`tel:${String(phone).replace(/\s/g, '')}`}
              className="inline-flex items-center gap-1 rounded-lg border border-[#292D35] bg-[#121418] px-2 py-1 text-[10px] font-bold text-neutral-300 hover:text-white"
            >
              <Phone className="h-3 w-3 text-[#FF5A1F]" />
              Call
            </a>
          ) : null}
        </div>

        {children ? <div className="mt-3">{children}</div> : null}
      </div>
    );
  };

  const Column = ({ metaKey, list, emptyLabel, children }) => {
    const meta = COLUMN_META[metaKey];
    return (
      <section className="flex min-h-[320px] flex-col overflow-hidden rounded-2xl border border-[#292D35] bg-[#14161B] shadow-sm">
        <div className={`relative border-b border-[#292D35] bg-gradient-to-r ${meta.accent} px-4 py-3.5`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className={`flex items-center gap-2 text-sm font-black ${meta.header}`}>
                <span className={`h-2 w-2 rounded-full ${meta.bar}`} />
                {meta.title}
              </div>
              <p className="mt-1 text-[10px] leading-snug text-neutral-500">{meta.hint}</p>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-xs font-black ${meta.badge}`}
            >
              {list.length}
            </span>
          </div>
        </div>
        <div className="flex-1 space-y-3 p-3">
          {list.length === 0 ? (
            <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-[#2F333C] px-4 text-center">
              <Package className="mb-2 h-5 w-5 text-neutral-600" />
              <p className="text-xs font-semibold text-neutral-600">{emptyLabel}</p>
            </div>
          ) : (
            children
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6 lg:p-8">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-[18px] border border-[#292D35] bg-gradient-to-r from-[#14161B] via-[#181B22] to-[#121418] p-5 shadow-xl lg:p-6">
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF5A1F]/15 text-[#FF5A1F]">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                  Delivery Ops
                </h2>
                <p className="text-xs text-neutral-400">
                  Accept · live GPS · deliver
                  {riderOnlyView ? ' · your tickets + open pool' : ' · branch delivery board'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-400">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#292D35] bg-[#191B20]/80 px-2.5 py-1 font-semibold text-neutral-300">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    publishing ? 'animate-pulse bg-emerald-400' : 'bg-neutral-500'
                  }`}
                />
                {publishing
                  ? `GPS live${socketConnected ? ' · socket' : ' · HTTP'}`
                  : liveOrderIds.length
                    ? 'GPS ready'
                    : 'No active rides'}
              </span>
              {lastFix ? (
                <span className="font-mono text-[10px] text-neutral-500">
                  {Number(lastFix.latitude).toFixed(4)}, {Number(lastFix.longitude).toFixed(4)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-[#292D35] bg-[#191B20]/90 px-3.5 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                Awaiting
              </div>
              <div className="mt-0.5 text-xl font-black text-indigo-300">{awaitingAccept.length}</div>
            </div>
            <div className="rounded-xl border border-[#292D35] bg-[#191B20]/90 px-3.5 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                En route
              </div>
              <div className="mt-0.5 text-xl font-black text-amber-300">{outForDelivery.length}</div>
            </div>
            <div className="rounded-xl border border-[#292D35] bg-[#191B20]/90 px-3.5 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                Delivered
              </div>
              <div className="mt-0.5 text-xl font-black text-sky-300">{delivered.length}</div>
            </div>
            <div className="rounded-xl border border-[#292D35] bg-[#191B20]/90 px-3.5 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                Done value
              </div>
              <div className="mt-0.5 truncate text-base font-black text-[#FF5A1F] sm:text-lg">
                {formatPrice?.(deliveredRevenue)}
              </div>
            </div>
          </div>
        </div>

        <div className="absolute -right-10 -bottom-12 h-44 w-44 rounded-full bg-[#FF5A1F]/10 blur-3xl pointer-events-none" />
        <div className="absolute left-1/3 -top-16 h-32 w-32 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
      </div>

      {/* KPI + charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:col-span-5">
          {[
            {
              label: 'Active pipeline',
              value: awaitingAccept.length + outForDelivery.length,
              sub: formatPrice?.(activeValue) || '',
              icon: Route,
              color: 'text-[#FF5A1F]',
              bg: 'bg-[#FF5A1F]/15'
            },
            {
              label: 'Open pool',
              value: openPoolCount,
              sub: 'Unassigned accepts',
              icon: Users,
              color: 'text-[#FFB08A]',
              bg: 'bg-[#FF5A1F]/10'
            },
            {
              label: 'COD tickets',
              value: codCount,
              sub: 'Cash on delivery',
              icon: Wallet,
              color: 'text-amber-300',
              bg: 'bg-amber-500/10'
            },
            {
              label: 'Completion',
              value:
                visibleOrders.length === 0
                  ? '0%'
                  : `${Math.round((delivered.length / visibleOrders.length) * 100)}%`,
              sub: `${delivered.length}/${visibleOrders.length} done`,
              icon: TrendingUp,
              color: 'text-emerald-300',
              bg: 'bg-emerald-500/10'
            }
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="relative overflow-hidden rounded-[18px] border border-[#292D35] bg-[#191B20] p-4 transition hover:border-[#3A4250]"
              >
                <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-xl ${kpi.bg} ${kpi.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="text-xl font-black tracking-tight text-white">{kpi.value}</div>
                <div className="mt-0.5 text-[11px] font-bold text-neutral-300">{kpi.label}</div>
                <div className="mt-0.5 truncate text-[10px] text-neutral-500">{kpi.sub}</div>
              </div>
            );
          })}
        </div>

        <div className="rounded-[18px] border border-[#292D35] bg-[#191B20] p-4 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-white">Pipeline mix</h3>
              <p className="text-[10px] text-neutral-500">Live board distribution</p>
            </div>
            <Timer className="h-4 w-4 text-[#FF5A1F]" />
          </div>
          <PipelineDonut
            awaiting={awaitingAccept.length}
            enRoute={outForDelivery.length}
            done={delivered.length}
          />
        </div>

        <div className="rounded-[18px] border border-[#292D35] bg-[#191B20] p-4 xl:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-white">Ticket volume</h3>
              <p className="text-[10px] text-neutral-500">By order time of day</p>
            </div>
            <button
              type="button"
              onClick={() => void loadOrders({ silent: true })}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-1 rounded-lg border border-[#292D35] bg-[#121418] px-2 py-1 text-[10px] font-bold text-neutral-300 hover:text-white cursor-pointer disabled:opacity-60"
            >
              {refreshing ? (
                <Loader2 className="h-3 w-3 animate-spin text-[#FF5A1F]" />
              ) : (
                <RefreshCw className="h-3 w-3 text-[#FF5A1F]" />
              )}
              Sync
            </button>
          </div>
          <VolumeBars buckets={hourBuckets} />
        </div>
      </div>

      {/* Live map */}
      {trackOrderId ? (
        <div className="overflow-hidden rounded-[18px] border border-[#292D35] bg-[#14161B] shadow-sm">
          <div className="flex flex-col gap-3 border-b border-[#292D35] bg-gradient-to-r from-[#FF5A1F]/10 via-transparent to-transparent px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-sm font-black text-white">
                <Navigation className="h-4 w-4 text-[#FF5A1F]" />
                Live route map
                {etaLabel ? (
                  <span className="rounded-lg bg-[#FF5A1F]/15 px-2 py-0.5 text-[11px] font-bold text-[#FFB08A]">
                    ETA {etaLabel}
                  </span>
                ) : null}
                {publishing ? (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <Radio className="h-3 w-3 animate-pulse" />
                    Publishing GPS
                  </span>
                ) : null}
              </div>
              <p className="mt-1 truncate text-[11px] text-neutral-400">
                {trackSnapshot?.orderNumber || trackOrderId}
                {trackSnapshot?.destination?.address
                  ? ` · ${trackSnapshot.destination.address}`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {trackSnapshot?.navigation?.googleMaps ? (
                <a
                  href={trackSnapshot.navigation.googleMaps}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#292D35] bg-[#191B20] px-3 py-1.5 text-[11px] font-bold text-[#FFB08A] hover:text-[#FF5A1F]"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Google Maps
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setTrackOrderId('');
                  setTrackSnapshot(null);
                }}
                className="rounded-xl border border-[#292D35] p-1.5 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="p-3 sm:p-4">
            {trackLoading && !trackSnapshot ? (
              <div className="flex h-[300px] items-center justify-center text-sm text-neutral-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF5A1F]" />
                Loading map…
              </div>
            ) : (
              <DeliveryTrackingMap
                tracking={trackSnapshot}
                height={440}
                dark={!isLight}
                followRider
                viewer="rider"
                riderImage={
                  trackSnapshot?.assignedRiderImage ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.assignedRiderImage ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.rider?.profilePitcher ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.rider?.profilePicture ||
                  ''
                }
                riderGender={
                  trackSnapshot?.riderGender ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.assignedRiderGender ||
                  ''
                }
                customerName={
                  trackSnapshot?.customerName ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.customerName ||
                  'Customer'
                }
                customerGender={
                  trackSnapshot?.customerGender ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.customerGender ||
                  ''
                }
                customerImage={
                  trackSnapshot?.customerImage ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.customerImage ||
                  ''
                }
                branchName={
                  trackSnapshot?.branchName ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.branchName ||
                  'Restaurant'
                }
                branchImage={
                  trackSnapshot?.branchImage ||
                  visibleOrders.find((o) => o.orderId === trackOrderId)?.branchImage ||
                  ''
                }
              />
            )}
          </div>
        </div>
      ) : null}

      {/* Board */}
      {loading ? (
        <div className="rounded-2xl border border-[#292D35] bg-[#14161B] py-16 text-center text-sm text-neutral-400">
          <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-[#FF5A1F]" />
          Loading rider queue…
        </div>
      ) : (
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1 snap-x snap-mandatory md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 md:pb-0 md:snap-none">
          <div className="w-[300px] shrink-0 snap-start md:w-auto">
            <Column metaKey="awaiting" list={awaitingAccept} emptyLabel="No tickets waiting for accept">
              {awaitingAccept.map((order) => (
                <OrderCard key={order.orderId} order={order} tone="awaiting">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRejectTarget(order)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-red-500/30 bg-red-500/15 py-2.5 text-[11px] font-bold text-red-300 cursor-pointer hover:bg-red-500/25"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAccept(order)}
                      className="rounded-xl bg-[#FF5A1F] py-2.5 text-[11px] font-black text-white hover:bg-[#E04810] cursor-pointer shadow-md shadow-[#FF5A1F]/20"
                    >
                      Accept Ride
                    </button>
                  </div>
                </OrderCard>
              ))}
            </Column>
          </div>

          <div className="w-[300px] shrink-0 snap-start md:w-auto">
            <Column metaKey="enRoute" list={outForDelivery} emptyLabel="No riders currently en route">
              {outForDelivery.map((order) => (
                <OrderCard key={order.orderId} order={order} tone="enRoute">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => void openTracking(order.orderId)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#292D35] bg-[#111318] py-2.5 text-[11px] font-bold text-neutral-200 hover:border-[#FF5A1F]/40 hover:text-white cursor-pointer"
                    >
                      <Navigation className="h-3.5 w-3.5 text-[#FF5A1F]" />
                      Live map
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          order.orderId,
                          () =>
                            markOrderDelivered({
                              orderId: order.orderId,
                              note: 'Handed to customer',
                              frontendDomainUrl: getFrontendDomainUrl()
                            }),
                          'Delivered'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500 py-2.5 text-[11px] font-black text-black hover:bg-emerald-400 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Delivered
                    </button>
                  </div>
                </OrderCard>
              ))}
            </Column>
          </div>

          <div className="w-[300px] shrink-0 snap-start md:w-auto">
            <Column metaKey="done" list={delivered} emptyLabel="No completed deliveries yet">
              {delivered.slice(0, 14).map((order) => (
                <OrderCard key={order.orderId} order={order} tone="done">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-500/15 bg-sky-500/5 px-2.5 py-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-sky-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Delivered
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-neutral-500">
                      <Clock3 className="h-3 w-3" />
                      {relativeTime(order.deliveredAt || order.updatedAt || order.createdAt)}
                    </span>
                  </div>
                </OrderCard>
              ))}
            </Column>
          </div>
        </div>
      )}

      {rejectTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#292D35] bg-[#191B20] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white">Reject delivery</h3>
                <p className="mt-1 font-mono text-xs text-neutral-400">{rejectTarget.orderNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-[#292D35] p-1.5 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              className="admin-field w-full rounded-xl px-3 py-2 text-sm"
              placeholder="Reason for rejecting…"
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
                  const reason = rejectReason.trim() || 'Unable to deliver';
                  setRejectTarget(null);
                  void runAction(
                    id,
                    () =>
                      rejectOrderDelivery({
                        orderId: id,
                        reason,
                        frontendDomainUrl: getFrontendDomainUrl()
                      }),
                    'Delivery rejected'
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

export { DeliveryOpsPage };
