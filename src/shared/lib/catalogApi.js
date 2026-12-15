import { expireOwnerSession, getOwnerSession } from "./ownerSession";
const CATALOG_TAGS = [
  { key: "featured", label: "Featured", emoji: "⭐" },
  { key: "popular", label: "Popular", emoji: "🔥" },
  { key: "new", label: "New", emoji: "🆕" },
  { key: "recommended", label: "Recommended", emoji: "❤️" },
  { key: "bestseller", label: "Best Seller", emoji: "🏷️" },
  { key: "deal", label: "Deal", emoji: "🎁" },
  { key: "spicy", label: "Spicy", emoji: "🌶️" },
  { key: "healthy", label: "Healthy", emoji: "🥗" },
  { key: "vegetarian", label: "Vegetarian", emoji: "🌱" },
  { key: "nonvegetarian", label: "Non-Vegetarian", emoji: "🥩" },
  { key: "limitedtime", label: "Limited Time", emoji: "⏰" },
  { key: "outofstock", label: "Out of Stock", emoji: "🔴" }
];
const CATEGORY_TAG_LABELS = [
  "Fresh & Tasty",
  "Made Fresh",
  "Delicious Choices",
  "Taste You Love",
  "Freshly Made",
  "Made with Love",
  "Best in Taste",
  "Perfectly Delicious",
  "Quality & Taste",
  "Simply Delicious",
  "Fresh & Delicious",
  "Taste the Difference"
];
const CATEGORY_TAGS = CATALOG_TAGS.map((tag, index) => ({
  key: tag.key,
  label: CATEGORY_TAG_LABELS[index]
}));
function catalogTagLabel(tag) {
  return CATALOG_TAGS.find((item) => item.key === tag)?.label || tag;
}
function categoryTagLabel(tag) {
  return CATEGORY_TAGS.find((item) => item.key === tag)?.label || catalogTagLabel(tag);
}
function normalizeCategoryTags(tags) {
  const normalized = tags.map((tag) => {
    const acceptedTag = CATALOG_TAGS.find((item) => item.key === tag);
    if (acceptedTag) return acceptedTag.key;
    const legacyCategoryTag = CATEGORY_TAGS.find(
      (item) => item.key === tag || item.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") === tag
    );
    return legacyCategoryTag?.key;
  }).filter((tag) => Boolean(tag));
  return Array.from(new Set(normalized));
}
function authHeaders(json = false) {
  const session = getOwnerSession();
  const token = session?.token || (typeof window !== "undefined" ? localStorage.getItem("owner_token") : null);
  return {
    Accept: "application/json",
    ...json ? { "Content-Type": "application/json" } : {},
    ...token ? { Authorization: `Bearer ${token}` } : {}
  };
}
function getFrontendDomainUrl() {
  const sessionDomain = getOwnerSession()?.owner?.frontendDomainUrl;
  const configuredRestaurantDomain = process.env.NEXT_PUBLIC_RESTAURANT_DOMAIN;
  const browserOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const domain = typeof sessionDomain === "string" && sessionDomain.trim() || typeof configuredRestaurantDomain === "string" && configuredRestaurantDomain.trim() || browserOrigin || process.env.NEXT_PUBLIC_APP_URL || "";
  return domain.trim().replace(/\/$/, "");
}
function getPublicFrontendDomainUrl() {
  const browserOrigin = typeof window !== "undefined" ? window.location.origin : "";
  return browserOrigin || getFrontendDomainUrl();
}
function asRecord(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  return null;
}
function textValue(row, keys) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const nested =
        (typeof value.name === "string" && value.name.trim()) ||
        (typeof value.branchName === "string" && value.branchName.trim()) ||
        (typeof value.shortName === "string" && value.shortName.trim()) ||
        (typeof value.branchCode === "string" && value.branchCode.trim()) ||
        "";
      if (nested) return nested;
    }
  }
  return "";
}
function numberValue(row, keys, fallback = 0) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return fallback;
}
function boolValue(row, keys, fallback = true) {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const lower = value.trim().toLowerCase();
      if (["true", "1", "yes", "active", "available"].includes(lower)) return true;
      if (["false", "0", "no", "inactive", "unavailable", "out_of_stock"].includes(lower)) return false;
    }
    if (typeof value === "number") return value !== 0;
  }
  return fallback;
}
function readId(row) {
  for (const key of ["id", "_id", "categoryId", "productId"]) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
    const nested = asRecord(value);
    const oid = nested?.$oid || nested?.oid;
    if (typeof oid === "string" && oid.trim()) return oid.trim();
  }
  return "";
}
function collectLists(data) {
  const lists = [];
  const push = (value) => {
    if (Array.isArray(value)) lists.push(value);
  };
  push(data);
  const record = asRecord(data);
  if (record) {
    for (const key of [
      "categories",
      "products",
      "data",
      "items",
      "results",
      "list",
      "docs",
      "rows"
    ]) {
      push(record[key]);
    }
    const nested = asRecord(record.data);
    if (nested) {
      for (const key of ["categories", "products", "items", "results", "list", "docs", "rows"]) {
        push(nested[key]);
      }
    }
  }
  return lists;
}
function stringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === "string") return item.trim();
    const record = asRecord(item);
    // Prefer machine keys for tag/branch objects ({ key, label, emoji })
    return record ? textValue(record, ["key", "tag", "value", "id", "name", "label"]) : "";
  }).filter(Boolean);
}

