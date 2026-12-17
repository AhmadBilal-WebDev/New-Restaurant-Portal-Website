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

function extractCart(data) {
  const record = asRecord(data);
  if (!record) return null;
  if (asRecord(record.cart)) return asRecord(record.cart);
  if (asRecord(record.data)) {
    const nested = asRecord(record.data);
    if (asRecord(nested.cart)) return asRecord(nested.cart);
    if (Array.isArray(nested.items)) return nested;
  }
  if (Array.isArray(record.items)) return record;
  return null;
}

function withQuery(path, frontendDomainUrl) {
  const query = new URLSearchParams();
  if (frontendDomainUrl) query.set("frontendDomainUrl", frontendDomainUrl);
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

async function cartFetch({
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
      cart: null,
      items: [],
      summary: null,
      requiresLogin: true,
      order: null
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
    const cart = extractCart(data);
    const ok = response.ok && record.success !== false;

    return {
      ok,
      status: response.status,
      data,
      message: apiMessage(
        data,
        response.ok ? "OK" : "Request failed."
      ),
      cart,
      items: mapServerCartToLocalItems(cart),
      summary: mapCartSummary(cart),
      requiresLogin: record.requiresLogin === true,
      order: asRecord(record.order) || asRecord(record.data?.order) || null
    };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      data: null,
      message: error instanceof Error ? error.message : "Network error",
      cart: null,
      items: [],
      summary: null,
      requiresLogin: false,
      order: null
    };
  }
}

/** Backend cart APIs expect 24-char Mongo ObjectIds — reject synthetic catalog fallbacks. */
function isMongoObjectId(value) {
  return typeof value === "string" && /^[a-fA-F0-9]{24}$/.test(value.trim());
}

/** Resolve variant id from a product + selected size/name. */
function resolveVariantId(product, selectedBun) {
  const selected = asRecord(product?.selectedVariant);
  if (selected) {
    const id = textValue(selected, ["id", "variantId", "_id"]);
    if (isMongoObjectId(id)) return id;
  }
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  if (selectedBun) {
    const match = variants.find((row) => {
      const name = textValue(row, ["name", "size", "title"]);
      return name && name.toLowerCase() === String(selectedBun).toLowerCase();
    });
    if (match) {
      const id = textValue(match, ["id", "variantId", "_id"]);
      if (isMongoObjectId(id)) return id;
    }
  }
  const explicit = textValue(product, ["variantId"]);
  if (isMongoObjectId(explicit)) return explicit;
  // Do not auto-pick variants[0] — products without a chosen variant must omit variantId.
  return "";
}

/**
 * Resolve a positive unit price from guest cart line (variant + addons aware).
 */
function resolveCartLineUnitPrice(item) {
  const product = asRecord(item?.product) || {};
  const selectedVariant =
    asRecord(product.selectedVariant) ||
    asRecord(item?.selectedVariant) ||
    null;

  const selectedBun =
    typeof item?.selectedBun === "string"
      ? item.selectedBun
      : typeof item?.selectedVariant === "string"
        ? item.selectedVariant
        : selectedVariant
          ? textValue(selectedVariant, ["name", "size", "title"])
          : "";

  const variants = Array.isArray(product.variants) ? product.variants : [];
  const matchedVariant =
    selectedVariant ||
    (selectedBun
      ? variants.find((row) => {
          const name = textValue(row, ["name", "size", "title"]);
          return name && name.toLowerCase() === selectedBun.toLowerCase();
        })
      : null) ||
    variants[0] ||
    null;

  const storedUnit = numberValue(item, ["unitPrice"], 0);
  if (storedUnit > 0) return storedUnit;

  const storedTotal = numberValue(item, ["totalPrice"], 0);
  const qty = Math.max(1, numberValue(item, ["quantity"], 1));
  if (storedTotal > 0) return storedTotal / qty;

  const variantPrice = numberValue(matchedVariant, ["price", "sellingPrice"], 0);
  const productPrice = numberValue(product, ["price", "sellingPrice"], 0);
  const basePrice = variantPrice > 0 ? variantPrice : productPrice;

  const addons = Array.isArray(item?.selectedAddons) ? item.selectedAddons : [];
  const addonsPrice = addons.reduce((sum, addon) => {
    const row = asRecord(addon) || {};
    const price = numberValue(row, ["price", "unitPrice"], 0);
    const addonQty = Math.max(1, numberValue(row, ["quantity", "qty"], 1));
    return sum + price * addonQty;
  }, 0);

  return Math.max(0, basePrice + addonsPrice);
}

