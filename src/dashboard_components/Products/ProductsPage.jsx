import { useEffect, useMemo, useRef, useState } from "react";
import { useRestaurant } from '@/contexts/RestaurantContext';
import { useBranchScope } from '@/shared/lib/useBranchScope';
import { CatalogImageField } from '@/dashboard_components/Layout/CatalogImageField';
import {
  apiMessage,
  CATALOG_TAGS,
  categoryTagLabel,
  createProduct,
  deleteProduct as deleteCatalogProduct,
  getCategories,
  getFrontendDomainUrl,
  getProducts,
  updateProduct as updateCatalogProduct
} from '@/shared/lib/catalogApi';
import {
  ArrowLeft,
  Ban,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  Clock,
  Edit2,
  Eye,
  Flame,
  FolderOpen,
  ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Package,
  PackageX,
  Percent,
  Plus,
  Power,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UtensilsCrossed,
  Wallet,
  X
} from "lucide-react";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

const ALL_DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday"
];

const SURFACE =
  "rounded-2xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#14171C)]";
const INPUT =
  "mt-1.5 w-full rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)] px-3.5 py-2.5 text-sm text-[var(--admin-text,#fff)] placeholder:text-[var(--admin-faint,#737373)] focus:border-[var(--color-admin-accent,#FF5A1F)] focus:outline-none focus:ring-[3px] focus:ring-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_15%,transparent)] transition-all";

const DISCOUNT_TYPES = [
  { value: "promo", label: "Promo" },
  { value: "seasonal", label: "Seasonal" },
  { value: "flash", label: "Flash" },
  { value: "festival", label: "Festival" },
  { value: "happy_hour", label: "Happy hour" },
  { value: "loyalty", label: "Loyalty" }
];

function normalizeDiscountType(value) {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (!raw) return "promo";
  if (DISCOUNT_TYPES.some((item) => item.value === raw)) return raw;
  return raw;
}

function parseAllergensList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || "").trim()).filter(Boolean);
  }
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeAvailableDays(value, fallback = ALL_DAYS) {
  if (!Array.isArray(value)) return [...fallback];
  const days = value
    .map((day) => String(day || "").toLowerCase().trim())
    .filter(Boolean);
  if (days.length === 0) return [...fallback];
  return days;
}

function selectedAvailableDays(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((day) => String(day || "").toLowerCase().trim())
    .filter(Boolean);
}

const emptyForm = {
  name: "",
  slug: "",
  sku: "",
  sort: "1",
  description: "",
  category: "",
  image: "",
  stockQuantity: "100",
  calories: "520",
  preparationTime: "15",
  recipe: "",
  notes: "",
  allergens: "",
  availableFrom: "11:00",
  availableTo: "23:00",
  availableDays: [...ALL_DAYS],
  availabilityStatus: "available",
  tags: [],
  isActive: true,
  isFeatured: false,
  isRecommended: false,
  showAllBranches: false,
  branchName: "",
  price: "",
  discount: "0",
  discountType: "promo",
  ingredientName: "",
  ingredientQty: "1",
  ingredientUnit: "pc"
};

const emptyVariant = () => ({
  name: "Regular",
  size: "Regular",
  portion: "1 serving",
  image: "",
  price: "",
  discount: "0",
  discountType: "promo",
  calories: "520",
  preparationTime: "15",
  availableFrom: "11:00",
  availableTo: "23:00",
  availableDays: [...ALL_DAYS],
  recipe: "",
  notes: "",
  allergens: "",
  sku: "",
  isActive: true
});

const emptyAddonRow = () => ({
  name: "",
  price: "",
  image: "",
  unit: "pc",
  unitQuantity: "1",
  maxQuantity: "",
  isRequired: false,
  isActive: true
});

const emptyExtra = () => ({
  name: "",
  price: "",
  image: "",
  description: "",
  unit: "pc",
  unitQuantity: "1",
  maxQuantity: "",
  isRequired: false,
  isActive: true
});