function mapBranchRef(row) {
  if (typeof row === "string" && row.trim()) {
    return { id: row.trim(), name: row.trim(), slug: "", branchCode: "" };
  }
  const record = asRecord(row);
  if (!record) return null;
  const id = readId(record) || textValue(record, ["branchId"]);
  const name = textValue(record, ["name", "branchName", "branchCode", "shortName"]);
  if (!id && !name) return null;
  return {
    id: id || name,
    name: name || id,
    slug: textValue(record, ["slug"]),
    branchCode: textValue(record, ["branchCode", "shortName", "code"])
  };
}

function mapBranchList(value) {
  if (Array.isArray(value)) {
    return value.map(mapBranchRef).filter((item) => Boolean(item));
  }
  if (value == null || value === "") return [];
  const one = mapBranchRef(value);
  return one ? [one] : [];
}

function mapTagDetails(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === "string" && item.trim()) {
        const key = item.trim();
        const known = CATALOG_TAGS.find((tag) => tag.key === key);
        return {
          key,
          label: known?.label || key,
          emoji: known?.emoji || "",
          isActive: true
        };
      }
      const record = asRecord(item);
      if (!record) return null;
      const key = textValue(record, ["key", "tag", "value", "id"]);
      if (!key) return null;
      const known = CATALOG_TAGS.find((tag) => tag.key === key);
      return {
        key,
        label: textValue(record, ["label", "name"]) || known?.label || key,
        emoji: textValue(record, ["emoji", "icon"]) || known?.emoji || "",
        isActive: boolValue(record, ["isActive", "active"], true)
      };
    })
    .filter((item) => Boolean(item));
}

