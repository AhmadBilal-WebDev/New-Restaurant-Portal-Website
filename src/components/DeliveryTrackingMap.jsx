'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { loadLeaflet } from '@/shared/lib/loadLeaflet';
import { formatEtaLabel } from '@/shared/lib/deliveryTrackingApi';

const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function toLatLng(point) {
  if (!point) return null;
  const lat = Number(point.latitude);
  const lng = Number(point.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lat, lng];
}

function buildDivIcon(L, { bg, label, pulse = false }) {
  return L.divIcon({
    className: 'delivery-track-pin',
    html: `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
      <div style="position:relative;width:34px;height:34px;">
        ${
          pulse
            ? `<span style="position:absolute;inset:0;border-radius:9999px;background:${bg};opacity:.35;animation:delivery-track-ping 1.4s cubic-bezier(0,0,.2,1) infinite;"></span>`
            : ''
        }
        <span style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9999px;background:${bg};color:#fff;font:700 11px/1 Outfit,system-ui,sans-serif;box-shadow:0 8px 18px rgba(0,0,0,.22);border:2px solid #fff;">${label}</span>
      </div>
    </div>`,
    iconSize: [34, 42],
    iconAnchor: [17, 21]
  });
}

/**
 * Free OSM + Leaflet live delivery map.
 * Shows pickup, destination, rider, and OSRM route polyline.
 */
function DeliveryTrackingMap({
  tracking,
  height = 280,
  className = '',
  followRider = true,
  dark = false
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const leafletRef = useRef(null);
  const layersRef = useRef({
    route: null,
    pickup: null,
    destination: null,
    rider: null
  });
  const [ready, setReady] = useState(false);
  const [mapError, setMapError] = useState('');

  const etaLabel = useMemo(() => formatEtaLabel(tracking), [tracking]);
  const status = String(tracking?.status || '').replace(/_/g, ' ');
  const riderName = tracking?.assignedRiderName || 'Rider';
  const hasCoords = Boolean(
    toLatLng(tracking?.riderLocation) ||
      toLatLng(tracking?.destination) ||
      toLatLng(tracking?.pickup) ||
      (tracking?.route?.coordinates || []).length
  );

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

    const L = leafletRef.current;
    const map = L.map(containerRef.current, {
      center: [31.52, 74.35],
      zoom: 12,
      zoomControl: true,
      attributionControl: true
    });

    L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19
    }).addTo(map);

    mapRef.current = map;
    const t1 = window.setTimeout(() => map.invalidateSize(), 80);
    const t2 = window.setTimeout(() => map.invalidateSize(), 320);

    if (!document.getElementById('delivery-track-ping-style')) {
      const style = document.createElement('style');
      style.id = 'delivery-track-ping-style';
      style.textContent = `
        @keyframes delivery-track-ping {
          75%, 100% { transform: scale(1.9); opacity: 0; }
        }
        .delivery-track-pin { background: transparent !important; border: none !important; }
      `;
      document.head.appendChild(style);
    }

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      layersRef.current = { route: null, pickup: null, destination: null, rider: null };
    };
  }, [ready]);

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
        icon: buildDivIcon(L, { bg: '#E51B23', label: 'R' }),
        zIndexOffset: 200
      })
        .addTo(map)
        .bindTooltip(tracking.pickup?.label || 'Restaurant', {
          direction: 'top',
          offset: [0, -14]
        });
      boundsPoints.push(pickup);
    }

    const destination = toLatLng(tracking.destination);
    if (layers.destination) {
      map.removeLayer(layers.destination);
      layers.destination = null;
    }
    if (destination) {
      layers.destination = L.marker(destination, {
        icon: buildDivIcon(L, { bg: '#2563EB', label: 'Y' }),
        zIndexOffset: 250
      })
        .addTo(map)
        .bindTooltip(tracking.destination?.address || 'Delivery', {
          direction: 'top',
          offset: [0, -14]
        });
      boundsPoints.push(destination);
    }

    const rider = toLatLng(tracking.riderLocation);
    if (layers.rider) {
      map.removeLayer(layers.rider);
      layers.rider = null;
    }
    if (rider) {
      layers.rider = L.marker(rider, {
        icon: buildDivIcon(L, { bg: '#F47B20', label: 'B', pulse: tracking.active }),
        zIndexOffset: 400
      })
        .addTo(map)
        .bindTooltip(riderName, { direction: 'top', offset: [0, -14] });
      boundsPoints.push(rider);

      if (followRider) {
        map.panTo(rider, { animate: true, duration: 0.6 });
      }
    }

    if (boundsPoints.length >= 2) {
      try {
        map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 15 });
      } catch {
        // ignore fit errors
      }
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 14);
    }

    window.setTimeout(() => map.invalidateSize(), 60);
  }, [tracking, followRider, dark, riderName]);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border ${
        dark ? 'border-[#292D35] bg-[#14161B]' : 'border-[#E8E8E8] bg-[#EEF3F0]'
      } ${className}`}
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

      {!hasCoords && !mapError ? (
        <div
          className={`flex items-center justify-center px-4 text-center text-sm font-semibold ${
            dark ? 'text-neutral-400' : 'text-[#777]'
          }`}
          style={{ height }}
        >
          Waiting for rider location…
        </div>
      ) : null}

      {mapError ? (
        <div
          className={`flex items-center justify-center px-4 text-center text-sm font-semibold text-red-500`}
          style={{ height }}
        >
          {mapError}
        </div>
      ) : (
        <div
          ref={containerRef}
          style={{ height, width: '100%', display: hasCoords ? 'block' : 'none' }}
        />
      )}
    </div>
  );
}

export { DeliveryTrackingMap };