function resolveCartLineVariantId(item) {
  const product = asRecord(item?.product) || {};
  const fromItem = textValue(item, ["variantId"]);
  if (isMongoObjectId(fromItem)) return fromItem;

  const selectedBun =
    typeof item?.selectedBun === "string"
      ? item.selectedBun
      : typeof item?.selectedVariant === "string"
        ? item.selectedVariant
        : asRecord(item?.selectedVariant)
          ? textValue(item.selectedVariant, ["name", "size", "title"])
          : "";

  const resolved =
    resolveVariantId(product, selectedBun) ||
    textValue(asRecord(product.selectedVariant), ["id", "variantId", "_id"]);
  return isMongoObjectId(resolved) ? resolved : "";
}

/** Collect known extra ObjectIds from the product snapshot on a guest cart line. */
function collectProductExtraIds(product) {
  const row = asRecord(product) || {};
  const lists = [row.extras, row.availableExtras, row.selectedExtras];
  const ids = new Set();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const id = textValue(asRecord(entry), ["extraId", "id", "_id"]);
      if (isMongoObjectId(id)) ids.add(id);
    }
  }
  return ids;
}

/**
 * Build POST /cart/sync payload from localStorage / in-memory guest cart.
 * Contract:
 * {
 *   frontendDomainUrl, branchId, branchName,
 *   items: [{ productId, variantId?, quantity, notes, addons:[{addonId,quantity}], extras:[{extraId,quantity}] }]
 * }
 */
function buildCartSyncPayload({
  cartItems = [],
  branchId = "",
  branchName = "",
  frontendDomainUrl = getPublicFrontendDomainUrl()
} = {}) {
  const items = (Array.isArray(cartItems) ? cartItems : [])
    .map((item) => {
      const product = asRecord(item?.product) || {};
      const productId =
        textValue(product, ["id", "productId"]) || textValue(item, ["productId"]);
      if (!isMongoObjectId(productId)) return null;

      const knownExtraIds = collectProductExtraIds(product);
      for (const extra of Array.isArray(item?.selectedExtras) ? item.selectedExtras : []) {
        const id = textValue(asRecord(extra), ["extraId", "id", "_id"]);
        if (isMongoObjectId(id)) knownExtraIds.add(id);
      }

      const modifiers = [
        ...(Array.isArray(item.selectedAddons) ? item.selectedAddons : []),
        ...(Array.isArray(item.selectedExtras) ? item.selectedExtras : []).map((extra) => ({
          ...extra,
          isExtra: true
        }))
      ];

      const seenAddon = new Set();
      const seenExtra = new Set();
      const addons = [];
      const extras = [];

      for (const mod of modifiers) {
        const row = asRecord(mod) || {};
        const id = textValue(row, ["addonId", "extraId", "id", "_id"]);
        if (!isMongoObjectId(id)) continue;
        const qty = Math.max(1, numberValue(row, ["quantity", "qty"], 1));
        const asExtra =
          row.isExtra === true ||
          Boolean(textValue(row, ["extraId"])) ||
          knownExtraIds.has(id);

        if (asExtra) {
          if (seenExtra.has(id)) continue;
          seenExtra.add(id);
          extras.push({ extraId: id, quantity: qty });
        } else {
          if (seenAddon.has(id)) continue;
          seenAddon.add(id);
          addons.push({ addonId: id, quantity: qty });
        }
      }

      const variantId = resolveCartLineVariantId(item);
      const row = {
        productId,
        quantity: Math.max(1, numberValue(item, ["quantity"], 1)),
        notes: textValue(item, ["specialInstructions", "notes"]) || "",
        addons,
        extras
      };
      if (variantId) row.variantId = variantId;
      return row;
    })
    .filter(Boolean);

  return {
    frontendDomainUrl: String(frontendDomainUrl || "").trim(),
    branchId: String(branchId || "").trim(),
    branchName: String(branchName || "").trim(),
    items
  };
}