function mapCreatedByProfile(value, fallback = {}) {
  const record = asRecord(value);
  const name =
    (record && textValue(record, ["name", "fullName"])) ||
    [record && textValue(record, ["firstName"]), record && textValue(record, ["lastName"])]
      .filter(Boolean)
      .join(" ") ||
    textValue(fallback, ["createdByName"]) ||
    "";
  const id =
    (record && (readId(record) || textValue(record, ["userId", "staffId", "ownerId"]))) ||
    textValue(fallback, ["createdBy"]) ||
    "";
  const email = (record && textValue(record, ["email"])) || textValue(fallback, ["createdByEmail"]) || "";
  const roleName =
    (record && textValue(record, ["roleName", "role", "accountType"])) ||
    textValue(fallback, ["createdByRole"]) ||
    textValue(fallback, ["createdByType"]) ||
    "";
  const accountType =
    (record && textValue(record, ["accountType", "type"])) ||
    textValue(fallback, ["createdByType"]) ||
    "";
  const staffType =
    (record && textValue(record, ["staffType"])) ||
    textValue(fallback, ["createdByStaffType"]) ||
    "";
  const profilePitcher =
    (record &&
      textValue(record, [
        "profilePitcher",
        "profilePicture",
        "profileImage",
        "avatar",
        "image",
        "photo"
      ])) ||
    "";
  const countryCode = (record && textValue(record, ["countryCode"])) || "";
  const contactNumber = (record && textValue(record, ["contactNumber", "phone", "mobile"])) || "";
  const phone =
    contactNumber && countryCode && !String(contactNumber).startsWith("+")
      ? `${countryCode} ${contactNumber}`
      : contactNumber || "";
  const addressParts = record
    ? [
        textValue(record, ["address"]),
        textValue(record, ["city"]),
        textValue(record, ["district"]),
        textValue(record, ["province"]),
        textValue(record, ["country"])
      ].filter(Boolean)
    : [];
  return {
    id,
    name: name || "Unknown",
    firstName: (record && textValue(record, ["firstName"])) || "",
    lastName: (record && textValue(record, ["lastName"])) || "",
    fatherName: (record && textValue(record, ["fatherName"])) || "",
    email,
    roleName,
    accountType,
    staffType,
    profilePitcher,
    gender: (record && textValue(record, ["gender"])) || "",
    countryCode,
    contactNumber,
    phone,
    address: (record && textValue(record, ["address"])) || "",
    country: (record && textValue(record, ["country"])) || "",
    province: (record && textValue(record, ["province"])) || "",
    district: (record && textValue(record, ["district"])) || "",
    city: (record && textValue(record, ["city"])) || "",
    fullAddress: addressParts.join(", "),
    cnic: (record && textValue(record, ["cnic"])) || "",
    dateOfBirth: (record && textValue(record, ["dateOfBirth"])) || "",
    isActive: record ? boolValue(record, ["isActive", "active"], true) : true
  };
}
function extractUploadedImageUrl(data) {
  const record = asRecord(data);
  if (!record) return "";
  const nested = [record.data, record.image, record.result, record.upload, record].map(asRecord).find(Boolean) || record;
  return textValue(nested, ["url", "image", "imageUrl", "secure_url", "path", "profilePitcher"]);
}
function extractRecordId(data) {
  const record = asRecord(data);
  if (!record) return "";
  const nested = [record.category, record.product, record.data, record].map(asRecord).find(Boolean);
  return readId(nested || record);
}
function mapCategory(row) {
  const record = asRecord(row);
  if (!record) return null;
  const id = readId(record);
  if (!id) return null;
  const branches = mapBranchList(record.branch ?? record.branches);
  const primaryBranch = branches[0] || null;
  const branchName =
    primaryBranch?.name ||
    textValue(record, ["branchName"]) ||
    "";
  const rawBranchId = primaryBranch?.id || textValue(record, ["branchId"]) || "";
  const branchId = /^[a-fA-F0-9]{24}$/.test(rawBranchId) ? rawBranchId : "";
  const tagDetails = mapTagDetails(record.tags);
  const tags = normalizeCategoryTags(
    tagDetails.length ? tagDetails.map((tag) => tag.key) : stringArray(record.tags)
  );
  const products = Array.isArray(record.products) ? record.products : [];
  const productDetails = Array.isArray(record.productDetails) ? record.productDetails : products;
  const productsCount = numberValue(
    record,
    ["productsCount", "itemCount", "count", "productCount"],
    productDetails.length || products.length
  );
  return {
    id,
    merchantId: textValue(record, ["merchantId", "merchant_id"]),
    bussinessId: textValue(record, ["bussinessId", "businessId"]),
    name: textValue(record, ["name", "categoryName", "title"]),
    slug: textValue(record, ["slug"]),
    image: textValue(record, ["image", "imageUrl", "banner", "photo"]),
    description: textValue(record, ["description", "desc"]),
    icon: textValue(record, ["icon", "emoji"]) || "🍽️",
    isActive: boolValue(record, ["isActive", "active", "status"], true),
    isFeatured: boolValue(record, ["isFeatured"], tags.includes("featured")),
    showAllBranches: boolValue(record, ["showAllBranches"], false),
    order: numberValue(record, ["sort", "order", "displayOrder"], 0),
    displayOrder: numberValue(record, ["displayOrder", "sort", "order"], 0),
    branches,
    branchId,
    branchName: branchName || void 0,
    itemCount: productsCount,
    productsCount,
    products,
    productDetails,
    tags,
    tagDetails,
    createdBy: textValue(record, ["createdBy"]),
    createdByType: textValue(record, ["createdByType"]),
    createdByName: textValue(record, ["createdByName"]),
    createdByRole: textValue(record, ["createdByRole"]),
    createdByStaffType: textValue(record, ["createdByStaffType"]),
    createdByProfile: mapCreatedByProfile(record.createdByProfile, record),
    createdAt: textValue(record, [
      "createdAt",
      "created_at",
      "createdOn",
      "created",
      "postedAt",
      "date"
    ]),
    updatedAt: textValue(record, ["updatedAt", "updated_at", "updatedOn", "modifiedAt"])
  };
}
function computeFinalPrice(price, discountPercent) {
  const base = Number(price) || 0;
  const pct = Math.max(0, Math.min(100, Number(discountPercent) || 0));
  if (base <= 0 || pct <= 0) return base;
  return Math.round(base * (1 - pct / 100) * 100) / 100;
}

