import { getFrontendDomainUrl } from "./catalogApi";
import { expireOwnerSession, getOwnerSession } from "./ownerSession";
import { mapOwnerOrder } from "./restaurantOrdersApi";

const OWNER_NOTIFICATION_EVENT = "ros-owner-notification";
const OWNER_ORDERS_REFRESH_EVENT = "ros-owner-orders-refresh";
const OWNER_NOTIFICATIONS_UPDATED_EVENT = "ros-owner-notifications-updated";

function asRecord(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  return null;
}

function textValue(row, keys) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function numberValue(row, keys, fallback = 0) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return fallback;
}

function optionalNumber(row, keys) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

function apiMessage(data, fallback) {
  const record = asRecord(data);
  if (!record) return fallback;
  return textValue(record, ["message", "error", "msg"]) || fallback;
}

function authHeaders() {
  const session = getOwnerSession();
  const token =
    session?.token ||
    (typeof window !== "undefined" ? localStorage.getItem("owner_token") : null);
  return {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

function extractList(data) {
  const record = asRecord(data);
  if (!record) return Array.isArray(data) ? data : [];
  if (Array.isArray(record.notifications)) return record.notifications;
  if (Array.isArray(record.data)) return record.data;
  if (Array.isArray(record.items)) return record.items;
  if (Array.isArray(record.results)) return record.results;
  return [];
}

function mapNotification(row, index = 0) {
  const item = asRecord(row);
  if (!item) return null;

  const data = asRecord(item.data) || {};
  const nestedOrder = asRecord(data.order) || asRecord(item.order) || null;
  const nestedCustomer =
    asRecord(data.customer) ||
    asRecord(nestedOrder?.customer) ||
    asRecord(item.customer) ||
    null;

  const id = textValue(item, ["id", "_id"]) || `notification-${index}`;
  const createdAtRaw = textValue(item, ["createdAt", "updatedAt"]);
  let createdAt = createdAtRaw;
  if (createdAtRaw) {
    const d = new Date(createdAtRaw);
    if (!Number.isNaN(d.getTime())) createdAt = d.toLocaleString();
  } else {
    createdAt = "Just now";
  }

  const mappedOrder = nestedOrder ? mapOwnerOrder(nestedOrder) : null;
  const orderStatus =
    textValue(item, ["orderStatus", "status"]) ||
    textValue(data, ["orderStatus", "status"]) ||
    mappedOrder?.status ||
    "";
  const assignedChefId =
    textValue(item, ["assignedChefId", "chefId", "recipientChefId"]) ||
    textValue(data, ["assignedChefId", "chefId"]) ||
    mappedOrder?.assignedChefId ||
    "";
  const assignedRiderId =
    textValue(item, ["assignedRiderId", "riderId", "recipientRiderId"]) ||
    textValue(data, ["assignedRiderId", "riderId"]) ||
    mappedOrder?.assignedRiderId ||
    "";
  const audienceRaw =
    textValue(item, ["audience", "targetAudience", "forRole", "role"]) ||
    textValue(data, ["audience", "targetAudience", "forRole", "role"]) ||
    "";
  const recipientStaffId =
    textValue(item, ["recipientStaffId", "staffId", "assigneeId", "userId"]) ||
    textValue(data, ["recipientStaffId", "staffId", "assigneeId"]) ||
    "";

  const rawType = textValue(item, ["type"]) || "";
  const type = resolveNotificationType({
    type: rawType,
    status: orderStatus,
    assignedChefId,
    assignedRiderId,
    audience: audienceRaw
  });

  const titleRaw = textValue(item, ["title"]) || "";
  const messageRaw = textValue(item, ["message"]) || "";
  const short = buildShortNotificationCopy({
    type,
    title: titleRaw,
    message: messageRaw,
    orderNumber:
      textValue(item, ["orderNumber"]) ||
      mappedOrder?.orderNumber ||
      "",
    customerName:
      textValue(nestedCustomer || {}, ["name"]) || mappedOrder?.customerName || "",
    status: orderStatus,
    assignedChefId,
    assignedRiderId
  });

  return {
    id,
    type,
    title: short.title,
    message: short.message,
    orderId:
      textValue(item, ["orderId"]) ||
      textValue(nestedOrder || {}, ["id", "_id", "orderId"]) ||
      mappedOrder?.orderId ||
      "",
    orderNumber:
      textValue(item, ["orderNumber"]) ||
      textValue(nestedOrder || {}, ["orderNumber"]) ||
      mappedOrder?.orderNumber ||
      "",
    branchId: textValue(item, ["branchId"]) || textValue(nestedOrder || {}, ["branchId"]) || "",
    branchName:
      textValue(item, ["branchName"]) ||
      textValue(nestedOrder || {}, ["branchName"]) ||
      "",
    orderStatus,
    assignedChefId,
    assignedRiderId,
    audience: audienceRaw.toLowerCase(),
    recipientStaffId,
    isOpenKitchen: !assignedChefId && isKitchenAudienceType(type),
    isOpenDelivery: !assignedRiderId && isDeliveryAudienceType(type),
    isRead: item.isRead === true,
    readAt: textValue(item, ["readAt"]) || null,
    createdAt,
    createdAtRaw,
    updatedAt: textValue(item, ["updatedAt"]),
    customerName:
      textValue(nestedCustomer || {}, ["name"]) ||
      mappedOrder?.customerName ||
      "",
    customerImage:
      textValue(nestedCustomer || {}, [
        "profilePitcher",
        "profilePicture",
        "avatar",
        "image"
      ]) ||
      mappedOrder?.customerImage ||
      "",
    grandTotal:
      optionalNumber(data, ["grandTotal"]) ??
      optionalNumber(nestedOrder || {}, ["grandTotal"]) ??
      mappedOrder?.total ??
      0,
    currency: textValue(data, ["currency"]) || textValue(nestedOrder || {}, ["currency"]) || "PKR",
    orderMode:
      textValue(data, ["orderMode"]) ||
      textValue(nestedOrder || {}, ["orderMode"]) ||
      mappedOrder?.orderMode ||
      "",
    paymentMethod:
      textValue(data, ["paymentMethod"]) ||
      textValue(nestedOrder || {}, ["paymentMethod"]) ||
      mappedOrder?.paymentMethod ||
      "",
    itemsCount:
      numberValue(data, ["itemsCount"], 0) ||
      numberValue(nestedOrder || {}, ["itemsCount", "itemCount"], 0) ||
      mappedOrder?.itemCount ||
      0,
    order: mappedOrder,
    data,
    raw: item
  };
}

function isKitchenAudienceType(type) {
  const t = String(type || "").toLowerCase();
  return (
    t.includes("kitchen") ||
    t.includes("chef") ||
    t === "confirmed" ||
    t === "preparing" ||
    t === "packing" ||
    t === "ready"
  );
}

function isDeliveryAudienceType(type) {
  const t = String(type || "").toLowerCase();
  return (
    t.includes("delivery") ||
    t.includes("rider") ||
    t === "awaiting_delivery" ||
    t === "delivery_ready" ||
    t === "delivery_assigned" ||
    t === "out_for_delivery"
  );
}

function resolveNotificationType({ type, status, assignedChefId, assignedRiderId, audience }) {
  const t = String(type || "").trim().toLowerCase();
  const s = String(status || "").trim().toLowerCase();
  const aud = String(audience || "").trim().toLowerCase();

  if (aud.includes("chef") || aud.includes("kitchen")) return t || "kitchen_order";
  if (aud.includes("rider") || aud.includes("delivery")) return t || "delivery_assigned";
  if (aud.includes("owner") || aud === "admin") return t || "new_order";

  if (
    t === "new_order" ||
    t === "order_placed" ||
    t === "order.created" ||
    (!t && (s === "pending" || s === "received" || s === "placed" || !s))
  ) {
    if (s === "confirmed" || s === "kitchen_accepted" || s === "preparing" || s === "packing") {
      return assignedChefId ? "chef_assigned" : "kitchen_order";
    }
    if (s === "ready") return "kitchen_update";
    if (s === "awaiting_delivery") return "delivery_ready";
    if (s === "delivery_assigned") return assignedRiderId ? "rider_assigned" : "open_delivery";
    if (s === "out_for_delivery") return "out_for_delivery";
    return "new_order";
  }

  if (t.includes("kitchen") || t.includes("chef")) return t;
  if (t.includes("delivery") || t.includes("rider")) return t;

  if (s === "confirmed" || s === "kitchen_accepted") {
    return assignedChefId ? "chef_assigned" : "kitchen_order";
  }
  if (s === "preparing" || s === "packing" || s === "ready") return "kitchen_update";
  if (s === "awaiting_delivery") return "delivery_ready";
  if (s === "delivery_assigned") return assignedRiderId ? "rider_assigned" : "open_delivery";
  if (s === "out_for_delivery") return "out_for_delivery";

  return t || "notification";
}

function buildShortNotificationCopy({
  type,
  title,
  message,
  orderNumber,
  customerName,
  status,
  assignedChefId,
  assignedRiderId
}) {
  const ord = orderNumber ? String(orderNumber) : "Order";
  const who = customerName ? String(customerName) : "Customer";
  const t = String(type || "").toLowerCase();

  if (t === "new_order") {
    return { title: "New order", message: `${ord} · ${who}` };
  }
  if (t === "kitchen_order" || t === "open_kitchen") {
    return { title: "Kitchen ticket", message: `${ord} · open kitchen` };
  }
  if (t === "chef_assigned") {
    return { title: "Assigned to you", message: `${ord} · prepare now` };
  }
  if (t === "kitchen_update") {
    return { title: "Kitchen update", message: `${ord} · ${String(status || "updated").replace(/_/g, " ")}` };
  }
  if (t === "delivery_ready") {
    return { title: "Awaiting rider", message: `${ord} · assign from Orders` };
  }
  if (t === "open_delivery") {
    return { title: "Open delivery", message: `${ord} · accept ride` };
  }
  if (t === "rider_assigned" || t === "delivery_assigned") {
    return {
      title: assignedRiderId ? "Assigned to you" : "Rider assigned",
      message: `${ord} · ${who}`
    };
  }
  if (t === "out_for_delivery") {
    return { title: "Out for delivery", message: `${ord} · on the way` };
  }

  const shortTitle = String(title || "Update").trim().slice(0, 42) || "Update";
  const shortMessage =
    String(message || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 72) || (orderNumber ? `${ord} · ${who}` : "Tap to open");
  return { title: shortTitle, message: shortMessage };
}

/**
 * Role-based visibility: owner sees all; chef/rider only their lane (+ open pool).
 */
function notificationVisibleToViewer(notification, viewer = {}) {
  if (!notification) return false;
  const {
    isOwner = true,
    isChef = false,
    isRider = false,
    staffId = ""
  } = viewer;

  if (isOwner && !isChef && !isRider) return true;

  const type = String(notification.type || "").toLowerCase();
  const status = String(
    notification.orderStatus || notification.order?.status || ""
  ).toLowerCase();
  const chefId = String(
    notification.assignedChefId || notification.order?.assignedChefId || ""
  ).trim();
  const riderId = String(
    notification.assignedRiderId || notification.order?.assignedRiderId || ""
  ).trim();
  const recipientId = String(notification.recipientStaffId || "").trim();
  const audience = String(notification.audience || "").toLowerCase();

  const isNewOrderLane =
    type === "new_order" ||
    type === "order_placed" ||
    ((status === "pending" || status === "received" || status === "placed" || !status) &&
      !chefId &&
      !riderId &&
      !isKitchenAudienceType(type) &&
      !isDeliveryAudienceType(type));

  // Chefs / riders must NOT get owner "new order" alerts
  if ((isChef || isRider) && isNewOrderLane) {
    if (audience.includes("owner") || audience.includes("admin") || !audience) {
      // Unless explicitly targeted to this staff
      if (recipientId && staffId && recipientId === staffId) return true;
      return false;
    }
  }

  if (recipientId && staffId) {
    return recipientId === staffId;
  }

  if (isChef) {
    const kitchenLane =
      isKitchenAudienceType(type) ||
      ["confirmed", "kitchen_accepted", "preparing", "packing", "ready"].includes(status) ||
      audience.includes("chef") ||
      audience.includes("kitchen");
    // Released to Orders — leave chef lane
    if (status === "awaiting_delivery") return false;
    if (!kitchenLane) return false;
    if (chefId) return Boolean(staffId) && chefId === staffId;
    // Open kitchen → all chefs
    return true;
  }

  if (isRider) {
    const deliveryLane =
      isDeliveryAudienceType(type) ||
      ["delivery_assigned", "out_for_delivery"].includes(status) ||
      audience.includes("rider") ||
      audience.includes("delivery");
    if (!deliveryLane) return false;
    // awaiting_delivery is owner assign step — riders only after assign/open delivery
    if (status === "awaiting_delivery" || type === "delivery_ready") {
      return false;
    }
    if (riderId) return Boolean(staffId) && riderId === staffId;
    // Open delivery pool
    return (
      type === "open_delivery" ||
      type === "delivery_assigned" ||
      status === "delivery_assigned" ||
      audience.includes("rider") ||
      audience.includes("delivery")
    );
  }

  return true;
}

function filterNotificationsForViewer(list, viewer) {
  if (!Array.isArray(list)) return [];
  return list.filter((n) => notificationVisibleToViewer(n, viewer));
}

function bellFromPayload(data, fallbackUnread = 0) {
  const record = asRecord(data) || {};
  const bell = asRecord(record.bell) || {};
  const unreadCount = numberValue(
    { ...bell, ...record },
    ["unreadCount"],
    fallbackUnread
  );
  const hasUnread =
    typeof bell.hasUnread === "boolean"
      ? bell.hasUnread
      : typeof record.hasUnread === "boolean"
        ? record.hasUnread
        : unreadCount > 0;
  return { unreadCount, hasUnread };
}

function emitOwnerNotification(payload) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OWNER_NOTIFICATION_EVENT, { detail: payload }));
}

