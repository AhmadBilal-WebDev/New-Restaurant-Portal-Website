import { getPublicFrontendDomainUrl } from "./catalogApi";
import { oncePerKey } from "./oncePerKey";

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

function boolValue(row, keys, fallback = true) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const lower = value.trim().toLowerCase();
      if (["true", "1", "yes", "active", "available"].includes(lower)) return true;
      if (["false", "0", "no", "inactive", "unavailable"].includes(lower)) return false;
    }
  }
  return fallback;
}

function readId(row) {
  for (const key of ["id", "_id", "productId", "categoryId"]) {
    const value = row?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return "";
}

function normalizeTags(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === "string" && item.trim()) {
        return { key: item.trim(), label: item.trim(), emoji: "" };
      }
      const row = asRecord(item);
      if (!row) return null;
      const key = textValue(row, ["key", "slug", "id", "name"]);
      if (!key) return null;
      if (row.isActive === false) return null;
      return {
        key,
        label: textValue(row, ["label", "name", "title"]) || key,
        emoji: textValue(row, ["emoji", "icon"])
      };
    })
    .filter(Boolean);
}

function computeFinalPrice(price, discountPercent) {
  const base = Number(price) || 0;
  const pct = Math.max(0, Math.min(100, Number(discountPercent) || 0));
  if (base <= 0 || pct <= 0) return base;
  return Math.round(base * (1 - pct / 100) * 100) / 100;
}

function mapBranchList(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string" && item.trim()) {
          return { id: item.trim(), name: item.trim(), slug: "", branchCode: "" };
        }
        const row = asRecord(item);
        if (!row) return null;
        const id = readId(row) || textValue(row, ["branchId"]);
        const name = textValue(row, ["name", "branchName", "branchCode"]);
        if (!id && !name) return null;
        return {
          id: id || name,
          name: name || id,
          slug: textValue(row, ["slug"]),
          branchCode: textValue(row, ["branchCode", "shortName", "code"])
        };
      })
      .filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return [{ id: value.trim(), name: value.trim(), slug: "", branchCode: "" }];
  }
  const row = asRecord(value);
  if (!row) return [];
  const id = readId(row) || textValue(row, ["branchId"]);
  const name = textValue(row, ["name", "branchName", "branchCode"]);
  if (!id && !name) return [];
  return [
    {
      id: id || name,
      name: name || id,
      slug: textValue(row, ["slug"]),
      branchCode: textValue(row, ["branchCode", "shortName", "code"])
    }
  ];
}

function branchNames(value) {
  return mapBranchList(value)
    .map((branch) => branch.name)
    .filter(Boolean);
}

function mapVariant(item, index) {
  const row = asRecord(item);
  if (!row) return null;
  const name = textValue(row, ["name", "title", "size"]);
  if (!name) return null;
  if (row.isActive === false) return null;
  const listPrice = numberValue(row, ["price", "sellingPrice", "listPrice"], 0);
  const discount = numberValue(row, ["discount", "discountPercent"], 0);
  const finalPrice = numberValue(
    row,
    ["finalPrice"],
    computeFinalPrice(listPrice, discount)
  );
  const hasDiscount = boolValue(row, ["hasDiscount"], discount > 0 && finalPrice < listPrice);
  const sellPrice = hasDiscount ? finalPrice : listPrice;
  return {
    id: textValue(row, ["id", "_id"]) || `variant-${index}`,
    name,
    size: textValue(row, ["size"]) || name,
    portion: textValue(row, ["portion"]),
    listPrice,
    price: sellPrice,
    discount,
    discountPercent: numberValue(row, ["discountPercent"], discount),
    discountAmount: numberValue(
      row,
      ["discountAmount"],
      Math.max(0, listPrice - finalPrice)
    ),
    finalPrice,
    hasDiscount,
    // legacy absolute discount field (kept for older UI paths)
    discountPrice: hasDiscount ? finalPrice : null,
    originalPrice: hasDiscount ? listPrice : void 0,
    sku: textValue(row, ["sku"]),
    isActive: boolValue(row, ["isActive"], true)
  };
}

