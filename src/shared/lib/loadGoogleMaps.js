/** Client-only Google Maps JS loader (avoids Next SSR "window is not defined"). */

const SCRIPT_ATTR = "data-google-maps-loader";

let mapsPromise = null;

function readEnvKey() {
  return String(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "").trim();
}

async function fetchServerKey() {
  try {
    const response = await fetch("/api/maps/config", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    const data = await response.json().catch(() => null);
    return String(data?.apiKey || "").trim();
  } catch {
    return "";
  }
}

function waitForGoogleMaps(timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (window.google?.maps?.Map) {
        resolve(window.google.maps);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error("Google Maps timed out while loading."));
        return;
      }
      window.setTimeout(tick, 40);
    };
    tick();
  });
}

function injectMapsScript(apiKey) {
  const existing = document.querySelector(`script[${SCRIPT_ATTR}]`);
  if (existing) return waitForGoogleMaps();

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.setAttribute(SCRIPT_ATTR, "1");
    script.onload = () => {
      waitForGoogleMaps().then(resolve).catch(reject);
    };
    script.onerror = () => {
      reject(new Error("Could not load Google Maps."));
    };
    document.head.appendChild(script);
  });
}

async function loadGoogleMaps() {
  if (typeof window === "undefined") {
    throw new Error("Google Maps can only load in the browser.");
  }
  if (window.google?.maps?.Map) {
    return window.google.maps;
  }
  if (!mapsPromise) {
    mapsPromise = (async () => {
      const apiKey = readEnvKey() || (await fetchServerKey());
      if (!apiKey) {
        throw new Error(
          "Google Maps API key missing. Set NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in .env.local."
        );
      }

      let authFailed = false;
      const previousAuthFailure = window.gm_authFailure;
      window.gm_authFailure = () => {
        authFailed = true;
        if (typeof previousAuthFailure === "function") previousAuthFailure();
      };

      await injectMapsScript(apiKey);
      if (authFailed) {
        throw new Error("Google Maps rejected this API key. Check the key and enabled APIs.");
      }
      return window.google.maps;
    })().catch((error) => {
      mapsPromise = null;
      throw error;
    });
  }
  return mapsPromise;
}

export { loadGoogleMaps };
