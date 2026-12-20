'use client';

import { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  Eraser,
  Loader2,
  MapPinned,
  MousePointerClick,
  Search,
  Undo2
} from "lucide-react";
import { loadGoogleMaps } from '@/shared/lib/loadGoogleMaps';
import {
  createHtmlOverlay,
  createMap,
  destroyMap,
  fitMapToPoints,
  removeOverlay,
  toLatLngLiteral,
  toPath,
  triggerMapResize,
  upsertLabeledDot
} from '@/shared/lib/googleMapHelpers';

const DEFAULT_CENTER = { lat: 31.47, lng: 74.273 };
const ACCENT = "#FF5A1F";

function toNum(value, fallback = NaN) {
  if (value === "" || value === null || value === undefined) return fallback;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

async function geocodePlace(query, city) {
  const params = new URLSearchParams({ q: query });
  if (city) params.set("city", city);
  const response = await fetch(`/api/geocode?${params.toString()}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store"
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok || !data?.ok || !data?.result) {
    return { ok: false, message: data?.message || "Place not found." };
  }
  return { ok: true, result: data.result };
}

function clearVertexOverlays(list) {
  (list || []).forEach((overlay) => overlay?.setMap?.(null));
  return [];
}

function AreaMapEditor({
  latitude,
  longitude,
  polygon = [],
  areaName = "",
  cityHint = "",
  onChange,
  mode = "polygon",
  onModeChange,
  className = ""
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const mapsRef = useRef(null);
  const markerRef = useRef(null);
  const polygonRef = useRef(null);
  const vertexOverlaysRef = useRef([]);
  const modeRef = useRef(mode);
  const valueRef = useRef({ latitude, longitude, polygon });
  const onChangeRef = useRef(onChange);
  const fittedRef = useRef(false);
  const lastGeocodedNameRef = useRef("");
  const [locating, setLocating] = useState(false);
  const [locateNote, setLocateNote] = useState("");
  const [mapsReady, setMapsReady] = useState(false);
  const [mapError, setMapError] = useState("");

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    valueRef.current = { latitude, longitude, polygon };
  }, [latitude, longitude, polygon]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let cancelled = false;
    void loadGoogleMaps()
      .then((maps) => {
        if (cancelled) return;
        mapsRef.current = maps;
        setMapsReady(true);
      })
      .catch((error) => {
        if (!cancelled) setMapError(error?.message || "Could not load Google Maps.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!mapsReady || !mapsRef.current) return;
    if (!containerRef.current || mapRef.current) return;

    const maps = mapsRef.current;
    const container = containerRef.current;
    const map = createMap(maps, container, {
      center: DEFAULT_CENTER,
      zoom: 13
    });

    map.addListener("click", (event) => {
      const lat = event?.latLng?.lat?.();
      const lng = event?.latLng?.lng?.();
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const latStr = lat.toFixed(4);
      const lngStr = lng.toFixed(4);
      const current = valueRef.current;

      if (modeRef.current === "pin") {
        onChangeRef.current?.({
          latitude: latStr,
          longitude: lngStr,
          polygon: current.polygon || []
        });
        return;
      }

      onChangeRef.current?.({
        latitude: current.latitude || latStr,
        longitude: current.longitude || lngStr,
        polygon: [
          ...(Array.isArray(current.polygon) ? current.polygon : []),
          { latitude: latStr, longitude: lngStr }
        ]
      });
    });

    mapRef.current = map;
    fittedRef.current = false;

    const invalidate = () => triggerMapResize(maps, map);
    const t1 = window.setTimeout(invalidate, 50);
    const t2 = window.setTimeout(invalidate, 250);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      markerRef.current = removeOverlay(markerRef.current);
      vertexOverlaysRef.current = clearVertexOverlays(vertexOverlaysRef.current);
      if (polygonRef.current) {
        polygonRef.current.setMap(null);
        polygonRef.current = null;
      }
      destroyMap(maps, map, container);
      mapRef.current = null;
    };
  }, [mapsReady]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsRef.current;
    if (!map || !maps) return;

    const lat = toNum(latitude);
    const lng = toNum(longitude);
    const hasCenter = Number.isFinite(lat) && Number.isFinite(lng);
    const pinLabel = areaName.trim() || "Center pin";
    const centerPos = toLatLngLiteral(lat, lng);

    if (hasCenter && centerPos) {
      markerRef.current = upsertLabeledDot(maps, map, markerRef.current, {
        position: centerPos,
        fillColor: ACCENT,
        size: 18,
        strokeWeight: 2,
        label: pinLabel,
        zIndex: 40
      });
    } else {
      markerRef.current = removeOverlay(markerRef.current);
    }

    const points = toPath(polygon);

    vertexOverlaysRef.current = clearVertexOverlays(vertexOverlaysRef.current);
    points.forEach((pt, index) => {
      vertexOverlaysRef.current.push(
        createHtmlOverlay(maps, map, {
          position: pt,
          html: `<div class="gmap-labeled-dot" title="Point ${index + 1}" style="position:relative;width:10px;height:10px;">
            <div class="gmap-dot" style="width:10px;height:10px;border:2px solid #fff;background:#38bdf8;"></div>
          </div>`,
          zIndex: 30
        })
      );
    });

    if (points.length >= 3) {
      if (!polygonRef.current) {
        polygonRef.current = new maps.Polygon({
          map,
          paths: points,
          strokeColor: ACCENT,
          strokeWeight: 2,
          fillColor: ACCENT,
          fillOpacity: 0.22,
          clickable: false
        });
      } else {
        polygonRef.current.setPaths(points);
      }
    } else if (polygonRef.current) {
      polygonRef.current.setMap(null);
      polygonRef.current = null;
    }

    if (!fittedRef.current) {
      if (points.length >= 2) {
        try {
          const fitPoints = hasCenter && centerPos ? [...points, centerPos] : points;
          fitMapToPoints(maps, map, fitPoints, 48);
          fittedRef.current = true;
        } catch {
          /* ignore */
        }
      } else if (hasCenter && centerPos) {
        map.setCenter(centerPos);
        map.setZoom(14);
        fittedRef.current = true;
      }
    }
    triggerMapResize(maps, map);
  }, [mapsReady, latitude, longitude, polygon, areaName]);

  const flyToPin = (latStr, lngStr, zoom = 15) => {
    const map = mapRef.current;
    const pos = toLatLngLiteral(latStr, lngStr);
    if (!map || !pos) return;
    map.panTo(pos);
    map.setZoom(zoom);
    fittedRef.current = true;
  };

  const applyGeocodeResult = (result, { keepPolygon = true } = {}) => {
    const current = valueRef.current;
    onChangeRef.current?.({
      latitude: result.latitude,
      longitude: result.longitude,
      polygon: keepPolygon ? current.polygon || [] : []
    });
    flyToPin(result.latitude, result.longitude, 15);
  };

  const locateByName = async (rawName) => {
    const query = String(rawName || "").trim();
    if (query.length < 2) {
      setLocateNote("Type an area name first (e.g. Johar Town).");
      return false;
    }
    setLocating(true);
    setLocateNote("");
    const result = await geocodePlace(query, cityHint);
    setLocating(false);
    if (!result.ok) {
      setLocateNote(result.message || "Could not find this area.");
      return false;
    }
    lastGeocodedNameRef.current = query.toLowerCase();
    applyGeocodeResult(result.result, { keepPolygon: false });
    onModeChange?.("polygon");
    setLocateNote(
      `Pin on ${query}${cityHint ? ` · ${cityHint}` : ""}. Draw polygon where you deliver.`
    );
    return true;
  };

  useEffect(() => {
    const name = String(areaName || "").trim();
    if (name.length < 3) return;
    const key = name.toLowerCase();
    if (key === lastGeocodedNameRef.current) return;

    const timer = window.setTimeout(() => {
      void (async () => {
        if (key === lastGeocodedNameRef.current) return;
        setLocating(true);
        const result = await geocodePlace(name, cityHint);
        setLocating(false);
        if (!result.ok) {
          setLocateNote(`No map match for “${name}” yet — keep typing or click Find.`);
          return;
        }
        lastGeocodedNameRef.current = key;
        applyGeocodeResult(result.result, { keepPolygon: false });
        onModeChange?.("polygon");
        setLocateNote(`Pin on ${name}. Draw the streets/blocks you serve.`);
      })();
    }, 700);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaName, cityHint]);

  const undoPoint = () => {
    const current = valueRef.current;
    onChange?.({
      latitude: current.latitude,
      longitude: current.longitude,
      polygon: (current.polygon || []).slice(0, -1)
    });
  };

  const clearPolygon = () => {
    const current = valueRef.current;
    onChange?.({
      latitude: current.latitude,
      longitude: current.longitude,
      polygon: []
    });
  };

  const useMapCenterAsPin = () => {
    const map = mapRef.current;
    if (!map) return;
    const center = map.getCenter();
    if (!center) return;
    onChange?.({
      latitude: center.lat().toFixed(4),
      longitude: center.lng().toFixed(4),
      polygon: valueRef.current.polygon || []
    });
  };

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onModeChange?.("polygon")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
            mode === "polygon"
              ? "border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_15%,transparent)] text-[var(--color-admin-accent,#FF5A1F)]"
              : "border-[var(--admin-border,#292D35)] text-[var(--admin-subtle,#A3A3A3)]"
          }`}
        >
          <MousePointerClick className="h-3.5 w-3.5" />
          Draw polygon
        </button>
        <button
          type="button"
          onClick={() => onModeChange?.("pin")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
            mode === "pin"
              ? "border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_15%,transparent)] text-[var(--color-admin-accent,#FF5A1F)]"
              : "border-[var(--admin-border,#292D35)] text-[var(--admin-subtle,#A3A3A3)]"
          }`}
        >
          <MapPinned className="h-3.5 w-3.5" />
          Set center pin
        </button>
        <button
          type="button"
          onClick={() => void locateByName(areaName)}
          disabled={locating || !String(areaName || "").trim()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--admin-border,#292D35)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--admin-subtle,#A3A3A3)] disabled:opacity-50"
        >
          {locating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Search className="h-3.5 w-3.5" />
          )}
          Find area on map
        </button>
        <button
          type="button"
          onClick={useMapCenterAsPin}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--admin-border,#292D35)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--admin-subtle,#A3A3A3)]"
        >
          <Crosshair className="h-3.5 w-3.5" />
          Use map center
        </button>
        <button
          type="button"
          onClick={undoPoint}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--admin-border,#292D35)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--admin-subtle,#A3A3A3)]"
        >
          <Undo2 className="h-3.5 w-3.5" />
          Undo point
        </button>
        <button
          type="button"
          onClick={clearPolygon}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--admin-border,#292D35)] px-2.5 py-1.5 text-[11px] font-bold text-red-400"
        >
          <Eraser className="h-3.5 w-3.5" />
          Clear polygon
        </button>
      </div>

      <p className="text-[11px] text-[var(--admin-faint,#737373)]">
        Type an area name (e.g. Johar Town) — the orange pin jumps there so you can draw
        which streets get delivery.
        {mode === "pin"
          ? " Pin mode: click map to fine-tune the center."
          : " Polygon mode: click corners around the service zone."}
      </p>
      {locateNote ? (
        <p className="text-[11px] font-medium text-[var(--color-admin-accent,#FF5A1F)]">
          {locateNote}
        </p>
      ) : null}

      <div className="relative z-0 h-72 w-full overflow-hidden rounded-xl border border-[var(--admin-border,#292D35)] sm:h-80">
        {mapError ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs font-semibold text-red-400">
            {mapError}
          </div>
        ) : (
          <div ref={containerRef} className="h-full w-full" />
        )}
      </div>
    </div>
  );
}

function AreaMiniMap({ latitude, longitude, polygon = [], areaName = "", className = "" }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const mapsRef = useRef(null);
  const [mapError, setMapError] = useState("");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let map = null;
    let overlays = [];

    void loadGoogleMaps()
      .then((maps) => {
        if (cancelled || !container) return;
        mapsRef.current = maps;

        const lat = toNum(latitude, DEFAULT_CENTER.lat);
        const lng = toNum(longitude, DEFAULT_CENTER.lng);
        const points = toPath(polygon);

        map = createMap(maps, container, {
          center: { lat, lng },
          zoom: 13,
          interactive: false
        });

        if (Number.isFinite(toNum(latitude)) && Number.isFinite(toNum(longitude))) {
          overlays.push(
            upsertLabeledDot(maps, map, null, {
              position: { lat, lng },
              fillColor: ACCENT,
              size: 10,
              strokeWeight: 1.5,
              label: areaName || "",
              zIndex: 20
            })
          );
        }

        if (points.length >= 3) {
          const poly = new maps.Polygon({
            map,
            paths: points,
            strokeColor: ACCENT,
            strokeWeight: 2,
            fillColor: ACCENT,
            fillOpacity: 0.25,
            clickable: false
          });
          overlays.push(poly);
          fitMapToPoints(maps, map, points, 24);
        } else if (points.length > 0) {
          fitMapToPoints(maps, map, points, 28);
        }

        mapRef.current = map;
        window.setTimeout(() => triggerMapResize(maps, map), 80);
      })
      .catch((error) => {
        if (!cancelled) setMapError(error?.message || "Could not load Google Maps.");
      });

    return () => {
      cancelled = true;
      overlays.forEach((item) => item?.setMap?.(null));
      overlays = [];
      if (mapRef.current) {
        destroyMap(mapsRef.current, mapRef.current, container);
        mapRef.current = null;
      } else if (map) {
        destroyMap(mapsRef.current, map, container);
      }
    };
  }, [latitude, longitude, polygon, areaName]);

  return (
    <div
      className={`relative h-28 w-full overflow-hidden rounded-xl border border-[var(--admin-border,#292D35)] ${className}`}
    >
      {mapError ? (
        <div className="flex h-full items-center justify-center px-2 text-center text-[10px] font-semibold text-red-400">
          {mapError}
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}
    </div>
  );
}

export { AreaMapEditor, AreaMiniMap };