let ordersRefreshTimer = null;
let lastOrdersRefreshReason = "notification";

function emitOrdersRefresh(reason = "notification") {
  if (typeof window === "undefined") return;
  lastOrdersRefreshReason = reason || lastOrdersRefreshReason;
  // Debounce: socket may emit several events for one order — collapse into one refresh
  if (ordersRefreshTimer) window.clearTimeout(ordersRefreshTimer);
  ordersRefreshTimer = window.setTimeout(() => {
    ordersRefreshTimer = null;
    window.dispatchEvent(
      new CustomEvent(OWNER_ORDERS_REFRESH_EVENT, {
        detail: { reason: lastOrdersRefreshReason, at: Date.now() }
      })
    );
  }, 900);
}

function emitNotificationsUpdated(payload) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(OWNER_NOTIFICATIONS_UPDATED_EVENT, { detail: payload })
  );
}

async function getRestaurantNotifications({
  frontendDomainUrl = getFrontendDomainUrl()
} = {}) {
  const query = new URLSearchParams();
  if (frontendDomainUrl) query.set("frontendDomainUrl", frontendDomainUrl);

  try {
    const response = await fetch(
      `/api/restaurant/notifications${query.toString() ? `?${query}` : ""}`,
      {
        method: "GET",
        headers: authHeaders(),
        cache: "no-store"
      }
    );

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (response.status === 401) expireOwnerSession();

    const record = asRecord(data) || {};
    const notifications = extractList(data).map(mapNotification).filter(Boolean);
    const unreadFromList = notifications.filter((n) => !n.isRead).length;
    const bell = bellFromPayload(data, unreadFromList);

    return {
      ok: response.ok && record.success !== false,
      status: response.status,
      data,
      message: apiMessage(data, response.ok ? "Notifications loaded." : "Failed to load notifications."),
      notifications,
      unreadCount: bell.unreadCount,
      hasUnread: bell.hasUnread,
      bell
    };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      data: null,
      message: error instanceof Error ? error.message : "Network error",
      notifications: [],
      unreadCount: 0,
      hasUnread: false,
      bell: { unreadCount: 0, hasUnread: false }
    };
  }
}

