import { getPublicFrontendDomainUrl } from "./catalogApi";
import { readCustomerToken } from "./customerAuthApi";

function asRecord(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  return null;
}

function textValue(row, keys) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function boolValue(row, keys, fallback = false) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const lower = value.trim().toLowerCase();
      if (["true", "1", "yes"].includes(lower)) return true;
      if (["false", "0", "no"].includes(lower)) return false;
    }
  }
  return fallback;
}

function apiMessage(data, fallback) {
  const record = asRecord(data);
  if (!record) return fallback;
  return textValue(record, ["message", "error", "msg"]) || fallback;
}

function mapAddress(value) {
  const row = asRecord(value);
  if (!row) return null;
  const id = textValue(row, ["id", "_id", "addressId"]);
  if (!id) return null;
  const selectedArea = textValue(row, ["selectedArea", "deliveryAddress", "area"]);
  const locationLabel =
    textValue(row, ["locationLabel", "labelText"]) || selectedArea;
  return {
    id,
    branchId: textValue(row, ["branchId"]),
    branchName: textValue(row, ["branchName"]),
    latitude: textValue(row, ["latitude", "lat"]),
    longitude: textValue(row, ["longitude", "lng", "lon"]),
    selectedArea,
    locationLabel,
    deliveryAddress:
      textValue(row, ["deliveryAddress"]) || selectedArea || locationLabel,
    label: textValue(row, ["label"]) || "Home",
    notes: textValue(row, ["notes"]),
    isDefault: boolValue(row, ["isDefault", "default"], false),
    createdAt: textValue(row, ["createdAt"]),
    updatedAt: textValue(row, ["updatedAt"])
  };
}

function extractAddresses(data) {
  const record = asRecord(data);
  if (!record) return [];
  const list = Array.isArray(record.addresses)
    ? record.addresses
    : Array.isArray(record.data)
      ? record.data
      : Array.isArray(record.items)
        ? record.items
        : [];
  return list.map(mapAddress).filter(Boolean);
}

function withQuery(path, frontendDomainUrl) {
  const query = new URLSearchParams();
  if (frontendDomainUrl) query.set("frontendDomainUrl", frontendDomainUrl);
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

async function addressesFetch({
  path,
  method = "GET",
  body,
  frontendDomainUrl = getPublicFrontendDomainUrl(),
  includeDomainInQuery = true,
  requireAuth = true
} = {}) {
  const token = readCustomerToken();
  if (requireAuth && !token) {
    return {
      ok: false,
      status: 401,
      data: null,
      message: "Login required. Auth token missing.",
      addresses: [],
      address: null,
      count: 0,
      requiresLogin: true
    };
  }

  const url = includeDomainInQuery ? withQuery(path, frontendDomainUrl) : path;

  try {
    const response = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store"
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    const record = asRecord(data) || {};
    const addresses = extractAddresses(data);
    const address =
      mapAddress(record.address) ||
      mapAddress(record.data) ||
      (addresses.length === 1 ? addresses[0] : null);
    const ok = response.ok && record.success !== false;

    return {
      ok,
      status: response.status,
      data,
      message: apiMessage(
        data,
        response.ok ? "OK" : "Request failed."
      ),
      addresses,
      address,
      count:
        typeof record.count === "number" ? record.count : addresses.length,
      requiresLogin: record.requiresLogin === true || response.status === 401
    };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      data: null,
      message:
        error instanceof Error ? error.message : "Addresses API is not reachable.",
      addresses: [],
      address: null,
      count: 0,
      requiresLogin: false
    };
  }
}

function buildAddressPayload(input = {}, frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const row = asRecord(input) || {};
  return {
    frontendDomainUrl:
      textValue(row, ["frontendDomainUrl"]) || frontendDomainUrl,
    branchId: textValue(row, ["branchId"]),
    branchName: textValue(row, ["branchName"]),
    latitude: textValue(row, ["latitude", "lat"]),
    longitude: textValue(row, ["longitude", "lng", "lon"]),
    selectedArea: textValue(row, ["selectedArea", "deliveryAddress", "area"]),
    locationLabel:
      textValue(row, ["locationLabel"]) ||
      textValue(row, ["selectedArea", "deliveryAddress"]),
    label: textValue(row, ["label"]) || "Home",
    isDefault: boolValue(row, ["isDefault", "default"], false),
    ...(textValue(row, ["notes"]) ? { notes: textValue(row, ["notes"]) } : {})
  };
}

async function getUserAddresses(frontendDomainUrl = getPublicFrontendDomainUrl()) {
  return addressesFetch({
    path: "/api/restaurant/user/addresses",
    method: "GET",
    frontendDomainUrl,
    requireAuth: true
  });
}

async function saveUserAddress(payload, frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const body = buildAddressPayload(payload, frontendDomainUrl);
  return addressesFetch({
    path: "/api/restaurant/user/addresses",
    method: "POST",
    body,
    frontendDomainUrl: body.frontendDomainUrl || frontendDomainUrl,
    requireAuth: true
  });
}

async function updateUserAddress(
  addressId,
  payload,
  frontendDomainUrl = getPublicFrontendDomainUrl()
) {
  const id = String(addressId || "").trim();
  if (!id) {
    return {
      ok: false,
      status: 400,
      data: null,
      message: "Address id is required.",
      addresses: [],
      address: null,
      count: 0,
      requiresLogin: false
    };
  }
  const body = buildAddressPayload(payload, frontendDomainUrl);
  return addressesFetch({
    path: `/api/restaurant/user/addresses/${encodeURIComponent(id)}`,
    method: "PUT",
    body,
    frontendDomainUrl: body.frontendDomainUrl || frontendDomainUrl,
    requireAuth: true
  });
}

async function deleteUserAddress(
  addressId,
  frontendDomainUrl = getPublicFrontendDomainUrl()
) {
  const id = String(addressId || "").trim();
  if (!id) {
    return {
      ok: false,
      status: 400,
      data: null,
      message: "Address id is required.",
      addresses: [],
      address: null,
      count: 0,
      requiresLogin: false
    };
  }
  return addressesFetch({
    path: `/api/restaurant/user/addresses/${encodeURIComponent(id)}`,
    method: "DELETE",
    body: { frontendDomainUrl },
    frontendDomainUrl,
    requireAuth: true
  });
}

export {
  buildAddressPayload,
  deleteUserAddress,
  getUserAddresses,
  mapAddress,
  saveUserAddress,
  updateUserAddress
};