/**
 * Build POST /cart/items payload for authenticated add-to-cart.
 * Matches Postman contract: addons[{addonId,quantity}] + extras[{extraId,quantity}].
 * ProductDetailModal merges extras into selectedAddons with isExtra:true — split them here.
 */
function buildAddCartItemPayload({
  product,
  quantity = 1,
  selectedBun,
  selectedAddons = [],
  selectedExtras = [],
  specialInstructions = "",
  branchId = "",
  branchName = "",
  frontendDomainUrl = getPublicFrontendDomainUrl()
} = {}) {
  const productId =
    textValue(product, ["id", "productId", "_id"]) ||
    textValue(asRecord(product?.product), ["id", "productId"]);
  const variantId =
    (isMongoObjectId(textValue(product, ["variantId"]))
      ? textValue(product, ["variantId"])
      : "") || resolveVariantId(product, selectedBun);

  const modifiers = [
    ...(Array.isArray(selectedAddons) ? selectedAddons : []),
    ...(Array.isArray(selectedExtras) ? selectedExtras : []).map((extra) => ({
      ...extra,
      isExtra: true
    }))
  ];

  const addons = modifiers
    .filter((row) => !asRecord(row)?.isExtra)
    .map((addon) => {
      const row = asRecord(addon) || {};
      const addonId = textValue(row, ["addonId", "id", "_id"]);
      if (!isMongoObjectId(addonId)) return null;
      return {
        addonId,
        quantity: Math.max(1, numberValue(row, ["quantity", "qty"], 1))
      };
    })
    .filter(Boolean);

  const extras = modifiers
    .filter((row) => asRecord(row)?.isExtra === true)
    .map((extra) => {
      const row = asRecord(extra) || {};
      const extraId = textValue(row, ["extraId", "id", "_id"]);
      if (!isMongoObjectId(extraId)) return null;
      return {
        extraId,
        quantity: Math.max(1, numberValue(row, ["quantity", "qty"], 1))
      };
    })
    .filter(Boolean);

  const payload = {
    frontendDomainUrl: String(frontendDomainUrl || "").trim(),
    branchId: String(branchId || "").trim(),
    branchName: String(branchName || "").trim(),
    productId,
    quantity: Math.max(1, Number(quantity) || 1),
    notes: String(specialInstructions || "").trim()
  };

  if (variantId) payload.variantId = variantId;
  if (addons.length) payload.addons = addons;
  if (extras.length) payload.extras = extras;

  return payload;
}

/** Cart-level totals / checkout snapshot from GET /cart. */
function mapCartSummary(cart) {
  const record = asRecord(cart);
  if (!record) return null;
  const checkout = asRecord(record.checkout) || {};
  return {
    id: textValue(record, ["id", "_id"]),
    merchantId: textValue(record, ["merchantId"]),
    customerId: textValue(record, ["customerId"]),
    branchId: textValue(record, ["branchId"]),
    branchName: textValue(record, ["branchName"]),
    uniqueItemsCount: numberValue(record, ["uniqueItemsCount"], 0),
    itemsCount: numberValue(record, ["itemsCount"], 0),
    subtotal: numberValue(record, ["subtotal"], 0),
    taxTotal: numberValue(record, ["taxTotal"], 0),
    grandTotal: numberValue(record, ["grandTotal"], 0),
    currency: textValue(record, ["currency"]) || "PKR",
    updatedAt: textValue(record, ["updatedAt"]),
    createdAt: textValue(record, ["createdAt"]),
    checkout: {
      isReady: checkout.isReady === true,
      orderMode: textValue(checkout, ["orderMode"]),
      paymentMethod: textValue(checkout, ["paymentMethod"]),
      selectedArea: textValue(checkout, ["selectedArea"]),
      latitude: textValue(checkout, ["latitude"]),
      longitude: textValue(checkout, ["longitude"]),
      deliveryAddress: textValue(checkout, ["deliveryAddress"]),
      deliveryFee: numberValue(checkout, ["deliveryFee"], 0),
      discountTotal: numberValue(checkout, ["discountTotal"], 0),
      checkoutGrandTotal: numberValue(checkout, ["checkoutGrandTotal"], 0),
      notes: textValue(checkout, ["notes"]),
      preparedAt: checkout.preparedAt ?? null
    }
  };
}

