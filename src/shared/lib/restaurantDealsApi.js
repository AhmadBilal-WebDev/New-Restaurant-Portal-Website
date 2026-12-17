import { expireOwnerSession, getOwnerSession } from "./ownerSession";
import { CATALOG_TAGS } from "./catalogApi";
import { oncePerKey } from "./oncePerKey";

const RESTAURANT_DEAL_TAGS = CATALOG_TAGS.map((tag) => ({
  value: tag.key,
  label: tag.label
}));

function restaurantDealTagLabel(tag) {
  if (tag && typeof tag === "object") {
    return tag.label || tag.key || tag.value || "Tag";
  }
  return RESTAURANT_DEAL_TAGS.find((item) => item.value === tag)?.label || String(tag || "");
}

function restaurantDealTagKey(tag) {
  if (typeof tag === "string") return tag.trim();
  if (tag && typeof tag === "object") {
    const key = tag.key || tag.value || tag.id;
    return typeof key === "string" ? key.trim() : "";
  }
  return "";
}

const pendingDealRequests = /* @__PURE__ */ new Map();

function authHeaders(json = false) {
  const session = getOwnerSession();
  const token =
    session?.token ||
    (typeof window !== "undefined" ? localStorage.getItem("owner_token") : null);
  return {
    Accept: "application/json",
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function readText(record, keys, fallback = "") {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return fallback;
}

function readId(record) {
  for (const key of ["id", "_id", "dealId"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
    const nested = asRecord(value);
    const objectId = nested?.$oid ?? nested?.oid;
    if (typeof objectId === "string" && objectId.trim()) return objectId.trim();
  }
  return "";
}

function readNumber(record, keys, fallback = 0) {
  for (const key of keys) {
    const value = record[key];
    const parsed = typeof value === "number" ? value : Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function readBoolean(record, keys, fallback = false) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      if (["true", "1", "yes"].includes(value.trim().toLowerCase())) return true;
      if (["false", "0", "no"].includes(value.trim().toLowerCase())) return false;
    }
  }
  return fallback;
}

function readBranchNames(record) {
  const value = record.branchName ?? record.BranchName ?? record.branches;
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === "string") return entry.trim();
        if (typeof entry === "number") return String(entry);
        const nested = asRecord(entry);
        return nested ? readText(nested, ["name", "branchName", "city", "shortName"]) : "";
      })
      .filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return [];
}

function mapDealTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  return rawTags
    .map((tag) => {
      if (typeof tag === "string" && tag.trim()) {
        return {
          key: tag.trim(),
          label: restaurantDealTagLabel(tag.trim()),
          emoji: "",
          isActive: true
        };
      }
      const record = asRecord(tag);
      if (!record) return null;
      const key = restaurantDealTagKey(record);
      if (!key) return null;
      return {
        key,
        label: readText(record, ["label", "name", "title"], restaurantDealTagLabel(key)),
        emoji: readText(record, ["emoji", "icon"]),
        isActive: readBoolean(record, ["isActive", "active"], true)
      };
    })
    .filter(Boolean);
}

function mapDealItem(item) {
  const itemRecord = asRecord(item);
  if (!itemRecord) return null;
  const name = readText(itemRecord, ["name"]);
  if (!name) return null;
  const quantity = Math.max(1, readNumber(itemRecord, ["quantity"], 1));
  const price = readNumber(itemRecord, ["price"], 0);
  const lineTotal = readNumber(itemRecord, ["lineTotal"], price * quantity);
  const productIdRaw = itemRecord.productId;
  return {
    id: readId(itemRecord) || undefined,
    name,
    description: readText(itemRecord, ["description", "desc"]),
    quantity,
    unit: readText(itemRecord, ["unit", "unitType", "uom"]) || "pc",
    maxQuantity: readNumber(itemRecord, ["maxQuantity", "maxQty"], 0) || undefined,
    price,
    image: readText(itemRecord, ["image", "imageUrl"]),
    lineTotal,
    productId:
      productIdRaw === null || productIdRaw === undefined
        ? null
        : readText(itemRecord, ["productId", "product_id"]) || null
  };
}

