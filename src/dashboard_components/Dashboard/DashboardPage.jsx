'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRestaurant } from '@/contexts/RestaurantContext';
import { useBranchScope } from '@/shared/lib/useBranchScope';
import { getFrontendDomainUrl } from '@/shared/lib/catalogApi';
import { getOwnerSession } from '@/shared/lib/ownerSession';
import { getRestaurantDashboardOverview } from '@/shared/lib/restaurantDashboardApi';
import { OWNER_ORDERS_REFRESH_EVENT } from '@/shared/lib/restaurantNotificationsApi';
import {
  ArrowRight,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock3,
  DollarSign,
  Loader2,
  Package,
  RefreshCw,
  ShoppingBag,
  Timer,
  TrendingUp,
  Truck,
  XCircle
} from 'lucide-react';

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' }
];

const STATUS_COLORS = {
  pending: '#F4C20D',
  confirmed: '#60A5FA',
  kitchen_accepted: '#818CF8',
  preparing: '#F97316',
  packing: '#FB923C',
  ready: '#34D399',
  awaiting_delivery: '#A78BFA',
  delivery_assigned: '#C084FC',
  out_for_delivery: '#FBBF24',
  delivered: '#00D084',
  completed: '#22C55E',
  cancelled: '#F87171',
  rejected: '#EF4444'
};

function resolveBranchApiName(branch) {
  if (!branch) return '';
  return (
    branch.shortName ||
    branch.branchCode ||
    branch.city ||
    branch.branchName ||
    branch.name ||
    ''
  ).trim();
}

function welcomeName() {
  const session = getOwnerSession();
  const owner = session?.owner || {};
  const staff = session?.staffAccess || {};
  return (
    staff.firstName ||
    owner.firstName ||
    owner.ownerFirstName ||
    owner.name ||
    owner.email?.split?.('@')?.[0] ||
    'there'
  );
}