function mapCartAddon(row, index = 0) {
  const record = asRecord(row);
  if (!record) return null;
  const id = textValue(record, ["addonId", "id", "_id"]) || `addon-${index}`;
  const name = textValue(record, ["name", "title"]);
  if (!name) return null;
  const quantity = Math.max(1, numberValue(record, ["quantity", "qty"], 1));
  const price = numberValue(record, ["price", "unitPrice"], 0);
  return {
    id,
    addonId: isMongoObjectId(textValue(record, ["addonId", "id", "_id"]))
      ? textValue(record, ["addonId", "id", "_id"])
      : id,
    name,
    price,
    quantity,
    lineTotal: numberValue(record, ["lineTotal"], price * quantity)
  };
}

function mapCartExtra(row, index = 0) {
  const record = asRecord(row);
  if (!record) return null;
  const id = textValue(record, ["extraId", "id", "_id"]) || `extra-${index}`;
  const name = textValue(record, ["name", "title"]);
  if (!name) return null;
  const quantity = Math.max(1, numberValue(record, ["quantity", "qty"], 1));
  const price = numberValue(record, ["price", "unitPrice"], 0);
  return {
    id,
    extraId: isMongoObjectId(textValue(record, ["extraId", "id", "_id"]))
      ? textValue(record, ["extraId", "id", "_id"])
      : id,
    name,
    price,
    quantity,
    lineTotal: numberValue(record, ["lineTotal"], price * quantity),
    isExtra: true
  };
}

/**
 * Map GET /cart response items into the storefront CartDrawer shape.
 * Keeps addons + extras (Postman contract) and merges them for UI with isExtra flags.
 */