function mapAddon(item, index) {
  const row = asRecord(item);
  if (!row) return null;
  const name = textValue(row, ["name", "title"]);
  if (!name) return null;
  if (row.isActive === false) return null;
  const maxQuantity = numberValue(row, ["maxQuantity", "maxQty"], 0);
  return {
    id: textValue(row, ["id", "_id"]) || `addon-${index}`,
    name,
    price: numberValue(row, ["price"], 0),
    isRequired: boolValue(row, ["isRequired"], false),
    maxQuantity: maxQuantity > 0 ? maxQuantity : undefined,
    isActive: boolValue(row, ["isActive"], true)
  };
}

function mapIngredient(item, index) {
  const row = asRecord(item);
  if (!row) return null;
  const name = textValue(row, ["name", "title"]);
  if (!name) return null;
  return {
    id: textValue(row, ["id", "_id"]) || `ingredient-${index}`,
    name,
    quantity: numberValue(row, ["quantity", "qty"], 0),
    unit: textValue(row, ["unit"]) || "pc"
  };
}

function resolvePromotionalTag(tagKeys, sellingPrice, originalPrice) {
  if (tagKeys.includes("bestseller") || tagKeys.includes("best_seller")) {
    return { type: "bestseller", text: "Best Seller" };
  }
  if (tagKeys.includes("new")) {
    return { type: "new", text: "New" };
  }
  if (tagKeys.includes("limitedtime") || tagKeys.includes("limited_time")) {
    return { type: "new", text: "Limited" };
  }
  if (tagKeys.includes("deal") || (originalPrice && originalPrice > sellingPrice)) {
    return { type: "discount", text: "Offer" };
  }
  return null;
}