function mapVariantItem(row, index = 0) {
  const record = asRecord(row);
  if (!record) return null;
  const name = textValue(record, ["name", "title"]);
  if (!name) return null;
  const quantity = Math.max(1, numberValue(record, ["quantity", "qty"], 1));
  const price = numberValue(record, ["price"], 0);
  const id = textValue(record, ["id", "_id"]);
  return {
    ...(id ? { id } : {}),
    name,
    quantity,
    price,
    image: textValue(record, ["image", "imageUrl"])
  };
}

function mapVariant(row, index = 0) {
  const record = asRecord(row);
  if (!record) return null;
  const name = textValue(record, ["name", "title", "size"]);
  if (!name) return null;
  const items = (Array.isArray(record.items) ? record.items : [])
    .map((item, itemIndex) => mapVariantItem(item, itemIndex))
    .filter(Boolean);
  const itemsSubtotal = items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.price) || 0),
    0
  );
  const legacyPrice = numberValue(record, ["price", "sellingPrice"], 0);
  const price = itemsSubtotal > 0 ? itemsSubtotal : legacyPrice;
  const discount = numberValue(record, ["discount", "discountPercent"], 0);
  const finalPrice = numberValue(
    record,
    ["finalPrice"],
    computeFinalPrice(price, discount)
  );
  const hasDiscount = boolValue(
    record,
    ["hasDiscount"],
    discount > 0 && finalPrice < price
  );
  return {
    id: textValue(record, ["id", "_id"]) || `variant-${index}`,
    name,
    size: textValue(record, ["size"]) || name,
    portion: textValue(record, ["portion"]) || "1",
    image: textValue(record, ["image", "imageUrl"]),
    price,
    discount,
    discountType: textValue(record, ["discountType"]) || "",
    finalPrice,
    hasDiscount,
    discountAmount: numberValue(
      record,
      ["discountAmount"],
      Math.max(0, price - finalPrice)
    ),
    discountPercent: numberValue(record, ["discountPercent"], discount),
    calories: numberValue(record, ["calories"], 0) || undefined,
    preparationTime: numberValue(record, ["preparationTime"], 0) || undefined,
    availableFrom: textValue(record, ["availableFrom"]),
    availableTo: textValue(record, ["availableTo"]),
    availableDays: stringArray(record.availableDays),
    recipe: textValue(record, ["recipe"]),
    notes: textValue(record, ["notes"]),
    allergens: stringArray(record.allergens),
    sku: textValue(record, ["sku"]),
    isActive: boolValue(record, ["isActive", "active"], true),
    items,
    ...(itemsSubtotal > 0 ? { itemsSubtotal } : {})
  };
}

function mapAddon(row, index = 0) {
  const record = asRecord(row);
  if (!record) return null;
  const name = textValue(record, ["name", "title"]);
  if (!name) return null;
  return {
    id: textValue(record, ["id", "_id"]) || `addon-${index}`,
    name,
    price: numberValue(record, ["price"], 0),
    unit: textValue(record, ["unit"]) || "pc",
    unitQuantity: numberValue(record, ["unitQuantity", "unitQty"], 1),
    isActive: boolValue(record, ["isActive", "active"], true),
    isRequired: boolValue(record, ["isRequired", "required"], false),
    maxQuantity: numberValue(record, ["maxQuantity", "maxQty"], 0) || undefined,
    image: textValue(record, ["image", "imageUrl"]) || void 0
  };
}

