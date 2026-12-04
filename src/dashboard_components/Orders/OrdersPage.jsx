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
  Rows3,
  LayoutGrid,
  Check,
  Ban,
  ChefHat,
  Users
} from "lucide-react";

function statusSelectClass(status) {
  const s = String(status || "");
  if (s === "received" || s === "pending") return "bg-purple-500/20 text-purple-400";
  if (s === "confirmed") return "bg-blue-500/20 text-blue-400";
  if (s === "kitchen_accepted") return "bg-sky-500/20 text-sky-400";
  if (s === "preparing") return "bg-amber-500/20 text-amber-400";
  if (s === "packing") return "bg-orange-500/20 text-orange-400";
  if (s === "ready") return "bg-emerald-500/20 text-emerald-400";
  if (s === "awaiting_delivery") return "bg-teal-500/20 text-teal-300";
  if (s === "delivery_assigned") return "bg-indigo-500/20 text-indigo-300";
  if (s === "out_for_delivery") return "bg-cyan-500/20 text-cyan-400";
  if (s === "delivered" || s === "completed") return "bg-neutral-500/15 text-neutral-500";
  return "bg-red-500/20 text-red-400";
}

function statusLabel(status) {
  const s = String(status || "").trim().toLowerCase();
  if (s === "received" || s === "pending") return "Pending";
  if (s === "confirmed") return "In Kitchen";
  if (s === "kitchen_accepted") return "Kitchen Accepted";
  if (s === "preparing") return "Preparing";
  if (s === "packing") return "Packing";
  if (s === "ready") return "Ready (Kitchen)";
  if (s === "awaiting_delivery") return "Awaiting Rider";
  if (s === "delivery_assigned") return "Rider Assigned";
  if (s === "out_for_delivery") return "Out for Delivery";
  if (s === "delivered" || s === "completed") return "Delivered";
  if (s === "cancelled" || s === "rejected") return "Cancelled";
  if (!s) return "—";
  return s.replace(/_/g, " ");
}

function StatusBadge({ status, className = "" }) {
  return (
    <span
      className={`inline-flex max-w-full items-center truncate rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-wide ${statusSelectClass(status)} ${className}`}
      title={statusLabel(status)}
    >
      {statusLabel(status)}
    </span>
  );
}

function paymentLabel(method, status) {
  const m = String(method || "cod").toUpperCase();
  const s = String(status || "pending");
  return `${m} · ${s}`;
}