function mapDealVariant(variant, index = 0) {
  const row = asRecord(variant);
  if (!row) return null;
  const name = readText(row, ["name", "size", "title"]);
  if (!name) return null;
  const items = (Array.isArray(row.items) ? row.items : [])
    .map(mapDealItem)
    .filter(Boolean);
  const itemsSubtotal =
    readNumber(row, ["itemsSubtotal", "price"], NaN) ||
    items.reduce((sum, item) => sum + (Number(item.lineTotal) || Number(item.price) * Number(item.quantity)), 0);
  const listPrice = readNumber(row, ["price"], itemsSubtotal);
  const discount = readNumber(row, ["discount", "discountPercent"], 0);
  const finalPrice = readNumber(
    row,
    ["finalPrice"],
    Math.round(listPrice * (1 - Math.min(100, Math.max(0, discount)) / 100) * 100) / 100
  );
  const hasDiscount = readBoolean(row, ["hasDiscount"], discount > 0 && finalPrice < listPrice);
  return {
    id: readId(row) || `variant-${index}`,
    name,
    size: readText(row, ["size"]) || name,
    portion: readText(row, ["portion"]),
    image: readText(row, ["image", "imageUrl"]),
    price: listPrice,
    discount,
    discountType: readText(row, ["discountType"]) || "promo",
    discountPercent: readNumber(row, ["discountPercent"], discount),
    discountAmount: readNumber(row, ["discountAmount"], Math.max(0, listPrice - finalPrice)),
    finalPrice,
    hasDiscount,
    itemsSubtotal: readNumber(row, ["itemsSubtotal"], itemsSubtotal),
    sku: readText(row, ["sku"]),
    isActive: readBoolean(row, ["isActive"], true),
    items
  };
}

function mapDealAddon(addon, index = 0) {
  const row = asRecord(addon);
  if (!row) return null;
  const name = readText(row, ["name", "title"]);
  if (!name) return null;
  return {
    id: readId(row) || `addon-${index}`,
    name,
    price: readNumber(row, ["price"], 0),
    image: readText(row, ["image", "imageUrl"]),
    unit: readText(row, ["unit", "unitType", "uom"]) || "pc",
    unitQuantity: readNumber(row, ["unitQuantity", "unitQty"], 1) || 1,
    isActive: readBoolean(row, ["isActive"], true),
    isRequired: readBoolean(row, ["isRequired"], false),
    maxQuantity: readNumber(row, ["maxQuantity", "maxQty"], 0) || undefined
  };
}

function mapDealExtra(extra, index = 0) {
  const mapped = mapDealAddon(extra, index);
  if (!mapped) return null;
  return {
    ...mapped,
    id: mapped.id?.startsWith("addon-") ? `extra-${index}` : mapped.id
  };
}