function mapUserProduct(row) {
  const record = asRecord(row);
  if (!record) return null;
  const id = readId(record);
  if (!id) return null;

  const displayTags = normalizeTags(record.tags);
  const tagKeys = displayTags.map((tag) => tag.key);
  const listPrice = numberValue(record, ["price", "sellingPrice", "listPrice", "amount"], 0);
  const discount = numberValue(record, ["discount", "discountPercent"], 0);
  const finalPrice = numberValue(
    record,
    ["finalPrice"],
    computeFinalPrice(listPrice, discount)
  );
  const hasDiscount = boolValue(
    record,
    ["hasDiscount"],
    discount > 0 && finalPrice > 0 && finalPrice < listPrice
  );
  const discountAmount = numberValue(
    record,
    ["discountAmount"],
    Math.max(0, listPrice - finalPrice)
  );
  const discountPercent = numberValue(record, ["discountPercent"], discount);
  const sellPrice = hasDiscount ? finalPrice : listPrice;
  // Legacy absolute discountPrice support
  const legacyDiscountPrice = numberValue(record, ["discountPrice"], 0);
  const originalPrice = hasDiscount
    ? listPrice
    : legacyDiscountPrice > 0 && listPrice > legacyDiscountPrice
      ? listPrice
      : numberValue(record, ["originalPrice"], 0) > sellPrice
        ? numberValue(record, ["originalPrice"], 0)
        : void 0;
  const prep = numberValue(record, ["preparationTime"], 0);
  const calories = numberValue(record, ["calories"], 0);
  const categoryRow = asRecord(record.category);
  const categoryId =
    textValue(record, ["categoryId"]) ||
    (categoryRow ? readId(categoryRow) : "") ||
    textValue(record, ["category"]);
  const branches = mapBranchList(record.branch ?? record.branches ?? record.branchName);
  const variants = (Array.isArray(record.variants) ? record.variants : [])
    .map(mapVariant)
    .filter(Boolean);
  const addons = (Array.isArray(record.addons) ? record.addons : [])
    .map(mapAddon)
    .filter(Boolean);
  const ingredients = (Array.isArray(record.ingredients) ? record.ingredients : [])
    .map(mapIngredient)
    .filter(Boolean);
  const allergens = Array.isArray(record.allergens)
    ? record.allergens.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
  const availabilityStatus = textValue(record, ["availabilityStatus"]) || "available";
  const isActive = boolValue(record, ["isActive"], true);
  const stockQuantity = numberValue(record, ["stockQuantity"], 0);
  const statusLower = availabilityStatus.toLowerCase();
  const inStock =
    isActive &&
    statusLower !== "unavailable" &&
    statusLower !== "out_of_stock" &&
    !tagKeys.includes("outofstock") &&
    stockQuantity !== 0;
  const displayOrder = numberValue(record, ["displayOrder", "sort", "order"], 0);

  return {
    id,
    merchantId: textValue(record, ["merchantId", "merchant_id"]),
    bussinessId: textValue(record, ["bussinessId", "businessId"]),
    name: textValue(record, ["name", "productName", "title"]),
    slug: textValue(record, ["slug"]),
    sku: textValue(record, ["sku"]),
    description: textValue(record, ["description", "desc"]),
    image: textValue(record, ["image", "img", "imageUrl", "photo"]),
    category: categoryId,
    categoryId,
    categoryName: categoryRow ? textValue(categoryRow, ["name", "title"]) : textValue(record, ["categoryName"]),
    categoryRef: categoryRow
      ? {
          id: categoryId,
          name: textValue(categoryRow, ["name", "title"]),
          slug: textValue(categoryRow, ["slug"]),
          showAllBranches: boolValue(categoryRow, ["showAllBranches"], false)
        }
      : null,
    // Storefront sell price = finalPrice when discounted
    price: sellPrice,
    listPrice,
    originalPrice: originalPrice && originalPrice > sellPrice ? originalPrice : void 0,
    finalPrice,
    discount,
    discountPercent,
    discountAmount,
    hasDiscount,
    sellingPrice: listPrice,
    discountPrice: hasDiscount ? finalPrice : legacyDiscountPrice || 0,
    tax: numberValue(record, ["tax"], 0),
    rating: numberValue(record, ["rating", "avgRating"], 4.8),
    reviewsCount: numberValue(record, ["reviewsCount", "reviewCount"], 0),
    tags: tagKeys,
    displayTags,
    promotionalTag: resolvePromotionalTag(
      tagKeys,
      sellPrice,
      originalPrice && originalPrice > sellPrice ? originalPrice : null
    ),
    isPopular: tagKeys.includes("popular") || boolValue(record, ["isRecommended"], false),
    isFeatured: boolValue(record, ["isFeatured"], tagKeys.includes("featured")),
    isRecommended: boolValue(record, ["isRecommended"], tagKeys.includes("recommended")),
    isBestseller: tagKeys.includes("bestseller") || tagKeys.includes("best_seller"),
    isNew: tagKeys.includes("new"),
    inStock,
    isActive,
    availabilityStatus,
    availableDays: Array.isArray(record.availableDays)
      ? record.availableDays.map((day) => String(day).toLowerCase())
      : [],
    availableFrom: textValue(record, ["availableFrom"]),
    availableTo: textValue(record, ["availableTo"]),
    calories: calories || void 0,
    prepTime: prep ? `${prep} mins` : "",
    preparationTime: prep,
    allergens,
    ingredients,
    recipe: textValue(record, ["recipe"]),
    notes: textValue(record, ["notes"]),
    stockQuantity,
    variants,
    addons,
    availableAddons: addons,
    branches,
    branchName: branches.map((branch) => branch.name).filter(Boolean),
    branchId: branches[0]?.id || textValue(record, ["branchId"]),
    showAllBranches: boolValue(record, ["showAllBranches"], false),
    displayOrder,
    sort: displayOrder,
    createdBy: textValue(record, ["createdBy"]),
    createdByType: textValue(record, ["createdByType"]),
    createdByName: textValue(record, ["createdByName"]),
    createdByRole: textValue(record, ["createdByRole"]),
    createdAt: textValue(record, ["createdAt", "created_at"]),
    updatedAt: textValue(record, ["updatedAt", "updated_at"])
  };
}