function CustomerAvatar({ name, image, size = "md" }) {
  const dims =
    size === "lg"
      ? "w-14 h-14 text-base"
      : size === "sm"
        ? "w-8 h-8 text-[10px]"
        : "w-9 h-9 text-xs";
  const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";
  if (image) {
    return (
      <img
        src={image}
        alt={name || "Customer"}
        className={`${dims} rounded-full object-cover border border-[#292D35] bg-[#101216] shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${dims} rounded-full bg-[#252830] border border-[#292D35] text-neutral-300 font-bold flex items-center justify-center shrink-0`}
    >
      {initial}
    </div>
  );
}

function VariantLine({ variant }) {
  if (!variant) return null;
  const parts = [variant.name, variant.size, variant.portion ? `Portion ${variant.portion}` : ""]
    .filter(Boolean);
  if (!parts.length) return null;
  return <div className="text-[10px] text-neutral-400 mt-0.5">Variant: {parts.join(" · ")}</div>;
}

function AddonsList({ addons, formatPrice }) {
  if (!Array.isArray(addons) || !addons.length) return null;
  return (
    <ul className="mt-1 space-y-0.5">
      {addons.map((addon) => (
        <li key={addon.addonId || addon.name} className="text-[10px] text-neutral-400 flex justify-between gap-3">
          <span>
            + {addon.name}
            {addon.quantity > 1 ? ` ×${addon.quantity}` : ""}
          </span>
          <span className="font-mono text-neutral-300 shrink-0">
            {formatPrice(addon.lineTotal ?? addon.price ?? 0)}
          </span>
        </li>
      ))}
    </ul>
  );
}

const OrdersPage = ({ initialSelectedOrder }) => {
  const {
    formatPrice,
    addToast,
    config
  } = useRestaurant();
  const { liveBranches, activeBranchFilter, isAllBranches } = useBranchScope();
  const { clearOrderNotifications } = useOwnerNotifications();

  const [apiOrders, setApiOrders] = useState([]);
  const [localOverrides, setLocalOverrides] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState(
    initialSelectedOrder || null
  );
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [layoutMode, setLayoutMode] = useState(() => {
    if (typeof window === "undefined") return "rows";
    return window.localStorage.getItem("ros-orders-layout") === "cards"
      ? "cards"
      : "rows";
  });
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

  const setLayout = (mode) => {
    setLayoutMode(mode);
    try {
      window.localStorage.setItem("ros-orders-layout", mode);
    } catch {
      // ignore
    }
  };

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

  // Opening Orders page clears order notification badges (bell + sidebar)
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

  const filteredOrders = orders.filter((o) => {
    let matchesStatus = statusFilter === "all" || o.status === statusFilter;
    if (statusFilter === "kitchen") {
      matchesStatus = ["confirmed", "kitchen_accepted", "preparing", "packing"].includes(o.status);
    } else if (statusFilter === "dispatch") {
      matchesStatus = [
        "awaiting_delivery",
        "delivery_assigned",
        "out_for_delivery"
      ].includes(o.status);
    }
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

  const pendingCount = orders.filter((o) => o.status === "received").length;
  const confirmedCount = orders.filter((o) => o.status === "confirmed").length;
  const kitchenCount = orders.filter((o) =>
    ["confirmed", "kitchen_accepted", "preparing", "packing"].includes(o.status)
  ).length;
  const deliveryCount = orders.filter((o) =>
    ["awaiting_delivery", "delivery_assigned", "out_for_delivery"].includes(o.status)
  ).length;
  const completedCount = orders.filter((o) => o.status === "delivered" || o.status === "completed").length;
  const totalCount = orders.length;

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

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1500px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Orders Management
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Compact list — open View for full order details.
          </p>
          {branchNames.length > 0 && (
            <p className="text-[10px] text-neutral-500 mt-1">
              Branch: {isAllBranches ? "All live branches" : branchNames[0]}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 self-start sm:self-auto ml-auto">
          <button
            type="button"
            onClick={() => loadOrders()}
            disabled={loading}
            className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#191B20] hover:bg-[#252830] border border-[#292D35] text-white text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin text-[#FF5A1F]" /> : <RefreshCw className="w-4 h-4 text-[#FF5A1F]" />}
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#252830] hover:bg-[#30343C] border border-[#292D35] text-white text-xs font-bold transition-all shadow-sm shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#FF5A1F]" />
            <span className="hidden sm:inline">Export Orders (.CSV)</span>
            <span className="sm:hidden">Export</span>
          </button>
          <div
            className="inline-flex items-center rounded-xl border border-[#292D35] bg-[#191B20] p-1 shrink-0"
            role="group"
            aria-label="Orders layout"
          >
            <button
              type="button"
              onClick={() => setLayout("rows")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                layoutMode === "rows"
                  ? "bg-[#FF5A1F] text-white"
                  : "text-neutral-400 hover:text-white"
              }`}
              title="Row view"
            >
              <Rows3 className="w-3.5 h-3.5" />
              Rows
            </button>
            <button
              type="button"
              onClick={() => setLayout("cards")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                layoutMode === "cards"
                  ? "bg-[#FF5A1F] text-white"
                  : "text-neutral-400 hover:text-white"
              }`}
              title="Cards view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { key: "all", label: "Total", count: totalCount, active: "border-[#FF5A1F]", labelClass: "text-neutral-400" },
          { key: "received", label: "New / Pending", count: pendingCount, active: "border-purple-500", labelClass: "text-purple-400" },
          { key: "confirmed", label: "Confirmed", count: confirmedCount, active: "border-blue-500", labelClass: "text-blue-400" },
          { key: "kitchen", label: "In Kitchen", count: kitchenCount, active: "border-amber-500", labelClass: "text-amber-400" },
          { key: "dispatch", label: "Awaiting / Delivery", count: deliveryCount, active: "border-emerald-500", labelClass: "text-emerald-400" },
          { key: "delivered", label: "Delivered", count: completedCount, active: "border-neutral-400", labelClass: "text-neutral-400" }
        ].map((stat) => (
          <div
            key={stat.key}
            onClick={() => setStatusFilter(stat.key)}
            className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
              statusFilter === stat.key
                ? `bg-[#191B20] ${stat.active} shadow-sm`
                : "bg-[#191B20]/60 border-[#292D35] hover:border-[#404550]"
            }`}
          >
            <div className={`text-[10px] uppercase font-bold ${stat.labelClass}`}>{stat.label}</div>
            <div className="text-xl font-extrabold text-white mt-1">{stat.count}</div>
          </div>
        ))}
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by order #, name, email, or phone..."
          className="w-full bg-[#191B20] border border-[#292D35] rounded-xl pl-10 pr-4 py-2.5 text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-[#FF5A1F]"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-[#292D35] bg-[#14171C] py-12 text-center text-neutral-400 text-xs">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#FF5A1F]" />
            Loading orders…
          </span>
        </div>
      )}

      {!loading && filteredOrders.length === 0 && (
        <div className="rounded-2xl border border-[#292D35] bg-[#14171C] py-12 text-center text-neutral-400 text-xs">
          No orders found matching the filter criteria.
        </div>
      )}

      {!loading && filteredOrders.length > 0 && layoutMode === "rows" && (
        <div className="bg-[#14171C] border border-[#292D35] rounded-2xl overflow-hidden shadow-sm divide-y divide-[#292D35]/60">
          {filteredOrders.map((order) => {
            const phone = order.customerPhone || order.customerContactNumber || "";
            const pay = String(order.paymentMethod || "cod").toUpperCase();
            const isPending = order.status === "received" || order.status === "pending";
            const awaitingRider = order.status === "awaiting_delivery";
            const readyPickup = awaitingRider && isPickupOrder(order);
            const readyDelivery = awaitingRider && !isPickupOrder(order);
            return (
              <div
                key={order.orderId}
                className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 min-h-[56px] hover:bg-[#191B20]/50 transition-colors"
              >
                <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-[140px_minmax(140px,1.1fr)_minmax(120px,1fr)_56px_88px] items-center gap-x-3 gap-y-1.5">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-white text-[11px] sm:text-xs truncate">
                      {order.orderNumber}
                    </div>
                    <div className="text-[9px] uppercase text-neutral-500 truncate">
                      {order.orderMode || order.channel || "order"}
                    </div>
                  </div>

                  <div className="min-w-0 flex items-center gap-2">
                    <CustomerAvatar
                      name={order.customerName}
                      image={order.customerImage}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] sm:text-xs font-semibold text-neutral-200 truncate flex items-center gap-1">
                        <span className="truncate">{order.customerName || "—"}</span>
                        {order.customerIsVerified && (
                          <BadgeCheck className="w-3 h-3 text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <div className="text-[9px] text-neutral-500 truncate">
                        {order.branchName || "—"}
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0 hidden sm:block text-[10px] text-neutral-400 leading-snug">
                    {phone ? (
                      <div className="flex items-center gap-1 truncate">
                        <Phone className="w-3 h-3 text-neutral-500 shrink-0" />
                        <span className="truncate">{phone}</span>
                      </div>
                    ) : (
                      <div className="truncate">{order.selectedArea || order.customerAddress || "—"}</div>
                    )}
                    <div className="truncate mt-0.5">
                      {pay}
                      {order.paymentStatus ? ` · ${order.paymentStatus}` : ""}
                      {order.selectedArea ? ` · ${order.selectedArea}` : ""}
                    </div>
                  </div>

                  <div className="text-[10px] text-neutral-400 tabular-nums hidden sm:block">
                    {order.itemCount || 0} items
                  </div>

                  <div className="font-mono font-black text-white text-[11px] sm:text-xs tabular-nums">
                    {formatPrice(order.total)}
                  </div>

                  <div className="sm:hidden flex items-center justify-between gap-2">
                    <span className="text-[10px] text-neutral-400 truncate min-w-0">
                      {phone || order.selectedArea || "—"} · {order.itemCount || 0} items · {pay}
                    </span>
                    <StatusBadge status={order.status} />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <StatusBadge status={order.status} className="hidden sm:inline-flex" />
                  {isPending && (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(actionBusyId)}
                        onClick={() => void openAssignModal(order)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500/90 px-2 text-[10px] font-black text-black hover:bg-emerald-400 cursor-pointer disabled:opacity-60"
                        title="Accept → Kitchen"
                      >
                        {actionBusyId === order.orderId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden lg:inline">Accept</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(actionBusyId)}
                        onClick={() => openRejectModal(order)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-red-500/90 px-2 text-[10px] font-black text-white hover:bg-red-500 cursor-pointer disabled:opacity-60"
                        title="Reject"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {readyDelivery && (
                    <button
                      type="button"
                      disabled={Boolean(actionBusyId)}
                      onClick={() => void openRiderAssignModal(order)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-cyan-500/90 px-2 text-[10px] font-black text-black hover:bg-cyan-400 cursor-pointer disabled:opacity-60"
                      title="Assign rider / open delivery"
                    >
                      <Bike className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">Rider</span>
                    </button>
                  )}
                  {readyPickup && (
                    <button
                      type="button"
                      disabled={Boolean(actionBusyId)}
                      onClick={() => void handlePickupComplete(order)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-sky-500/90 px-2 text-[10px] font-black text-black hover:bg-sky-400 cursor-pointer disabled:opacity-60"
                      title="Mark picked up"
                    >
                      {actionBusyId === order.orderId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden lg:inline">Pickup</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsInvoiceOpen(false);
                      setSelectedOrder(order);
                    }}
                    className="inline-flex items-center gap-1.5 shrink-0 h-8 px-2.5 sm:px-3 rounded-lg bg-[#1D2128] hover:bg-[#FF5A1F]/15 border border-[#292D35] hover:border-[#FF5A1F]/40 text-neutral-200 hover:text-[#FF5A1F] text-[11px] font-bold transition-colors cursor-pointer"
                    title="View details"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">View</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!loading && filteredOrders.length > 0 && layoutMode === "cards" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredOrders.map((order) => (
            <div
              key={order.orderId}
              className="rounded-2xl border border-[#292D35] bg-[#14171C] p-3.5 flex flex-col gap-3 hover:border-[#404550] transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-bold text-white text-sm truncate">
                    {order.orderNumber}
                  </div>
                  <div className="text-[10px] text-neutral-500 mt-0.5 truncate">
                    {(order.orderMode || order.channel || "order").toString().toUpperCase()}
                    {order.createdAt ? ` · ${order.createdAt}` : ""}
                  </div>
                </div>
                <div className="font-mono font-black text-[#FF5A1F] text-sm shrink-0">
                  {formatPrice(order.total)}
                </div>
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <CustomerAvatar name={order.customerName} image={order.customerImage} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {order.customerName || "—"}
                  </div>
                  <div className="text-[10px] text-neutral-500 truncate">
                    {order.branchName || "—"} · {order.itemCount || 0} items
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 mt-auto flex-wrap">
                <StatusBadge status={order.status} />
                {(order.status === "received" || order.status === "pending") && (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(actionBusyId)}
                      onClick={() => void openAssignModal(order)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-500/90 px-2 text-[10px] font-black text-black hover:bg-emerald-400 cursor-pointer disabled:opacity-60"
                      title="Accept → Kitchen"
                    >
                      {actionBusyId === order.orderId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(actionBusyId)}
                      onClick={() => openRejectModal(order)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-red-500/90 px-2 text-[10px] font-black text-white hover:bg-red-500 cursor-pointer disabled:opacity-60"
                      title="Reject"
                    >
                      <Ban className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {order.status === "awaiting_delivery" && !isPickupOrder(order) && (
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void openRiderAssignModal(order)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-cyan-500/90 px-2 text-[10px] font-black text-black hover:bg-cyan-400 cursor-pointer disabled:opacity-60"
                  >
                    <Bike className="w-3.5 h-3.5" />
                    Rider
                  </button>
                )}
                {order.status === "awaiting_delivery" && isPickupOrder(order) && (
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void handlePickupComplete(order)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-sky-500/90 px-2 text-[10px] font-black text-black hover:bg-sky-400 cursor-pointer disabled:opacity-60"
                  >
                    Pickup Done
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsInvoiceOpen(false);
                    setSelectedOrder(order);
                  }}
                  className="ml-auto inline-flex items-center gap-1.5 shrink-0 h-8 px-3 rounded-lg bg-[#1D2128] hover:bg-[#FF5A1F]/15 border border-[#292D35] hover:border-[#FF5A1F]/40 text-neutral-200 hover:text-[#FF5A1F] text-[11px] font-bold transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  View
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedOrder && !isInvoiceOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#191B20] border border-[#292D35] rounded-t-2xl sm:rounded-2xl max-w-2xl w-full p-4 sm:p-6 shadow-2xl space-y-5 animate-in zoom-in-95 max-h-[92vh] overflow-y-auto no-scrollbar">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#292D35]">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-black text-white font-mono">
                    {selectedOrder.orderNumber}
                  </h3>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-[#FF5A1F]/15 text-[#FF5A1F] border border-[#FF5A1F]/30">
                    {selectedOrder.orderMode || selectedOrder.channel}
                  </span>
                  <StatusBadge status={selectedOrder.status} className="rounded-md" />
                </div>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {selectedOrder.branchName} • {selectedOrder.createdAt}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsInvoiceOpen(true)}
                  className="p-1.5 rounded-lg bg-[#252830] text-neutral-300 hover:text-white"
                  title="Print Receipt"
                >
                  <Printer className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-[#252830]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Customer */}
            <div className="p-3.5 rounded-xl bg-[#101216] border border-[#292D35] space-y-3">
              <div className="text-neutral-500 font-bold uppercase text-[10px]">Customer</div>
              <div className="flex items-start gap-3">
                <CustomerAvatar
                  name={selectedOrder.customerName}
                  image={selectedOrder.customerImage}
                  size="lg"
                />
                <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-white font-bold text-sm">{selectedOrder.customerName}</span>
                    {selectedOrder.customerIsVerified && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400 font-semibold">
                        <BadgeCheck className="w-3.5 h-3.5" /> Verified
                      </span>
                    )}
                    {selectedOrder.customerGender && (
                      <span className="text-[10px] text-neutral-500 capitalize">
                        · {selectedOrder.customerGender}
                      </span>
                    )}
                  </div>
                  {selectedOrder.customerEmail && (
                    <div className="text-neutral-300 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                      <a href={`mailto:${selectedOrder.customerEmail}`} className="hover:text-[#FF5A1F] break-all">
                        {selectedOrder.customerEmail}
                      </a>
                    </div>
                  )}
                  <div className="text-neutral-300 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                    <a href={`tel:${selectedOrder.customerPhone.replace(/\s/g, "")}`} className="hover:text-[#FF5A1F]">
                      {selectedOrder.customerPhone}
                    </a>
                  </div>
                  {selectedOrder.customerId && (
                    <div className="text-[10px] text-neutral-500 font-mono flex items-center gap-1">
                      <User className="w-3 h-3" />
                      ID: {selectedOrder.customerId}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Delivery / location */}
            <div className="p-3.5 rounded-xl bg-[#101216] border border-[#292D35] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-neutral-500 font-bold uppercase text-[10px]">Delivery Address</div>
                <div className="text-neutral-300 flex items-start gap-1.5 mt-1 leading-snug">
                  <MapPin className="w-3.5 h-3.5 text-[#FF5A1F] shrink-0 mt-0.5" />
                  <span>{selectedOrder.customerAddress}</span>
                </div>
                {selectedOrder.selectedArea && (
                  <div className="text-[11px] text-neutral-400 mt-1.5 pl-5">
                    Area: {selectedOrder.selectedArea}
                  </div>
                )}
              </div>
              <div>
                <div className="text-neutral-500 font-bold uppercase text-[10px]">Coordinates</div>
                {selectedOrder.latitude && selectedOrder.longitude ? (
                  <div className="mt-1 space-y-1">
                    <div className="text-neutral-300 font-mono text-[11px]">
                      {selectedOrder.latitude}, {selectedOrder.longitude}
                    </div>
                    <a
                      href={`https://www.google.com/maps?q=${encodeURIComponent(`${selectedOrder.latitude},${selectedOrder.longitude}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[#FF5A1F] hover:underline"
                    >
                      <Navigation className="w-3 h-3" />
                      Open in Maps
                    </a>
                  </div>
                ) : (
                  <div className="text-neutral-500 mt-1">Not provided</div>
                )}
              </div>
            </div>

            {/* Items */}
            <div>
              <div className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-2">
                Order Items ({selectedOrder.itemCount}
                {selectedOrder.uniqueItemsCount ? ` · ${selectedOrder.uniqueItemsCount} unique` : ""})
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto no-scrollbar">
                {selectedOrder.items && selectedOrder.items.length > 0 ? selectedOrder.items.map((item) => (
                  <div
                    key={item.id || `${item.productId}-${item.name}`}
                    className="p-3 rounded-xl bg-[#101216] border border-[#292D35]/60 text-xs"
                  >
                    <div className="flex gap-3">
                      {item.image || item.product?.image ? (
                        <img
                          src={item.image || item.product.image}
                          alt={lineName(item)}
                          className="w-14 h-14 rounded-lg object-cover border border-[#292D35] shrink-0 bg-[#191B20]"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-lg bg-[#191B20] border border-[#292D35] shrink-0 flex items-center justify-center text-neutral-600 text-[10px]">
                          N/A
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-white">
                              {item.quantity}× {lineName(item)}
                            </div>
                            {item.sku && (
                              <div className="text-[10px] text-neutral-500 font-mono mt-0.5">SKU: {item.sku}</div>
                            )}
                          </div>
                          <div className="font-mono font-bold text-white shrink-0">
                            {formatPrice(lineTotal(item))}
                          </div>
                        </div>
                        <VariantLine variant={item.variant} />
                        <div className="text-[10px] text-neutral-500 mt-0.5">
                          Unit: {formatPrice(item.unitPrice ?? item.basePrice ?? 0)}
                          {item.lineSubtotal != null && (
                            <> · Subtotal: {formatPrice(item.lineSubtotal)}</>
                          )}
                        </div>
                        <AddonsList addons={item.addons} formatPrice={formatPrice} />
                        {item.notes ? (
                          <div className="text-[10px] text-amber-400/90 mt-1">Note: {item.notes}</div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )) : (
                  <div className="p-3 rounded-xl bg-[#101216] text-xs text-neutral-400">
                    No line items returned for this order.
                  </div>
                )}
              </div>
            </div>

            {/* Notes */}
            {selectedOrder.notes ? (
              <div className="p-3 rounded-xl bg-[#101216] border border-[#292D35] text-xs">
                <div className="text-neutral-500 font-bold uppercase text-[10px] mb-1">Order Notes</div>
                <div className="text-neutral-300">{selectedOrder.notes}</div>
              </div>
            ) : null}

            {/* Financials */}
            <div className="p-3.5 rounded-xl bg-[#101216] border border-[#292D35] space-y-1.5 text-xs text-neutral-400">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="text-white font-mono">{formatPrice(selectedOrder.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tax</span>
                <span className="text-white font-mono">{formatPrice(selectedOrder.tax ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery Fee</span>
                <span className="text-white font-mono">{formatPrice(selectedOrder.deliveryFee)}</span>
              </div>
              {(selectedOrder.discount ?? 0) > 0 && (
                <div className="flex justify-between text-emerald-400">
                  <span>Discount</span>
                  <span className="font-mono">−{formatPrice(selectedOrder.discount)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-[#292D35] text-[11px] text-neutral-500">
                <span>Payment</span>
                <span className="uppercase">{paymentLabel(selectedOrder.paymentMethod, selectedOrder.paymentStatus)}</span>
              </div>
              <div className="flex justify-between pt-1 text-white font-black text-sm">
                <span>Grand Total ({selectedOrder.currency || "PKR"})</span>
                <span className="text-[#FF5A1F] font-mono text-base">{formatPrice(selectedOrder.total)}</span>
              </div>
            </div>

            {/* Status history */}
            {Array.isArray(selectedOrder.statusHistory) && selectedOrder.statusHistory.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[#101216] border border-[#292D35] space-y-2">
                <div className="text-neutral-500 font-bold uppercase text-[10px]">Status History</div>
                <ul className="space-y-2">
                  {selectedOrder.statusHistory.map((entry) => (
                    <li key={entry.id} className="flex items-start justify-between gap-3 text-xs">
                      <div>
                        <div className="text-white font-semibold capitalize">{entry.status}</div>
                        {entry.note && <div className="text-[10px] text-neutral-400 mt-0.5">{entry.note}</div>}
                      </div>
                      <div className="text-[10px] text-neutral-500 shrink-0">{entry.at}</div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Accept / Reject for new orders */}
            {(selectedOrder.status === "received" || selectedOrder.status === "pending") && (
              <div className="pt-2 border-t border-[#292D35] space-y-2">
                <div className="text-[11px] font-bold text-neutral-400 uppercase">
                  Decision
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void openAssignModal(selectedOrder)}
                    className="inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {actionBusyId === selectedOrder.orderId ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    Accept → Kitchen
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => openRejectModal(selectedOrder)}
                    className="inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-500/90 hover:bg-red-500 text-white text-xs font-black transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Ban className="w-4 h-4" />
                    Reject Order
                  </button>
                </div>
              </div>
            )}

            {/* Kitchen assignment + rider + status */}
            <div className="pt-2 border-t border-[#292D35] space-y-3">
              <div>
                <div className="text-[11px] font-bold text-neutral-400 uppercase mb-1.5">
                  Kitchen Assignment
                </div>
                {(selectedOrder.assignedChefName || selectedOrder.assignedChefId) ? (
                  <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-xs text-sky-300 font-semibold flex items-center gap-2">
                    <ChefHat className="w-4 h-4 shrink-0" />
                    Assigned to {selectedOrder.assignedChefName || selectedOrder.assignedChefId}
                  </div>
                ) : selectedOrder.status === "confirmed" ||
                  selectedOrder.status === "kitchen_accepted" ||
                  selectedOrder.status === "preparing" ||
                  selectedOrder.status === "packing" ||
                  selectedOrder.status === "ready" ? (
                  <div className="rounded-xl border border-[#FF5A1F]/20 bg-[#FF5A1F]/10 px-3 py-2 text-xs text-[#FFB08A] font-semibold flex items-center gap-2">
                    <Users className="w-4 h-4 shrink-0" />
                    Open kitchen — any chef can accept
                  </div>
                ) : (
                  <div className="text-[11px] text-neutral-500">
                    Assign a chef when you accept this order.
                  </div>
                )}
              </div>

              <div>
                <div className="text-[11px] font-bold text-neutral-400 uppercase mb-1.5">
                  Delivery Assignment
                </div>
                {selectedOrder.status === "awaiting_delivery" && !isPickupOrder(selectedOrder) ? (
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void openRiderAssignModal(selectedOrder)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 py-2.5 text-xs font-black text-black cursor-pointer disabled:opacity-60"
                  >
                    <Bike className="w-4 h-4" />
                    Assign Rider / Open Delivery
                  </button>
                ) : selectedOrder.status === "awaiting_delivery" && isPickupOrder(selectedOrder) ? (
                  <button
                    type="button"
                    disabled={Boolean(actionBusyId)}
                    onClick={() => void handlePickupComplete(selectedOrder)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 py-2.5 text-xs font-black text-black cursor-pointer disabled:opacity-60"
                  >
                    {actionBusyId === selectedOrder.orderId ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    Mark Customer Picked Up
                  </button>
                ) : selectedOrder.assignedRiderName || selectedOrder.assignedRiderId ? (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 font-semibold flex items-center gap-2">
                    <Bike className="w-4 h-4 shrink-0" />
                    Rider: {selectedOrder.assignedRiderName || selectedOrder.assignedRiderId}
                    {selectedOrder.assignedRiderPhone
                      ? ` · ${selectedOrder.assignedRiderPhone}`
                      : ""}
                  </div>
                ) : selectedOrder.status === "delivery_assigned" ? (
                  <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-300 font-semibold flex items-center gap-2">
                    <Users className="w-4 h-4 shrink-0" />
                    Open delivery — waiting for a rider to accept
                  </div>
                ) : selectedOrder.status === "ready" ? (
                  <div className="text-[11px] text-neutral-500">
                    Still at kitchen Ready desk — release from Kitchen first.
                  </div>
                ) : (
                  <div className="text-[11px] text-neutral-500">
                    After kitchen releases the order, assign a rider here.
                  </div>
                )}
              </div>

              <div>
                <div className="text-[11px] font-bold text-neutral-400 uppercase mb-1.5">
                  Current Status
                </div>
                <StatusBadge status={selectedOrder.status} className="rounded-xl px-3 py-2 text-[11px]" />
                <p className="mt-1.5 text-[10px] text-neutral-500">
                  Status updates from kitchen / delivery flow — not editable here.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {assignTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#292D35] bg-[#191B20] p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto no-scrollbar">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white">Send to Kitchen</h3>
                <p className="mt-1 text-xs text-neutral-400">
                  {assignTarget.orderNumber || assignTarget.orderId}
                  {assignTarget.branchName ? ` · ${assignTarget.branchName}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-[#252830] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2">
                <div className="text-emerald-400/80 font-bold uppercase text-[9px]">Available</div>
                <div className="mt-0.5 font-mono text-lg font-black text-emerald-300">
                  {chefsMeta.availableCount}
                </div>
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2">
                <div className="text-amber-400/80 font-bold uppercase text-[9px]">Busy</div>
                <div className="mt-0.5 font-mono text-lg font-black text-amber-300">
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
                    : "border-[#292D35] bg-[#101216] hover:border-[#404550]"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-black text-white">
                  <Users className="w-4 h-4 text-[#FF5A1F]" />
                  Open Kitchen
                </div>
                <p className="mt-1 text-[10px] text-neutral-400 leading-snug">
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
                    : "border-[#292D35] bg-[#101216] hover:border-[#404550]"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-black text-white">
                  <ChefHat className="w-4 h-4 text-sky-400" />
                  Assign Chef
                </div>
                <p className="mt-1 text-[10px] text-neutral-400 leading-snug">
                  Only selected available chef sees & prepares this order.
                </p>
              </button>
            </div>

            {assignMode === "chef" ? (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-neutral-400">
                  Available chefs
                </div>
                {chefsLoading ? (
                  <div className="flex items-center gap-2 py-6 justify-center text-xs text-neutral-400">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF5A1F]" />
                    Loading chefs…
                  </div>
                ) : chefs.filter((c) => c.canAssign && !c.isBusy).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#292D35] px-3 py-6 text-center text-xs text-neutral-500">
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
                              ? "border-[#292D35] bg-[#101216]/60 opacity-55 cursor-not-allowed"
                              : selected
                                ? "border-sky-500/50 bg-sky-500/10 cursor-pointer"
                                : "border-[#292D35] bg-[#101216] hover:border-[#404550] cursor-pointer"
                          }`}
                        >
                          {chef.profilePitcher ? (
                            <img
                              src={chef.profilePitcher}
                              alt={chef.name}
                              className="w-9 h-9 rounded-full object-cover border border-[#292D35]"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#252830] flex items-center justify-center text-xs font-black text-neutral-300">
                              {(chef.name || "?").charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white truncate">{chef.name}</div>
                            <div className="text-[10px] text-neutral-500 truncate">
                              {(chef.branchNames || []).join(", ") || "All branches"}
                              {chef.activeOrdersCount
                                ? ` · ${chef.activeOrdersCount} active`
                                : ""}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                              free
                                ? "bg-emerald-500/15 text-emerald-400"
                                : "bg-amber-500/15 text-amber-400"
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
              <span className="text-[11px] font-bold uppercase text-neutral-400">Note</span>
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
                className="flex-1 rounded-xl border border-[#292D35] bg-[#101216] py-2.5 text-xs font-bold text-neutral-300 cursor-pointer"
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
          <div className="w-full max-w-lg rounded-2xl border border-[#292D35] bg-[#191B20] p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto no-scrollbar">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white">Send to Delivery</h3>
                <p className="mt-1 text-xs text-neutral-400">
                  {riderAssignTarget.orderNumber || riderAssignTarget.orderId}
                  {riderAssignTarget.branchName ? ` · ${riderAssignTarget.branchName}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRiderAssignTarget(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-[#252830] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2">
                <div className="text-emerald-400/80 font-bold uppercase text-[9px]">Available</div>
                <div className="mt-0.5 font-mono text-lg font-black text-emerald-300">
                  {ridersMeta.availableCount}
                </div>
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2">
                <div className="text-amber-400/80 font-bold uppercase text-[9px]">Busy</div>
                <div className="mt-0.5 font-mono text-lg font-black text-amber-300">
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
                    : "border-[#292D35] bg-[#101216] hover:border-[#404550]"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-black text-white">
                  <Users className="w-4 h-4 text-[#FF5A1F]" />
                  Open Delivery
                </div>
                <p className="mt-1 text-[10px] text-neutral-400 leading-snug">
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
                    : "border-[#292D35] bg-[#101216] hover:border-[#404550]"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-black text-white">
                  <Bike className="w-4 h-4 text-cyan-400" />
                  Assign Rider
                </div>
                <p className="mt-1 text-[10px] text-neutral-400 leading-snug">
                  Only selected available rider sees & delivers this order.
                </p>
              </button>
            </div>

            {riderAssignMode === "rider" ? (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase text-neutral-400">
                  Available riders
                </div>
                {ridersLoading ? (
                  <div className="flex items-center gap-2 py-6 justify-center text-xs text-neutral-400">
                    <Loader2 className="w-4 h-4 animate-spin text-[#FF5A1F]" />
                    Loading riders…
                  </div>
                ) : ridersApi.filter((r) => r.canAssign && !r.isBusy).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#292D35] px-3 py-6 text-center text-xs text-neutral-500">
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
                              ? "border-[#292D35] bg-[#101216]/60 opacity-55 cursor-not-allowed"
                              : selected
                                ? "border-cyan-500/50 bg-cyan-500/10 cursor-pointer"
                                : "border-[#292D35] bg-[#101216] hover:border-[#404550] cursor-pointer"
                          }`}
                        >
                          {rider.profilePitcher ? (
                            <img
                              src={rider.profilePitcher}
                              alt={rider.name}
                              className="w-9 h-9 rounded-full object-cover border border-[#292D35]"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#252830] flex items-center justify-center text-xs font-black text-neutral-300">
                              {(rider.name || "?").charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white truncate">{rider.name}</div>
                            <div className="text-[10px] text-neutral-500 truncate">
                              {(rider.branchNames || []).join(", ") || "All branches"}
                              {rider.activeOrdersCount
                                ? ` · ${rider.activeOrdersCount} active`
                                : ""}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                              free
                                ? "bg-emerald-500/15 text-emerald-400"
                                : "bg-amber-500/15 text-amber-400"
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
              <span className="text-[11px] font-bold uppercase text-neutral-400">Note</span>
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
                className="flex-1 rounded-xl border border-[#292D35] bg-[#101216] py-2.5 text-xs font-bold text-neutral-300 cursor-pointer"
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
          <div className="w-full max-w-md rounded-2xl border border-[#292D35] bg-[#191B20] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white">Reject Order</h3>
                <p className="mt-1 text-xs text-neutral-400">
                  {rejectTarget.orderNumber || rejectTarget.orderId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-[#252830] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block text-xs font-bold text-neutral-400 uppercase">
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
                className="flex-1 rounded-xl border border-[#292D35] bg-[#101216] py-2.5 text-xs font-bold text-neutral-300 cursor-pointer"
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
