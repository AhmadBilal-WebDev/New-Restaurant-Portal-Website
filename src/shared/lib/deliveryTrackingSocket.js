import { io } from "socket.io-client";
import { getFrontendDomainUrl, getPublicFrontendDomainUrl } from "./catalogApi";
import { readCustomerToken } from "./customerAuthApi";
import { mergeTracking, normalizeTracking } from "./deliveryTrackingApi";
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

/**
 * Backend base URL ONLY (e.g. http://localhost:5000) — never the Next.js origin.
 */
async function fetchSocketConfig() {
  const envUrl =
    typeof process.env.NEXT_PUBLIC_SOCKET_URL === "string"
      ? process.env.NEXT_PUBLIC_SOCKET_URL.trim().replace(/\/$/, "")
      : "";

  try {
    const response = await fetch("/api/restaurant/realtime/config", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    const data = await response.json().catch(() => null);
    const socketUrl =
      (typeof data?.socketUrl === "string" && data.socketUrl.trim()) || envUrl;
    return {
      socketUrl: String(socketUrl || "").replace(/\/$/, ""),
      path:
        typeof data?.path === "string" && data.path.trim()
          ? data.path.trim()
          : "/socket.io"
    };
  } catch {
    return { socketUrl: envUrl, path: "/socket.io" };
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

function waitForSocketReady(socket, timeoutMs = 12000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ready, reason = "") => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ ready: Boolean(ready), reason });
    };

    const onReady = (payload) => {
      const row = asRecord(payload) || {};
      if (row.success === false) {
        finish(false, textValue(row, ["message", "error", "reason"]) || "not-ready");
        return;
      }
      finish(true, "socket:ready");
    };

    const onConnectError = (error) => {
      finish(false, error?.message || "connect_error");
    };

    const timer = window.setTimeout(() => {
      // Compat: some backends never emit socket:ready — proceed if already connected.
      if (socket.connected) finish(true, "connect-without-ready");
      else finish(false, "ready-timeout");
    }, timeoutMs);

    function cleanup() {
      window.clearTimeout(timer);
      socket.off("socket:ready", onReady);
      socket.off("connect_error", onConnectError);
    }

    socket.on("socket:ready", onReady);
    socket.on("connect_error", onConnectError);
    if (socket.connected) {
      // Ready may already have been emitted before listeners — short grace then accept connect.
      window.setTimeout(() => {
        if (!settled && socket.connected) finish(true, "already-connected");
      }, 250);
    }
  });
}