function mapServerCartToLocalItems(cart) {
  const record = asRecord(cart);
  if (!record) return [];
  const list = Array.isArray(record.items) ? record.items : [];

  return list
    .map((raw, index) => {
      const item = asRecord(raw);
      if (!item) return null;
      // Never fall back to line `id` — that is the cart row id, not the product.
      const productId = textValue(item, ["productId"]);
      if (!productId) return null;

      const variant = asRecord(item.variant) || {};
      const variantId =
        textValue(item, ["variantId"]) ||
        textValue(variant, ["variantId", "id", "_id"]);
      const variantName =
        textValue(variant, ["name", "size"]) || textValue(item, ["variantName"]);
      const addons = (Array.isArray(item.addons) ? item.addons : [])
        .map((addon, addonIndex) => mapCartAddon(addon, addonIndex))
        .filter(Boolean);
      const extras = (Array.isArray(item.extras) ? item.extras : [])
        .map((extra, extraIndex) => mapCartExtra(extra, extraIndex))
        .filter(Boolean);

      const quantity = Math.max(1, numberValue(item, ["quantity"], 1));
      const basePrice = numberValue(item, ["basePrice"], 0);
      const discountPrice = numberValue(item, ["discountPrice"], 0);
      const unitPrice = numberValue(
        item,
        ["unitPrice", "discountPrice", "basePrice", "price"],
        0
      );
      const lineSubtotal = numberValue(item, ["lineSubtotal"], 0);
      const lineTax = numberValue(item, ["lineTax", "tax"], 0);
      const totalPrice = numberValue(
        item,
        ["lineTotal", "totalPrice"],
        lineSubtotal || unitPrice * quantity
      );
      const lineId = textValue(item, ["id", "_id"]) || `${productId}-${index}`;
      const selectedVariant =
        isMongoObjectId(variantId) || variantName
          ? {
              id: isMongoObjectId(variantId) ? variantId : undefined,
              variantId: isMongoObjectId(variantId) ? variantId : null,
              name: variantName || "",
              size: textValue(variant, ["size"]) || variantName || "",
              portion: textValue(variant, ["portion"]),
              price: numberValue(variant, ["price"], basePrice || unitPrice)
            }
          : null;

      return {
        cartItemId: lineId,
        product: {
          id: productId,
          name: textValue(item, ["name", "productName"]),
          image: textValue(item, ["image", "imageUrl", "photo"]),
          price: unitPrice,
          basePrice,
          discountPrice: discountPrice || undefined,
          sku: textValue(item, ["sku"]),
          category: textValue(item, ["categoryId", "category"]),
          categoryId: textValue(item, ["categoryId"]),
          slug: textValue(item, ["slug"]),
          selectedVariant
        },
        quantity,
        selectedBun: variantName || undefined,
        selectedCheese: undefined,
        selectedAddons: [...addons, ...extras],
        selectedExtras: extras,
        specialInstructions: textValue(item, ["notes", "specialInstructions"]),
        notes: textValue(item, ["notes", "specialInstructions"]),
        unitPrice,
        basePrice,
        discountPrice,
        lineSubtotal: lineSubtotal || totalPrice,
        lineTax,
        tax: numberValue(item, ["tax"], lineTax),
        totalPrice,
        lineTotal: totalPrice,
        variantId: isMongoObjectId(variantId) ? variantId : undefined,
        variant: selectedVariant,
        serverLineId: lineId,
        serverCartSynced: true
      };
    })
    .filter(Boolean);
}

function mapPaymentMethod(method) {
  const value = String(method || "cod")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

  if (
    value === "cod" ||
    value === "cash" ||
    value === "cash_on_delivery" ||
    value === "cashondelivery"
  ) {
    return "cod";
  }
  if (value === "card" || value === "card_on_delivery" || value === "pos") {
    return "card";
  }
  if (
    value === "wallet" ||
    value === "apple_pay" ||
    value === "online_wallet" ||
    value === "jazzcash" ||
    value === "easypaisa" ||
    value === "jazz_cash" ||
    value === "easy_paisa"
  ) {
    return "wallet";
  }
  if (value === "other") return "other";
  // API only allows: cod | card | wallet | other
  return "cod";
}

/**
 * Build checkout payload for POST /api/restaurant/user/checkout.
 * Payment is NOT sent here — select paymentType/method on the next page, then POST /orders.
 */
function buildCheckoutPayload({
  frontendDomainUrl = getPublicFrontendDomainUrl(),
  branchId = "",
  branchName = "",
  latitude = "",
  longitude = "",
  orderMode = "delivery",
  selectedArea = "",
  deliveryAddress = "",
  deliveryFee = 0,
  notes = "",
  customerName = "",
  customerContact = ""
} = {}) {
  const mode = String(orderMode || "delivery")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  const normalizedMode =
    mode === "pickup" || mode === "pick_up"
      ? "pickup"
      : mode === "dine_in" || mode === "dinein" || mode === "dine"
        ? "dine_in"
        : "delivery";

  const payload = {
    frontendDomainUrl: String(frontendDomainUrl || "").trim(),
    branchId: String(branchId || "").trim(),
    branchName: String(branchName || "").trim(),
    orderMode: normalizedMode,
    latitude: String(latitude ?? "").trim(),
    longitude: String(longitude ?? "").trim(),
    customerName: String(customerName || "").trim(),
    customerContact: String(customerContact || "").trim(),
    notes: String(notes || "").trim()
  };

  // Delivery-only fields (Postman: pickup / dine_in omit these).
  if (normalizedMode === "delivery") {
    payload.selectedArea = String(selectedArea || "").trim();
    payload.deliveryAddress = String(deliveryAddress || "").trim();
    payload.deliveryFee = Number(deliveryFee) || 0;
  }

  return payload;
}

