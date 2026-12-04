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
import {
  Ban,
  Bike,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  Truck,
  Users
} from 'lucide-react';

function statusOf(order) {
  return String(order?.status || '').toLowerCase();
}

const DeliveryOpsPage = () => {
  const { addToast, formatPrice } = useRestaurant();
  const { liveBranches, activeBranchFilter, isAllBranches } = useBranchScope();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('Unable to deliver');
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
        // Rider board only after Orders assigns / opens delivery — NOT kitchen ready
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

  const awaitingAccept = visibleOrders.filter((o) => statusOf(o) === 'delivery_assigned');
  const outForDelivery = visibleOrders.filter((o) => statusOf(o) === 'out_for_delivery');
  const delivered = visibleOrders.filter((o) => statusOf(o) === 'delivered');

  const Card = ({ order, children }) => (
    <div className="relative space-y-3 rounded-xl border border-[#292D35] bg-[#191B20] p-3.5">
      {busyId === order.orderId ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-black/40">
          <Loader2 className="h-5 w-5 animate-spin text-[#FF5A1F]" />
        </div>
      ) : null}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-mono text-sm font-extrabold text-white">
            {order.orderNumber}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-neutral-400">
            {order.customerName} · {order.branchName}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono text-sm font-black text-[#FF5A1F]">
            {formatPrice?.(order.total || 0)}
          </div>
          <div className="text-[10px] font-bold uppercase text-neutral-500">
            {order.orderMode || order.channel}
          </div>
        </div>
      </div>
      {order.customerAddress || order.deliveryAddress ? (
        <div className="flex items-start gap-1.5 text-[11px] text-neutral-400">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF5A1F]" />
          <span className="line-clamp-2">
            {order.customerAddress || order.deliveryAddress}
          </span>
        </div>
      ) : null}
      {order.assignedRiderName ? (
        <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
          <Bike className="h-3.5 w-3.5" />
          {order.assignedRiderName}
        </div>
      ) : statusOf(order) === 'delivery_assigned' ? (
        <div className="flex items-center gap-1 text-[11px] font-semibold text-[#FFB08A]">
          <Users className="h-3.5 w-3.5" />
          Open delivery
        </div>
      ) : null}
      {children}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF5A1F]/15 text-[#FF5A1F]">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
              Delivery Ops
            </h2>
            <p className="mt-0.5 text-xs text-neutral-400">
              Only after Orders assigns a rider / open delivery
              {riderOnlyView ? ' · your tickets + open pool' : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadOrders({ silent: true })}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-[#292D35] bg-[#191B20] px-3 py-1.5 text-xs font-bold text-neutral-300 hover:text-white cursor-pointer disabled:opacity-60"
        >
          {refreshing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5A1F]" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 text-[#FF5A1F]" />
          )}
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#292D35] bg-[#14161B] py-16 text-center text-sm text-neutral-400">
          <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-[#FF5A1F]" />
          Loading rider queue…
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
          <section className="space-y-3 rounded-2xl border border-[#292D35] bg-[#14161B] p-4">
            <div className="flex items-center justify-between border-b border-[#292D35] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
                <Bike className="h-3.5 w-3.5" />
                AWAITING ACCEPT
              </div>
              <span className="rounded border border-[#292D35] bg-[#191B20] px-2 py-0.5 font-mono text-xs font-bold text-white">
                {awaitingAccept.length}
              </span>
            </div>
            <p className="text-[10px] text-neutral-500 -mt-1">
              Assigned from Orders — rider accepts here.
            </p>
            {awaitingAccept.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-600">No rider tickets</div>
            ) : (
              awaitingAccept.map((order) => (
                <Card key={order.orderId} order={order}>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRejectTarget(order)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-500/30 bg-red-500/15 py-2 text-[11px] font-bold text-red-300 cursor-pointer"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          order.orderId,
                          () =>
                            acceptOrderDelivery({
                              orderId: order.orderId,
                              note: 'Rider accepted — out for delivery',
                              frontendDomainUrl: getFrontendDomainUrl()
                            }),
                          'Out for delivery'
                        )
                      }
                      className="rounded-lg bg-[#FF5A1F] py-2 text-[11px] font-black text-white hover:bg-[#E04810] cursor-pointer"
                    >
                      Accept Ride
                    </button>
                  </div>
                </Card>
              ))
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-[#292D35] bg-[#14161B] p-4">
            <div className="flex items-center justify-between border-b border-[#292D35] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
                <Bike className="h-3.5 w-3.5" />
                OUT FOR DELIVERY
              </div>
              <span className="rounded border border-[#292D35] bg-[#191B20] px-2 py-0.5 font-mono text-xs font-bold text-white">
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
                    className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-500 py-2 text-xs font-black text-black hover:bg-emerald-400 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Delivered
                  </button>
                </Card>
              ))
            )}
          </section>

          <section className="space-y-3 rounded-2xl border border-[#292D35] bg-[#14161B] p-4">
            <div className="flex items-center justify-between border-b border-[#292D35] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-400">
                <Package className="h-3.5 w-3.5" />
                COMPLETED
              </div>
              <span className="rounded border border-[#292D35] bg-[#191B20] px-2 py-0.5 font-mono text-xs font-bold text-white">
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
                    <span className="text-[10px] font-bold uppercase text-blue-400">Done</span>
                  </div>
                  <div className="mt-1 text-[11px] text-neutral-400">
                    {order.customerName} · {formatPrice?.(order.total || 0)}
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {rejectTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#292D35] bg-[#191B20] p-5">
            <h3 className="text-base font-black text-white">Reject delivery</h3>
            <p className="text-xs text-neutral-400">{rejectTarget.orderNumber}</p>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              className="admin-field w-full rounded-xl px-3 py-2 text-sm"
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