/**
 * Connect a Socket.IO client for delivery tracking.
 * role: "customer" | "rider" | "staff" | "owner"
 * Resolves after socket:ready (or connect fallback).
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
    onConnectionChange?.({ connected: false, ready: false, reason: "no-token" });
    return null;
  }

  const { socketUrl, path } = await fetchSocketConfig();
  const resolvedUrl = resolveSocketUrl(socketUrl);
  if (!resolvedUrl) {
    onConnectionChange?.({
      connected: false,
      ready: false,
      reason: "no-socket-url"
    });
    return null;
  }

  const socket = io(resolvedUrl, {
    path: path || "/socket.io",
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
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 20,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
    timeout: 12000
  });

  let ready = false;

  socket.on("connect", () => {
    onConnectionChange?.({
      connected: true,
      ready,
      id: socket.id
    });
  });
  socket.on("disconnect", (reason) => {
    ready = false;
    onConnectionChange?.({ connected: false, ready: false, reason });
  });
  socket.on("connect_error", (error) => {
    ready = false;
    onConnectionChange?.({
      connected: false,
      ready: false,
      reason: error?.message || "connect_error"
    });
  });

  const readyState = await waitForSocketReady(socket);
  ready = readyState.ready;
  onConnectionChange?.({
    connected: Boolean(socket.connected),
    ready,
    reason: readyState.reason,
    id: socket.id
  });

  if (!ready) {
    try {
      socket.removeAllListeners();
      socket.disconnect();
    } catch {
      // ignore
    }
    return null;
  }

  return {
    socket,
    frontendDomainUrl: domain,
    role: resolvedRole,
    token: authToken,
    ready: true,
    isConnected() {
      return Boolean(socket.connected);
    },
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
    subscribeEvent:
      textValue(row, ["subscribeEvent"]) || "delivery:tracking:subscribe",
    unsubscribeEvent:
      textValue(row, ["unsubscribeEvent"]) || "delivery:tracking:unsubscribe",
    subscribedEvent:
      textValue(row, ["subscribedEvent"]) || "delivery:tracking:subscribed",
    locationEvent: textValue(row, ["locationEvent"]) || "delivery:location",
    updateEvent: textValue(row, ["updateEvent"]) || "delivery:tracking",
    endedEvent: textValue(row, ["endedEvent"]) || "delivery:tracking:ended",
    room: textValue(row, ["room"]) || ""
  };
}

function extractTrackingFromSocketPayload(raw) {
  const row = asRecord(raw) || {};
  // payload.type: tracking_snapshot | location_update | tracking_started ...
  if (asRecord(row.tracking)) return normalizeTracking(row);
  return normalizeTracking(raw);
}

function payloadHasRiderFix(tracking) {
  return Boolean(
    tracking?.riderLocation &&
      Number.isFinite(Number(tracking.riderLocation.latitude)) &&
      Number.isFinite(Number(tracking.riderLocation.longitude))
  );
}

/**
 * Subscribe to live updates for one order.
 * Uses ack on delivery:tracking:subscribe. Returns { unsubscribe, subscribed }.
 */
