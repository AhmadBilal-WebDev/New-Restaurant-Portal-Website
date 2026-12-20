'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadGoogleMaps } from '@/shared/lib/loadGoogleMaps';
import {
  createMap,
  destroyMap,
  fitMapToPoints,
  removeOverlay,
  toLatLngLiteral,
  triggerMapResize,
  upsertLabeledDot
} from '@/shared/lib/googleMapHelpers';
import {
  AlertCircle,
  Bike,
  Bookmark,
  Check,
  ChevronRight,
  Clock,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Search,
  ShoppingBag,
  Trash2,
  X
} from "lucide-react";
import { useRestaurant } from '@/contexts/RestaurantContext';
import { getPublicFrontendDomainUrl } from '@/shared/lib/catalogApi';
import {
  checkBranchServiceArea,
  getPublicBranches,
  writeLocationSession
} from '@/shared/lib/publicBranchesApi';
import {
  isGeolocationSecureContext,
  requestCurrentPosition
} from '@/shared/lib/geolocation';
import { reverseGeocodeLatLng } from '@/shared/lib/reverseGeocode';
import {
  getUserAddresses,
  saveUserAddress
} from '@/shared/lib/userAddressesApi';

const ACCENT = "#E51B23";
const ADDRESS_LABELS = ["Home", "Office", "Other"];