function mapDeal(value) {
  const record = asRecord(value);
  if (!record) return null;
  const id = readId(record);
  if (!id) return null;

  const branchNames = readBranchNames(record);
  const branchList = Array.isArray(record.branch)
    ? record.branch
        .map((entry) => {
          const row = asRecord(entry);
          if (!row) return null;
          const branchId = readId(row);
          const name = readText(row, ["name", "branchName"]);
          if (!branchId && !name) return null;
          return {
            id: branchId || name,
            name: name || branchId,
            slug: readText(row, ["slug"]),
            branchCode: readText(row, ["branchCode", "shortName", "code"])
          };
        })
        .filter(Boolean)
    : [];
  const variants = (Array.isArray(record.variants) ? record.variants : [])
    .map(mapDealVariant)
    .filter(Boolean);
  const addons = (Array.isArray(record.addons) ? record.addons : [])
    .map(mapDealAddon)
    .filter(Boolean);
  const extras = (Array.isArray(record.extras) ? record.extras : [])
    .map(mapDealExtra)
    .filter(Boolean);
  const legacyItems = (Array.isArray(record.items) ? record.items : [])
    .map(mapDealItem)
    .filter(Boolean);
  const primaryVariant = variants.find((variant) => variant.isActive !== false) || variants[0];
  const hasSizeVariants = variants.length > 0;
  const topPrice = readNumber(record, ["price", "originalPrice"], 0);
  const topDiscount = readNumber(record, ["discount", "discountPercent"], 0);
  const originalPrice = readNumber(
    record,
    ["originalPrice", "price"],
    hasSizeVariants ? primaryVariant?.price || 0 : topPrice
  );
  const dealPrice = readNumber(
    record,
    ["dealPrice", "finalPrice"],
    hasSizeVariants
      ? primaryVariant?.finalPrice || primaryVariant?.price || 0
      : Math.round(
          originalPrice * (1 - Math.min(100, Math.max(0, topDiscount)) / 100) * 100
        ) / 100
  );
  const discountPercentRaw = readNumber(record, ["discountPercent", "discount"], NaN);
  const discountPercent = Number.isFinite(discountPercentRaw)
    ? discountPercentRaw
    : primaryVariant?.discountPercent ||
      (originalPrice > 0 && dealPrice >= 0
        ? Math.round(((originalPrice - dealPrice) / originalPrice) * 100)
        : 0);
  const tags = mapDealTags(record.tags);
  const displayOrder = readNumber(record, ["displayOrder", "sort"], 1);
  const availableDays = Array.isArray(record.availableDays)
    ? record.availableDays.map((day) => String(day).toLowerCase()).filter(Boolean)
    : [];
  const allergens = Array.isArray(record.allergens)
    ? record.allergens.map((item) => String(item || "").trim()).filter(Boolean)
    : [];

  return {
    id,
    merchantId: readText(record, ["merchantId", "merchant_id"]),
    businessId: readText(record, ["bussinessId", "businessId", "business_id"]),
    branchId:
      record.branchId === null || record.branchId === undefined || record.branchId === ""
        ? branchList[0]?.id || null
        : readText(record, ["branchId", "branch_id"]) || null,
    branches: branchList,
    branchNames: branchNames.length ? branchNames : branchList.map((b) => b.name).filter(Boolean),
    branchName:
      branchNames[0] || branchList[0]?.name || "",
    showAllBranches: readBoolean(record, ["showAllBranches"]),
    name: readText(record, ["name", "title"]),
    slug: readText(record, ["slug"]),
    sku: readText(record, ["sku"]),
    shortDescription: readText(record, ["shortDescription"]),
    description: readText(record, ["description"]),
    image: readText(record, ["image", "imageUrl"]),
    price: hasSizeVariants ? primaryVariant?.price || 0 : topPrice || originalPrice,
    discount: hasSizeVariants ? primaryVariant?.discount || 0 : topDiscount,
    discountType: readText(record, ["discountType"]) || primaryVariant?.discountType || "promo",
    originalPrice,
    dealPrice,
    discountPercent,
    discountLabel:
      readText(record, ["discountLabel", "offerLabel"]) ||
      (discountPercent > 0 ? `${Math.round(discountPercent)}% OFF` : ""),
    variants,
    addons,
    extras,
    items: legacyItems.length
      ? legacyItems
      : primaryVariant?.items || [],
    startDate: readText(record, ["startDate"]),
    endDate: readText(record, ["endDate"]),
    tags,
    tagKeys: tags.map((tag) => tag.key),
    isActive: readBoolean(record, ["isActive"], true),
    isFeatured: readBoolean(record, ["isFeatured"], false),
    isRecommended: readBoolean(record, ["isRecommended"], false),
    termsAndConditions: readText(record, ["termsAndConditions"]),
    availabilityStatus: readText(record, ["availabilityStatus"]) || "available",
    availableDays,
    availableFrom: readText(record, ["availableFrom"]),
    availableTo: readText(record, ["availableTo"]),
    stockQuantity: readNumber(record, ["stockQuantity"], 0),
    maxPerOrder: readNumber(record, ["maxPerOrder"], 0),
    calories: readNumber(record, ["calories"], 0),
    allergens,
    preparationTime: readNumber(record, ["preparationTime"], 0),
    notes: readText(record, ["notes"]),
    displayOrder,
    sort: readNumber(record, ["sort", "displayOrder"], displayOrder),
    createdAt: readText(record, ["createdAt", "created_at", "createdOn"]),
    updatedAt: readText(record, ["updatedAt", "updated_at", "updatedOn", "modifiedAt"]),
    createdBy: readText(record, ["createdBy", "created_by"]),
    createdByType: readText(record, ["createdByType", "created_by_type"])
  };
}

function collectDeals(data, depth = 0) {
  if (depth > 5) return [];
  if (Array.isArray(data)) {
    const mapped = data.map(mapDeal).filter((deal) => Boolean(deal));
    if (mapped.length) return mapped;
    for (const entry of data) {
      const nested = collectDeals(entry, depth + 1);
      if (nested.length) return nested;
    }
    return [];
  }
  const record = asRecord(data);
  if (!record) return [];
  if (record.deal) {
    const single = mapDeal(record.deal);
    if (single) return [single];
  }
  for (const key of [
    "deals",
    "data",
    "results",
    "list",
    "docs",
    "rows",
    "result",
    "payload"
  ]) {
    const candidate = record[key];
    if (candidate !== undefined) {
      const nested = collectDeals(candidate, depth + 1);
      if (nested.length) return nested;
    }
  }
  const maybeDeal = mapDeal(record);
  if (maybeDeal && (record.name || record.dealPrice !== undefined)) return [maybeDeal];
  return [];
}

function readListMeta(data) {
  const record = asRecord(data) || {};
  return {
    count: typeof record.count === "number" ? record.count : undefined,
    branch: record.branch ?? null,
    message: typeof record.message === "string" ? record.message : undefined,
    success: record.success === true,
    frontendDomainUrl:
      typeof record.frontendDomainUrl === "string" ? record.frontendDomainUrl : undefined
  };
}

