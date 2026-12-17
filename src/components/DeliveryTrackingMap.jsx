'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Expand, LocateFixed, Minimize2, Route } from 'lucide-react';
import { loadLeaflet } from '@/shared/lib/loadLeaflet';
import { formatEtaLabel } from '@/shared/lib/deliveryTrackingApi';

const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/** Street-level follow zoom (Google Maps navigation feel). OSM max = 19. */
const RIDER_FOLLOW_ZOOM = 18;

/** Soft illustrated dummy avatars (no network). */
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

function toLatLng(point) {
  if (!point) return null;
  const lat = Number(point.latitude);
  const lng = Number(point.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lat, lng];
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

/** Circular photo pin (customer / store) with hover-friendly shadow. */
function buildPhotoIcon(L, { imageUrl, fallbackUrl, ring = '#fff', size = 42 }) {
  const src = escapeHtml(resolvePhotoUrl(imageUrl, fallbackUrl));
  const fallback = escapeHtml(fallbackUrl);
  return L.divIcon({
    className: 'delivery-track-pin',
    html: `<div style="display:flex;flex-direction:column;align-items:center;filter:drop-shadow(0 8px 14px rgba(0,0,0,.28));">
      <div style="width:${size}px;height:${size}px;border-radius:9999px;overflow:hidden;border:3px solid ${ring};background:#fff;">
        <img src="${src}" alt="" referrerpolicy="no-referrer"
          style="width:100%;height:100%;object-fit:cover;display:block;"
          onerror="this.onerror=null;this.src='${fallback}';" />
      </div>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
}

/**
 * Professional delivery-bike map pin:
 * teardrop pin + detailed scooter, optional rider photo badge.
 */
function buildBikeIcon(L, { pulse = false, heading = null, photoUrl = '', gender = 'male' } = {}) {
  const rotation =
    Number.isFinite(Number(heading)) && Number(heading) >= 0
      ? `transform:rotate(${Number(heading)}deg);`
      : '';
  const pulseHtml = pulse
    ? `<span style="position:absolute;left:50%;top:50%;width:56px;height:56px;margin-left:-28px;margin-top:-28px;border-radius:9999px;background:#F47B20;opacity:.28;animation:delivery-track-ping 1.4s cubic-bezier(0,0,.2,1) infinite;"></span>`
    : '';

  const avatar = escapeHtml(resolvePhotoUrl(photoUrl, dummyPersonAvatar(gender)));
  const fallback = escapeHtml(dummyPersonAvatar(gender));

  const scooterSvg = `
    <svg width="28" height="28" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="12" cy="34" r="6" fill="#1F2937" stroke="#fff" stroke-width="2"/>
      <circle cx="36" cy="34" r="6" fill="#1F2937" stroke="#fff" stroke-width="2"/>
      <circle cx="12" cy="34" r="2.2" fill="#9CA3AF"/>
      <circle cx="36" cy="34" r="2.2" fill="#9CA3AF"/>
      <path d="M18 34h10.5c1.2 0 2.2-.7 2.7-1.8L34 24h4.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M22 24h8l2.2 6.2" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M26 16v8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M22.5 16h8.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
      <rect x="17" y="18" width="8" height="6" rx="1.5" fill="#FFEDD5" stroke="#fff" stroke-width="1.2"/>
      <path d="M38.5 24l3 4.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`;

  return L.divIcon({
    className: 'delivery-track-pin',
    html: `<div style="position:relative;width:56px;height:64px;display:flex;align-items:flex-start;justify-content:center;filter:drop-shadow(0 10px 18px rgba(232,106,23,.42));">
      ${pulseHtml}
      <div style="position:relative;${rotation}">
        <div style="width:52px;height:52px;border-radius:18px 18px 18px 6px;background:linear-gradient(145deg,#FF9A45 0%,#E86A17 55%,#D4550F 100%);border:3px solid #fff;display:flex;align-items:center;justify-content:center;transform:rotate(-45deg);">
          <div style="transform:rotate(45deg);display:flex;align-items:center;justify-content:center;">
            ${scooterSvg}
          </div>
        </div>
        <div style="position:absolute;right:-4px;top:-4px;width:22px;height:22px;border-radius:9999px;overflow:hidden;border:2px solid #fff;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.25);">
          <img src="${avatar}" alt="" referrerpolicy="no-referrer"
            style="width:100%;height:100%;object-fit:cover;display:block;"
            onerror="this.onerror=null;this.src='${fallback}';" />
        </div>
      </div>
    </div>`,
    iconSize: [56, 64],
    iconAnchor: [28, 54]
  });
}

function ensureMapStyles() {
  if (document.getElementById('delivery-track-ping-style')) return;
  const style = document.createElement('style');
  style.id = 'delivery-track-ping-style';
  style.textContent = `
    @keyframes delivery-track-ping {
      75%, 100% { transform: scale(1.9); opacity: 0; }
    }
    .delivery-track-pin { background: transparent !important; border: none !important; }
    .leaflet-tooltip.delivery-track-tip {
      border: none !important;
      border-radius: 9999px !important;
      padding: 6px 10px !important;
      font: 700 11px/1.2 Outfit, system-ui, sans-serif !important;
      box-shadow: 0 8px 20px rgba(0,0,0,.18) !important;
      background: #111827 !important;
      color: #fff !important;
    }
    .leaflet-tooltip.delivery-track-tip::before { border-top-color: #111827 !important; }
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
    .delivery-map-canvas {
      flex: 1 1 auto;
      width: 100% !important;
      min-height: 0;
    }
    .delivery-map-shell.delivery-map-fs .delivery-map-canvas,
    .delivery-map-shell:fullscreen .delivery-map-canvas,
    .delivery-map-shell:-webkit-full-screen .delivery-map-canvas {
      height: 100% !important;
      flex: 1 1 auto !important;
    }
  `;
  document.head.appendChild(style);
}

function tipOptions(offsetY = -16) {
  return {
    direction: 'top',
    offset: [0, offsetY],
    opacity: 1,
    className: 'delivery-track-tip'
  };
}

/**
 * Live delivery map — OSM + Leaflet.
 */
function DeliveryTrackingMap({
  tracking,
  height = 280,
  className = '',
  followRider = true,
  dark = false,
  riderImage = '',
  customerImage = '',
  branchImage = '',
  customerName = '',
  customerGender = '',
  riderGender = '',
  branchName = ''
}) {
  const shellRef = useRef(null);
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const leafletRef = useRef(null);
  const layersRef = useRef({
    route: null,
    pickup: null,
    destination: null,
    rider: null
  });
  const followRef = useRef(Boolean(followRider));
  const didInitialFitRef = useRef(false);
  const lastRiderKeyRef = useRef('');
  const invalidateTimersRef = useRef([]);

  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [followActive, setFollowActive] = useState(Boolean(followRider));
  const [isFullscreen, setIsFullscreen] = useState(false);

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
  const resolvedRiderGender = resolveGender(
    riderGender || tracking?.riderGender || tracking?.assignedRiderGender
  );

  const resolvedCustomerImage =
    customerImage || tracking?.customerImage || '';
  const resolvedBranchImage =
    branchImage || tracking?.branchImage || tracking?.pickup?.image || '';
  const resolvedRiderImage =
    riderImage ||
    tracking?.assignedRiderImage ||
    tracking?.riderImage ||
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
  }, []);

  const scheduleInvalidate = useCallback((delays = [0, 80, 200, 400]) => {
    invalidateTimersRef.current.forEach((id) => window.clearTimeout(id));
    invalidateTimersRef.current = delays.map((ms) =>
      window.setTimeout(() => {
        const map = mapRef.current;
        if (!map) return;
        map.invalidateSize({ animate: false });
      }, ms)
    );
  }, []);

  const recenterOnRider = useCallback(() => {
    const map = mapRef.current;
    if (!map || !riderLatLng) return;
    setFollow(true);
    map.setView(riderLatLng, RIDER_FOLLOW_ZOOM, { animate: true });
    scheduleInvalidate([60, 180]);
  }, [riderLatLng, setFollow, scheduleInvalidate]);

  const fitFullRoute = useCallback(() => {
    const map = mapRef.current;
    if (!map || !tracking) return;
    const points = [];
    const pickup = toLatLng(tracking.pickup);
    const destination = toLatLng(tracking.destination);
    const rider = toLatLng(tracking.riderLocation);
    (tracking.route?.coordinates || []).forEach((p) => {
      const ll = toLatLng(p);
      if (ll) points.push(ll);
    });
    if (pickup) points.push(pickup);
    if (destination) points.push(destination);
    if (rider) points.push(rider);
    if (points.length < 1) return;
    setFollow(false);
    try {
      if (points.length === 1) map.setView(points[0], 14, { animate: true });
      else map.fitBounds(points, { padding: [48, 48], maxZoom: 15, animate: true });
    } catch {
      // ignore
    }
    scheduleInvalidate([80]);
  }, [tracking, setFollow, scheduleInvalidate]);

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
    void loadLeaflet()
      .then((L) => {
        if (cancelled) return;
        leafletRef.current = L;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setMapError('Could not load map library.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || !leafletRef.current || !containerRef.current || mapRef.current) return;

    ensureMapStyles();

    const L = leafletRef.current;
    const map = L.map(containerRef.current, {
      center: [31.52, 74.35],
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
      maxZoom: 19
    });

    L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19
    }).addTo(map);

    map.on('dragstart', () => setFollow(false));
    map.on('zoomstart', (e) => {
      if (e?.originalEvent) setFollow(false);
    });

    mapRef.current = map;
    scheduleInvalidate([80, 320]);

    return () => {
      invalidateTimersRef.current.forEach((id) => window.clearTimeout(id));
      map.remove();
      mapRef.current = null;
      layersRef.current = { route: null, pickup: null, destination: null, rider: null };
      didInitialFitRef.current = false;
      lastRiderKeyRef.current = '';
    };
  }, [ready, setFollow, scheduleInvalidate]);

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
  }, [isFullscreen, scheduleInvalidate]);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L || !tracking) return;

    const layers = layersRef.current;
    const boundsPoints = [];

    const routeCoords = (tracking.route?.coordinates || [])
      .map((point) => toLatLng(point))
      .filter(Boolean);

    if (layers.route) {
      map.removeLayer(layers.route);
      layers.route = null;
    }
    if (routeCoords.length >= 2) {
      layers.route = L.polyline(routeCoords, {
        color: dark ? '#FF8A4C' : '#E86A17',
        weight: 5,
        opacity: 0.9,
        lineJoin: 'round'
      }).addTo(map);
      routeCoords.forEach((p) => boundsPoints.push(p));
    }

    const pickup = toLatLng(tracking.pickup);
    if (layers.pickup) {
      map.removeLayer(layers.pickup);
      layers.pickup = null;
    }
    if (pickup) {
      layers.pickup = L.marker(pickup, {
        icon: buildPhotoIcon(L, {
          imageUrl: resolvedBranchImage,
          fallbackUrl: DUMMY_STORE_LOGO,
          ring: '#E51B23',
          size: 40
        }),
        zIndexOffset: 200
      })
        .addTo(map)
        .bindTooltip(resolvedBranchName, tipOptions(-18));
      boundsPoints.push(pickup);
    }

    const destination = toLatLng(tracking.destination);
    if (layers.destination) {
      map.removeLayer(layers.destination);
      layers.destination = null;
    }
    if (destination) {
      layers.destination = L.marker(destination, {
        icon: buildPhotoIcon(L, {
          imageUrl: resolvedCustomerImage,
          fallbackUrl: dummyPersonAvatar(resolvedCustomerGender),
          ring: '#2563EB',
          size: 42
        }),
        zIndexOffset: 250
      })
        .addTo(map)
        .bindTooltip(resolvedCustomerName, tipOptions(-18));
      boundsPoints.push(destination);
    }

    const rider = toLatLng(tracking.riderLocation);
    if (layers.rider) {
      map.removeLayer(layers.rider);
      layers.rider = null;
    }
    if (rider) {
      const heading = Number(tracking.riderLocation?.heading);
      layers.rider = L.marker(rider, {
        icon: buildBikeIcon(L, {
          pulse: tracking.active,
          heading: Number.isFinite(heading) ? heading : null,
          photoUrl: resolvedRiderImage,
          gender: resolvedRiderGender
        }),
        zIndexOffset: 500
      })
        .addTo(map)
        .bindTooltip(resolvedRiderName, tipOptions(-22));
      boundsPoints.push(rider);

      const riderKey = `${rider[0].toFixed(5)},${rider[1].toFixed(5)}`;
      if (followRef.current && riderKey !== lastRiderKeyRef.current) {
        lastRiderKeyRef.current = riderKey;
        const zoom = Math.max(map.getZoom(), RIDER_FOLLOW_ZOOM);
        map.setView(rider, zoom, { animate: true });
      }
    }

    if (!didInitialFitRef.current && boundsPoints.length) {
      didInitialFitRef.current = true;
      try {
        if (followRef.current && rider) {
          map.setView(rider, RIDER_FOLLOW_ZOOM, { animate: false });
        } else if (boundsPoints.length === 1) {
          map.setView(boundsPoints[0], 14, { animate: false });
        } else {
          map.fitBounds(boundsPoints, { padding: [40, 40], maxZoom: 15 });
        }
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
    resolvedRiderGender,
    scheduleInvalidate
  ]);

  const controlBtn = dark
    ? 'bg-[#191B20]/95 text-white border-[#32363F] hover:bg-[#FF5A1F] hover:border-[#FF5A1F]'
    : 'bg-white/95 text-[#191919] border-[#E5E7EB] hover:bg-[#FF5A1F] hover:text-white hover:border-[#FF5A1F]';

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
              dark ? 'bg-[#FF5A1F]/20 text-[#FFB08A]' : 'bg-[#FFF4E8] text-[#E86A17]'
            }`}
          >
            ETA {etaLabel}
          </div>
        ) : null}
      </div>

      <div className="absolute right-3 bottom-14 z-[600] flex flex-col gap-2 pointer-events-auto sm:bottom-16">
        <button
          type="button"
          title="Recenter on rider"
          onClick={recenterOnRider}
          disabled={!riderLatLng}
          className={`flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition disabled:opacity-40 cursor-pointer ${controlBtn} ${
            followActive ? 'ring-2 ring-[#FF5A1F]/70' : ''
          }`}
        >
          <LocateFixed className="h-4 w-4" />
        </button>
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

      {!followActive && riderLatLng ? (
        <div className="absolute left-1/2 bottom-14 z-[600] -translate-x-1/2 pointer-events-auto sm:bottom-16">
          <button
            type="button"
            onClick={recenterOnRider}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5A1F] px-3.5 py-2 text-[11px] font-extrabold text-white shadow-lg cursor-pointer"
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
          { bg: '#F47B20', text: 'Rider' },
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
        <div
          ref={containerRef}
          className="delivery-map-canvas"
          style={{
            display: hasCoords ? 'block' : 'none',
            height: '100%',
            width: '100%'
          }}
        />
      )}
    </div>
  );
}

export { DeliveryTrackingMap };
