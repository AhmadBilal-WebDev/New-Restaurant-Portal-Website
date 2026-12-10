import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRestaurant } from '@/contexts/RestaurantContext';
import { useBranchScope } from '@/shared/lib/useBranchScope';
import { getFrontendDomainUrl } from '@/shared/lib/catalogApi';
import {
  assignOrderDelivery,
  confirmRestaurantOrder,
  getRestaurantChefs,
  getRestaurantOrdersForBranches,
  getRestaurantRiders,
  isPickupOrder,
  markOrderDelivered,
  rejectRestaurantOrder
} from '@/shared/lib/restaurantOrdersApi';
import {
  emitOrdersRefresh,
  OWNER_ORDERS_REFRESH_EVENT
} from '@/shared/lib/restaurantNotificationsApi';
import { useOwnerNotifications } from '@/contexts/OwnerNotificationsContext';
import {
  Search,
  Download,
  Eye,
  Bike,
  X,
  Printer,
  Phone,
  MapPin,
  RefreshCw,
  Loader2,
  Mail,
  User,
  BadgeCheck,
  Navigation,
  Check,
  Ban,
  ChefHat,
  Users,
  ShoppingBag,
  Hash,
  Calendar,
  Clock,
  MoreVertical,
  Package,
  Truck,
  CheckCircle2,
  Hourglass,
  Flame,
  CircleDot,
  FileText,
  Box
} from "lucide-react";

const DETAIL_TIMELINE_STEPS = [
  {
    key: "placed",
    label: "Placed",
    match: ["pending", "received", "placed"]
  },
  {
    key: "accepted",
    label: "Accepted",
    match: ["confirmed", "kitchen_accepted"]
  },
  {
    key: "preparing",
    label: "Preparing",
    match: ["preparing", "packing", "ready"]
  },
  {
    key: "out",
    label: "Out for Delivery",
    match: ["awaiting_delivery", "delivery_assigned", "out_for_delivery"]
  },
  {
    key: "delivered",
    label: "Delivered",
    match: ["delivered", "completed"]
  }
];

function formatClockTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    const asStr = String(value);
    // already localized strings sometimes
    const m = asStr.match(/\d{1,2}:\d{2}\s*(AM|PM|am|pm)?/);
    return m ? m[0] : "";
  }
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function timelineStepIndex(status) {
  const s = String(status || "").toLowerCase();
  if (["cancelled", "rejected", "canceled"].includes(s)) return 0;
  let idx = 0;
  DETAIL_TIMELINE_STEPS.forEach((step, i) => {
    if (step.match.includes(s)) idx = i;
  });
  // progressive: later pipeline statuses also complete earlier steps
  if (["confirmed", "kitchen_accepted"].includes(s)) idx = Math.max(idx, 1);
  if (["preparing", "packing", "ready"].includes(s)) idx = Math.max(idx, 2);
  if (["awaiting_delivery", "delivery_assigned", "out_for_delivery"].includes(s)) {
    idx = Math.max(idx, 3);
  }
  if (["delivered", "completed"].includes(s)) idx = 4;
  return idx;
}

function buildOrderTimeline(order) {
  const history = Array.isArray(order?.statusHistory) ? order.statusHistory : [];
  const currentIdx = timelineStepIndex(order?.status);
  const pickup = isPickupOrder(order);

  return DETAIL_TIMELINE_STEPS.map((step, index) => {
    const label =
      pickup && step.key === "out"
        ? "Ready / Pickup"
        : step.label;
    const hist = history.find((entry) => {
      const st = String(entry?.status || "").toLowerCase();
      return step.match.includes(st);
    });
    const fallbackTime =
      step.key === "placed"
        ? order?.createdAtRaw || order?.createdAt
        : step.key === "accepted"
          ? order?.confirmedAt || order?.kitchenAcceptedAt
          : step.key === "preparing"
            ? order?.preparingAt || order?.packingAt || order?.readyAt
            : step.key === "out"
              ? order?.outForDeliveryAt || order?.riderAssignedAt || order?.releasedFromKitchenAt
              : order?.deliveredAt;
    const at = hist?.at || fallbackTime || "";
    return {
      key: step.key,
      label,
      done: index < currentIdx || (index === currentIdx && ["delivered", "completed"].includes(String(order?.status || "").toLowerCase())),
      active: index === currentIdx && !["delivered", "completed"].includes(String(order?.status || "").toLowerCase()),
      time: formatClockTime(at),
      note: hist?.note || ""
    };
  }).map((step, index, arr) => {
    // mark completed steps up to current
    const currentIdxLocal = timelineStepIndex(order?.status);
    const isDelivered = ["delivered", "completed"].includes(
      String(order?.status || "").toLowerCase()
    );
    return {
      ...step,
      done: index < currentIdxLocal || (isDelivered && index <= currentIdxLocal),
      active: !isDelivered && index === currentIdxLocal
    };
  });
}

function relativeTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
}

function paymentDisplay(method) {
  const value = String(method || "cod").toLowerCase().trim();
  if (value === "cod" || value.includes("cash")) return "COD - Cash on Delivery";
  if (value.includes("card") || value === "stripe" || value === "jazzcash" || value === "easypaisa") {
    if (value.includes("card") || value === "stripe") return "Card Payment";
    return value.charAt(0).toUpperCase() + value.slice(1);
  }
  if (value.includes("wallet")) return "Wallet";
  if (!value) return "COD - Cash on Delivery";
  return value.toUpperCase();
}

function paymentLabel(method, status) {
  const m = String(method || "cod").toUpperCase();
  const s = String(status || "pending");
  return `${m} · ${s}`;
}

function itemsSummary(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) {
    return {
      image: "",
      text: order?.itemCount ? `${order.itemCount} items` : "No items"
    };
  }
  const first = items[0];
  const image = first?.image || first?.product?.image || "";
  const parts = items.slice(0, 2).map((item) => {
    const qty = Number(item.quantity) || 1;
    const name = item?.product?.name || item?.name || "Item";
    return `${qty}x ${name}`;
  });
  const extra = items.length > 2 ? ` +${items.length - 2}` : items.length === 2 ? "" : "";
  const joined = parts.join(" + ");
  return {
    image,
    text: extra ? `${joined}${extra}` : joined
  };
}

function orderCreatedDate(order) {
  const raw = order?.createdAtRaw || order?.createdAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function matchesTimeRange(order, timeRange, customDate) {
  if (timeRange === "all") return true;
  const date = orderCreatedDate(order);
  if (!date) return timeRange !== "custom";
  const now = new Date();
  if (timeRange === "today") {
    return (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    );
  }
  if (timeRange === "week") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - start.getDay());
    return date >= start;
  }
  if (timeRange === "month") {
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }
  if (timeRange === "custom" && customDate) {
    const selected = new Date(customDate);
    if (Number.isNaN(selected.getTime())) return true;
    return (
      date.getFullYear() === selected.getFullYear() &&
      date.getMonth() === selected.getMonth() &&
      date.getDate() === selected.getDate()
    );
  }
  return true;
}

function matchesStatusFilter(order, statusFilter) {
  const s = String(order?.status || "").toLowerCase();
  if (statusFilter === "all") return true;
  if (statusFilter === "pending" || statusFilter === "received") {
    return s === "received" || s === "pending";
  }
  if (statusFilter === "confirmed") return s === "confirmed";
  if (statusFilter === "kitchen") {
    return ["kitchen_accepted", "preparing", "packing", "ready"].includes(s);
  }
  if (statusFilter === "dispatch" || statusFilter === "on_delivery") {
    return ["awaiting_delivery", "delivery_assigned", "out_for_delivery"].includes(s);
  }
  if (statusFilter === "delivered") {
    return s === "delivered" || s === "completed";
  }
  return s === statusFilter;
}

function statusSelectClass(status, isDark) {
  const s = String(status || "");
  if (s === "received" || s === "pending") {
    return isDark ? "bg-purple-500/20 text-purple-300" : "bg-purple-100 text-purple-700";
  }
  if (s === "confirmed") {
    return isDark ? "bg-emerald-500/20 text-emerald-300" : "bg-emerald-100 text-emerald-700";
  }
  if (s === "kitchen_accepted" || s === "preparing" || s === "packing" || s === "ready") {
    return isDark ? "bg-amber-500/20 text-amber-300" : "bg-amber-100 text-amber-800";
  }
  if (s === "awaiting_delivery") {
    return isDark ? "bg-teal-500/20 text-teal-300" : "bg-teal-100 text-teal-700";
  }
  if (s === "delivery_assigned") {
    return isDark ? "bg-indigo-500/20 text-indigo-300" : "bg-indigo-100 text-indigo-700";
  }
  if (s === "out_for_delivery") {
    return isDark ? "bg-sky-500/20 text-sky-300" : "bg-sky-100 text-sky-700";
  }
  if (s === "delivered" || s === "completed") {
    return isDark ? "bg-lime-500/20 text-lime-300" : "bg-lime-100 text-lime-700";
  }
  if (s === "cancelled" || s === "rejected") {
    return isDark ? "bg-red-500/20 text-red-300" : "bg-red-100 text-red-700";
  }
  return isDark ? "bg-neutral-500/20 text-neutral-300" : "bg-neutral-100 text-neutral-600";
}

function statusLabel(status) {
  const s = String(status || "").trim().toLowerCase();
  if (s === "received" || s === "pending") return "Pending";
  if (s === "confirmed") return "Confirmed";
  if (s === "kitchen_accepted") return "Kitchen Accepted";
  if (s === "preparing") return "Preparing";
  if (s === "packing") return "Packing";
  if (s === "ready") return "Ready";
  if (s === "awaiting_delivery") return "Awaiting Rider";
  if (s === "delivery_assigned") return "Rider Assigned";
  if (s === "out_for_delivery") return "On Delivery";
  if (s === "delivered" || s === "completed") return "Delivered";
  if (s === "cancelled" || s === "rejected") return "Cancelled";
  if (!s) return "—";
  return s.replace(/_/g, " ");
}

function StatusIcon({ status, className = "w-3 h-3" }) {
  const s = String(status || "").toLowerCase();
  if (s === "out_for_delivery" || s === "delivery_assigned") return <Bike className={className} />;
  if (s === "delivered" || s === "completed") return <CheckCircle2 className={className} />;
  if (s === "awaiting_delivery") return <Truck className={className} />;
  if (s === "received" || s === "pending") return <Hourglass className={className} />;
  if (s === "confirmed") return <Check className={className} />;
  if (["kitchen_accepted", "preparing", "packing", "ready"].includes(s)) {
    return <Flame className={className} />;
  }
  if (s === "cancelled" || s === "rejected") return <Ban className={className} />;
  return <CircleDot className={className} />;
}