async function markRestaurantNotificationRead(
  notificationId,
  { frontendDomainUrl = getFrontendDomainUrl() } = {}
) {
  const id = String(notificationId || "").trim();
  if (!id) {
    return {
      ok: false,
      status: 400,
      message: "Notification id is required.",
      unreadCount: 0,
      hasUnread: false,
      notification: null
    };
  }

  const query = new URLSearchParams();
  if (frontendDomainUrl) query.set("frontendDomainUrl", frontendDomainUrl);

  try {
    const response = await fetch(
      `/api/restaurant/notifications/${encodeURIComponent(id)}/read${
        query.toString() ? `?${query}` : ""
      }`,
      {
        method: "PUT",
        headers: authHeaders(),
        cache: "no-store"
      }
    );

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (response.status === 401) expireOwnerSession();

    const record = asRecord(data) || {};
    const bell = bellFromPayload(data, numberValue(record, ["unreadCount"], 0));
    const notification = mapNotification(record.notification);

    return {
      ok: response.ok && record.success !== false,
      status: response.status,
      data,
      message: apiMessage(
        data,
        response.ok ? "Notification marked as read." : "Failed to mark notification."
      ),
      unreadCount: bell.unreadCount,
      hasUnread: bell.hasUnread,
      bell,
      notification
    };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      message: error instanceof Error ? error.message : "Network error",
      unreadCount: 0,
      hasUnread: false,
      notification: null
    };
  }
}

