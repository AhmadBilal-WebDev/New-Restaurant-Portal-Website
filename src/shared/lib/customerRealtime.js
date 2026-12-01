import { io } from "socket.io-client";
import { getPublicFrontendDomainUrl } from "./catalogApi";
import { readCustomerToken } from "./customerAuthApi";

const CUSTOMER_ORDER_UPDATE_EVENT = "ros-customer-order-update";

const SOCKET_EVENTS = [
  "notification",
  "notifications",
  "order_updated",
  "order:updated",
  "order.status",
  "order:status",
  "order_status",
  "status_updated",
  "user:order",
  "user:order_updated",
  "restaurant:order_updated",
  "new_order",
  "order:new"
];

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

function emitCustomerOrderUpdate(detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CUSTOMER_ORDER_UPDATE_EVENT, { detail }));
}

async function fetchSocketConfig() {
  try {
    const response = await fetch("/api/restaurant/realtime/config", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    const data = await response.json().catch(() => null);
    const socketUrl =
      (typeof data?.socketUrl === "string" && data.socketUrl.trim()) ||
      (typeof process.env.NEXT_PUBLIC_SOCKET_URL === "string"
        ? process.env.NEXT_PUBLIC_SOCKET_URL.trim()
        : "");
    return {
      socketUrl: socketUrl.replace(/\/$/, ""),
      path: typeof data?.path === "string" && data.path.trim() ? data.path.trim() : "/socket.io"
    };
  } catch {
    const fallback =
      typeof process.env.NEXT_PUBLIC_SOCKET_URL === "string"
        ? process.env.NEXT_PUBLIC_SOCKET_URL.trim().replace(/\/$/, "")
        : "";
    return { socketUrl: fallback, path: "/socket.io" };
  }
}

function resolveSocketUrl(socketUrl) {
  if (!socketUrl || typeof window === "undefined") return socketUrl;
  try {
    const parsed = new URL(socketUrl);
    if (
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      window.location.hostname &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      parsed.hostname = window.location.hostname;
      return parsed.toString().replace(/\/$/, "");
    }
  } catch {
    // keep original
  }
  return socketUrl;
}

function normalizeCustomerOrderPayload(payload) {
  const record = asRecord(payload) || {};
  const nested =
    asRecord(record.order) ||
    asRecord(record.data?.order) ||
    asRecord(record.data) ||
    record;
  const orderId = textValue(nested, ["orderId", "id", "_id"]);
  const orderNumber = textValue(nested, ["orderNumber", "orderId", "id"]);
  const status = textValue(nested, ["status", "orderStatus"]);
  if (!orderId && !orderNumber && !status) return null;
  return {
    orderId: orderId || orderNumber,
    orderNumber: orderNumber || orderId,
    status: status || "",
    title: textValue(record, ["title"]) || "Order update",
    message:
      textValue(record, ["message"]) ||
      (status
        ? `Your order ${orderNumber || orderId || ""} is now ${status.replace(/_/g, " ")}.`
        : "Your order was updated."),
    raw: record
  };
}

/**
 * Connect customer socket for live order status updates.
 * Returns a disconnect cleanup function.
 */
async function connectCustomerRealtime({
  onOrderUpdate,
  onConnectionChange,
  frontendDomainUrl = getPublicFrontendDomainUrl()
} = {}) {
  const token = readCustomerToken();
  if (!token) {
    onConnectionChange?.({ connected: false, reason: "no-token" });
    return () => {};
  }

  const { socketUrl, path } = await fetchSocketConfig();
  const resolvedUrl = resolveSocketUrl(socketUrl);
  if (!resolvedUrl) {
    onConnectionChange?.({ connected: false, reason: "no-socket-url" });
    return () => {};
  }

  const socket = io(resolvedUrl, {
    path,
    transports: ["websocket", "polling"],
    auth: {
      token,
      Authorization: `Bearer ${token}`,
      frontendDomainUrl,
      role: "customer"
    },
    query: {
      frontendDomainUrl,
      token,
      role: "customer"
    },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 8000,
    timeout: 12000
  });

  const recentKeys = new Map();

  const handleIncoming = (payload) => {
    const update = normalizeCustomerOrderPayload(payload);
    if (!update) return;
    const key = `${update.orderId}:${update.status}`;
    const lastAt = recentKeys.get(key) || 0;
    if (Date.now() - lastAt < 2500) return;
    recentKeys.set(key, Date.now());
    if (recentKeys.size > 60) {
      const oldest = [...recentKeys.entries()].sort((a, b) => a[1] - b[1]).slice(0, 20);
      oldest.forEach(([k]) => recentKeys.delete(k));
    }
    emitCustomerOrderUpdate(update);
    onOrderUpdate?.(update);
  };

  SOCKET_EVENTS.forEach((eventName) => {
    socket.on(eventName, handleIncoming);
  });

  socket.on("connect", () => {
    onConnectionChange?.({ connected: true, id: socket.id });
    ["join", "subscribe", "user:join", "customer:join", "orders:subscribe"].forEach(
      (eventName) => {
        try {
          socket.emit(eventName, { frontendDomainUrl, token, role: "customer" });
        } catch {
          // ignore
        }
      }
    );
  });

  socket.on("disconnect", (reason) => {
    onConnectionChange?.({ connected: false, reason });
  });

  socket.on("connect_error", (error) => {
    onConnectionChange?.({
      connected: false,
      reason: error?.message || "connect_error"
    });
  });

  return () => {
    SOCKET_EVENTS.forEach((eventName) => {
      socket.off(eventName, handleIncoming);
    });
    socket.removeAllListeners();
    socket.disconnect();
  };
}

export {
  CUSTOMER_ORDER_UPDATE_EVENT,
  connectCustomerRealtime,
  emitCustomerOrderUpdate
};