function subscribeOrderTracking(
  connection,
  {
    orderId,
    socketHints,
    onUpdate,
    onEnded,
    onSubscribeResult,
    broadcast = true
  } = {}
) {
  if (!connection?.socket || !orderId) {
    return {
      unsubscribe: () => {},
      subscribed: false,
      whenSubscribed: Promise.resolve(false)
    };
  }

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

  let subscribed = false;
  let settleSubscribe = null;
  const whenSubscribed = new Promise((resolve) => {
    settleSubscribe = resolve;
  });

  const handleUpdate = (raw, { fromSubscribe = false } = {}) => {
    const tracking = extractTrackingFromSocketPayload(raw);
    if (!tracking) return;
    const tid = tracking.orderId || textValue(asRecord(raw), ["orderId"]);
    if (tid && tid !== orderId) return;
    const merged = {
      ...tracking,
      orderId: tracking.orderId || orderId,
      // Mark whether this was a live fix vs subscribe snapshot ( fore HTTP fallback logic).
      _fromSubscribe: fromSubscribe === true,
      _hasRiderFix: payloadHasRiderFix(tracking)
    };
    if (broadcast) emitBrowserTrackingUpdate(merged);
    onUpdate?.(merged);
  };

  const handleLocation = (raw) => {
    // Rider publish / room broadcast often uses delivery:location (not delivery:tracking).
    handleUpdate(raw, { fromSubscribe: false });
  };

  const handleEnded = (raw) => {
    const record = asRecord(raw) || {};
    const tid =
      textValue(record, ["orderId", "id"]) ||
      textValue(asRecord(record.tracking), ["orderId", "id"]) ||
      orderId;
    if (tid && tid !== orderId) return;
    subscribed = false;
    const detail = {
      orderId: tid || orderId,
      tracking: extractTrackingFromSocketPayload(raw),
      raw: record
    };
    if (broadcast) emitBrowserTrackingEnded(detail);
    onEnded?.(detail);
  };

  const handleSubscribed = (raw) => {
    const row = asRecord(raw) || {};
    if (row.success === false) return;
    subscribed = true;
    if (row.tracking) handleUpdate(row, { fromSubscribe: true });
    onSubscribeResult?.({
      success: true,
      tracking: row.tracking || null,
      raw: row,
      fromSubscribe: true
    });
  };

  socket.on(events.updateEvent, handleUpdate);
  // Critical: location broadcasts often use a separate event from full tracking snapshots.
  if (events.locationEvent && events.locationEvent !== events.updateEvent) {
    socket.on(events.locationEvent, handleLocation);
  }
  socket.on(events.endedEvent, handleEnded);
  socket.on(events.subscribedEvent, handleSubscribed);

  const emitSubscribe = () => {
    if (!socket.connected) return;
    try {
      socket.emit(events.subscribeEvent, payload, (ack) => {
        const row = asRecord(ack) || {};
        const ok = row.success !== false && ack !== false;
        subscribed = ok;
        if (ok && row.tracking) handleUpdate(row, { fromSubscribe: true });
        onSubscribeResult?.({
          success: ok,
          tracking: row.tracking || null,
          raw: row,
          fromSubscribe: true
        });
        settleSubscribe?.(ok);
        settleSubscribe = null;
      });
    } catch {
      subscribed = false;
      settleSubscribe?.(false);
      settleSubscribe = null;
      onSubscribeResult?.({ success: false, tracking: null, raw: null });
    }
  };

  // Checklist: only subscribe after ready/connect.
  if (socket.connected) emitSubscribe();
  socket.on("connect", emitSubscribe);
  socket.on("socket:ready", emitSubscribe);

  // Ack timeout → treat as not subscribed (HTTP fallback stays on).
  window.setTimeout(() => {
    if (settleSubscribe) {
      settleSubscribe(subscribed);
      settleSubscribe = null;
    }
  }, 8000);

  return {
    get subscribed() {
      return subscribed;
    },
    whenSubscribed,
    unsubscribe() {
      try {
        socket.emit(events.unsubscribeEvent, payload);
      } catch {
        // ignore
      }
      subscribed = false;
      socket.off("connect", emitSubscribe);
      socket.off("socket:ready", emitSubscribe);
      socket.off(events.updateEvent, handleUpdate);
      if (events.locationEvent && events.locationEvent !== events.updateEvent) {
        socket.off(events.locationEvent, handleLocation);
      }
      socket.off(events.endedEvent, handleEnded);
      socket.off(events.subscribedEvent, handleSubscribed);
    }
  };
}

/**
 * Rider publishes GPS over socket (preferred over HTTP).
 * Honors ack.throttled + retryAfterMs.
 */
function emitRiderLocation(
  connection,
  {
    orderId,
    latitude,
    longitude,
    heading,
    speed,
    accuracy,
    socketHints
  } = {}
) {
  if (!connection?.socket?.connected || !orderId) {
    return Promise.resolve({ ok: false, reason: "not-connected" });
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return Promise.resolve({ ok: false, reason: "bad-coords" });
  }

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

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    try {
      connection.socket.emit(events.locationEvent, body, (ack) => {
        const row = asRecord(ack) || {};
        if (row.throttled === true) {
          finish({
            ok: false,
            throttled: true,
            retryAfterMs: Number(row.retryAfterMs) || 3000,
            ack: row
          });
          return;
        }
        finish({
          ok: row.success !== false,
          throttled: false,
          ack: row,
          tracking: row.tracking ? normalizeTracking(row) : null
        });
      });
    } catch (error) {
      finish({
        ok: false,
        reason: error instanceof Error ? error.message : "emit-failed"
      });
      return;
    }

    // If backend does not ack, assume emit delivered (socket path).
    window.setTimeout(() => {
      finish({ ok: true, assumed: true });
    }, 2500);
  });
}

export {
  DELIVERY_TRACKING_ENDED_EVENT,
  DELIVERY_TRACKING_UPDATE_EVENT,
  connectDeliveryTrackingSocket,
  emitRiderLocation,
  subscribeOrderTracking
};