function toNum(value, fallback = NaN) {
  if (value === "" || value === null || value === undefined) return fallback;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function LocationPickerMap({
  branch,
  latitude,
  longitude,
  onPick,
  className = ""
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const mapsRef = useRef(null);
  const userMarkerRef = useRef(null);
  const branchMarkerRef = useRef(null);
  const polygonRef = useRef(null);
  const onPickRef = useRef(onPick);
  const [mapsReady, setMapsReady] = useState(false);
  const [mapError, setMapError] = useState("");

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    let cancelled = false;
    void loadGoogleMaps()
      .then((maps) => {
        if (cancelled) return;
        mapsRef.current = maps;
        setMapsReady(true);
      })
      .catch((error) => {
        if (!cancelled) {
          setMapError(error?.message || "Could not load Google Maps.");
        }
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
    const branchLat = toNum(branch?.latitude, 31.52);
    const branchLng = toNum(branch?.longitude, 74.35);
    const map = createMap(maps, container, {
      center: { lat: branchLat, lng: branchLng },
      zoom: 12
    });

    map.addListener("click", (event) => {
      const lat = event?.latLng?.lat?.();
      const lng = event?.latLng?.lng?.();
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      onPickRef.current?.({
        latitude: lat.toFixed(5),
        longitude: lng.toFixed(5)
      });
    });

    mapRef.current = map;
    const t1 = window.setTimeout(() => triggerMapResize(maps, map), 80);
    const t2 = window.setTimeout(() => triggerMapResize(maps, map), 280);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      userMarkerRef.current = removeOverlay(userMarkerRef.current);
      branchMarkerRef.current = removeOverlay(branchMarkerRef.current);
      if (polygonRef.current) {
        polygonRef.current.setMap(null);
        polygonRef.current = null;
      }
      destroyMap(maps, map, container);
      mapRef.current = null;
    };
  }, [mapsReady, branch?.id]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsRef.current;
    if (!map || !maps || !branch) return;

    const branchLat = toNum(branch.latitude);
    const branchLng = toNum(branch.longitude);
    const branchPos = toLatLngLiteral(branchLat, branchLng);

    if (branchPos) {
      branchMarkerRef.current = upsertLabeledDot(maps, map, branchMarkerRef.current, {
        position: branchPos,
        fillColor: "#191919",
        size: 16,
        strokeWeight: 2,
        label: branch.name || "Restaurant",
        tooltipClass: "gmap-tip-light",
        zIndex: 20
      });
    }

    const polyPoints = (branch.servicePolygon || [])
      .map((p) => toLatLngLiteral(p.latitude, p.longitude))
      .filter(Boolean);

    if (polyPoints.length >= 3) {
      if (!polygonRef.current) {
        polygonRef.current = new maps.Polygon({
          map,
          paths: polyPoints,
          strokeColor: ACCENT,
          strokeWeight: 2,
          fillColor: ACCENT,
          fillOpacity: 0.12,
          clickable: false
        });
      } else {
        polygonRef.current.setPaths(polyPoints);
      }
    } else if (polygonRef.current) {
      polygonRef.current.setMap(null);
      polygonRef.current = null;
    }

    const userPos = toLatLngLiteral(latitude, longitude);
    if (userPos) {
      userMarkerRef.current = upsertLabeledDot(maps, map, userMarkerRef.current, {
        position: userPos,
        fillColor: ACCENT,
        size: 18,
        strokeWeight: 3,
        label: "Your location",
        tooltipClass: "gmap-tip-light",
        zIndex: 30
      });
      map.setCenter(userPos);
      map.setZoom(Math.max(map.getZoom() || 12, 13));
    } else {
      userMarkerRef.current = removeOverlay(userMarkerRef.current);
    }
    if (!userPos && branchPos) {
      if (polygonRef.current) {
        try {
          fitMapToPoints(maps, map, polyPoints, 36);
        } catch {
          map.setCenter(branchPos);
          map.setZoom(12);
        }
      } else {
        map.setCenter(branchPos);
        map.setZoom(12);
      }
    }
    triggerMapResize(maps, map);
  }, [mapsReady, branch, latitude, longitude]);

  return (
    <div
      className={`relative z-0 h-56 w-full overflow-hidden rounded-2xl border border-[#E9E2D8] sm:h-64 ${className}`}
    >
      {mapError ? (
        <div className="flex h-full items-center justify-center px-4 text-center text-xs font-semibold text-red-600">
          {mapError}
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}
    </div>
  );
}

const LocationModal = ({
  isOpen,
  onClose,
  branches: fallbackBranches = [],
  currentSelection,
  onSelectBranch,
  isFirstVisit = false,
  cartCount = 0,
  onClearCart
}) => {
  const { config, customerUser, addToast } = useRestaurant();
  const isLoggedIn = Boolean(customerUser);
  const [publicBranches, setPublicBranches] = useState([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState(
    currentSelection?.branchId || ""
  );
  const [orderMode, setOrderMode] = useState(currentSelection?.orderMode || "delivery");
  const [searchQuery, setSearchQuery] = useState("");
  const [addressQuery, setAddressQuery] = useState("");
  const [addressSuggestions, setAddressSuggestions] = useState([]);
  const [showAddressSuggestions, setShowAddressSuggestions] = useState(false);
  const [userLat, setUserLat] = useState(currentSelection?.latitude || "");
  const [userLng, setUserLng] = useState(currentSelection?.longitude || "");
  const [isLocating, setIsLocating] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [coverage, setCoverage] = useState(null);
  const [showCartWarning, setShowCartWarning] = useState(false);
  const [pendingBranchId, setPendingBranchId] = useState(null);
  const [pendingSavedAddress, setPendingSavedAddress] = useState(null);
  const [gpsSecureContext, setGpsSecureContext] = useState(true);
  const [resolvedPlaceName, setResolvedPlaceName] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [loadingSavedAddresses, setLoadingSavedAddresses] = useState(false);
  const [selectedSavedAddressId, setSelectedSavedAddressId] = useState("");
  const [saveAddressOnConfirm, setSaveAddressOnConfirm] = useState(true);
  const [saveAddressLabel, setSaveAddressLabel] = useState("Home");
  const [saveAddressNotes, setSaveAddressNotes] = useState("");
  const addressSuggestTimerRef = useRef(null);
  const addressBlurTimerRef = useRef(null);
  const skipNextAddressSuggestRef = useRef(false);
  const branchesLoadedRef = useRef(false);

  const branches = publicBranches.length ? publicBranches : fallbackBranches;

  useEffect(() => {
    if (!isOpen) return;
    if (branchesLoadedRef.current && publicBranches.length > 0) {
      setSelectedBranchId((prev) => {
        if (prev && publicBranches.some((b) => b.id === prev)) return prev;
        if (
          currentSelection?.branchId &&
          publicBranches.some((b) => b.id === currentSelection.branchId)
        ) {
          return currentSelection.branchId;
        }
        return prev || publicBranches[0]?.id || "";
      });
      return;
    }
    let cancelled = false;
    async function load() {
      setLoadingBranches(true);
      const result = await getPublicBranches(getPublicFrontendDomainUrl());
      if (cancelled) return;
      setLoadingBranches(false);
      if (result.ok && result.branches.length) {
        branchesLoadedRef.current = true;
        setPublicBranches(result.branches);
        setSelectedBranchId((prev) => {
          if (prev && result.branches.some((b) => b.id === prev)) return prev;
          if (
            currentSelection?.branchId &&
            result.branches.some((b) => b.id === currentSelection.branchId)
          ) {
            return currentSelection.branchId;
          }
          return result.branches[0].id;
        });
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // publicBranches intentionally omitted — guarded by branchesLoadedRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, currentSelection?.branchId]);

  useEffect(() => {
    if (!isOpen) return;
    setOrderMode(currentSelection?.orderMode || "delivery");
    setUserLat(currentSelection?.latitude || "");
    setUserLng(currentSelection?.longitude || "");
    setAddressQuery("");
    setAddressSuggestions([]);
    setShowAddressSuggestions(false);
    setResolvedPlaceName(currentSelection?.locationLabel || "");
    setGpsSecureContext(isGeolocationSecureContext());
    setSelectedSavedAddressId("");
    setSaveAddressOnConfirm(true);
    setSaveAddressLabel("Home");
    setSaveAddressNotes("");
  }, [
    isOpen,
    currentSelection?.branchId,
    currentSelection?.orderMode,
    currentSelection?.latitude,
    currentSelection?.longitude,
    currentSelection?.locationLabel
  ]);

  useEffect(() => {
    if (!isOpen || !isLoggedIn) {
      setSavedAddresses([]);
      setLoadingSavedAddresses(false);
      return;
    }
    let cancelled = false;
    async function loadSaved() {
      setLoadingSavedAddresses(true);
      const result = await getUserAddresses(getPublicFrontendDomainUrl());
      if (cancelled) return;
      setLoadingSavedAddresses(false);
      if (result.ok) {
        setSavedAddresses(result.addresses || []);
      } else {
        setSavedAddresses([]);
      }
    }
    void loadSaved();
    return () => {
      cancelled = true;
    };
  }, [isOpen, isLoggedIn, customerUser?.id]);

  useEffect(() => {
    return () => {
      if (addressSuggestTimerRef.current) window.clearTimeout(addressSuggestTimerRef.current);
      if (addressBlurTimerRef.current) window.clearTimeout(addressBlurTimerRef.current);
    };
  }, []);

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === selectedBranchId) || branches[0] || null,
    [branches, selectedBranchId]
  );

  const previousBranch =
    branches.find((b) => b.id === currentSelection?.branchId) || branches[0];

  const filteredBranches = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return branches;
    return branches.filter((branch) =>
      [branch.name, branch.address, branch.city, branch.district, branch.branchCode]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [branches, searchQuery]);

  const runCoverageCheck = useCallback(
    async (branchId, lat, lng) => {
      if (!branchId || !lat || !lng) {
        setCoverage(null);
        return null;
      }
      setIsChecking(true);
      const result = await checkBranchServiceArea(
        branchId,
        lat,
        lng,
        getPublicFrontendDomainUrl()
      );
      setIsChecking(false);
      const next = {
        allowed: result.allowed,
        message: result.message,
        ok: result.ok
      };
      setCoverage(next);
      return next;
    },
    []
  );

  // Restored / already-selected pins must re-check coverage, otherwise
  // Confirm stays disabled and the modal cannot be closed on first visit.
  useEffect(() => {
    if (!isOpen) return;
    if (!selectedBranchId || !userLat || !userLng) {
      setCoverage(null);
      return;
    }
    if (orderMode === "pickup") {
      setCoverage({
        allowed: true,
        message: "Location set for pick-up.",
        ok: true
      });
      return;
    }
    void runCoverageCheck(selectedBranchId, userLat, userLng);
  }, [
    isOpen,
    selectedBranchId,
    userLat,
    userLng,
    orderMode,
    runCoverageCheck
  ]);

  const applyUserLocation = useCallback(
    async (
      lat,
      lng,
      placeLabel = "",
      { clearSavedSelection = true, branchId = "" } = {}
    ) => {
      const latStr = String(lat);
      const lngStr = String(lng);
      setUserLat(latStr);
      setUserLng(lngStr);
      if (clearSavedSelection) setSelectedSavedAddressId("");

      let label = String(placeLabel || "").trim();
      if (!label) {
        const geo = await reverseGeocodeLatLng(latStr, lngStr);
        if (geo.ok && geo.result) {
          label = geo.result.shortName || geo.result.name || "";
        }
      }
      setResolvedPlaceName(label);

      // Coverage check is for delivery only; pick-up just needs the pin.
      const branchIdForCoverage =
        branchId || selectedBranchId || activeBranch?.id || "";
      if (orderMode === "delivery" && branchIdForCoverage) {
        const next = await runCoverageCheck(branchIdForCoverage, latStr, lngStr);
        return { label, coverage: next };
      }
      const pickupCoverage =
        orderMode === "pickup"
          ? { allowed: true, message: "Location set for pick-up.", ok: true }
          : null;
      setCoverage(pickupCoverage);
      return { label, coverage: pickupCoverage };
    },
    [selectedBranchId, activeBranch?.id, runCoverageCheck, orderMode]
  );

  const applyBranchChange = (branchId) => {
    setSelectedBranchId(branchId);
    setCoverage(null);
    if (orderMode === "delivery" && userLat && userLng) {
      void runCoverageCheck(branchId, userLat, userLng);
    }
  };

  const handleSelectBranchWithCartCheck = (branchId) => {
    if (cartCount > 0 && branchId !== currentSelection?.branchId) {
      setPendingBranchId(branchId);
      setPendingSavedAddress(null);
      setShowCartWarning(true);
      return;
    }
    applyBranchChange(branchId);
  };

  const handleConfirmCartWarning = () => {
    const saved = pendingSavedAddress;
    if (pendingBranchId) {
      onClearCart?.();
      applyBranchChange(pendingBranchId);
    }
    setShowCartWarning(false);
    setPendingBranchId(null);
    setPendingSavedAddress(null);
    if (saved) {
      void handleSelectSavedAddress(saved, { skipCartCheck: true });
    }
  };

  const handleDetectLocation = async () => {
    setIsLocating(true);
    try {
      const result = await requestCurrentPosition();
      if (!result.ok) {
        setCoverage({
          allowed: false,
          message: result.message,
          ok: false
        });
        return;
      }
      await applyUserLocation(result.latitude, result.longitude);
    } finally {
      setIsLocating(false);
    }
  };

  const fetchAddressSuggestions = useCallback(
    async (rawQuery, { selectFirst = false } = {}) => {
      const q = String(rawQuery || "").trim();
      if (q.length < 2) {
        setAddressSuggestions([]);
        setShowAddressSuggestions(false);
        return [];
      }

      setIsSearching(true);
      try {
        const cityHint = activeBranch?.city || activeBranch?.name || "";
        const params = new URLSearchParams({
          q,
          limit: "8"
        });
        if (cityHint) params.set("city", cityHint);
        const branchLat = activeBranch?.latitude;
        const branchLng = activeBranch?.longitude;
        if (branchLat != null && branchLng != null) {
          params.set("lat", String(branchLat));
          params.set("lon", String(branchLng));
        }

        const response = await fetch(`/api/geocode?${params}`, {
          headers: { Accept: "application/json" },
          cache: "no-store"
        });
        const data = await response.json();
        const results = Array.isArray(data?.results)
          ? data.results
          : data?.result
            ? [data.result]
            : [];

        setAddressSuggestions(results);
        setShowAddressSuggestions(results.length > 0);

        if (!results.length) {
          if (selectFirst) {
            setCoverage({
              allowed: false,
              message: "Address / location not found. Try another search.",
              ok: false
            });
          }
          return [];
        }

        if (selectFirst && results[0]) {
          skipNextAddressSuggestRef.current = true;
          setAddressQuery(results[0].name || q);
          setShowAddressSuggestions(false);
          await applyUserLocation(
            results[0].latitude,
            results[0].longitude,
            results[0].name || ""
          );
        }

        return results;
      } catch {
        setAddressSuggestions([]);
        setShowAddressSuggestions(false);
        if (selectFirst) {
          setCoverage({
            allowed: false,
            message: "Address search failed. Try again.",
            ok: false
          });
        }
        return [];
      } finally {
        setIsSearching(false);
      }
    },
    [activeBranch, applyUserLocation]
  );

  const handleAddressInputChange = (value) => {
    setAddressQuery(value);
    if (addressSuggestTimerRef.current) window.clearTimeout(addressSuggestTimerRef.current);
    if (skipNextAddressSuggestRef.current) {
      skipNextAddressSuggestRef.current = false;
      return;
    }
    const q = value.trim();
    if (q.length < 2) {
      setAddressSuggestions([]);
      setShowAddressSuggestions(false);
      return;
    }
    addressSuggestTimerRef.current = window.setTimeout(() => {
      void fetchAddressSuggestions(q);
    }, 350);
  };

  const handleSelectAddressSuggestion = async (suggestion) => {
    if (!suggestion) return;
    skipNextAddressSuggestRef.current = true;
    setAddressQuery(suggestion.name || addressQuery);
    setAddressSuggestions([]);
    setShowAddressSuggestions(false);
    await applyUserLocation(
      suggestion.latitude,
      suggestion.longitude,
      suggestion.name || suggestion.subtitle || ""
    );
  };

  const handleAddressSearch = async () => {
    await fetchAddressSuggestions(addressQuery, { selectFirst: true });
  };

  const handleSelectSavedAddress = async (
    address,
    { skipCartCheck = false } = {}
  ) => {
    if (!address?.id) return;
    const branchId = address.branchId || selectedBranchId;
    if (!branchId) return;

    if (
      !skipCartCheck &&
      cartCount > 0 &&
      branchId !== currentSelection?.branchId &&
      branchId !== selectedBranchId
    ) {
      setPendingBranchId(branchId);
      setPendingSavedAddress(address);
      setShowCartWarning(true);
      return;
    }

    setSelectedSavedAddressId(address.id);
    setSelectedBranchId(branchId);
    setSaveAddressOnConfirm(false);
    setSaveAddressLabel(address.label || "Home");
    setSaveAddressNotes(address.notes || "");
    skipNextAddressSuggestRef.current = true;
    const place =
      address.locationLabel ||
      address.selectedArea ||
      address.deliveryAddress ||
      "";
    setAddressQuery(place);
    setAddressSuggestions([]);
    setShowAddressSuggestions(false);

    if (address.latitude && address.longitude) {
      const applied = await applyUserLocation(
        address.latitude,
        address.longitude,
        place,
        { clearSavedSelection: false, branchId }
      );
      const allowed =
        orderMode === "pickup" || applied?.coverage?.allowed === true;
      if (allowed) {
        await commitConfirmedLocation({
          branchId,
          latitude: String(address.latitude),
          longitude: String(address.longitude),
          placeName: place,
          savedAddressId: address.id,
          coverageAllowed: true,
          skipSave: true
        });
      }
    }
  };

  const hasCustomerLocation = Boolean(userLat && userLng);
  // Delivery + Pick-up both require customer pin (GPS / search / map).
  // Delivery also requires in-coverage; pick-up only needs a valid location pin.
  const canConfirm =
    Boolean(selectedBranchId) &&
    hasCustomerLocation &&
    (orderMode === "pickup" || coverage?.allowed === true);

  const commitConfirmedLocation = async ({
    branchId = selectedBranchId,
    latitude = userLat,
    longitude = userLng,
    placeName = resolvedPlaceName,
    savedAddressId = selectedSavedAddressId,
    coverageAllowed = coverage?.allowed === true,
    skipSave = false
  } = {}) => {
    const branch =
      branches.find((b) => b.id === branchId) || activeBranch || null;
    if (!branch || !branchId || !latitude || !longitude || isConfirming) return;
    if (orderMode !== "pickup" && coverageAllowed !== true) return;
    if (cartCount > 0 && branchId !== currentSelection?.branchId) {
      setPendingBranchId(branchId);
      setShowCartWarning(true);
      return;
    }

    setIsConfirming(true);
    try {
      let resolvedName = placeName;
      if ((!resolvedName || resolvedName === branch.city) && latitude && longitude) {
        const geo = await reverseGeocodeLatLng(latitude, longitude);
        if (geo.ok && geo.result) {
          resolvedName = geo.result.shortName || geo.result.name || resolvedName;
          setResolvedPlaceName(resolvedName);
        }
      }

      const selectedArea =
        resolvedName ||
        addressQuery.trim() ||
        branch.city ||
        branch.area ||
        branch.name;
      const locationLabel = resolvedName || addressQuery.trim() || "";

      const selection = {
        branchId,
        branchName: branch.name,
        selectedArea,
        locationLabel,
        orderMode,
        latitude: latitude || "",
        longitude: longitude || "",
        allowed: orderMode === "pickup" ? true : coverageAllowed === true,
        savedAddressId: savedAddressId || ""
      };

      if (
        isLoggedIn &&
        saveAddressOnConfirm &&
        !skipSave &&
        !savedAddressId &&
        latitude &&
        longitude
      ) {
        const saveResult = await saveUserAddress({
          frontendDomainUrl: getPublicFrontendDomainUrl(),
          branchId,
          branchName: branch.name,
          latitude,
          longitude,
          selectedArea,
          locationLabel,
          label: saveAddressLabel || "Home",
          isDefault: savedAddresses.length === 0,
          notes: saveAddressNotes.trim()
        });
        if (saveResult.ok) {
          selection.savedAddressId = saveResult.address?.id || "";
          setSavedAddresses(saveResult.addresses || []);
          addToast?.(
            "Address Saved",
            saveResult.message || "Delivery address saved for next time.",
            "success"
          );
        } else if (!saveResult.requiresLogin) {
          addToast?.(
            "Save Failed",
            saveResult.message || "Could not save address.",
            "error"
          );
        }
      }

      writeLocationSession(selection);
      onSelectBranch?.(selection);
      onClose?.();
    } finally {
      setIsConfirming(false);
    }
  };

  const handleConfirm = async () => {
    if (!canConfirm || !activeBranch || isConfirming) return;
    await commitConfirmedLocation();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-4">
      <style>{`
        .gmap-pin-tooltip.gmap-tip-light {
          background: #191919 !important;
          border: none !important;
          color: #fff !important;
          font-weight: 700 !important;
          font-size: 11px !important;
          border-radius: 8px !important;
          padding: 4px 8px !important;
        }
      `}</style>

      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={() => {
          if (!isFirstVisit) onClose();
        }}
      />

      {showCartWarning && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-red-200 bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-100 text-red-600">
              <Trash2 className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-black text-[#191919]">Clear cart & change branch?</h3>
            <p className="text-xs leading-relaxed text-neutral-600">
              Switching from <strong>{previousBranch?.name || "current branch"}</strong> clears{" "}
              <strong>{cartCount}</strong> cart item(s).
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowCartWarning(false);
                  setPendingBranchId(null);
                  setPendingSavedAddress(null);
                }}
                className="flex-1 rounded-2xl border border-[#EEE7DC] py-2.5 text-xs font-bold text-neutral-700"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={handleConfirmCartWarning}
                className="flex-1 rounded-2xl bg-[#E51B23] py-2.5 text-xs font-bold text-white"
              >
                Clear & switch
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="relative z-10 flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#E9E2D8] bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#E9E2D8] bg-[#FFF9EF] p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E51B23] text-white shadow-md">
              <MapPin className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-[#E51B23]">
                {config.name || "Restaurant"}
              </p>
              <h2 className="font-['Outfit'] text-xl font-black tracking-tight text-[#191919] sm:text-2xl">
                Choose branch & your location
              </h2>
              <p className="mt-0.5 text-xs text-[#777777] sm:text-sm">
                {orderMode === "pickup"
                  ? "Select a branch and set your current location — required even for pick-up."
                  : "Select a branch, then set your location so we can check delivery coverage."}
              </p>
            </div>
          </div>
          {!isFirstVisit && (
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E9E2D8] bg-white text-neutral-500"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 no-scrollbar sm:p-6">
          <div>
            <label className="mb-2 block text-xs font-black uppercase tracking-wider text-neutral-800">
              Order type
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#EEE7DC] bg-[#FAF6F0] p-1.5">
              <button
                type="button"
                onClick={() => {
                  setOrderMode("delivery");
                  setCoverage(null);
                  if (userLat && userLng && selectedBranchId) {
                    void runCoverageCheck(selectedBranchId, userLat, userLng);
                  }
                }}
                className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-black transition-all sm:text-sm ${
                  orderMode === "delivery"
                    ? "bg-[#E51B23] text-white shadow-md"
                    : "text-neutral-600 hover:bg-white/60"
                }`}
              >
                <Bike className="h-4 w-4" />
                Delivery
              </button>
              <button
                type="button"
                onClick={() => {
                  setOrderMode("pickup");
                  setCoverage(
                    userLat && userLng
                      ? { allowed: true, message: "Location set for pick-up.", ok: true }
                      : null
                  );
                }}
                className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-black transition-all sm:text-sm ${
                  orderMode === "pickup"
                    ? "bg-[#191919] text-white shadow-md"
                    : "text-neutral-600 hover:bg-white/60"
                }`}
              >
                <ShoppingBag className="h-4 w-4" />
                Pick-Up
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search branches by city, code, or address..."
              className="w-full rounded-2xl border border-[#E9E2D8] bg-[#FAF6F0] py-2.5 pl-10 pr-4 text-xs text-[#191919] focus:border-[#E51B23] focus:bg-white focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-black uppercase tracking-wider text-neutral-800">
                Branches {loadingBranches ? "" : `(${filteredBranches.length})`}
              </label>
            </div>

            {loadingBranches ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-[#E9E2D8] py-10 text-xs font-bold text-neutral-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading branches...
              </div>
            ) : filteredBranches.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E9E2D8] py-10 text-center">
                <AlertCircle className="mx-auto mb-2 h-8 w-8 text-neutral-400" />
                <p className="text-sm font-bold text-[#191919]">No branches found</p>
              </div>
            ) : (
              <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                {filteredBranches.map((branch) => {
                  const selected = branch.id === selectedBranchId;
                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => handleSelectBranchWithCartCheck(branch.id)}
                      className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                        selected
                          ? "border-[#E51B23] bg-[#FFF9EF] shadow-md ring-2 ring-[#E51B23]/15"
                          : "border-[#E9E2D8] bg-white hover:border-[#E51B23]/40"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                            selected
                              ? "bg-[#E51B23] text-white"
                              : "border-2 border-neutral-300 bg-white"
                          }`}
                        >
                          {selected ? <Check className="h-3.5 w-3.5" /> : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-extrabold text-[#191919]">{branch.name}</h3>
                            {branch.branchCode ? (
                              <span className="rounded-md bg-[#191919]/5 px-1.5 py-0.5 text-[10px] font-bold text-[#555]">
                                {branch.branchCode}
                              </span>
                            ) : null}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                                branch.isActive !== false
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {branch.isActive !== false ? "Active" : "Inactive"}
                            </span>
                          </div>
                          <p className="mt-1 flex items-start gap-1.5 text-xs text-[#555]">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E51B23]" />
                            <span>{branch.address || branch.city}</span>
                          </p>
                          <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-neutral-600">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {branch.openingTime} – {branch.closingTime}
                            </span>
                            {branch.serviceRadiusKm ? (
                              <span>Radius {branch.serviceRadiusKm} km</span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeBranch ? (
            <div className="space-y-3 rounded-2xl border border-[#E9E2D8] bg-[#FAF6F0] p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-neutral-800">
                    {orderMode === "pickup" ? "Your location (required for pick-up)" : "Delivery location (required)"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#777]">
                    {orderMode === "pickup"
                      ? "Tell us where you are now — use GPS, search, or tap the map."
                      : "Use GPS, search an address, or tap the map — location is required for delivery."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDetectLocation()}
                  disabled={isLocating}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E9E2D8] bg-white px-3 py-2 text-xs font-bold text-[#191919] disabled:opacity-50"
                >
                  {isLocating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E51B23]" />
                  ) : (
                    <Navigation className="h-3.5 w-3.5 text-[#E51B23]" />
                  )}
                  Use my GPS
                </button>
              </div>

              {isLoggedIn ? (
                <div className="space-y-2 rounded-xl border border-[#E9E2D8] bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-neutral-800">
                      <Bookmark className="h-3.5 w-3.5 text-[#E51B23]" />
                      Saved addresses
                    </p>
                    {loadingSavedAddresses ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E51B23]" />
                    ) : (
                      <span className="text-[11px] font-semibold text-[#777]">
                        {savedAddresses.length}
                      </span>
                    )}
                  </div>
                  {!loadingSavedAddresses && savedAddresses.length === 0 ? (
                    <p className="text-[11px] text-[#777]">
                      No saved addresses yet. Set a pin below and save it when you confirm.
                    </p>
                  ) : null}
                  {savedAddresses.length > 0 ? (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
                      {savedAddresses.map((address) => {
                        const selected = address.id === selectedSavedAddressId;
                        return (
                          <button
                            key={address.id}
                            type="button"
                            onClick={() => void handleSelectSavedAddress(address)}
                            className={`flex w-full items-start gap-2 rounded-xl border px-3 py-2.5 text-left transition-all ${
                              selected
                                ? "border-[#E51B23] bg-[#FFF9EF] ring-1 ring-[#E51B23]/20"
                                : "border-[#EEE7DC] bg-[#FAF6F0] hover:border-[#E51B23]/40"
                            }`}
                          >
                            <Home className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E51B23]" />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-extrabold text-[#191919]">
                                  {address.label || "Address"}
                                </span>
                                {address.isDefault ? (
                                  <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                    Default
                                  </span>
                                ) : null}
                              </span>
                              <span className="mt-0.5 block truncate text-[11px] text-[#555]">
                                {address.locationLabel ||
                                  address.selectedArea ||
                                  address.deliveryAddress}
                              </span>
                              {address.branchName ? (
                                <span className="mt-0.5 block text-[10px] font-semibold text-[#777]">
                                  {address.branchName}
                                </span>
                              ) : null}
                            </span>
                            {selected ? (
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E51B23]" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {!gpsSecureContext ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-semibold text-amber-900">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    This page is on HTTP, so phone GPS may be blocked. Use{" "}
                    <code className="rounded bg-white px-1">npm run dev:https</code> and open the
                    HTTPS URL, or tap the map / search to set your pin.
                  </span>
                </div>
              ) : null}

              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={addressQuery}
                    onChange={(e) => handleAddressInputChange(e.target.value)}
                    onFocus={() => {
                      if (addressSuggestions.length) setShowAddressSuggestions(true);
                    }}
                    onBlur={() => {
                      addressBlurTimerRef.current = window.setTimeout(() => {
                        setShowAddressSuggestions(false);
                      }, 180);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAddressSearch();
                      }
                      if (e.key === "Escape") {
                        setShowAddressSuggestions(false);
                      }
                    }}
                    placeholder="Search like Google Maps (area, street, landmark)..."
                    autoComplete="off"
                    className="w-full rounded-xl border border-[#E9E2D8] bg-white py-2.5 pl-9 pr-3 text-xs text-[#191919] focus:border-[#E51B23] focus:outline-none"
                  />
                  {showAddressSuggestions && addressSuggestions.length > 0 ? (
                    <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-56 overflow-y-auto rounded-xl border border-[#E9E2D8] bg-white shadow-lg">
                      {addressSuggestions.map((item) => (
                        <button
                          key={`${item.id || item.name}-${item.latitude}-${item.longitude}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void handleSelectAddressSuggestion(item)}
                          className="flex w-full items-start gap-2 border-b border-[#F0EBE3] px-3 py-2.5 text-left last:border-b-0 hover:bg-[#FFF9EF]"
                        >
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E51B23]" />
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold text-[#191919]">
                              {item.name}
                            </span>
                            {item.subtitle ? (
                              <span className="mt-0.5 block truncate text-[11px] text-[#777]">
                                {item.subtitle}
                              </span>
                            ) : null}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => void handleAddressSearch()}
                  disabled={isSearching || addressQuery.trim().length < 2}
                  className="rounded-xl bg-[#191919] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {isSearching ? "Searching..." : "Find"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl border border-[#E9E2D8] bg-white px-3 py-2">
                  <p className="text-[#777]">Your latitude</p>
                  <p className="font-mono font-bold text-[#191919]">{userLat || "—"}</p>
                </div>
                <div className="rounded-xl border border-[#E9E2D8] bg-white px-3 py-2">
                  <p className="text-[#777]">Your longitude</p>
                  <p className="font-mono font-bold text-[#191919]">{userLng || "—"}</p>
                </div>
              </div>

              {resolvedPlaceName ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs">
                  <p className="font-semibold text-emerald-800">Detected address</p>
                  <p className="mt-0.5 font-bold text-[#191919]">{resolvedPlaceName}</p>
                </div>
              ) : null}

              <LocationPickerMap
                branch={activeBranch}
                latitude={userLat}
                longitude={userLng}
                onPick={(point) => void applyUserLocation(point.latitude, point.longitude)}
              />

              {!hasCustomerLocation && !isChecking ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-900">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {orderMode === "pickup"
                      ? "Set your current location to continue with pick-up."
                      : "Set your current or delivery location to continue."}
                  </span>
                </div>
              ) : null}

              {isChecking ? (
                <div className="flex items-center gap-2 rounded-xl border border-[#E9E2D8] bg-white px-3 py-2.5 text-xs font-semibold text-neutral-600">
                  <Loader2 className="h-4 w-4 animate-spin text-[#E51B23]" />
                  Checking service area...
                </div>
              ) : null}

              {coverage && !isChecking ? (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                    coverage.allowed
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-red-200 bg-red-50 text-red-800"
                  }`}
                >
                  {coverage.allowed ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>
                    {coverage.allowed
                      ? coverage.message || "OK — we can serve this location."
                      : coverage.message || "Out of service / address location not found."}
                  </span>
                </div>
              ) : null}

              {isLoggedIn && !selectedSavedAddressId && hasCustomerLocation ? (
                <div className="space-y-2 rounded-xl border border-[#E9E2D8] bg-white p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#191919]">
                    <input
                      type="checkbox"
                      checked={saveAddressOnConfirm}
                      onChange={(e) => setSaveAddressOnConfirm(e.target.checked)}
                      className="h-4 w-4 rounded border-[#CCC] text-[#E51B23] focus:ring-[#E51B23]"
                    />
                    Save this address for next time
                  </label>
                  {saveAddressOnConfirm ? (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {ADDRESS_LABELS.map((label) => (
                          <button
                            key={label}
                            type="button"
                            onClick={() => setSaveAddressLabel(label)}
                            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all ${
                              saveAddressLabel === label
                                ? "bg-[#E51B23] text-white"
                                : "border border-[#E9E2D8] bg-[#FAF6F0] text-[#555]"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={saveAddressNotes}
                        onChange={(e) => setSaveAddressNotes(e.target.value)}
                        placeholder="Notes (optional) — e.g. Gate 2 pe call karna"
                        className="w-full rounded-xl border border-[#E9E2D8] bg-[#FAF6F0] px-3 py-2 text-xs text-[#191919] focus:border-[#E51B23] focus:bg-white focus:outline-none"
                      />
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-col items-center justify-between gap-3 border-t border-[#E9E2D8] bg-[#FFF9EF] p-4 sm:flex-row sm:p-5">
          <div className="text-center text-xs text-[#555] sm:text-left">
            {activeBranch ? (
              <>
                Ordering from:{" "}
                <strong className="text-[#191919]">
                  {activeBranch.name} · {orderMode === "pickup" ? "Pick-Up" : "Delivery"}
                </strong>
              </>
            ) : (
              "Select a branch to continue"
            )}
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            {!isFirstVisit && (
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-full border border-[#E9E2D8] bg-white px-4 py-2.5 text-xs font-bold text-[#555] sm:flex-none"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={!canConfirm || isConfirming}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#E51B23] px-6 py-2.5 text-xs font-extrabold text-white shadow-glow-red transition-all hover:-translate-y-0.5 hover:bg-[#B90F16] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:text-sm"
            >
              <span>{isConfirming ? "Saving..." : "Confirm location"}</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export { LocationModal };