async function request(path, method, payload, publicRequest = false) {
  try {
    const response = await fetch(path, {
      method,
      headers: publicRequest
        ? { Accept: "application/json" }
        : authHeaders(payload !== undefined),
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      cache: "no-store"
    });
    if (response.status === 401 && !publicRequest) expireOwnerSession();
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text || "Backend returned a non-JSON response." };
    }
    return {
      ok: response.ok,
      status: response.status,
      data,
      deals: collectDeals(data),
      ...readListMeta(data)
    };
  } catch (error) {
    console.error("Restaurant Deals API Error:", error);
    return {
      ok: false,
      status: 500,
      data: null,
      deals: [],
      count: undefined,
      branch: null,
      message: undefined,
      success: false
    };
  }
}

function dealsPath(domain, branchName) {
  const query = new URLSearchParams({ domain });
  if (branchName) query.set("branchName", branchName);
  return `/api/restaurant/deals?${query.toString()}`;
}

function getRestaurantDeals(domain, branchName) {
  const path = dealsPath(domain, branchName);
  const pendingRequest = pendingDealRequests.get(path);
  if (pendingRequest) return pendingRequest;
  const requestPromise = request(path, "GET").finally(() => {
    pendingDealRequests.delete(path);
  });
  pendingDealRequests.set(path, requestPromise);
  return requestPromise;
}

/** Branch query value expected by public deals API (matches backend branch.name). */
function getPublicDealBranchName(branchOrName) {
  if (!branchOrName) return "";
  if (typeof branchOrName === "string") return branchOrName.trim();
  const record = asRecord(branchOrName);
  if (!record) return "";
  return (
    readText(record, ["name", "branchName"]) ||
    readText(record, ["city", "shortName", "code", "branchCode"]) ||
    ""
  );
}

function getPublicRestaurantDeals(domainOrOptions, branchName, branchId) {
  const options =
    domainOrOptions && typeof domainOrOptions === "object"
      ? domainOrOptions
      : {
          domain: domainOrOptions,
          branchName,
          branchId
        };
  const domain = String(
    options.frontendDomainUrl || options.domain || ""
  ).trim();
  const branch =
    typeof options.branchName === "string"
      ? options.branchName.trim()
      : getPublicDealBranchName(options.branchName || options.branch);
  const id = String(options.branchId || branchId || "").trim();
  const query = new URLSearchParams();
  if (domain) {
    query.set("domain", domain);
    query.set("frontendDomainUrl", domain);
  }
  if (branch) query.set("branchName", branch);
  if (id) query.set("branchId", id);
  const path = `/api/restaurant/deals/public?${query.toString()}`;
  return oncePerKey(`deals-public:${path}`, () =>
    request(path, "GET", undefined, true)
  );
}

