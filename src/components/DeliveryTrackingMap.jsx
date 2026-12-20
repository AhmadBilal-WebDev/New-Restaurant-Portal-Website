'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Expand, LocateFixed, Minimize2, Navigation, Route } from 'lucide-react';
import { loadGoogleMaps } from '@/shared/lib/loadGoogleMaps';
import { fetchRoadRoute } from '@/shared/lib/roadRouteApi';
import {
  createHtmlOverlay,
  createMap,
  destroyMap,
  escapeHtml,
  fitMapToPoints,
  removeOverlay,
  setOverlayHtml,
  setOverlayPosition,
  toLatLngLiteral,
  triggerMapResize
} from '@/shared/lib/googleMapHelpers';
import { formatEtaLabel } from '@/shared/lib/deliveryTrackingApi';

/** Street-level follow zoom (Google Maps navigation feel). */
const RIDER_FOLLOW_ZOOM = 19;
const LOOKAHEAD_METERS = 78;
const NAV_TILT = 52;
const ROUTE_BLUE = '#1A73E8';
const ROAD_ROUTE_REFRESH_METERS = 70;
const ROAD_SNAP_METERS = 130;
const DESTINATION_SNAP_METERS = 80;

const DUMMY_AVATAR_MALE =
  "data:image/svg+xml," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" fill="none">
  <rect width="80" height="80" fill="#E8F1FF"/>
  <circle cx="40" cy="30" r="14" fill="#5B8DEF"/>
  <path d="M16 68c0-13.255 10.745-24 24-24s24 10.745 24 24" fill="#5B8DEF"/>
  <circle cx="40" cy="28" r="10" fill="#F6D7B0"/>
  <path d="M28 24c2-8 22-8 24 0v4c-3-5-21-5-24 0v-4z" fill="#2F3A4A"/>
</svg>`);

const DUMMY_AVATAR_FEMALE =
  "data:image/svg+xml," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" fill="none">
  <rect width="80" height="80" fill="#FDE8F1"/>
  <circle cx="40" cy="30" r="14" fill="#E85A8C"/>
  <path d="M16 68c0-13.255 10.745-24 24-24s24 10.745 24 24" fill="#E85A8C"/>
  <circle cx="40" cy="28" r="10" fill="#F6D7B0"/>
  <path d="M26 22c3-9 25-9 28 0 1 4-2 8-5 9-3-6-15-6-18 0-3-1-6-5-5-9z" fill="#5A3A2E"/>
</svg>`);

const DUMMY_STORE_LOGO =
  "data:image/svg+xml," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" fill="none">
  <rect width="80" height="80" fill="#FFE8E8"/>
  <path d="M14 34l6-12h40l6 12v6H14v-6z" fill="#E51B23"/>
  <rect x="18" y="40" width="44" height="26" rx="3" fill="#fff" stroke="#E51B23" stroke-width="3"/>
  <rect x="28" y="46" width="12" height="20" rx="1.5" fill="#E51B23"/>
  <rect x="46" y="48" width="10" height="10" rx="1.5" fill="#FFB4B7"/>
  <circle cx="40" cy="28" r="3" fill="#fff"/>
