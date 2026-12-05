'use client';

import { useEffect, useRef, useState } from 'react';
import { getFrontendDomainUrl } from './catalogApi';
import {
  shouldPublishLocation,
  updateOrderTrackingLocation
} from './deliveryTrackingApi';
import {
  connectDeliveryTrackingSocket,
  emitRiderLocation
} from './deliveryTrackingSocket';
import {
  geolocationSupported,
  isGeolocationSecureContext,
  requestCurrentPosition
} from './geolocation';

/**
 * While orderIds are out_for_delivery, watch GPS and publish via socket
 * (HTTP fallback). Uses backend clientHints when provided.
 */
function useRiderLocationPublisher({
  orderIds = [],
  enabled = true,
  socketHintsByOrderId = {},
  clientHints = null,
  frontendDomainUrl = getFrontendDomainUrl(),
  onLocation,
  onError
} = {}) {
  const [publishing, setPublishing] = useState(false);
  const [lastFix, setLastFix] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const connectionRef = useRef(null);
  const lastPublishedRef = useRef(null);
  const hintsRef = useRef({ socketHintsByOrderId, clientHints });
  hintsRef.current = { socketHintsByOrderId, clientHints };
  const onLocationRef = useRef(onLocation);
  onLocationRef.current = onLocation;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const idsKey = (Array.isArray(orderIds) ? orderIds : []).filter(Boolean).join('|');
  const activeIds = idsKey ? idsKey.split('|') : [];

  useEffect(() => {
    let cancelled = false;

    async function ensureSocket() {
      if (!enabled || activeIds.length === 0) return;
      if (connectionRef.current?.socket) return;
      const connection = await connectDeliveryTrackingSocket({
        role: 'rider',
        frontendDomainUrl,
        onConnectionChange: (state) => {
          if (!cancelled) setSocketConnected(Boolean(state?.connected));
        }
      });
      if (cancelled) {
        connection?.disconnect();
        return;
      }
      connectionRef.current = connection;
    }

    void ensureSocket();

    return () => {
      cancelled = true;
    };
  }, [enabled, activeIds.length, frontendDomainUrl]);

  useEffect(() => {
    if (!enabled || activeIds.length === 0) {
      setPublishing(false);
      return undefined;
    }

    if (!geolocationSupported() || !isGeolocationSecureContext()) {
      onErrorRef.current?.(
        !geolocationSupported()
          ? 'GPS is not available in this browser.'
          : 'GPS needs HTTPS (or localhost) to publish live location.'
      );
      return undefined;
    }

    let watchId = null;
    let intervalId = null;
    let stopped = false;
    setPublishing(true);

    const intervalMs =
      Number(hintsRef.current.clientHints?.recommendedEmitIntervalMs) || 5000;
    const minMove =
      Number(hintsRef.current.clientHints?.minMoveMeters) || 25;
    const preferSocket = hintsRef.current.clientHints?.useSocketNotHttp !== false;

    async function publish(fix, { force = false } = {}) {
      if (stopped || !fix) return;
      const prev = lastPublishedRef.current;
      if (
        !force &&
        !shouldPublishLocation(prev, fix, {
          minMoveMeters: minMove,
          maxAgeMs: intervalMs
        })
      ) {
        return;
      }

      const payload = {
        latitude: fix.latitude,
        longitude: fix.longitude,
        heading: fix.heading,
        speed: fix.speed,
        accuracy: fix.accuracy
      };

      setLastFix(payload);
      onLocationRef.current?.(payload);

      let anyOk = false;
      for (const orderId of activeIds) {
        const hints = hintsRef.current.socketHintsByOrderId?.[orderId];
        let ok = false;
        if (preferSocket && connectionRef.current?.socket?.connected) {
          ok = emitRiderLocation(connectionRef.current, {
            orderId,
            ...payload,
            socketHints: hints
          });
        }
        if (!ok) {
          const result = await updateOrderTrackingLocation({
            orderId,
            ...payload,
            frontendDomainUrl
          });
          ok = result.ok;
          if (result.tracking) {
            onLocationRef.current?.(payload, result.tracking, orderId);
          }
        }
        anyOk = anyOk || ok;
      }

      if (anyOk) {
        lastPublishedRef.current = { ...payload, _publishedAt: Date.now() };
      }
    }

    function fromPosition(position) {
      const coords = position?.coords;
      if (!coords) return null;
      const latitude = Number(coords.latitude);
      const longitude = Number(coords.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
      return {
        latitude,
        longitude,
        heading: Number.isFinite(coords.heading) ? coords.heading : null,
        speed: Number.isFinite(coords.speed) ? coords.speed : null,
        accuracy: Number.isFinite(coords.accuracy) ? coords.accuracy : null
      };
    }

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        const fix = fromPosition(position);
        if (fix) void publish(fix);
      },
      (error) => {
        onErrorRef.current?.(error?.message || 'Location watch failed.');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 20000
      }
    );

    intervalId = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void requestCurrentPosition().then((result) => {
        if (!result.ok) return;
        void publish(
          {
            latitude: Number(result.latitude),
            longitude: Number(result.longitude),
            heading: null,
            speed: null,
            accuracy: result.accuracy
          },
          { force: true }
        );
      });
    }, Math.max(intervalMs, 4000));

    // Immediate first fix
    void requestCurrentPosition().then((result) => {
      if (!result.ok) {
        onErrorRef.current?.(result.message);
        return;
      }
      void publish(
        {
          latitude: Number(result.latitude),
          longitude: Number(result.longitude),
          heading: null,
          speed: null,
          accuracy: result.accuracy
        },
        { force: true }
      );
    });

    return () => {
      stopped = true;
      setPublishing(false);
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      if (intervalId) window.clearInterval(intervalId);
    };
  }, [enabled, idsKey, frontendDomainUrl]);

  useEffect(() => {
    return () => {
      connectionRef.current?.disconnect();
      connectionRef.current = null;
    };
  }, []);

  return {
    publishing,
    lastFix,
    socketConnected
  };
}

export { useRiderLocationPublisher };
