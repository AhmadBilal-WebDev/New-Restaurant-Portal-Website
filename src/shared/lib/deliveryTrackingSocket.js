import { io } from "socket.io-client";
import { getFrontendDomainUrl, getPublicFrontendDomainUrl } from "./catalogApi";
import { readCustomerToken } from "./customerAuthApi";
import { normalizeTracking } from "./deliveryTrackingApi";
import { getOwnerSession } from "./ownerSession";

const DELIVERY_TRACKING_UPDATE_EVENT = "ros-delivery-tracking-update";
const DELIVERY_TRACKING_ENDED_EVENT = "ros-delivery-tracking-ended";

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

function getStaffToken() {
  const session = getOwnerSession();
  return (
    session?.token ||
    (typeof window !== "undefined" ? localStorage.getItem("owner_token") : null) ||
    ""
  );
}

function emitBrowserTrackingUpdate(tracking) {
  if (typeof window === "undefined" || !tracking) return;
  window.dispatchEvent(
    new CustomEvent(DELIVERY_TRACKING_UPDATE_EVENT, { detail: tracking })
  );
}

function emitBrowserTrackingEnded(detail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(DELIVERY_TRACKING_ENDED_EVENT, { detail })
  );
}

/**
 * Connect a Socket.IO client for delivery tracking.
 * role: "customer" | "rider" | "staff" | "owner"
 */
async function connectDeliveryTrackingSocket({
  role = "customer",
  token,
  frontendDomainUrl,
  onConnectionChange
} = {}) {
  const resolvedRole = String(role || "customer").toLowerCase();
  const authToken =
    token ||
    (resolvedRole === "customer" ? readCustomerToken() : getStaffToken());
  const domain =
    frontendDomainUrl ||
    (resolvedRole === "customer"
      ? getPublicFrontendDomainUrl()
      : getFrontendDomainUrl());

  if (!authToken) {
    onConnectionChange?.({ connected: false, reason: "no-token" });
    return null;
  }

  const { socketUrl, path } = await fetchSocketConfig();
  const resolvedUrl = resolveSocketUrl(socketUrl);
  if (!resolvedUrl) {
    onConnectionChange?.({ connected: false, reason: "no-socket-url" });
    return null;
  }

  const socket = io(resolvedUrl, {
    path,
    transports: ["websocket", "polling"],
    auth: {
      token: authToken,
      Authorization: `Bearer ${authToken}`,
      frontendDomainUrl: domain,
      role: resolvedRole
    },
    query: {
      frontendDomainUrl: domain,
      token: authToken,
      role: resolvedRole
    },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
    reconnectionDelayMax: 8000,
    timeout: 12000
  });

  socket.on("connect", () => {
    onConnectionChange?.({ connected: true, id: socket.id });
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

  return {
    socket,
    frontendDomainUrl: domain,
    role: resolvedRole,
    token: authToken,
    disconnect() {
      try {
        socket.removeAllListeners();
        socket.disconnect();
      } catch {
        // ignore
      }
    }
  };
}

function defaultSocketEvents(hints) {
  const row = asRecord(hints) || {};
  return {
    subscribeEvent: textValue(row, ["subscribeEvent"]) || "delivery:tracking:subscribe",
    unsubscribeEvent:
      textValue(row, ["unsubscribeEvent"]) || "delivery:tracking:unsubscribe",
    locationEvent: textValue(row, ["locationEvent"]) || "delivery:location",
    updateEvent: textValue(row, ["updateEvent"]) || "delivery:tracking",
    endedEvent: textValue(row, ["endedEvent"]) || "delivery:tracking:ended",
    room: textValue(row, ["room"]) || ""
  };
}

/**
 * Subscribe to live updates for one order. Returns unsubscribe cleanup.
 */
function subscribeOrderTracking(connection, {
  orderId,
  socketHints,
  onUpdate,
  onEnded,
  broadcast = true
} = {}) {
  if (!connection?.socket || !orderId) return () => {};

  const socket = connection.socket;
  const events = defaultSocketEvents(socketHints);
  const domain = connection.frontendDomainUrl;
  const payload = {
    orderId,
    frontendDomainUrl: domain,
    room: events.room || `order:${orderId}:tracking`,
    token: connection.token,
    role: connection.role
  };

  const handleUpdate = (raw) => {
    const tracking = normalizeTracking(raw);
    if (!tracking) return;
    const tid = tracking.orderId || textValue(asRecord(raw), ["orderId"]);
    if (tid && tid !== orderId) return;
    const merged = { ...tracking, orderId: tracking.orderId || orderId };
    if (broadcast) emitBrowserTrackingUpdate(merged);
    onUpdate?.(merged);
  };

  const handleEnded = (raw) => {
    const record = asRecord(raw) || {};
    const tid =
      textValue(record, ["orderId", "id"]) ||
      textValue(asRecord(record.tracking), ["orderId", "id"]) ||
      orderId;
    if (tid && tid !== orderId) return;
    const detail = {
      orderId: tid || orderId,
      tracking: normalizeTracking(raw),
      raw: record
    };
    if (broadcast) emitBrowserTrackingEnded(detail);
    onEnded?.(detail);
  };

  socket.on(events.updateEvent, handleUpdate);
  socket.on(events.endedEvent, handleEnded);
  // Some backends reuse delivery:location as broadcast to subscribers
  socket.on(events.locationEvent, handleUpdate);

  const emitSubscribe = () => {
    try {
      socket.emit(events.subscribeEvent, payload);
      if (events.room) socket.emit("join", { room: events.room, ...payload });
    } catch {
      // ignore
    }
  };

  if (socket.connected) emitSubscribe();
  socket.on("connect", emitSubscribe);

  return () => {
    try {
      socket.emit(events.unsubscribeEvent, payload);
    } catch {
      // ignore
    }
    socket.off("connect", emitSubscribe);
    socket.off(events.updateEvent, handleUpdate);
    socket.off(events.endedEvent, handleEnded);
    socket.off(events.locationEvent, handleUpdate);
  };
}

/** Rider publishes GPS over socket (preferred over HTTP). */
function emitRiderLocation(connection, {
  orderId,
  latitude,
  longitude,
  heading,
  speed,
  accuracy,
  socketHints
} = {}) {
  if (!connection?.socket?.connected || !orderId) return false;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;

  const events = defaultSocketEvents(socketHints);
  const body = {
    orderId,
    latitude: lat,
    longitude: lng,
    frontendDomainUrl: connection.frontendDomainUrl,
    token: connection.token,
    role: connection.role,
    room: events.room || `order:${orderId}:tracking`
  };
  const h = Number(heading);
  const s = Number(speed);
  const a = Number(accuracy);
  if (Number.isFinite(h)) body.heading = h;
  if (Number.isFinite(s)) body.speed = s;
  if (Number.isFinite(a)) body.accuracy = a;

  try {
    connection.socket.emit(events.locationEvent, body);
    return true;
  } catch {
    return false;
  }
}

export {
  DELIVERY_TRACKING_ENDED_EVENT,
  DELIVERY_TRACKING_UPDATE_EVENT,
  connectDeliveryTrackingSocket,
  emitRiderLocation,
  subscribeOrderTracking
};