async function syncUserCart(payload, frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const domain = String(frontendDomainUrl || getPublicFrontendDomainUrl() || "").trim();
  const incoming = asRecord(payload) || {};
  const body = {
    ...incoming,
    frontendDomainUrl: textValue(incoming, ["frontendDomainUrl"]) || domain
  };

  const result = await cartFetch({
    path: "/api/restaurant/user/cart/sync",
    method: "POST",
    body,
    frontendDomainUrl: domain,
    includeDomainInQuery: true
  });

  const record = asRecord(result.data) || {};
  return {
    ...result,
    mergedFromLocal: record.mergedFromLocal === true,
    // Always keep localStorage mirror; never wipe on sync even if backend hints it.
    clearLocalStorage: false,
    addedOrMergedCount:
      typeof record.addedOrMergedCount === "number" ? record.addedOrMergedCount : 0,
    message: result.message || (result.ok ? "Cart synced." : "Cart sync failed.")
  };
}

/**
 * GET /api/restaurant/user/cart?frontendDomainUrl=...
 * Response: { success, message, requiresLogin, cart: { items, addons[], extras[], checkout, ... } }
 */
async function getUserCart(frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const domain = String(frontendDomainUrl || getPublicFrontendDomainUrl() || "").trim();
  const result = await cartFetch({
    path: "/api/restaurant/user/cart",
    method: "GET",
    frontendDomainUrl: domain,
    includeDomainInQuery: true
  });

  if (result.ok && !result.message) {
    return {
      ...result,
      message: "Cart fetched successfully"
    };
  }
  return result;
}

async function addUserCartItem(payload, frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const result = await cartFetch({
    path: "/api/restaurant/user/cart/items",
    method: "POST",
    body: payload || {},
    frontendDomainUrl
  });
  if (result.ok && result.items.length) return result;
  if (result.ok) {
    const refreshed = await getUserCart(frontendDomainUrl);
    if (refreshed.ok) return { ...result, cart: refreshed.cart, items: refreshed.items };
  }
  return result;
}

function isMethodNotAllowed(result, method) {
  if (!result || result.ok) return false;
  if (result.status === 405) return true;
  const message = String(result.message || "");
  // Express often returns 404 HTML: "Cannot PATCH /path"
  return (
    result.status === 404 &&
    /cannot\s+(patch|put|post)/i.test(message) &&
    new RegExp(`cannot\\s+${method}`, "i").test(message)
  );
}

/**
 * Adjust logged-in cart line quantity via action API:
 * body: { action: "increase" | "decrease" }
 * Backend does not support PATCH — use PUT (fallback POST).
 */
async function adjustUserCartItemQuantity(
  itemId,
  action,
  frontendDomainUrl = getPublicFrontendDomainUrl()
) {
  const id = String(itemId || "").trim();
  const normalizedAction = String(action || "").trim().toLowerCase();
  if (!id) {
    return {
      ok: false,
      status: 400,
      data: null,
      message: "Cart item id is required.",
      cart: null,
      items: [],
      order: null
    };
  }
  if (normalizedAction !== "increase" && normalizedAction !== "decrease") {
    return {
      ok: false,
      status: 400,
      data: null,
      message: 'Action must be "increase" or "decrease".',
      cart: null,
      items: [],
      order: null
    };
  }

  const body = { action: normalizedAction };
  const path = `/api/restaurant/user/cart/items/${encodeURIComponent(id)}`;

  let result = await cartFetch({
    path,
    method: "PUT",
    body,
    frontendDomainUrl
  });

  if (isMethodNotAllowed(result, "PUT")) {
    result = await cartFetch({
      path,
      method: "POST",
      body,
      frontendDomainUrl
    });
  }

  if (result.ok && result.items.length) return result;
  if (result.ok) {
    const refreshed = await getUserCart(frontendDomainUrl);
    if (refreshed.ok) return { ...result, cart: refreshed.cart, items: refreshed.items };
  }
  return result;
}

