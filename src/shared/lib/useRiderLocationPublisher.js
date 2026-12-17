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
 * (HTTP fallback). Target emit cadence ~3s per backend checklist.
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
  const throttleUntilRef = useRef(0);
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
          if (!cancelled) {
            setSocketConnected(Boolean(state?.connected && state?.ready !== false));
          }
        }
      });
      if (cancelled) {
        connection?.disconnect();
        return;
      }
      connectionRef.current = connection;
      setSocketConnected(Boolean(connection?.socket?.connected));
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

    // Backend: do not spam faster than ~3s (server throttles).
    const intervalMs = Math.max(
      3000,
      Number(hintsRef.current.clientHints?.recommendedEmitIntervalMs) || 3000
    );
    const minMove = Number(hintsRef.current.clientHints?.minMoveMeters) || 25;
    const preferSocket = hintsRef.current.clientHints?.useSocketNotHttp !== false;

    async function publish(fix, { force = false } = {}) {
      if (stopped || !fix) return;
      if (Date.now() < throttleUntilRef.current) return;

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
          const emitResult = await emitRiderLocation(connectionRef.current, {
            orderId,
            ...payload,
            socketHints: hints
          });
          if (emitResult?.throttled) {
            throttleUntilRef.current =
              Date.now() + Math.max(3000, Number(emitResult.retryAfterMs) || 3000);
            continue;
          }
          ok = emitResult?.ok === true;
          if (emitResult?.tracking) {
            onLocationRef.current?.(payload, emitResult.tracking, orderId);
          }
        }

        if (!ok) {
          const result = await updateOrderTrackingLocation({
            orderId,
            ...payload,
            frontendDomainUrl
          });
          ok = result.ok;
          if (result.throttled) {
            throttleUntilRef.current = Date.now() + intervalMs;
          }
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
        maximumAge: 2000,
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
    }, intervalMs);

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
