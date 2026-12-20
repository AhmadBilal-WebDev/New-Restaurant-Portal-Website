import { getFrontendDomainUrl, getPublicFrontendDomainUrl } from "./catalogApi";
import { readCustomerToken } from "./customerAuthApi";
import { expireOwnerSession, getOwnerSession } from "./ownerSession";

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

function numberValue(row, keys, fallback = null) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return fallback;
}

function apiMessage(data, fallback) {
  const record = asRecord(data);
  if (!record) return fallback;
  return textValue(record, ["message", "error", "msg"]) || fallback;
}

function ownerAuthHeaders() {
  const session = getOwnerSession();
  const token =
    session?.token ||
    (typeof window !== "undefined" ? localStorage.getItem("owner_token") : null);
  return {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

function withQuery(path, frontendDomainUrl) {
  const query = new URLSearchParams();
  if (frontendDomainUrl) query.set("frontendDomainUrl", frontendDomainUrl);
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

function mapPoint(raw) {
  const row = asRecord(raw);
  if (!row) return null;
  const latitude = numberValue(row, ["latitude", "lat"]);
  const longitude = numberValue(row, ["longitude", "lng", "lon"]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return {
    latitude,
    longitude,
    heading: numberValue(row, ["heading"], null),
    speed: numberValue(row, ["speed"], null),
    accuracy: numberValue(row, ["accuracy"], null),
    updatedAt: textValue(row, ["updatedAt", "at"]) || null,
    address: textValue(row, ["address", "label", "selectedArea"]) || "",
    selectedArea: textValue(row, ["selectedArea"]) || "",
    label: textValue(row, ["label", "name", "branchName"]) || ""
  };
}

function mapRoute(raw) {
  const row = asRecord(raw);
  if (!row) return null;
  const coordsRaw = Array.isArray(row.coordinates) ? row.coordinates : [];
  const coordinates = coordsRaw
    .map((point) => mapPoint(point))
    .filter(Boolean)
    .map((point) => ({ latitude: point.latitude, longitude: point.longitude }));
  return {
    provider: textValue(row, ["provider"]) || "osrm",
    distanceMeters: numberValue(row, ["distanceMeters"], 0) || 0,
    durationSeconds: numberValue(row, ["durationSeconds"], 0) || 0,
    etaMinutes: numberValue(row, ["etaMinutes"], 0) || 0,
    coordinates,
    fromLatitude: numberValue(row, ["fromLatitude"], null),
    fromLongitude: numberValue(row, ["fromLongitude"], null),
    toLatitude: numberValue(row, ["toLatitude"], null),
    toLongitude: numberValue(row, ["toLongitude"], null),
    fetchedAt: textValue(row, ["fetchedAt"]) || null
  };
}

function mapSocketHints(raw) {
  const row = asRecord(raw) || {};
  return {
    room: textValue(row, ["room"]) || "",
    subscribeEvent: textValue(row, ["subscribeEvent"]) || "delivery:tracking:subscribe",
    unsubscribeEvent:
      textValue(row, ["unsubscribeEvent"]) || "delivery:tracking:unsubscribe",
    locationEvent: textValue(row, ["locationEvent"]) || "delivery:location",
    updateEvent: textValue(row, ["updateEvent"]) || "delivery:tracking",
    endedEvent: textValue(row, ["endedEvent"]) || "delivery:tracking:ended"
  };
}

function mapClientHints(raw) {
  const row = asRecord(raw) || {};
  return {
    recommendedEmitIntervalMs:
      numberValue(row, ["recommendedEmitIntervalMs"], 3000) || 3000,
    minMoveMeters: numberValue(row, ["minMoveMeters"], 25) || 25,
    useSocketNotHttp: row.useSocketNotHttp !== false
  };
}

function mapNavigation(raw) {
  const row = asRecord(raw) || {};
  return {
    googleMaps: textValue(row, ["googleMaps"]) || "",
    appleMaps: textValue(row, ["appleMaps"]) || "",
    osm: textValue(row, ["osm"]) || ""
  };
}

/** Merge a live socket/HTTP patch into existing tracking without wiping coords. */
function mergeTracking(prev, next) {
  if (!next) return prev || null;
  if (!prev) return next;
  return {
    ...prev,
    ...next,
    assignedRiderId: next.assignedRiderId || prev.assignedRiderId,
    assignedRiderName: next.assignedRiderName || prev.assignedRiderName,
    assignedRiderImage: next.assignedRiderImage || prev.assignedRiderImage,
    customerName: next.customerName || prev.customerName,
    customerImage: next.customerImage || prev.customerImage,
    branchName: next.branchName || prev.branchName,
    branchImage: next.branchImage || prev.branchImage,
    riderLocation: next.riderLocation || prev.riderLocation,
    destination: next.destination || prev.destination,
    pickup: next.pickup || prev.pickup,
    route: next.route || prev.route,
    navigation: next.navigation?.googleMaps
      ? next.navigation
      : prev.navigation || next.navigation,
    socket: next.socket?.subscribeEvent ? next.socket : prev.socket || next.socket,
    clientHints: next.clientHints || prev.clientHints,
    active: typeof next.active === "boolean" ? next.active : prev.active
  };
}

/** Normalize backend tracking payload (REST or socket). */
function normalizeTracking(payload) {
  const root = asRecord(payload) || {};
  const tracking =
    asRecord(root.tracking) ||
    asRecord(root.data?.tracking) ||
    asRecord(root.data) ||
    root;

  const orderId =
    textValue(tracking, ["orderId", "id", "_id"]) ||
    textValue(root, ["orderId", "id"]);

  // Flat location_update payloads: { orderId, latitude, longitude, ... }
  const flatRiderPoint =
    mapPoint(tracking.riderLocation) ||
    mapPoint(tracking.location) ||
    mapPoint(asRecord(tracking.coords)) ||
    (Number.isFinite(numberValue(tracking, ["latitude", "lat"])) &&
    Number.isFinite(numberValue(tracking, ["longitude", "lng", "lon"]))
      ? mapPoint(tracking)
      : null) ||
    (Number.isFinite(numberValue(root, ["latitude", "lat"])) &&
    Number.isFinite(numberValue(root, ["longitude", "lng", "lon"]))
      ? mapPoint(root)
      : null);

  if (!orderId && !flatRiderPoint && !asRecord(tracking.destination)) {
    return null;
  }

  const riderLocation = flatRiderPoint;
  const destination = mapPoint(tracking.destination) || mapPoint(root.destination);
  const pickup = mapPoint(tracking.pickup) || mapPoint(root.pickup);
  const route = mapRoute(tracking.route || tracking.deliveryRoute);

  return {
    active: tracking.active !== false && tracking.trackingActive !== false,
    status: textValue(tracking, ["status", "orderStatus"]) || "",
    orderId: orderId || "",
    orderNumber: textValue(tracking, ["orderNumber"]) || "",
    assignedRiderId: textValue(tracking, ["assignedRiderId", "riderId"]) || "",
    assignedRiderName: textValue(tracking, ["assignedRiderName", "riderName"]) || "",
    assignedRiderImage:
      textValue(tracking, [
        "assignedRiderImage",
        "riderImage",
        "riderPhoto",
        "riderProfilePitcher",
        "riderProfilePicture",
        "profilePitcher",
        "profilePicture"
      ]) ||
      textValue(asRecord(tracking.rider), [
        "profilePitcher",
        "profilePicture",
        "avatar",
        "image",
        "photo",
        "riderImage"
      ]) ||
      "",
    customerName:
      textValue(tracking, ["customerName", "customerFullName"]) ||
      textValue(asRecord(tracking.customer), ["name", "fullName", "customerName"]) ||
      textValue(asRecord(tracking.destination), ["name", "label", "customerName"]) ||
      "",
    customerGender:
      textValue(tracking, ["customerGender", "gender"]) ||
      textValue(asRecord(tracking.customer), ["gender", "sex"]) ||
      "",
    customerImage:
      textValue(tracking, ["customerImage", "customerPhoto", "customerAvatar"]) ||
      textValue(asRecord(tracking.customer), [
        "profilePitcher",
        "profilePicture",
        "image",
        "avatar",
        "photo"
      ]) ||
      "",
    riderGender:
      textValue(tracking, ["riderGender", "assignedRiderGender"]) ||
      textValue(asRecord(tracking.rider), ["gender", "sex"]) ||
      "",
    branchName:
      textValue(tracking, ["branchName", "restaurantName", "storeName"]) ||
      textValue(asRecord(tracking.branch), ["name", "branchName", "label"]) ||
      textValue(asRecord(tracking.pickup), ["label", "name"]) ||
      "",
    branchImage:
      textValue(tracking, ["branchImage", "restaurantImage", "storeImage"]) ||
      textValue(asRecord(tracking.branch), ["image", "logo", "photo"]) ||
      textValue(asRecord(tracking.pickup), ["image", "logo", "photo"]) ||
      "",
    destination,
    pickup,
    riderLocation,
    route,
    navigation: mapNavigation(tracking.navigation),
    map: {
      providerHint:
        textValue(asRecord(tracking.map), ["providerHint"]) || "google",
      tileNote: textValue(asRecord(tracking.map), ["tileNote"]) || ""
    },
    socket: mapSocketHints(tracking.socket),
    clientHints: mapClientHints(tracking.clientHints),
    trackingStartedAt: textValue(tracking, ["trackingStartedAt"]) || null,
    trackingEndedAt: textValue(tracking, ["trackingEndedAt"]) || null,
    routeError: textValue(tracking, ["routeError"]) || null,
    routeRefreshed: tracking.routeRefreshed === true,
    persisted: tracking.persisted === true,
    started: tracking.started === true,
    throttled: root.throttled === true || tracking.throttled === true,
    raw: tracking
  };
}

function haversineMeters(a, b) {
  if (!a || !b) return Infinity;
  const lat1 = Number(a.latitude);
  const lon1 = Number(a.longitude);
  const lat2 = Number(b.latitude);
  const lon2 = Number(b.longitude);
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return Infinity;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function shouldPublishLocation(prev, next, { minMoveMeters = 25, maxAgeMs = 3000 } = {}) {
  if (!next || !Number.isFinite(Number(next.latitude)) || !Number.isFinite(Number(next.longitude))) {
    return false;
  }
  if (!prev) return true;
  const moved = haversineMeters(prev, next);
  const age =
    Date.now() -
    (prev._publishedAt || (prev.updatedAt ? new Date(prev.updatedAt).getTime() : 0) || 0);
  if (moved >= minMoveMeters) return true;
  if (age >= maxAgeMs) return true;
  return false;
}

function formatEtaLabel(tracking) {
  const mins = Number(tracking?.route?.etaMinutes);
  if (Number.isFinite(mins) && mins > 0) {
    if (mins < 60) return `~${Math.round(mins)} min`;
    const h = Math.floor(mins / 60);
    const m = Math.round(mins % 60);
    return m ? `~${h}h ${m}m` : `~${h}h`;
  }
  const meters = Number(tracking?.route?.distanceMeters);
  if (Number.isFinite(meters) && meters > 0) {
    if (meters < 1000) return `${Math.round(meters)} m away`;
    return `${(meters / 1000).toFixed(1)} km away`;
  }
  return "";
}

async function fetchTrackingJson(url, { method = "GET", body, headers } = {}) {
  try {
    const response = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store"
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { response, data };
  } catch (error) {
    return {
      response: null,
      data: null,
      networkError: error instanceof Error ? error.message : "Network error"
    };
  }
}

/** Staff / rider: GET order tracking snapshot. */
async function getOrderTracking({
  orderId,
  frontendDomainUrl = getFrontendDomainUrl()
} = {}) {
  const id = String(orderId || "").trim();
  if (!id) {
    return { ok: false, status: 400, message: "Order id is required.", tracking: null };
  }

  const { response, data, networkError } = await fetchTrackingJson(
    withQuery(
      `/api/restaurant/orders/${encodeURIComponent(id)}/tracking`,
      frontendDomainUrl
    ),
    { headers: ownerAuthHeaders() }
  );

  if (networkError) {
    return { ok: false, status: 503, message: networkError, tracking: null, data: null };
  }
  if (response?.status === 401) expireOwnerSession();

  const record = asRecord(data) || {};
  const ok = Boolean(response?.ok) && record.success !== false;
  return {
    ok,
    status: response?.status || 0,
    message: apiMessage(data, ok ? "Delivery tracking fetched" : "Failed to load tracking."),
    tracking: normalizeTracking(data),
    data
  };
}

/** Customer: GET live tracking for their order. */
async function getUserOrderTracking({
  orderId,
  frontendDomainUrl = getPublicFrontendDomainUrl()
} = {}) {
  const id = String(orderId || "").trim();
  const token = readCustomerToken();
  if (!id) {
    return { ok: false, status: 400, message: "Order id is required.", tracking: null };
  }
  if (!token) {
    return { ok: false, status: 401, message: "Login required.", tracking: null };
  }

  const { response, data, networkError } = await fetchTrackingJson(
    withQuery(
      `/api/restaurant/user/orders/${encodeURIComponent(id)}/tracking`,
      frontendDomainUrl
    ),
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  if (networkError) {
    return { ok: false, status: 503, message: networkError, tracking: null, data: null };
  }

  const record = asRecord(data) || {};
  const ok = Boolean(response?.ok) && record.success !== false;
  return {
    ok,
    status: response?.status || 0,
    message: apiMessage(data, ok ? "Delivery tracking fetched" : "Failed to load tracking."),
    tracking: normalizeTracking(data),
    data
  };
}

/** HTTP fallback when socket emit is unavailable. */
async function updateOrderTrackingLocation({
  orderId,
  latitude,
  longitude,
  heading,
  speed,
  accuracy,
  frontendDomainUrl = getFrontendDomainUrl()
} = {}) {
  const id = String(orderId || "").trim();
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!id) {
    return { ok: false, status: 400, message: "Order id is required.", tracking: null };
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, status: 400, message: "Valid latitude/longitude required.", tracking: null };
  }

  const body = {
    latitude: lat,
    longitude: lng
  };
  const h = Number(heading);
  const s = Number(speed);
  const a = Number(accuracy);
  if (Number.isFinite(h)) body.heading = h;
  if (Number.isFinite(s)) body.speed = s;
  if (Number.isFinite(a)) body.accuracy = a;

  const { response, data, networkError } = await fetchTrackingJson(
    withQuery(
      `/api/restaurant/orders/${encodeURIComponent(id)}/tracking/location`,
      frontendDomainUrl
    ),
    {
      method: "PUT",
      headers: ownerAuthHeaders(),
      body
    }
  );

  if (networkError) {
    return { ok: false, status: 503, message: networkError, tracking: null, data: null };
  }
  if (response?.status === 401) expireOwnerSession();

  const record = asRecord(data) || {};
  const ok = Boolean(response?.ok) && record.success !== false;
  return {
    ok,
    status: response?.status || 0,
    message: apiMessage(data, ok ? "Location updated" : "Failed to update location."),
    tracking: normalizeTracking(data),
    throttled: record.throttled === true,
    data
  };
}

export {
  formatEtaLabel,
  getOrderTracking,
  getUserOrderTracking,
  haversineMeters,
  mergeTracking,
  normalizeTracking,
  shouldPublishLocation,
  updateOrderTrackingLocation
};