function mapExtra(row, index = 0) {
  const record = asRecord(row);
  if (!record) return null;
  const name = textValue(record, ["name", "title"]);
  if (!name) return null;
  const unitQuantity = numberValue(
    record,
    ["unitQuantity", "unitQty", "quantity", "qty", "size", "volume", "amount"],
    1
  );
  return {
    id: textValue(record, ["id", "_id"]) || `extra-${index}`,
    name,
    price: numberValue(record, ["price"], 0),
    image: textValue(record, ["image", "imageUrl"]),
    description: textValue(record, ["description", "desc"]),
    unit: textValue(record, ["unit", "unitType", "uom", "measure"]) || "pc",
    unitQuantity: unitQuantity > 0 ? unitQuantity : 1,
    isActive: boolValue(record, ["isActive", "active"], true),
    isRequired: boolValue(record, ["isRequired", "required"], false),
    maxQuantity: numberValue(record, ["maxQuantity", "maxQty"], 0) || undefined
  };
}

function mapIngredient(row, index = 0) {
  const record = asRecord(row);
  if (!record) return null;
  const name = textValue(record, ["name", "title"]);
  if (!name) return null;
  return {
    id: textValue(record, ["id", "_id"]) || `ingredient-${index}`,
    name,
    quantity: numberValue(record, ["quantity", "qty"], 1),
    unit: textValue(record, ["unit"]) || "pc"
  };
}