async function markAllRestaurantNotificationsRead({
  frontendDomainUrl = getFrontendDomainUrl()
} = {}) {
  const query = new URLSearchParams();
  if (frontendDomainUrl) query.set("frontendDomainUrl", frontendDomainUrl);

  try {
    const response = await fetch(
      `/api/restaurant/notifications/read-all${query.toString() ? `?${query}` : ""}`,
      {
        method: "PUT",
        headers: authHeaders(),
        cache: "no-store"
      }
    );

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (response.status === 401) expireOwnerSession();

    const record = asRecord(data) || {};
    const bell = bellFromPayload(data, 0);

    return {
      ok: response.ok && record.success !== false,
      status: response.status,
      data,
      message: apiMessage(
        data,
        response.ok ? "All notifications marked as read." : "Failed to mark all as read."
      ),
      unreadCount: bell.unreadCount,
      hasUnread: bell.hasUnread,
      bell
    };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      message: error instanceof Error ? error.message : "Network error",
      unreadCount: 0,
      hasUnread: false
    };
  }
}

/**
 * Normalize a socket payload into a mapped notification when possible.
 */
function normalizeSocketNotification(payload) {
  const record = asRecord(payload) || {};
  const nested =
    asRecord(record.notification) ||
    asRecord(record.data?.notification) ||
    asRecord(record.data) ||
    record;

  // Direct notification object
  if (textValue(nested, ["id", "_id"]) || textValue(nested, ["title", "message", "type"])) {
    return mapNotification(nested);
  }

  // Order-only payload → synthesize notification (stable id to avoid duplicates)
  const order = asRecord(nested.order) || (nested.orderNumber || nested.grandTotal ? nested : null);
  if (order) {
    const mappedOrder = mapOwnerOrder(order);
    if (!mappedOrder) return null;
    const stableId =
      textValue(nested, ["id", "_id"]) ||
      `live-order-${mappedOrder.orderId || mappedOrder.orderNumber}-${mappedOrder.status || "new"}`;
    return mapNotification({
      id: stableId,
      type: textValue(nested, ["type"]) || "",
      title: textValue(nested, ["title"]) || "",
      message: textValue(nested, ["message"]) || "",
      orderId: mappedOrder.orderId,
      orderNumber: mappedOrder.orderNumber,
      branchId: mappedOrder.branchId,
      branchName: mappedOrder.branchName,
      status: mappedOrder.status,
      assignedChefId: mappedOrder.assignedChefId,
      assignedRiderId: mappedOrder.assignedRiderId,
      isRead: false,
      createdAt: new Date().toISOString(),
      data: {
        order,
        grandTotal: mappedOrder.total,
        currency: mappedOrder.currency,
        orderMode: mappedOrder.orderMode
      },
      order: order,
      customer: {
        name: mappedOrder.customerName,
        profilePitcher: mappedOrder.customerImage
      }
    });
  }

  return null;
}

export {
  OWNER_NOTIFICATION_EVENT,
  OWNER_ORDERS_REFRESH_EVENT,
  OWNER_NOTIFICATIONS_UPDATED_EVENT,
  emitOwnerNotification,
  emitOrdersRefresh,
  emitNotificationsUpdated,
  filterNotificationsForViewer,
  getRestaurantNotifications,
  markRestaurantNotificationRead,
  markAllRestaurantNotificationsRead,
  mapNotification,
  normalizeSocketNotification,
  notificationVisibleToViewer
};