/** Map public/admin deal → storefront product shape (ProductCard + ProductDetailModal). */
function mapDealToStorefrontProduct(deal) {
  if (!deal || typeof deal !== "object") return null;
  const variants = Array.isArray(deal.variants) ? deal.variants : [];
  const primary =
    variants.find((variant) => variant.isActive !== false) || variants[0] || null;
  const listPrice =
    Number(primary?.price) ||
    Number(deal.originalPrice) ||
    Number(deal.listPrice) ||
    0;
  const sellPrice =
    Number(primary?.finalPrice) ||
    Number(deal.dealPrice) ||
    Number(deal.finalPrice) ||
    listPrice;
  const discountPercent =
    Number(primary?.discountPercent ?? primary?.discount) ||
    Number(deal.discountPercent ?? deal.discount) ||
    (listPrice > sellPrice && listPrice > 0
      ? Math.round(((listPrice - sellPrice) / listPrice) * 100)
      : 0);
  const tagKeys = Array.isArray(deal.tagKeys)
    ? deal.tagKeys
    : (deal.tags || [])
        .map((tag) => restaurantDealTagKey(tag))
        .filter(Boolean);
  const displayTags = Array.isArray(deal.tags)
    ? deal.tags.map((tag) =>
        typeof tag === "string"
          ? { key: tag, label: restaurantDealTagLabel(tag), emoji: "" }
          : {
              key: restaurantDealTagKey(tag),
              label: restaurantDealTagLabel(tag),
              emoji: tag?.emoji || ""
            }
      )
    : [];

  return {
    id: deal.id,
    name: deal.name,
    slug: deal.slug,
    sku: deal.sku,
    category: "deals",
    categoryName: "Deal",
    description: deal.description || deal.shortDescription || "",
    shortDescription: deal.shortDescription || "",
    image: deal.image,
    price: sellPrice,
    finalPrice: sellPrice,
    listPrice,
    originalPrice: listPrice > sellPrice ? listPrice : undefined,
    hasDiscount: discountPercent > 0 && listPrice > sellPrice,
    discount: discountPercent,
    discountPercent,
    discountAmount: Math.max(0, listPrice - sellPrice),
    variants: variants.map((variant, index) => ({
      id: variant.id || `deal-variant-${index}`,
      name: variant.name || variant.size || `Size ${index + 1}`,
      size: variant.size || variant.name || "",
      portion: variant.portion || "",
      image: variant.image || "",
      listPrice: Number(variant.price) || 0,
      price: Number(variant.finalPrice) || Number(variant.price) || 0,
      finalPrice: Number(variant.finalPrice) || Number(variant.price) || 0,
      originalPrice: Number(variant.price) || 0,
      discount: Number(variant.discount) || 0,
      discountPercent: Number(variant.discountPercent ?? variant.discount) || 0,
      discountAmount: Number(variant.discountAmount) || 0,
      hasDiscount: variant.hasDiscount === true || Number(variant.discount) > 0,
      sku: variant.sku || "",
      isActive: variant.isActive !== false,
      items: Array.isArray(variant.items) ? variant.items : []
    })),
    items: Array.isArray(deal.items) ? deal.items : primary?.items || [],
    addons: Array.isArray(deal.addons) ? deal.addons : [],
    availableAddons: Array.isArray(deal.addons) ? deal.addons : [],
    extras: Array.isArray(deal.extras) ? deal.extras : [],
    availableExtras: Array.isArray(deal.extras) ? deal.extras : [],
    tags: tagKeys,
    displayTags,
    isPopular: tagKeys.includes("popular"),
    isFeatured: deal.isFeatured === true || tagKeys.includes("featured"),
    isRecommended: deal.isRecommended === true || tagKeys.includes("recommended"),
    isNew: tagKeys.includes("new"),
    isBestseller: tagKeys.includes("bestseller") || tagKeys.includes("best_seller"),
    availabilityStatus: deal.availabilityStatus || "available",
    availableDays: Array.isArray(deal.availableDays) ? deal.availableDays : [],
    availableFrom: deal.availableFrom || "",
    availableTo: deal.availableTo || "",
    preparationTime: Number(deal.preparationTime) || 0,
    prepTime: deal.preparationTime ? `${deal.preparationTime} mins` : "",
    calories: Number(deal.calories) || undefined,
    allergens: Array.isArray(deal.allergens) ? deal.allergens : [],
    stockQuantity: Number(deal.stockQuantity) || 0,
    maxPerOrder: Number(deal.maxPerOrder) || 0,
    notes: deal.notes || "",
    termsAndConditions: deal.termsAndConditions || "",
    inStock: deal.isActive !== false && String(deal.availabilityStatus || "").toLowerCase() !== "unavailable",
    isActive: deal.isActive !== false,
    isDeal: true,
    rating: 4.8,
    reviewsCount: 0
  };
}

function createRestaurantDeal(domain, payload) {
  return request(dealsPath(domain), "POST", payload);
}

function updateRestaurantDeal(id, domain, payload) {
  const body =
    payload && typeof payload === "object"
      ? {
          ...payload,
          frontendDomainUrl:
            String(payload.frontendDomainUrl || domain || "").trim() || undefined
        }
      : payload;
  const queryDomain = String(body?.frontendDomainUrl || domain || "").trim();
  const query = new URLSearchParams();
  if (queryDomain) query.set("domain", queryDomain);
  const qs = query.toString();
  return request(
    `/api/restaurant/deals/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`,
    "PUT",
    body
  );
}

function deleteRestaurantDeal(id, domain) {
  return request(
    `/api/restaurant/deals/${encodeURIComponent(id)}?${new URLSearchParams({ domain }).toString()}`,
    "DELETE"
  );
}

function restaurantDealApiMessage(data, fallback) {
  const record = asRecord(data);
  const message = typeof record?.message === "string" ? record.message.trim() : "";
  return message && !message.includes("<") ? message : fallback;
}

export {
  RESTAURANT_DEAL_TAGS,
  createRestaurantDeal,
  deleteRestaurantDeal,
  getPublicDealBranchName,
  getPublicRestaurantDeals,
  getRestaurantDeals,
  mapDealToStorefrontProduct,
  restaurantDealApiMessage,
  restaurantDealTagKey,
  restaurantDealTagLabel,
  updateRestaurantDeal
};
