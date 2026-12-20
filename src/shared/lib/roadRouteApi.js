import { loadGoogleMaps } from "./loadGoogleMaps";

function toPoint(value) {
  if (!value) return null;
  const latitude = typeof value.lat === "function" ? value.lat() : Number(value.lat ?? value.latitude);
  const longitude = typeof value.lng === "function" ? value.lng() : Number(value.lng ?? value.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function roadNameFromInstruction(instruction) {
  const text = stripHtml(instruction);
  const match = text.match(/\b(?:onto|on|toward|towards)\s+(.+)$/i);
  return match ? match[1].replace(/\.$/, "").trim() : "";
}

function pushCoordinate(coordinates, point) {
  const mapped = toPoint(point);
  if (!mapped) return;
  const prev = coordinates[coordinates.length - 1];
  if (
    prev &&
    Math.abs(prev.latitude - mapped.latitude) < 0.000001 &&
    Math.abs(prev.longitude - mapped.longitude) < 0.000001
  ) {
    return;
  }
  coordinates.push(mapped);
}

let googleRoutesUnavailable = false;

function withTimeout(promise, ms, fallback) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

function mapGoogleRoute(route) {
  const coordinates = [];
  (Array.isArray(route?.path) ? route.path : []).forEach((point) => {
    pushCoordinate(coordinates, point);
  });

  const steps = [];
  (Array.isArray(route?.legs) ? route.legs : []).forEach((leg) => {
    (Array.isArray(leg?.steps) ? leg.steps : []).forEach((step) => {
      if (coordinates.length < 2 && Array.isArray(step?.path)) {
        step.path.forEach((point) => pushCoordinate(coordinates, point));
      }
      const start = toPoint(step?.startLocation || step?.start_location);
      const instruction = stripHtml(step?.instructions || step?.instruction);
      const maneuver = String(step?.maneuver || "").trim();
      steps.push({
        name: roadNameFromInstruction(instruction),
        distanceMeters: Number(step?.distanceMeters) || 0,
        durationSeconds: Math.round((Number(step?.durationMillis) || Number(step?.staticDurationMillis) || 0) / 1000),
        type: maneuver || "continue",
        modifier: maneuver,
        instruction,
        latitude: start?.latitude ?? null,
        longitude: start?.longitude ?? null
      });
    });
  });

  if (coordinates.length < 2) {
    return { ok: false, coordinates: [], steps: [], provider: "google", status: "EMPTY" };
  }

  return {
    ok: true,
    coordinates,
    steps,
    distanceMeters: Number(route?.distanceMeters) || 0,
    durationSeconds: Math.round((Number(route?.durationMillis) || 0) / 1000),
    provider: "google"
  };
}

async function computeGoogleRoute(points, travelMode) {
  const maps = await loadGoogleMaps();
  if (!maps?.importLibrary) {
    return { ok: false, coordinates: [], steps: [], provider: "google", status: "UNAVAILABLE" };
  }

  const { Route } = await maps.importLibrary("routes");
  if (!Route?.computeRoutes) {
    return { ok: false, coordinates: [], steps: [], provider: "google", status: "UNAVAILABLE" };
  }

  const response = await withTimeout(
    Route.computeRoutes({
      origin: { lat: Number(points.fromLat), lng: Number(points.fromLng) },
      destination: { lat: Number(points.toLat), lng: Number(points.toLng) },
      travelMode,
      polylineQuality: "HIGH_QUALITY",
      fields: ["path", "legs", "distanceMeters", "durationMillis"]
    }),
    8000,
    null
  );

  if (!response) {
    return { ok: false, coordinates: [], steps: [], provider: "google", status: "TIMEOUT" };
  }

  const route = Array.isArray(response.routes) ? response.routes[0] : null;
  if (!route) {
    return { ok: false, coordinates: [], steps: [], provider: "google", status: "ZERO_RESULTS" };
  }
  return mapGoogleRoute(route);
}

async function fetchGoogleRoadRoute(points) {
  try {
    const twoWheeler = await computeGoogleRoute(points, "TWO_WHEELER");
    if (twoWheeler.ok) return twoWheeler;
    if (twoWheeler.status === "TIMEOUT" || twoWheeler.status === "UNAVAILABLE") return twoWheeler;
    return computeGoogleRoute(points, "DRIVING");
  } catch (error) {
    const message = String(error?.message || error || "");
    const denied = /denied|not authorized|permission|legacy|billing|api key/i.test(message);
    return {
      ok: false,
      coordinates: [],
      steps: [],
      provider: "google",
      status: denied ? "REQUEST_DENIED" : "ERROR"
    };
  }
}

async function fetchOsrmRoadRoute({ fromLat, fromLng, toLat, toLng }) {
  const query = new URLSearchParams({
    fromLat: String(fromLat),
    fromLng: String(fromLng),
    toLat: String(toLat),
    toLng: String(toLng)
  });

  try {
    const response = await fetch(`/api/maps/directions?${query.toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !Array.isArray(data.coordinates)) {
      return { ok: false, coordinates: [], steps: [], provider: "osrm" };
    }
    return {
      ok: true,
      coordinates: data.coordinates,
      steps: Array.isArray(data.steps) ? data.steps : [],
      distanceMeters: Number(data.distanceMeters) || 0,
      durationSeconds: Number(data.durationSeconds) || 0,
      provider: "osrm"
    };
  } catch {
    return { ok: false, coordinates: [], steps: [], provider: "osrm" };
  }
}

async function fetchRoadRoute(points) {
  if (!googleRoutesUnavailable) {
    const googleRoute = await fetchGoogleRoadRoute(points);
    if (googleRoute.ok) return googleRoute;
    const status = String(googleRoute.status || "");
    if (status === "REQUEST_DENIED" || status === "UNAVAILABLE") {
      googleRoutesUnavailable = true;
    }
  }
  return fetchOsrmRoadRoute(points);
}

export { fetchRoadRoute };