</svg>`);

const BIKE_SVG = `
  <svg width="16" height="16" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="12" cy="34" r="6" fill="#fff" stroke="#1E3A8A" stroke-width="2"/>
    <circle cx="36" cy="34" r="6" fill="#fff" stroke="#1E3A8A" stroke-width="2"/>
    <circle cx="12" cy="34" r="2.2" fill="#1E3A8A"/>
    <circle cx="36" cy="34" r="2.2" fill="#1E3A8A"/>
    <path d="M18 34h10.5c1.2 0 2.2-.7 2.7-1.8L34 24h4.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M22 24h8l2.2 6.2" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M26 16v8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M22.5 16h8.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
    <rect x="17" y="18" width="8" height="6" rx="1.5" fill="#DBEAFE" stroke="#fff" stroke-width="1.2"/>
    <path d="M38.5 24l3 4.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
  </svg>`;

function toLatLng(point) {
  if (!point) return null;
  return toLatLngLiteral(point.latitude, point.longitude);
}

function resolveGender(value) {
  const g = String(value || '')
    .trim()
    .toLowerCase();
  if (!g) return 'male';
  if (
    g.startsWith('f') ||
    g.includes('woman') ||
    g.includes('girl') ||
    g === 'w'
  ) {
    return 'female';
  }
  return 'male';
}

function dummyPersonAvatar(gender) {
  return resolveGender(gender) === 'female' ? DUMMY_AVATAR_FEMALE : DUMMY_AVATAR_MALE;
}

function resolvePhotoUrl(imageUrl, fallbackUrl) {
  const url = String(imageUrl || '').trim();
  return url || fallbackUrl;
}

function toRad(value) {
  return (value * Math.PI) / 180;
}

function toDeg(value) {
  return (value * 180) / Math.PI;
}

function distanceMeters(a, b) {
  if (!a || !b) return Infinity;
  const earth = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearingBetween(from, to) {
  if (!from || !to) return null;
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function offsetLatLng(point, heading, meters) {
  if (!point || !Number.isFinite(heading) || !Number.isFinite(meters)) return point;
  const earth = 6378137;
  const brng = toRad(heading);
  const lat1 = toRad(point.lat);
  const lng1 = toRad(point.lng);
  const ang = meters / earth;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(ang) + Math.cos(lat1) * Math.sin(ang) * Math.cos(brng)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(ang) * Math.cos(lat1),
      Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2)
    );
  return { lat: toDeg(lat2), lng: toDeg(lng2) };
}

function samePoint(a, b, epsilon = 0.00002) {
  if (!a || !b) return false;
  return Math.abs(a.lat - b.lat) <= epsilon && Math.abs(a.lng - b.lng) <= epsilon;
}

function formatNavDistance(meters) {
  const value = Number(meters);
  if (!Number.isFinite(value) || value < 0) return '';
  if (value < 1000) return `${Math.max(10, Math.round(value / 10) * 10)} m`;
  return `${(value / 1000).toFixed(1)} km`;
}

function headingAlongRoute(path, rider) {
  if (!rider || !Array.isArray(path) || path.length < 2) return null;
  let nearest = 0;
  let best = Infinity;
  path.forEach((point, index) => {
    const dist = distanceMeters(point, rider);
    if (dist < best) {
      best = dist;
      nearest = index;
    }
  });
  const lookIndex = Math.min(path.length - 1, nearest + 2);
  const ahead = path[lookIndex];
  if (!ahead || distanceMeters(rider, ahead) < 2) {
    const next = path[Math.min(path.length - 1, nearest + 1)];
    if (!next || distanceMeters(rider, next) < 1.5) return null;
    return bearingBetween(rider, next);
  }
  return bearingBetween(rider, ahead);
}

function turnLabel(modifier, type) {
  const turn = String(modifier || '').toLowerCase().replace(/_/g, ' ');
  const kind = String(type || '').toLowerCase().replace(/_/g, ' ');
  if (kind === 'arrive' || turn.includes('arrive')) return 'Arrive at destination';
  if (kind === 'depart' || turn.includes('depart')) return 'Head toward the destination';
  if (kind.includes('roundabout') || kind.includes('rotary') || turn.includes('roundabout')) {
    return 'Enter the roundabout';
  }
  if (turn.includes('uturn') || turn.includes('u-turn')) return 'Make a U-turn';
  if (turn.includes('sharp-left') || turn.includes('sharp left')) return 'Sharp left';
  if (turn.includes('sharp-right') || turn.includes('sharp right')) return 'Sharp right';
  if (turn.includes('slight-left') || turn.includes('slight left') || turn.includes('keep-left')) {
    return 'Slight left';
  }
  if (turn.includes('slight-right') || turn.includes('slight right') || turn.includes('keep-right')) {
    return 'Slight right';
  }
  if (turn.includes('left')) return 'Turn left';
  if (turn.includes('right')) return 'Turn right';
  return 'Continue straight';
}

function maneuverFromSteps(steps, rider) {
  if (!rider || !Array.isArray(steps) || !steps.length) return null;
  let best = null;
  steps.forEach((step) => {
    const point = toLatLngLiteral(step.latitude, step.longitude);
    if (!point) return;
    const type = String(step.type || '').toLowerCase();
    if (type === 'depart') return;
    const dist = distanceMeters(rider, point);
    if (dist < 12 && type !== 'arrive') return;
    if (!best || dist < best.distanceMeters) {
      const road = String(step.name || '').trim();
      const action = turnLabel(step.modifier, step.type);
      const instruction = String(step.instruction || '').trim();
      best = {
        distanceMeters: dist,
        title: instruction || (road ? `${action} onto ${road}` : action),
        road
      };
    }
  });
  return best;
}

function maneuverFromPath(path, rider, destination) {
  if (!rider || !Array.isArray(path) || path.length < 2) {
    if (rider && destination) {
      return {
        distanceMeters: distanceMeters(rider, destination),
        title: 'Head toward the destination',
        road: ''
      };
    }
    return null;
  }

  let nearest = 0;
  let best = Infinity;
  path.forEach((point, index) => {
    const dist = distanceMeters(point, rider);
    if (dist < best) {
      best = dist;
      nearest = index;
    }
  });

  let traveled = 0;
  let prev = path[nearest];
  let prevBearing = null;
  for (let i = nearest + 1; i < path.length; i += 1) {
    const point = path[i];
    const segment = distanceMeters(prev, point);
    const bearing = bearingBetween(prev, point);
    traveled += segment;
    if (prevBearing != null && Number.isFinite(bearing)) {
      let delta = bearing - prevBearing;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      if (Math.abs(delta) >= 35 && traveled > 18) {
        return {
          distanceMeters: traveled,
          title: delta > 0 ? 'Turn right' : 'Turn left',
          road: ''
        };
      }
    }
    if (Number.isFinite(bearing)) prevBearing = bearing;
    prev = point;
  }

  const remain = destination ? distanceMeters(rider, destination) : traveled;
  return {
    distanceMeters: remain,
    title: remain < 40 ? 'Arrive at destination' : 'Continue straight',
    road: ''
  };
}

function nearestPathDistance(path, point) {
  if (!point || !Array.isArray(path) || !path.length) return Infinity;
  let nearestDist = Infinity;
  path.forEach((item) => {
    const dist = distanceMeters(item, point);
    if (dist < nearestDist) nearestDist = dist;
  });
  return nearestDist;
}

function routeReachesRider(path, rider) {
  return Boolean(rider) && nearestPathDistance(path, rider) <= ROAD_SNAP_METERS;
}

function buildConnectedRoute(routeCoords, rider, destination) {
  const source = (Array.isArray(routeCoords) ? routeCoords : []).filter(Boolean);
  if (source.length < 2) return [];

  let path = source;
  if (rider) {
    let nearest = 0;
    let nearestDist = distanceMeters(path[0], rider);
    for (let i = 1; i < path.length; i += 1) {
      const dist = distanceMeters(path[i], rider);
      if (dist < nearestDist) {
        nearest = i;
        nearestDist = dist;
      }
    }
    path = path.slice(nearest);
    if (path.length && nearestDist > 2 && nearestDist <= ROAD_SNAP_METERS) {
      path = [rider, ...path];
    }
  }

  if (destination && path.length) {
    const endDist = distanceMeters(path[path.length - 1], destination);
    if (endDist > 2 && endDist <= DESTINATION_SNAP_METERS) {
      path = [...path, destination];
    }
  }
  return path;
}

function photoPinHtml({ imageUrl, fallbackUrl, ring = '#fff', size = 42, label = '' }) {
  const src = escapeHtml(resolvePhotoUrl(imageUrl, fallbackUrl));
  const fallback = escapeHtml(fallbackUrl);
  const tooltip = label
    ? `<div class="gmap-pin-tooltip gmap-tip-track">${escapeHtml(label)}</div>`
    : '';
  return `<div style="position:relative;display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 8px 14px rgba(0,0,0,.28));">
      ${tooltip}
      <div style="width:${size}px;height:${size}px;border-radius:9999px;overflow:hidden;border:3px solid ${ring};background:#fff;">
        <img src="${src}" alt="" referrerpolicy="no-referrer"
          style="width:100%;height:100%;object-fit:cover;display:block;"
          onerror="this.onerror=null;this.src='${fallback}';" />
      </div>
    </div>`;
}

function riderPinHtml({
  pulse = false,
  heading = null,
  photoUrl = '',
  label = '',
  navMode = false
} = {}) {
  const photo = String(photoUrl || '').trim();
  const size = 34;
  const pulseHtml = pulse
    ? `<span style="position:absolute;left:50%;top:50%;width:34px;height:34px;margin-left:-17px;margin-top:-17px;border-radius:9999px;background:#1A73E8;opacity:.28;animation:delivery-track-ping 1.4s cubic-bezier(0,0,.2,1) infinite;"></span>`
    : '';
  const tooltip = label
    ? `<div class="gmap-pin-tooltip gmap-tip-track">${escapeHtml(label)}</div>`
    : '';
  const bikeRotation =
    !photo && !navMode && Number.isFinite(Number(heading)) && Number(heading) >= 0
      ? `transform:rotate(${Number(heading)}deg);`
      : '';

  const bikeFace = `<div data-rider-fallback style="display:${photo ? 'none' : 'flex'};width:100%;height:100%;align-items:center;justify-content:center;background:#1A73E8;${bikeRotation}">
        ${BIKE_SVG}
      </div>`;

  const photoFace = photo
    ? `<img src="${escapeHtml(photo)}" alt="" referrerpolicy="no-referrer"
          style="width:100%;height:100%;object-fit:cover;display:block;"
          onerror="this.style.display='none';var fallback=this.parentNode.querySelector('[data-rider-fallback]');if(fallback){fallback.style.display='flex';}" />`
    : '';

  return `<div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 6px 12px rgba(26,115,232,.35));">
      ${tooltip}
      ${pulseHtml}
      <div style="position:relative;width:${size}px;height:${size}px;border-radius:9999px;overflow:hidden;border:2.5px solid #fff;background:#1A73E8;box-shadow:0 0 0 2px rgba(26,115,232,.35);">
        ${photoFace}
        ${bikeFace}
      </div>
    </div>`;
}

function ensureMapStyles() {
  if (document.getElementById('delivery-track-map-style-google')) return;
  const style = document.createElement('style');
  style.id = 'delivery-track-map-style-google';
  style.textContent = `
    @keyframes delivery-track-ping {
      75%, 100% { transform: scale(1.9); opacity: 0; }
    }
    .delivery-map-shell {
      display: flex;
      flex-direction: column;
      position: relative;
      overflow: hidden;
      width: 100%;
      min-height: 0;
    }
    .delivery-map-shell.delivery-map-fs {
      position: fixed !important;
      inset: 0 !important;
      z-index: 9999 !important;
      border-radius: 0 !important;
      width: 100vw !important;
      height: 100vh !important;
      height: 100dvh !important;
      max-height: none !important;
      margin: 0 !important;
    }
    .delivery-map-shell:fullscreen,
    .delivery-map-shell:-webkit-full-screen {
      width: 100% !important;
      height: 100% !important;
      border-radius: 0 !important;
      display: flex !important;
      flex-direction: column !important;
    }
    .delivery-map-stage {
      position: relative;
      flex: 1 1 auto;
      width: 100%;
      min-height: 0;
      overflow: hidden;
    }
    .delivery-map-rotator {
      position: absolute;
      inset: 0;
      transform-origin: 50% 50%;
      transition: transform 280ms ease;
    }
    .delivery-map-rotator.is-nav {
      inset: -42%;
    }
    .delivery-map-canvas {
      width: 100% !important;
      height: 100% !important;
      min-height: 0;
    }
    .delivery-map-shell.delivery-map-fs .delivery-map-stage,
    .delivery-map-shell:fullscreen .delivery-map-stage,
    .delivery-map-shell:-webkit-full-screen .delivery-map-stage {
      height: 100% !important;
      flex: 1 1 auto !important;
    }
  `;
  document.head.appendChild(style);
}

function upsertOverlay(maps, map, current, { position, html, anchor, zIndex, uprightRotation = 0 }) {
  if (current) {
    setOverlayPosition(current, position);
    setOverlayHtml(current, html);
    current.uprightRotation = uprightRotation;
    current.draw?.();
    return current;
  }
  const overlay = createHtmlOverlay(maps, map, { position, html, anchor, zIndex });
  overlay.uprightRotation = uprightRotation;
  overlay.draw?.();
  return overlay;
}

function readMapId() {
  return String(process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || '').trim();
}

function mapUsesNativeHeading(maps, map, mapId = '') {
  try {
    const rendering = map?.getRenderingType?.();
    if (rendering && maps?.RenderingType?.VECTOR) {
      return rendering === maps.RenderingType.VECTOR;
    }
    if (rendering === 'VECTOR') return true;
    return Boolean(mapId || readMapId()) && typeof map?.moveCamera === 'function';
  } catch {
    return Boolean(mapId || readMapId()) && typeof map?.moveCamera === 'function';
  }
}

/**
 * Live delivery map — Google Maps.
 */
function DeliveryTrackingMap({
  tracking,
  height = 280,
  className = '',
  followRider = true,
  dark = false,
  viewer = 'rider',
  riderImage = '',
  customerImage = '',
  branchImage = '',
  customerName = '',
  customerGender = '',
  riderGender = '',
  branchName = ''
}) {
  const isRiderView = viewer !== 'customer';
  const shellRef = useRef(null);
  const rotatorRef = useRef(null);
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const mapsRef = useRef(null);
  const layersRef = useRef({
    route: null,
    pickup: null,
    destination: null,
    rider: null
  });
  const followRef = useRef(Boolean(followRider) && viewer === 'customer');
  const navRef = useRef(false);
  const roadRouteRef = useRef({ coordinates: [], steps: [], origin: null });
  const roadRouteFlightRef = useRef(false);
  const roadRouteSeqRef = useRef(0);
  const latestRouteEndsRef = useRef({ rider: null, destination: null });
  const didInitialFitRef = useRef(false);
  const lastRiderKeyRef = useRef('');
  const prevRiderRef = useRef(null);
  const headingRef = useRef(null);
  const programmaticRef = useRef(false);
  const mapInteractiveRef = useRef(false);
  const nativeHeadingRef = useRef(false);
  const invalidateTimersRef = useRef([]);

  const [ready, setReady] = useState(false);
  const [mapId, setMapId] = useState(() => readMapId());
  const [mapEpoch, setMapEpoch] = useState(0);
  const [mapError, setMapError] = useState('');
  const [followActive, setFollowActive] = useState(Boolean(followRider) && viewer === 'customer');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [navHeading, setNavHeading] = useState(0);
  const [navActive, setNavActive] = useState(false);
  const [roadRoute, setRoadRoute] = useState({ coordinates: [], steps: [] });
  const [maneuver, setManeuver] = useState(null);

  const etaLabel = useMemo(() => formatEtaLabel(tracking), [tracking]);
  const status = String(tracking?.status || '').replace(/_/g, ' ');

  const resolvedRiderName = tracking?.assignedRiderName || 'Rider';
  const resolvedCustomerName =
    customerName ||
    tracking?.customerName ||
    tracking?.destination?.name ||
    tracking?.destination?.label ||
    'Customer';
  const resolvedBranchName =
    branchName ||
    tracking?.branchName ||
    tracking?.pickup?.label ||
    tracking?.pickup?.name ||
    'Restaurant';

  const resolvedCustomerGender = resolveGender(
    customerGender || tracking?.customerGender || tracking?.customer?.gender
  );

  const resolvedCustomerImage =
    customerImage || tracking?.customerImage || '';
  const resolvedBranchImage =
    branchImage || tracking?.branchImage || tracking?.pickup?.image || '';
  const resolvedRiderImage =
    riderImage ||
    tracking?.assignedRiderImage ||
    tracking?.riderImage ||
    tracking?.rider?.profilePitcher ||
    tracking?.rider?.profilePicture ||
    '';

  const riderLatLng = useMemo(
    () => toLatLng(tracking?.riderLocation),
    [tracking?.riderLocation]
  );
  const hasCoords = Boolean(
    riderLatLng ||
      toLatLng(tracking?.destination) ||
      toLatLng(tracking?.pickup) ||
      (tracking?.route?.coordinates || []).length
  );

  const setFollow = useCallback((next) => {
    followRef.current = next;
    setFollowActive(next);
    if (!next) {
      navRef.current = false;
      setNavActive(false);
    }
  }, []);

  const scheduleInvalidate = useCallback((delays = [0, 80, 200, 400]) => {
    invalidateTimersRef.current.forEach((id) => window.clearTimeout(id));
    invalidateTimersRef.current = delays.map((ms) =>
      window.setTimeout(() => {
        triggerMapResize(mapsRef.current, mapRef.current);
      }, ms)
    );
  }, []);

  const withProgrammaticMove = useCallback((fn) => {
    programmaticRef.current = true;
    try {
      fn();
    } finally {
      window.setTimeout(() => {
        programmaticRef.current = false;
      }, 1200);
    }
  }, []);

  const applyOverlayUpright = useCallback((rotation) => {
    const layers = layersRef.current;
    ['pickup', 'destination', 'rider'].forEach((key) => {
      const overlay = layers[key];
      if (!overlay) return;
      overlay.uprightRotation = rotation;
      overlay.draw?.();
    });
  }, []);

  const applyCssHeading = useCallback(
    (heading, enabled) => {
      const rotator = rotatorRef.current;
      const nextHeading = enabled && Number.isFinite(heading) ? heading : 0;
      setNavHeading(nextHeading);
      if (rotator) {
        rotator.classList.toggle('is-nav', Boolean(enabled && nextHeading));
      }
      applyOverlayUpright(enabled && nextHeading ? nextHeading : 0);
      scheduleInvalidate([40, 160, 320]);
    },
    [applyOverlayUpright, scheduleInvalidate]
  );

  const resetMapOrientation = useCallback(() => {
    const map = mapRef.current;
    nativeHeadingRef.current = mapUsesNativeHeading(mapsRef.current, map, mapId);
    if (map && nativeHeadingRef.current) {
      try {
        if (typeof map.moveCamera === 'function') {
          map.moveCamera({ heading: 0, tilt: 0 });
        } else {
          map.setHeading?.(0);
          map.setTilt?.(0);
        }
      } catch {
        /* ignore */
      }
    }
    applyCssHeading(0, false);
  }, [applyCssHeading]);

  const resolveHeading = useCallback((point) => {
    const gpsHeading = Number(tracking?.riderLocation?.heading);
    const speed = Number(tracking?.riderLocation?.speed);
    const prev = prevRiderRef.current;
    if (Number.isFinite(gpsHeading) && gpsHeading >= 0 && gpsHeading <= 360) {
      if (!(gpsHeading === 0 && Number.isFinite(speed) && speed < 0.6 && prev)) {
        headingRef.current = gpsHeading;
        return gpsHeading;
      }
    }
    if (prev && point && distanceMeters(prev, point) > 3.5) {
      const bearing = bearingBetween(prev, point);
      if (Number.isFinite(bearing)) {
        headingRef.current = bearing;
        return bearing;
      }
    }
    const roadPath = (roadRouteRef.current.coordinates || [])
      .map((item) => toLatLng(item))
      .filter(Boolean);
    const routePath = roadPath.length >= 2
      ? roadPath
      : (tracking?.route?.coordinates || []).map((item) => toLatLng(item)).filter(Boolean);
    const alongRoad = headingAlongRoute(routePath, point);
    if (Number.isFinite(alongRoad)) {
      headingRef.current = alongRoad;
      return alongRoad;
    }
    const destination = toLatLng(tracking?.destination);
    if (point && destination && distanceMeters(point, destination) > 8) {
      const towardDropoff = bearingBetween(point, destination);
      if (Number.isFinite(towardDropoff)) {
        headingRef.current = towardDropoff;
        return towardDropoff;
      }
    }
    return headingRef.current;
  }, [
    tracking?.riderLocation?.heading,
    tracking?.riderLocation?.speed,
    tracking?.route?.coordinates,
    tracking?.destination
  ]);

  const applyNavCamera = useCallback(
    (point, heading) => {
      const map = mapRef.current;
      if (!map || !point) return;
      const useNav = isRiderView && navRef.current && Number.isFinite(heading);
      const target = useNav ? offsetLatLng(point, heading, LOOKAHEAD_METERS) : point;
      const zoom = useNav
        ? RIDER_FOLLOW_ZOOM
        : Math.max(map.getZoom() || RIDER_FOLLOW_ZOOM, RIDER_FOLLOW_ZOOM);
      nativeHeadingRef.current = mapUsesNativeHeading(mapsRef.current, map, mapId);

      withProgrammaticMove(() => {
        if (useNav && nativeHeadingRef.current && typeof map.moveCamera === 'function') {
          map.moveCamera({
            center: target,
            zoom,
            heading,
            tilt: NAV_TILT
          });
          applyCssHeading(0, false);
          return;
        }
        map.setCenter(target);
        map.setZoom(zoom);
        if (useNav) {
          applyCssHeading(heading, true);
        } else {
          applyCssHeading(0, false);
        }
      });
    },
    [applyCssHeading, isRiderView, withProgrammaticMove]
  );

  const startNavigation = useCallback(() => {
    const map = mapRef.current;
    if (!map || !riderLatLng) return;
    followRef.current = true;
    setFollowActive(true);
    navRef.current = isRiderView;
    setNavActive(isRiderView);
    const heading = resolveHeading(riderLatLng);
    applyNavCamera(riderLatLng, heading);
    scheduleInvalidate([60, 180, 360]);
  }, [riderLatLng, isRiderView, resolveHeading, applyNavCamera, scheduleInvalidate]);

  const recenterOnRider = useCallback(() => {
    startNavigation();
  }, [startNavigation]);

  const fitFullRoute = useCallback(() => {
    const map = mapRef.current;
    const maps = mapsRef.current;
    if (!map || !maps || !tracking) return;
    const points = [];
    const pickup = toLatLng(tracking.pickup);
    const destination = toLatLng(tracking.destination);
    const rider = toLatLng(tracking.riderLocation);
    const routeSource = roadRoute.coordinates.length >= 2
      ? roadRoute.coordinates
      : tracking.route?.coordinates || [];
    routeSource.forEach((p) => {
      const ll = toLatLng(p);
      if (ll) points.push(ll);
    });
    if (pickup) points.push(pickup);
    if (destination) points.push(destination);
    if (rider) points.push(rider);
    if (points.length < 1) return;
    setFollow(false);
    navRef.current = false;
    setNavActive(false);
    resetMapOrientation();
    try {
      withProgrammaticMove(() => {
        if (points.length === 1) {
          map.setCenter(points[0]);
          map.setZoom(14);
        } else {
          fitMapToPoints(maps, map, points, 48);
          const zoom = map.getZoom();
          if (Number.isFinite(zoom) && zoom > 15) map.setZoom(15);
        }
      });
    } catch {
      // ignore
    }
    scheduleInvalidate([80]);
  }, [tracking, roadRoute.coordinates, setFollow, resetMapOrientation, scheduleInvalidate, withProgrammaticMove]);

  const toggleFullscreen = useCallback(async () => {
    const el = shellRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen?.();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen?.();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
    scheduleInvalidate([50, 150, 350, 600]);
  }, [scheduleInvalidate]);

  useEffect(() => {
    const onFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      scheduleInvalidate([50, 150, 350, 600]);
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
    };
  }, [scheduleInvalidate]);

  useEffect(() => {
    let cancelled = false;
    void loadGoogleMaps()
      .then(async (maps) => {
        if (cancelled) return;
        mapsRef.current = maps;
        if (!readMapId()) {
          try {
            const response = await fetch('/api/maps/config', { cache: 'no-store' });
            const data = await response.json().catch(() => null);
            const nextId = String(data?.mapId || '').trim();
            if (!cancelled && nextId) setMapId(nextId);
          } catch {
            /* ignore */
          }
        }
        if (!cancelled) setReady(true);
      })
      .catch((error) => {
        if (!cancelled) setMapError(error?.message || 'Could not load Google Maps.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || !mapsRef.current || !containerRef.current || mapRef.current) return;

    ensureMapStyles();

    const maps = mapsRef.current;
    const container = containerRef.current;
    const layers = layersRef.current;
    const map = createMap(maps, container, {
      center: { lat: 31.52, lng: 74.35 },
      zoom: 12,
      dark,
      mapTypeControl: true,
      mapId: mapId || readMapId()
    });

    mapInteractiveRef.current = false;
    map.addListener('dragstart', () => {
      setFollow(false);
      resetMapOrientation();
    });
    map.addListener('zoom_changed', () => {
      if (mapInteractiveRef.current && !programmaticRef.current) {
        setFollow(false);
        resetMapOrientation();
      }
    });
    maps.event.addListenerOnce(map, 'idle', () => {
      mapInteractiveRef.current = true;
      nativeHeadingRef.current = mapUsesNativeHeading(maps, map, mapId || readMapId());
      if (nativeHeadingRef.current && typeof map.moveCamera === 'function') {
        try {
          const before = Number(map.getHeading?.() || 0);
          map.moveCamera({ heading: 18, tilt: 0 });
          const after = Number(map.getHeading?.() || 0);
          map.moveCamera({ heading: before, tilt: 0 });
          nativeHeadingRef.current = Math.abs(after - 18) < 2 || Math.abs(after - before) > 1;
        } catch {
          nativeHeadingRef.current = false;
        }
      }
    });

    mapRef.current = map;
    setMapEpoch((value) => value + 1);
    scheduleInvalidate([80, 320]);

    return () => {
      invalidateTimersRef.current.forEach((id) => window.clearTimeout(id));
      layers.pickup = removeOverlay(layers.pickup);
      layers.destination = removeOverlay(layers.destination);
      layers.rider = removeOverlay(layers.rider);
      if (layers.route) {
        layers.route.setMap(null);
        layers.route = null;
      }
      destroyMap(maps, map, container);
      mapRef.current = null;
      didInitialFitRef.current = false;
      lastRiderKeyRef.current = '';
      prevRiderRef.current = null;
    };
  }, [ready, dark, mapId, setFollow, scheduleInvalidate, resetMapOrientation]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      scheduleInvalidate([0, 80]);
    });
    ro.observe(shell);
    return () => ro.disconnect();
  }, [ready, scheduleInvalidate]);

  useEffect(() => {
    scheduleInvalidate([50, 200, 450]);
  }, [isFullscreen, hasCoords, scheduleInvalidate]);

  useEffect(() => {
    latestRouteEndsRef.current = {
      rider: toLatLng(tracking?.riderLocation),
      destination: toLatLng(tracking?.destination)
    };
  }, [tracking?.riderLocation, tracking?.destination]);

  useEffect(() => {
    roadRouteSeqRef.current += 1;
    roadRouteFlightRef.current = false;
    roadRouteRef.current = { coordinates: [], steps: [], origin: null };
    setRoadRoute({ coordinates: [], steps: [] });
    return () => {
      roadRouteSeqRef.current += 1;
      roadRouteFlightRef.current = false;
    };
  }, [tracking?.orderId]);

  useEffect(() => {
    const rider = toLatLng(tracking?.riderLocation);
    const destination = toLatLng(tracking?.destination);
    if (!ready || !rider || !destination) return undefined;

    const currentPath = (roadRouteRef.current.coordinates || [])
      .map((point) => toLatLng(point))
      .filter(Boolean);
    const lastOrigin = roadRouteRef.current.origin;
    const originFresh =
      lastOrigin && distanceMeters(lastOrigin, rider) < ROAD_ROUTE_REFRESH_METERS;
    const routeNearRider = routeReachesRider(currentPath, rider);
    if (originFresh && routeNearRider) return undefined;
    if (roadRouteFlightRef.current) return undefined;

    const requestId = roadRouteSeqRef.current + 1;
    roadRouteSeqRef.current = requestId;
    roadRouteFlightRef.current = true;

    const requestRoute = (from, to) => {
      void fetchRoadRoute({
        fromLat: from.lat,
        fromLng: from.lng,
        toLat: to.lat,
        toLng: to.lng
      }).then((result) => {
        if (requestId !== roadRouteSeqRef.current) return;
        roadRouteFlightRef.current = false;
        if (!result.ok) {
          window.setTimeout(() => {
            if (requestId !== roadRouteSeqRef.current || roadRouteFlightRef.current) return;
            const latest = latestRouteEndsRef.current;
            if (!latest.rider || !latest.destination) return;
            roadRouteFlightRef.current = true;
            const retryId = roadRouteSeqRef.current + 1;
            roadRouteSeqRef.current = retryId;
            void fetchRoadRoute({
              fromLat: latest.rider.lat,
              fromLng: latest.rider.lng,
              toLat: latest.destination.lat,
              toLng: latest.destination.lng
            }).then((retry) => {
              if (retryId !== roadRouteSeqRef.current) return;
              roadRouteFlightRef.current = false;
              if (!retry.ok) return;
              roadRouteRef.current = {
                coordinates: retry.coordinates,
                steps: retry.steps,
                origin: latest.rider
              };
              setRoadRoute({
                coordinates: retry.coordinates,
                steps: retry.steps
              });
            });
          }, 1800);
          return;
        }

        const next = {
          coordinates: result.coordinates,
          steps: result.steps,
          origin: from
        };
        roadRouteRef.current = next;
        setRoadRoute({ coordinates: result.coordinates, steps: result.steps });

        const latest = latestRouteEndsRef.current;
        if (
          latest.rider &&
          latest.destination &&
          (distanceMeters(from, latest.rider) >= ROAD_ROUTE_REFRESH_METERS ||
            distanceMeters(to, latest.destination) > 25)
        ) {
          roadRouteFlightRef.current = true;
          const followUpId = roadRouteSeqRef.current + 1;
          roadRouteSeqRef.current = followUpId;
          void fetchRoadRoute({
            fromLat: latest.rider.lat,
            fromLng: latest.rider.lng,
            toLat: latest.destination.lat,
            toLng: latest.destination.lng
          }).then((followUp) => {
            if (followUpId !== roadRouteSeqRef.current) return;
            roadRouteFlightRef.current = false;
            if (!followUp.ok) return;
            roadRouteRef.current = {
              coordinates: followUp.coordinates,
              steps: followUp.steps,
              origin: latest.rider
            };
            setRoadRoute({
              coordinates: followUp.coordinates,
              steps: followUp.steps
            });
          });
        }
      });
    };

    requestRoute(rider, destination);
    return undefined;
  }, [
    tracking?.riderLocation?.latitude,
    tracking?.riderLocation?.longitude,
    tracking?.destination?.latitude,
    tracking?.destination?.longitude,
    tracking?.orderId,
    mapEpoch,
    ready
  ]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsRef.current;
    if (!map || !maps || !tracking) return;

    const layers = layersRef.current;
    const boundsPoints = [];
    const destination = toLatLng(tracking.destination);
    const rider = toLatLng(tracking.riderLocation);
    const upright = !nativeHeadingRef.current && navRef.current ? navHeading : 0;

    const liveRoute = (roadRoute.coordinates || [])
      .map((point) => toLatLng(point))
      .filter(Boolean);
    const backendRoute = (tracking.route?.coordinates || [])
      .map((point) => toLatLng(point))
      .filter(Boolean);
    const sourceRoute =
      liveRoute.length >= 2
        ? liveRoute
        : routeReachesRider(backendRoute, rider)
          ? backendRoute
          : [];
    const routeCoords = buildConnectedRoute(sourceRoute, rider, destination);

    if (layers.route) {
      layers.route.setMap(null);
      layers.route = null;
    }
    if (routeCoords.length >= 2) {
      layers.route = new maps.Polyline({
        map,
        path: routeCoords,
        strokeColor: ROUTE_BLUE,
        strokeWeight: 5,
        strokeOpacity: 0.95,
        geodesic: false
      });
      routeCoords.forEach((p) => boundsPoints.push(p));
    }

    const pickup = toLatLng(tracking.pickup);
    if (!pickup) {
      layers.pickup = removeOverlay(layers.pickup);
    } else {
      layers.pickup = upsertOverlay(maps, map, layers.pickup, {
        position: pickup,
        html: photoPinHtml({
          imageUrl: resolvedBranchImage,
          fallbackUrl: DUMMY_STORE_LOGO,
          ring: '#E51B23',
          size: 40,
          label: resolvedBranchName
        }),
        anchor: 'center',
        zIndex: 200,
        uprightRotation: upright
      });
      boundsPoints.push(pickup);
    }

    if (!destination) {
      layers.destination = removeOverlay(layers.destination);
    } else {
      layers.destination = upsertOverlay(maps, map, layers.destination, {
        position: destination,
        html: photoPinHtml({
          imageUrl: resolvedCustomerImage,
          fallbackUrl: dummyPersonAvatar(resolvedCustomerGender),
          ring: '#2563EB',
          size: 42,
          label: resolvedCustomerName
        }),
        anchor: 'center',
        zIndex: 250,
        uprightRotation: upright
      });
      boundsPoints.push(destination);
    }

    if (!rider) {
      layers.rider = removeOverlay(layers.rider);
      setManeuver(null);
    } else {
      const heading = resolveHeading(rider);
      layers.rider = upsertOverlay(maps, map, layers.rider, {
        position: rider,
        html: riderPinHtml({
          pulse: tracking.active,
          heading: Number.isFinite(heading) ? heading : null,
          photoUrl: resolvedRiderImage,
          label: resolvedRiderName,
          navMode: isRiderView && navRef.current
        }),
        anchor: 'center',
        zIndex: 500,
        uprightRotation: upright
      });
      boundsPoints.push(rider);

      const riderKey = `${rider.lat.toFixed(5)},${rider.lng.toFixed(5)},${Number(heading || 0).toFixed(0)}`;
      if (followRef.current && riderKey !== lastRiderKeyRef.current) {
        lastRiderKeyRef.current = riderKey;
        if (isRiderView && navRef.current) {
          applyNavCamera(rider, heading);
        } else {
          withProgrammaticMove(() => {
            map.setCenter(rider);
            map.setZoom(Math.max(map.getZoom() || RIDER_FOLLOW_ZOOM, RIDER_FOLLOW_ZOOM));
          });
        }
      }
      prevRiderRef.current = rider;
      const nextManeuver =
        maneuverFromSteps(roadRoute.steps, rider) ||
        maneuverFromPath(routeCoords, rider, destination);
      setManeuver(nextManeuver);
    }

    if (!didInitialFitRef.current && boundsPoints.length) {
      didInitialFitRef.current = true;
      try {
        withProgrammaticMove(() => {
          if (followRef.current && rider && !isRiderView) {
            map.setCenter(rider);
            map.setZoom(RIDER_FOLLOW_ZOOM);
          } else if (boundsPoints.length === 1) {
            map.setCenter(boundsPoints[0]);
            map.setZoom(14);
          } else {
            fitMapToPoints(maps, map, boundsPoints, 40);
            const zoom = map.getZoom();
            if (Number.isFinite(zoom) && zoom > 15) map.setZoom(15);
          }
        });
      } catch {
        // ignore
      }
    }

    scheduleInvalidate([60]);
  }, [
    tracking,
    dark,
    resolvedRiderName,
    resolvedCustomerName,
    resolvedBranchName,
    resolvedCustomerImage,
    resolvedBranchImage,
    resolvedRiderImage,
    resolvedCustomerGender,
    isRiderView,
    navHeading,
    roadRoute,
    resolveHeading,
    applyNavCamera,
    scheduleInvalidate,
    withProgrammaticMove,
    mapEpoch
  ]);

  const controlBtn = dark
    ? 'bg-[#191B20]/95 text-white border-[#32363F] hover:bg-[#1A73E8] hover:border-[#1A73E8]'
    : 'bg-white/95 text-[#191919] border-[#E5E7EB] hover:bg-[#1A73E8] hover:text-white hover:border-[#1A73E8]';

  const shellStyle = isFullscreen
    ? undefined
    : {
        height: typeof height === 'number' ? `${height}px` : height
      };

  return (
    <div
      ref={shellRef}
      className={`delivery-map-shell rounded-2xl border ${
        dark ? 'border-[#292D35] bg-[#14161B]' : 'border-[#E8E8E8] bg-[#EEF3F0]'
      } ${isFullscreen ? 'delivery-map-fs' : ''} ${className}`}
      style={shellStyle}
    >
      <div className="absolute inset-x-0 top-0 z-[500] flex items-start justify-between gap-2 p-3 pointer-events-none">
        <div className="flex flex-col items-start gap-2">
          <div
            className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold shadow ${
              dark ? 'bg-[#191B20]/95 text-white' : 'bg-white/95 text-[#191919]'
            }`}
          >
            {tracking?.active ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                Live · {status || 'tracking'}
              </span>
            ) : (
              <span className="capitalize">{status || 'Map'}</span>
            )}
          </div>
          {etaLabel ? (
            <div
              className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold shadow ${
                dark ? 'bg-[#1A73E8]/20 text-[#93C5FD]' : 'bg-[#E8F1FE] text-[#1A73E8]'
              }`}
            >
              ETA {etaLabel}
            </div>
          ) : null}
          {isRiderView && navActive && maneuver ? (
            <div
              className={`max-w-[240px] rounded-2xl px-3 py-2 shadow-lg ${
                dark ? 'bg-[#0F172A]/95 text-white' : 'bg-[#0F172A]/95 text-white'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wide text-[#93C5FD]">
                {formatNavDistance(maneuver.distanceMeters) || 'Next'}
              </div>
              <div className="text-[12px] font-extrabold leading-snug">{maneuver.title}</div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="absolute right-3 bottom-14 z-[600] flex flex-col gap-2 pointer-events-auto sm:bottom-16">
        {isRiderView ? (
          <button
            type="button"
            title="Recenter on rider"
            onClick={recenterOnRider}
            disabled={!riderLatLng}
            className={`flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition disabled:opacity-40 cursor-pointer ${controlBtn} ${
              followActive ? 'ring-2 ring-[#1A73E8]/70' : ''
            }`}
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        ) : null}
        <button
          type="button"
          title="Show full route"
          onClick={fitFullRoute}
          className={`flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition cursor-pointer ${controlBtn}`}
        >
          <Route className="h-4 w-4" />
        </button>
        <button
          type="button"
          title={isFullscreen ? 'Exit full screen' : 'Full screen'}
          onClick={() => void toggleFullscreen()}
          className={`flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition cursor-pointer ${controlBtn}`}
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Expand className="h-4 w-4" />
          )}
        </button>
      </div>

      {isRiderView && riderLatLng && !navActive ? (
        <div className="absolute left-1/2 bottom-14 z-[600] -translate-x-1/2 pointer-events-auto sm:bottom-16">
          <button
            type="button"
            onClick={startNavigation}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1A73E8] px-4 py-2.5 text-[12px] font-extrabold text-white shadow-lg cursor-pointer"
          >
            <Navigation className="h-3.5 w-3.5" />
            Start
          </button>
        </div>
      ) : null}

      {isRiderView && riderLatLng && navActive && !followActive ? (
        <div className="absolute left-1/2 bottom-14 z-[600] -translate-x-1/2 pointer-events-auto sm:bottom-16">
          <button
            type="button"
            onClick={recenterOnRider}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1A73E8] px-3.5 py-2 text-[11px] font-extrabold text-white shadow-lg cursor-pointer"
          >
            <LocateFixed className="h-3.5 w-3.5" />
            Recenter on rider
          </button>
        </div>
      ) : null}

      <div
        className={`absolute inset-x-0 bottom-0 z-[500] flex flex-wrap items-center gap-2 p-2.5 pointer-events-none ${
          dark
            ? 'bg-gradient-to-t from-[#14161B]/95 to-transparent'
            : 'bg-gradient-to-t from-white/95 to-transparent'
        }`}
      >
        {[
          { bg: '#E51B23', text: 'Store' },
          { bg: '#1A73E8', text: 'Rider' },
          { bg: '#2563EB', text: 'Customer' }
        ].map((item) => (
          <span
            key={item.text}
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-bold shadow-sm ${
              dark ? 'bg-[#191B20]/90 text-neutral-200' : 'bg-white/95 text-[#444]'
            }`}
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: item.bg }}
            />
            {item.text}
          </span>
        ))}
      </div>

      {!hasCoords && !mapError ? (
        <div
          className={`flex flex-1 items-center justify-center px-4 text-center text-sm font-semibold ${
            dark ? 'text-neutral-400' : 'text-[#777]'
          }`}
        >
          Waiting for rider location…
        </div>
      ) : null}

      {mapError ? (
        <div className="flex flex-1 items-center justify-center px-4 text-center text-sm font-semibold text-red-500">
          {mapError}
        </div>
      ) : (
        <div className="delivery-map-stage" style={{ display: hasCoords ? 'block' : 'none' }}>
          <div
            ref={rotatorRef}
            className="delivery-map-rotator"
            style={{ transform: navHeading ? `rotate(${-navHeading}deg)` : 'rotate(0deg)' }}
          >
            <div
              ref={containerRef}
              className="delivery-map-canvas"
              style={{
                height: '100%',
                width: '100%'
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export { DeliveryTrackingMap };