function mapProduct(row) {
  const record = asRecord(row);
  if (!record) return null;
  const id = readId(record);
  if (!id) return null;
  const tagDetails = mapTagDetails(record.tags);
  const tags = tagDetails.length
    ? tagDetails.map((tag) => tag.key)
    : stringArray(record.tags);
  let calories = numberValue(record, ["calories"], 0);
  let prep = numberValue(record, ["preparationTime"], 0);
  const branches = mapBranchList(
    record.branch ?? record.branches ?? record.branchName
  );
  const primaryBranch = branches[0] || null;
  const branchName =
    primaryBranch?.name ||
    (Array.isArray(record.branchName)
      ? String(record.branchName[0] || "").trim()
      : textValue(record, ["branchName", "branch"]));
  const rawProductBranchId =
    primaryBranch?.id || textValue(record, ["branchId"]) || "";
  const branchId = /^[a-fA-F0-9]{24}$/.test(rawProductBranchId)
    ? rawProductBranchId
    : "";
  const showAllBranches = boolValue(record, ["showAllBranches"], false);
  const categoryRecord = asRecord(record.category);
  const categoryId =
    textValue(record, ["categoryId", "category_id"]) ||
    (categoryRecord ? readId(categoryRecord) : "") ||
    textValue(record, ["category"]);
  const categoryName =
    (categoryRecord && textValue(categoryRecord, ["name", "title"])) ||
    textValue(record, ["categoryName"]);
  const variants = (Array.isArray(record.variants) ? record.variants : [])
    .map((item, index) => mapVariant(item, index))
    .filter(Boolean);
  const topLevelPrice = numberValue(
    record,
    ["price", "sellingPrice", "amount", "salePrice"],
    0
  );
  let price = topLevelPrice;
  let discount = numberValue(record, ["discount", "discountPercent"], 0);
  let finalPrice = numberValue(record, ["finalPrice"], NaN);
  const primaryVariant =
    variants.find((variant) => variant.isActive !== false) || variants[0] || null;
  // Dual shape: simple products use top-level price; variant products omit it
  if (primaryVariant && variants.length > 0 && topLevelPrice <= 0) {
    price =
      Number(primaryVariant.price) ||
      Number(primaryVariant.listPrice) ||
      Number(primaryVariant.finalPrice) ||
      0;
    discount = Number(
      primaryVariant.discount ?? primaryVariant.discountPercent ?? 0
    );
    finalPrice =
      Number(primaryVariant.finalPrice) ||
      computeFinalPrice(price, discount);
    if (!calories && primaryVariant.calories) {
      calories = Number(primaryVariant.calories) || 0;
    }
    if (!prep && primaryVariant.preparationTime) {
      prep = Number(primaryVariant.preparationTime) || 0;
    }
  }
  if (!Number.isFinite(finalPrice) || finalPrice < 0) {
    finalPrice = computeFinalPrice(price, discount);
  }
  const hasDiscount = boolValue(
    record,
    ["hasDiscount"],
    discount > 0 && finalPrice < price
  );
  const discountAmount = numberValue(
    record,
    ["discountAmount"],
    Math.max(0, price - finalPrice)
  );
  const discountPercent = numberValue(record, ["discountPercent"], discount);
  const discountPrice = numberValue(
    record,
    ["discountPrice"],
    hasDiscount ? finalPrice : 0
  );
  let promotionalTag;
  if (boolValue(record, ["isFeatured"], false) || tags.includes("featured")) {
    promotionalTag = { type: "best_seller", text: "Best Seller" };
  } else if (tags.includes("new")) {
    promotionalTag = { type: "new", text: "New" };
  } else if (hasDiscount || tags.includes("discount")) {
    promotionalTag = { type: "discount", text: "Offer" };
  }
  const addons = (Array.isArray(record.addons) ? record.addons : [])
    .map((item, index) => mapAddon(item, index))
    .filter(Boolean);
  const extras = (Array.isArray(record.extras) ? record.extras : [])
    .map((item, index) => mapExtra(item, index))
    .filter(Boolean);
  const ingredients = (Array.isArray(record.ingredients) ? record.ingredients : [])
    .map((item, index) => mapIngredient(item, index))
    .filter(Boolean);
  const availableAddons = addons.map((addon) => ({
    id: addon.id,
    name: addon.name,
    price: addon.price
  }));
  const availabilityStatus =
    textValue(record, ["availabilityStatus"]) || "available";
  const isActive = boolValue(record, ["isActive"], true);
  const isFeatured = boolValue(record, ["isFeatured"], tags.includes("featured"));
  const isRecommended = boolValue(
    record,
    ["isRecommended"],
    tags.includes("recommended") || tags.includes("popular")
  );
  const displayOrder = numberValue(record, ["displayOrder", "sort", "order"], 0);
  const image = textValue(record, ["image", "img", "imageUrl", "photo"]);
  const topRecipe = textValue(record, ["recipe"]);
  const topNotes = textValue(record, ["notes"]);
  const topAllergens = stringArray(record.allergens);
  const topDays = stringArray(record.availableDays);
  const topFrom = textValue(record, ["availableFrom"]);
  const topTo = textValue(record, ["availableTo"]);
  const hasSizeVariants = Boolean(primaryVariant && variants.length > 0);
  return {
    id,
    merchantId: textValue(record, ["merchantId", "merchant_id", "ownerId"]),
    bussinessId: textValue(record, ["bussinessId", "businessId"]),
    name: textValue(record, ["name", "productName", "title"]),
    slug: textValue(record, ["slug"]),
    category: categoryId,
    categoryId,
    categoryName,
    categoryRef: categoryRecord
      ? {
          id: categoryId,
          name: categoryName,
          slug: textValue(categoryRecord, ["slug"]),
          showAllBranches: boolValue(categoryRecord, ["showAllBranches"], false)
        }
      : null,
    price: hasDiscount ? finalPrice : price,
    listPrice: price,
    originalPrice: hasDiscount ? price : void 0,
    finalPrice,
    discount,
    discountType:
      textValue(record, ["discountType"]) ||
      primaryVariant?.discountType ||
      "",
    discountPercent,
    discountAmount,
    hasDiscount,
    rating: numberValue(record, ["rating", "avgRating"], 4.8),
    reviewsCount: numberValue(record, ["reviewsCount", "reviewCount"], 0),
    description: textValue(record, ["description", "desc"]),
    image,
    isPopular: tags.includes("popular") || isRecommended,
    isFeatured,
    isRecommended,
    inStock:
      !["unavailable", "out_of_stock"].includes(availabilityStatus.toLowerCase()) &&
      boolValue(record, ["inStock"], isActive),
    tags,
    tagDetails,
    promotionalTag,
    calories: calories || void 0,
    prepTime: prep ? `${prep} mins` : textValue(record, ["prepTime"]),
    availableAddons,
    branchAvailability: branchName
      ? [branchName]
      : stringArray(record.branchAvailability || record.branchIds),
    sku: textValue(record, ["sku"]),
    costPrice: numberValue(record, ["costPrice"], 0),
    sellingPrice: price,
    discountPrice,
    tax: numberValue(record, ["tax"], 0),
    stockQuantity: numberValue(record, ["stockQuantity"], 0),
    recipe: topRecipe || (hasSizeVariants ? primaryVariant?.recipe || "" : ""),
    notes: topNotes || (hasSizeVariants ? primaryVariant?.notes || "" : ""),
    allergens: topAllergens.length
      ? topAllergens
      : hasSizeVariants
        ? primaryVariant?.allergens || []
        : [],
    availableDays: topDays.length
      ? topDays
      : hasSizeVariants
        ? primaryVariant?.availableDays || []
        : [],
    availableFrom:
      topFrom || (hasSizeVariants ? primaryVariant?.availableFrom || "" : ""),
    availableTo: topTo || (hasSizeVariants ? primaryVariant?.availableTo || "" : ""),
    preparationTime: prep,
    hasSizeVariants,
    variants,
    addons,
    extras,
    ingredients,
    availabilityStatus,
    isActive,
    sort: displayOrder,
    displayOrder,
    branches,
    branchId,
    branchName,
    showAllBranches,
    createdBy: textValue(record, ["createdBy"]),
    createdByType: textValue(record, ["createdByType"]),
    createdByName: textValue(record, ["createdByName"]),
    createdByRole: textValue(record, ["createdByRole"]),
    createdByStaffType: textValue(record, ["createdByStaffType"]),
    createdByProfile: mapCreatedByProfile(record.createdByProfile, record),
    createdAt: textValue(record, [
      "createdAt",
      "created_at",
      "createdOn",
      "created",
      "postedAt",
      "date"
    ]),
    updatedAt: textValue(record, ["updatedAt", "updated_at", "updatedOn", "modifiedAt"])
  };
}
function mapList(data, mapper) {
  let best = [];
  for (const list of collectLists(data)) {
    const mapped = list.map(mapper).filter((item) => Boolean(item));
    if (mapped.length >= best.length) best = mapped;
  }
  return best;
}
async function catalogRequest(path, method, body) {
  try {
    const response = await fetch(path, {
      method,
      headers: authHeaders(Boolean(body)),
      ...body ? { body: JSON.stringify(body) } : {}
    });
    if (response.status === 401) {
      expireOwnerSession();
    }
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    console.error("Catalog API Error:", error);
    return { ok: false, status: 500, data: null };
  }
}
function buildListQuery(params) {
  const query = new URLSearchParams();
  if (params.frontendDomainUrl) query.set("frontendDomainUrl", params.frontendDomainUrl);
  if (params.branchId) query.set("branchId", params.branchId);
  if (params.branchName) query.set("branchName", params.branchName);
  if (typeof params.showAllBranches === "boolean") {
    query.set("showAllBranches", params.showAllBranches ? "true" : "false");
  }
  if (params.tag) query.set("tag", params.tag);
  return query.toString();
}
async function getCategories(params) {
  const result = await catalogRequest(
    `/api/restaurant/catalog/categories?${buildListQuery(params)}`,
    "GET"
  );
  const payload = asRecord(result.data) || {};
  return {
    ...result,
    categories: mapList(result.data, mapCategory),
    count: typeof payload.count === "number" ? payload.count : undefined,
    showAllBranches: payload.showAllBranches === true,
    branch: mapBranchList(payload.branch),
    frontendDomainUrl:
      typeof payload.frontendDomainUrl === "string" ? payload.frontendDomainUrl : undefined,
    message: typeof payload.message === "string" ? payload.message : undefined,
    success: payload.success === true
  };
}
async function createCategory(payload) {
  return catalogRequest("/api/restaurant/catalog/categories", "POST", payload);
}
async function updateCategory(id, payload) {
  return catalogRequest(`/api/restaurant/catalog/categories/${encodeURIComponent(id)}`, "PUT", payload);
}
async function deleteCategory(id, frontendDomainUrl) {
  const query = new URLSearchParams({ frontendDomainUrl });
  return catalogRequest(
    `/api/restaurant/catalog/categories/${encodeURIComponent(id)}?${query.toString()}`,
    "DELETE"
  );
}
async function mapProductResponse(result) {
  const payload = asRecord(result.data) || {};
  const product =
    mapProduct(payload.product) ||
    mapProduct(payload) ||
    mapList(result.data, mapProduct)[0] ||
    null;
  return {
    ...result,
    product,
    showAllBranches: payload.showAllBranches === true,
    branch: mapBranchList(payload.branch),
    frontendDomainUrl:
      typeof payload.frontendDomainUrl === "string" ? payload.frontendDomainUrl : undefined,
    message: typeof payload.message === "string" ? payload.message : undefined,
    success: payload.success === true
  };
}
async function getProducts(params) {
  const result = await catalogRequest(
    `/api/restaurant/catalog/products?${buildListQuery(params)}`,
    "GET"
  );
  const payload = asRecord(result.data) || {};
  return {
    ...result,
    products: mapList(result.data, mapProduct),
    count: typeof payload.count === "number" ? payload.count : undefined,
    showAllBranches: payload.showAllBranches === true,
    branch: mapBranchList(payload.branch),
    frontendDomainUrl:
      typeof payload.frontendDomainUrl === "string" ? payload.frontendDomainUrl : undefined,
    message: typeof payload.message === "string" ? payload.message : undefined,
    success: payload.success === true
  };
}
async function getProduct(id, frontendDomainUrl, branchName) {
  const query = new URLSearchParams({ frontendDomainUrl });
  if (branchName) query.set("branchName", branchName);
  const result = await catalogRequest(
    `/api/restaurant/catalog/products/${encodeURIComponent(id)}?${query.toString()}`,
    "GET"
  );
  return mapProductResponse(result);
}
async function createProduct(payload) {
  const result = await catalogRequest("/api/restaurant/catalog/products", "POST", payload);
  return mapProductResponse(result);
}
async function updateProduct(id, payload) {
  const result = await catalogRequest(
    `/api/restaurant/catalog/products/${encodeURIComponent(id)}`,
    "PUT",
    payload
  );
  return mapProductResponse(result);
}
async function deleteProduct(id, frontendDomainUrl = getFrontendDomainUrl()) {
  const query = new URLSearchParams({ frontendDomainUrl });
  return catalogRequest(
    `/api/restaurant/catalog/products/${encodeURIComponent(id)}?${query.toString()}`,
    "DELETE"
  );
}
async function uploadCatalogImage(file, type, frontendDomainUrl) {
  try {
    const body = new FormData();
    body.append("frontendDomainUrl", frontendDomainUrl);
    body.append("type", type);
    body.append("image", file);
    const response = await fetch("/api/restaurant/catalog/upload-image", {
      method: "POST",
      headers: authHeaders(),
      body
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    return {
      ok: response.ok,
      status: response.status,
      data,
      imageUrl: extractUploadedImageUrl(data)
    };
  } catch (error) {
    console.error("Catalog Upload API Error:", error);
    return { ok: false, status: 500, data: null, imageUrl: "" };
  }
}
function apiMessage(data, fallback) {
  const raw = data && typeof data === "object" && "message" in data ? String(data.message || "") : "";
  if (!raw || raw.includes("<")) return fallback;
  return raw;
}
export {
  CATALOG_TAGS,
  CATEGORY_TAGS,
  apiMessage,
  catalogTagLabel,
  categoryTagLabel,
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  extractRecordId,
  extractUploadedImageUrl,
  getCategories,
  getFrontendDomainUrl,
  getProduct,
  getProducts,
  getPublicFrontendDomainUrl,
  mapProduct,
  updateCategory,
  updateProduct,
  uploadCatalogImage
};
