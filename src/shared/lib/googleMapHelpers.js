/** Shared Google Maps UI helpers for picker, tracking, and admin editors. */

const DARK_MAP_STYLES = [
  { elementType: "geometry", stylers: [{ color: "#1d1f26" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#1d1f26" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#9ca3af" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#2a2e38" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#1a1c22" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#111827" }] },
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] }
];

function toLatLngLiteral(lat, lng) {
  if (lat === "" || lng === "" || lat == null || lng == null) return null;
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { lat: latitude, lng: longitude };
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function ensureGoogleMapStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById("google-map-shared-style")) return;
  const style = document.createElement("style");
  style.id = "google-map-shared-style";
  style.textContent = `
    .gmap-overlay {
      position: absolute;
      pointer-events: none;
      will-change: left, top;
    }
    .gmap-labeled-dot {
      transform: translate(-50%, -50%);
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .gmap-pin-tooltip {
      position: absolute;
      left: 50%;
      bottom: calc(100% + 8px);
      transform: translateX(-50%);
      white-space: nowrap;
      background: #14161b;
      border: 1px solid #292d35;
      color: #fff;
      font: 700 11px/1.2 Outfit, system-ui, sans-serif;
      border-radius: 8px;
      padding: 4px 8px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.28);
    }
    .gmap-pin-tooltip.gmap-tip-light {
      background: #191919;
      border: none;
    }
    .gmap-pin-tooltip.gmap-tip-track {
      border: none;
      border-radius: 9999px;
      padding: 6px 10px;
      background: #111827;
      box-shadow: 0 8px 20px rgba(0,0,0,.18);
    }
    .gmap-dot {
      border-radius: 9999px;
      background: #fff;
      box-sizing: border-box;
    }
  `;
  document.head.appendChild(style);
}

function createMap(maps, el, options = {}) {
  ensureGoogleMapStyles();
  const interactive = options.interactive !== false;
  const mapTypeControl = interactive && options.mapTypeControl === true;
  const mapId = String(options.mapId || "").trim();
  const colorScheme = options.dark
    ? maps.ColorScheme?.DARK || "DARK"
    : maps.ColorScheme?.LIGHT || "LIGHT";
  return new maps.Map(el, {
    center: options.center || { lat: 31.52, lng: 74.35 },
    zoom: options.zoom ?? 12,
    mapTypeControl,
    mapTypeControlOptions: mapTypeControl
      ? {
          style: maps.MapTypeControlStyle.DROPDOWN_MENU,
          position: maps.ControlPosition.TOP_RIGHT,
          mapTypeIds: ["roadmap", "satellite", "hybrid", "terrain"]
        }
      : undefined,
    streetViewControl: interactive && options.streetViewControl === true,
    fullscreenControl: false,
    rotateControl: interactive && Boolean(mapId),
    headingInteractionEnabled: interactive && Boolean(mapId),
    tiltInteractionEnabled: interactive && Boolean(mapId),
    clickableIcons: false,
    gestureHandling: interactive ? "greedy" : "none",
    disableDefaultUI: !interactive,
    zoomControl: interactive && options.zoomControl !== false,
    keyboardShortcuts: interactive,
    draggable: interactive,
    scrollwheel: interactive,
    disableDoubleClickZoom: !interactive,
    heading: 0,
    tilt: 0,
    ...(mapId
      ? {
          mapId,
          colorScheme,
          renderingType: maps.RenderingType?.VECTOR
        }
      : {}),
    styles: options.dark && !mapId ? DARK_MAP_STYLES : undefined,
    backgroundColor: options.dark ? "#14161B" : "#e5e7eb"
  });
}

function triggerMapResize(maps, map) {
  if (!maps || !map) return;
  try {
    maps.event.trigger(map, "resize");
  } catch {
    /* ignore */
  }
}

function destroyMap(maps, map, container) {
  if (map && maps?.event) {
    try {
      maps.event.clearInstanceListeners(map);
    } catch {
      /* ignore */
    }
  }
  if (container) {
    container.innerHTML = "";
  }
}

