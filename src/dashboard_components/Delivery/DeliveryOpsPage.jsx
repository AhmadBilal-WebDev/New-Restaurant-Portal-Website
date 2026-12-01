'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRestaurant } from '@/contexts/RestaurantContext';
import { useBranchScope } from '@/shared/lib/useBranchScope';
import { getFrontendDomainUrl } from '@/shared/lib/catalogApi';
import {
  getRestaurantOrdersForBranches,
  isPickupOrder,
  markOrderDelivered,
  markOrderOutForDelivery
} from '@/shared/lib/restaurantOrdersApi';
import { OWNER_ORDERS_REFRESH_EVENT, emitOrdersRefresh } from '@/shared/lib/restaurantNotificationsApi';
import {
  ensureUnlockListeners,
  playOrderAlertSound,
  unlockOrderAlertSound
} from '@/shared/lib/orderAlertSound';
import {
  Bike,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  ShoppingBag,
  Truck
} from 'lucide-react';

function statusOf(order) {
  return String(order?.status || '').toLowerCase();
}

const DeliveryOpsPage = () => {
  const { addToast, formatPrice, riders } = useRestaurant();
  const { liveBranches, activeBranchFilter, isAllBranches } = useBranchScope();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const seenReadyRef = useRef(new Set());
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
          return s === 'ready' || s === 'out_for_delivery' || s === 'delivered';
        });
        if (seededRef.current) {
          const freshReady = list.filter((o) => {
            const id = o.orderId || o.id;
            return id && statusOf(o) === 'ready' && !seenReadyRef.current.has(id);
          });
          if (freshReady.length) {
            void playOrderAlertSound();
            addToastRef.current?.(
              'Ready for dispatch',
              `${freshReady.length} order${freshReady.length > 1 ? 's' : ''} left kitchen.`,
              'success'
            );
          }
        }
        list.forEach((o) => {
          if (statusOf(o) === 'ready') {
            const id = o.orderId || o.id;
            if (id) seenReadyRef.current.add(id);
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

  const branchKey = branchNames.join("|");
  useEffect(() => {
    seededRef.current = false;
    seenReadyRef.current = new Set();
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
    emitOrdersRefresh('delivery-action');
    void loadOrders({ silent: true });
  };

  const readyDelivery = orders.filter(
    (o) => statusOf(o) === 'ready' && !isPickupOrder(o)
  );
  const readyPickup = orders.filter((o) => statusOf(o) === 'ready' && isPickupOrder(o));
  const outForDelivery = orders.filter((o) => statusOf(o) === 'out_for_delivery');
  const delivered = orders.filter((o) => statusOf(o) === 'delivered');

  const Card = ({ order, children }) => (
    <div className="rounded-xl border border-[#292D35] bg-[#191B20] p-3.5 space-y-3 relative">
      {busyId === order.orderId ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-black/40">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF5A1F]" />
        </div>
      ) : null}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono font-extrabold text-sm text-white truncate">
            {order.orderNumber}
          </div>
          <div className="text-[11px] text-neutral-400 mt-0.5 truncate">
            {order.customerName} · {order.branchName}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-mono font-black text-[#FF5A1F] text-sm">
            {formatPrice?.(order.total || 0)}
          </div>
          <div className="text-[10px] uppercase text-neutral-500 font-bold">
            {order.orderMode || order.channel}
          </div>
        </div>
      </div>
      {order.customerAddress || order.deliveryAddress ? (
        <div className="flex items-start gap-1.5 text-[11px] text-neutral-400">
          <MapPin className="w-3.5 h-3.5 text-[#FF5A1F] shrink-0 mt-0.5" />
          <span className="line-clamp-2">{order.customerAddress || order.deliveryAddress}</span>
        </div>
      ) : null}
      {order.assignedRiderName ? (
        <div className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
          <Bike className="w-3.5 h-3.5" />
          {order.assignedRiderName}
        </div>
      ) : null}
      {children}
    </div>
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1500px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FF5A1F]/15 text-[#FF5A1F] flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Delivery & Pickup Ops
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Kitchen-ready tickets land here · Delivery vs Pickup flows
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders({ silent: true })}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-1.5 self-start px-3 py-1.5 rounded-xl bg-[#191B20] border border-[#292D35] text-xs font-bold text-neutral-300 hover:text-white cursor-pointer disabled:opacity-60"
        >
          {refreshing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5A1F]" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-[#FF5A1F]" />
          )}
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#292D35] bg-[#14161B] py-16 text-center text-neutral-400 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF5A1F] mx-auto mb-2" />
          Loading dispatch queue…
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          <section className="rounded-2xl border border-[#292D35] bg-[#14161B] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#292D35] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                <Truck className="w-3.5 h-3.5" />
                READY · DELIVERY
              </div>
              <span className="text-xs font-mono font-bold text-white bg-[#191B20] px-2 py-0.5 rounded border border-[#292D35]">
                {readyDelivery.length}
              </span>
            </div>
            {readyDelivery.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-600">No delivery tickets</div>
            ) : (
              readyDelivery.map((order) => (
                <Card key={order.orderId} order={order}>
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        order.orderId,
                        () =>
                          markOrderOutForDelivery({
                            orderId: order.orderId,
                            note: 'Rider left',
                            frontendDomainUrl: getFrontendDomainUrl()
                          }),
                        'Out for delivery'
                      )
                    }
                    className="w-full rounded-lg bg-[#FF5A1F] hover:bg-[#E04810] py-2 text-xs font-black text-white cursor-pointer"
                  >
                    Dispatch Rider
                  </button>
                </Card>
              ))
            )}
          </section>

          <section className="rounded-2xl border border-[#292D35] bg-[#14161B] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#292D35] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-400">
                <ShoppingBag className="w-3.5 h-3.5" />
                READY · PICKUP
              </div>
              <span className="text-xs font-mono font-bold text-white bg-[#191B20] px-2 py-0.5 rounded border border-[#292D35]">
                {readyPickup.length}
              </span>
            </div>
            {readyPickup.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-600">No pickup tickets</div>
            ) : (
              readyPickup.map((order) => (
                <Card key={order.orderId} order={order}>
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        order.orderId,
                        () =>
                          markOrderDelivered({
                            orderId: order.orderId,
                            note: 'Customer picked up',
                            frontendDomainUrl: getFrontendDomainUrl()
                          }),
                        'Picked up'
                      )
                    }
                    className="w-full rounded-lg bg-sky-500 hover:bg-sky-400 py-2 text-xs font-black text-black cursor-pointer"
                  >
                    Mark Picked Up
                  </button>
                </Card>
              ))
            )}
          </section>

          <section className="rounded-2xl border border-[#292D35] bg-[#14161B] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#292D35] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                <Bike className="w-3.5 h-3.5" />
                OUT FOR DELIVERY
              </div>
              <span className="text-xs font-mono font-bold text-white bg-[#191B20] px-2 py-0.5 rounded border border-[#292D35]">
                {outForDelivery.length}
              </span>
            </div>
            {outForDelivery.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-600">No riders en route</div>
            ) : (
              outForDelivery.map((order) => (
                <Card key={order.orderId} order={order}>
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
                    className="w-full rounded-lg bg-emerald-500 hover:bg-emerald-400 py-2 text-xs font-black text-black cursor-pointer flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark Delivered
                  </button>
                </Card>
              ))
            )}
          </section>

          <section className="rounded-2xl border border-[#292D35] bg-[#14161B] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#292D35] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-400">
                <Package className="w-3.5 h-3.5" />
                COMPLETED
              </div>
              <span className="text-xs font-mono font-bold text-white bg-[#191B20] px-2 py-0.5 rounded border border-[#292D35]">
                {delivered.length}
              </span>
            </div>
            {delivered.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-600">No completed orders</div>
            ) : (
              delivered.slice(0, 12).map((order) => (
                <div
                  key={order.orderId}
                  className="rounded-xl border border-[#292D35] bg-[#191B20]/70 p-3 opacity-85"
                >
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-white">{order.orderNumber}</span>
                    <span className="text-blue-400 font-bold uppercase text-[10px]">Done</span>
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1">
                    {order.customerName} · {formatPrice?.(order.total || 0)}
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {riders?.length ? (
        <p className="text-[11px] text-neutral-500">
          Active riders in roster: {riders.length}. Assign riders from Orders detail when needed.
        </p>
      ) : null}
    </div>
  );
};

export { DeliveryOpsPage };