function formatMinutes(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  if (n < 60) return `${n.toFixed(n % 1 ? 1 : 0)}m`;
  const h = Math.floor(n / 60);
  const m = Math.round(n % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

function statusLabel(status) {
  return String(status || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function StatusDonut({ byStatus }) {
  const entries = Object.entries(byStatus || {})
    .map(([status, count]) => ({
      status,
      count: Number(count) || 0,
      color: STATUS_COLORS[status] || '#737373'
    }))
    .filter((e) => e.count > 0)
    .sort((a, b) => b.count - a.count);

  const total = Math.max(
    entries.reduce((sum, e) => sum + e.count, 0),
    1
  );
  const r = 46;
  const c = 2 * Math.PI * r;
  let offset = 0;

  if (!entries.length) {
    return (
      <div className="flex h-[180px] items-center justify-center text-xs text-neutral-500">
        No orders in this period
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="relative mx-auto h-[140px] w-[140px] shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="#23262E" strokeWidth="14" />
          {entries.map((seg) => {
            const len = (seg.count / total) * c;
            const el = (
              <circle
                key={seg.status}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth="14"
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="text-2xl font-black text-white">{total}</div>
          <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
            Orders
          </div>
        </div>
            </div>
      <div className="min-w-0 flex-1 space-y-2 max-h-[180px] overflow-y-auto no-scrollbar">
        {entries.map((seg) => {
          const pct = Math.round((seg.count / total) * 100);
          return (
            <div key={seg.status}>
              <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-bold text-neutral-300">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: seg.color }}
                  />
                  {statusLabel(seg.status)}
                </span>
                <span className="font-mono font-bold text-white">
                  {seg.count} · {pct}%
                </span>
            </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#23262E]">
                <div
                  className="h-full rounded-full"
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

function IncomeBars({ income, formatPrice }) {
  if (!income) {
    return (
      <div className="flex h-[180px] items-center justify-center text-xs text-neutral-500">
        Income data unavailable
      </div>
    );
  }
  const rows = [
    { key: 'today', label: 'Today', color: '#FF5A1F', ...income.today },
    { key: 'week', label: 'Week', color: '#3B82F6', ...income.week },
    { key: 'month', label: 'Month', color: '#00D084', ...income.month }
  ];
  const max = Math.max(...rows.map((r) => r.revenue), 1);

  return (
    <div className="space-y-4">
      {rows.map((row) => (
        <div key={row.key}>
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-neutral-300">{row.label}</span>
            <span className="font-mono font-black text-white">
              {formatPrice(row.revenue)}
              <span className="ml-1.5 font-semibold text-neutral-500">
                · {row.orderCount} paid
              </span>
            </span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-[#23262E]">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${Math.max(row.revenue > 0 ? 4 : 0, (row.revenue / max) * 100)}%`,
                background: row.color
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function ComparisonChart({ orders, income, formatPrice, period }) {
  const points = useMemo(() => {
    if (!orders) return [];
    return [
      {
        label: 'Today',
        orders: orders.today?.totalOrders || 0,
        revenue: income?.today?.revenue || 0
      },
      {
        label: 'Week',
        orders: orders.week?.totalOrders || 0,
        revenue: income?.week?.revenue || 0
      },
      {
        label: 'Month',
        orders: orders.month?.totalOrders || 0,
        revenue: income?.month?.revenue || 0
      }
    ];
  }, [orders, income]);

  const maxOrders = Math.max(...points.map((p) => p.orders), 1);
  const maxRevenue = Math.max(...points.map((p) => p.revenue), 1);
  const w = 520;
  const h = 200;
  const padX = 36;
  const padY = 24;

  const orderCoords = points.map((p, i) => {
    const x = padX + (i / Math.max(points.length - 1, 1)) * (w - padX * 2);
    const y = h - padY - (p.orders / maxOrders) * (h - padY * 2);
    return { ...p, x, y };
  });

  const revenueCoords = points.map((p, i) => {
    const x = padX + (i / Math.max(points.length - 1, 1)) * (w - padX * 2);
    const y = h - padY - (p.revenue / maxRevenue) * (h - padY * 2);
    return { ...p, x, y };
  });

  const linePath = (coords) =>
    coords
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
      .join(' ');

  if (!orders) {
    return (
      <div className="flex h-[220px] items-center justify-center text-xs text-neutral-500">
        Order analytics unavailable for your role
      </div>
    );
  }

  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-48 w-full overflow-visible sm:h-56">
        <defs>
          <linearGradient id="dashOrderFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF5A1F" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#090A0C" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((t) => {
          const y = h - padY - t * (h - padY * 2);
          return (
            <line
              key={t}
              x1={padX}
              x2={w - padX}
              y1={y}
              y2={y}
              stroke="#292D35"
              strokeWidth="1"
            />
          );
        })}
        <path
          d={`${linePath(orderCoords)} L ${orderCoords[orderCoords.length - 1]?.x || 0} ${h - padY} L ${orderCoords[0]?.x || 0} ${h - padY} Z`}
          fill="url(#dashOrderFill)"
        />
        <path d={linePath(orderCoords)} fill="none" stroke="#FF5A1F" strokeWidth="3" />
        <path
          d={linePath(revenueCoords)}
          fill="none"
          stroke="#3B82F6"
          strokeWidth="2.5"
          strokeDasharray="6 4"
        />
        {orderCoords.map((p) => (
          <g key={`o-${p.label}`}>
            <circle cx={p.x} cy={p.y} r="5" fill="#FF5A1F" stroke="#14161B" strokeWidth="2" />
            <text
              x={p.x}
              y={h - 6}
              textAnchor="middle"
              fill="#A3A3A3"
              fontSize="11"
              fontWeight="700"
            >
              {p.label}
            </text>
          </g>
        ))}
        {revenueCoords.map((p) => (
          <circle
            key={`r-${p.label}`}
            cx={p.x}
            cy={p.y}
            r="4"
            fill="#3B82F6"
            stroke="#14161B"
            strokeWidth="2"
          />
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-neutral-400">
        <span className="inline-flex items-center gap-1.5 font-bold">
          <span className="h-2 w-4 rounded-full bg-[#FF5A1F]" />
          Orders ({period})
        </span>
        <span className="inline-flex items-center gap-1.5 font-bold">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-[#3B82F6]" />
          Revenue
        </span>
        <span className="ml-auto font-mono text-neutral-500">
          Peak {formatPrice(maxRevenue)} · {maxOrders} orders
        </span>
      </div>
    </div>
  );
}

function StaffLeaderboard({ title, rows, formatPrice, emptyLabel }) {
  const max = Math.max(...(rows || []).map((r) => r.ordersAssigned || 0), 1);
  return (
    <div className="rounded-[18px] border border-[#292D35] bg-[#191B20] p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-black text-white">{title}</h3>
        <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
          Today
        </span>
      </div>
      {!rows?.length ? (
        <div className="py-10 text-center text-xs text-neutral-500">
          {emptyLabel}
        </div>
      ) : (
        <div className="space-y-3">
          {rows.slice(0, 6).map((row, index) => (
            <div key={row.id || `${row.name}-${index}`} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#121418] font-mono text-[11px] font-black text-neutral-400">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-bold text-white">{row.name}</div>
                    <div className="text-[10px] text-neutral-500">
                      {row.delivered || 0} delivered · {formatPrice(row.revenue || 0)}
                    </div>
                  </div>
            </div>
                <span className="shrink-0 font-mono text-xs font-black text-[#FF5A1F]">
                  {row.ordersAssigned || 0}
            </span>
          </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#23262E]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FF5A1F] to-[#FF8A4C]"
                  style={{
                    width: `${Math.max(
                      (row.ordersAssigned || 0) > 0 ? 6 : 0,
                      ((row.ordersAssigned || 0) / max) * 100
                    )}%`
                  }}
                />
            </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AvailabilityList({ title, people, icon: Icon, emptyLabel }) {
  return (
    <div className="rounded-[18px] border border-[#292D35] bg-[#191B20] p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="inline-flex items-center gap-2 text-sm font-black text-white">
          <Icon className="h-4 w-4 text-[#FF5A1F]" />
          {title}
        </h3>
      </div>
      {!people?.length ? (
        <div className="py-8 text-center text-xs text-neutral-500">{emptyLabel}</div>
      ) : (
        <div className="space-y-2.5 max-h-[280px] overflow-y-auto no-scrollbar">
          {people.map((person) => (
            <div
              key={person.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#292D35] bg-[#14161B] px-3 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                {person.profilePitcher ? (
                  <img
                    src={person.profilePitcher}
                    alt=""
                    className="h-9 w-9 rounded-full object-cover border border-[#292D35]"
                  />
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FF5A1F]/15 text-xs font-black text-[#FF5A1F]">
                    {(person.name || 'S').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-bold text-white">{person.name}</div>
                  <div className="truncate text-[10px] text-neutral-500">
                    {person.roleName || 'Staff'} · today {person.today?.ordersAssigned || 0}
            </div>
          </div>
            </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  person.isBusy
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                    : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                }`}
              >
                {person.isBusy ? `Busy · ${person.activeOrdersCount}` : 'Free'}
              </span>
            </div>
          ))}
            </div>
      )}
          </div>
  );
}

const DashboardPage = ({ onNavigateTab }) => {
  const { formatPrice, addToast } = useRestaurant();
  const { liveBranches, activeBranchFilter, isAllBranches } = useBranchScope();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState('today');
  const [error, setError] = useState('');
  const inFlightRef = useRef(false);

  const branchNames = useMemo(() => {
    if (isAllBranches) return [];
    const active = liveBranches.find((b) => b.id === activeBranchFilter);
    const name = resolveBranchApiName(active);
    return name ? [name] : [];
  }, [liveBranches, activeBranchFilter, isAllBranches]);

  const loadOverview = useCallback(
    async ({ silent = false } = {}) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const result = await getRestaurantDashboardOverview({
          frontendDomainUrl: getFrontendDomainUrl(),
          branchName: branchNames[0] || '',
          timeZone: 'Asia/Karachi'
        });
        if (result.ok && result.overview) {
          setOverview(result.overview);
          setError('');
        } else {
          setError(result.message || 'Could not load overview.');
          if (!silent) {
            addToast?.('Overview', result.message || 'Failed to load dashboard.', 'error');
          }
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
        inFlightRef.current = false;
      }
    },
    [branchNames, addToast]
  );

  const branchKey = branchNames.join('|') || 'all';
  useEffect(() => {
    void loadOverview();
  }, [loadOverview, branchKey]);

  useEffect(() => {
    let timer = null;
    const onRefresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadOverview({ silent: true }), 900);
    };
    window.addEventListener(OWNER_ORDERS_REFRESH_EVENT, onRefresh);
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void loadOverview({ silent: true });
    }, 60000);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener(OWNER_ORDERS_REFRESH_EVENT, onRefresh);
    };
  }, [loadOverview]);

  const name = welcomeName();
  const perms = overview?.permissions;
  const ordersPeriod = overview?.orders?.[period] || null;
  const incomePeriod = overview?.income?.[period] || null;
  const timing = overview?.timing?.today;

  const liveOpsCount = useMemo(() => {
    const t = overview?.orders?.today;
    if (!t) return 0;
    return (t.pending || 0) + (t.inKitchen || 0) + (t.outForDelivery || 0);
  }, [overview]);

  const kpiCards = [
    {
      label: "Today's Revenue",
      value: formatPrice(overview?.income?.today?.revenue || 0),
      sub: `${overview?.income?.today?.orderCount || 0} paid orders`,
      icon: DollarSign,
      accent: '#FF5A1F',
      show: perms?.canViewIncome !== false
    },
    {
      label: 'Week Revenue',
      value: formatPrice(overview?.income?.week?.revenue || 0),
      sub: `${overview?.income?.week?.orderCount || 0} paid orders`,
      icon: TrendingUp,
      accent: '#3B82F6',
      show: perms?.canViewIncome !== false
    },
    {
      label: 'Today Orders',
      value: overview?.orders?.today?.totalOrders ?? 0,
      sub: `${overview?.orders?.today?.delivered || 0} delivered · ${overview?.orders?.today?.pending || 0} pending`,
      icon: ShoppingBag,
      accent: '#00D084',
      show: perms?.canViewOrders !== false
    },
    {
      label: 'Avg Fulfillment',
      value: formatMinutes(timing?.avgTotalFulfillMinutes),
      sub: timing?.samples?.totalFulfill
        ? `${timing.samples.totalFulfill} completed samples`
        : 'Awaiting delivered samples',
      icon: Timer,
      accent: '#A855F7',
      show: Boolean(timing)
    }
  ].filter((card) => card.show !== false);

  if (loading && !overview) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-[1500px] items-center justify-center p-8">
        <div className="text-center text-sm text-neutral-400">
          <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-[#FF5A1F]" />
          Loading dashboard overview…
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6 lg:p-8">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-[18px] border border-[#292D35] bg-gradient-to-r from-[#14161B] via-[#181B22] to-[#121418] p-5 shadow-xl lg:p-6">
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                Welcome, {name}
              </h2>
              <span className="rounded-full border border-[#FF5A1F]/30 bg-[#FF5A1F]/15 px-2 py-0.5 text-[10px] font-bold text-[#FF5A1F]">
                Overview
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#00D084]" />
                <strong className="text-white">{liveBranches.length}</strong> live branches
              </span>
              <span className="text-neutral-600">·</span>
              <span>
                {isAllBranches
                  ? 'All branches combined'
                  : overview?.branch?.name || branchNames[0] || 'Selected branch'}
            </span>
              <span className="text-neutral-600">·</span>
              <span>{overview?.ranges?.timeZone || 'Asia/Karachi'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-[#292D35] bg-[#191B20]/90 px-3 py-2.5">
                <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                  Live ops
                </div>
                <div className="text-lg font-black text-[#00D084]">{liveOpsCount}</div>
              </div>
              <div className="rounded-xl border border-[#292D35] bg-[#191B20]/90 px-3 py-2.5">
                <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                  Kitchen
                </div>
                <div className="text-lg font-black text-amber-300">
                  {overview?.orders?.today?.inKitchen ?? 0}
                </div>
              </div>
              <div className="rounded-xl border border-[#292D35] bg-[#191B20]/90 px-3 py-2.5">
                <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                  Delivery
                </div>
                <div className="text-lg font-black text-[#FBBF24]">
                  {overview?.orders?.today?.outForDelivery ?? 0}
        </div>
            </div>
              <div className="rounded-xl border border-[#292D35] bg-[#191B20]/90 px-3 py-2.5">
                <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                  Today $
          </div>
                <div className="truncate text-base font-black text-[#FF5A1F]">
                  {formatPrice(overview?.income?.today?.revenue || 0)}
            </div>
            </div>
            </div>
            <button
              type="button"
              onClick={() => void loadOverview({ silent: true })}
              disabled={refreshing}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#292D35] bg-[#191B20] px-3 text-xs font-bold text-neutral-300 hover:text-white cursor-pointer disabled:opacity-60"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5A1F]" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-[#FF5A1F]" />
              )}
              Sync
            </button>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-10 -bottom-10 h-48 w-48 rounded-full bg-[#FF5A1F]/10 blur-3xl" />
      </div>

      {error && !overview ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : null}

      {/* Period toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
          <h3 className="text-sm font-black text-white">Performance snapshot</h3>
          <p className="text-[11px] text-neutral-500">
            Live API overview · {overview?.ranges?.today?.label || 'today'} calendar
              </p>
            </div>
        <div className="inline-flex items-center gap-1 rounded-xl border border-[#292D35] bg-[#191B20] p-1 self-start">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide cursor-pointer ${
                period === p.key
                  ? 'bg-[#FF5A1F] text-white shadow-md shadow-[#FF5A1F]/25'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
          </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="relative overflow-hidden rounded-[22px] border border-[#292D35] bg-[#191B20] p-5 transition hover:border-[#3A4250]"
            >
              <div className="flex items-start justify-between">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ background: `${card.accent}22`, color: card.accent }}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <div className="mt-4 text-2xl font-extrabold tracking-tight text-white sm:text-[28px]">
                {card.value}
              </div>
              <div className="mt-1 text-xs font-bold text-neutral-300">{card.label}</div>
              <div className="mt-0.5 text-[11px] text-neutral-500">{card.sub}</div>
              <div className="absolute inset-x-0 bottom-0 h-1" style={{ background: card.accent }} />
            </div>
          );
        })}
      </div>

      {/* Order metric chips for selected period */}
      {ordersPeriod ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {[
            { label: 'Total', value: ordersPeriod.totalOrders, icon: Package, color: 'text-white' },
            { label: 'Pending', value: ordersPeriod.pending, icon: Clock3, color: 'text-[#F4C20D]' },
            { label: 'Accepted', value: ordersPeriod.accepted, icon: CheckCircle2, color: 'text-sky-300' },
            { label: 'Kitchen', value: ordersPeriod.inKitchen, icon: ChefHat, color: 'text-amber-300' },
            {
              label: 'Out',
              value: ordersPeriod.outForDelivery,
              icon: Truck,
              color: 'text-[#FBBF24]'
            },
            {
              label: 'Delivered',
              value: ordersPeriod.delivered,
              icon: CheckCircle2,
              color: 'text-[#00D084]'
            },
            {
              label: 'Cancelled',
              value: ordersPeriod.cancelled,
              icon: XCircle,
              color: 'text-red-300'
            },
            {
              label: 'Rejected',
              value: ordersPeriod.rejected,
              icon: XCircle,
              color: 'text-rose-300'
            }
          ].map((chip) => {
            const Icon = chip.icon;
            return (
              <div
                key={chip.label}
                className="rounded-xl border border-[#292D35] bg-[#14161B] px-3 py-2.5"
              >
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                  <Icon className={`h-3 w-3 ${chip.color}`} />
                  {chip.label}
                </div>
                <div className={`mt-1 font-mono text-lg font-black ${chip.color}`}>
                  {chip.value}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-10">
        <div className="rounded-[20px] border border-[#292D35] bg-[#191B20] p-5 shadow-sm xl:col-span-6">
          <div className="mb-4 flex items-center justify-between border-b border-[#292D35] pb-3">
            <div>
              <h3 className="text-base font-bold text-white">Orders vs revenue</h3>
              <p className="text-xs text-neutral-400">Today · week · month comparison</p>
            </div>
            {typeof onNavigateTab === 'function' ? (
              <button
                type="button"
                onClick={() => onNavigateTab('analytics')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5A1F]/10 px-3 py-1.5 text-xs font-semibold text-[#FF5A1F] hover:bg-[#FF5A1F]/20 cursor-pointer"
              >
                Analytics
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <ComparisonChart
            orders={overview?.orders}
            income={overview?.income}
            formatPrice={formatPrice}
            period={period}
          />
        </div>

        <div className="rounded-[20px] border border-[#292D35] bg-[#191B20] p-5 shadow-sm xl:col-span-4">
          <div className="mb-4 border-b border-[#292D35] pb-3">
            <h3 className="text-base font-bold text-white">Status mix · {period}</h3>
            <p className="text-xs text-neutral-400">Orders by pipeline status</p>
          </div>
          <StatusDonut byStatus={ordersPeriod?.byStatus} />
        </div>
      </div>

      {/* Income + timing */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-[20px] border border-[#292D35] bg-[#191B20] p-5">
          <div className="mb-4 flex items-center justify-between border-b border-[#292D35] pb-3">
          <div>
              <h3 className="text-base font-bold text-white">Income periods</h3>
              <p className="text-xs text-neutral-400">
                {overview?.income?.note || 'Delivered + completed grand totals'}
              </p>
            </div>
            <DollarSign className="h-4 w-4 text-[#FF5A1F]" />
          </div>
          <IncomeBars income={overview?.income} formatPrice={formatPrice} />
          {incomePeriod ? (
            <div className="mt-4 rounded-xl border border-[#292D35] bg-[#14161B] px-3 py-2.5 text-[11px] text-neutral-400">
              Selected <strong className="text-white">{period}</strong>: {formatPrice(incomePeriod.revenue)} from{' '}
              <strong className="text-white">{incomePeriod.orderCount}</strong> paid orders
            </div>
          ) : null}
        </div>

        <div className="rounded-[20px] border border-[#292D35] bg-[#191B20] p-5">
          <div className="mb-4 flex items-center justify-between border-b border-[#292D35] pb-3">
            <div>
              <h3 className="text-base font-bold text-white">Timing · today</h3>
              <p className="text-xs text-neutral-400">Average minutes across the pipeline</p>
            </div>
            <Clock3 className="h-4 w-4 text-[#FF5A1F]" />
          </div>
          {timing ? (
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Accept', value: timing.avgAcceptMinutes },
                { label: 'Kitchen accept', value: timing.avgKitchenAcceptMinutes },
                { label: 'Prepare', value: timing.avgPrepareMinutes },
                { label: 'Delivery', value: timing.avgDeliveryMinutes },
                { label: 'Total fulfill', value: timing.avgTotalFulfillMinutes, wide: true }
              ].map((item) => (
                <div
                  key={item.label}
                  className={`rounded-xl border border-[#292D35] bg-[#14161B] px-3 py-3 ${
                    item.wide ? 'col-span-2' : ''
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                    {item.label}
                  </div>
                  <div className="mt-1 text-xl font-black text-white">
                    {formatMinutes(item.value)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-neutral-500">
              Timing metrics unavailable
            </div>
          )}
              </div>
            </div>

      {/* Kitchen + Delivery */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {overview?.kitchen ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[#292D35] bg-[#191B20] px-3 py-3">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Chefs</div>
                <div className="text-xl font-black text-white">{overview.kitchen.totalChefs}</div>
              </div>
              <div className="rounded-xl border border-[#292D35] bg-[#191B20] px-3 py-3">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Available</div>
                <div className="text-xl font-black text-emerald-300">
                  {overview.kitchen.availableCount}
                </div>
              </div>
              <div className="rounded-xl border border-[#292D35] bg-[#191B20] px-3 py-3">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Busy</div>
                <div className="text-xl font-black text-amber-300">
                  {overview.kitchen.busyCount}
                </div>
              </div>
            </div>
            <AvailabilityList
              title="Kitchen crew"
              people={overview.kitchen.chefs}
              icon={ChefHat}
              emptyLabel="No chefs in this scope"
            />
            <StaffLeaderboard
              title="Chef leaderboard"
              rows={overview.kitchen.leaderboard?.today || overview.activityToday?.chefs}
              formatPrice={formatPrice}
              emptyLabel="No chef activity today"
            />
          </div>
        ) : null}

        {overview?.delivery ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[#292D35] bg-[#191B20] px-3 py-3">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Riders</div>
                <div className="text-xl font-black text-white">{overview.delivery.totalRiders}</div>
              </div>
              <div className="rounded-xl border border-[#292D35] bg-[#191B20] px-3 py-3">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Available</div>
                <div className="text-xl font-black text-emerald-300">
                  {overview.delivery.availableCount}
                </div>
              </div>
              <div className="rounded-xl border border-[#292D35] bg-[#191B20] px-3 py-3">
                <div className="text-[10px] font-bold uppercase text-neutral-500">Busy</div>
                <div className="text-xl font-black text-amber-300">
                  {overview.delivery.busyCount}
                </div>
              </div>
            </div>
            <AvailabilityList
              title="Delivery crew"
              people={overview.delivery.riders}
              icon={Bike}
              emptyLabel="No riders in this scope"
            />
            <StaffLeaderboard
              title="Rider leaderboard"
              rows={overview.delivery.leaderboard?.today || overview.activityToday?.riders}
              formatPrice={formatPrice}
              emptyLabel="No rider activity today"
            />
          </div>
        ) : null}
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { tab: 'orders', label: 'Open Orders', desc: 'Assign & manage tickets', icon: ShoppingBag },
          { tab: 'kitchen', label: 'Kitchen Ops', desc: 'Prep queue & chefs', icon: ChefHat },
          { tab: 'ops_delivery', label: 'Delivery Ops', desc: 'Riders & live tracking', icon: Truck }
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.tab}
              type="button"
              onClick={() => onNavigateTab?.(item.tab)}
              className="flex items-center gap-3 rounded-2xl border border-[#292D35] bg-[#191B20] p-4 text-left transition hover:border-[#FF5A1F]/40 cursor-pointer"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF5A1F]/15 text-[#FF5A1F]">
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-black text-white">{item.label}</div>
                <div className="text-[11px] text-neutral-500">{item.desc}</div>
              </div>
              <ArrowRight className="h-4 w-4 text-neutral-500" />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export { DashboardPage };