async function updateUserCartItemQuantity(itemId, action, frontendDomainUrl) {
  return adjustUserCartItemQuantity(itemId, action, frontendDomainUrl);
}

async function removeUserCartItem(itemId, frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const id = String(itemId || "").trim();
  if (!id) {
    return {
      ok: false,
      status: 400,
      data: null,
      message: "Cart item id is required.",
      cart: null,
      items: [],
      order: null
    };
  }

  const result = await cartFetch({
    path: `/api/restaurant/user/cart/items/${encodeURIComponent(id)}`,
    method: "DELETE",
    frontendDomainUrl
  });
  if (result.ok && (result.items.length || result.cart)) return result;
  if (result.ok) {
    const refreshed = await getUserCart(frontendDomainUrl);
    if (refreshed.ok) return { ...result, cart: refreshed.cart, items: refreshed.items };
  }
  return result;
}

async function clearUserCart(frontendDomainUrl = getPublicFrontendDomainUrl()) {
  const result = await cartFetch({
    path: "/api/restaurant/user/cart",
    method: "DELETE",
    frontendDomainUrl,
    requireAuth: true
  });
  // Clear-all success always empties local cart UI.
  if (result.ok) {
    return { ...result, cart: result.cart || { items: [] }, items: [] };
  }
  return result;
}

async function checkoutUserCart(payload) {
  const incoming = asRecord(payload) || {};
  // Allow callers to pass a ready-built body or raw fields.
  const body = incoming.frontendDomainUrl && incoming.branchId && incoming.orderMode
    ? {
        ...incoming,
        // Never send payment on checkout — selection happens before POST /orders.
        paymentMethod: undefined,
        paymentType: undefined
      }
    : buildCheckoutPayload(incoming);
  delete body.paymentMethod;
  delete body.paymentType;

  // Auth optional: guest checkout returns empty customer; login fills details.
  const result = await cartFetch({
    path: "/api/restaurant/user/checkout",
    method: "POST",
    body,
    frontendDomainUrl: body.frontendDomainUrl,
    includeDomainInQuery: true,
    requireAuth: false
  });

  const record = asRecord(result.data) || {};
  const paymentOptions = Array.isArray(record.paymentOptions)
    ? record.paymentOptions
    : Array.isArray(record.fulfillment?.paymentOptions)
      ? record.fulfillment.paymentOptions
      : [];

  return {
    ...result,
    success: record.success === true || result.ok,
    checkoutAllowed: record.checkoutAllowed === true,
    nextStep: textValue(record, ["nextStep"]) || "",
    nextApi: textValue(record, ["nextApi"]) || "",
    merchant: asRecord(record.merchant),
    customer: asRecord(record.customer),
    branch: asRecord(record.branch),
    fulfillment: asRecord(record.fulfillment),
    priceSummary: asRecord(record.priceSummary),
    checkout: asRecord(record.checkout),
    paymentOptions,
    placeOrderPayload:
      asRecord(record.placeOrderPayload) || asRecord(record.testPlaceOrderBody),
    testPlaceOrderBody: asRecord(record.testPlaceOrderBody),
    checkoutItems: Array.isArray(record.items)
      ? record.items
      : Array.isArray(record.checkout?.items)
        ? record.checkout.items
        : []
  };
}

export {
  addUserCartItem,
  adjustUserCartItemQuantity,
  buildAddCartItemPayload,
  buildCartSyncPayload,
  buildCheckoutPayload,
  checkoutUserCart,
  clearUserCart,
  getUserCart,
  mapCartSummary,
  mapPaymentMethod,
  mapServerCartToLocalItems,
  removeUserCartItem,
  resolveCartLineUnitPrice,
  resolveVariantId,
  syncUserCart,
  updateUserCartItemQuantity
};