function setOverlayPosition(overlay, position) {
  if (!overlay) return;
  overlay.position = position;
  overlay.draw?.();
}

function setOverlayHtml(overlay, html) {
  if (!overlay) return;
  overlay.html = html;
  if (overlay.div) overlay.div.innerHTML = html;
}

function overlayTransform(anchor, uprightRotation) {
  const base = anchor === "bottom" ? "translate(-50%, -100%)" : "translate(-50%, -50%)";
  const rotation = Number(uprightRotation) || 0;
  return rotation ? `${base} rotate(${rotation}deg)` : base;
}

function createHtmlOverlay(maps, map, { position, html, anchor = "center", zIndex = 1 }) {
  const overlay = new maps.OverlayView();
  overlay.position = position;
  overlay.html = html;
  overlay.anchor = anchor;
  overlay.uprightRotation = 0;
  overlay.onAdd = function onAdd() {
    const div = document.createElement("div");
    div.className = "gmap-overlay";
    div.style.zIndex = String(zIndex);
    div.style.transform = overlayTransform(anchor, this.uprightRotation);
    div.innerHTML = html;
    this.div = div;
    this.getPanes()?.overlayMouseTarget?.appendChild(div);
  };
  overlay.draw = function draw() {
    const projection = this.getProjection();
    if (!projection || !this.div || !this.position) return;
    const point = projection.fromLatLngToDivPixel(
      new maps.LatLng(this.position.lat, this.position.lng)
    );
    if (!point) return;
    this.div.style.left = `${point.x}px`;
    this.div.style.top = `${point.y}px`;
    this.div.style.transform = overlayTransform(this.anchor, this.uprightRotation);
  };
  overlay.onRemove = function onRemove() {
    this.div?.parentNode?.removeChild(this.div);
    this.div = null;
  };
  overlay.setMap(map);
  return overlay;
}

function labeledDotHtml({ fillColor, size, strokeWeight, label, tooltipClass }) {
  const safeLabel = escapeHtml(label);
  const tooltip = safeLabel
    ? `<div class="gmap-pin-tooltip ${tooltipClass || ""}" data-label>${safeLabel}</div>`
    : "";
  return `<div class="gmap-labeled-dot" style="position:relative;width:${size}px;height:${size}px;">
    ${tooltip}
    <div class="gmap-dot" style="width:${size}px;height:${size}px;border:${strokeWeight}px solid #fff;background:${fillColor};"></div>
  </div>`;
}

function upsertLabeledDot(maps, map, current, options) {
  const html = labeledDotHtml(options);
  if (current) {
    setOverlayPosition(current, options.position);
    setOverlayHtml(current, html);
    return current;
  }
  return createHtmlOverlay(maps, map, {
    position: options.position,
    html,
    anchor: "center",
    zIndex: options.zIndex || 10
  });
}

function removeOverlay(overlay) {
  if (!overlay) return null;
  overlay.setMap(null);
  return null;
}

function toPath(points) {
  return (Array.isArray(points) ? points : [])
    .map((point) => {
      if (Array.isArray(point)) return toLatLngLiteral(point[0], point[1]);
      return toLatLngLiteral(point.latitude ?? point.lat, point.longitude ?? point.lng);
    })
    .filter(Boolean);
}

function fitMapToPoints(maps, map, points, padding = 40) {
  const path = toPath(points);
  if (!map || path.length < 1) return false;
  if (path.length === 1) {
    map.setCenter(path[0]);
    return true;
  }
  const bounds = new maps.LatLngBounds();
  path.forEach((point) => bounds.extend(point));
  map.fitBounds(bounds, padding);
  return true;
}

export {
  DARK_MAP_STYLES,
  createHtmlOverlay,
  createMap,
  destroyMap,
  ensureGoogleMapStyles,
  escapeHtml,
  fitMapToPoints,
  labeledDotHtml,
  removeOverlay,
  setOverlayHtml,
  setOverlayPosition,
  toLatLngLiteral,
  toPath,
  triggerMapResize,
  upsertLabeledDot
};