function StatusBadge({ status, isDark = true, className = "" }) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 truncate rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-wide ${statusSelectClass(status, isDark)} ${className}`}
      title={statusLabel(status)}
    >
      <StatusIcon status={status} className="w-3 h-3 shrink-0" />
      {statusLabel(status)}
    </span>
  );
}

function CustomerAvatar({ name, image, size = "md", isDark = true }) {
  const dims =
    size === "lg"
      ? "w-14 h-14 text-base"
      : size === "sm"
        ? "w-8 h-8 text-[10px]"
        : "w-9 h-9 text-xs";
  const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";
  const border = isDark ? "border-[#292D35] bg-[#101216]" : "border-[#E5E7EB] bg-[#F3F4F6]";
  if (image) {
    return (
      <img
        src={image}
        alt={name || "Customer"}
        className={`${dims} rounded-full object-cover border ${border} shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${dims} rounded-full border ${border} ${
        isDark ? "text-neutral-300" : "text-[#6B7280]"
      } font-bold flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
}

function OrderItemDetailCard({
  item,
  index,
  formatPrice,
  isDark,
  borderCol,
  insetBg,
  pageText,
  muted,
  subtle
}) {
  const name = item?.product?.name || item?.name || `Item ${index + 1}`;
  const image = item?.image || item?.product?.image || "";
  const qty = Math.max(1, Number(item?.quantity) || 1);
  const unit = Number(item?.unitPrice ?? item?.basePrice ?? item?.price ?? 0) || 0;
  const base = Number(item?.basePrice ?? unit) || 0;
  const discountPrice =
    typeof item?.discountPrice === "number" && Number.isFinite(item.discountPrice)
      ? item.discountPrice
      : null;
  const lineSubtotal =
    typeof item?.lineSubtotal === "number"
      ? item.lineSubtotal
      : unit * qty;
  const lineTax = Number(item?.lineTax ?? item?.tax ?? 0) || 0;
  const lineTotal =
    typeof item?.totalPrice === "number"
      ? item.totalPrice
      : typeof item?.lineTotal === "number"
        ? item.lineTotal
        : lineSubtotal + lineTax;
  const variant = item?.variant;
  const addons = Array.isArray(item?.addons) ? item.addons : [];
  const addonTotal = addons.reduce(
    (sum, addon) => sum + (Number(addon.lineTotal ?? addon.price ?? 0) || 0),
    0
  );

  const chip = isDark
    ? "bg-[#101216] border-[#292D35] text-neutral-300"
    : "bg-[#F8FAFC] border-[#E5E7EB] text-[#4B5563]";

  return (
    <div
      className={`rounded-2xl border overflow-hidden ${
        isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB] shadow-sm"
      }`}
    >
      <div className="flex gap-3 p-3.5">
        <div className="relative shrink-0">
          {image ? (
            <img
              src={image}
              alt={name}
              className={`h-16 w-16 rounded-xl object-cover border ${borderCol}`}
            />
          ) : (
            <div
              className={`flex h-16 w-16 items-center justify-center rounded-xl border ${insetBg} ${borderCol} ${subtle}`}
            >
              <Package className="h-5 w-5" />
            </div>
          )}
          <span className="absolute -left-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FF5A1F] px-1 text-[10px] font-black text-white shadow">
            #{index + 1}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className={`text-[15px] font-black leading-snug ${pageText}`}>
                <span className="text-[#FF5A1F]">{qty}x</span> {name}
              </div>
              {item?.sku ? (
                <div className={`mt-0.5 font-mono text-[10px] uppercase tracking-wide ${subtle}`}>
                  SKU: {item.sku}
                </div>
              ) : null}
            </div>
            <div className="shrink-0 text-right">
              <div className={`font-mono text-base font-black ${pageText}`}>
                {formatPrice(lineTotal)}
              </div>
              <div className={`text-[9px] font-bold uppercase ${subtle}`}>Line total</div>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${chip}`}>
              Qty: {qty}
            </span>
            <span className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${chip}`}>
              Unit: {formatPrice(unit)}
            </span>
            {item?.productId ? (
              <span className={`rounded-lg border px-2 py-1 font-mono text-[9px] font-semibold ${chip}`}>
                PID: {String(item.productId).slice(-8)}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {variant && (variant.name || variant.size || variant.portion || variant.price) ? (
        <div className={`border-t px-3.5 py-2.5 ${borderCol} ${isDark ? "bg-[#15171C]" : "bg-[#FAFBFC]"}`}>
          <div className={`mb-1.5 text-[10px] font-black uppercase tracking-wide text-[#FF5A1F]`}>
            Variant
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] sm:grid-cols-4">
            {variant.name ? (
              <div>
                <div className={subtle}>Name</div>
                <div className={`font-bold ${pageText}`}>{variant.name}</div>
              </div>
            ) : null}
            {variant.size ? (
              <div>
                <div className={subtle}>Size</div>
                <div className={`font-bold ${pageText}`}>{variant.size}</div>
              </div>
            ) : null}
            {variant.portion ? (
              <div>
                <div className={subtle}>Portion</div>
                <div className={`font-bold ${pageText}`}>{variant.portion}</div>
              </div>
            ) : null}
            {typeof variant.price === "number" && variant.price > 0 ? (
              <div>
                <div className={subtle}>Variant price</div>
                <div className={`font-mono font-bold ${pageText}`}>{formatPrice(variant.price)}</div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {addons.length > 0 ? (
        <div className={`border-t px-3.5 py-2.5 ${borderCol}`}>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="text-[10px] font-black uppercase tracking-wide text-[#FF5A1F]">
              Add-ons ({addons.length})
            </div>
            {addonTotal > 0 ? (
              <div className={`font-mono text-[10px] font-bold ${muted}`}>
                +{formatPrice(addonTotal)}
              </div>
            ) : null}
          </div>
          <ul className="space-y-1.5">
            {addons.map((addon, addonIdx) => {
              const aQty = Math.max(1, Number(addon.quantity) || 1);
              const aPrice = Number(addon.lineTotal ?? addon.price ?? 0) || 0;
              return (
                <li
                  key={addon.addonId || `${addon.name}-${addonIdx}`}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] ${
                    isDark ? "border-[#292D35] bg-[#101216]" : "border-[#E5E7EB] bg-[#F8FAFC]"
                  }`}
                >
                  <span className={`font-semibold ${pageText}`}>
                    + {addon.name || `Addon ${addonIdx + 1}`}
                    <span className={`ml-1.5 font-bold ${subtle}`}>×{aQty}</span>
                  </span>
                  <span className={`shrink-0 font-mono font-bold ${pageText}`}>
                    {formatPrice(aPrice)}
          </span>
        </li>
              );
            })}
    </ul>
        </div>
      ) : null}

      <div className={`border-t px-3.5 py-2.5 ${borderCol} ${isDark ? "bg-[#15171C]" : "bg-[#FAFBFC]"}`}>
        <div className="mb-1.5 text-[10px] font-black uppercase tracking-wide text-[#FF5A1F]">
          Price breakdown
        </div>
        <div className={`space-y-1 text-[11px] ${muted}`}>
          {base > 0 && base !== unit ? (
            <div className="flex justify-between gap-2">
              <span>Base price</span>
              <span className={`font-mono font-bold ${pageText}`}>{formatPrice(base)}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <span>Unit price × {qty}</span>
            <span className={`font-mono font-bold ${pageText}`}>
              {formatPrice(unit)} × {qty}
            </span>
          </div>
          {discountPrice != null ? (
            <div className="flex justify-between gap-2 text-emerald-500">
              <span>Discount price</span>
              <span className="font-mono font-bold">{formatPrice(discountPrice)}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <span>Line subtotal</span>
            <span className={`font-mono font-bold ${pageText}`}>{formatPrice(lineSubtotal)}</span>
          </div>
          {addonTotal > 0 ? (
            <div className="flex justify-between gap-2">
              <span>Add-ons total</span>
              <span className={`font-mono font-bold ${pageText}`}>{formatPrice(addonTotal)}</span>
            </div>
          ) : null}
          {lineTax > 0 ? (
            <div className="flex justify-between gap-2">
              <span>Tax</span>
              <span className={`font-mono font-bold ${pageText}`}>{formatPrice(lineTax)}</span>
            </div>
          ) : null}
          <div
            className={`flex justify-between gap-2 border-t pt-1.5 text-[12px] font-black ${borderCol} ${pageText}`}
          >
            <span>Item total</span>
            <span className="font-mono text-[#FF5A1F]">{formatPrice(lineTotal)}</span>
          </div>
        </div>
      </div>

      {item?.notes ? (
        <div className={`border-t px-3.5 py-2.5 text-[11px] ${borderCol}`}>
          <span className="font-bold text-amber-500">Item note: </span>
          <span className={muted}>{item.notes}</span>
        </div>
      ) : null}
    </div>
  );
}

function Sparkline({ color }) {
  return (
    <svg viewBox="0 0 120 28" className="absolute bottom-0 left-0 right-0 w-full h-7 opacity-70" preserveAspectRatio="none" aria-hidden>
      <path
        d="M0 22 C18 18, 28 8, 42 12 S68 24, 82 14 S104 4, 120 10 L120 28 L0 28 Z"
        fill={color}
        opacity="0.35"
      />
      <path
        d="M0 22 C18 18, 28 8, 42 12 S68 24, 82 14 S104 4, 120 10"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        opacity="0.7"
      />
    </svg>
  );
}

const TIME_FILTERS = [
  { key: "all", label: "All Orders" },
  { key: "today", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "custom", label: "Select Date" }
];

const OrdersPage = ({ initialSelectedOrder }) => {
  const {
    formatPrice,
    addToast,
    config,
    adminTheme
  } = useRestaurant();
  const isDark = adminTheme !== "light";
  const { liveBranches, activeBranchFilter, isAllBranches } = useBranchScope();
  const { clearOrderNotifications } = useOwnerNotifications();

  const [apiOrders, setApiOrders] = useState([]);
  const [localOverrides, setLocalOverrides] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [timeRange, setTimeRange] = useState("all");
  const [customDate, setCustomDate] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(
    initialSelectedOrder || null
  );
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState("");
  const [actionBusyId, setActionBusyId] = useState("");
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("Out of stock");
  const [assignTarget, setAssignTarget] = useState(null);
  const [chefs, setChefs] = useState([]);
  const [chefsLoading, setChefsLoading] = useState(false);
  const [chefsMeta, setChefsMeta] = useState({ availableCount: 0, busyCount: 0 });
  const [assignMode, setAssignMode] = useState("open"); // open | chef
  const [selectedChefId, setSelectedChefId] = useState("");
  const [assignNote, setAssignNote] = useState("Open kitchen");
  const [riderAssignTarget, setRiderAssignTarget] = useState(null);
  const [ridersApi, setRidersApi] = useState([]);
  const [ridersLoading, setRidersLoading] = useState(false);
  const [ridersMeta, setRidersMeta] = useState({ availableCount: 0, busyCount: 0 });
  const [riderAssignMode, setRiderAssignMode] = useState("open"); // open | rider
  const [selectedRiderId, setSelectedRiderId] = useState("");
  const [riderAssignNote, setRiderAssignNote] = useState("Open delivery");
  const clearedNotifsRef = useRef(false);
  const menuRef = useRef(null);

  const pageText = isDark ? "text-white" : "text-[#111827]";
  const muted = isDark ? "text-neutral-400" : "text-[#6B7280]";
  const subtle = isDark ? "text-neutral-500" : "text-[#9CA3AF]";
  const panelBg = isDark ? "bg-[#14171C]" : "bg-white";
  const cardBg = isDark ? "bg-[#191B20]" : "bg-white";
  const borderCol = isDark ? "border-[#292D35]" : "border-[#E5E7EB]";
  const insetBg = isDark ? "bg-[#101216]" : "bg-[#F8FAFC]";
  const hoverRow = isDark ? "hover:bg-[#191B20]/70" : "hover:bg-[#F8FAFC]";
  const fieldBg = isDark
    ? "bg-[#191B20] border-[#292D35] text-neutral-200 placeholder-neutral-500"
    : "bg-white border-[#E5E7EB] text-[#111827] placeholder-[#9CA3AF]";

  useEffect(() => {
    const onDocClick = (e) => {
      if (!menuRef.current) return;
      if (!menuRef.current.contains(e.target)) setOpenMenuId("");
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const resolveBranchApiName = useCallback((branch) => {
    if (!branch) return "";
    return (
      branch.shortName ||
      branch.branchCode ||
      branch.city ||
      branch.branchName ||
      branch.name ||
      ""
    ).trim();
  }, []);

  const branchNames = useMemo(() => {
    if (isAllBranches) {
      return liveBranches.map(resolveBranchApiName).filter(Boolean);
    }
    const active = liveBranches.find((b) => b.id === activeBranchFilter);
    const name = resolveBranchApiName(active);
    return name ? [name] : [];
  }, [liveBranches, activeBranchFilter, isAllBranches, resolveBranchApiName]);

  const addToastRef = useRef(addToast);
  addToastRef.current = addToast;
  const branchNamesRef = useRef(branchNames);
  branchNamesRef.current = branchNames;
  const inFlightRef = useRef(false);
  const branchKey = branchNames.join("|");

  const loadOrders = useCallback(async ({ silent = false } = {}) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (!silent) setLoading(true);
    setError("");
    try {
      const result = await getRestaurantOrdersForBranches({
        frontendDomainUrl: getFrontendDomainUrl(),
        branchNames: branchNamesRef.current
      });
      if (result.ok) {
        setApiOrders(result.orders || []);
        setLocalOverrides({});
      } else {
        setApiOrders([]);
        setError(result.message || "Failed to load orders.");
        if (!silent) {
          addToastRef.current?.(
            "Orders Load Failed",
            result.message || "Could not fetch orders.",
            "error"
          );
        }
      }
    } finally {
      setLoading(false);
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders, branchKey]);

  useEffect(() => {
    if (clearedNotifsRef.current) return;
    clearedNotifsRef.current = true;
    void clearOrderNotifications();
  }, [clearOrderNotifications]);

  useEffect(() => {
    let timer = null;
    const onRefresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void loadOrders({ silent: true });
      }, 800);
    };
    window.addEventListener(OWNER_ORDERS_REFRESH_EVENT, onRefresh);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener(OWNER_ORDERS_REFRESH_EVENT, onRefresh);
    };
  }, [loadOrders]);

  const orders = useMemo(() => {
    return apiOrders.map((order) => {
      const override = localOverrides[order.orderId];
      return override ? { ...order, ...override } : order;
    });
  }, [apiOrders, localOverrides]);

  const timeScopedOrders = useMemo(
    () => orders.filter((o) => matchesTimeRange(o, timeRange, customDate)),
    [orders, timeRange, customDate]
  );

  const filteredOrders = timeScopedOrders.filter((o) => {
    const matchesStatus = matchesStatusFilter(o, statusFilter);
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (o.orderNumber || "").toLowerCase().includes(q) ||
      (o.customerName || "").toLowerCase().includes(q) ||
      (o.customerEmail || "").toLowerCase().includes(q) ||
      (o.customerPhone || "").includes(searchQuery.trim()) ||
      (o.customerContactNumber || "").includes(searchQuery.trim());
    return matchesStatus && matchesSearch;
  });

  const pendingCount = timeScopedOrders.filter((o) =>
    matchesStatusFilter(o, "pending")
  ).length;
  const confirmedCount = timeScopedOrders.filter((o) =>
    matchesStatusFilter(o, "confirmed")
  ).length;
  const kitchenCount = timeScopedOrders.filter((o) =>
    matchesStatusFilter(o, "kitchen")
  ).length;
  const deliveryCount = timeScopedOrders.filter((o) =>
    matchesStatusFilter(o, "dispatch")
  ).length;
  const completedCount = timeScopedOrders.filter((o) =>
    matchesStatusFilter(o, "delivered")
  ).length;
  const totalCount = timeScopedOrders.length;

  const sharePct = (count) => {
    if (!totalCount) return "Live";
    return `${Math.round((count / totalCount) * 100)}%`;
  };

  const handleExportCSV = () => {
    const headers = [
      "Order #",
      "Customer",
      "Email",
      "Phone",
      "Branch",
      "Area",
      "Address",
      "Mode",
      "Items",
      "Subtotal",
      "Tax",
      "Delivery",
      "Discount",
      "Total",
      "Payment Method",
      "Payment Status",
      "Rider",
      "Status",
      "Date"
    ];
    const rows = filteredOrders.map((o) => [
      o.orderNumber,
      o.customerName,
      o.customerEmail,
      o.customerPhone,
      o.branchName,
      o.selectedArea,
      o.customerAddress,
      o.orderMode,
      o.itemCount,
      o.subtotal,
      o.tax ?? 0,
      o.deliveryFee,
      o.discount ?? 0,
      o.total,
      o.paymentMethod,
      o.paymentStatus,
      o.assignedRiderName || "Unassigned",
      o.status,
      o.createdAt
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `restaurantos_orders_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast("Report Exported", "Orders CSV downloaded successfully.", "success");
  };

  const patchOrderLocally = (orderId, patch) => {
    setLocalOverrides((prev) => ({
      ...prev,
      [orderId]: { ...(prev[orderId] || {}), ...patch }
    }));
    if (selectedOrder && selectedOrder.orderId === orderId) {
      setSelectedOrder((prev) => (prev ? { ...prev, ...patch } : prev));
    }
  };

  const openAssignModal = async (order) => {
    setOpenMenuId("");
    setAssignTarget(order);
    setAssignMode("open");
    setSelectedChefId("");
    setAssignNote("Open kitchen");
    setChefsLoading(true);
    const result = await getRestaurantChefs({
      frontendDomainUrl: getFrontendDomainUrl(),
      branchName: order?.branchName || ""
    });
    setChefsLoading(false);
    if (!result.ok) {
      setChefs([]);
      setChefsMeta({ availableCount: 0, busyCount: 0 });
      addToast("Chefs load failed", result.message || "Could not load chefs.", "error");
      return;
    }
    setChefs(result.chefs || []);
    setChefsMeta({
      availableCount: result.availableCount || 0,
      busyCount: result.busyCount || 0
    });
  };

  const handleAcceptOrder = async () => {
    const order = assignTarget;
    const orderId = order?.orderId || order?.id;
    if (!orderId || actionBusyId) return;

    const availableChefs = chefs.filter((c) => c.canAssign && !c.isBusy);
    const chefId = assignMode === "chef" ? selectedChefId : "";
    if (assignMode === "chef") {
      if (!chefId) {
        addToast("Pick a chef", "Select an available chef, or use Open Kitchen.", "error");
        return;
      }
      const chef = availableChefs.find((c) => c.id === chefId);
      if (!chef) {
        addToast("Chef unavailable", "Only free chefs can be assigned.", "error");
        return;
      }
    }

    setActionBusyId(orderId);
    const note =
      assignNote.trim() ||
      (chefId
        ? `Assign to ${availableChefs.find((c) => c.id === chefId)?.name || "chef"}`
        : "Open kitchen");
    const result = await confirmRestaurantOrder({
      orderId,
      note,
      assignedChefId: chefId,
      openKitchen: !chefId,
      frontendDomainUrl: getFrontendDomainUrl()
    });
    setActionBusyId("");
    if (!result.ok) {
      addToast("Accept failed", result.message || "Could not confirm order.", "error");
      return;
    }
    const nextStatus = result.order?.status || "confirmed";
    const chefName =
      result.order?.assignedChefName ||
      chefs.find((c) => c.id === chefId)?.name ||
      "";
    patchOrderLocally(orderId, {
      status: nextStatus,
      assignedChefId: chefId || result.order?.assignedChefId || "",
      assignedChefName: chefName || result.order?.assignedChefName || "",
      isOpenKitchen: !chefId,
      ...(result.order || {})
    });
    setAssignTarget(null);
    addToast(
      "Order Accepted",
      chefId
        ? `${order.orderNumber || orderId} assigned to ${chefName || "chef"}.`
        : `${order.orderNumber || orderId} sent to open kitchen.`,
      "success"
    );
    emitOrdersRefresh("order-confirmed");
    void loadOrders({ silent: true });
  };

  const openRejectModal = (order) => {
    setOpenMenuId("");
    setRejectTarget(order);
    setRejectReason("Out of stock");
  };

  const handleRejectOrder = async () => {
    const order = rejectTarget;
    const orderId = order?.orderId || order?.id;
    if (!orderId || actionBusyId) return;
    const reason = rejectReason.trim() || "Out of stock";
    setActionBusyId(orderId);
    const result = await rejectRestaurantOrder({
      orderId,
      reason,
      frontendDomainUrl: getFrontendDomainUrl()
    });
    setActionBusyId("");
    if (!result.ok) {
      addToast("Reject failed", result.message || "Could not reject order.", "error");
      return;
    }
    patchOrderLocally(orderId, {
      status: result.order?.status || "cancelled",
      ...(result.order || {})
    });
    setRejectTarget(null);
    addToast("Order Rejected", `${order.orderNumber || orderId} was rejected.`, "info");
    emitOrdersRefresh("order-rejected");
    void loadOrders({ silent: true });
  };

  const openRiderAssignModal = async (order) => {
    setOpenMenuId("");
    setRiderAssignTarget(order);
    setRiderAssignMode("open");
    setSelectedRiderId("");
    setRiderAssignNote("Open delivery");
    setRidersLoading(true);
    const result = await getRestaurantRiders({
      frontendDomainUrl: getFrontendDomainUrl(),
      branchName: order?.branchName || ""
    });
    setRidersLoading(false);
    if (!result.ok) {
      setRidersApi([]);
      setRidersMeta({ availableCount: 0, busyCount: 0 });
      addToast("Riders load failed", result.message || "Could not load riders.", "error");
      return;
    }
    setRidersApi(result.riders || []);
    setRidersMeta({
      availableCount: result.availableCount || 0,
      busyCount: result.busyCount || 0
    });
  };

  const handleAssignRider = async () => {
    const order = riderAssignTarget;
    const orderId = order?.orderId || order?.id;
    if (!orderId || actionBusyId) return;

    const available = ridersApi.filter((r) => r.canAssign && !r.isBusy);
    const riderId = riderAssignMode === "rider" ? selectedRiderId : "";
    if (riderAssignMode === "rider") {
      if (!riderId) {
        addToast("Pick a rider", "Select an available rider, or use Open Delivery.", "error");
        return;
      }
      if (!available.find((r) => r.id === riderId)) {
        addToast("Rider unavailable", "Only free riders can be assigned.", "error");
        return;
      }
    }

    setActionBusyId(orderId);
    const riderName = ridersApi.find((r) => r.id === riderId)?.name || "";
    const note =
      riderAssignNote.trim() ||
      (riderId ? `Assign to ${riderName || "rider"}` : "Open delivery");
    const result = await assignOrderDelivery({
      orderId,
      assignedRiderId: riderId,
      openDelivery: !riderId,
      note,
      frontendDomainUrl: getFrontendDomainUrl()
    });
    setActionBusyId("");
    if (!result.ok) {
      addToast("Assign failed", result.message || "Could not assign delivery.", "error");
      return;
    }
    patchOrderLocally(orderId, {
      status: result.order?.status || "delivery_assigned",
      assignedRiderId: riderId || result.order?.assignedRiderId || "",
      assignedRiderName: riderName || result.order?.assignedRiderName || "",
      isOpenDelivery: !riderId,
      ...(result.order || {})
    });
    setRiderAssignTarget(null);
    addToast(
      "Delivery assigned",
      riderId
        ? `${order.orderNumber || orderId} assigned to ${riderName || "rider"}.`
        : `${order.orderNumber || orderId} sent to open delivery.`,
      "success"
    );
    emitOrdersRefresh("delivery-assigned");
    void loadOrders({ silent: true });
  };

  const handlePickupComplete = async (order) => {
    setOpenMenuId("");
    const orderId = order?.orderId || order?.id;
    if (!orderId || actionBusyId) return;
    setActionBusyId(orderId);
    const result = await markOrderDelivered({
      orderId,
      note: "Customer picked up",
      frontendDomainUrl: getFrontendDomainUrl()
    });
    setActionBusyId("");
    if (!result.ok) {
      addToast("Pickup failed", result.message || "Could not complete pickup.", "error");
      return;
    }
    patchOrderLocally(orderId, {
      status: result.order?.status || "delivered",
      ...(result.order || {})
    });
    addToast("Pickup complete", `${order.orderNumber || orderId} marked delivered.`, "success");
    emitOrdersRefresh("pickup-delivered");
    void loadOrders({ silent: true });
  };

  const lineName = (item) => item?.product?.name || item?.name || "Item";
  const lineTotal = (item) =>
    typeof item?.totalPrice === "number"
      ? item.totalPrice
      : typeof item?.lineTotal === "number"
        ? item.lineTotal
        : (Number(item?.unitPrice) || Number(item?.price) || 0) * (Number(item?.quantity) || 1);

  const orderModeLabel = (order) => {
    const mode = String(order?.orderMode || order?.channel || "delivery").toLowerCase();
    if (mode.includes("pick")) return "PICKUP";
    return "DELIVERY";
  };

  const statCards = [
    {
      key: "all",
      label: "Total Orders",
      count: totalCount,
      trend: "Live",
      icon: ShoppingBag,
      lightBg: "bg-[#FFF4ED]",
      darkBg: "bg-[#FF5A1F]/10 border-[#FF5A1F]/25",
      iconWrap: isDark ? "bg-[#FF5A1F]/20 text-[#FF5A1F]" : "bg-white text-[#FF5A1F]",
      spark: "#FF5A1F",
      accent: "text-[#FF5A1F]"
    },
    {
      key: "pending",
      label: "New / Pending",
      count: pendingCount,
      trend: sharePct(pendingCount),
      icon: Hourglass,
      lightBg: "bg-[#F3E8FF]",
      darkBg: "bg-purple-500/10 border-purple-500/25",
      iconWrap: isDark ? "bg-purple-500/20 text-purple-300" : "bg-white text-purple-600",
      spark: "#A855F7",
      accent: isDark ? "text-purple-300" : "text-purple-700"
    },
    {
      key: "confirmed",
      label: "Confirmed",
      count: confirmedCount,
      trend: sharePct(confirmedCount),
      icon: CheckCircle2,
      lightBg: "bg-[#DCFCE7]",
      darkBg: "bg-emerald-500/10 border-emerald-500/25",
      iconWrap: isDark ? "bg-emerald-500/20 text-emerald-300" : "bg-white text-emerald-600",
      spark: "#22C55E",
      accent: isDark ? "text-emerald-300" : "text-emerald-700"
    },
    {
      key: "kitchen",
      label: "In Kitchen",
      count: kitchenCount,
      trend: sharePct(kitchenCount),
      icon: Flame,
      lightBg: "bg-[#FEF3C7]",
      darkBg: "bg-amber-500/10 border-amber-500/25",
      iconWrap: isDark ? "bg-amber-500/20 text-amber-300" : "bg-white text-amber-600",
      spark: "#F59E0B",
      accent: isDark ? "text-amber-300" : "text-amber-700"
    },
    {
      key: "dispatch",
      label: "On Delivery",
      count: deliveryCount,
      trend: sharePct(deliveryCount),
      icon: Bike,
      lightBg: "bg-[#DBEAFE]",
      darkBg: "bg-sky-500/10 border-sky-500/25",
      iconWrap: isDark ? "bg-sky-500/20 text-sky-300" : "bg-white text-sky-600",
      spark: "#3B82F6",
      accent: isDark ? "text-sky-300" : "text-sky-700"
    },
    {
      key: "delivered",
      label: "Delivered",
      count: completedCount,
      trend: sharePct(completedCount),
      icon: Package,
      lightBg: "bg-[#D9F99D]",
      darkBg: "bg-lime-500/10 border-lime-500/25",
      iconWrap: isDark ? "bg-lime-500/20 text-lime-300" : "bg-white text-lime-700",
      spark: "#84CC16",
      accent: isDark ? "text-lime-300" : "text-lime-700"
    }
  ];

  const renderOrderActions = (order, { compact = false, menuKey = "d" } = {}) => {
    const isPending = order.status === "received" || order.status === "pending";
    const awaitingRider = order.status === "awaiting_delivery";
    const readyPickup = awaitingRider && isPickupOrder(order);
    const readyDelivery = awaitingRider && !isPickupOrder(order);
    const menuId = `${order.orderId}:${menuKey}`;
    const menuOpen = openMenuId === menuId;

    return (
      <div className="relative flex items-center gap-1.5 justify-end" ref={menuOpen ? menuRef : null}>
        <button
          type="button"
          onClick={() => {
            setIsInvoiceOpen(false);
            setSelectedOrder(order);
            setOpenMenuId("");
          }}
          className={`inline-flex items-center gap-1.5 shrink-0 h-8 px-2.5 sm:px-3 rounded-lg text-[11px] font-bold transition-colors cursor-pointer border ${
            isDark
              ? "bg-[#1D2128] hover:bg-[#FF5A1F]/15 border-[#292D35] hover:border-[#FF5A1F]/40 text-neutral-200 hover:text-[#FF5A1F]"
              : "bg-white hover:bg-[#FFF4ED] border-[#E5E7EB] hover:border-[#FF5A1F]/40 text-[#374151] hover:text-[#FF5A1F]"
          }`}
          title="View details"
        >
          <Eye className="w-3.5 h-3.5" />
          {!compact && <span className="hidden sm:inline">View</span>}
        </button>

        {(isPending || readyDelivery || readyPickup) && (
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenMenuId((prev) => (prev === menuId ? "" : menuId))
              }
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer transition-colors ${
                isDark
                  ? "border-[#292D35] bg-[#1D2128] text-neutral-300 hover:text-white"
                  : "border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]"
              }`}
              aria-label="More actions"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {menuOpen && (
              <div
                className={`absolute right-0 top-9 z-20 min-w-[148px] rounded-xl border p-1 shadow-xl ${
                  isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB]"
                }`}
              >
                {isPending && (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(actionBusyId)}
                      onClick={() => void openAssignModal(order)}
                      className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                        isDark ? "text-emerald-300 hover:bg-emerald-500/10" : "text-emerald-700 hover:bg-emerald-50"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(actionBusyId)}
                      onClick={() => openRejectModal(order)}
                      className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                        isDark ? "text-red-300 hover:bg-red-500/10" : "text-red-600 hover:bg-red-50"
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </>
                )}
                {readyDelivery && (
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void openRiderAssignModal(order)}
                    className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                      isDark ? "text-sky-300 hover:bg-sky-500/10" : "text-sky-700 hover:bg-sky-50"
                    }`}
                  >
                    <Bike className="w-3.5 h-3.5" />
                    Assign Rider
                  </button>
                )}
                {readyPickup && (
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void handlePickupComplete(order)}
                    className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                      isDark ? "text-cyan-300 hover:bg-cyan-500/10" : "text-cyan-700 hover:bg-cyan-50"
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    Complete Pickup
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderMobileCard = (order) => {
    const phone = order.customerPhone || order.customerContactNumber || "";
    const summary = itemsSummary(order);
    return (
      <div
        key={order.orderId}
        className={`rounded-2xl border p-4 space-y-3 ${panelBg} ${borderCol}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className={`flex items-center gap-1.5 font-mono font-bold text-sm ${pageText}`}>
              <Hash className="w-3.5 h-3.5 text-[#FF5A1F] shrink-0" />
              <span className="truncate">{order.orderNumber}</span>
            </div>
            <div className={`text-[10px] uppercase font-bold mt-0.5 ${subtle}`}>
              {orderModeLabel(order)}
            </div>
          </div>
          <div className={`font-mono font-black text-sm shrink-0 ${pageText}`}>
            {formatPrice(order.total)}
          </div>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <CustomerAvatar name={order.customerName} image={order.customerImage} isDark={isDark} />
          <div className="min-w-0">
            <div className={`text-xs font-semibold truncate flex items-center gap-1 ${pageText}`}>
              <span className="truncate">{order.customerName || "—"}</span>
              {order.customerIsVerified && (
                <BadgeCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              )}
            </div>
            <div className={`text-[10px] truncate ${subtle}`}>
              {order.selectedArea || order.branchName || "—"}
            </div>
          </div>
        </div>

        <div className={`flex items-center gap-1.5 text-[11px] ${muted}`}>
          <Phone className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{phone || "—"}</span>
        </div>
        <div className={`text-[10px] ${subtle}`}>{paymentDisplay(order.paymentMethod)}</div>

        <div className="flex items-center gap-2 min-w-0">
          {summary.image ? (
            <img
              src={summary.image}
              alt=""
              className={`w-9 h-9 rounded-lg object-cover border shrink-0 ${borderCol}`}
            />
          ) : (
            <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${insetBg} ${borderCol}`}>
              <Package className={`w-4 h-4 ${subtle}`} />
            </div>
          )}
          <div className={`text-[11px] truncate ${muted}`}>{summary.text}</div>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <StatusBadge status={order.status} isDark={isDark} />
          <div className={`inline-flex items-center gap-1 text-[10px] ${subtle}`}>
            <Clock className="w-3 h-3" />
            {relativeTime(order.createdAtRaw || order.createdAt)}
          </div>
        </div>

        {renderOrderActions(order, { menuKey: "m" })}
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1500px] mx-auto">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-11 w-11 items-center justify-center rounded-2xl shrink-0 ${
                isDark ? "bg-[#FF5A1F]/15 text-[#FF5A1F]" : "bg-[#FFF4ED] text-[#FF5A1F]"
              }`}
            >
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className={`text-xl sm:text-2xl font-black tracking-tight ${pageText}`}>
            Orders Management
          </h2>
              <p className={`text-xs mt-1 ${muted}`}>
                Track and manage all restaurant orders in one place.
          </p>
          {branchNames.length > 0 && (
                <p className={`text-[10px] mt-1 ${subtle}`}>
              Branch: {isAllBranches ? "All live branches" : branchNames[0]}
            </p>
          )}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-stretch sm:items-end gap-2">
          <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => loadOrders()}
            disabled={loading}
              className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-60 ${
                isDark
                  ? "bg-[#191B20] hover:bg-[#252830] border-[#292D35] text-white"
                  : "bg-white hover:bg-[#F8FAFC] border-[#E5E7EB] text-[#111827]"
              }`}
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#FF5A1F]" />
              ) : (
                <RefreshCw className="w-4 h-4 text-[#FF5A1F]" />
              )}
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
              className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all shadow-sm cursor-pointer ${
                isDark
                  ? "bg-[#252830] hover:bg-[#30343C] border-[#292D35] text-white"
                  : "bg-white hover:bg-[#F8FAFC] border-[#E5E7EB] text-[#111827]"
              }`}
          >
            <Download className="w-4 h-4 text-[#FF5A1F]" />
              <span className="hidden sm:inline">Export</span>
          </button>
          </div>
          <div
            className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl border ${
              isDark ? "bg-[#191B20] border-[#292D35]" : "bg-[#F8FAFC] border-[#E5E7EB]"
            }`}
          >
            {TIME_FILTERS.map((tf) => {
              const active = timeRange === tf.key;
              return (
            <button
                  key={tf.key}
              type="button"
                  onClick={() => setTimeRange(tf.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                    active
                      ? "bg-[#FF5A1F] text-white shadow-sm"
                      : isDark
                        ? "text-neutral-400 hover:text-white"
                        : "text-[#6B7280] hover:text-[#111827]"
                  }`}
                >
                  {tf.key === "custom" && <Calendar className="w-3.5 h-3.5" />}
                  {tf.label}
            </button>
              );
            })}
          </div>
          {timeRange === "custom" && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:border-[#FF5A1F] ${fieldBg}`}
            />
          )}
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          const active = statusFilter === stat.key;
          return (
            <button
            key={stat.key}
              type="button"
            onClick={() => setStatusFilter(stat.key)}
              className={`relative overflow-hidden text-left p-3.5 rounded-2xl border cursor-pointer transition-all ${
                isDark ? stat.darkBg : `${stat.lightBg} border-transparent`
              } ${
                active
                  ? isDark
                    ? "ring-2 ring-[#FF5A1F]/50"
                    : "ring-2 ring-[#FF5A1F]/40 shadow-sm"
                  : isDark
                    ? "hover:border-[#404550]"
                    : "hover:shadow-sm"
              }`}
            >
              <div className="relative z-10">
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`h-9 w-9 rounded-full flex items-center justify-center shadow-sm ${stat.iconWrap}`}
                  >
                    <Icon className="w-4 h-4" />
          </div>
                  <span
                    className={`text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded-full ${
                      isDark ? "bg-white/5 text-neutral-400" : "bg-white/70 text-[#6B7280]"
                    }`}
                  >
                    {stat.trend}
                  </span>
                </div>
                <div className={`text-[10px] uppercase font-bold mt-3 ${stat.accent}`}>
                  {stat.label}
                </div>
                <div className={`text-2xl font-extrabold mt-0.5 tabular-nums ${pageText}`}>
                  {stat.count}
                </div>
              </div>
              <Sparkline color={stat.spark} />
            </button>
          );
        })}
      </div>

      {/* Recent Orders panel */}
      <div className={`rounded-2xl border overflow-hidden shadow-sm ${panelBg} ${borderCol}`}>
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-4 border-b ${borderCol}`}
        >
          <div>
            <h3 className={`text-sm sm:text-base font-black ${pageText}`}>Recent Orders</h3>
            <p className={`text-[11px] mt-0.5 ${muted}`}>
              {filteredOrders.length} order{filteredOrders.length === 1 ? "" : "s"} shown
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setTimeRange("all");
              setSearchQuery("");
            }}
            className="inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-[#FF5A1F] hover:bg-[#e64f1a] text-white text-[11px] font-black transition-colors cursor-pointer self-start sm:self-auto"
          >
            View All Orders
          </button>
        </div>

        <div className="px-4 sm:px-5 py-3">
      <div className="relative max-w-md">
            <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${subtle}`} />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by order #, name, email, or phone..."
              className={`w-full border rounded-xl pl-10 pr-4 py-2.5 text-xs focus:outline-none focus:border-[#FF5A1F] ${fieldBg}`}
        />
          </div>
      </div>

      {error && (
          <div className="mx-4 sm:mx-5 mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-400">
          {error}
        </div>
      )}

      {loading && (
          <div className={`py-14 text-center text-xs ${muted}`}>
          <span className="inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#FF5A1F]" />
            Loading orders…
          </span>
        </div>
      )}

      {!loading && filteredOrders.length === 0 && (
          <div className={`py-14 text-center text-xs ${muted}`}>
          No orders found matching the filter criteria.
        </div>
      )}

        {/* Desktop table */}
        {!loading && filteredOrders.length > 0 && (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[980px] text-left">
                <thead>
                  <tr
                    className={`border-y text-[10px] uppercase font-black tracking-wider ${borderCol} ${
                      isDark ? "bg-[#101216] text-neutral-500" : "bg-[#F8FAFC] text-[#9CA3AF]"
                    }`}
                  >
                    <th className="px-5 py-3 font-black">Order #</th>
                    <th className="px-4 py-3 font-black">Customer</th>
                    <th className="px-4 py-3 font-black">Phone</th>
                    <th className="px-4 py-3 font-black">Items</th>
                    <th className="px-4 py-3 font-black">Total</th>
                    <th className="px-4 py-3 font-black">Status</th>
                    <th className="px-4 py-3 font-black">Placed At</th>
                    <th className="px-5 py-3 font-black text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? "divide-[#292D35]/60" : "divide-[#E5E7EB]"}`}>
          {filteredOrders.map((order) => {
            const phone = order.customerPhone || order.customerContactNumber || "";
                    const summary = itemsSummary(order);
            return (
                      <tr key={order.orderId} className={`transition-colors ${hoverRow}`}>
                        <td className="px-5 py-3.5 align-middle">
                          <div className={`flex items-center gap-1.5 font-mono font-bold text-xs ${pageText}`}>
                            <Hash className="w-3.5 h-3.5 text-[#FF5A1F] shrink-0" />
                      {order.orderNumber}
                    </div>
                          <div className={`text-[9px] uppercase font-bold mt-0.5 pl-5 ${subtle}`}>
                            {orderModeLabel(order)}
                    </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex items-center gap-2 min-w-0">
                    <CustomerAvatar
                      name={order.customerName}
                      image={order.customerImage}
                      size="sm"
                              isDark={isDark}
                    />
                    <div className="min-w-0">
                              <div className={`text-xs font-semibold truncate flex items-center gap-1 ${pageText}`}>
                        <span className="truncate">{order.customerName || "—"}</span>
                        {order.customerIsVerified && (
                                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        )}
                      </div>
                              <div className={`text-[10px] truncate ${subtle}`}>
                                {order.selectedArea || order.branchName || "—"}
                      </div>
                    </div>
                  </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className={`flex items-center gap-1.5 text-[11px] ${muted}`}>
                            <Phone className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{phone || "—"}</span>
                      </div>
                          <div className={`text-[10px] mt-0.5 pl-5 ${subtle}`}>
                            {paymentDisplay(order.paymentMethod)}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex items-center gap-2 min-w-0 max-w-[200px]">
                            {summary.image ? (
                              <img
                                src={summary.image}
                                alt=""
                                className={`w-8 h-8 rounded-lg object-cover border shrink-0 ${borderCol}`}
                              />
                            ) : (
                              <div
                                className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${insetBg} ${borderCol}`}
                              >
                                <Package className={`w-3.5 h-3.5 ${subtle}`} />
                              </div>
                            )}
                            <span className={`text-[11px] truncate ${muted}`}>{summary.text}</span>
                    </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className={`font-mono font-black text-xs tabular-nums ${pageText}`}>
                            {formatPrice(order.total)}
                  </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <StatusBadge status={order.status} isDark={isDark} />
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className={`inline-flex items-center gap-1.5 text-[11px] ${muted}`}>
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            {relativeTime(order.createdAtRaw || order.createdAt)}
                  </div>
                        </td>
                        <td className="px-5 py-3.5 align-middle">
                          {renderOrderActions(order, { menuKey: "d" })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
                  </div>

            {/* Mobile / tablet cards */}
            <div className="lg:hidden space-y-3 px-4 sm:px-5 pb-5">
              {filteredOrders.map((order) => renderMobileCard(order))}
                  </div>
          </>
        )}
                </div>

      {selectedOrder && !isInvoiceOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
                      <button
                        type="button"
            aria-label="Close order details"
            className={`absolute inset-0 cursor-pointer ${
              isDark ? "bg-black/65" : "bg-[#0F172A]/40"
            } backdrop-blur-[2px]`}
            onClick={() => setSelectedOrder(null)}
          />
          <aside
            className={`relative z-10 flex h-full w-full max-w-[440px] sm:max-w-[480px] flex-col shadow-2xl animate-in slide-in-from-right duration-300 ${
              isDark ? "bg-[#14161B] border-l border-[#292D35]" : "bg-[#F7F8FA] border-l border-[#E5E7EB]"
            }`}
          >
            {/* Orange header */}
            <div className="shrink-0 bg-gradient-to-r from-[#FF5A1F] via-[#FF6A2F] to-[#E8481A] px-4 py-4 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-white">
                    <ShoppingBag className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                    <h3 className="text-base font-black text-white sm:text-lg">Order Details</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-white/95">
                        {String(selectedOrder.orderNumber || "").startsWith("#")
                          ? selectedOrder.orderNumber
                          : `#${selectedOrder.orderNumber}`}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                        <StatusIcon status={selectedOrder.status} className="h-3 w-3" />
                        {statusLabel(selectedOrder.status)}
                      </span>
                  </div>
                    <p className="mt-1 text-[11px] text-white/80">
                      {selectedOrder.branchName || "Branch"}
                      {selectedOrder.createdAt ? ` · ${selectedOrder.createdAt}` : ""}
                    </p>
                  </div>
                </div>
                    <button
                      type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                    </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-4 sm:px-5 space-y-4">
              {/* Timeline */}
              <div
                className={`rounded-2xl border p-3.5 sm:p-4 ${
                  isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB] shadow-sm"
                }`}
              >
                <div className="flex items-start justify-between gap-1 overflow-x-auto pb-1">
                  {buildOrderTimeline(selectedOrder).map((step, index, arr) => (
                    <div key={step.key} className="relative flex min-w-[64px] flex-1 flex-col items-center">
                      {index < arr.length - 1 ? (
                        <div
                          className={`absolute top-[13px] left-[calc(50%+14px)] right-[calc(-50%+14px)] h-[3px] rounded-full ${
                            step.done || arr[index + 1]?.done || arr[index + 1]?.active
                              ? "bg-[#FF5A1F]"
                              : isDark
                                ? "bg-[#2A2F38]"
                                : "bg-[#E5E7EB]"
                          }`}
                        />
                      ) : null}
                      <div
                        className={`relative z-[1] flex h-7 w-7 items-center justify-center rounded-full border-2 ${
                          step.done
                            ? "border-[#FF5A1F] bg-[#FF5A1F] text-white"
                            : step.active
                              ? "border-[#FF5A1F] bg-white text-[#FF5A1F] shadow-[0_0_0_4px_rgba(255,90,31,0.18)]"
                              : isDark
                                ? "border-[#3A3F4A] bg-[#14161B] text-neutral-500"
                                : "border-[#E5E7EB] bg-[#F8FAFC] text-[#9CA3AF]"
                        }`}
                      >
                        {step.done ? <Check className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full bg-current" />}
                      </div>
                      <div
                        className={`mt-2 text-center text-[10px] font-bold leading-tight ${
                          step.done || step.active
                            ? isDark
                              ? "text-white"
                              : "text-[#111827]"
                            : subtle
                        }`}
                      >
                        {step.label}
                      </div>
                      <div className={`mt-0.5 text-[9px] font-semibold ${subtle}`}>
                        {step.time || "—"}
              </div>
            </div>
          ))}
              </div>
            </div>

            {/* Customer */}
              <div
                className={`rounded-2xl border p-3.5 ${
                  isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB] shadow-sm"
                }`}
              >
              <div className="flex items-start gap-3">
                <CustomerAvatar
                  name={selectedOrder.customerName}
                  image={selectedOrder.customerImage}
                  size="lg"
                    isDark={isDark}
                />
                  <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-sm font-black ${pageText}`}>
                        {selectedOrder.customerName || "Guest"}
                      </span>
                      {selectedOrder.customerIsVerified ? (
                        <BadgeCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                      ) : null}
                      {selectedOrder.customerGender ? (
                        <span className={`text-[10px] capitalize ${subtle}`}>
                        · {selectedOrder.customerGender}
                      </span>
                      ) : null}
                  </div>
                    {selectedOrder.customerPhone ? (
                      <div className={`mt-1 flex items-center gap-1.5 text-xs ${muted}`}>
                        <Phone className={`h-3.5 w-3.5 ${subtle}`} />
                      {selectedOrder.customerPhone}
                  </div>
                    ) : null}
                    {selectedOrder.customerEmail ? (
                      <div className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${muted}`}>
                        <Mail className={`h-3.5 w-3.5 shrink-0 ${subtle}`} />
                        <span className="truncate">{selectedOrder.customerEmail}</span>
                    </div>
                    ) : null}
                    <div className={`mt-1 flex items-start gap-1.5 text-[11px] ${muted}`}>
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF5A1F]" />
                      <span className="leading-snug">
                        {selectedOrder.customerAddress || selectedOrder.selectedArea || "Address not provided"}
                      </span>
                </div>
                    {selectedOrder.customerId ? (
                      <div className={`mt-1 font-mono text-[10px] ${subtle}`}>
                        ID: {selectedOrder.customerId}
              </div>
                    ) : null}
            </div>
                  {selectedOrder.customerPhone ? (
                    <a
                      href={`tel:${String(selectedOrder.customerPhone).replace(/\s/g, "")}`}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FF5A1F] px-3 py-2 text-[11px] font-black text-white hover:bg-[#E04810]"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      Call
                    </a>
                  ) : null}
              </div>
            </div>

            {/* Items */}
            <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className={`inline-flex items-center gap-1.5 text-sm font-black ${pageText}`}>
                    <Box className="h-4 w-4 text-[#FF5A1F]" />
                    Order Items
              </div>
                  <span className="rounded-lg bg-[#FF5A1F]/15 px-2 py-0.5 text-[10px] font-black text-[#FF5A1F]">
                    {selectedOrder.itemCount || selectedOrder.items?.length || 0} Items
                    {selectedOrder.uniqueItemsCount
                      ? ` · ${selectedOrder.uniqueItemsCount} unique`
                      : ""}
                  </span>
                </div>
                <div className="space-y-3">
                  {selectedOrder.items?.length ? (
                    selectedOrder.items.map((item, index) => (
                      <OrderItemDetailCard
                        key={item.id || `${item.productId}-${item.name}-${index}`}
                        item={item}
                        index={index}
                        formatPrice={formatPrice}
                        isDark={isDark}
                        borderCol={borderCol}
                        insetBg={insetBg}
                        pageText={pageText}
                        muted={muted}
                        subtle={subtle}
                      />
                    ))
                  ) : (
                    <div className={`rounded-2xl border p-4 text-xs ${insetBg} ${borderCol} ${muted}`}>
                      No line items returned for this order.
                        </div>
                      )}
                            </div>
                          </div>

              {selectedOrder.notes ? (
                <div className={`rounded-2xl border p-3.5 text-xs ${insetBg} ${borderCol}`}>
                  <div className={`mb-1 text-[10px] font-bold uppercase ${subtle}`}>Order Notes</div>
                  <div className={muted}>{selectedOrder.notes}</div>
                          </div>
              ) : null}

              {/* Delivery + Payment */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div
                  className={`rounded-2xl border p-3.5 ${
                    isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB] shadow-sm"
                  }`}
                >
                  <div className={`text-xs font-black ${pageText}`}>Delivery Details</div>
                  <div className="mt-3 space-y-2 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className={subtle}>Delivery Type</span>
                      <span className={`font-bold capitalize ${pageText}`}>
                        {isPickupOrder(selectedOrder)
                          ? "Pickup"
                          : selectedOrder.orderMode || selectedOrder.channel || "Home Delivery"}
                      </span>
                        </div>
                    <div className="flex justify-between gap-2">
                      <span className={subtle}>Address</span>
                      <span className={`max-w-[58%] text-right font-semibold leading-snug ${pageText}`}>
                        {selectedOrder.selectedArea ||
                          selectedOrder.customerAddress ||
                          "—"}
                      </span>
                        </div>
                    <div className="flex justify-between gap-2">
                      <span className={subtle}>Estimated Time</span>
                      <span className={`font-bold ${pageText}`}>
                        {selectedOrder.prepareStartsInMinutes
                          ? `${selectedOrder.prepareStartsInMinutes} min`
                          : "30-45 min"}
                      </span>
                    </div>
                    {selectedOrder.latitude && selectedOrder.longitude ? (
                      <a
                        href={`https://www.google.com/maps?q=${encodeURIComponent(
                          `${selectedOrder.latitude},${selectedOrder.longitude}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 pt-1 text-[11px] font-bold text-[#FF5A1F] hover:underline"
                      >
                        <Navigation className="h-3 w-3" />
                        Open in Maps
                      </a>
                        ) : null}
                      </div>
                    </div>

                <div
                  className={`rounded-2xl border p-3.5 ${
                    isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB] shadow-sm"
                  }`}
                >
                  <div className={`text-xs font-black ${pageText}`}>Payment Details</div>
                  <div className="mt-3 space-y-2 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className={subtle}>Payment Method</span>
                      <span className={`text-right font-bold ${pageText}`}>
                        {paymentDisplay(selectedOrder.paymentMethod).replace("COD - ", "")}
                      </span>
                  </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={subtle}>Payment Status</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                          String(selectedOrder.paymentStatus || "pending").toLowerCase() === "paid"
                            ? "bg-emerald-500/15 text-emerald-500"
                            : "bg-amber-500/15 text-amber-600"
                        }`}
                      >
                        {selectedOrder.paymentStatus || "Pending"}
                      </span>
                  </div>
                    <div className="flex justify-between gap-2">
                      <span className={subtle}>Currency</span>
                      <span className={`font-bold ${pageText}`}>
                        {selectedOrder.currency || "PKR"}
                      </span>
              </div>
            </div>
              </div>
              </div>

              {/* Summary + actions */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div
                  className={`rounded-2xl border p-3.5 ${
                    isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB] shadow-sm"
                  }`}
                >
                  <div className={`text-xs font-black ${pageText}`}>Order Summary</div>
                  <div className={`mt-3 space-y-1.5 text-[11px] ${muted}`}>
              <div className="flex justify-between">
                <span>Subtotal</span>
                      <span className={`font-mono font-bold ${pageText}`}>
                        {formatPrice(selectedOrder.subtotal)}
                      </span>
              </div>
              <div className="flex justify-between">
                <span>Tax</span>
                      <span className={`font-mono font-bold ${pageText}`}>
                        {formatPrice(selectedOrder.tax ?? 0)}
                      </span>
              </div>
              <div className="flex justify-between">
                <span>Delivery Fee</span>
                      <span className={`font-mono font-bold ${pageText}`}>
                        {formatPrice(selectedOrder.deliveryFee)}
                      </span>
              </div>
                    {(selectedOrder.discount ?? 0) > 0 ? (
                      <div className="flex justify-between text-emerald-500">
                  <span>Discount</span>
                        <span className="font-mono font-bold">
                          −{formatPrice(selectedOrder.discount)}
                        </span>
                </div>
                    ) : null}
                    <div
                      className={`flex justify-between border-t pt-2 text-sm font-black ${borderCol} ${pageText}`}
                    >
                      <span>Total</span>
                      <span className="font-mono text-[#FF5A1F]">
                        {formatPrice(selectedOrder.total)}
                      </span>
              </div>
              </div>
            </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setIsInvoiceOpen(true)}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-black cursor-pointer ${
                      isDark
                        ? "border-[#292D35] bg-[#191B20] text-neutral-200 hover:bg-[#1F232B]"
                        : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <Printer className="h-4 w-4" />
                    Print Invoice
                  </button>

            {(selectedOrder.status === "received" || selectedOrder.status === "pending") && (
                    <>
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void openAssignModal(selectedOrder)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] py-2.5 text-xs font-black text-white hover:bg-[#E04810] cursor-pointer disabled:opacity-60"
                  >
                    {actionBusyId === selectedOrder.orderId ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                          <Check className="h-4 w-4" />
                    )}
                    Accept → Kitchen
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => openRejectModal(selectedOrder)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-500 py-2.5 text-xs font-black text-white cursor-pointer disabled:opacity-60"
                  >
                        <Ban className="h-4 w-4" />
                    Reject Order
                  </button>
                    </>
                  )}

                {selectedOrder.status === "awaiting_delivery" && !isPickupOrder(selectedOrder) ? (
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void openRiderAssignModal(selectedOrder)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] py-2.5 text-xs font-black text-white hover:bg-[#E04810] cursor-pointer disabled:opacity-60"
                  >
                      <Bike className="h-4 w-4" />
                      Update Status · Assign Rider
                  </button>
                  ) : null}

                  {selectedOrder.status === "awaiting_delivery" && isPickupOrder(selectedOrder) ? (
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void handlePickupComplete(selectedOrder)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] py-2.5 text-xs font-black text-white hover:bg-[#E04810] cursor-pointer disabled:opacity-60"
                  >
                    {actionBusyId === selectedOrder.orderId ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                        <Check className="h-4 w-4" />
                    )}
                      Mark Picked Up
                  </button>
                  ) : null}

                  {!(
                    selectedOrder.status === "received" ||
                    selectedOrder.status === "pending" ||
                    selectedOrder.status === "awaiting_delivery"
                  ) ? (
                    <div
                      className={`rounded-xl border px-3 py-2.5 text-[11px] font-semibold ${
                        isDark
                          ? "border-[#292D35] bg-[#191B20] text-neutral-300"
                          : "border-[#E5E7EB] bg-white text-[#4B5563]"
                      }`}
                    >
                      Status updates from kitchen / delivery flow.
                      <div className="mt-1">
                        <StatusBadge status={selectedOrder.status} isDark={isDark} />
                      </div>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setIsInvoiceOpen(true)}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-black cursor-pointer ${
                      isDark
                        ? "border-[#292D35] bg-[#191B20] text-neutral-200 hover:bg-[#1F232B]"
                        : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <FileText className="h-4 w-4" />
                    View Receipt
                  </button>
                </div>
              </div>

              {/* Assignments */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className={`rounded-2xl border p-3.5 ${insetBg} ${borderCol}`}>
                  <div className={`mb-2 text-[10px] font-bold uppercase ${subtle}`}>
                    Kitchen Assignment
                  </div>
                  {selectedOrder.assignedChefName || selectedOrder.assignedChefId ? (
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-sky-500">
                      <ChefHat className="h-4 w-4" />
                      {selectedOrder.assignedChefName || selectedOrder.assignedChefId}
                    </div>
                  ) : ["confirmed", "kitchen_accepted", "preparing", "packing", "ready"].includes(
                      String(selectedOrder.status || "")
                    ) ? (
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FF5A1F]">
                      <Users className="h-4 w-4" />
                      Open kitchen
                    </div>
                  ) : (
                    <div className={`text-[11px] ${subtle}`}>Not assigned yet</div>
                  )}
                </div>
                <div className={`rounded-2xl border p-3.5 ${insetBg} ${borderCol}`}>
                  <div className={`mb-2 text-[10px] font-bold uppercase ${subtle}`}>
                    Delivery Assignment
                  </div>
                  {selectedOrder.assignedRiderName || selectedOrder.assignedRiderId ? (
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-500">
                      <Bike className="h-4 w-4" />
                      {selectedOrder.assignedRiderName || selectedOrder.assignedRiderId}
                    {selectedOrder.assignedRiderPhone
                      ? ` · ${selectedOrder.assignedRiderPhone}`
                      : ""}
                  </div>
                ) : selectedOrder.status === "delivery_assigned" ? (
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-500">
                      <Users className="h-4 w-4" />
                      Open delivery pool
                  </div>
                ) : (
                    <div className={`text-[11px] ${subtle}`}>Not assigned yet</div>
                )}
                </div>
              </div>

              {Array.isArray(selectedOrder.statusHistory) &&
              selectedOrder.statusHistory.length > 0 ? (
                <div
                  className={`rounded-2xl border p-3.5 ${
                    isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB] shadow-sm"
                  }`}
                >
                  <div className={`mb-2 text-[10px] font-bold uppercase ${subtle}`}>
                    Status History
                  </div>
                  <ul className="space-y-2">
                    {selectedOrder.statusHistory.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
              <div>
                          <div className={`font-semibold capitalize ${pageText}`}>
                            {String(entry.status || "").replace(/_/g, " ")}
                </div>
                          {entry.note ? (
                            <div className={`mt-0.5 text-[10px] ${muted}`}>{entry.note}</div>
                          ) : null}
              </div>
                        <div className={`shrink-0 text-[10px] ${subtle}`}>
                          {entry.at || formatClockTime(entry.at)}
            </div>
                      </li>
                    ))}
                  </ul>
          </div>
              ) : null}
            </div>
          </aside>
        </div>
      )}

      {assignTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
          <div
            className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto no-scrollbar ${
              isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className={`text-base font-black ${pageText}`}>Send to Kitchen</h3>
                <p className={`mt-1 text-xs ${muted}`}>
                  {assignTarget.orderNumber || assignTarget.orderId}
                  {assignTarget.branchName ? ` · ${assignTarget.branchName}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className={`rounded-lg p-1 cursor-pointer ${
                  isDark ? "text-neutral-400 hover:bg-[#252830] hover:text-white" : "text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#111827]"
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2">
                <div className="text-emerald-500/80 font-bold uppercase text-[9px]">Available</div>
                <div className="mt-0.5 font-mono text-lg font-black text-emerald-500">
                  {chefsMeta.availableCount}
                </div>
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2">
                <div className="text-amber-500/80 font-bold uppercase text-[9px]">Busy</div>
                <div className="mt-0.5 font-mono text-lg font-black text-amber-500">
                  {chefsMeta.busyCount}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setAssignMode("open");
                  setSelectedChefId("");
                  setAssignNote("Open kitchen");
                }}
                className={`rounded-xl border px-3 py-3 text-left cursor-pointer transition-colors ${
                  assignMode === "open"
                    ? "border-[#FF5A1F] bg-[#FF5A1F]/10"
                    : isDark
                      ? "border-[#292D35] bg-[#101216] hover:border-[#404550]"
                      : "border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#D1D5DB]"
                }`}
              >
                <div className={`flex items-center gap-2 text-xs font-black ${pageText}`}>
                  <Users className="w-4 h-4 text-[#FF5A1F]" />
                  Open Kitchen
                </div>
                <p className={`mt-1 text-[10px] leading-snug ${muted}`}>
                  All chefs get notified — any free chef can accept.
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssignMode("chef");
                  setAssignNote("Assign to chef");
                }}
                className={`rounded-xl border px-3 py-3 text-left cursor-pointer transition-colors ${
                  assignMode === "chef"
                    ? "border-[#FF5A1F] bg-[#FF5A1F]/10"
                    : isDark
                      ? "border-[#292D35] bg-[#101216] hover:border-[#404550]"
                      : "border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#D1D5DB]"
                }`}
              >
                <div className={`flex items-center gap-2 text-xs font-black ${pageText}`}>
                  <ChefHat className="w-4 h-4 text-sky-500" />
                  Assign Chef
                </div>
                <p className={`mt-1 text-[10px] leading-snug ${muted}`}>
                  Only selected available chef sees & prepares this order.
                </p>
              </button>
            </div>

            {assignMode === "chef" ? (
              <div className="space-y-2">
                <div className={`text-[11px] font-bold uppercase ${muted}`}>
                  Available chefs
                </div>
                {chefsLoading ? (
                  <div className={`flex items-center gap-2 py-6 justify-center text-xs ${muted}`}>
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF5A1F]" />
                    Loading chefs…
                  </div>
                ) : chefs.filter((c) => c.canAssign && !c.isBusy).length === 0 ? (
                  <div className={`rounded-xl border border-dashed px-3 py-6 text-center text-xs ${borderCol} ${subtle}`}>
                    No free chefs right now. Use Open Kitchen instead.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto no-scrollbar">
                    {chefs.map((chef) => {
                      const free = chef.canAssign && !chef.isBusy;
                      const selected = selectedChefId === chef.id;
                      return (
                        <button
                          key={chef.id}
                          type="button"
                          disabled={!free}
                          onClick={() => {
                            if (!free) return;
                            setSelectedChefId(chef.id);
                            setAssignNote(`Assign to ${chef.name}`);
                          }}
                          className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            !free
                              ? `opacity-55 cursor-not-allowed ${borderCol} ${insetBg}`
                              : selected
                                ? "border-sky-500/50 bg-sky-500/10 cursor-pointer"
                                : isDark
                                  ? "border-[#292D35] bg-[#101216] hover:border-[#404550] cursor-pointer"
                                  : "border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#D1D5DB] cursor-pointer"
                          }`}
                        >
                          {chef.profilePitcher ? (
                            <img
                              src={chef.profilePitcher}
                              alt={chef.name}
                              className={`w-9 h-9 rounded-full object-cover border ${borderCol}`}
                            />
                          ) : (
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black ${
                              isDark ? "bg-[#252830] text-neutral-300" : "bg-[#E5E7EB] text-[#6B7280]"
                            }`}>
                              {(chef.name || "?").charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className={`text-xs font-bold truncate ${pageText}`}>{chef.name}</div>
                            <div className={`text-[10px] truncate ${subtle}`}>
                              {(chef.branchNames || []).join(", ") || "All branches"}
                              {chef.activeOrdersCount
                                ? ` · ${chef.activeOrdersCount} active`
                                : ""}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                              free
                                ? "bg-emerald-500/15 text-emerald-500"
                                : "bg-amber-500/15 text-amber-500"
                            }`}
                          >
                            {free ? "Available" : "Busy"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            <label className="block space-y-1.5">
              <span className={`text-[11px] font-bold uppercase ${muted}`}>Note</span>
              <input
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                className="admin-field w-full rounded-xl px-3 py-2 text-sm"
                placeholder="Open kitchen"
              />
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className={`flex-1 rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${
                  isDark
                    ? "border-[#292D35] bg-[#101216] text-neutral-300"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusyId) || chefsLoading}
                onClick={() => void handleAcceptOrder()}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-black cursor-pointer disabled:opacity-60"
              >
                {actionBusyId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                {assignMode === "chef" ? "Assign & Confirm" : "Open Kitchen"}
              </button>
            </div>
          </div>
        </div>
      )}

      {riderAssignTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
          <div
            className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto no-scrollbar ${
              isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className={`text-base font-black ${pageText}`}>Send to Delivery</h3>
                <p className={`mt-1 text-xs ${muted}`}>
                  {riderAssignTarget.orderNumber || riderAssignTarget.orderId}
                  {riderAssignTarget.branchName ? ` · ${riderAssignTarget.branchName}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRiderAssignTarget(null)}
                className={`rounded-lg p-1 cursor-pointer ${
                  isDark ? "text-neutral-400 hover:bg-[#252830] hover:text-white" : "text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#111827]"
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2">
                <div className="text-emerald-500/80 font-bold uppercase text-[9px]">Available</div>
                <div className="mt-0.5 font-mono text-lg font-black text-emerald-500">
                  {ridersMeta.availableCount}
                </div>
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2">
                <div className="text-amber-500/80 font-bold uppercase text-[9px]">Busy</div>
                <div className="mt-0.5 font-mono text-lg font-black text-amber-500">
                  {ridersMeta.busyCount}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setRiderAssignMode("open");
                  setSelectedRiderId("");
                  setRiderAssignNote("Open delivery");
                }}
                className={`rounded-xl border px-3 py-3 text-left cursor-pointer transition-colors ${
                  riderAssignMode === "open"
                    ? "border-[#FF5A1F] bg-[#FF5A1F]/10"
                    : isDark
                      ? "border-[#292D35] bg-[#101216] hover:border-[#404550]"
                      : "border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#D1D5DB]"
                }`}
              >
                <div className={`flex items-center gap-2 text-xs font-black ${pageText}`}>
                  <Users className="w-4 h-4 text-[#FF5A1F]" />
                  Open Delivery
                </div>
                <p className={`mt-1 text-[10px] leading-snug ${muted}`}>
                  All riders get notified — any free rider can accept.
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRiderAssignMode("rider");
                  setRiderAssignNote("Assign to rider");
                }}
                className={`rounded-xl border px-3 py-3 text-left cursor-pointer transition-colors ${
                  riderAssignMode === "rider"
                    ? "border-[#FF5A1F] bg-[#FF5A1F]/10"
                    : isDark
                      ? "border-[#292D35] bg-[#101216] hover:border-[#404550]"
                      : "border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#D1D5DB]"
                }`}
              >
                <div className={`flex items-center gap-2 text-xs font-black ${pageText}`}>
                  <Bike className="w-4 h-4 text-cyan-500" />
                  Assign Rider
                </div>
                <p className={`mt-1 text-[10px] leading-snug ${muted}`}>
                  Only selected available rider sees & delivers this order.
                </p>
              </button>
            </div>

            {riderAssignMode === "rider" ? (
              <div className="space-y-2">
                <div className={`text-[11px] font-bold uppercase ${muted}`}>
                  Available riders
                </div>
                {ridersLoading ? (
                  <div className={`flex items-center gap-2 py-6 justify-center text-xs ${muted}`}>
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF5A1F]" />
                    Loading riders…
                  </div>
                ) : ridersApi.filter((r) => r.canAssign && !r.isBusy).length === 0 ? (
                  <div className={`rounded-xl border border-dashed px-3 py-6 text-center text-xs ${borderCol} ${subtle}`}>
                    No free riders right now. Use Open Delivery instead.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto no-scrollbar">
                    {ridersApi.map((rider) => {
                      const free = rider.canAssign && !rider.isBusy;
                      const selected = selectedRiderId === rider.id;
                      return (
                        <button
                          key={rider.id}
                          type="button"
                          disabled={!free}
                          onClick={() => {
                            if (!free) return;
                            setSelectedRiderId(rider.id);
                            setRiderAssignNote(`Assign to ${rider.name}`);
                          }}
                          className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            !free
                              ? `opacity-55 cursor-not-allowed ${borderCol} ${insetBg}`
                              : selected
                                ? "border-cyan-500/50 bg-cyan-500/10 cursor-pointer"
                                : isDark
                                  ? "border-[#292D35] bg-[#101216] hover:border-[#404550] cursor-pointer"
                                  : "border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#D1D5DB] cursor-pointer"
                          }`}
                        >
                          {rider.profilePitcher ? (
                            <img
                              src={rider.profilePitcher}
                              alt={rider.name}
                              className={`w-9 h-9 rounded-full object-cover border ${borderCol}`}
                            />
                          ) : (
                            <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-black ${
                              isDark ? "bg-[#252830] text-neutral-300" : "bg-[#E5E7EB] text-[#6B7280]"
                            }`}>
                              {(rider.name || "?").charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className={`text-xs font-bold truncate ${pageText}`}>{rider.name}</div>
                            <div className={`text-[10px] truncate ${subtle}`}>
                              {(rider.branchNames || []).join(", ") || "All branches"}
                              {rider.activeOrdersCount
                                ? ` · ${rider.activeOrdersCount} active`
                                : ""}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                              free
                                ? "bg-emerald-500/15 text-emerald-500"
                                : "bg-amber-500/15 text-amber-500"
                            }`}
                          >
                            {free ? "Available" : "Busy"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            <label className="block space-y-1.5">
              <span className={`text-[11px] font-bold uppercase ${muted}`}>Note</span>
              <input
                value={riderAssignNote}
                onChange={(e) => setRiderAssignNote(e.target.value)}
                className="admin-field w-full rounded-xl px-3 py-2 text-sm"
                placeholder="Open delivery"
              />
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRiderAssignTarget(null)}
                className={`flex-1 rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${
                  isDark
                    ? "border-[#292D35] bg-[#101216] text-neutral-300"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusyId) || ridersLoading}
                onClick={() => void handleAssignRider()}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 py-2.5 text-xs font-black text-black cursor-pointer disabled:opacity-60"
              >
                {actionBusyId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bike className="w-4 h-4" />
                )}
                {riderAssignMode === "rider" ? "Assign & Send" : "Open Delivery"}
              </button>
            </div>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-4 ${
              isDark ? "bg-[#191B20] border-[#292D35]" : "bg-white border-[#E5E7EB]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className={`text-base font-black ${pageText}`}>Reject Order</h3>
                <p className={`mt-1 text-xs ${muted}`}>
                  {rejectTarget.orderNumber || rejectTarget.orderId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className={`rounded-lg p-1 cursor-pointer ${
                  isDark ? "text-neutral-400 hover:bg-[#252830] hover:text-white" : "text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#111827]"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className={`block text-xs font-bold uppercase ${muted}`}>
              Reason
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
                className="admin-field mt-1.5 w-full rounded-xl px-3 py-2 text-sm"
                placeholder="Out of stock"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className={`flex-1 rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${
                  isDark
                    ? "border-[#292D35] bg-[#101216] text-neutral-300"
                    : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151]"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusyId)}
                onClick={() => void handleRejectOrder()}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-500 py-2.5 text-xs font-black text-white cursor-pointer disabled:opacity-60"
              >
                {actionBusyId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />}
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {isInvoiceOpen && selectedOrder && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white text-neutral-900 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto no-scrollbar font-mono text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <span className="font-sans font-bold text-sm text-neutral-900">Official Tax Invoice</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex items-center gap-1 px-3 py-1.5 bg-[#E51B23] text-white rounded-lg font-sans font-bold text-xs shadow cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsInvoiceOpen(false)}
                  className="px-2 py-1 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 rounded-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div id="print-area" className="space-y-4 p-2">
              <div className="text-center space-y-1">
                <h2 className="text-xl font-black font-sans tracking-tight">{config.name}</h2>
                <div className="text-[11px] text-neutral-600">{selectedOrder.branchName}</div>
                <div className="text-[10px] text-neutral-500">
                  Order #{selectedOrder.orderNumber} • {selectedOrder.createdAt}
                </div>
              </div>

              <div className="border-t border-dashed border-neutral-300 pt-2 space-y-1">
                <div>Customer: <strong>{selectedOrder.customerName}</strong></div>
                {selectedOrder.customerEmail && (
                  <div>Email: <strong>{selectedOrder.customerEmail}</strong></div>
                )}
                <div>Phone: <strong>{selectedOrder.customerPhone}</strong></div>
                <div>Address: <strong>{selectedOrder.customerAddress}</strong></div>
                {selectedOrder.selectedArea && (
                  <div>Area: <strong>{selectedOrder.selectedArea}</strong></div>
                )}
                {selectedOrder.assignedRiderName && (
                  <div>
                    Rider: <strong>{selectedOrder.assignedRiderName}</strong> ({selectedOrder.assignedRiderPhone})
                  </div>
                )}
                <div>
                  Payment: <strong>{paymentLabel(selectedOrder.paymentMethod, selectedOrder.paymentStatus)}</strong>
                </div>
              </div>

              <div className="border-t border-dashed border-neutral-300 pt-2 space-y-2">
                {selectedOrder.items && selectedOrder.items.length > 0 ? selectedOrder.items.map((item) => (
                  <div key={item.id || item.name} className="space-y-0.5">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div>{item.quantity}× {lineName(item)}</div>
                        {item.variant?.name && (
                          <div className="text-[10px] text-neutral-500">
                            {[item.variant.name, item.variant.size].filter(Boolean).join(" · ")}
                          </div>
                        )}
                        {Array.isArray(item.addons) && item.addons.map((addon) => (
                          <div key={addon.addonId || addon.name} className="text-[10px] text-neutral-500">
                            + {addon.name}
                            {addon.quantity > 1 ? ` ×${addon.quantity}` : ""} ({formatPrice(addon.lineTotal ?? addon.price ?? 0)})
                          </div>
                        ))}
                      </div>
                      <div className="font-bold shrink-0">{formatPrice(lineTotal(item))}</div>
                    </div>
                  </div>
                )) : (
                  <div className="flex justify-between">
                    <div>Order items</div>
                    <div>{formatPrice(selectedOrder.subtotal)}</div>
                  </div>
                )}
              </div>

              <div className="border-t border-dashed border-neutral-300 pt-2 space-y-1">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span>{formatPrice(selectedOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>Tax:</span>
                  <span>{formatPrice(selectedOrder.tax ?? 0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Delivery Fee:</span>
                  <span>{formatPrice(selectedOrder.deliveryFee)}</span>
                </div>
                {(selectedOrder.discount ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span>Discount:</span>
                    <span>−{formatPrice(selectedOrder.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black border-t border-neutral-900 pt-2">
                  <span>TOTAL ({selectedOrder.currency || "PKR"}):</span>
                  <span>{formatPrice(selectedOrder.total)}</span>
                </div>
              </div>

              <div className="text-center pt-3 border-t border-dashed border-neutral-300 text-[10px] text-neutral-500">
                Thank you for dining with {config.name}!
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export {
  OrdersPage
};
