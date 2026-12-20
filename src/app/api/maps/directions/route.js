import { NextResponse } from "next/server";

function toCoord(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapStep(step) {
  const maneuver = step?.maneuver && typeof step.maneuver === "object" ? step.maneuver : {};
  const location = Array.isArray(maneuver.location) ? maneuver.location : [];
  const longitude = toCoord(location[0]);
  const latitude = toCoord(location[1]);
  return {
    name: String(step?.name || "").trim(),
    distanceMeters: Number(step?.distance) || 0,
    durationSeconds: Number(step?.duration) || 0,
    type: String(maneuver.type || "").trim(),
    modifier: String(maneuver.modifier || "").trim(),
    instruction: String(maneuver.instruction || "").trim(),
    latitude,
    longitude
  };
}

async function GET(request) {
  const params = request.nextUrl.searchParams;
  const fromLat = toCoord(params.get("fromLat"));
  const fromLng = toCoord(params.get("fromLng"));
  const toLat = toCoord(params.get("toLat"));
  const toLng = toCoord(params.get("toLng"));

  if (
    fromLat == null ||
    fromLng == null ||
    toLat == null ||
    toLng == null
  ) {
    return NextResponse.json(
      { success: false, message: "fromLat, fromLng, toLat, and toLng are required." },
      { status: 400 }
    );
  }

  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${fromLng},${fromLat};${toLng},${toLat}` +
    `?overview=full&geometries=geojson&steps=true`;

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    const data = await response.json().catch(() => null);
    const route = Array.isArray(data?.routes) ? data.routes[0] : null;
    const rawCoords = Array.isArray(route?.geometry?.coordinates)
      ? route.geometry.coordinates
      : [];
    const coordinates = rawCoords
      .map((pair) => {
        const longitude = toCoord(pair?.[0]);
        const latitude = toCoord(pair?.[1]);
        if (latitude == null || longitude == null) return null;
        return { latitude, longitude };
      })
      .filter(Boolean);

    if (!response.ok || coordinates.length < 2) {
      return NextResponse.json(
        { success: false, message: "Road route unavailable." },
        { status: 502 }
      );
    }

    const steps = (Array.isArray(route?.legs) ? route.legs : [])
      .flatMap((leg) => (Array.isArray(leg?.steps) ? leg.steps : []))
      .map(mapStep);

    return NextResponse.json({
      success: true,
      coordinates,
      steps,
      distanceMeters: Number(route?.distance) || 0,
      durationSeconds: Number(route?.duration) || 0
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Could not load road directions." },
      { status: 502 }
    );
  }
}

export { GET };