function mapUserCategory(row) {
  const record = asRecord(row);
  if (!record) return null;
  const id = readId(record);
  if (!id) return null;
  const displayTags = normalizeTags(record.tags);
  const branches = mapBranchList(record.branch ?? record.branches ?? record.branchName);
  return {
    id,
    name: textValue(record, ["name", "categoryName", "title"]),
    slug: textValue(record, ["slug"]),
    description: textValue(record, ["description", "desc"]),
    image: textValue(record, ["image", "imageUrl", "banner", "photo"]),
    isActive: boolValue(record, ["isActive"], true),
    isFeatured: boolValue(record, ["isFeatured"], false),
    showAllBranches: boolValue(record, ["showAllBranches"], false),
    branches,
    branchName: branches.length ? branches.map((b) => b.name) : branchNames(record.branchName),
    branchId: branches[0]?.id || textValue(record, ["branchId"]),
    order: numberValue(record, ["sort", "displayOrder", "order"], 0),
    displayOrder: numberValue(record, ["displayOrder", "sort", "order"], 0),
    itemCount: numberValue(record, ["productsCount", "itemCount", "count"], 0),
    tags: displayTags.map((tag) => tag.key),
    displayTags,
    products: Array.isArray(record.products) ? record.products : []
  };
}

function apiMessage(data, fallback) {
  const record = asRecord(data);
  if (!record) return fallback;
  return textValue(record, ["message", "error", "msg"]) || fallback;
}

async function requestUserCatalog(path, params) {
  const query = new URLSearchParams();
  if (params.frontendDomainUrl) query.set("frontendDomainUrl", params.frontendDomainUrl);
  if (params.branchId) query.set("branchId", params.branchId);
  if (params.branchName) query.set("branchName", params.branchName);
  if (typeof params.showAllBranches === "boolean") {
    query.set("showAllBranches", params.showAllBranches ? "true" : "false");
  }

  const requestKey = `${path}?${query.toString()}`;

  return oncePerKey(requestKey, async () => {
    try {
      const response = await fetch(requestKey, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store"
      });
      const text = await response.text();
      let data;
      try {
        data = text ? JSON.parse(text) : { message: "Empty response from backend" };
      } catch {
        data = { message: text || "Backend returned non-JSON response." };
      }
      return { ok: response.ok, status: response.status, data };
    } catch (error) {
      return {
        ok: false,
        status: 503,
        data: { message: error instanceof Error ? error.message : "Network error" }
      };
    }
  });
}

async function getUserCatalogCategories(params = {}) {
  const frontendDomainUrl = params.frontendDomainUrl || getPublicFrontendDomainUrl();
  const result = await requestUserCatalog("/api/restaurant/user/catalog/categories", {
    frontendDomainUrl,
    branchId: params.branchId,
    branchName: params.branchName,
    showAllBranches: params.showAllBranches
  });
  const record = asRecord(result.data) || {};
  const list = Array.isArray(record.categories) ? record.categories : [];
  return {
    ...result,
    message: apiMessage(result.data, ""),
    count: typeof record.count === "number" ? record.count : list.length,
    success: record.success === true,
    frontendDomainUrl:
      typeof record.frontendDomainUrl === "string" ? record.frontendDomainUrl : frontendDomainUrl,
    branch: mapBranchList(record.branch),
    categories: list.map(mapUserCategory).filter(Boolean).sort((a, b) => a.order - b.order)
  };
}

async function getUserCatalogProducts(params = {}) {
  const frontendDomainUrl = params.frontendDomainUrl || getPublicFrontendDomainUrl();
  const result = await requestUserCatalog("/api/restaurant/user/catalog/products", {
    frontendDomainUrl,
    branchId: params.branchId,
    branchName: params.branchName,
    showAllBranches: params.showAllBranches
  });
  const record = asRecord(result.data) || {};
  const list = Array.isArray(record.products) ? record.products : [];
  return {
    ...result,
    message: apiMessage(result.data, ""),
    count: typeof record.count === "number" ? record.count : list.length,
    success: record.success === true,
    frontendDomainUrl:
      typeof record.frontendDomainUrl === "string" ? record.frontendDomainUrl : frontendDomainUrl,
    branch: mapBranchList(record.branch),
    products: list
      .map(mapUserProduct)
      .filter(Boolean)
      .sort((a, b) => (a.displayOrder ?? a.sort) - (b.displayOrder ?? b.sort))
  };
}

export {
  getUserCatalogCategories,
  getUserCatalogProducts,
  mapUserCategory,
  mapUserProduct,
  apiMessage as userCatalogApiMessage
};
