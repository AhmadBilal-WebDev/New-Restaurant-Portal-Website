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

function numberValue(row, keys, fallback = 0) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return fallback;
}

function apiMessage(data, fallback) {
  const record = asRecord(data);
  if (!record) return fallback;
  return textValue(record, ["message", "error", "msg"]) || fallback;
}

/** Keep API method keys as-is (cash, card_swipe, jazzcash, easypaisa, card, wallet, other). */
function normalizeOrderPaymentMethod(method) {
  return String(method || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function normalizePaymentType(type) {
  const value = String(type || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (value === "online" || value === "pay_first" || value === "prepaid") return "online";
  if (value === "cod" || value === "cash" || value === "pay_on_delivery") return "cod";
  return value;
}

function withQuery(path, frontendDomainUrl) {
  const query = new URLSearchParams();
  if (frontendDomainUrl) query.set("frontendDomainUrl", frontendDomainUrl);
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

async function ordersFetch({
  path,
  method = "GET",
  body,
  frontendDomainUrl = getPublicFrontendDomainUrl(),
  requireAuth = true
} = {}) {
  const token = readCustomerToken();
  if (requireAuth && !token) {
    return {
      ok: false,
      status: 401,
      data: null,
      message: "Login required. Auth token missing.",
      orders: [],
      order: null
    };
  }

  try {
    const response = await fetch(withQuery(path, frontendDomainUrl), {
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
    const ok = response.ok && record.success !== false;
    return {
      ok,
      status: response.status,
      data,
      message: apiMessage(data, response.ok ? "OK" : "Request failed."),
      orders: extractOrders(data),
      order: extractOrder(data)
    };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      data: null,
      message: error instanceof Error ? error.message : "Network error",
      orders: [],
      order: null
    };
  }
}

function extractOrders(data) {
  const record = asRecord(data);
  if (!record) return [];
  if (Array.isArray(record.orders)) return record.orders.map(mapOrder).filter(Boolean);
  if (Array.isArray(record.data)) return record.data.map(mapOrder).filter(Boolean);
  if (Array.isArray(record.items) && record.items[0]?.orderId) {
    return record.items.map(mapOrder).filter(Boolean);
  }
  if (Array.isArray(data)) return data.map(mapOrder).filter(Boolean);
  const single = extractOrder(data);
  return single ? [single] : [];
}

function extractOrder(data) {
  const record = asRecord(data);
  if (!record) return null;
  if (asRecord(record.order)) return mapOrder(record.order);
  if (asRecord(record.data)) {
    const nested = asRecord(record.data);
    if (asRecord(nested.order)) return mapOrder(nested.order);
    if (textValue(nested, ["id", "_id", "orderId"])) return mapOrder(nested);
  }
  if (textValue(record, ["id", "_id", "orderId", "orderNumber"])) return mapOrder(record);
  return null;
}

function mapOrder(row) {
  const item = asRecord(row);
  if (!item) return null;
  const id = textValue(item, ["id", "_id", "orderId"]);
  const orderNumber = textValue(item, ["orderNumber", "orderId", "id", "_id"]) || id;
  if (!id && !orderNumber) return null;

  const items = (Array.isArray(item.items) ? item.items : []).map((raw, index) => {
    const line = asRecord(raw) || {};
    const product = asRecord(line.product) || {};
    const name =
      textValue(line, ["name", "productName"]) ||
      textValue(product, ["name"]) ||
      `Item ${index + 1}`;
    const quantity = Math.max(1, numberValue(line, ["quantity"], 1));
    const price = numberValue(line, ["unitPrice", "price", "lineTotal"], 0);
    return {
      name,
      quantity,
      price,
      productId: textValue(line, ["productId", "id"]) || textValue(product, ["id", "_id"]),
      image:
        textValue(line, ["image", "imageUrl", "photo"]) ||
        textValue(product, ["image", "imageUrl", "photo"]),
      variant: asRecord(line.variant),
      addons: Array.isArray(line.addons) ? line.addons : [],
      extras: Array.isArray(line.extras) ? line.extras : [],
      notes: textValue(line, ["notes", "specialInstructions"]),
      lineTotal: numberValue(line, ["lineTotal", "totalPrice"], price * quantity)
    };
  });

  const statusHistory = Array.isArray(item.statusHistory)
    ? item.statusHistory.map((entry, index) => {
        const row = asRecord(entry) || {};
        return {
          id: textValue(row, ["id", "_id"]) || `hist-${index}`,
          status: textValue(row, ["status", "orderStatus"]) || "",
          note: textValue(row, ["note", "message"]),
          at: textValue(row, ["at", "createdAt", "updatedAt", "time"])
        };
      })
    : [];

  return {
    id: id || orderNumber,
    orderId: id || orderNumber,
    orderNumber,
    status: textValue(item, ["status", "orderStatus"]) || "received",
    createdAt:
      textValue(item, ["createdAt", "placedAt", "updatedAt"]) || new Date().toISOString(),
    total: numberValue(item, ["grandTotal", "total", "checkoutGrandTotal"], 0),
    grandTotal: numberValue(item, ["grandTotal", "total"], 0),
    subtotal: numberValue(item, ["subtotal", "itemsSubtotal"], 0),
    deliveryFee: numberValue(item, ["deliveryFee"], 0),
    tax: numberValue(item, ["taxTotal", "tax"], 0),
    currency: textValue(item, ["currency"]) || "PKR",
    orderMode: textValue(item, ["orderMode", "fulfillmentType"]) || "delivery",
    paymentType: textValue(item, ["paymentType"]) || "",
    paymentMethod: textValue(item, ["paymentMethod"]) || "",
    paymentStatus: textValue(item, ["paymentStatus"]) || "",
    payFirst: item.payFirst === true,
    deliveryAddress: textValue(item, ["deliveryAddress", "address", "customerAddress"]),
    selectedArea: textValue(item, ["selectedArea"]),
    customerName: textValue(item, ["customerName", "name"]),
    customerPhone: textValue(item, ["customerPhone", "contactNumber", "phone"]),
    customerEmail: textValue(item, ["customerEmail", "email"]),
    branchId: textValue(item, ["branchId"]),
    branchName: textValue(item, ["branchName"]),
    notes: textValue(item, ["notes"]),
    assignedRiderId: textValue(item, ["assignedRiderId", "riderId"]),
    assignedRiderName: textValue(item, ["assignedRiderName", "riderName"]),
    assignedRiderPhone: textValue(item, ["assignedRiderPhone", "riderPhone"]),
    assignedRiderImage:
      textValue(item, [
        "assignedRiderImage",
        "riderImage",
        "riderPhoto",
        "riderProfilePitcher",
        "riderProfilePicture"
      ]) ||
      textValue(asRecord(item.rider), [
        "profilePitcher",
        "profilePicture",
        "avatar",
        "image",
        "photo"
      ]) ||
      "",
    estimatedMinutes: numberValue(item, ["estimatedMinutes", "etaMinutes", "eta"], 0) || 35,
    latitude: textValue(item, ["latitude"]) || "",
    longitude: textValue(item, ["longitude"]) || "",
    pickupLatitude: textValue(item, ["pickupLatitude"]) || "",
    pickupLongitude: textValue(item, ["pickupLongitude"]) || "",
    trackingActive: item.trackingActive === true,
    riderLocation: asRecord(item.riderLocation) || null,
    deliveryRoute: asRecord(item.deliveryRoute) || null,
    statusHistory,
    items,
    raw: item
  };
}

function buildPlaceOrderItems(items = []) {
  return (Array.isArray(items) ? items : [])
    .map((raw) => {
      const item = asRecord(raw) || {};
      const productId =
        textValue(item, ["productId", "id"]) ||
        textValue(asRecord(item.product), ["id", "productId"]);
      if (!productId) return null;

      const variantId =
        textValue(item, ["variantId"]) ||
        textValue(asRecord(item.variant), ["variantId", "id", "_id"]);

      const modifiers = [
        ...(Array.isArray(item.addons) ? item.addons : []),
        ...(Array.isArray(item.selectedAddons) ? item.selectedAddons : [])
      ];
      const addons = modifiers
        .filter((row) => !asRecord(row)?.isExtra)
        .map((addon) => {
          const row = asRecord(addon) || {};
          const addonId = textValue(row, ["addonId", "id", "_id"]);
          if (!addonId) return null;
          return {
            addonId,
            quantity: Math.max(1, numberValue(row, ["quantity"], 1))
          };
        })
        .filter(Boolean);

      const extras = [
        ...(Array.isArray(item.extras) ? item.extras : []),
        ...(Array.isArray(item.selectedExtras) ? item.selectedExtras : []),
        ...modifiers.filter((row) => asRecord(row)?.isExtra === true)
      ]
        .map((extra) => {
          const row = asRecord(extra) || {};
          const extraId = textValue(row, ["extraId", "id", "_id"]);
          if (!extraId) return null;
          return {
            extraId,
            quantity: Math.max(1, numberValue(row, ["quantity"], 1))
          };
        })
        .filter(Boolean);

      const payload = {
        productId,
        quantity: Math.max(1, numberValue(item, ["quantity"], 1)),
        notes: textValue(item, ["notes", "specialInstructions"]) || ""
      };
      if (variantId) payload.variantId = variantId;
      if (addons.length) payload.addons = addons;
      if (extras.length) payload.extras = extras;
      return payload;
    })
    .filter(Boolean);
}

/**
 * Build place-order body for POST /api/restaurant/user/orders.
 * Prepared checkout path:
 * { frontendDomainUrl, useCheckout: true, paymentType, paymentMethod }
 */
function buildPlaceOrderPayload({
  checkoutResponse = null,
  requestPayload = null,
  items = [],
  useCheckout = true,
  frontendDomainUrl = getPublicFrontendDomainUrl(),
  paymentType = "",
  paymentMethod = ""
} = {}) {
  const checkout = asRecord(checkoutResponse) || {};
  const prepared =
    checkout.checkoutAllowed === true ||
    checkout.checkout?.isReady === true ||
    checkout.cart?.checkout?.isReady === true;

  const fromApi =
    asRecord(checkout.placeOrderPayload) || asRecord(checkout.testPlaceOrderBody) || {};
  const resolvedType =
    normalizePaymentType(paymentType) ||
    normalizePaymentType(fromApi.paymentType) ||
    "cod";
  const resolvedMethod =
    normalizeOrderPaymentMethod(paymentMethod) ||
    normalizeOrderPaymentMethod(fromApi.paymentMethod) ||
    (resolvedType === "cod" ? "cash" : "");

  if (useCheckout && prepared) {
    return {
      frontendDomainUrl: String(
        fromApi.frontendDomainUrl || frontendDomainUrl || ""
      ).trim(),
      useCheckout: true,
      paymentType: resolvedType,
      paymentMethod: resolvedMethod
    };
  }

  const req = asRecord(requestPayload) || {};
  const sourceItems = items.length
    ? items
    : Array.isArray(checkout.items)
      ? checkout.items
      : Array.isArray(checkout.checkout?.items)
        ? checkout.checkout.items
        : Array.isArray(checkout.cart?.items)
          ? checkout.cart.items
          : [];

  return {
    frontendDomainUrl: String(frontendDomainUrl || "").trim(),
    branchId: textValue(req, ["branchId"]) || textValue(checkout.branch, ["id"]),
    branchName: textValue(req, ["branchName"]) || textValue(checkout.branch, ["name"]),
    latitude:
      textValue(req, ["latitude"]) ||
      textValue(checkout.fulfillment?.customerLocation, ["latitude"]),
    longitude:
      textValue(req, ["longitude"]) ||
      textValue(checkout.fulfillment?.customerLocation, ["longitude"]),
    orderMode:
      textValue(req, ["orderMode"]) ||
      textValue(checkout.fulfillment, ["orderMode"]) ||
      "delivery",
    selectedArea:
      textValue(req, ["selectedArea"]) || textValue(checkout.fulfillment, ["selectedArea"]),
    deliveryAddress:
      textValue(req, ["deliveryAddress"]) ||
      textValue(checkout.fulfillment, ["deliveryAddress"]),
    paymentType: resolvedType,
    paymentMethod: resolvedMethod,
    deliveryFee: numberValue(
      req,
      ["deliveryFee"],
      numberValue(checkout.priceSummary, ["deliveryFee"], 0)
    ),
    notes: textValue(req, ["notes"]) || textValue(checkout.fulfillment, ["notes"]),
    items: buildPlaceOrderItems(sourceItems)
  };
}

async function placeUserOrder(payload, frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const body = payload || {};
  const result = await ordersFetch({
    path: "/api/restaurant/user/orders",
    method: "POST",
    body,
    frontendDomainUrl: body.frontendDomainUrl || frontendDomainUrl,
    requireAuth: true
  });
  const record = asRecord(result.data) || {};
  return {
    ...result,
    cartCleared: record.cartCleared === true,
    payment: asRecord(record.payment),
    placedFrom: textValue(record, ["placedFrom"]) || ""
  };
}

async function getUserOrders(frontendDomainUrl = getPublicFrontendDomainUrl()) {
  return ordersFetch({
    path: "/api/restaurant/user/orders",
    method: "GET",
    frontendDomainUrl,
    requireAuth: true
  });
}

async function getUserOrderById(orderId, frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const id = String(orderId || "").trim();
  if (!id) {
    return {
      ok: false,
      status: 400,
      data: null,
      message: "Order id is required.",
      orders: [],
      order: null
    };
  }
  return ordersFetch({
    path: `/api/restaurant/user/orders/${encodeURIComponent(id)}`,
    method: "GET",
    frontendDomainUrl,
    requireAuth: true
  });
}

export {
  buildPlaceOrderItems,
  buildPlaceOrderPayload,
  getUserOrderById,
  getUserOrders,
  mapOrder,
  placeUserOrder
};