function slugifyProduct(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseProductDate(value) {
  if (value === void 0 || value === null || value === "") return null;
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function formatProductDateTime(value) {
  const date = parseProductDate(value);
  if (!date) return { date: "—", time: "", weekday: "", full: "—" };
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const dateLabel = `${day}/${month}/${date.getFullYear()}`;
  const timeLabel = date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
  const weekday = WEEKDAYS[date.getDay()];
  return {
    date: dateLabel,
    time: timeLabel,
    weekday,
    full: `${weekday}, ${dateLabel} · ${timeLabel}`
  };
}

function computeFinalPrice(price, discountPercent) {
  const base = Number(price) || 0;
  const pct = Math.min(100, Math.max(0, Number(discountPercent) || 0));
  return Math.round(base * (1 - pct / 100) * 100) / 100;
}

function productListPrice(product) {
  const list = Number(product.listPrice ?? product.sellingPrice ?? 0);
  if (list > 0) return list;
  if (product.hasDiscount && product.finalPrice != null) {
    return Number(product.discountAmount || 0) + Number(product.finalPrice || 0);
  }
  return Number(product.price) || 0;
}

function productFinalPrice(product) {
  if (product.finalPrice != null && product.finalPrice !== "") {
    return Number(product.finalPrice) || 0;
  }
  const list = productListPrice(product);
  const pct = Number(product.discountPercent ?? product.discount ?? 0) || 0;
  return computeFinalPrice(list, pct);
}

function tagToneClass(key) {
  const k = String(key || "").toLowerCase();
  if (k === "featured") return "border-amber-500/25 bg-amber-500/10 text-amber-300";
  if (k === "popular") return "border-[#FF5A1F]/25 bg-[#FF5A1F]/10 text-[#FF5A1F]";
  if (k === "recommended") return "border-rose-500/25 bg-rose-500/10 text-rose-300";
  if (k === "new") return "border-sky-500/25 bg-sky-500/10 text-sky-300";
  if (k === "bestseller") return "border-violet-500/25 bg-violet-500/10 text-violet-300";
  if (k === "deal") return "border-emerald-500/25 bg-emerald-500/10 text-emerald-300";
  return "border-[#FF5A1F]/20 bg-[#FF5A1F]/10 text-[#FF5A1F]";
}

function creatorRoleLabel(product) {
  const profile = product?.createdByProfile || {};
  const role =
    profile.roleName ||
    product?.createdByRole ||
    profile.accountType ||
    product?.createdByType ||
    "";
  const staffType = profile.staffType || product?.createdByStaffType || "";
  if (!role && !staffType) return "Unknown";
  if (staffType && role && staffType.toLowerCase() !== role.toLowerCase()) {
    return `${role}`;
  }
  return role || staffType;
}

function creatorTypeBadge(product) {
  const type = String(
    product?.createdByProfile?.accountType || product?.createdByType || ""
  ).toLowerCase();
  if (type === "owner") {
    return { label: "Owner", className: "bg-amber-500/15 text-amber-300 border-amber-500/25" };
  }
  if (type === "staff" || type === "manager") {
    return {
      label: creatorRoleLabel(product) || "Staff",
      className: "bg-sky-500/15 text-sky-300 border-sky-500/25"
    };
  }
  return {
    label: creatorRoleLabel(product) || "User",
    className: "bg-[#252830] text-neutral-300 border-[#292D35]"
  };
}

function ProductTags({ product, limit = 0, singleRow = false, stacked = false }) {
  const details =
    Array.isArray(product?.tagDetails) && product.tagDetails.length
      ? product.tagDetails
      : (product?.tags || []).map((tag) => {
          const known = CATALOG_TAGS.find((item) => item.key === tag);
          return {
            key: tag,
            label: known?.label || categoryTagLabel(tag),
            emoji: known?.emoji || ""
          };
        });
  if (!details.length) {
    return <span className="text-[11px] text-neutral-500">No tags</span>;
  }
  const capped = (singleRow || stacked) && limit <= 0 ? 3 : limit;
  const visible = capped > 0 ? details.slice(0, capped) : details;
  const remaining = capped > 0 ? Math.max(0, details.length - capped) : 0;
  return (
    <div
      className={
        stacked
          ? "flex flex-col gap-1"
          : `flex gap-1.5 ${singleRow ? "flex-nowrap overflow-hidden" : "flex-wrap"}`
      }
    >
      {visible.map((tag) => (
        <span
          key={tag.key}
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold ${tagToneClass(tag.key)}`}
          title={tag.label}
        >
          <span>{tag.emoji || "🏷️"}</span>
          <span className="whitespace-nowrap">{tag.label}</span>
        </span>
      ))}
      {remaining > 0 ? (
        <span
          className="inline-flex shrink-0 items-center rounded-lg border border-[#292D35] bg-[#14171C] px-2 py-1 text-[10px] font-bold text-neutral-400"
          title={`${remaining} more tags`}
        >
          +{remaining} more
        </span>
      ) : null}
    </div>
  );
}

function CreatorAvatar({ profile, size = "md" }) {
  const dims = size === "lg" ? "h-12 w-12 text-sm" : size === "sm" ? "h-8 w-8 text-[10px]" : "h-10 w-10 text-xs";
  const name = profile?.name || "?";
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  if (profile?.profilePitcher) {
    return (
      <img
        src={profile.profilePitcher}
        alt={name}
        className={`${dims} shrink-0 rounded-full object-cover border border-[#292D35]`}
      />
    );
  }
  return (
    <div
      className={`${dims} shrink-0 rounded-full border border-[#292D35] bg-[#101216] text-neutral-300 font-black flex items-center justify-center`}
    >
      {initial}
    </div>
  );
}

function ProductCreatorCard({
  product,
  onOpen,
  compact = false,
  detailed = false,
  isLight = false
}) {
  const profile = product?.createdByProfile || {};
  const badge = creatorTypeBadge(product);
  const typeLabel =
    profile.accountType ||
    product?.createdByType ||
    profile.staffType ||
    profile.roleName ||
    badge.label ||
    "User";
  const name =
    profile.name ||
    [profile.firstName, profile.lastName].filter(Boolean).join(" ") ||
    product?.createdByName ||
    "Unknown";
  const phone =
    profile.phone ||
    (profile.countryCode && profile.contactNumber
      ? `${profile.countryCode} ${profile.contactNumber}`
      : profile.contactNumber) ||
    "";
  const email = profile.email || "";
  const role = profile.roleName || product?.createdByRole || typeLabel;
  const address =
    profile.fullAddress ||
    [profile.address, profile.city, profile.district, profile.province, profile.country]
      .filter(Boolean)
      .join(", ");

  if (detailed) {
    const rows = [
      { label: "Full name", value: name },
      { label: "Role", value: role },
      { label: "Account type", value: profile.accountType || product?.createdByType || "" },
      { label: "Staff type", value: profile.staffType || product?.createdByStaffType || "" },
      { label: "Email", value: email },
      { label: "Contact", value: phone },
      { label: "Gender", value: profile.gender || "" },
      { label: "CNIC", value: profile.cnic || "" },
      {
        label: "Date of birth",
        value: profile.dateOfBirth
          ? formatProductDateTime(profile.dateOfBirth).date
          : ""
      },
      { label: "City", value: profile.city || "" },
      { label: "Address", value: address },
      {
        label: "Status",
        value:
          profile.isActive === false
            ? "Inactive"
            : profile.isActive === true
              ? "Active"
              : ""
      }
    ].filter((row) => row.value);

    const cardBorder = isLight ? "border-slate-200" : "border-[#292D35]";
    const cardBg = isLight ? "bg-white" : "bg-[#0D0F12]";
    const nameClass = isLight ? "text-slate-900" : "text-white";
    const mutedClass = isLight ? "text-slate-500" : "text-neutral-400";
    const valueClass = isLight ? "text-slate-700" : "text-neutral-300";
    const faintClass = isLight ? "text-slate-400" : "text-neutral-500";
    const rowBorder = isLight ? "border-slate-100" : "border-[#292D35]";

    return (
      <div className={`overflow-hidden rounded-2xl border ${cardBorder} ${cardBg}`}>
        <div
          className={`flex flex-col gap-4 border-b p-4 sm:flex-row sm:items-center sm:p-5 ${rowBorder}`}
        >
          <CreatorAvatar profile={{ ...profile, name }} size="lg" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className={`truncate text-base font-black sm:text-lg ${nameClass}`}>{name}</p>
              <span
                className={`rounded-md border px-2 py-0.5 text-[10px] font-black capitalize ${badge.className}`}
              >
                {typeLabel}
              </span>
            </div>
            {role && role !== typeLabel ? (
              <p className={`text-xs font-semibold ${mutedClass}`}>{role}</p>
            ) : null}
            <div className={`flex flex-col gap-1 text-xs sm:flex-row sm:flex-wrap sm:gap-x-4 ${mutedClass}`}>
              {email ? (
                <a
                  href={`mailto:${email}`}
                  className="truncate font-medium text-[#FF5A1F] hover:underline"
                >
                  {email}
                </a>
              ) : null}
              {phone ? (
                <a
                  href={`tel:${String(phone).replace(/\s+/g, "")}`}
                  className={`font-medium hover:text-[#FF5A1F] ${mutedClass}`}
                >
                  {phone}
                </a>
              ) : null}
            </div>
          </div>
          {profile.profilePitcher ? (
            <div
              className={`hidden h-20 w-20 shrink-0 overflow-hidden rounded-2xl border sm:block ${cardBorder}`}
            >
              <img
                src={profile.profilePitcher}
                alt={name}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          ) : null}
        </div>
        <div className="grid gap-0 sm:grid-cols-2">
          {rows.map((row) => (
            <div
              key={row.label}
              className={`border-b px-4 py-2.5 last:border-b-0 sm:odd:border-r sm:[&:nth-last-child(-n+2)]:border-b-0 ${rowBorder}`}
            >
              <p className={`text-[10px] font-bold uppercase tracking-wide ${faintClass}`}>
                {row.label}
              </p>
              <p className={`mt-0.5 break-words text-sm font-semibold ${valueClass}`}>
                {row.value}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-[#292D35] bg-[#14171C] px-2.5 py-2 text-left transition-colors hover:border-[#FF5A1F]/35"
      >
        <CreatorAvatar profile={profile} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[11px] font-bold text-white">{name}</span>
            <span
              className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-black capitalize ${badge.className}`}
            >
              {typeLabel}
            </span>
          </div>
        </div>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full cursor-pointer rounded-xl border border-[#292D35] bg-[#14171C] p-3 text-left transition-colors hover:border-[#FF5A1F]/35"
    >
      <div className="flex items-center gap-2.5">
        <CreatorAvatar profile={profile} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-black text-white">{name}</span>
            <span
              className={`rounded-md border px-1.5 py-0.5 text-[9px] font-black capitalize ${badge.className}`}
            >
              {typeLabel}
            </span>
          </div>
          {(email || phone) && (
            <p className="mt-1 truncate text-[10px] text-neutral-400">
              {[email, phone].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
      </div>
    </button>
  );
}

function variantFromApi(v, productFallback = {}) {
  const daysSource =
    Array.isArray(v?.availableDays) && v.availableDays.length
      ? v.availableDays
      : productFallback.availableDays;
  const allergensSource =
    Array.isArray(v?.allergens) && v.allergens.length
      ? v.allergens
      : productFallback.allergens;
  return {
    name: String(v?.name || "Regular"),
    size: String(v?.size || v?.name || "Regular"),
    portion: String(v?.portion || "1 serving"),
    image: String(v?.image || ""),
    price: String(v?.price ?? v?.listPrice ?? ""),
    discount: String(v?.discount ?? v?.discountPercent ?? 0),
    discountType: normalizeDiscountType(
      v?.discountType ?? productFallback.discountType ?? "promo"
    ),
    calories: String(v?.calories ?? productFallback.calories ?? ""),
    preparationTime: String(
      v?.preparationTime ?? productFallback.preparationTime ?? ""
    ),
    availableFrom: String(
      v?.availableFrom || productFallback.availableFrom || "11:00"
    ),
    availableTo: String(v?.availableTo || productFallback.availableTo || "23:00"),
    availableDays: normalizeAvailableDays(daysSource),
    recipe: String(v?.recipe ?? productFallback.recipe ?? ""),
    notes: String(v?.notes ?? productFallback.notes ?? ""),
    allergens: Array.isArray(allergensSource)
      ? allergensSource.join(", ")
      : String(allergensSource || ""),
    sku: String(v?.sku || ""),
    isActive: v?.isActive !== false
  };
}

function payloadVariant(variant) {
  const name = String(variant.name || variant.size || "").trim();
  const priceRaw = String(variant.price ?? "").trim();
  const price = Number(priceRaw);
  if (!name || priceRaw === "" || !Number.isFinite(price) || price < 0) return null;
  const days = selectedAvailableDays(variant.availableDays);
  if (days.length === 0) return null;
  return {
    name,
    size: String(variant.size || variant.name || "").trim(),
    portion: String(variant.portion || "1 serving").trim(),
    image: String(variant.image || "").trim(),
    price,
    discount: Math.min(100, Math.max(0, Number(variant.discount) || 0)),
    discountType: normalizeDiscountType(variant.discountType),
    calories: Math.max(0, parseInt(variant.calories, 10) || 0),
    preparationTime: Math.max(0, parseInt(variant.preparationTime, 10) || 0),
    availableFrom: String(variant.availableFrom || "11:00").trim() || "11:00",
    availableTo: String(variant.availableTo || "23:00").trim() || "23:00",
    availableDays: days,
    recipe: String(variant.recipe || "").trim(),
    notes: String(variant.notes || "").trim(),
    allergens: parseAllergensList(variant.allergens),
    sku: String(variant.sku || "").trim(),
    isActive: variant.isActive !== false
  };
}

function addonFromApi(a) {
  return {
    name: String(a.name || ""),
    price: a.price === "" || a.price == null ? "" : String(a.price),
    image: String(a.image || ""),
    unit: String(a.unit || "pc"),
    unitQuantity: String(a.unitQuantity ?? 1),
    isActive: a.isActive !== false,
    isRequired: a.isRequired === true,
    maxQuantity: a.maxQuantity ?? ""
  };
}

function payloadAddonRow(a) {
  return {
    name: String(a.name || "").trim(),
    price: Number(a.price) || 0,
    image: String(a.image || "").trim(),
    unit: String(a.unit || "pc").trim() || "pc",
    unitQuantity: Math.max(1, parseInt(a.unitQuantity, 10) || 1),
    isActive: a.isActive !== false,
    isRequired: a.isRequired === true,
    maxQuantity: Math.max(1, parseInt(a.maxQuantity, 10) || 1)
  };
}

function extraFromApi(e) {
  return {
    name: String(e?.name || ""),
    price: e?.price === "" || e?.price == null ? "" : String(e.price),
    image: String(e?.image || ""),
    description: String(e?.description || ""),
    unit: String(e?.unit || "pc"),
    unitQuantity: String(e?.unitQuantity ?? 1),
    isActive: e?.isActive !== false,
    isRequired: e?.isRequired === true,
    maxQuantity: e?.maxQuantity ?? ""
  };
}

function payloadExtraRow(e) {
  return {
    name: String(e.name || "").trim(),
    price: Number(e.price) || 0,
    image: String(e.image || "").trim(),
    description: String(e.description || "").trim(),
    unit: String(e.unit || "pc").trim() || "pc",
    unitQuantity: Math.max(1, parseInt(e.unitQuantity, 10) || 1),
    isActive: e.isActive !== false,
    isRequired: e.isRequired === true,
    maxQuantity: Math.max(1, parseInt(e.maxQuantity, 10) || 1)
  };
}

function sanitizeIngredientRow(ing) {
  return {
    name: String(ing.name || "").trim(),
    quantity: Number(ing.quantity) || 1,
    unit: String(ing.unit || "pc").trim()
  };
}

function SkeletonPulse({ className = "" }) {
  return <div className={`animate-pulse rounded-xl bg-[#252830] ${className}`} />;
}

function Sparkline({ color }) {
  return (
    <svg
      viewBox="0 0 120 28"
      className="absolute bottom-0 left-0 right-0 h-7 w-full opacity-70"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path
        d="M0 22 C18 18, 28 8, 42 12 S68 24, 82 14 S104 4, 120 10 L120 28 L0 28 Z"
        fill={color}
        opacity="0.35"
      />
      <path
        d="M0 22 C18 18, 28 8, 42 12 S68 24, 82 14 S104 4, 120 10"
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        opacity="0.7"
      />
    </svg>
  );
}

function isProductActive(product) {
  return product.isActive !== false;
}

function isOutOfStock(product) {
  return (
    product.availabilityStatus === "out_of_stock" ||
    product.availabilityStatus === "unavailable" ||
    product.inStock === false ||
    (typeof product.stockQuantity === "number" && product.stockQuantity <= 0)
  );
}

function discountPct(product) {
  return Math.round(Number(product.discountPercent ?? product.discount ?? 0) || 0);
}

function formatShortDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function branchDisplayName(branch, fallback = "—") {
  if (branch == null || branch === "") return fallback;
  if (typeof branch === "string" || typeof branch === "number") return String(branch);
  if (typeof branch === "object") {
    const name = branch.name || branch.branchName || branch.shortName || branch.branchCode;
    if (name) return String(name);
  }
  return fallback;
}

function MetaChip({ label, value, isLight = false }) {
  const text =
    value != null && typeof value === "object"
      ? branchDisplayName(value)
      : value == null || value === ""
        ? "—"
        : String(value);
  return (
    <div
      className={`min-w-0 rounded-xl border px-3 py-2 ${
        isLight ? "border-slate-200 bg-slate-50" : "border-[#292D35] bg-[#0D0F12]"
      }`}
    >
      <p
        className={`text-[10px] font-bold uppercase tracking-wider ${
          isLight ? "text-slate-400" : "text-neutral-500"
        }`}
      >
        {label}
      </p>
      <p
        className={`mt-0.5 truncate text-xs font-bold ${
          isLight ? "text-slate-900" : "text-white"
        }`}
        title={text}
      >
        {text}
      </p>
    </div>
  );
}

function FieldRow({ label, children, isLight = false }) {
  return (
    <div
      className={`flex flex-col gap-0.5 border-b py-2 last:border-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4 ${
        isLight ? "border-slate-100" : "border-[#292D35]"
      }`}
    >
      <span
        className={`shrink-0 text-[11px] font-bold uppercase tracking-wide ${
          isLight ? "text-slate-400" : "text-neutral-500"
        }`}
      >
        {label}
      </span>
      <div
        className={`min-w-0 break-words text-sm sm:text-right ${
          isLight ? "text-slate-700" : "text-neutral-300"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function SectionHeader({ kicker, title, isLight }) {
  return (
    <div>
      <p
        className={`text-[11px] font-black uppercase tracking-wider ${isLight ? "text-slate-400" : "text-neutral-500"}`}
      >
        {kicker}
      </p>
      <h3 className={`mt-0.5 text-sm font-bold ${isLight ? "text-slate-900" : "text-white"}`}>{title}</h3>
    </div>
  );
}

const ProductsPage = () => {
  const {
    products,
    setProducts,
    categories,
    setCategories,
    formatPrice,
    popularMealIds,
    togglePopularMeal,
    addToast,
    adminTheme
  } = useRestaurant();
  const isLight = adminTheme === "light";
  const isDark = !isLight;
  const pageText = isDark ? "text-white" : "text-[#111827]";
  const { primaryBranchId, liveBranches, isAllBranches } = useBranchScope();
  const activeLiveBranch =
    liveBranches.find((b) => b.id === primaryBranchId) || liveBranches[0] || null;
  const branchName = activeLiveBranch?.name || "";
  const activeBranchId = activeLiveBranch?.id || primaryBranchId || "";

  const isMongoObjectId = (value) =>
    typeof value === "string" && /^[a-fA-F0-9]{24}$/.test(value.trim());

  /** Resolve a branch name/code/id to a Mongo ObjectId — never return a display name. */
  const resolveBranchId = (value) => {
    if (value === void 0 || value === null || value === "") return void 0;
    const raw = String(value).trim();
    if (!raw) return void 0;

    if (isMongoObjectId(raw)) {
      const byId = liveBranches.find((b) => b.id === raw);
      return byId?.id || raw;
    }

    const needle = raw.toLowerCase();
    const byName = liveBranches.find(
      (b) =>
        b.name?.toLowerCase() === needle ||
        b.shortName?.toLowerCase() === needle ||
        b.branchCode?.toLowerCase() === needle ||
        b.slug?.toLowerCase() === needle
    );
    if (byName?.id && isMongoObjectId(byName.id)) return byName.id;
    return void 0;
  };

  const resolveBranchContext = (nameOrId, fallbackId) => {
    const fromValue = resolveBranchId(nameOrId);
    const fromFallback = resolveBranchId(fallbackId);
    const id = fromValue || fromFallback || resolveBranchId(activeBranchId) || void 0;
    const branch =
      (id && liveBranches.find((b) => b.id === id)) ||
      liveBranches.find(
        (b) =>
          b.name === nameOrId ||
          b.id === nameOrId ||
          b.shortName === nameOrId ||
          b.branchCode === nameOrId
      ) ||
      null;
    return {
      branchId: id,
      branchName: branch?.name || (typeof nameOrId === "string" && !isMongoObjectId(nameOrId) ? String(nameOrId).trim() : "") || branchName || ""
    };
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("cards");
  const [detailProduct, setDetailProduct] = useState(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [togglingProductId, setTogglingProductId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [apiMeta, setApiMeta] = useState({
    count: null,
    branch: null,
    frontendDomainUrl: "",
    message: "",
    success: false
  });
  const loadingRef = useRef(false);
  const lastCatalogQueryRef = useRef("");
  const editorTopRef = useRef(null);
  const [formData, setFormData] = useState(emptyForm);
  const [useVariants, setUseVariants] = useState(false);
  const [variants, setVariants] = useState([]);
  const [addons, setAddons] = useState([]);
  const [extras, setExtras] = useState([]);
  const [ingredients, setIngredients] = useState([]);

  const scrollEditorTop = () => {
    requestAnimationFrame(() => {
      editorTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const closeEditor = () => {
    if (saving) return;
    setIsEditorOpen(false);
    setEditingProduct(null);
    setSlugTouched(false);
  };

  const toggleTag = (tagKey) => {
    setFormData((current) => {
      const exists = current.tags.includes(tagKey);
      const tags = exists
        ? current.tags.filter((tag) => tag !== tagKey)
        : [...current.tags, tagKey];
      return {
        ...current,
        tags,
        isFeatured: tags.includes("featured"),
        isRecommended: tags.includes("recommended") || current.isRecommended
      };
    });
  };

  const productBranchNames = (product) => {
    const fromList = (product?.branches || [])
      .map((b) => (typeof b === "string" ? b : b?.name || ""))
      .filter(Boolean);
    if (fromList.length) return [...new Set(fromList)];
    if (Array.isArray(product?.branchName)) {
      return product.branchName.map(String).filter(Boolean);
    }
    if (product?.branchName) return [String(product.branchName)];
    if (Array.isArray(product?.branchAvailability) && product.branchAvailability.length) {
      return product.branchAvailability.map(String).filter(Boolean);
    }
    return [];
  };

  const productBranchLabel = (product) => {
    const names = productBranchNames(product);
    if (product?.showAllBranches) {
      return names.length ? `All Branches · ${names.join(", ")}` : "All Branches";
    }
    if (names.length) return names.join(", ");
    return branchName || "—";
  };

  const loadCatalog = async ({ force = false } = {}) => {
    const domain = getFrontendDomainUrl();
    const scopedBranchId = activeBranchId || resolveBranchId(branchName) || "";
    const queryKey = isAllBranches
      ? `all|${domain}`
      : `${scopedBranchId}|${branchName}|${domain}`;
    if (!force && lastCatalogQueryRef.current === queryKey) return;
    if (loadingRef.current && !force) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const params = {
        frontendDomainUrl: domain,
        ...(isAllBranches
          ? { showAllBranches: true }
          : {
              showAllBranches: false,
              ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
              ...(branchName ? { branchName } : {})
            })
      };
      const [cats, prods] = await Promise.all([getCategories(params), getProducts(params)]);
      if (cats.ok) {
        setCategories(cats.categories);
      } else {
        addToast("Load Failed", apiMessage(cats.data, "Categories could not be loaded."), "error");
      }
      if (prods.ok) {
        setProducts(prods.products);
        setApiMeta({
          count: typeof prods.count === "number" ? prods.count : prods.products.length,
          branch: branchDisplayName(prods.branch, null),
          frontendDomainUrl: prods.frontendDomainUrl || domain,
          message: prods.message || "Products fetched successfully",
          success: prods.success !== false
        });
        lastCatalogQueryRef.current = queryKey;
      } else {
        addToast("Load Failed", apiMessage(prods.data, "Products could not be loaded."), "error");
      }
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  };

  useEffect(() => {
    void loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchName, activeBranchId, isAllBranches]);

  const productRows = products;

  const stats = useMemo(() => {
    const total = productRows.length;
    let active = 0;
    let blocked = 0;
    let oos = 0;
    let popular = 0;
    let featured = 0;
    let recommended = 0;
    let withImage = 0;
    let tagged = 0;
    let discountSum = 0;
    let stockSum = 0;
    for (const product of productRows) {
      if (isProductActive(product)) active += 1;
      else blocked += 1;
      if (isOutOfStock(product)) oos += 1;
      if (popularMealIds.includes(product.id) || product.isPopular || product.tags?.includes("popular")) {
        popular += 1;
      }
      if (product.isFeatured || product.tags?.includes("featured")) featured += 1;
      if (product.isRecommended || product.tags?.includes("recommended")) recommended += 1;
      if (product.image) withImage += 1;
      if ((product.tags || []).length) tagged += 1;
      discountSum += discountPct(product);
      stockSum += Number(product.stockQuantity) || 0;
    }
    const activePct = total ? Math.round((active / total) * 100) : 0;
    const avgDiscount = total ? Math.round(discountSum / total) : 0;
    const productCounts = categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      count: productRows.filter((p) => p.category === cat.id).length,
      isActive: cat.isActive !== false
    }));
    const topByCategory = [...productCounts].sort((a, b) => b.count - a.count).slice(0, 5);
    const maxCategoryCount = Math.max(...topByCategory.map((row) => row.count), 1);

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = now.getDay();
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const postedAt = (product) => parseProductDate(product?.createdAt || product?.updatedAt);
    const countSince = (start) =>
      productRows.filter((product) => {
        const date = postedAt(product);
        return date && date >= start;
      }).length;

    return {
      total,
      active,
      blocked,
      oos,
      popular,
      featured,
      recommended,
      withImage,
      tagged,
      activePct,
      avgDiscount,
      stockSum,
      categories: categories.length,
      topByCategory,
      maxCategoryCount,
      postedToday: countSince(startOfToday),
      postedWeek: countSince(startOfWeek),
      postedMonth: countSince(startOfMonth),
      postedYear: countSince(startOfYear)
    };
  }, [productRows, popularMealIds, categories]);

  const filteredProducts = useMemo(() => {
    return productRows.filter((p) => {
      const matchesCategory = selectedCategory === "all" || p.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.name?.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.sku || "").toLowerCase().includes(q) ||
        (p.id || "").toLowerCase().includes(q) ||
        (p.merchantId || "").toLowerCase().includes(q) ||
        (p.branchName || "").toLowerCase().includes(q);
      if (!matchesCategory || !matchesSearch) return false;
      if (statusFilter === "active") return isProductActive(p);
      if (statusFilter === "inactive" || statusFilter === "blocked") return !isProductActive(p);
      if (statusFilter === "oos") return isOutOfStock(p);
      if (statusFilter === "popular") {
        return popularMealIds.includes(p.id) || !!p.isPopular || !!p.tags?.includes("popular");
      }
      return true;
    });
  }, [productRows, selectedCategory, searchQuery, statusFilter, popularMealIds]);

  const categoryBars = useMemo(() => {
    const counts = new Map();
    for (const product of productRows) {
      const cat = categories.find((c) => c.id === product.category);
      const label = cat?.name || "Uncategorized";
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    const rows = [...counts.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
    const max = Math.max(...rows.map((row) => row.value), 1);
    return { rows, max };
  }, [productRows, categories]);

  const stockBars = useMemo(() => {
    const available = productRows.filter(
      (p) => (p.availabilityStatus || "available") === "available" && !isOutOfStock(p)
    ).length;
    const unavailable = productRows.filter((p) => p.availabilityStatus === "unavailable").length;
    const out = productRows.filter(
      (p) => p.availabilityStatus === "out_of_stock" || isOutOfStock(p)
    ).length;
    const rows = [
      { label: "Available", value: available, color: "from-emerald-700 via-emerald-500 to-emerald-300" },
      { label: "Unavailable", value: unavailable, color: "from-amber-700 via-amber-500 to-amber-300" },
      { label: "Out of stock", value: out, color: "from-red-700 via-red-500 to-red-300" }
    ];
    const max = Math.max(...rows.map((r) => r.value), 1);
    return { rows, max };
  }, [productRows]);

  const discountBars = useMemo(() => {
    const rows = productRows
      .map((p) => ({
        label: p.name || "Item",
        value: Math.max(0, discountPct(p)),
        stock: Number(p.stockQuantity) || 0
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
    const max = Math.max(...rows.map((r) => r.value), 1);
    return { rows, max };
  }, [productRows]);

  const priceBands = useMemo(() => {
    const bands = [
      { label: "< 300", min: 0, max: 300, value: 0 },
      { label: "300–600", min: 300, max: 600, value: 0 },
      { label: "600–1000", min: 600, max: 1000, value: 0 },
      { label: "1000+", min: 1000, max: Infinity, value: 0 }
    ];
    for (const p of productRows) {
      const price = productFinalPrice(p);
      const band = bands.find((b) => price >= b.min && price < b.max);
      if (band) band.value += 1;
    }
    const max = Math.max(...bands.map((b) => b.value), 1);
    return { bands, max };
  }, [productRows]);

  const donutStyle = {
    background: `conic-gradient(#00D084 0% ${stats.activePct}%, #EF4444 ${stats.activePct}% 100%)`
  };

  const chipClass = (active) =>
    `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
      active
        ? "bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_15%,transparent)] border-[var(--color-admin-accent,#FF5A1F)] text-[var(--color-admin-accent,#FF5A1F)]"
        : "bg-[var(--admin-surface,#0D0F12)] border-[var(--admin-border,#2A2F38)] text-[var(--admin-subtle,#A3A3A3)] hover:border-[var(--admin-hover,#1A1D24)] hover:text-[var(--admin-text,#fff)]"
    }`;

  const snapshotFromProduct = (p) => {
    const productBranch =
      branchDisplayName(p.branchName, "") ||
      (Array.isArray(p.branchAvailability) ? p.branchAvailability[0] : "") ||
      (p.branches?.[0]?.name || "");
    const tags = Array.isArray(p.tags) ? [...p.tags] : [];
    const apiVariants = (p.variants || []).map((variant) =>
      variantFromApi(variant, {
        calories: p.calories,
        preparationTime: p.preparationTime,
        discountType: p.discountType,
        availableFrom: p.availableFrom,
        availableTo: p.availableTo,
        availableDays: p.availableDays,
        recipe: p.recipe,
        notes: p.notes,
        allergens: p.allergens
      })
    );
    const hasVariants = apiVariants.length > 0;
    // Simple mode edits list price (not discounted sell price)
    const simpleListPrice =
      Number(p.listPrice) > 0
        ? Number(p.listPrice)
        : Number(p.sellingPrice) > 0
          ? Number(p.sellingPrice)
          : Number(p.price) || 0;
    const discountVal = p.discountPercent ?? p.discount ?? 0;
    const discountTypeVal = normalizeDiscountType(
      hasVariants
        ? apiVariants[0]?.discountType || p.discountType || "promo"
        : p.discountType || "promo"
    );
    const primaryCalories =
      apiVariants[0]?.calories || p.calories || "520";
    const primaryPrep =
      apiVariants[0]?.preparationTime || p.preparationTime || "15";
    return {
      useVariants: hasVariants,
      formData: {
        ...emptyForm,
        name: p.name || "",
        slug: p.slug || slugifyProduct(p.name),
        sku: p.sku || "",
        price: hasVariants ? "" : String(simpleListPrice || ""),
        discount: hasVariants ? "0" : String(discountVal),
        discountType: discountTypeVal,
        sort: String(p.displayOrder ?? p.sort ?? 1),
        description: p.description || "",
        category: p.categoryId || p.category || "",
        image: p.image || "",
        calories: String(hasVariants ? primaryCalories : p.calories ?? 520),
        preparationTime: String(
          hasVariants ? primaryPrep : p.preparationTime ?? 15
        ),
        recipe: hasVariants
          ? ""
          : p.recipe || apiVariants[0]?.recipe || "",
        notes: hasVariants ? "" : p.notes || apiVariants[0]?.notes || "",
        allergens: hasVariants
          ? ""
          : Array.isArray(p.allergens)
            ? p.allergens.join(", ")
            : String(p.allergens || ""),
        availableFrom: hasVariants
          ? "11:00"
          : p.availableFrom || apiVariants[0]?.availableFrom || "11:00",
        availableTo: hasVariants
          ? "23:00"
          : p.availableTo || apiVariants[0]?.availableTo || "23:00",
        availableDays: hasVariants
          ? [...ALL_DAYS]
          : normalizeAvailableDays(p.availableDays),
        availabilityStatus: p.availabilityStatus || "available",
        tags: [
          ...new Set([
            ...tags,
            ...(p.isFeatured ? ["featured"] : []),
            ...(p.isRecommended ? ["recommended"] : []),
            ...(popularMealIds.includes(p.id) || p.isPopular ? ["popular"] : [])
          ])
        ],
        isActive: p.isActive !== false,
        isFeatured: p.isFeatured === true || tags.includes("featured"),
        isRecommended: p.isRecommended === true || tags.includes("recommended"),
        showAllBranches: p.showAllBranches === true,
        branchName:
          productBranch ||
          p.branches?.[0]?.name ||
          (isMongoObjectId(p.branchId)
            ? liveBranches.find((b) => b.id === p.branchId)?.name
            : "") ||
          branchName ||
          liveBranches[0]?.name ||
          ""
      },
      variants: hasVariants ? apiVariants : [],
      addons: (p.addons || []).map(addonFromApi),
      extras: (p.extras || []).map(extraFromApi),
      ingredients: []
    };
  };

  /**
   * POST /api/restaurant/catalog/products
   * PUT  /api/restaurant/catalog/products/:id
   * Final dual payload:
   *  A) Simple: top-level price/discount/discountType/calories/prep/availability/recipe/notes/allergens
   *     — no variants key; branchId only when showAllBranches is false
   *  B) Variants: variants[] carry price + availability/recipe/notes/allergens each
   *     — no top-level price/availability/recipe/notes/allergens
   */
  const buildPayload = (override = {}) => {
    const fd = override.formData || formData;
    const pricingVariants = override.useVariants ?? useVariants;
    const variantList = override.variants ?? variants;
    const addonList = override.addons ?? addons;
    const extraList = override.extras ?? extras;
    const allBranches = fd.showAllBranches === true;
    const selectedBranchName = String(fd.branchName || "").trim();
    const productBranchId =
      override.branchId ||
      editingProduct?.branchId ||
      editingProduct?.branches?.[0]?.id ||
      "";
    const { branchId: resolvedBranchId } = resolveBranchContext(
      selectedBranchName,
      productBranchId
    );
    const sort = Math.max(1, parseInt(fd.sort, 10) || 1);
    const tags = Array.from(new Set(fd.tags || []));
    const slug = fd.slug.trim() || slugifyProduct(fd.name) || fd.name.trim();
    const payloadVariants = (variantList || [])
      .map(payloadVariant)
      .filter(Boolean);
    const payloadAddons = addonList
      .map(payloadAddonRow)
      .filter((addon) => Boolean(addon.name));
    const payloadExtras = extraList
      .map(payloadExtraRow)
      .filter((extra) => Boolean(extra.name));

    const shared = {
      frontendDomainUrl: getFrontendDomainUrl(),
      showAllBranches: allBranches,
      ...(allBranches
        ? {}
        : {
            branchId: resolvedBranchId
          }),
      categoryId: fd.category,
      name: fd.name.trim(),
      slug,
      sku: fd.sku.trim(),
      description: fd.description.trim(),
      image: fd.image.trim(),
      availabilityStatus: fd.availabilityStatus || "available",
      isFeatured: fd.isFeatured === true || tags.includes("featured"),
      isRecommended: fd.isRecommended === true || tags.includes("recommended"),
      isActive: fd.isActive !== false,
      sort,
      tags,
      addons: payloadAddons,
      extras: payloadExtras
    };

    // Mode B — size variants own pricing + schedule + recipe
    if (pricingVariants) {
      return {
        ...shared,
        variants: payloadVariants
      };
    }

    // Mode A — simple product (no variants key)
    return {
      ...shared,
      price: Number(fd.price) || 0,
      discount: Math.min(100, Math.max(0, Number(fd.discount) || 0)),
      discountType: normalizeDiscountType(fd.discountType),
      calories: Math.max(0, parseInt(fd.calories, 10) || 0),
      preparationTime: Math.max(0, parseInt(fd.preparationTime, 10) || 0),
      availableFrom: fd.availableFrom || "11:00",
      availableTo: fd.availableTo || "23:00",
      availableDays: normalizeAvailableDays(fd.availableDays),
      recipe: fd.recipe.trim(),
      notes: fd.notes.trim(),
      allergens: parseAllergensList(fd.allergens)
    };
  };

  const handleOpenAdd = () => {
    if (categories.length === 0) {
      addToast("Category Required", "Add a category first, then create a product.", "error");
      return;
    }
    setFormData({
      ...emptyForm,
      sort: String(products.length + 1),
      category: categories[0]?.id || "",
      showAllBranches: isAllBranches,
      // Context branch is always required by API (even with showAllBranches: true)
      branchName: branchName || liveBranches[0]?.name || ""
    });
    setUseVariants(false);
    setVariants([]);
    setAddons([]);
    setExtras([]);
    setIngredients([]);
    setEditingProduct(null);
    setSlugTouched(false);
    setIsEditorOpen(true);
    scrollEditorTop();
  };

  const handleOpenEdit = (p) => {
    const snap = snapshotFromProduct(p);
    setFormData(snap.formData);
    setUseVariants(snap.useVariants);
    setVariants(snap.variants);
    setAddons(snap.addons);
    setExtras(snap.extras);
    setIngredients(snap.ingredients);
    setSlugTouched(Boolean(p.slug));
    setEditingProduct(p);
    setIsEditorOpen(true);
    setDetailProduct(null);
    scrollEditorTop();
  };

  const findSameSkuConflict = (sku, selectedBranch, productId) => {
    const normalizedSku = String(sku || "").trim().toLowerCase();
    if (!normalizedSku) return null;
    const selectedBranchId =
      liveBranches.find(
        (branch) =>
          branch.name === selectedBranch ||
          branch.id === selectedBranch ||
          branch.shortName === selectedBranch ||
          branch.branchCode === selectedBranch
      )?.id || resolveBranchId(selectedBranch);
    // Same SKU is allowed on different branches. Only warn when SKU collides in the same branch context.
    return (
      products.find((product) => {
        if (productId && product.id === productId) return false;
        if (String(product.sku || "").trim().toLowerCase() !== normalizedSku) return false;
        if (formData.showAllBranches || product.showAllBranches) return false;
        const productBranchIds = (product.branches || []).map((b) => b.id).filter(Boolean);
        if (selectedBranchId && productBranchIds.length) {
          return productBranchIds.includes(selectedBranchId);
        }
        const label = productBranchLabel(product).toLowerCase();
        return (
          Boolean(selectedBranch) &&
          (label === String(selectedBranch).toLowerCase() ||
            product.branchName?.toLowerCase?.() === String(selectedBranch).toLowerCase())
        );
      }) || null
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const requiredBasics = [formData.name, formData.sku, formData.category, formData.description];
    if (requiredBasics.some((value) => !String(value).trim()) || !formData.image.trim()) {
      addToast("Validation Error", "Name, SKU, category, description, and image are required.", "error");
      return;
    }
    if (useVariants) {
      const payloadVariantsCheck = variants.map(payloadVariant).filter(Boolean);
      if (payloadVariantsCheck.length === 0) {
        addToast(
          "Validation Error",
          "Add at least one size variant with name, price, and available days.",
          "error"
        );
        return;
      }
      const missingDays = variants.some(
        (variant) => selectedAvailableDays(variant.availableDays).length === 0
      );
      if (missingDays) {
        addToast(
          "Availability Required",
          "Each size variant needs at least one available day.",
          "error"
        );
        return;
      }
    } else if (!String(formData.price || "").trim() || Number(formData.price) < 0) {
      addToast("Validation Error", "List price is required for simple pricing.", "error");
      return;
    }
    if (!formData.showAllBranches && !String(formData.branchName || "").trim()) {
      addToast("Branch Required", "Select a branch for this product.", "error");
      return;
    }
    const branchCheck = resolveBranchContext(
      formData.branchName,
      editingProduct?.branchId || editingProduct?.branches?.[0]?.id
    );
    if (!formData.showAllBranches && !branchCheck.branchId) {
      addToast(
        "Branch Required",
        "Could not resolve a valid branch id for the selected branch. Re-select the branch and try again.",
        "error"
      );
      return;
    }
    if (!useVariants && formData.availableDays.length === 0) {
      addToast("Availability Required", "Select at least one available day.", "error");
      return;
    }
    const skuConflict = findSameSkuConflict(
      formData.sku,
      formData.branchName,
      editingProduct?.id
    );
    if (skuConflict) {
      addToast(
        "SKU Already Used",
        `SKU "${formData.sku}" already exists on this branch (${skuConflict.name}). Same SKU is only allowed on a different branch.`,
        "error"
      );
      return;
    }
    setSaving(true);
    const payload = buildPayload({
      branchId: formData.showAllBranches ? undefined : branchCheck.branchId
    });
    const result = editingProduct
      ? await updateCatalogProduct(editingProduct.id, payload)
      : await createProduct(payload);
    setSaving(false);
    if (!result.ok) {
      addToast("Save Failed", apiMessage(result.data, "Product could not be saved."), "error");
      return;
    }
    const savedProduct = result.product || null;
    if (savedProduct?.id) {
      setProducts((prev) => {
        const without = prev.filter((item) => item.id !== savedProduct.id);
        return [savedProduct, ...without];
      });
    }
    await loadCatalog({ force: true });
    if (editingProduct) {
      if (formData.tags.includes("popular") && !popularMealIds.includes(editingProduct.id)) {
        togglePopularMeal(editingProduct.id);
      } else if (!formData.tags.includes("popular") && popularMealIds.includes(editingProduct.id)) {
        togglePopularMeal(editingProduct.id);
      }
      addToast("Product Updated", `${formData.name} updated successfully.`, "success");
    } else {
      const branchNote = savedProduct
        ? productBranchLabel(savedProduct)
        : formData.showAllBranches
          ? "All Branches"
          : formData.branchName;
      addToast(
        "Product Added",
        `${savedProduct?.name || formData.name} created · SKU ${savedProduct?.sku || formData.sku} · ${branchNote}`,
        "success"
      );
    }
    closeEditor();
  };

  const askConfirm = (type, product) => {
    if (!product) return;
    setConfirmAction({ type, product });
  };

  const closeConfirm = () => {
    if (confirmBusy) return;
    setConfirmAction(null);
  };

  const runToggleProductActive = async (product) => {
    if (togglingProductId) return false;
    setTogglingProductId(product.id);
    const snap = snapshotFromProduct(product);
    const nextActive = !isProductActive(product);
    const branchCtx = resolveBranchContext(
      snap.formData.branchName || product.branchName,
      product.branches?.[0]?.id || product.branchId
    );
    if (!branchCtx.branchId) {
      setTogglingProductId("");
      addToast(
        "Update Failed",
        "Could not resolve a valid branch id for this product.",
        "error"
      );
      return false;
    }
    const payload = buildPayload({
      ...snap,
      useVariants: snap.useVariants,
      formData: {
        ...snap.formData,
        isActive: nextActive,
        branchName: branchCtx.branchName || snap.formData.branchName
      },
      branchId: branchCtx.branchId
    });
    const result = await updateCatalogProduct(product.id, payload);
    setTogglingProductId("");
    if (!result.ok) {
      addToast("Update Failed", apiMessage(result.data, "Product status could not be updated."), "error");
      return false;
    }
    await loadCatalog({ force: true });
    addToast(
      nextActive ? "Product Activated" : "Product Deactivated",
      `${product.name} is now ${nextActive ? "active" : "inactive"}.`,
      "success"
    );
    return true;
  };

  const runDeleteProduct = async (product) => {
    if (!product || deleting) return false;
    setDeleting(true);
    const result = await deleteCatalogProduct(product.id, getFrontendDomainUrl());
    setDeleting(false);
    if (!result.ok) {
      addToast("Delete Failed", apiMessage(result.data, "Product could not be deleted."), "error");
      return false;
    }
    await loadCatalog({ force: true });
    addToast("Product Deleted", `${product.name} removed.`, "info");
    if (detailProduct?.id === product.id) setDetailProduct(null);
    return true;
  };

  const handleConfirmYes = async () => {
    if (!confirmAction || confirmBusy) return;
    const { type, product } = confirmAction;
    setConfirmBusy(true);
    try {
      if (type === "edit") {
        setConfirmAction(null);
        handleOpenEdit(product);
        return;
      }
      if (type === "toggle") {
        const ok = await runToggleProductActive(product);
        if (ok) setConfirmAction(null);
        return;
      }
      if (type === "delete") {
        const ok = await runDeleteProduct(product);
        if (ok) setConfirmAction(null);
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  const updateVariantAt = (index, key, value) => {
    setVariants((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [key]: value } : row))
    );
  };

  const setPricingMode = (withVariants) => {
    if (withVariants === useVariants) return;
    if (withVariants) {
      setUseVariants(true);
      setVariants((prev) => {
        if (prev.length) return prev;
        const seeded = emptyVariant();
        seeded.price = String(formData.price || "");
        seeded.discount = String(formData.discount ?? "0");
        seeded.discountType = normalizeDiscountType(formData.discountType);
        seeded.calories = String(formData.calories || "520");
        seeded.preparationTime = String(formData.preparationTime || "15");
        seeded.availableFrom = formData.availableFrom || "11:00";
        seeded.availableTo = formData.availableTo || "23:00";
        seeded.availableDays = normalizeAvailableDays(formData.availableDays);
        seeded.recipe = formData.recipe || "";
        seeded.notes = formData.notes || "";
        seeded.allergens = formData.allergens || "";
        return [seeded];
      });
      return;
    }
    setFormData((current) => {
      const first = variants[0];
      return {
        ...current,
        price: current.price !== "" ? current.price : String(first?.price ?? ""),
        discount:
          current.discount !== "0" && current.discount !== ""
            ? current.discount
            : String(first?.discount ?? "0"),
        discountType: normalizeDiscountType(
          first?.discountType || current.discountType || "promo"
        ),
        calories:
          current.calories !== ""
            ? current.calories
            : String(first?.calories ?? current.calories ?? "520"),
        preparationTime:
          current.preparationTime !== ""
            ? current.preparationTime
            : String(first?.preparationTime ?? current.preparationTime ?? "15"),
        availableFrom: first?.availableFrom || current.availableFrom || "11:00",
        availableTo: first?.availableTo || current.availableTo || "23:00",
        availableDays: normalizeAvailableDays(
          first?.availableDays?.length ? first.availableDays : current.availableDays
        ),
        recipe: first?.recipe || current.recipe || "",
        notes: first?.notes || current.notes || "",
        allergens: first?.allergens || current.allergens || ""
      };
    });
    setUseVariants(false);
  };

  const updateAddonAt = (index, key, value) => {
    setAddons((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  };

  const updateExtraAt = (index, key, value) => {
    setExtras((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  };

  const updateIngredientAt = (index, key, value) => {
    setIngredients((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  };

  const addIngredient = () => {
    if (!formData.ingredientName.trim()) return;
    setIngredients((prev) => [
      ...prev,
      {
        name: formData.ingredientName.trim(),
        quantity: parseFloat(formData.ingredientQty) || 1,
        unit: formData.ingredientUnit.trim() || "pc"
      }
    ]);
    setFormData((prev) => ({
      ...prev,
      ingredientName: "",
      ingredientQty: "1",
      ingredientUnit: "pc"
    }));
  };

  const previewCategory = categories.find((c) => c.id === formData.category)?.name || "Select category";
  const previewVariant = variants[0] || emptyVariant();
  const previewListPrice = useVariants
    ? Number(previewVariant.price) || 0
    : Number(formData.price) || 0;
  const previewDiscountPct = useVariants
    ? Math.min(100, Math.max(0, Number(previewVariant.discount) || 0))
    : Math.min(100, Math.max(0, Number(formData.discount) || 0));
  const previewFinalPrice = computeFinalPrice(previewListPrice, previewDiscountPct);
  const previewBranchLabel = formData.showAllBranches
    ? "All branches"
    : formData.branchName || branchName || "Select branch";

  const labelClass = isLight ? "text-slate-600" : "text-neutral-300";

  const renderProductDetailBody = (product) => {
    const categoryObj = categories.find((c) => c.id === (product.categoryId || product.category));
    const list = productListPrice(product);
    const final = productFinalPrice(product);
    const pct = discountPct(product);
    const createdMeta = formatProductDateTime(product.createdAt);
    const updatedMeta = formatProductDateTime(product.updatedAt);
    const variantsList = Array.isArray(product.variants) ? product.variants : [];
    const addonsList = Array.isArray(product.addons) ? product.addons : [];
    const extrasList = Array.isArray(product.extras) ? product.extras : [];
    const branchNames = productBranchNames(product);
    const tagsList = Array.isArray(product.tags) ? product.tags.filter(Boolean) : [];
    const daysList = Array.isArray(product.availableDays) ? product.availableDays : [];
    const allergensList = Array.isArray(product.allergens)
      ? product.allergens.filter(Boolean)
      : [];
    const active = isProductActive(product);
    const hasCreator =
      Boolean(product.createdByProfile) ||
      Boolean(product.createdByName) ||
      Boolean(product.createdBy);
    const hasNotesBlock =
      allergensList.length > 0 || Boolean(product.recipe) || Boolean(product.notes);

    const surfaceClass = isLight
      ? "rounded-2xl border border-slate-200 bg-white"
      : "rounded-2xl border border-[#292D35] bg-[#14171C]";
    const thumbBg = isLight ? "bg-slate-100" : "bg-[#0D0F12]";
    const titleClass = isLight ? "text-slate-900" : "text-white";
    const mutedClass = isLight ? "text-slate-500" : "text-neutral-400";
    const bodyClass = isLight ? "text-slate-700" : "text-neutral-300";
    const faintClass = isLight ? "text-slate-400" : "text-neutral-500";
    const priceBoxText = isLight ? "text-slate-900" : "text-white";
    const statusInactive = isLight
      ? "border-slate-200 bg-slate-100 text-slate-500"
      : "border-neutral-500/30 bg-neutral-500/10 text-neutral-400";
    const statusAvail = isLight
      ? "border-slate-200 bg-slate-50 text-slate-600"
      : "border-[#292D35] text-neutral-400";
    const simpleBadge = isLight
      ? "border-sky-200 bg-sky-50 text-sky-700"
      : "border-sky-500/25 bg-sky-500/10 text-sky-300";

    return (
      <div className="space-y-6">
        {product.image ? (
          <div className={`overflow-hidden rounded-2xl border ${isLight ? "border-slate-200" : "border-[#292D35]"} ${thumbBg}`}>
            <div className="aspect-[16/9] w-full sm:aspect-[2/1]">
              <img
                src={product.image}
                alt={product.name}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        ) : (
          <div
            className={`flex aspect-[16/9] w-full items-center justify-center rounded-2xl border border-dashed sm:aspect-[2/1] ${
              isLight
                ? "border-slate-200 bg-slate-50 text-slate-300"
                : "border-[#292D35] bg-[#0D0F12] text-neutral-600"
            }`}
          >
            <ImageIcon className="h-8 w-8 opacity-40" />
          </div>
        )}

        <section className="space-y-3">
          <SectionHeader kicker="Overview" title="Product summary" isLight={isLight} />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-black uppercase ${
                    active
                      ? isLight
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : statusInactive
                  }`}
                >
                  {active ? "Active" : "Inactive"}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold capitalize ${statusAvail}`}
                >
                  {product.availabilityStatus || "available"}
                </span>
                {variantsList.length > 0 ? (
                  <span className="rounded-md border border-[#FF5A1F]/25 bg-[#FF5A1F]/10 px-2 py-0.5 text-[10px] font-bold text-[#FF5A1F]">
                    {variantsList.length} size{variantsList.length === 1 ? "" : "s"}
                  </span>
                ) : (
                  <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${simpleBadge}`}>
                    Simple price
                  </span>
                )}
              </div>
              <h3
                className={`font-['Outfit',sans-serif] text-xl font-black tracking-tight sm:text-2xl ${titleClass}`}
              >
                {product.name}
              </h3>
              <p className={`text-xs ${mutedClass}`}>
                {categoryObj?.name || product.categoryName || "Uncategorized"}
                {product.sku ? ` · SKU ${product.sku}` : ""}
              </p>
            </div>
            <div
              className={`shrink-0 rounded-2xl border border-[#FF5A1F]/25 bg-[#FF5A1F]/10 px-4 py-3 text-right ${
                isLight ? "shadow-sm" : ""
              }`}
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5A1F]">
                Customer pays
              </p>
              <p className={`mt-0.5 text-xl font-black ${priceBoxText}`}>{formatPrice(final)}</p>
              {pct > 0 ? (
                <p className={`mt-0.5 text-[11px] ${mutedClass}`}>
                  <span className="line-through">{formatPrice(list)}</span>
                  <span className="ml-1.5 font-bold text-emerald-500">{pct}% OFF</span>
                </p>
              ) : null}
            </div>
          </div>
          {product.description ? (
            <p className={`text-sm leading-relaxed ${bodyClass}`}>{product.description}</p>
          ) : null}
        </section>

        <section className="space-y-3">
          <SectionHeader kicker="Pricing" title="Price & nutrition" isLight={isLight} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            <MetaChip label="List price" value={formatPrice(list)} isLight={isLight} />
            <MetaChip label="Final price" value={formatPrice(final)} isLight={isLight} />
            <MetaChip label="Discount" value={`${pct}%`} isLight={isLight} />
            <MetaChip
              label="Saved"
              value={formatPrice(product.discountAmount || Math.max(0, list - final))}
              isLight={isLight}
            />
            <MetaChip label="Calories" value={product.calories ?? "—"} isLight={isLight} />
            <MetaChip
              label="Prep (min)"
              value={product.preparationTime ?? "—"}
              isLight={isLight}
            />
            <MetaChip
              label="Hours"
              value={
                product.availableFrom || product.availableTo
                  ? `${product.availableFrom || "—"}–${product.availableTo || "—"}`
                  : "—"
              }
              isLight={isLight}
            />
            <MetaChip
              label="Menu order"
              value={product.displayOrder ?? product.sort ?? "—"}
              isLight={isLight}
            />
          </div>
        </section>

        <section className="space-y-3">
          <SectionHeader kicker="Details" title="Visibility & timeline" isLight={isLight} />
          <div className={`${surfaceClass} space-y-0 px-3 sm:px-4`}>
            <FieldRow label="Branch" isLight={isLight}>
              {productBranchLabel(product) || "—"}
            </FieldRow>
            <FieldRow label="All branches" isLight={isLight}>
              {product.showAllBranches ? "Yes" : "No"}
            </FieldRow>
            <FieldRow label="Featured" isLight={isLight}>
              {product.isFeatured ? "Yes" : "No"}
            </FieldRow>
            <FieldRow label="Recommended" isLight={isLight}>
              {product.isRecommended ? "Yes" : "No"}
            </FieldRow>
            <FieldRow label="Created" isLight={isLight}>
              {createdMeta.full}
            </FieldRow>
            <FieldRow label="Updated" isLight={isLight}>
              {updatedMeta.full}
            </FieldRow>
          </div>
        </section>

        {branchNames.length > 0 ? (
          <section className="space-y-3">
            <SectionHeader kicker="Branches" title="Where it appears" isLight={isLight} />
            <div className="flex flex-wrap gap-1.5">
              {branchNames.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#FF5A1F]/20 bg-[#FF5A1F]/10 px-2.5 py-1 text-[11px] font-bold text-[#FF5A1F]"
                >
                  <MapPin className="h-3 w-3" />
                  {name}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {tagsList.length > 0 ? (
          <section className="space-y-3">
            <SectionHeader kicker="Tags" title="Labels" isLight={isLight} />
            <ProductTags product={product} />
          </section>
        ) : null}

        {daysList.length > 0 ? (
          <section className="space-y-3">
            <SectionHeader kicker="Availability" title="Available days" isLight={isLight} />
            <div className="flex flex-wrap gap-1.5">
              {daysList.map((day) => (
                <span
                  key={day}
                  className="rounded-lg bg-[#FF5A1F]/10 px-2.5 py-1 text-[11px] font-bold capitalize text-[#FF5A1F]"
                >
                  {String(day).slice(0, 3)}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        <section className="space-y-3">
          <SectionHeader
            kicker="Variants"
            title={
              variantsList.length > 0
                ? `${variantsList.length} size${variantsList.length === 1 ? "" : "s"}`
                : "Simple pricing"
            }
            isLight={isLight}
          />
          {variantsList.length === 0 ? (
            <div className={`${surfaceClass} p-3.5 text-sm ${bodyClass}`}>
              Simple pricing · list {formatPrice(list)}
              {pct > 0 ? ` · final ${formatPrice(final)} (${pct}% off)` : ""}
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {variantsList.map((v, i) => {
                const vList = Number(v.price ?? v.listPrice ?? 0);
                const vPct = Number(v.discount ?? v.discountPercent ?? 0) || 0;
                const vFinal = v.finalPrice ?? computeFinalPrice(vList, vPct);
                return (
                  <div key={`variant-detail-${i}`} className={`${surfaceClass} flex gap-3 p-3`}>
                    <div className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl ${thumbBg}`}>
                      {v.image ? (
                        <img
                          src={v.image}
                          alt=""
                          className="h-full w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className={`flex h-full w-full items-center justify-center ${faintClass}`}>
                          <Package className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className={`truncate text-sm font-black ${titleClass}`}>
                          {v.name || v.size || `Variant ${i + 1}`}
                        </p>
                        {v.isActive === false ? (
                          <span className={`text-[9px] font-bold uppercase ${faintClass}`}>
                            inactive
                          </span>
                        ) : null}
                      </div>
                      <p className={`mt-0.5 text-[11px] ${mutedClass}`}>
                        {[v.size, v.portion, v.sku].filter(Boolean).join(" · ") || "—"}
                      </p>
                      <p className="mt-1 text-xs font-bold text-[#FF5A1F]">
                        {formatPrice(vFinal)}
                        {vPct > 0 ? (
                          <span className={`ml-1.5 font-semibold line-through ${mutedClass}`}>
                            {formatPrice(vList)}
                          </span>
                        ) : null}
                      </p>
                      <p className={`mt-0.5 text-[10px] ${faintClass}`}>
                        {[
                          v.calories ? `${v.calories} kcal` : null,
                          v.preparationTime ? `${v.preparationTime} mins` : null,
                          vPct > 0 ? `${vPct}% off` : null
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {addonsList.length > 0 ? (
          <section className="space-y-3">
            <SectionHeader
              kicker="Add-ons"
              title={`${addonsList.length} option${addonsList.length === 1 ? "" : "s"}`}
              isLight={isLight}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              {addonsList.map((a, i) => (
                <div
                  key={`addon-detail-${i}`}
                  className={`${surfaceClass} flex items-center justify-between gap-3 px-3 py-2.5`}
                >
                  <div className="min-w-0">
                    <p className={`truncate text-sm font-bold ${titleClass}`}>{a.name}</p>
                    <p className={`text-[10px] ${faintClass}`}>
                      {a.unitQuantity ?? 1} {a.unit || "pc"}
                      {a.maxQuantity ? ` · max ${a.maxQuantity}` : ""}
                      {a.isRequired ? " · required" : ""}
                      {a.isActive === false ? " · inactive" : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-black text-[#FF5A1F]">
                    {formatPrice(a.price || 0)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {extrasList.length > 0 ? (
          <section className="space-y-3">
            <SectionHeader
              kicker="Extras"
              title={`${extrasList.length} upsell${extrasList.length === 1 ? "" : "s"}`}
              isLight={isLight}
            />
            <div className="grid gap-2.5 sm:grid-cols-2">
              {extrasList.map((ex, i) => (
                <div key={`extra-detail-${i}`} className={`${surfaceClass} flex gap-3 p-3`}>
                  <div className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl ${thumbBg}`}>
                    {ex.image ? (
                      <img
                        src={ex.image}
                        alt=""
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className={`flex h-full w-full items-center justify-center ${faintClass}`}>
                        <UtensilsCrossed className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm font-black ${titleClass}`}>{ex.name}</p>
                    {ex.description ? (
                      <p className={`mt-0.5 line-clamp-2 text-[11px] ${mutedClass}`}>
                        {ex.description}
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs font-bold text-[#FF5A1F]">
                      {formatPrice(ex.price || 0)}
                      <span className={`ml-1.5 font-semibold ${faintClass}`}>
                        {ex.unitQuantity ?? 1} {ex.unit || "pc"}
                        {ex.maxQuantity ? ` · max ${ex.maxQuantity}` : ""}
                      </span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {hasNotesBlock ? (
          <section className="space-y-3">
            <SectionHeader kicker="More" title="Allergens, recipe & notes" isLight={isLight} />
            <div className="grid gap-3 sm:grid-cols-2">
              {allergensList.length > 0 ? (
                <div className={`${surfaceClass} p-3.5`}>
                  <p className={`mb-1.5 text-[11px] font-bold uppercase tracking-wide ${faintClass}`}>
                    Allergens
                  </p>
                  <p className={`text-sm ${bodyClass}`}>{allergensList.join(", ")}</p>
                </div>
              ) : null}
              {product.recipe ? (
                <div className={`${surfaceClass} p-3.5`}>
                  <p className={`mb-1.5 text-[11px] font-bold uppercase tracking-wide ${faintClass}`}>
                    Recipe
                  </p>
                  <p className={`text-sm ${bodyClass}`}>{product.recipe}</p>
                </div>
              ) : null}
              {product.notes ? (
                <div className={`${surfaceClass} p-3.5 sm:col-span-2`}>
                  <p className={`mb-1.5 text-[11px] font-bold uppercase tracking-wide ${faintClass}`}>
                    Notes
                  </p>
                  <p className={`text-sm leading-relaxed ${bodyClass}`}>{product.notes}</p>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {hasCreator ? (
          <section className="space-y-3">
            <SectionHeader kicker="Created by" title="Who added this product" isLight={isLight} />
            <ProductCreatorCard product={product} detailed isLight={isLight} />
          </section>
        ) : null}
      </div>
    );
  };

  const renderProductActions = (product, { layout = "card" } = {}) => {
    const active = isProductActive(product);
    const toggling = togglingProductId === product.id;
    const isRow = layout === "row";
    const detailsBtnClass = isLight
      ? "border-slate-200 bg-white text-slate-600 hover:border-[#FF5A1F]/50 hover:text-[#FF5A1F]"
      : "border-[#292D35] bg-[#14171C] text-neutral-300 hover:border-[#FF5A1F]/45 hover:text-[#FF5A1F]";
    const activeBtnClass = isLight
      ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
      : "border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600";
    const inactiveBtnClass = isLight
      ? "border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900"
      : "border-neutral-500 bg-neutral-600 text-white hover:bg-neutral-500";
    const deleteBtnClass = isLight
      ? "border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
      : "border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20";

    const detailsBtn = (
      <button
        type="button"
        onClick={() => setDetailProduct(product)}
        className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border shadow-sm transition-all ${detailsBtnClass}`}
        title="Product details"
      >
        <Layers className="h-4 w-4" />
      </button>
    );
    const toggleBtn = (
      <button
        type="button"
        disabled={Boolean(togglingProductId)}
        onClick={() => askConfirm("toggle", product)}
        className={`inline-flex h-9 ${isRow ? "px-3.5" : "min-w-[5.5rem] flex-1 px-3"} cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-[12px] font-bold transition-all disabled:opacity-50 ${
          active ? activeBtnClass : inactiveBtnClass
        }`}
        title={active ? "Deactivate product" : "Activate product"}
      >
        {toggling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
        <span>{active ? "Active" : "Inactive"}</span>
      </button>
    );
    const editBtn = (
      <button
        type="button"
        onClick={() => askConfirm("edit", product)}
        className={`inline-flex h-9 ${isRow ? "px-3.5" : "flex-[1.35] px-3.5"} cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#FF5A1F] text-[12px] font-bold text-white shadow-sm shadow-[#FF5A1F]/25 transition-all hover:bg-[#E04810]`}
        title="Edit product"
      >
        <Edit2 className="h-3.5 w-3.5" />
        <span>Edit</span>
      </button>
    );
    const deleteBtn = (
      <button
        type="button"
        onClick={() => askConfirm("delete", product)}
        className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-all ${deleteBtnClass}`}
        title="Delete product"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    );

    if (isRow) {
      return (
        <div className="flex shrink-0 items-center gap-2">
          {toggleBtn}
          {editBtn}
          {detailsBtn}
          {deleteBtn}
        </div>
      );
    }

    return (
      <div className="flex w-full items-center gap-2">
        {detailsBtn}
        {toggleBtn}
        {editBtn}
        {deleteBtn}
      </div>
    );
  };

  return (
    <div
      ref={editorTopRef}
      className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8 font-['Plus_Jakarta_Sans',sans-serif]"
      data-admin-theme-context={adminTheme || "dark"}
    >
      {isEditorOpen ? (
        <div className="animate-in fade-in space-y-5 duration-200">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                title="Back to products"
                className={`mt-0.5 inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-all disabled:opacity-50 ${
                  isLight
                    ? "border-slate-200 bg-white text-slate-600 hover:border-[#FF5A1F]/40 hover:text-[#FF5A1F]"
                    : "border-[var(--admin-border,#2A2F38)] bg-[var(--admin-elevated,#151920)] text-[var(--admin-muted,#D4D4D4)] hover:border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_50%,transparent)] hover:text-[var(--admin-text,#fff)]"
                }`}
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    className={`font-['Outfit',sans-serif] text-xl font-black tracking-tight sm:text-2xl ${
                      isLight ? "text-slate-900" : "text-white"
                    }`}
                  >
                    {editingProduct ? "Edit Product" : "New Product"}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FF5A1F]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FF5A1F]">
                    <Sparkles className="h-3 w-3" />
                    Live preview
                  </span>
                </div>
                <p className={`mt-1 max-w-xl text-xs sm:text-sm ${isLight ? "text-slate-500" : "text-neutral-400"}`}>
                  Set branch, pricing, availability, variants, and promo tags. Preview updates as you type.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition-all disabled:opacity-50 ${
                  isLight
                    ? "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    : "border-[var(--admin-border,#2A2F38)] bg-[var(--admin-elevated,#151920)] text-[var(--admin-muted,#D4D4D4)] hover:text-white"
                }`}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="product-editor-form"
                disabled={saving}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold !text-white shadow-md shadow-[#FF5A1F]/20 transition-all hover:bg-[#E04810] hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {editingProduct ? "Save Changes" : "Publish Product"}
              </button>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
            <form
              id="product-editor-form"
              onSubmit={(event) => void handleSave(event)}
              className={`space-y-5 rounded-2xl border p-4 sm:p-5 lg:p-6 ${
                isLight ? "border-slate-200 bg-white shadow-sm" : "border-[#292D35] bg-[#191B20]"
              }`}
            >
              <section className="space-y-4">
                <SectionHeader kicker="Basics" title="Identity & menu order" isLight={isLight} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={`text-xs font-bold sm:col-span-2 ${labelClass}`}>
                    Product name *
                    <input
                      required
                      value={formData.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        setFormData((current) => ({
                          ...current,
                          name,
                          slug: slugTouched ? current.slug : slugifyProduct(name)
                        }));
                      }}
                      placeholder="e.g. Burger DHA"
                      className={INPUT}
                    />
                  </label>
                  <label className={`text-xs font-bold ${labelClass}`}>
                    URL slug
                    <input
                      value={formData.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setFormData((current) => ({ ...current, slug: e.target.value }));
                      }}
                      placeholder="auto from name"
                      className={INPUT}
                    />
                  </label>
                  <label className={`text-xs font-bold ${labelClass}`}>
                    Product SKU *
                    <input
                      required
                      value={formData.sku}
                      onChange={(e) =>
                        setFormData((current) => ({ ...current, sku: e.target.value }))
                      }
                      placeholder="ZB-002"
                      className={INPUT}
                    />
                    <span className="mt-1 block text-[10px] font-medium text-[var(--admin-faint,#737373)]">
                      Unique stock code for this branch. Same SKU is allowed on a different branch.
                    </span>
                  </label>
                  <label className={`text-xs font-bold ${labelClass}`}>
                    Display order
                    <input
                      type="number"
                      min={1}
                      value={formData.sort}
                      onChange={(e) => setFormData({ ...formData, sort: e.target.value })}
                      className={INPUT}
                    />
                  </label>
                </div>
              </section>

              <section
                className={`space-y-3 rounded-2xl border p-3.5 sm:p-4 ${
                  isLight ? "border-slate-200 bg-slate-50" : "border-[#292D35] bg-[#14171C]"
                }`}
              >
                <p className={`text-xs font-bold ${isLight ? "text-slate-700" : "text-neutral-300"}`}>Branch *</p>
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={formData.showAllBranches === true}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        showAllBranches: e.target.checked,
                        branchName:
                          formData.branchName || branchName || liveBranches[0]?.name || ""
                      })
                    }
                    className="rounded border-[var(--admin-border,#292D35)] text-[#FF5A1F]"
                  />
                  <span className={`text-[12px] font-semibold ${labelClass}`}>
                    Show in all branches
                  </span>
                </label>
                <select
                  value={formData.branchName || ""}
                  onChange={(e) =>
                    setFormData({ ...formData, branchName: e.target.value })
                  }
                  className={INPUT}
                >
                  <option value="">Select branch…</option>
                  {liveBranches.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                      {b.branchCode || b.shortName ? ` (${b.branchCode || b.shortName})` : ""}
                    </option>
                  ))}
                </select>
                <p className={`text-[11px] ${isLight ? "text-slate-500" : "text-neutral-500"}`}>
                  {formData.showAllBranches
                    ? "Product will appear in every branch. Selected branch is still sent as context (branchId / branchName)."
                    : "Product is scoped to the selected branch. Same SKU can be reused on a different branch."}
                </p>
              </section>

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader kicker="Category" title="Menu collection" isLight={isLight} />
                {categories.length === 0 ? (
                  <p className="text-[11px] text-amber-300">Add a category first.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {categories.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setFormData({ ...formData, category: c.id })}
                        className={chipClass(formData.category === c.id)}
                      >
                        {formData.category === c.id && <Check className="h-3 w-3" />}
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader kicker="Media" title="Banner image" isLight={isLight} />
                <CatalogImageField
                  label="Product Banner"
                  required
                  variant="banner"
                  imageUrl={formData.image}
                  showUrlInput={false}
                  uploadType="product"
                  emptyHint="Upload product banner"
                  onImageChange={(url) => setFormData({ ...formData, image: url })}
                  frontendDomainUrl={getFrontendDomainUrl()}
                  onError={(message) => addToast("Upload Failed", message, "error")}
                />
              </section>

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <label className={`text-xs font-bold ${labelClass}`}>
                  Description *
                  <textarea
                    required
                    rows={4}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className={`${INPUT} min-h-[6rem] resize-y`}
                  />
                </label>
              </section>

              <section className="space-y-4 border-t border-[var(--admin-border,#292D35)] pt-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <SectionHeader kicker="Pricing" title="How this item is sold" isLight={isLight} />
                  <div
                    className={`inline-flex w-full rounded-xl border p-1 sm:w-auto ${
                      isLight ? "border-slate-200 bg-slate-100" : "border-[#292D35] bg-[#0F1217]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPricingMode(false)}
                      className={`flex-1 cursor-pointer rounded-lg px-4 py-2 text-xs font-black transition-all sm:flex-none ${
                        !useVariants
                          ? "bg-[#FF5A1F] text-white shadow"
                          : isLight
                            ? "text-slate-600"
                            : "text-neutral-400"
                      }`}
                    >
                      Simple price
                    </button>
                    <button
                      type="button"
                      onClick={() => setPricingMode(true)}
                      className={`flex-1 cursor-pointer rounded-lg px-4 py-2 text-xs font-black transition-all sm:flex-none ${
                        useVariants
                          ? "bg-[#FF5A1F] text-white shadow"
                          : isLight
                            ? "text-slate-600"
                            : "text-neutral-400"
                      }`}
                    >
                      Size variants
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[#FF5A1F]/25 bg-[#FF5A1F]/10 px-3 py-2.5 text-sm">
                  <span className="text-[var(--admin-muted,#D4D4D4)]">Customer pays </span>
                  <span className="font-black text-white">{formatPrice(previewFinalPrice)}</span>
                  {previewDiscountPct > 0 && previewListPrice > 0 ? (
                    <span className="ml-2 text-xs text-neutral-400 line-through">
                      {formatPrice(previewListPrice)}
                    </span>
                  ) : null}
                </div>

                {!useVariants ? (
                  <div className={`${SURFACE} grid gap-3 p-4 sm:grid-cols-3`}>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      List price *
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={formData.price}
                        onChange={(e) =>
                          setFormData((current) => ({ ...current, price: e.target.value }))
                        }
                        placeholder="e.g. 499"
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Discount %
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={formData.discount}
                        onChange={(e) =>
                          setFormData((current) => ({ ...current, discount: e.target.value }))
                        }
                        placeholder="e.g. 10"
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Discount type
                      <select
                        value={normalizeDiscountType(formData.discountType)}
                        onChange={(e) =>
                          setFormData((current) => ({
                            ...current,
                            discountType: e.target.value
                          }))
                        }
                        className={INPUT}
                      >
                        {DISCOUNT_TYPES.map((type) => (
                          <option key={type.value} value={type.value}>
                            {type.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-[11px] text-[var(--admin-faint,#737373)]">
                      Each size owns its price, discount, schedule, recipe, notes and allergens.
                      Product-level price / hours are not sent in this mode.
                    </p>
                    {variants.map((variant, variantIndex) => {
                      const list = Number(variant.price) || 0;
                      const vDisc = Math.min(
                        100,
                        Math.max(0, Number(variant.discount) || 0)
                      );
                      const finalPrice = computeFinalPrice(list, vDisc);
                      return (
                        <div
                          key={`variant-${variantIndex}`}
                          className={`${SURFACE} space-y-3 p-3.5 sm:p-4`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-black uppercase tracking-wide text-[var(--admin-muted,#D4D4D4)]">
                              Variant {variantIndex + 1}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="text-[var(--admin-faint,#737373)]">
                                List{" "}
                                <span className="font-bold text-[var(--admin-text,#fff)]">
                                  {formatPrice(list)}
                                </span>
                              </span>
                              <span className="text-[var(--admin-faint,#737373)]">
                                Final{" "}
                                <span className="font-bold text-emerald-400">
                                  {formatPrice(finalPrice)}
                                </span>
                              </span>
                              {variants.length > 1 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVariants((prev) =>
                                      prev.filter((_, idx) => idx !== variantIndex)
                                    )
                                  }
                                  className="cursor-pointer font-bold text-red-400"
                                >
                                  Remove
                                </button>
                              ) : null}
                            </div>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Name *
                              <input
                                value={variant.name}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "name", e.target.value)
                                }
                                placeholder="Regular"
                                className={INPUT}
                              />
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Size
                              <input
                                value={variant.size}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "size", e.target.value)
                                }
                                placeholder="Regular"
                                className={INPUT}
                              />
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Portion
                              <input
                                value={variant.portion}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "portion", e.target.value)
                                }
                                placeholder="1 person"
                                className={INPUT}
                              />
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Price *
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={variant.price}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "price", e.target.value)
                                }
                                placeholder="499"
                                className={INPUT}
                              />
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Discount %
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.1"
                                value={variant.discount}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "discount", e.target.value)
                                }
                                placeholder="10"
                                className={INPUT}
                              />
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Discount type
                              <select
                                value={normalizeDiscountType(variant.discountType)}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "discountType", e.target.value)
                                }
                                className={INPUT}
                              >
                                {DISCOUNT_TYPES.map((type) => (
                                  <option key={type.value} value={type.value}>
                                    {type.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Variant SKU
                              <input
                                value={variant.sku}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "sku", e.target.value)
                                }
                                placeholder="ZB-REG"
                                className={INPUT}
                              />
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Calories
                              <input
                                type="number"
                                min="0"
                                value={variant.calories}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "calories", e.target.value)
                                }
                                placeholder="e.g. 520"
                                className={INPUT}
                              />
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Prep time (mins)
                              <input
                                type="number"
                                min="0"
                                value={variant.preparationTime}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "preparationTime", e.target.value)
                                }
                                placeholder="e.g. 12"
                                className={INPUT}
                              />
                            </label>
                            <label className="flex cursor-pointer items-end gap-2 text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              <input
                                type="checkbox"
                                checked={variant.isActive !== false}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "isActive", e.target.checked)
                                }
                                className="rounded border-[var(--admin-border,#292D35)] text-[var(--color-admin-accent,#FF5A1F)]"
                              />
                              Active
                            </label>
                          </div>
                          <CatalogImageField
                            label="Variant image"
                            imageUrl={variant.image}
                            showUrlInput
                            onImageChange={(url) =>
                              updateVariantAt(variantIndex, "image", url)
                            }
                            uploadType="product"
                            frontendDomainUrl={getFrontendDomainUrl()}
                            onError={(message) => addToast("Upload Failed", message, "error")}
                          />
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Available from
                              <input
                                type="time"
                                value={variant.availableFrom || "11:00"}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "availableFrom", e.target.value)
                                }
                                className={INPUT}
                              />
                            </label>
                            <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                              Available to
                              <input
                                type="time"
                                value={variant.availableTo || "23:00"}
                                onChange={(e) =>
                                  updateVariantAt(variantIndex, "availableTo", e.target.value)
                                }
                                className={INPUT}
                              />
                            </label>
                          </div>
                          <div>
                            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
                              Available days
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {ALL_DAYS.map((day) => {
                                const selected = (variant.availableDays || []).includes(day);
                                return (
                                  <button
                                    key={`${variantIndex}-${day}`}
                                    type="button"
                                    onClick={() =>
                                      updateVariantAt(
                                        variantIndex,
                                        "availableDays",
                                        selected
                                          ? (variant.availableDays || []).filter((d) => d !== day)
                                          : [...(variant.availableDays || []), day]
                                      )
                                    }
                                    className={`${chipClass(selected)} capitalize`}
                                  >
                                    {selected && <Check className="h-3 w-3" />}
                                    {day.slice(0, 3)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                            Recipe
                            <textarea
                              rows={2}
                              value={variant.recipe || ""}
                              onChange={(e) =>
                                updateVariantAt(variantIndex, "recipe", e.target.value)
                              }
                              placeholder="Step-by-step recipe for this size"
                              className={INPUT}
                            />
                          </label>
                          <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                            Notes
                            <textarea
                              rows={2}
                              value={variant.notes || ""}
                              onChange={(e) =>
                                updateVariantAt(variantIndex, "notes", e.target.value)
                              }
                              placeholder="Kitchen / packing notes"
                              className={INPUT}
                            />
                          </label>
                          <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                            Allergens (comma-separated)
                            <input
                              value={variant.allergens || ""}
                              onChange={(e) =>
                                updateVariantAt(variantIndex, "allergens", e.target.value)
                              }
                              placeholder="gluten, dairy, soy"
                              className={INPUT}
                            />
                          </label>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setVariants((prev) => [...prev, emptyVariant()])}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--admin-border,#343943)] bg-[var(--admin-surface,#0F1217)]/50 px-4 py-3 text-sm font-bold text-[var(--admin-muted,#D4D4D4)] transition-colors hover:border-[var(--color-admin-accent,#FF5A1F)]"
                    >
                      <Plus className="h-4 w-4" />
                      Add variant
                    </button>
                  </div>
                )}
              </section>

              {!useVariants ? (
                <section className="grid gap-4 border-t border-[var(--admin-border,#292D35)] pt-5 sm:grid-cols-2">
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    Calories
                    <input
                      type="number"
                      min={0}
                      value={formData.calories}
                      onChange={(e) =>
                        setFormData((current) => ({ ...current, calories: e.target.value }))
                      }
                      placeholder="e.g. 520"
                      className={INPUT}
                    />
                  </label>
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    Prep time (mins)
                    <input
                      type="number"
                      min={0}
                      value={formData.preparationTime}
                      onChange={(e) =>
                        setFormData((current) => ({
                          ...current,
                          preparationTime: e.target.value
                        }))
                      }
                      placeholder="e.g. 15"
                      className={INPUT}
                    />
                  </label>
                </section>
              ) : null}

              <section className="space-y-4 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader
                  kicker="Availability"
                  title={useVariants ? "Product status" : "Days, hours & status"}
                  isLight={isLight}
                />
                {!useVariants ? (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        From
                        <input
                          type="time"
                          value={formData.availableFrom}
                          onChange={(e) =>
                            setFormData({ ...formData, availableFrom: e.target.value })
                          }
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        To
                        <input
                          type="time"
                          value={formData.availableTo}
                          onChange={(e) =>
                            setFormData({ ...formData, availableTo: e.target.value })
                          }
                          className={INPUT}
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ALL_DAYS.map((day) => {
                        const selected = formData.availableDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() =>
                              setFormData((current) => ({
                                ...current,
                                availableDays: selected
                                  ? current.availableDays.filter((d) => d !== day)
                                  : [...current.availableDays, day]
                              }))
                            }
                            className={`${chipClass(selected)} capitalize`}
                          >
                            {selected && <Check className="h-3 w-3" />}
                            {day.slice(0, 3)}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-[var(--admin-faint,#737373)]">
                    Hours and days are set on each size variant above.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {[
                    ["available", "Available"],
                    ["unavailable", "Unavailable"],
                    ["out_of_stock", "Out of stock"]
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setFormData({ ...formData, availabilityStatus: value })}
                      className={chipClass(formData.availabilityStatus === value)}
                    >
                      {formData.availabilityStatus === value && <Check className="h-3 w-3" />}
                      {label}
                    </button>
                  ))}
                </div>
              </section>

              {!useVariants ? (
                <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    Recipe
                    <textarea
                      rows={2}
                      value={formData.recipe}
                      onChange={(e) => setFormData({ ...formData, recipe: e.target.value })}
                      className={INPUT}
                    />
                  </label>
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    Notes
                    <textarea
                      rows={2}
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      className={INPUT}
                    />
                  </label>
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    Allergens (comma-separated)
                    <input
                      value={formData.allergens}
                      onChange={(e) => setFormData({ ...formData, allergens: e.target.value })}
                      placeholder="gluten, dairy"
                      className={INPUT}
                    />
                  </label>
                </section>
              ) : null}

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className={`text-xs font-bold ${isLight ? "text-slate-700" : "text-neutral-300"}`}>
                      Promo Tags
                    </p>
                    <p className={`text-[11px] ${isLight ? "text-slate-500" : "text-neutral-500"}`}>
                      Select multiple — preview updates live
                    </p>
                  </div>
                  {formData.tags.length > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((current) => ({
                          ...current,
                          tags: [],
                          isFeatured: false,
                          isRecommended: false
                        }))
                      }
                      className="cursor-pointer text-[11px] font-bold text-[#FF5A1F]"
                    >
                      Clear all
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {CATALOG_TAGS.map((tag) => {
                    const active = formData.tags.includes(tag.key);
                    return (
                      <button
                        key={tag.key}
                        type="button"
                        onClick={() => toggleTag(tag.key)}
                        className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2.5 text-[11px] font-bold transition-all ${
                          active
                            ? "border-[#FF5A1F]/50 bg-[#FF5A1F]/10 text-[#FF5A1F]"
                            : isLight
                              ? "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                              : "border-[#292D35] bg-[#14171C] text-neutral-400 hover:border-[#3A404C]"
                        }`}
                      >
                        {active ? <Check className="h-3 w-3 shrink-0" /> : null}
                        <span className="truncate">
                          {tag.emoji} {tag.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="grid gap-3 border-t border-[var(--admin-border,#292D35)] pt-5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() =>
                    setFormData({
                      ...formData,
                      isFeatured: !formData.isFeatured,
                      tags: !formData.isFeatured
                        ? Array.from(new Set([...formData.tags, "featured"]))
                        : formData.tags.filter((t) => t !== "featured")
                    })
                  }
                  className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                    formData.isFeatured
                      ? "border-amber-500/40 bg-amber-500/10"
                      : isLight
                        ? "border-slate-200 bg-slate-50"
                        : "border-[#2A2F38] bg-[#0F1217]"
                  }`}
                >
                  <Star
                    className={`mt-0.5 h-4 w-4 shrink-0 ${formData.isFeatured ? "text-amber-400" : isLight ? "text-slate-400" : "text-neutral-500"}`}
                  />
                  <span>
                    <span className={`block text-xs font-black ${isLight ? "text-slate-900" : "text-white"}`}>
                      {formData.isFeatured ? "Featured item" : "Not featured"}
                    </span>
                    <span className={`mt-0.5 block text-[11px] ${isLight ? "text-slate-500" : "text-neutral-500"}`}>
                      Highlight on menu cards
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFormData({
                      ...formData,
                      isRecommended: !formData.isRecommended,
                      tags: !formData.isRecommended
                        ? Array.from(new Set([...formData.tags, "recommended"]))
                        : formData.tags.filter((t) => t !== "recommended")
                    })
                  }
                  className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                    formData.isRecommended
                      ? "border-rose-500/40 bg-rose-500/10"
                      : isLight
                        ? "border-slate-200 bg-slate-50"
                        : "border-[#2A2F38] bg-[#0F1217]"
                  }`}
                >
                  <Sparkles
                    className={`mt-0.5 h-4 w-4 shrink-0 ${formData.isRecommended ? "text-rose-300" : isLight ? "text-slate-400" : "text-neutral-500"}`}
                  />
                  <span>
                    <span className={`block text-xs font-black ${isLight ? "text-slate-900" : "text-white"}`}>
                      {formData.isRecommended ? "Recommended" : "Not recommended"}
                    </span>
                    <span className={`mt-0.5 block text-[11px] ${isLight ? "text-slate-500" : "text-neutral-500"}`}>
                      Staff picks & upsells
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, isActive: !formData.isActive })}
                  className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                    formData.isActive
                      ? "border-emerald-500/40 bg-emerald-500/10"
                      : isLight
                        ? "border-slate-200 bg-slate-50"
                        : "border-[#2A2F38] bg-[#0F1217]"
                  }`}
                >
                  <Power
                    className={`mt-0.5 h-4 w-4 shrink-0 ${formData.isActive ? "text-emerald-500" : isLight ? "text-slate-400" : "text-neutral-500"}`}
                  />
                  <span>
                    <span className={`block text-xs font-black ${isLight ? "text-slate-900" : "text-white"}`}>
                      {formData.isActive ? "Active on menu" : "Inactive"}
                    </span>
                    <span className={`mt-0.5 block text-[11px] ${isLight ? "text-slate-500" : "text-neutral-500"}`}>
                      Toggle storefront visibility
                    </span>
                  </span>
                </button>
              </section>

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader kicker="Add-ons" title="Modifiers" isLight={isLight} />
                <p className="text-[11px] text-[var(--admin-faint,#737373)]">
                  Optional modifiers (extra cheese, sauce). Charged per unit — not the same as extras.
                </p>
                {addons.map((a, i) => (
                  <div
                    key={`addon-${i}`}
                    className={`${SURFACE} space-y-3 p-3.5`}
                  >
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Name
                        <input
                          value={a.name}
                          onChange={(e) => updateAddonAt(i, "name", e.target.value)}
                          placeholder="e.g. Extra Cheese"
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Price
                        <input
                          type="number"
                          min="0"
                          value={a.price}
                          onChange={(e) => updateAddonAt(i, "price", e.target.value)}
                          placeholder="e.g. 80"
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Unit
                        <input
                          value={a.unit}
                          onChange={(e) => updateAddonAt(i, "unit", e.target.value)}
                          placeholder="pc / ml / g"
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Unit quantity
                        <input
                          type="number"
                          min="1"
                          value={a.unitQuantity}
                          onChange={(e) => updateAddonAt(i, "unitQuantity", e.target.value)}
                          placeholder="e.g. 1"
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Max per order
                        <input
                          type="number"
                          min="1"
                          value={a.maxQuantity ?? ""}
                          onChange={(e) => updateAddonAt(i, "maxQuantity", e.target.value)}
                          placeholder="e.g. 2"
                          className={INPUT}
                        />
                      </label>
                      <div className="flex flex-wrap items-end gap-3 pb-1 text-[11px]">
                        <label className="inline-flex items-center gap-1.5 font-bold text-[var(--admin-muted,#D4D4D4)]">
                          <input
                            type="checkbox"
                            checked={a.isRequired === true}
                            onChange={(e) => updateAddonAt(i, "isRequired", e.target.checked)}
                          />
                          Required
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-bold text-[var(--admin-muted,#D4D4D4)]">
                          <input
                            type="checkbox"
                            checked={a.isActive !== false}
                            onChange={(e) => updateAddonAt(i, "isActive", e.target.checked)}
                          />
                          Active
                        </label>
                        <button
                          type="button"
                          onClick={() => setAddons((prev) => prev.filter((_, idx) => idx !== i))}
                          className="cursor-pointer font-bold text-red-400"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <CatalogImageField
                      label="Addon image"
                      imageUrl={a.image || ""}
                      showUrlInput
                      onImageChange={(url) => updateAddonAt(i, "image", url)}
                      uploadType="product"
                      frontendDomainUrl={getFrontendDomainUrl()}
                      onError={(message) => addToast("Upload Failed", message, "error")}
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setAddons((prev) => [...prev, emptyAddonRow()])}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[var(--admin-border,#343943)] px-3 py-2 text-xs font-bold text-[#FF5A1F]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add modifier
                </button>
              </section>

              <section className="space-y-4 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader kicker="Extras" title="Upsells" isLight={isLight} />
                <p className="text-[11px] text-[var(--admin-faint,#737373)]">
                  Separate upsell items (sides, drinks) with image and short description.
                </p>
                {extras.map((ex, i) => (
                  <div key={`extra-${i}`} className={`${SURFACE} space-y-3 p-3.5`}>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2 lg:col-span-1">
                        Name
                        <input
                          value={ex.name}
                          onChange={(e) => updateExtraAt(i, "name", e.target.value)}
                          placeholder="e.g. Crispy Fries Bucket"
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Price
                        <input
                          type="number"
                          min="0"
                          value={ex.price}
                          onChange={(e) => updateExtraAt(i, "price", e.target.value)}
                          placeholder="e.g. 250"
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Unit
                        <input
                          value={ex.unit}
                          onChange={(e) => updateExtraAt(i, "unit", e.target.value)}
                          placeholder="portion / pc"
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Unit quantity
                        <input
                          type="number"
                          min="1"
                          value={ex.unitQuantity}
                          onChange={(e) => updateExtraAt(i, "unitQuantity", e.target.value)}
                          placeholder="e.g. 1"
                          className={INPUT}
                        />
                      </label>
                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                        Max per order
                        <input
                          type="number"
                          min="1"
                          value={ex.maxQuantity ?? ""}
                          onChange={(e) => updateExtraAt(i, "maxQuantity", e.target.value)}
                          placeholder="e.g. 3"
                          className={INPUT}
                        />
                      </label>
                      <div className="flex flex-wrap items-end gap-3 pb-1 text-[11px]">
                        <label className="inline-flex items-center gap-1.5 font-bold text-[var(--admin-muted,#D4D4D4)]">
                          <input
                            type="checkbox"
                            checked={ex.isRequired === true}
                            onChange={(e) => updateExtraAt(i, "isRequired", e.target.checked)}
                          />
                          Required
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-bold text-[var(--admin-muted,#D4D4D4)]">
                          <input
                            type="checkbox"
                            checked={ex.isActive !== false}
                            onChange={(e) => updateExtraAt(i, "isActive", e.target.checked)}
                          />
                          Active
                        </label>
                        <button
                          type="button"
                          onClick={() => setExtras((prev) => prev.filter((_, idx) => idx !== i))}
                          className="cursor-pointer font-bold text-red-400"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <label className="block text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Description
                      <textarea
                        rows={2}
                        value={ex.description}
                        onChange={(e) => updateExtraAt(i, "description", e.target.value)}
                        placeholder="e.g. Large crispy fries to share"
                        className={INPUT}
                      />
                    </label>
                    <CatalogImageField
                      label="Extra image"
                      imageUrl={ex.image}
                      showUrlInput
                      onImageChange={(url) => updateExtraAt(i, "image", url)}
                      uploadType="product"
                      frontendDomainUrl={getFrontendDomainUrl()}
                      onError={(message) => addToast("Upload Failed", message, "error")}
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setExtras((prev) => [...prev, emptyExtra()])}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--admin-border,#343943)] bg-[var(--admin-surface,#0F1217)]/50 px-4 py-3 text-sm font-bold text-[var(--admin-muted,#D4D4D4)] transition-colors hover:border-[var(--color-admin-accent,#FF5A1F)]"
                >
                  <Plus className="h-4 w-4" />
                  Add extra
                </button>
              </section>


              <div className="flex justify-end border-t border-[var(--admin-border,#2A2F38)] pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FF5A1F] px-5 py-3 text-sm font-bold text-white hover:bg-[#E04810] disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  {editingProduct ? "Save Changes" : "Publish Product"}
                </button>
              </div>
            </form>

            <aside className="h-fit space-y-3 xl:sticky xl:top-6">
              <div
                className={`flex items-center gap-2 text-xs font-bold ${
                  isLight ? "text-slate-500" : "text-neutral-400"
                }`}
              >
                <Eye className="h-3.5 w-3.5 text-[#FF5A1F]" />
                Menu card preview
              </div>
              <div
                className={`overflow-hidden rounded-2xl border shadow-sm transition-all ${
                  isLight ? "border-slate-200 bg-white" : "border-[#292D35] bg-[#191B20]"
                }`}
              >
                <div className="relative aspect-[16/10] bg-[#101216]">
                  {formData.image ? (
                    <img
                      src={formData.image}
                      alt={formData.name || "Product preview"}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-neutral-500">
                      <ImageIcon className="h-8 w-8" />
                      <span className="text-[11px] font-semibold">Banner preview</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                  <div className="absolute left-2 top-2 flex flex-col gap-1">
                    {formData.isFeatured ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[9px] font-black text-white">
                        <Star className="h-2.5 w-2.5" /> Featured
                      </span>
                    ) : null}
                    {previewDiscountPct > 0 ? (
                      <span className="rounded-md bg-[#FF5A1F] px-2 py-0.5 text-[9px] font-black text-white">
                        {previewDiscountPct}% OFF
                      </span>
                    ) : null}
                  </div>
                  <div className="absolute right-2 top-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        formData.isActive ? "bg-emerald-500 text-white" : "bg-slate-500 text-white"
                      }`}
                    >
                      {formData.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
                <div className="space-y-3 p-3.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase text-[#FF5A1F]">{previewCategory}</p>
                    <h3
                      className={`truncate text-[15px] font-extrabold font-['Outfit',sans-serif] ${
                        isLight ? "text-slate-900" : "text-white"
                      }`}
                    >
                      {formData.name.trim() || "Product title"}
                    </h3>
                    <p
                      className={`mt-1 line-clamp-3 text-xs [overflow-wrap:anywhere] ${
                        isLight ? "text-slate-500" : "text-neutral-400"
                      }`}
                    >
                      {formData.description.trim() || "Add a description for customers."}
                    </p>
                    <div className="mt-2 flex flex-wrap items-baseline gap-2">
                      <span className={`text-sm font-black ${isLight ? "text-slate-900" : "text-white"}`}>
                        {formatPrice(previewFinalPrice)}
                      </span>
                      {previewDiscountPct > 0 ? (
                        <span className="text-xs text-neutral-400 line-through">
                          {formatPrice(previewListPrice)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {formData.tags.length ? (
                      formData.tags.slice(0, 3).map((tag) => {
                        const known = CATALOG_TAGS.find((t) => t.key === tag);
                        return (
                          <span
                            key={tag}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold ${tagToneClass(tag)}`}
                          >
                            <span>{known?.emoji || "🏷️"}</span>
                            <span>{known?.label || categoryTagLabel(tag)}</span>
                          </span>
                        );
                      })
                    ) : (
                      <span className={`text-[11px] ${isLight ? "text-slate-400" : "text-neutral-500"}`}>
                        No tags yet
                      </span>
                    )}
                    {formData.tags.length > 3 ? (
                      <span
                        className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${
                          isLight
                            ? "border-slate-200 bg-slate-50 text-slate-500"
                            : "border-[#292D35] bg-[#14171C] text-neutral-400"
                        }`}
                      >
                        +{formData.tags.length - 3} more
                      </span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <span
                      className={`inline-flex min-w-0 items-center gap-1 rounded-lg border px-2 py-1.5 ${
                        isLight ? "border-slate-200 bg-slate-50 text-slate-700" : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <MapPin className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                      <span className="truncate font-semibold">{previewBranchLabel}</span>
                    </span>
                    <span
                      className={`inline-flex min-w-0 items-center gap-1 rounded-lg border px-2 py-1.5 ${
                        isLight ? "border-slate-200 bg-slate-50 text-slate-700" : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <span className="truncate font-semibold">
                        /{formData.slug || slugifyProduct(formData.name) || "slug"}
                      </span>
                    </span>
                    <span
                      className={`inline-flex items-center justify-between rounded-lg border px-2 py-1.5 ${
                        isLight ? "border-slate-200 bg-slate-50 text-slate-700" : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <span className="font-semibold">Order</span>
                      <span className="font-black tabular-nums">{formData.sort || 1}</span>
                    </span>
                    <span
                      className={`inline-flex flex-col rounded-lg border px-2 py-1.5 ${
                        isLight ? "border-slate-200 bg-slate-50 text-slate-700" : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <span className="text-[9px] font-bold uppercase opacity-70">Price</span>
                      <span className="font-black tabular-nums">{formatPrice(previewFinalPrice)}</span>
                      {previewDiscountPct > 0 ? (
                        <span className="text-[9px] text-[#FF5A1F]">{previewDiscountPct}% off</span>
                      ) : null}
                    </span>
                  </div>
                </div>
              </div>
              <div
                className={`rounded-2xl border p-3.5 text-[11px] leading-relaxed ${
                  isLight ? "border-slate-200 bg-slate-50 text-slate-500" : "border-[#292D35] bg-[#14171C] text-neutral-500"
                }`}
              >
                This preview mirrors the product card customers see. Image, price, tags, branch, and status update as you edit.
              </div>
            </aside>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2
                className={`flex items-center gap-2.5 font-['Outfit',sans-serif] text-xl font-black tracking-tight sm:text-2xl ${pageText}`}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF5A1F]/15 text-[#FF5A1F]">
                  <UtensilsCrossed className="h-5 w-5" />
                </span>
                <span>Products & Menu</span>
              </h2>
              <p className={`mt-1.5 max-w-xl text-[13px] ${isLight ? "text-slate-500" : "text-neutral-400"}`}>
                Track menu health, pricing, and availability — control what customers see on the storefront.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenAdd}
              title="Add a product"
              className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold !text-white shadow-md shadow-[#FF5A1F]/20 transition-all hover:-translate-y-0.5 hover:bg-[#E04810] active:translate-y-0"
            >
              <Plus className="h-4 w-4" />
              Add New Product
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <div
                  key={n}
                  className={`relative overflow-hidden rounded-2xl border p-3.5 ${
                    isDark ? "border-[#292D35] bg-[#191B20]" : "border-transparent bg-[#F3F4F6]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <SkeletonPulse className="h-9 w-9 rounded-full" />
                    <SkeletonPulse className="h-4 w-10 rounded-full" />
                  </div>
                  <SkeletonPulse className="mt-3 h-2.5 w-16" />
                  <SkeletonPulse className="mt-1.5 h-7 w-10" />
                </div>
              ))}
            </div>
          ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
            {[
              {
                key: "all",
                label: "Total Products",
                count: stats.total,
                trend: "Live",
                icon: Package,
                filter: "all",
                lightBg: "bg-[#FFF4ED]",
                darkBg: "bg-[#FF5A1F]/10 border-[#FF5A1F]/25",
                iconWrap: isDark ? "bg-[#FF5A1F]/20 text-[#FF5A1F]" : "bg-white text-[#FF5A1F]",
                spark: "#FF5A1F",
                accent: "text-[#FF5A1F]"
              },
              {
                key: "active",
                label: "Active",
                count: stats.active,
                trend: `${stats.activePct}%`,
                icon: CheckCircle2,
                filter: "active",
                lightBg: "bg-[#DCFCE7]",
                darkBg: "bg-emerald-500/10 border-emerald-500/25",
                iconWrap: isDark ? "bg-emerald-500/20 text-emerald-300" : "bg-white text-emerald-600",
                spark: "#22C55E",
                accent: isDark ? "text-emerald-300" : "text-emerald-700"
              },
              {
                key: "inactive",
                label: "Inactive",
                count: stats.blocked,
                trend: stats.total ? `${Math.round((stats.blocked / stats.total) * 100)}%` : "0%",
                icon: Ban,
                filter: "inactive",
                lightBg: "bg-[#F3E8FF]",
                darkBg: "bg-purple-500/10 border-purple-500/25",
                iconWrap: isDark ? "bg-purple-500/20 text-purple-300" : "bg-white text-purple-600",
                spark: "#A855F7",
                accent: isDark ? "text-purple-300" : "text-purple-700"
              },
              {
                key: "oos",
                label: "Out of Stock",
                count: stats.oos,
                trend: "Items",
                icon: PackageX,
                filter: "oos",
                lightBg: "bg-[#FEF3C7]",
                darkBg: "bg-amber-500/10 border-amber-500/25",
                iconWrap: isDark ? "bg-amber-500/20 text-amber-300" : "bg-white text-amber-600",
                spark: "#F59E0B",
                accent: isDark ? "text-amber-300" : "text-amber-700"
              },
              {
                key: "featured",
                label: "Featured",
                count: stats.featured,
                trend: "Highlights",
                icon: Star,
                filter: null,
                lightBg: "bg-[#FFEDD5]",
                darkBg: "bg-orange-500/10 border-orange-500/25",
                iconWrap: isDark ? "bg-orange-500/20 text-orange-300" : "bg-white text-orange-600",
                spark: "#F97316",
                accent: isDark ? "text-orange-300" : "text-orange-700"
              },
              {
                key: "recommended",
                label: "Recommended",
                count: stats.recommended,
                trend: "Picks",
                icon: Sparkles,
                filter: null,
                lightBg: "bg-[#FCE7F3]",
                darkBg: "bg-rose-500/10 border-rose-500/25",
                iconWrap: isDark ? "bg-rose-500/20 text-rose-300" : "bg-white text-rose-600",
                spark: "#F43F5E",
                accent: isDark ? "text-rose-300" : "text-rose-700"
              },
              {
                key: "categories",
                label: "Categories",
                count: stats.categories,
                trend: "Collections",
                icon: FolderOpen,
                filter: null,
                lightBg: "bg-[#DBEAFE]",
                darkBg: "bg-sky-500/10 border-sky-500/25",
                iconWrap: isDark ? "bg-sky-500/20 text-sky-300" : "bg-white text-sky-600",
                spark: "#3B82F6",
                accent: isDark ? "text-sky-300" : "text-sky-700"
              },
              {
                key: "popular",
                label: "Popular",
                count: stats.popular,
                trend: "Menu",
                icon: Layers,
                filter: "popular",
                lightBg: "bg-[#D9F99D]",
                darkBg: "bg-lime-500/10 border-lime-500/25",
                iconWrap: isDark ? "bg-lime-500/20 text-lime-300" : "bg-white text-lime-700",
                spark: "#84CC16",
                accent: isDark ? "text-lime-300" : "text-lime-700"
              }
            ].map((stat) => {
              const Icon = stat.icon;
              const active = stat.filter !== null && statusFilter === stat.filter;
              const clickable = stat.filter !== null;
              const className = `relative overflow-hidden text-left rounded-2xl border p-3.5 transition-all ${
                isDark ? stat.darkBg : `${stat.lightBg} border-transparent`
              } ${
                active
                  ? isDark
                    ? "ring-2 ring-[#FF5A1F]/50"
                    : "ring-2 ring-[#FF5A1F]/40 shadow-sm"
                  : isDark
                    ? "hover:border-[#404550]"
                    : "hover:shadow-sm"
              } ${clickable ? "cursor-pointer" : "cursor-default"}`;
              const body = (
                <>
                  <div className="relative z-10">
                    <div className="flex items-start justify-between gap-2">
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-sm ${stat.iconWrap}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <span
                        className={`max-w-[4.75rem] truncate whitespace-nowrap rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ${
                          isDark ? "bg-white/5 text-neutral-400" : "bg-white/70 text-[#6B7280]"
                        }`}
                        title={String(stat.trend)}
                      >
                        {stat.trend}
                      </span>
                    </div>
                    <div className={`mt-3 text-[10px] font-bold uppercase ${stat.accent}`}>{stat.label}</div>
                    <div className={`mt-0.5 text-2xl font-extrabold tabular-nums ${pageText}`}>{stat.count}</div>
                  </div>
                  <Sparkline color={stat.spark} />
                </>
              );
              if (!clickable) {
                return (
                  <div key={stat.key} className={className}>
                    {body}
                  </div>
                );
              }
              return (
                <button
                  key={stat.key}
                  type="button"
                  onClick={() => setStatusFilter((prev) => (prev === stat.filter ? "all" : stat.filter))}
                  className={className}
                >
                  {body}
                </button>
              );
            })}
          </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
              <div className="space-y-4 rounded-2xl border border-[#292D35] bg-[#191B20] p-5 lg:col-span-2">
                <SkeletonPulse className="h-4 w-28" />
                <SkeletonPulse className="mx-auto h-28 w-28 rounded-full" />
              </div>
              <div className="space-y-4 rounded-2xl border border-[#292D35] bg-[#191B20] p-5 lg:col-span-3">
                <SkeletonPulse className="h-4 w-40" />
                {[1, 2, 3, 4].map((n) => (
                  <SkeletonPulse key={n} className="h-8 w-full" />
                ))}
              </div>
            </div>
          ) : stats.total > 0 ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
              <div className="rounded-2xl border border-[#292D35] bg-[#191B20] p-5 lg:col-span-2">
                <div className="mb-4">
                  <h3 className="text-sm font-bold text-white font-['Outfit',sans-serif]">Status Mix</h3>
                  <p className="mt-0.5 text-[12px] text-neutral-500">Active vs inactive products</p>
                </div>
                <div className="flex items-center gap-5">
                  <div className="relative h-28 w-28 shrink-0 rounded-full" style={donutStyle}>
                    <div className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full bg-[#191B20]">
                      <span className="text-xl font-black text-white font-['Outfit',sans-serif]">
                        {stats.activePct}%
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wide text-neutral-500">
                        Active
                      </span>
                    </div>
                  </div>
                  <div className="flex-1 space-y-3">
                    <button
                      type="button"
                      onClick={() => setStatusFilter((prev) => (prev === "active" ? "all" : "active"))}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                        statusFilter === "active"
                          ? "border-emerald-500/30 bg-emerald-500/10"
                          : "border-[#292D35]/70 bg-[#14171C] hover:border-[#3A404A]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                        <span className="text-[13px] font-medium text-neutral-300">Active</span>
                      </span>
                      <span className="text-sm font-bold text-white">{stats.active}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter((prev) => (prev === "inactive" ? "all" : "inactive"))}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                        statusFilter === "inactive"
                          ? "bg-red-500/10 border-red-500/30"
                          : "border-[#292D35]/70 bg-[#14171C] hover:border-[#3A404A]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
                        <span className="text-[13px] font-medium text-neutral-300">Inactive</span>
                      </span>
                      <span className="text-sm font-bold text-white">{stats.blocked}</span>
                    </button>
                    <div className="flex items-center gap-3 pt-1 text-[11px] text-neutral-500">
                      <span className="inline-flex items-center gap-1">
                        <ImageIcon className="h-3.5 w-3.5" /> {stats.withImage} with image
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Tag className="h-3.5 w-3.5" /> {stats.tagged} tagged
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#292D35] bg-[#191B20] p-5 lg:col-span-3">
                <div className="mb-4">
                  <h3 className="text-sm font-bold text-white font-['Outfit',sans-serif]">Products by Category</h3>
                  <p className="mt-0.5 text-[12px] text-neutral-500">Top collections by dish count</p>
                </div>
                <div className="space-y-3">
                  {stats.topByCategory.map((row, index) => (
                    <div key={row.id || row.name} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-[13px]">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="w-4 text-[11px] font-bold text-neutral-500">{index + 1}.</span>
                          <span className="truncate font-semibold text-neutral-200">{row.name}</span>
                          {!row.isActive ? (
                            <span className="rounded-md bg-neutral-700/80 px-1.5 py-0.5 text-[10px] font-bold text-neutral-200">
                              Inactive
                            </span>
                          ) : null}
                        </div>
                        <span className="shrink-0 text-xs font-bold text-white">{row.count} items</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full border border-[#292D35]/60 bg-[#101216]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#FF5A1F] to-[#FF8A4C] transition-all duration-500"
                          style={{
                            width: `${Math.max(6, (row.count / stats.maxCategoryCount) * 100)}%`
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-sm">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products, SKU, branch..."
                className={`w-full rounded-xl border py-2.5 pl-10 pr-3 text-sm transition-colors focus:border-[#FF5A1F] focus:outline-none ${
                  isLight
                    ? "border-slate-200 bg-white text-slate-900 placeholder:text-slate-400"
                    : "border-[#292D35] bg-[#191B20] text-white placeholder:text-neutral-600"
                }`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: "all", label: "All" },
                { id: "active", label: "Active" },
                { id: "inactive", label: "Inactive" }
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStatusFilter(chip.id)}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold transition-all ${
                    statusFilter === chip.id
                      ? "border-[#FF5A1F] bg-[#FF5A1F] !text-white"
                      : isLight
                        ? "border-slate-200 bg-white text-slate-600 hover:text-slate-900"
                        : "border-[#292D35] bg-[#191B20] text-neutral-400 hover:text-white"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
              <div className="ml-1 inline-flex rounded-xl border border-[#292D35] bg-[#191B20] p-1">
                <button
                  type="button"
                  onClick={() => setViewMode("cards")}
                  title="Card view"
                  className={`cursor-pointer rounded-lg p-2 transition-colors ${viewMode === "cards" ? "bg-[#FF5A1F] !text-white" : "text-neutral-400 hover:text-white"}`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("rows")}
                  title="Row view"
                  className={`cursor-pointer rounded-lg p-2 transition-colors ${viewMode === "rows" ? "bg-[#FF5A1F] !text-white" : "text-neutral-400 hover:text-white"}`}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {categories.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-[11px] font-bold uppercase ${isLight ? "text-slate-500" : "text-neutral-500"}`}>
                Category
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                  selectedCategory === "all"
                    ? "bg-[#FF5A1F] !text-white"
                    : isLight
                      ? "bg-slate-100 text-slate-600 hover:text-slate-900"
                      : "bg-[#14171C] text-neutral-400 hover:text-white"
                }`}
              >
                All categories
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCategory(c.id)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    selectedCategory === c.id
                      ? "bg-[#FF5A1F] !text-white"
                      : isLight
                        ? "bg-slate-100 text-slate-600 hover:text-slate-900"
                        : "bg-[#14171C] text-neutral-400 hover:text-white"
                  }`}
                >
                  {c.name}
                </button>
              ))}
              <span
                className={`rounded-md border px-2.5 py-1 text-[10px] font-extrabold uppercase ${
                  isLight ? "border-slate-200 bg-white text-slate-600" : "border-[#292D35] bg-[#101216] text-neutral-400"
                }`}
              >
                {filteredProducts.length} shown
              </span>
            </div>
          ) : null}

          {loading ? (
            viewMode === "cards" ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <div key={n} className="space-y-3 rounded-2xl border border-[#292D35] bg-[#191B20] p-4">
                    <SkeletonPulse className="aspect-video w-full" />
                    <SkeletonPulse className="h-4 w-2/3" />
                    <SkeletonPulse className="h-8 w-full" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className={`rounded-2xl border p-3 sm:p-3.5 ${isLight ? "border-slate-200 bg-white" : "border-[#292D35] bg-[#191B20]"}`}
                  >
                    <SkeletonPulse className="h-16 w-full" />
                  </div>
                ))}
              </div>
            )
          ) : filteredProducts.length === 0 ? (
            <div className="space-y-4 rounded-2xl border border-dashed border-[var(--admin-border,#343943)] bg-[var(--admin-elevated,#14171C)] p-10 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_10%,transparent)] text-[var(--color-admin-accent,#FF5A1F)]">
                <Package className="h-6 w-6" />
              </div>
              <p className="mx-auto max-w-md text-sm text-[var(--admin-subtle,#A3A3A3)]">
                {products.length === 0
                  ? "No products yet. Add a category first, then create your first menu item."
                  : "No products match these filters."}
              </p>
              {products.length === 0 && (
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--color-admin-accent,#FF5A1F)] px-4 py-2.5 text-sm font-bold text-white transition-all hover:bg-[var(--color-admin-accent-hover,#E04810)]"
                >
                  <Plus className="h-4 w-4" />
                  Create product
                </button>
              )}
            </div>
          ) : viewMode === "cards" ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((product) => {
                const categoryObj = categories.find((c) => c.id === product.category);
                const active = isProductActive(product);
                const posted = formatProductDateTime(product.createdAt || product.updatedAt);
                const final = productFinalPrice(product);
                const list = productListPrice(product);
                const pct = discountPct(product);
                const cardSurface = active
                  ? isLight
                    ? "border-slate-200 bg-white hover:border-[#FF5A1F]/40"
                    : "border-[#292D35] bg-[#191B20] hover:border-[#FF5A1F]/40"
                  : isLight
                    ? "border-slate-200/80 bg-slate-50 opacity-80"
                    : "border-[#292D35]/50 bg-[#191B20] opacity-70";
                return (
                  <div
                    key={product.id}
                    className={`group flex flex-col justify-between rounded-2xl border p-4 transition-all ${cardSurface}`}
                  >
                    <div>
                      <div className="relative mb-3 aspect-video overflow-hidden rounded-xl bg-[#101216]">
                        {product.image ? (
                          <img
                            src={product.image}
                            alt={product.name}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-neutral-600">
                            <ImageIcon className="h-8 w-8" />
                          </div>
                        )}
                        <div className="absolute left-2 top-2">
                          {product.isFeatured ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[9px] font-black text-white shadow-sm">
                              <Star className="h-2.5 w-2.5" /> Featured
                            </span>
                          ) : null}
                        </div>
                        <div className="absolute right-2 top-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              active
                                ? "bg-emerald-500 !text-white"
                                : isLight
                                  ? "bg-slate-500 !text-white"
                                  : "bg-neutral-500 !text-white"
                            }`}
                          >
                            {active ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <h3
                          className={`truncate font-['Outfit',sans-serif] text-[15px] font-extrabold transition-colors group-hover:text-[#FF5A1F] ${
                            isLight ? "text-slate-900" : "text-white"
                          }`}
                        >
                          {product.name}
                        </h3>
                        <span className="shrink-0 rounded-md border border-[#292D35] bg-[#101216] px-2 py-0.5 text-[11px] font-bold text-neutral-200">
                          {formatPrice(final)}
                        </span>
                      </div>
                      {pct > 0 && list > final ? (
                        <p className="mt-0.5 text-[10px] font-bold text-[#FF5A1F]">
                          {pct}% off ·{" "}
                          <span className="text-neutral-500 line-through">{formatPrice(list)}</span>
                        </p>
                      ) : null}
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-neutral-400">
                        {product.description || "No description"}
                      </p>
                      {(product.sku || categoryObj?.name) && (
                        <p className="mt-1 text-[10px] text-neutral-500">
                          {product.sku ? <span className="font-mono">{product.sku}</span> : null}
                          {product.sku && categoryObj?.name ? " · " : null}
                          {categoryObj?.name || ""}
                        </p>
                      )}

                      <div className="mt-3">
                        <ProductTags product={product} limit={3} singleRow />
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-[#292D35] bg-[#14171C] px-2 py-1.5 text-neutral-200">
                          <CalendarDays className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                          <span className="truncate font-semibold">{posted.weekday || "—"}</span>
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-[#292D35] bg-[#14171C] px-2 py-1.5 text-neutral-200">
                          <CalendarDays className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                          <span className="truncate font-semibold">{posted.date}</span>
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-[#292D35] bg-[#14171C] px-2 py-1.5 text-neutral-300">
                          <Clock className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                          <span className="truncate font-semibold">{posted.time || "—"}</span>
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-[#292D35] bg-[#14171C] px-2 py-1.5 text-neutral-300">
                          <MapPin className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                          <span className="truncate font-semibold">{productBranchLabel(product) || "—"}</span>
                        </span>
                      </div>

                      <div className="mt-3 space-y-1.5">
                        <p className="text-[10px] font-black uppercase tracking-wide text-neutral-500">
                          Posted by
                        </p>
                        <ProductCreatorCard
                          product={product}
                          onOpen={() => setDetailProduct(product)}
                        />
                      </div>
                    </div>

                    <div className="mt-4 border-t border-[#292D35]/60 pt-3">
                      {renderProductActions(product)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredProducts.map((product) => {
                const categoryObj = categories.find((c) => c.id === product.category);
                const active = isProductActive(product);
                const posted = formatProductDateTime(product.createdAt || product.updatedAt);
                const final = productFinalPrice(product);
                const profile = product?.createdByProfile || {};
                const badge = creatorTypeBadge(product);
                const typeLabel =
                  profile.accountType ||
                  product?.createdByType ||
                  profile.staffType ||
                  badge.label ||
                  "User";
                const chipClass = isLight
                  ? "border-slate-200 bg-slate-50 text-slate-700"
                  : "border-[#292D35] bg-[#14171C] text-neutral-300";
                const dividerClass = isLight ? "border-slate-200" : "border-[#292D35]/70";
                const rowSurface = active
                  ? isLight
                    ? "border-slate-200 bg-white hover:border-[#FF5A1F]/35"
                    : "border-[#292D35] bg-[#191B20] hover:border-[#FF5A1F]/35"
                  : isLight
                    ? "border-slate-200 bg-slate-50 opacity-80"
                    : "border-[#292D35]/50 bg-[#191B20] opacity-70";

                return (
                  <div
                    key={product.id}
                    className={`rounded-2xl border p-3 sm:p-3.5 transition-all ${rowSurface}`}
                  >
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div
                          className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl sm:h-[4.5rem] sm:w-[4.5rem] ${
                            isLight ? "bg-slate-100" : "bg-[#101216]"
                          }`}
                        >
                          {product.image ? (
                            <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-neutral-500">
                              <ImageIcon className="h-5 w-5" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3
                              className={`truncate text-[15px] font-bold font-['Outfit',sans-serif] ${
                                isLight ? "text-slate-900" : "text-white"
                              }`}
                            >
                              {product.name}
                            </h3>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                active
                                  ? "bg-emerald-500/15 text-emerald-400"
                                  : isLight
                                    ? "bg-slate-200 text-slate-600"
                                    : "bg-neutral-700 text-neutral-300"
                              }`}
                            >
                              {active ? "Active" : "Inactive"}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                isLight
                                  ? "border-slate-200 bg-slate-100 text-slate-600"
                                  : "border-[#292D35] bg-[#101216] text-neutral-300"
                              }`}
                            >
                              {formatPrice(final)}
                            </span>
                          </div>
                          <p
                            className={`mt-1 line-clamp-1 text-xs ${
                              isLight ? "text-slate-500" : "text-neutral-500"
                            }`}
                          >
                            {product.description || "No description"}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-neutral-500">
                            {product.sku || "—"}
                            {categoryObj?.name ? ` · ${categoryObj.name}` : ""}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`shrink-0 border-t pt-3 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4 ${dividerClass}`}
                      >
                        <ProductTags product={product} limit={3} stacked />
                      </div>

                      <div
                        className={`shrink-0 border-t pt-3 md:min-w-[13.5rem] xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4 ${dividerClass}`}
                      >
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          <span className={`inline-flex min-w-0 items-center gap-1 rounded-lg border px-2 py-1.5 ${chipClass}`}>
                            <CalendarDays className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                            <span className="truncate font-semibold">{posted.weekday || "—"}</span>
                          </span>
                          <span className={`inline-flex min-w-0 items-center gap-1 rounded-lg border px-2 py-1.5 ${chipClass}`}>
                            <CalendarDays className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                            <span className="truncate font-semibold">{posted.date}</span>
                          </span>
                          <span className={`inline-flex min-w-0 items-center gap-1 rounded-lg border px-2 py-1.5 ${chipClass}`}>
                            <Clock className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                            <span className="truncate font-semibold">{posted.time || "—"}</span>
                          </span>
                          <span className={`inline-flex min-w-0 items-center gap-1 rounded-lg border px-2 py-1.5 ${chipClass}`}>
                            <MapPin className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                            <span className="truncate font-semibold">{productBranchLabel(product) || "—"}</span>
                          </span>
                        </div>
                      </div>

                      <div
                        className={`shrink-0 border-t pt-3 xl:w-[13.5rem] xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4 ${dividerClass}`}
                      >
                        <button
                          type="button"
                          onClick={() => setDetailProduct(product)}
                          className={`flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors hover:border-[#FF5A1F]/40 ${
                            isLight ? "border-slate-200 bg-slate-50" : "border-[#292D35] bg-[#14171C]"
                          }`}
                        >
                          <CreatorAvatar profile={profile} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-[11px] font-bold ${
                                isLight ? "text-slate-900" : "text-white"
                              }`}
                            >
                              {profile.name || product?.createdByName || "Unknown"}
                            </p>
                            <span
                              className={`mt-0.5 inline-flex rounded-md border px-1.5 py-0.5 text-[9px] font-black capitalize ${badge.className}`}
                            >
                              {typeLabel}
                            </span>
                          </div>
                        </button>
                      </div>

                      <div className={`border-t pt-3 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4 ${dividerClass}`}>
                        {renderProductActions(product, { layout: "row" })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {detailProduct && (
        <div
          className={`fixed inset-0 z-[70] flex items-end justify-center p-0 backdrop-blur-[2px] sm:items-center sm:p-4 ${
            isLight ? "bg-slate-900/40" : "bg-black/70"
          }`}
          onClick={() => setDetailProduct(null)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Details for ${detailProduct.name}`}
            onClick={(event) => event.stopPropagation()}
            className={`flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border shadow-2xl animate-in slide-in-from-bottom-4 sm:max-h-[90vh] sm:rounded-2xl sm:zoom-in-95 ${
              isLight
                ? "border-slate-200 bg-white"
                : "border-[#292D35] bg-[#191B20]"
            }`}
          >
            <div
              className={`flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 sm:px-5 ${
                isLight ? "border-slate-200" : "border-[#292D35]"
              }`}
            >
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5A1F]">
                  Product details
                </p>
                <p
                  className={`truncate text-sm font-bold ${
                    isLight ? "text-slate-900" : "text-white"
                  }`}
                >
                  {detailProduct.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition hover:border-[#FF5A1F]/40 hover:text-[#FF5A1F] ${
                  isLight
                    ? "border-slate-200 text-slate-500"
                    : "border-[#292D35] text-neutral-400"
                }`}
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 sm:py-5">
              {renderProductDetailBody(detailProduct)}
            </div>

            <div
              className={`flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-5 ${
                isLight
                  ? "border-slate-200 bg-white"
                  : "border-[#292D35] bg-[#191B20]"
              }`}
            >
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition ${
                  isLight
                    ? "border-slate-200 text-slate-600 hover:text-slate-900"
                    : "border-[#292D35] text-neutral-300 hover:text-white"
                }`}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const current = detailProduct;
                  setDetailProduct(null);
                  askConfirm("edit", current);
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-[#FF5A1F]/20 transition hover:bg-[#E04810]"
              >
                <Edit2 className="h-4 w-4" />
                Edit product
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmAction && (() => {
        const product = confirmAction.product;
        const type = confirmAction.type;
        const willActivate = !isProductActive(product);
        const nameClass = isLight ? "text-slate-900" : "text-white";
        const final = productFinalPrice(product);
        const meta =
          type === "delete"
            ? {
                title: "Delete product?",
                message: (
                  <>
                    Are you sure you want to delete{" "}
                    <span className={`font-bold ${nameClass}`}>{product.name}</span>?
                  </>
                ),
                icon: Trash2,
                iconWrap: isLight
                  ? "bg-red-50 text-red-500 border border-red-100"
                  : "bg-red-500/10 text-red-400 border border-red-500/20"
              }
            : type === "toggle"
              ? {
                  title: willActivate ? "Activate product?" : "Deactivate product?",
                  message: (
                    <>
                      Are you sure you want to mark{" "}
                      <span className={`font-bold ${nameClass}`}>{product.name}</span> as{" "}
                      {willActivate ? "Active" : "Inactive"}?
                    </>
                  ),
                  icon: Power,
                  iconWrap: willActivate
                    ? isLight
                      ? "bg-emerald-50 text-emerald-600 border border-emerald-100"
                      : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                    : isLight
                      ? "bg-[#FFF4ED] text-[#FF5A1F] border border-[#FF5A1F]/20"
                      : "bg-[#FF5A1F]/15 text-[#FF5A1F] border border-[#FF5A1F]/25"
                }
              : {
                  title: "Edit product?",
                  message: (
                    <>
                      Are you sure you want to edit{" "}
                      <span className={`font-bold ${nameClass}`}>{product.name}</span>?
                    </>
                  ),
                  icon: Edit2,
                  iconWrap: isLight
                    ? "bg-[#FFF4ED] text-[#FF5A1F] border border-[#FF5A1F]/20"
                    : "bg-[#FF5A1F]/15 text-[#FF5A1F] border border-[#FF5A1F]/25"
                };
        const Icon = meta.icon;
        const statusLabel = isProductActive(product) ? "Active" : "Inactive";
        return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div
              className={`w-full max-w-md rounded-3xl border p-6 sm:p-7 shadow-2xl animate-in zoom-in-95 ${
                isLight ? "border-slate-200 bg-white" : "border-[#292D35] bg-[#191B20]"
              }`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="product-confirm-title"
            >
              <div className="flex flex-col items-center text-center">
                <div className={`flex h-14 w-14 items-center justify-center rounded-2xl ${meta.iconWrap}`}>
                  <Icon className="h-6 w-6" />
                </div>
                <h3
                  id="product-confirm-title"
                  className={`mt-4 text-lg font-black font-['Outfit',sans-serif] sm:text-xl ${nameClass}`}
                >
                  {meta.title}
                </h3>
                <p
                  className={`mt-2 max-w-sm text-[14px] leading-relaxed ${
                    isLight ? "text-slate-600" : "text-neutral-300"
                  }`}
                >
                  {meta.message}
                </p>
              </div>

              <div
                className={`mt-5 flex items-center gap-3 rounded-2xl border p-3 ${
                  isLight ? "border-slate-200 bg-slate-50" : "border-[#292D35] bg-[#14171C]"
                }`}
              >
                <div
                  className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl ${
                    isLight ? "bg-slate-200" : "bg-[#101216]"
                  }`}
                >
                  {product?.image ? (
                    <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-neutral-500">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 text-left">
                  <p className={`truncate text-sm font-black ${nameClass}`}>{product?.name}</p>
                  <p
                    className={`mt-0.5 line-clamp-1 text-xs ${
                      isLight ? "text-slate-500" : "text-neutral-500"
                    }`}
                  >
                    {product?.description || product?.sku || "No description"}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isProductActive(product)
                          ? "bg-emerald-500/15 text-emerald-500"
                          : isLight
                            ? "bg-slate-200 text-slate-600"
                            : "bg-neutral-700 text-neutral-300"
                      }`}
                    >
                      {statusLabel}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        isLight
                          ? "border-slate-200 bg-white text-slate-600"
                          : "border-[#292D35] bg-[#191B20] text-neutral-400"
                      }`}
                    >
                      {formatPrice(final)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={confirmBusy || deleting}
                  onClick={closeConfirm}
                  className={`rounded-xl px-4 py-3 text-sm font-bold transition-all disabled:opacity-50 cursor-pointer ${
                    isLight
                      ? "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      : "border border-[#292D35] bg-[#14171C] text-neutral-300 hover:text-white"
                  }`}
                >
                  No
                </button>
                <button
                  type="button"
                  disabled={confirmBusy || deleting}
                  onClick={() => void handleConfirmYes()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-3 text-sm font-extrabold !text-white shadow-md shadow-[#FF5A1F]/25 transition-all hover:bg-[#E04810] disabled:opacity-50 cursor-pointer"
                >
                  {(confirmBusy || deleting) && <Loader2 className="h-4 w-4 animate-spin" />}
                  Yes
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export { ProductsPage };
