import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRestaurant } from '@/contexts/RestaurantContext';
import { useBranchScope } from '@/shared/lib/useBranchScope';
import { getFrontendDomainUrl } from '@/shared/lib/catalogApi';
import { getOwnerProfile } from '@/shared/lib/ownerProfile';
import { CatalogImageField } from '@/dashboard_components/Layout/CatalogImageField';
import {
  createRestaurantDeal,
  deleteRestaurantDeal,
  getRestaurantDeals,
  restaurantDealApiMessage,
  restaurantDealTagKey,
  restaurantDealTagLabel,
  RESTAURANT_DEAL_TAGS,
  updateRestaurantDeal
} from '@/shared/lib/restaurantDealsApi';
import {
  ArrowLeft,
  BadgePercent,
  Ban,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Edit2,
  Eye,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Percent,
  Plus,
  Power,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Wallet,
  X
} from "lucide-react";

const ALL_DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday"
];

const EDITOR_STEPS = [
  { id: 0, label: "Basics", hint: "Name, branch & photo" },
  { id: 1, label: "Pricing", hint: "Simple or size variants" },
  { id: 2, label: "Add-ons", hint: "Modifiers & extras" },
  { id: 3, label: "Availability", hint: "Days, hours & stock" },
  { id: 4, label: "Publish", hint: "Tags, flags & terms" }
];

const DISCOUNT_TYPES = [
  { value: "promo", label: "Promo" },
  { value: "seasonal", label: "Seasonal" },
  { value: "flash", label: "Flash" },
  { value: "festival", label: "Festival" },
  { value: "happy_hour", label: "Happy hour" },
  { value: "loyalty", label: "Loyalty" }
];

const INPUT =
  "mt-1.5 w-full rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)] px-3.5 py-2.5 text-sm text-[var(--admin-text,#fff)] placeholder:text-[var(--admin-faint,#737373)] transition-all focus:border-[var(--color-admin-accent,#FF5A1F)] focus:outline-none focus:ring-[3px] focus:ring-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_15%,transparent)]";

const SURFACE =
  "rounded-2xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#14171C)]";

function SectionHeader({ kicker, title, isLight }) {
  return (
    <div>
      <p
        className={`text-[11px] font-black uppercase tracking-wider ${
          isLight ? "text-slate-400" : "text-neutral-500"
        }`}
      >
        {kicker}
      </p>
      <h3 className={`mt-0.5 text-sm font-bold ${isLight ? "text-slate-900" : "text-white"}`}>
        {title}
      </h3>
    </div>
  );
}

function FormCard({ children, isLight, className = "" }) {
  return (
    <section
      className={`rounded-2xl border p-4 sm:p-5 ${
        isLight ? "border-slate-200 bg-white shadow-sm" : "border-[#292D35] bg-[#191B20]"
      } ${className}`}
    >
      {children}
    </section>
  );
}

function IconSectionHeader({ icon: Icon, title, subtitle, isLight }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF5A1F]/12 text-[#FF5A1F]">
        {Icon ? <Icon className="h-4 w-4" strokeWidth={2.25} /> : null}
      </span>
      <div className="min-w-0 pt-0.5">
        <h3 className={`text-[15px] font-bold leading-tight ${isLight ? "text-slate-900" : "text-white"}`}>
          {title}
        </h3>
        {subtitle ? (
          <p className={`mt-0.5 text-[11px] leading-snug ${isLight ? "text-slate-500" : "text-neutral-500"}`}>
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function normalizeDiscountType(value) {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (!raw) return "promo";
  if (DISCOUNT_TYPES.some((item) => item.value === raw)) return raw;
  return raw;
}

const emptyItem = () => ({
  name: "",
  description: "",
  quantity: "1",
  unit: "pc",
  maxQuantity: "1",
  image: "",
  productId: ""
});

const emptyVariant = () => ({
  name: "Regular",
  size: "Regular",
  portion: "2 persons",
  image: "",
  price: "",
  discount: "0",
  discountType: "promo",
  sku: "",
  isActive: true,
  items: []
});

const emptyAddon = () => ({
  name: "",
  price: "",
  image: "",
  unit: "pc",
  unitQuantity: "1",
  isActive: true,
  isRequired: false,
  maxQuantity: "2"
});

const emptyExtra = () => ({
  name: "",
  price: "",
  image: "",
  unit: "pc",
  unitQuantity: "1",
  isActive: true,
  isRequired: false,
  maxQuantity: "2"
});

const emptyForm = (branchName, displayOrder) => ({
  name: "",
  slug: "",
  sku: "",
  branchId: "",
  branchName,
  showAllBranches: false,
  shortDescription: "",
  description: "",
  image: "",
  tags: [],
  useVariants: false,
  price: "",
  discount: "0",
  discountType: "promo",
  items: [],
  variants: [],
  addons: [],
  extras: [],
  termsAndConditions: "",
  availabilityStatus: "available",
  availableDays: [...ALL_DAYS],
  availableFrom: "11:00",
  availableTo: "23:00",
  stockQuantity: "100",
  maxPerOrder: "2",
  calories: "",
  allergensText: "",
  preparationTime: "20",
  notes: "",
  isFeatured: false,
  isRecommended: false,
  isActive: true,
  startDate: "",
  endDate: "",
  displayOrder: String(displayOrder)
});

function slugifyDeal(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function dateInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function dateApiValue(value) {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function computeFinalPrice(listPrice, discountPct) {
  const list = Math.max(0, Number(listPrice) || 0);
  const discount = Math.min(100, Math.max(0, Number(discountPct) || 0));
  return Math.round(list * (1 - discount / 100) * 100) / 100;
}

function variantFinalPrice(variant) {
  return computeFinalPrice(variant?.price, variant?.discount);
}

function payloadDealItem(item) {
  const name = String(item?.name || "").trim();
  if (!name) return null;
  const productId = String(item?.productId || "").trim();
  return {
    name,
    description: String(item?.description || "").trim(),
    quantity: Math.max(1, Number(item?.quantity) || 1),
    unit: String(item?.unit || "pc").trim() || "pc",
    maxQuantity: Math.max(1, Number(item?.maxQuantity) || 1),
    image: String(item?.image || "").trim(),
    ...(productId ? { productId } : {})
  };
}

function payloadDealAddon(row) {
  const name = String(row?.name || "").trim();
  if (!name) return null;
  return {
    name,
    price: Number(row?.price) || 0,
    image: String(row?.image || "").trim(),
    unit: String(row?.unit || "pc").trim() || "pc",
    unitQuantity: Math.max(1, Number(row?.unitQuantity) || 1),
    isActive: row?.isActive !== false,
    isRequired: row?.isRequired === true,
    maxQuantity: Math.max(1, Number(row?.maxQuantity) || 1)
  };
}

function payloadDealExtra(row) {
  return payloadDealAddon(row);
}

function formItemFromApi(item) {
  return {
    name: item?.name || "",
    description: item?.description || "",
    quantity: String(item?.quantity ?? 1),
    unit: item?.unit || "pc",
    maxQuantity: String(item?.maxQuantity ?? 1),
    image: item?.image || "",
    productId: item?.productId || ""
  };
}

function formAddonFromApi(addon) {
  return {
    name: addon?.name || "",
    price: String(addon?.price ?? ""),
    image: addon?.image || "",
    unit: addon?.unit || "pc",
    unitQuantity: String(addon?.unitQuantity ?? 1),
    isActive: addon?.isActive !== false,
    isRequired: addon?.isRequired === true,
    maxQuantity: String(addon?.maxQuantity ?? 1)
  };
}

function formatShortDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function dealBranches(deal) {
  if (Array.isArray(deal.branchNames) && deal.branchNames.length) return deal.branchNames;
  if (typeof deal.branchName === "string" && deal.branchName.trim()) {
    return deal.branchName.split(",").map((part) => part.trim()).filter(Boolean);
  }
  return [];
}

function primaryDealVariant(deal) {
  const variants = Array.isArray(deal?.variants) ? deal.variants : [];
  return variants.find((variant) => variant.isActive !== false) || variants[0] || null;
}

function dealDiscountPct(deal) {
  const variant = primaryDealVariant(deal);
  if (Array.isArray(deal?.variants) && deal.variants.length) {
    if (typeof variant?.discountPercent === "number" && variant.discountPercent > 0) {
      return Math.round(variant.discountPercent);
    }
    if (typeof variant?.discount === "number" && variant.discount > 0) {
      return Math.round(variant.discount);
    }
  }
  if (typeof deal.discountPercent === "number" && deal.discountPercent > 0) {
    return Math.round(deal.discountPercent);
  }
  if (typeof deal.discount === "number" && deal.discount > 0) {
    return Math.round(deal.discount);
  }
  if (deal.originalPrice > 0 && deal.dealPrice >= 0) {
    return Math.round(((deal.originalPrice - deal.dealPrice) / deal.originalPrice) * 100);
  }
  return 0;
}

function dealListPrice(deal) {
  const variant = primaryDealVariant(deal);
  if (Array.isArray(deal?.variants) && deal.variants.length) {
    if (Number(variant?.price) > 0) return Number(variant.price);
  }
  if (Number(deal.price) > 0) return Number(deal.price);
  if (Number(deal.originalPrice) > 0) return Number(deal.originalPrice);
  return 0;
}

function dealSellPrice(deal) {
  const variant = primaryDealVariant(deal);
  if (Array.isArray(deal?.variants) && deal.variants.length) {
    if (Number(variant?.finalPrice) > 0) return Number(variant.finalPrice);
    if (Number(variant?.price) > 0) {
      return computeFinalPrice(variant.price, variant.discount ?? variant.discountPercent);
    }
  }
  if (Number(deal.dealPrice) > 0) return Number(deal.dealPrice);
  if (Number(deal.finalPrice) > 0) return Number(deal.finalPrice);
  if (Number(deal.price) > 0) {
    return computeFinalPrice(deal.price, deal.discount ?? deal.discountPercent);
  }
  return dealListPrice(deal);
}

function dealSavings(deal) {
  return Math.max(0, dealListPrice(deal) - dealSellPrice(deal));
}

function dealScheduleState(deal, now = Date.now()) {
  if (!deal.isActive) return "inactive";
  const start = deal.startDate ? new Date(deal.startDate).getTime() : 0;
  const end = deal.endDate ? new Date(deal.endDate).getTime() : Number.POSITIVE_INFINITY;
  if (Number.isFinite(start) && start > now) return "scheduled";
  if (Number.isFinite(end) && end < now) return "expired";
  return "live";
}

function buildDealSharedPayload(form, frontendDomainUrl) {
  const allergens = String(form.allergensText || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  const tags = Array.from(
    new Set((form.tags || []).map((tag) => restaurantDealTagKey(tag)).filter(Boolean))
  );
  if (form.isFeatured && !tags.includes("featured")) tags.push("featured");
  if (form.isRecommended && !tags.includes("recommended")) tags.push("recommended");

  const allBranches = form.showAllBranches === true;
  const resolvedBranchId = String(form.branchId || "").trim();
  const addons = (form.addons || []).map(payloadDealAddon).filter(Boolean);
  const extras = (form.extras || []).map(payloadDealExtra).filter(Boolean);

  return {
    frontendDomainUrl: String(frontendDomainUrl || "").trim(),
    showAllBranches: allBranches,
    ...(allBranches
      ? { branchId: "", branchName: "" }
      : { branchId: resolvedBranchId }),
    name: form.name.trim(),
    slug: form.slug.trim() || slugifyDeal(form.name),
    sku: form.sku.trim(),
    shortDescription: form.shortDescription.trim(),
    description: form.description.trim(),
    image: form.image.trim(),
    availabilityStatus: form.availabilityStatus || "available",
    availableFrom: form.availableFrom || "11:00",
    availableTo: form.availableTo || "23:00",
    availableDays: (form.availableDays || []).length ? [...form.availableDays] : [...ALL_DAYS],
    calories: Math.max(0, Number(form.calories) || 0),
    preparationTime: Math.max(0, Number(form.preparationTime) || 0),
    allergens,
    notes: form.notes.trim(),
    termsAndConditions: form.termsAndConditions.trim(),
    maxPerOrder: Math.max(1, Number(form.maxPerOrder) || 1),
    stockQuantity: Math.max(0, Number(form.stockQuantity) || 0),
    isFeatured: form.isFeatured === true,
    isRecommended: form.isRecommended === true,
    isActive: form.isActive !== false,
    sort: Math.max(1, Number(form.displayOrder) || 1),
    tags,
    startDate: dateApiValue(form.startDate),
    endDate: dateApiValue(form.endDate),
    addons,
    extras
  };
}

function buildSimpleDealPayload(form, frontendDomainUrl) {
  const items = (form.items || []).map(payloadDealItem).filter(Boolean);
  return {
    ...buildDealSharedPayload(form, frontendDomainUrl),
    price: Number(form.price) || 0,
    discount: Math.min(100, Math.max(0, Number(form.discount) || 0)),
    discountType: normalizeDiscountType(form.discountType),
    items
    // no variants key — converting variants → simple clears size options on update
  };
}

function buildVariantsDealPayload(form, frontendDomainUrl) {
  const variants = (form.variants || [])
    .map((variant) => {
      const items = (variant.items || []).map(payloadDealItem).filter(Boolean);
      if (!String(variant.name || variant.size || "").trim() || items.length === 0) return null;
      return {
        name: String(variant.name || variant.size || "").trim(),
        size: String(variant.size || variant.name || "").trim(),
        portion: String(variant.portion || "").trim(),
        image: String(variant.image || "").trim(),
        price: Number(variant.price) || 0,
        discount: Math.min(100, Math.max(0, Number(variant.discount) || 0)),
        discountType: normalizeDiscountType(variant.discountType),
        sku: String(variant.sku || "").trim(),
        isActive: variant.isActive !== false,
        items
      };
    })
    .filter(Boolean);

  return {
    ...buildDealSharedPayload(form, frontendDomainUrl),
    variants
    // no top-level price / discount / items — converting simple → variants clears them on update
  };
}

/**
 * Create/Update payload follows the Pricing toggle on the form:
 * - useVariants false → simple payload (price + items)
 * - useVariants true  → variants payload (variants[].price + items)
 */
function dealPayload(form, frontendDomainUrl) {
  if (form.useVariants === true) {
    return buildVariantsDealPayload(form, frontendDomainUrl);
  }
  return buildSimpleDealPayload(form, frontendDomainUrl);
}

function toForm(deal) {
  const branches = dealBranches(deal);
  const hasVariants = Array.isArray(deal.variants) && deal.variants.length > 0;
  return {
    name: deal.name || "",
    slug: deal.slug || "",
    sku: deal.sku || "",
    branchId: deal.branchId || deal.branches?.[0]?.id || "",
    branchName: branches[0] || deal.branchName || "",
    showAllBranches: Boolean(deal.showAllBranches),
    shortDescription: deal.shortDescription || "",
    description: deal.description || "",
    image: deal.image || "",
    tags: (deal.tagKeys || deal.tags || [])
      .map((tag) => restaurantDealTagKey(tag))
      .filter(Boolean),
    useVariants: hasVariants,
    price: String(deal.price ?? deal.originalPrice ?? ""),
    discount: String(deal.discount ?? deal.discountPercent ?? 0),
    discountType: normalizeDiscountType(deal.discountType || "promo"),
    items: hasVariants
      ? []
      : (deal.items || []).map(formItemFromApi),
    variants: hasVariants
      ? deal.variants.map((variant) => ({
          name: variant.name || variant.size || "Regular",
          size: variant.size || variant.name || "Regular",
          portion: variant.portion || "",
          image: variant.image || "",
          price: String(variant.price ?? ""),
          discount: String(variant.discount ?? variant.discountPercent ?? 0),
          discountType: normalizeDiscountType(variant.discountType || "promo"),
          sku: variant.sku || "",
          isActive: variant.isActive !== false,
          items: (variant.items || []).map(formItemFromApi)
        }))
      : [],
    addons: (deal.addons || []).map(formAddonFromApi),
    extras: (deal.extras || []).map(formAddonFromApi),
    termsAndConditions: deal.termsAndConditions || "",
    availabilityStatus: deal.availabilityStatus || "available",
    availableDays: deal.availableDays?.length ? [...deal.availableDays] : [...ALL_DAYS],
    availableFrom: deal.availableFrom || "11:00",
    availableTo: deal.availableTo || "23:00",
    stockQuantity: String(deal.stockQuantity ?? 100),
    maxPerOrder: String(deal.maxPerOrder ?? 2),
    calories: String(deal.calories || ""),
    allergensText: (deal.allergens || []).join(", "),
    preparationTime: String(deal.preparationTime || ""),
    notes: deal.notes || "",
    isFeatured: deal.isFeatured === true,
    isRecommended: deal.isRecommended === true,
    isActive: deal.isActive !== false,
    startDate: dateInputValue(deal.startDate),
    endDate: dateInputValue(deal.endDate),
    displayOrder: String(deal.sort ?? deal.displayOrder ?? 1)
  };
}

function payloadFromDeal(deal, frontendDomainUrl) {
  return dealPayload(toForm(deal), frontendDomainUrl);
}

function SkeletonPulse({ className = "" }) {
  return <div className={`animate-pulse rounded-xl bg-[var(--admin-hover,#1A1D24)] ${className}`} />;
}

function MetaChip({ label, value }) {
  return (
    <div className="min-w-0 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--admin-faint,#737373)]">
        {label}
      </p>
      <p
        className="mt-0.5 truncate text-xs font-bold text-[var(--admin-text,#fff)]"
        title={String(value ?? "—")}
      >
        {value ?? "—"}
      </p>
    </div>
  );
}

function FieldRow({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-[var(--admin-border,#292D35)] py-2 last:border-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <span className="shrink-0 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
        {label}
      </span>
      <div className="min-w-0 break-words text-sm text-[var(--admin-muted,#D4D4D4)] sm:text-right">
        {children}
      </div>
    </div>
  );
}

const DealsPage = () => {
  const { formatPrice, addToast, adminTheme, products = [] } = useRestaurant();
  const addToastRef = useRef(addToast);
  addToastRef.current = addToast;
  const { liveBranches, primaryBranchId, isAllBranches } = useBranchScope();
  const branchName =
    liveBranches.find((branch) => branch.id === primaryBranchId)?.city ||
    liveBranches.find((branch) => branch.id === primaryBranchId)?.shortName ||
    liveBranches.find((branch) => branch.id === primaryBranchId)?.name ||
    liveBranches[0]?.city ||
    liveBranches[0]?.shortName ||
    liveBranches[0]?.name ||
    "";

  const [deals, setDeals] = useState([]);
  const [apiMeta, setApiMeta] = useState({
    count: null,
    branch: null,
    message: "",
    success: false
  });
  const [domain, setDomain] = useState(getFrontendDomainUrl);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("cards");
  const [expandedId, setExpandedId] = useState("");
  const [detailDeal, setDetailDeal] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editorStep, setEditorStep] = useState(0);
  const [editingDeal, setEditingDeal] = useState(null);
  const [dealToDelete, setDealToDelete] = useState(null);
  const [form, setForm] = useState(() => emptyForm(branchName, 1));
  const [slugTouched, setSlugTouched] = useState(false);
  const editorTopRef = useRef(null);
  const isLight = adminTheme === "light";
  const isDark = !isLight;
  const pageText = isDark ? "text-white" : "text-[#111827]";
  const labelClass = isLight ? "text-slate-600" : "text-neutral-300";
  const mutedClass = isLight ? "text-slate-500" : "text-neutral-400";
  const faintClass = isLight ? "text-slate-400" : "text-neutral-500";

  const resolveBranchId = (name) => {
    const needle = String(name || "").trim().toLowerCase();
    if (!needle) return "";
    const match = liveBranches.find((branch) =>
      [branch.id, branch.name, branch.city, branch.shortName, branch.branchCode]
        .filter(Boolean)
        .some((value) => String(value).trim().toLowerCase() === needle)
    );
    return match?.id || "";
  };

  const scrollEditorTop = () => {
    requestAnimationFrame(() => {
      editorTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const closeEditor = () => {
    if (saving) return;
    setIsModalOpen(false);
    setEditingDeal(null);
    setEditorStep(0);
    setSlugTouched(false);
  };

  const updateVariantAt = (index, key, value) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, i) =>
        i === index ? { ...variant, [key]: value } : variant
      )
    }));
  };

  const updateVariantItemAt = (variantIndex, itemIndex, key, value) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, i) => {
        if (i !== variantIndex) return variant;
        return {
          ...variant,
          items: (variant.items || []).map((item, j) =>
            j === itemIndex ? { ...item, [key]: value } : item
          )
        };
      })
    }));
  };

  const updateAddonAt = (index, key, value) => {
    setForm((current) => ({
      ...current,
      addons: current.addons.map((addon, i) =>
        i === index ? { ...addon, [key]: value } : addon
      )
    }));
  };

  const updateExtraAt = (index, key, value) => {
    setForm((current) => ({
      ...current,
      extras: (current.extras || []).map((extra, i) =>
        i === index ? { ...extra, [key]: value } : extra
      )
    }));
  };

  const updateTopItemAt = (index, key, value) => {
    setForm((current) => ({
      ...current,
      items: (current.items || []).map((item, i) =>
        i === index ? { ...item, [key]: value } : item
      )
    }));
  };

  const setPricingMode = (withVariants) => {
    setForm((current) => {
      if (withVariants === Boolean(current.useVariants)) return current;

      // Simple → Variants: move top items/price into first variant, clear simple fields
      if (withVariants) {
        const seeded = emptyVariant();
        const existingItems = (current.items || [])
          .filter((item) => String(item.name || "").trim())
          .map((item) => ({ ...item }));
        seeded.items = existingItems;
        seeded.price = current.price || "";
        seeded.discount = current.discount || "0";
        seeded.discountType = normalizeDiscountType(current.discountType);
        const keptVariants =
          Array.isArray(current.variants) && current.variants.length > 0
            ? current.variants.map((row) => ({
                ...row,
                items: (row.items || []).map((item) => ({ ...item }))
              }))
            : [seeded];
        return {
          ...current,
          useVariants: true,
          variants: keptVariants,
          items: [],
          price: "",
          discount: "0",
          discountType: "promo"
        };
      }

      // Variants → Simple: take first variant price/items, clear variants array
      const first = current.variants?.[0];
      const migratedItems =
        Array.isArray(current.items) && current.items.some((item) => String(item.name || "").trim())
          ? current.items.map((item) => ({ ...item }))
          : (first?.items || []).map((item) => ({ ...item }));
      return {
        ...current,
        useVariants: false,
        price: String(first?.price ?? current.price ?? ""),
        discount: String(first?.discount ?? current.discount ?? "0"),
        discountType: normalizeDiscountType(first?.discountType || current.discountType || "promo"),
        items: migratedItems,
        variants: []
      };
    });
  };

  const loadDeals = useCallback(async (frontendDomainUrl) => {
    setLoading(true);
    const result = await getRestaurantDeals(frontendDomainUrl);
    setLoading(false);
    if (!result.ok) {
      setDeals([]);
      setApiMeta({ count: 0, branch: null, message: "", success: false });
      addToastRef.current(
        "Load Failed",
        restaurantDealApiMessage(result.data, "Deals could not be loaded."),
        "error"
      );
      return;
    }
    const sorted = result.deals.sort((first, second) => first.displayOrder - second.displayOrder);
    setDeals(sorted);
    const branchMeta = result.branch;
    const branchLabel =
      typeof branchMeta === "string"
        ? branchMeta
        : branchMeta && typeof branchMeta === "object"
          ? String(branchMeta.name || branchMeta.branchName || branchMeta.branchCode || branchMeta.slug || branchMeta.id || "").trim() ||
            null
          : null;
    setApiMeta({
      count: typeof result.count === "number" ? result.count : sorted.length,
      branch: branchLabel,
      message: result.message || "Deals fetched successfully",
      success: result.success !== false
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let resolvedDomain = getFrontendDomainUrl();
      const profileResult = await getOwnerProfile();
      if (profileResult.ok && profileResult.data && typeof profileResult.data === "object") {
        const raw = profileResult.data;
        for (const candidate of [raw.profile, raw.data, raw.owner, raw]) {
          if (!candidate || typeof candidate !== "object") continue;
          const profileDomain = candidate.frontendDomainUrl;
          if (typeof profileDomain === "string" && profileDomain.trim()) {
            resolvedDomain = profileDomain.trim().replace(/\/$/, "");
            break;
          }
        }
      }
      if (cancelled) return;
      setDomain(resolvedDomain);
      await loadDeals(resolvedDomain);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDeals]);

  const openCreateModal = () => {
    setEditingDeal(null);
    const defaultBranchName =
      !isAllBranches && branchName
        ? branchName
        : liveBranches[0]?.name || liveBranches[0]?.city || "";
    setForm({
      ...emptyForm(defaultBranchName, deals.length + 1),
      branchId: resolveBranchId(defaultBranchName) || primaryBranchId || liveBranches[0]?.id || ""
    });
    setSlugTouched(false);
    setEditorStep(0);
    setIsModalOpen(true);
    scrollEditorTop();
  };

  const openEditModal = (deal) => {
    setEditingDeal(deal);
    const next = toForm(deal);
    if (!next.branchId && next.branchName) {
      next.branchId = resolveBranchId(next.branchName);
    }
    setForm(next);
    setSlugTouched(Boolean(deal.slug));
    setDetailDeal(null);
    setEditorStep(0);
    setIsModalOpen(true);
    scrollEditorTop();
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.image.trim()) {
      setEditorStep(0);
      addToast("Required Fields", "Enter the deal name and upload an image.", "error");
      return;
    }
    if (!form.shortDescription.trim()) {
      setEditorStep(0);
      addToast("Required Fields", "Short description is required.", "error");
      return;
    }
    const resolvedBranchId = form.showAllBranches
      ? ""
      : String(form.branchId || resolveBranchId(form.branchName) || "").trim();
    if (!form.showAllBranches && !resolvedBranchId) {
      setEditorStep(0);
      addToast("Branch Required", "Select a branch, or choose All Branches.", "error");
      return;
    }
    if (form.useVariants) {
      const validVariants = (form.variants || []).filter(
        (variant) =>
          String(variant.name || variant.size || "").trim() &&
          String(variant.price ?? "").trim() !== "" &&
          Number(variant.price) >= 0 &&
          (variant.items || []).some((item) => String(item.name || "").trim())
      );
      if (validVariants.length === 0) {
        setEditorStep(1);
        addToast(
          "Variants Required",
          "Add at least one size variant with price and combo items.",
          "error"
        );
        return;
      }
    } else {
      const validItems = (form.items || []).filter((item) => String(item.name || "").trim());
      if (!String(form.price || "").trim() || Number(form.price) < 0) {
        setEditorStep(1);
        addToast("Validation Error", "Deal list price is required.", "error");
        return;
      }
      if (validItems.length === 0) {
        setEditorStep(1);
        addToast("Items Required", "Add at least one combo item for this deal.", "error");
        return;
      }
    }
    if ((form.availableDays || []).length === 0) {
      setEditorStep(3);
      addToast("Availability", "Select at least one available day.", "error");
      return;
    }
    setSaving(true);
    // Payload mode = current Pricing toggle (simple ↔ variants), not the original deal shape
    const payload = dealPayload(
      {
        ...form,
        useVariants: form.useVariants === true,
        branchId: resolvedBranchId,
        branchName: form.showAllBranches ? "" : form.branchName,
        // Keep only the active mode's pricing data in the snapshot we serialize
        ...(form.useVariants
          ? { price: "", discount: "0", items: [], variants: form.variants || [] }
          : { variants: [], items: form.items || [], price: form.price, discount: form.discount })
      },
      domain
    );
    const result = editingDeal
      ? await updateRestaurantDeal(editingDeal.id, domain, payload)
      : await createRestaurantDeal(domain, payload);
    setSaving(false);
    if (!result.ok) {
      addToast("Save Failed", restaurantDealApiMessage(result.data, "Deal could not be saved."), "error");
      return;
    }
    closeEditor();
    addToast(
      editingDeal ? "Deal Updated" : "Deal Added",
      `${payload.name} ${editingDeal ? "updated" : "created"} successfully.`,
      "success"
    );
    await loadDeals(domain);
  };

  const previewVariant = form.variants?.[0] || emptyVariant();
  const previewOriginal = form.useVariants
    ? Number(previewVariant.price) || 0
    : Number(form.price) || 0;
  const previewDiscountPct = form.useVariants
    ? Math.min(100, Math.max(0, Number(previewVariant.discount) || 0))
    : Math.min(100, Math.max(0, Number(form.discount) || 0));
  const previewDeal = computeFinalPrice(previewOriginal, previewDiscountPct);
  const previewTagLabel = form.tags[0]
    ? RESTAURANT_DEAL_TAGS.find((tag) => tag.value === form.tags[0])?.label || form.tags[0]
    : form.isFeatured
      ? "Featured"
      : "";
  const previewBranchLabel = form.showAllBranches
    ? "All Branches"
    : form.branchName || "Select branch";
  const previewItemCount = form.useVariants
    ? (form.variants || []).reduce((sum, variant) => sum + (variant.items || []).length, 0)
    : (form.items || []).length;

  const handleToggleActive = async (deal) => {
    if (togglingId) return;
    setTogglingId(deal.id);
    const formSnap = toForm(deal);
    if (!formSnap.showAllBranches && !formSnap.branchId && formSnap.branchName) {
      formSnap.branchId = resolveBranchId(formSnap.branchName);
    }
    const payload = dealPayload(formSnap, domain);
    const result = await updateRestaurantDeal(deal.id, domain, {
      ...payload,
      isActive: !deal.isActive
    });
    setTogglingId("");
    if (!result.ok) {
      addToast("Update Failed", restaurantDealApiMessage(result.data, "Deal status could not be updated."), "error");
      return;
    }
    await loadDeals(domain);
  };

  const handleDelete = async () => {
    if (!dealToDelete || deleting) return;
    setDeleting(true);
    const result = await deleteRestaurantDeal(dealToDelete.id, domain);
    setDeleting(false);
    if (!result.ok) {
      addToast("Delete Failed", restaurantDealApiMessage(result.data, "Deal could not be deleted."), "error");
      return;
    }
    addToast("Deal Deleted", `${dealToDelete.name} was deleted.`, "success");
    setDealToDelete(null);
    if (detailDeal?.id === dealToDelete.id) setDetailDeal(null);
    await loadDeals(domain);
  };

  const stats = useMemo(() => {
    const now = Date.now();
    let active = 0;
    let inactive = 0;
    let live = 0;
    let scheduled = 0;
    let expired = 0;
    let savings = 0;
    let allBranches = 0;
    for (const deal of deals) {
      if (deal.isActive) active += 1;
      else inactive += 1;
      const state = dealScheduleState(deal, now);
      if (state === "live") live += 1;
      if (state === "scheduled") scheduled += 1;
      if (state === "expired") expired += 1;
      savings += dealSavings(deal);
      if (deal.showAllBranches) allBranches += 1;
    }
    const activePct = deals.length ? Math.round((active / deals.length) * 100) : 0;
    const avgDiscount = deals.length
      ? Math.round(deals.reduce((sum, deal) => sum + dealDiscountPct(deal), 0) / deals.length)
      : 0;
    return {
      total: deals.length,
      active,
      inactive,
      live,
      scheduled,
      expired,
      savings,
      allBranches,
      activePct,
      avgDiscount
    };
  }, [deals]);

  const discountBars = useMemo(() => {
    const rows = [...deals]
      .map((deal) => ({
        label: deal.name || "Deal",
        value: dealDiscountPct(deal),
        savings: dealSavings(deal)
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
    const max = Math.max(...rows.map((row) => row.value), 1);
    return { rows, max };
  }, [deals]);

  const scheduleBars = useMemo(() => {
    const rows = [
      { label: "Live", value: stats.live, color: "from-emerald-700 via-emerald-500 to-emerald-300" },
      { label: "Scheduled", value: stats.scheduled, color: "from-sky-700 via-sky-500 to-sky-300" },
      { label: "Expired", value: stats.expired, color: "from-amber-700 via-amber-500 to-amber-300" },
      { label: "Inactive", value: stats.inactive, color: "from-red-700 via-red-500 to-red-300" }
    ];
    const max = Math.max(...rows.map((row) => row.value), 1);
    return { rows, max };
  }, [stats]);

  const donutStyle = useMemo(() => {
    const total = Math.max(stats.total, 1);
    let cursor = 0;
    const segment = (value, color) => {
      const deg = (value / total) * 360;
      const start = cursor;
      cursor += deg;
      return `${color} ${start}deg ${cursor}deg`;
    };
    if (stats.total === 0) {
      return { background: "conic-gradient(var(--admin-border,#2A2F38) 0deg 360deg)" };
    }
    return {
      background: `conic-gradient(${[
        segment(stats.active, "#34d399"),
        segment(stats.inactive, "#f87171")
      ].join(", ")})`
    };
  }, [stats]);

  const visibleDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    return deals.filter((deal) => {
      const branches = dealBranches(deal);
      const haystack = [
        deal.name,
        deal.shortDescription,
        deal.slug,
        deal.id,
        deal.merchantId,
        deal.businessId,
        ...branches,
        ...(deal.tags || []).map((tag) => restaurantDealTagLabel(tag))
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const matchesSearch = !q || haystack.includes(q);
      const matchesBranch =
        isAllBranches ||
        deal.showAllBranches ||
        branches.some(
          (name) => name.toLowerCase() === branchName.toLowerCase()
        ) ||
        (typeof deal.branchName === "string" &&
          deal.branchName.toLowerCase() === branchName.toLowerCase());
      if (!matchesSearch || !matchesBranch) return false;
      if (statusFilter === "active") return deal.isActive;
      if (statusFilter === "inactive") return !deal.isActive;
      if (statusFilter === "live") return dealScheduleState(deal, now) === "live";
      if (statusFilter === "scheduled") return dealScheduleState(deal, now) === "scheduled";
      if (statusFilter === "expired") return dealScheduleState(deal, now) === "expired";
      return true;
    });
  }, [deals, searchQuery, statusFilter, isAllBranches, branchName]);

  const renderDealDetailBody = (deal) => {
    const branches = dealBranches(deal);
    const schedule = dealScheduleState(deal);
    const variants = Array.isArray(deal.variants) && deal.variants.length ? deal.variants : [];
    const addons = Array.isArray(deal.addons) ? deal.addons : [];
    const extras = Array.isArray(deal.extras) ? deal.extras : [];
    const topItems = Array.isArray(deal.items) ? deal.items : [];
    return (
      <div className="space-y-4">
        <div className="grid gap-x-6 sm:grid-cols-2">
          <FieldRow label="Deal ID">{deal.id || "—"}</FieldRow>
          <FieldRow label="Merchant ID">{deal.merchantId || "—"}</FieldRow>
          <FieldRow label="Business ID">{deal.businessId || "—"}</FieldRow>
          <FieldRow label="Branch ID">{deal.branchId ?? "null"}</FieldRow>
          <FieldRow label="Slug">{deal.slug || "—"}</FieldRow>
          <FieldRow label="Sort / Order">
            sort {deal.sort ?? "—"} · display {deal.displayOrder ?? "—"}
          </FieldRow>
          <FieldRow label="Active">{deal.isActive ? "true" : "false"}</FieldRow>
          <FieldRow label="Schedule">{schedule}</FieldRow>
          <FieldRow label="Show all branches">{deal.showAllBranches ? "true" : "false"}</FieldRow>
          <FieldRow label="Branches">
            {deal.showAllBranches
              ? branches.length
                ? `All · ${branches.join(", ")}`
                : "All branches"
              : branches.join(", ") || "—"}
          </FieldRow>
          <FieldRow label="Created by">
            {deal.createdBy || "—"}
            {deal.createdByType ? ` (${deal.createdByType})` : ""}
          </FieldRow>
          <FieldRow label="Created">{formatShortDate(deal.createdAt)}</FieldRow>
          <FieldRow label="Updated">{formatShortDate(deal.updatedAt)}</FieldRow>
          <FieldRow label="Start">{formatShortDate(deal.startDate)}</FieldRow>
          <FieldRow label="End">{formatShortDate(deal.endDate)}</FieldRow>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Short description
          </p>
          <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">
            {deal.shortDescription || "—"}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MetaChip label="List price" value={formatPrice(dealListPrice(deal))} />
          <MetaChip label="Deal price" value={formatPrice(dealSellPrice(deal))} />
          <MetaChip label="You save" value={formatPrice(dealSavings(deal))} />
          <MetaChip
            label="Discount"
            value={deal.discountLabel || `${dealDiscountPct(deal)}% OFF`}
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MetaChip label="Variants" value={variants.length || "—"} />
          <MetaChip label="Addons" value={addons.length || "—"} />
          <MetaChip label="Stock" value={deal.stockQuantity ?? "—"} />
          <MetaChip label="Max / order" value={deal.maxPerOrder ?? "—"} />
          <MetaChip label="Calories" value={deal.calories ? String(deal.calories) : "—"} />
          <MetaChip
            label="Prep (mins)"
            value={deal.preparationTime ? String(deal.preparationTime) : "—"}
          />
          <MetaChip
            label="Status"
            value={deal.availabilityStatus || "—"}
          />
          <MetaChip
            label="Hours"
            value={
              deal.availableFrom && deal.availableTo
                ? `${deal.availableFrom} – ${deal.availableTo}`
                : "—"
            }
          />
        </div>

        {(deal.availableDays || []).length > 0 ? (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Available days
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(deal.availableDays || []).map((day) => (
                <span
                  key={day}
                  className="rounded-lg border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-2 py-1 text-[11px] font-bold capitalize text-[var(--admin-muted,#D4D4D4)]"
                >
                  {day}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {(deal.allergens || []).length > 0 ? (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Allergens
            </p>
            <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">
              {(deal.allergens || []).join(", ")}
            </p>
          </div>
        ) : null}

        {deal.notes ? (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Notes
            </p>
            <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">{deal.notes}</p>
          </div>
        ) : null}

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Tags
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(deal.tags || []).length === 0 ? (
              <span className="text-xs text-[var(--admin-faint,#737373)]">None</span>
            ) : (
              (deal.tags || []).map((tag) => {
                const key = restaurantDealTagKey(tag) || restaurantDealTagLabel(tag);
                return (
                  <span
                    key={key}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-2 py-1 text-[11px] font-bold text-[var(--admin-muted,#D4D4D4)]"
                  >
                    <Tag className="h-3 w-3 text-[var(--color-admin-accent,#FF5A1F)]" />
                    {typeof tag === "object" && tag.emoji ? `${tag.emoji} ` : ""}
                    {restaurantDealTagLabel(tag)}
                    {typeof tag === "object" && tag.isActive === false ? " · off" : ""}
                  </span>
                );
              })
            )}
          </div>
        </div>

        {variants.length === 0 ? (
          <div className={`${SURFACE} p-3`}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Simple pricing
            </p>
            <p className="text-sm font-bold text-emerald-400">
              {formatPrice(dealSellPrice(deal))}
              {dealListPrice(deal) > dealSellPrice(deal) ? (
                <span className="ml-1.5 font-normal text-[var(--admin-faint,#737373)] line-through">
                  {formatPrice(dealListPrice(deal))}
                </span>
              ) : null}
              {deal.discountType ? (
                <span className="ml-1.5 text-[10px] text-[var(--admin-subtle,#A3A3A3)]">
                  · {deal.discountType}
                </span>
              ) : null}
            </p>
            <ul className="mt-2 space-y-1 border-t border-[var(--admin-border,#292D35)] pt-2">
              {topItems.length === 0 ? (
                <li className="text-[10px] text-[var(--admin-faint,#737373)]">No items</li>
              ) : (
                topItems.map((item, itemIndex) => (
                  <li
                    key={`top-${item.name}-${itemIndex}`}
                    className="text-[11px] text-[var(--admin-muted,#D4D4D4)]"
                  >
                    {item.quantity ?? 1} {item.unit || "pc"} × {item.name}
                    {item.description ? ` — ${item.description}` : ""}
                  </li>
                ))
              )}
            </ul>
          </div>
        ) : null}

        <div className={`${SURFACE} p-3`}>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Variants ({variants.length})
          </p>
          {variants.length === 0 ? (
            <p className="text-xs text-[var(--admin-faint,#737373)]">None (simple deal)</p>
          ) : (
            <ul className="space-y-3">
              {variants.map((variant, index) => {
                const list = Number(variant.price) || 0;
                const sell = variantFinalPrice(variant);
                const discount =
                  variant.discount ?? variant.discountPercent ?? dealDiscountPct(deal);
                return (
                  <li
                    key={`${variant.sku || variant.name}-${index}`}
                    className="rounded-lg border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[var(--admin-text,#fff)]">
                          {variant.name || variant.size || `Variant ${index + 1}`}
                          {variant.portion ? ` · ${variant.portion}` : ""}
                        </p>
                        <p className="text-[10px] text-[var(--admin-faint,#737373)]">
                          {variant.size && variant.size !== variant.name ? `Size: ${variant.size}` : ""}
                          {variant.sku ? ` · SKU: ${variant.sku}` : ""}
                          {variant.discountType ? ` · ${variant.discountType}` : ""}
                          {variant.isActive === false ? " · inactive" : ""}
                        </p>
                      </div>
                      <p className="text-xs font-bold text-emerald-400">
                        {formatPrice(sell)}
                        {list > sell ? (
                          <span className="ml-1.5 font-normal text-[var(--admin-faint,#737373)] line-through">
                            {formatPrice(list)}
                          </span>
                        ) : null}
                        {Number(discount) > 0 ? (
                          <span className="ml-1.5 text-[10px] text-[var(--admin-subtle,#A3A3A3)]">
                            {Math.round(Number(discount))}% off
                          </span>
                        ) : null}
                      </p>
                    </div>
                    {(variant.items || []).length > 0 ? (
                      <ul className="mt-2 space-y-1 border-t border-[var(--admin-border,#292D35)] pt-2">
                        {(variant.items || []).map((item, itemIndex) => (
                          <li
                            key={`${item.name}-${itemIndex}`}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--admin-muted,#D4D4D4)]"
                          >
                            <span>
                              {item.quantity ?? 1} {item.unit || "pc"} × {item.name}
                              {item.maxQuantity ? ` · max ${item.maxQuantity}` : ""}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-[10px] text-[var(--admin-faint,#737373)]">No items</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className={`${SURFACE} p-3`}>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Addons ({addons.length})
          </p>
          {addons.length === 0 ? (
            <p className="text-xs text-[var(--admin-faint,#737373)]">None</p>
          ) : (
            <ul className="space-y-2">
              {addons.map((addon, index) => (
                <li
                  key={`${addon.name}-${index}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] px-3 py-2 text-xs text-[var(--admin-muted,#D4D4D4)]"
                >
                  <span className="font-bold text-[var(--admin-text,#fff)]">{addon.name}</span>
                  <span className="text-[10px] text-[var(--admin-faint,#737373)]">
                    {formatPrice(addon.price || 0)}
                    {addon.unit ? ` · ${addon.unitQuantity ?? 1} ${addon.unit}` : ""}
                    {addon.isRequired ? " · required" : ""}
                    {addon.isActive === false ? " · off" : ""}
                    {addon.maxQuantity ? ` · max ${addon.maxQuantity}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`${SURFACE} p-3`}>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Extras ({extras.length})
          </p>
          {extras.length === 0 ? (
            <p className="text-xs text-[var(--admin-faint,#737373)]">None</p>
          ) : (
            <ul className="space-y-2">
              {extras.map((extra, index) => (
                <li
                  key={`${extra.name}-${index}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] px-3 py-2 text-xs text-[var(--admin-muted,#D4D4D4)]"
                >
                  <span className="font-bold text-[var(--admin-text,#fff)]">{extra.name}</span>
                  <span className="text-[10px] text-[var(--admin-faint,#737373)]">
                    {formatPrice(extra.price || 0)}
                    {extra.unit ? ` · ${extra.unitQuantity ?? 1} ${extra.unit}` : ""}
                    {extra.maxQuantity ? ` · max ${extra.maxQuantity}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={`${SURFACE} p-3`}>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Terms & conditions
          </p>
          <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">
            {deal.termsAndConditions || "—"}
          </p>
        </div>

        {deal.image ? (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Image URL
            </p>
            <p className="break-all text-[11px] text-[var(--admin-subtle,#A3A3A3)]">{deal.image}</p>
          </div>
        ) : null}
      </div>
    );
  };

  const scheduleBadge = (deal) => {
    const state = dealScheduleState(deal);
    const styles = {
      live: "bg-emerald-500/90 text-white",
      scheduled: "bg-sky-500/90 text-white",
      expired: "bg-amber-500/90 text-white",
      inactive: "bg-neutral-700 text-neutral-200"
    };
    return (
      <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${styles[state]}`}>
        {state}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full max-w-lg space-y-3">
            <div className="flex items-center gap-2.5">
              <SkeletonPulse className="h-10 w-10 rounded-xl" />
              <SkeletonPulse className="h-7 w-56" />
            </div>
            <SkeletonPulse className="h-4 w-full max-w-md" />
          </div>
          <SkeletonPulse className="h-11 w-40 rounded-xl" />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className={`${SURFACE} space-y-3 p-4`}>
              <SkeletonPulse className="h-3 w-20" />
              <SkeletonPulse className="h-8 w-12" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={editorTopRef}
      className="mx-auto max-w-[1500px] space-y-6 p-4 font-['Plus_Jakarta_Sans',sans-serif] sm:p-6 lg:p-8"
      data-admin-theme-context={adminTheme || "dark"}
    >
      {isModalOpen ? (
        <div className="animate-in fade-in space-y-5 duration-200">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={closeEditor}
                disabled={saving}
                title="Back to deals"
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
                    {editingDeal ? "Edit Combo Deal" : "New Combo Deal"}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FF5A1F]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FF5A1F]">
                    <Sparkles className="h-3 w-3" />
                    Step {editorStep + 1}/{EDITOR_STEPS.length}
                  </span>
                </div>
                <p className={`mt-1 max-w-xl text-xs sm:text-sm ${mutedClass}`}>
                  {EDITOR_STEPS[editorStep]?.hint}. Preview updates live on the right.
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
              {editorStep < EDITOR_STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setEditorStep((step) => Math.min(EDITOR_STEPS.length - 1, step + 1))}
                  disabled={saving}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold !text-white shadow-md shadow-[#FF5A1F]/20 transition-all hover:bg-[#E04810] hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60"
                >
                  Continue
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  form="deal-editor-form"
                  disabled={saving}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold !text-white shadow-md shadow-[#FF5A1F]/20 transition-all hover:bg-[#E04810] hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  {editingDeal ? "Save Changes" : "Publish Deal"}
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {EDITOR_STEPS.map((step, index) => {
              const done = editorStep > step.id;
              const active = editorStep === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    if (index <= editorStep) setEditorStep(step.id);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition-all ${
                    active
                      ? "bg-[#FF5A1F] text-white"
                      : done
                        ? isLight
                          ? "bg-orange-50 text-[#FF5A1F]"
                          : "bg-[#FF5A1F]/15 text-[#FF5A1F]"
                        : isLight
                          ? "bg-slate-100 text-slate-400"
                          : "bg-[#14171C] text-neutral-500"
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] ${
                      active ? "bg-white/25" : done ? "bg-[#FF5A1F]/20" : isLight ? "bg-white" : "bg-[#0F1217]"
                    }`}
                  >
                    {done && !active ? <Check className="h-2.5 w-2.5" /> : index + 1}
                  </span>
                  {step.label}
                </button>
              );
            })}
          </div>

          <div className="grid gap-5 lg:grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
            <form
              id="deal-editor-form"
              onSubmit={(event) => void handleSave(event)}
              className={`space-y-5 rounded-2xl border p-4 sm:p-5 lg:p-6 ${
                isLight ? "border-slate-200 bg-white shadow-sm" : "border-[#292D35] bg-[#191B20]"
              }`}
            >
              {editorStep === 0 && (
                <div className="animate-in fade-in space-y-4 duration-200">
                  <IconSectionHeader
                    icon={BadgePercent}
                    title="Basic Information"
                    subtitle="Name, SKU, branch assignment and media"
                    isLight={isLight}
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className={`text-xs font-bold sm:col-span-2 ${labelClass}`}>
                      Deal Name *
                      <input
                        required
                        value={form.name}
                        onChange={(event) => {
                          const name = event.target.value;
                          setForm((current) => ({
                            ...current,
                            name,
                            slug: slugTouched ? current.slug : slugifyDeal(name)
                          }));
                        }}
                        placeholder="e.g. Family Burger Deal"
                        className={INPUT}
                      />
                    </label>

                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Slug
                      <input
                        value={form.slug}
                        onChange={(event) => {
                          setSlugTouched(true);
                          setForm({ ...form, slug: event.target.value });
                        }}
                        placeholder="family-burger-deal"
                        className={INPUT}
                      />
                    </label>

                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      SKU
                      <input
                        value={form.sku}
                        onChange={(event) => setForm({ ...form, sku: event.target.value })}
                        placeholder="DEAL-001"
                        className={INPUT}
                      />
                    </label>

                    <div className="space-y-2 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)]/80 p-3.5 sm:col-span-2">
                      <p className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">Branch *</p>
                      <label className="flex cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={form.showAllBranches === true}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            const fallback = liveBranches[0];
                            const fallbackLabel =
                              fallback?.city || fallback?.shortName || fallback?.name || "";
                            setForm({
                              ...form,
                              showAllBranches: checked,
                              branchId: checked ? "" : form.branchId || fallback?.id || "",
                              branchName: checked
                                ? ""
                                : form.branchName || branchName || fallbackLabel
                            });
                          }}
                          className="rounded border-[var(--admin-border,#292D35)] text-[var(--color-admin-accent,#FF5A1F)]"
                        />
                        <span className="text-[12px] font-semibold text-[var(--admin-muted,#D4D4D4)]">
                          Show this deal in all branches
                        </span>
                      </label>
                      <select
                        disabled={form.showAllBranches === true}
                        value={form.showAllBranches ? "" : form.branchId || ""}
                        onChange={(event) => {
                          const branch = liveBranches.find((row) => row.id === event.target.value);
                          if (!branch) return;
                          const label = branch.city || branch.shortName || branch.name;
                          setForm({
                            ...form,
                            showAllBranches: false,
                            branchId: branch.id,
                            branchName: label
                          });
                        }}
                        className={`${INPUT} disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        <option value="">Select branch…</option>
                        {liveBranches.map((branch) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                            {branch.branchCode || branch.shortName
                              ? ` (${branch.branchCode || branch.shortName})`
                              : ""}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-[var(--admin-faint,#737373)]">
                        {form.showAllBranches
                          ? "Deal will appear across every branch."
                          : "Choose the branch where this deal should appear."}
                      </p>
                    </div>

                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2">
                      Short Description *
                      <textarea
                        required
                        rows={2}
                        value={form.shortDescription}
                        onChange={(event) =>
                          setForm({ ...form, shortDescription: event.target.value })
                        }
                        placeholder="2 Burgers + Fries + 2 Drinks"
                        className={`${INPUT} min-h-[4rem] resize-y`}
                      />
                    </label>

                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2">
                      Full Description
                      <textarea
                        rows={3}
                        value={form.description}
                        onChange={(event) =>
                          setForm({ ...form, description: event.target.value })
                        }
                        placeholder="What's included, serving size, dine-in notes…"
                        className={`${INPUT} min-h-[5rem] resize-y`}
                      />
                    </label>

                    <div className="sm:col-span-2">
                      <CatalogImageField
                        label="Deal Image *"
                        imageUrl={form.image}
                        showUrlInput={false}
                        onImageChange={(url) => setForm({ ...form, image: url })}
                        uploadType="product"
                        frontendDomainUrl={domain}
                        onError={(message) => addToast("Upload Failed", message, "error")}
                      />
                    </div>
                  </div>
                </div>
              )}

              {editorStep === 1 && (
                <div className="animate-in fade-in space-y-4 duration-200">
                  <IconSectionHeader
                    icon={Wallet}
                    title="Pricing & Specifications"
                    subtitle="Single price or multiple size variants"
                    isLight={isLight}
                  />
                  <div className="space-y-2">
                    <div
                      className={`inline-flex w-full rounded-xl border p-1 sm:w-auto ${
                        isLight ? "border-slate-200 bg-slate-100" : "border-[#292D35] bg-[#0F1217]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setPricingMode(false)}
                        className={`flex-1 cursor-pointer rounded-lg px-4 py-2 text-xs font-black transition-all sm:flex-none ${
                          !form.useVariants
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
                          form.useVariants
                            ? "bg-[#FF5A1F] text-white shadow"
                            : isLight
                              ? "text-slate-600"
                              : "text-neutral-400"
                        }`}
                      >
                        Size variants
                      </button>
                    </div>
                    <p className={`text-[11px] ${faintClass}`}>
                      {form.useVariants
                        ? "Update will send the variants payload (sizes own price + items). Top-level price/items are not sent."
                        : "Update will send the simple payload (top-level price + items). Variants are not sent."}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_25%,transparent)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_10%,transparent)] px-3 py-2.5 text-sm">
                    <span className="text-[var(--admin-muted,#D4D4D4)]">Customer pays </span>
                    <span className="font-black text-[var(--admin-text,#fff)]">{formatPrice(previewDeal)}</span>
                    {previewDiscountPct > 0 && previewOriginal > 0 ? (
                      <span className="ml-2 text-xs text-[var(--admin-faint,#737373)] line-through">
                        {formatPrice(previewOriginal)}
                      </span>
                    ) : null}
                  </div>

                  {!form.useVariants ? (
                    <div className="space-y-4">
                      <div className={`${SURFACE} grid gap-3 p-4 sm:grid-cols-3`}>
                        <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                          List price *
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={form.price}
                            onChange={(event) => setForm({ ...form, price: event.target.value })}
                            placeholder="e.g. 799"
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
                            value={form.discount}
                            onChange={(event) => setForm({ ...form, discount: event.target.value })}
                            className={INPUT}
                          />
                        </label>
                        <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                          Discount type
                          <select
                            value={normalizeDiscountType(form.discountType)}
                            onChange={(event) =>
                              setForm({ ...form, discountType: event.target.value })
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

                      <div className="space-y-2">
                        <p className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                          Combo items ({(form.items || []).length})
                        </p>
                        {(form.items || []).length === 0 ? (
                          <p className="rounded-xl border border-dashed border-[var(--admin-border,#292D35)] px-3 py-4 text-center text-[11px] text-[var(--admin-faint,#737373)]">
                            Add at least one item (name, qty, unit). Price is set on the deal, not items.
                          </p>
                        ) : (
                          (form.items || []).map((item, itemIndex) => (
                            <div
                              key={`top-item-${itemIndex}`}
                              className="space-y-3 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] p-3"
                            >
                              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2">
                                  Name
                                  <input
                                    value={item.name}
                                    onChange={(event) =>
                                      updateTopItemAt(itemIndex, "name", event.target.value)
                                    }
                                    placeholder="Chicken Burger"
                                    className={INPUT}
                                  />
                                </label>
                                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                  Quantity
                                  <input
                                    type="number"
                                    min="1"
                                    value={item.quantity}
                                    onChange={(event) =>
                                      updateTopItemAt(itemIndex, "quantity", event.target.value)
                                    }
                                    className={INPUT}
                                  />
                                </label>
                                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                  Unit
                                  <input
                                    value={item.unit}
                                    onChange={(event) =>
                                      updateTopItemAt(itemIndex, "unit", event.target.value)
                                    }
                                    placeholder="pc / ml / g"
                                    className={INPUT}
                                  />
                                </label>
                                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                  Max quantity
                                  <input
                                    type="number"
                                    min="1"
                                    value={item.maxQuantity}
                                    onChange={(event) =>
                                      updateTopItemAt(itemIndex, "maxQuantity", event.target.value)
                                    }
                                    className={INPUT}
                                  />
                                </label>
                                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2 lg:col-span-3">
                                  Description
                                  <input
                                    value={item.description}
                                    onChange={(event) =>
                                      updateTopItemAt(itemIndex, "description", event.target.value)
                                    }
                                    placeholder="Single grilled chicken burger"
                                    className={INPUT}
                                  />
                                </label>
                                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2">
                                  Link product (optional)
                                  <select
                                    value={item.productId || ""}
                                    onChange={(event) =>
                                      updateTopItemAt(itemIndex, "productId", event.target.value)
                                    }
                                    className={INPUT}
                                  >
                                    <option value="">No product link</option>
                                    {(products || []).map((product) => (
                                      <option key={product.id} value={product.id}>
                                        {product.name}
                                        {product.sku ? ` · ${product.sku}` : ""}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <div className="flex items-end">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setForm((current) => ({
                                        ...current,
                                        items: (current.items || []).filter(
                                          (_, index) => index !== itemIndex
                                        )
                                      }))
                                    }
                                    className="cursor-pointer text-xs font-bold text-red-400"
                                  >
                                    Remove item
                                  </button>
                                </div>
                              </div>
                              <CatalogImageField
                                label="Item image"
                                imageUrl={item.image}
                                showUrlInput={false}
                                onImageChange={(url) => updateTopItemAt(itemIndex, "image", url)}
                                uploadType="product"
                                frontendDomainUrl={domain}
                                onError={(message) => addToast("Upload Failed", message, "error")}
                              />
                            </div>
                          ))
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setForm((current) => ({
                              ...current,
                              items: [...(current.items || []), emptyItem()]
                            }))
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[var(--admin-border,#343943)] px-3 py-2 text-xs font-bold text-[var(--admin-muted,#D4D4D4)] hover:border-[var(--color-admin-accent,#FF5A1F)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add item
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-[11px] text-[var(--admin-faint,#737373)]">
                        Each size owns its price, discount, and combo items. Deal-level price is not sent.
                      </p>
                      {(form.variants || []).map((variant, variantIndex) => {
                        const finalPrice = variantFinalPrice(variant);
                        const listPrice = Number(variant.price) || 0;
                        return (
                          <div
                            key={`variant-${variantIndex}-${variant.sku || variant.name}`}
                            className={`${SURFACE} space-y-3 p-3.5 sm:p-4`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-black uppercase tracking-wide text-[var(--admin-muted,#D4D4D4)]">
                                Variant {variantIndex + 1}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="text-[var(--admin-faint,#737373)]">
                                  Final{" "}
                                  <span className="font-bold text-emerald-400">
                                    {formatPrice(finalPrice)}
                                  </span>
                                  {previewDiscountPct > 0 || Number(variant.discount) > 0 ? (
                                    <span className="ml-1 line-through">
                                      {formatPrice(listPrice)}
                                    </span>
                                  ) : null}
                                </span>
                                {(form.variants || []).length > 1 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setForm((current) => ({
                                        ...current,
                                        variants: current.variants.filter(
                                          (_, index) => index !== variantIndex
                                        )
                                      }))
                                    }
                                    className="cursor-pointer font-bold text-red-400"
                                  >
                                    Remove variant
                                  </button>
                                ) : null}
                              </div>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Name
                                <input
                                  value={variant.name}
                                  onChange={(event) =>
                                    updateVariantAt(variantIndex, "name", event.target.value)
                                  }
                                  placeholder="Regular"
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Size
                                <input
                                  value={variant.size}
                                  onChange={(event) =>
                                    updateVariantAt(variantIndex, "size", event.target.value)
                                  }
                                  placeholder="Large"
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Portion
                                <input
                                  value={variant.portion}
                                  onChange={(event) =>
                                    updateVariantAt(variantIndex, "portion", event.target.value)
                                  }
                                  placeholder="2 persons"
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
                                  onChange={(event) =>
                                    updateVariantAt(variantIndex, "price", event.target.value)
                                  }
                                  placeholder="1499"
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
                                  onChange={(event) =>
                                    updateVariantAt(variantIndex, "discount", event.target.value)
                                  }
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Discount type
                                <select
                                  value={normalizeDiscountType(variant.discountType)}
                                  onChange={(event) =>
                                    updateVariantAt(variantIndex, "discountType", event.target.value)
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
                                SKU
                                <input
                                  value={variant.sku}
                                  onChange={(event) =>
                                    updateVariantAt(variantIndex, "sku", event.target.value)
                                  }
                                  className={INPUT}
                                />
                              </label>
                              <label className="flex cursor-pointer items-end gap-2 text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                <input
                                  type="checkbox"
                                  checked={variant.isActive !== false}
                                  onChange={(event) =>
                                    updateVariantAt(variantIndex, "isActive", event.target.checked)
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
                              onImageChange={(url) => updateVariantAt(variantIndex, "image", url)}
                              uploadType="product"
                              frontendDomainUrl={domain}
                              onError={(message) => addToast("Upload Failed", message, "error")}
                            />

                            <div className="space-y-2 border-t border-[var(--admin-border,#292D35)] pt-3">
                              <p className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Combo items ({(variant.items || []).length})
                              </p>
                              {(variant.items || []).length === 0 ? (
                                <p className="rounded-xl border border-dashed border-[var(--admin-border,#292D35)] px-3 py-4 text-center text-[11px] text-[var(--admin-faint,#737373)]">
                                  Add at least one item with name, quantity, and unit.
                                </p>
                              ) : (
                                (variant.items || []).map((item, itemIndex) => (
                                  <div
                                    key={`item-${variantIndex}-${itemIndex}`}
                                    className="space-y-3 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] p-3"
                                  >
                                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2">
                                        Name
                                        <input
                                          value={item.name}
                                          onChange={(event) =>
                                            updateVariantItemAt(
                                              variantIndex,
                                              itemIndex,
                                              "name",
                                              event.target.value
                                            )
                                          }
                                          placeholder="Chicken Burger"
                                          className={INPUT}
                                        />
                                      </label>
                                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                        Quantity
                                        <input
                                          type="number"
                                          min="1"
                                          value={item.quantity}
                                          onChange={(event) =>
                                            updateVariantItemAt(
                                              variantIndex,
                                              itemIndex,
                                              "quantity",
                                              event.target.value
                                            )
                                          }
                                          className={INPUT}
                                        />
                                      </label>
                                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                        Unit
                                        <input
                                          value={item.unit}
                                          onChange={(event) =>
                                            updateVariantItemAt(
                                              variantIndex,
                                              itemIndex,
                                              "unit",
                                              event.target.value
                                            )
                                          }
                                          placeholder="pc / ml / g"
                                          className={INPUT}
                                        />
                                      </label>
                                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                        Max quantity
                                        <input
                                          type="number"
                                          min="1"
                                          value={item.maxQuantity}
                                          onChange={(event) =>
                                            updateVariantItemAt(
                                              variantIndex,
                                              itemIndex,
                                              "maxQuantity",
                                              event.target.value
                                            )
                                          }
                                          className={INPUT}
                                        />
                                      </label>
                                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2 lg:col-span-3">
                                        Description
                                        <input
                                          value={item.description}
                                          onChange={(event) =>
                                            updateVariantItemAt(
                                              variantIndex,
                                              itemIndex,
                                              "description",
                                              event.target.value
                                            )
                                          }
                                          placeholder="Grilled chicken burger"
                                          className={INPUT}
                                        />
                                      </label>
                                      <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2">
                                        Link product (optional)
                                        <select
                                          value={item.productId || ""}
                                          onChange={(event) =>
                                            updateVariantItemAt(
                                              variantIndex,
                                              itemIndex,
                                              "productId",
                                              event.target.value
                                            )
                                          }
                                          className={INPUT}
                                        >
                                          <option value="">No product link</option>
                                          {(products || []).map((product) => (
                                            <option key={product.id} value={product.id}>
                                              {product.name}
                                              {product.sku ? ` · ${product.sku}` : ""}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                      <div className="flex items-end">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setForm((current) => ({
                                              ...current,
                                              variants: current.variants.map((row, vi) =>
                                                vi === variantIndex
                                                  ? {
                                                      ...row,
                                                      items: (row.items || []).filter(
                                                        (_, ji) => ji !== itemIndex
                                                      )
                                                    }
                                                  : row
                                              )
                                            }))
                                          }
                                          className="cursor-pointer text-xs font-bold text-red-400"
                                        >
                                          Remove item
                                        </button>
                                      </div>
                                    </div>
                                    <CatalogImageField
                                      label="Item image"
                                      imageUrl={item.image}
                                      showUrlInput={false}
                                      onImageChange={(url) =>
                                        updateVariantItemAt(variantIndex, itemIndex, "image", url)
                                      }
                                      uploadType="product"
                                      frontendDomainUrl={domain}
                                      onError={(message) =>
                                        addToast("Upload Failed", message, "error")
                                      }
                                    />
                                  </div>
                                ))
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((current) => ({
                                    ...current,
                                    variants: current.variants.map((row, vi) =>
                                      vi === variantIndex
                                        ? { ...row, items: [...(row.items || []), emptyItem()] }
                                        : row
                                    )
                                  }))
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[var(--admin-border,#343943)] px-3 py-2 text-xs font-bold text-[var(--admin-muted,#D4D4D4)] hover:border-[var(--color-admin-accent,#FF5A1F)]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add item
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            variants: [...(current.variants || []), emptyVariant()]
                          }))
                        }
                        className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--admin-border,#343943)] bg-[var(--admin-surface,#0F1217)]/50 px-4 py-3 text-sm font-bold text-[var(--admin-muted,#D4D4D4)] transition-colors hover:border-[var(--color-admin-accent,#FF5A1F)]"
                      >
                        <Plus className="h-4 w-4" />
                        Add variant
                      </button>
                    </div>
                  )}
                </div>
              )}

              {editorStep === 2 && (
                <div className="animate-in fade-in space-y-6 duration-200">
                  <IconSectionHeader
                    icon={Layers}
                    title="Modifiers & Extras"
                    subtitle="Optional add-ons and upsells for this deal"
                    isLight={isLight}
                  />
                  <div className="space-y-3">
                    <p className={`text-[11px] ${faintClass}`}>
                      Optional modifiers (extra cheese, sauce). Charged per unit.
                    </p>
                    {(form.addons || []).length === 0 ? (
                      <p className="rounded-xl border border-dashed border-[var(--admin-border,#292D35)] px-4 py-6 text-center text-xs text-[var(--admin-faint,#737373)]">
                        No add-ons yet. Add optional modifiers or skip.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {(form.addons || []).map((addon, addonIndex) => (
                          <div
                            key={`addon-${addonIndex}`}
                            className={`${SURFACE} space-y-3 p-3.5`}
                          >
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Name
                                <input
                                  value={addon.name}
                                  onChange={(event) =>
                                    updateAddonAt(addonIndex, "name", event.target.value)
                                  }
                                  placeholder="Extra Cheese"
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Price
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={addon.price}
                                  onChange={(event) =>
                                    updateAddonAt(addonIndex, "price", event.target.value)
                                  }
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Unit
                                <input
                                  value={addon.unit}
                                  onChange={(event) =>
                                    updateAddonAt(addonIndex, "unit", event.target.value)
                                  }
                                  placeholder="pc"
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Unit quantity
                                <input
                                  type="number"
                                  min="1"
                                  value={addon.unitQuantity}
                                  onChange={(event) =>
                                    updateAddonAt(addonIndex, "unitQuantity", event.target.value)
                                  }
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Max qty
                                <input
                                  type="number"
                                  min="1"
                                  value={addon.maxQuantity}
                                  onChange={(event) =>
                                    updateAddonAt(addonIndex, "maxQuantity", event.target.value)
                                  }
                                  className={INPUT}
                                />
                              </label>
                              <div className="flex flex-wrap items-end gap-3 pb-1 text-[11px]">
                                <label className="inline-flex items-center gap-1.5 font-bold text-[var(--admin-muted,#D4D4D4)]">
                                  <input
                                    type="checkbox"
                                    checked={addon.isRequired === true}
                                    onChange={(event) =>
                                      updateAddonAt(addonIndex, "isRequired", event.target.checked)
                                    }
                                  />
                                  Required
                                </label>
                                <label className="inline-flex items-center gap-1.5 font-bold text-[var(--admin-muted,#D4D4D4)]">
                                  <input
                                    type="checkbox"
                                    checked={addon.isActive !== false}
                                    onChange={(event) =>
                                      updateAddonAt(addonIndex, "isActive", event.target.checked)
                                    }
                                  />
                                  Active
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setForm((current) => ({
                                      ...current,
                                      addons: current.addons.filter(
                                        (_, index) => index !== addonIndex
                                      )
                                    }))
                                  }
                                  className="cursor-pointer font-bold text-red-400"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                            <CatalogImageField
                              label="Addon image"
                              imageUrl={addon.image || ""}
                              showUrlInput
                              onImageChange={(url) => updateAddonAt(addonIndex, "image", url)}
                              uploadType="product"
                              frontendDomainUrl={domain}
                              onError={(message) => addToast("Upload Failed", message, "error")}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          addons: [...(current.addons || []), emptyAddon()]
                        }))
                      }
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--admin-border,#343943)] px-4 py-3 text-sm font-bold text-[var(--admin-muted,#D4D4D4)] hover:border-[var(--color-admin-accent,#FF5A1F)]"
                    >
                      <Plus className="h-4 w-4" />
                      Add addon
                    </button>
                  </div>

                  <div className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                    <p className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">Extras / Upsells</p>
                    <p className="text-[11px] text-[var(--admin-faint,#737373)]">
                      Separate upsells (sides, rings) — no description field.
                    </p>
                    {(form.extras || []).length === 0 ? (
                      <p className="rounded-xl border border-dashed border-[var(--admin-border,#292D35)] px-4 py-6 text-center text-xs text-[var(--admin-faint,#737373)]">
                        No extras yet. Optional — skip if not needed.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {(form.extras || []).map((extra, extraIndex) => (
                          <div
                            key={`extra-${extraIndex}`}
                            className={`${SURFACE} space-y-3 p-3.5`}
                          >
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Name
                                <input
                                  value={extra.name}
                                  onChange={(event) =>
                                    updateExtraAt(extraIndex, "name", event.target.value)
                                  }
                                  placeholder="Onion Rings"
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Price
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={extra.price}
                                  onChange={(event) =>
                                    updateExtraAt(extraIndex, "price", event.target.value)
                                  }
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Unit
                                <input
                                  value={extra.unit}
                                  onChange={(event) =>
                                    updateExtraAt(extraIndex, "unit", event.target.value)
                                  }
                                  placeholder="pc / portion"
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Unit quantity
                                <input
                                  type="number"
                                  min="1"
                                  value={extra.unitQuantity}
                                  onChange={(event) =>
                                    updateExtraAt(extraIndex, "unitQuantity", event.target.value)
                                  }
                                  className={INPUT}
                                />
                              </label>
                              <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                                Max qty
                                <input
                                  type="number"
                                  min="1"
                                  value={extra.maxQuantity}
                                  onChange={(event) =>
                                    updateExtraAt(extraIndex, "maxQuantity", event.target.value)
                                  }
                                  className={INPUT}
                                />
                              </label>
                              <div className="flex flex-wrap items-end gap-3 pb-1 text-[11px]">
                                <label className="inline-flex items-center gap-1.5 font-bold text-[var(--admin-muted,#D4D4D4)]">
                                  <input
                                    type="checkbox"
                                    checked={extra.isRequired === true}
                                    onChange={(event) =>
                                      updateExtraAt(extraIndex, "isRequired", event.target.checked)
                                    }
                                  />
                                  Required
                                </label>
                                <label className="inline-flex items-center gap-1.5 font-bold text-[var(--admin-muted,#D4D4D4)]">
                                  <input
                                    type="checkbox"
                                    checked={extra.isActive !== false}
                                    onChange={(event) =>
                                      updateExtraAt(extraIndex, "isActive", event.target.checked)
                                    }
                                  />
                                  Active
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setForm((current) => ({
                                      ...current,
                                      extras: (current.extras || []).filter(
                                        (_, index) => index !== extraIndex
                                      )
                                    }))
                                  }
                                  className="cursor-pointer font-bold text-red-400"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                            <CatalogImageField
                              label="Extra image"
                              imageUrl={extra.image || ""}
                              showUrlInput
                              onImageChange={(url) => updateExtraAt(extraIndex, "image", url)}
                              uploadType="product"
                              frontendDomainUrl={domain}
                              onError={(message) => addToast("Upload Failed", message, "error")}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setForm((current) => ({
                          ...current,
                          extras: [...(current.extras || []), emptyExtra()]
                        }))
                      }
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--admin-border,#343943)] px-4 py-3 text-sm font-bold text-[var(--admin-muted,#D4D4D4)] hover:border-[var(--color-admin-accent,#FF5A1F)]"
                    >
                      <Plus className="h-4 w-4" />
                      Add extra
                    </button>
                  </div>
                </div>
              )}

              {editorStep === 3 && (
                <div className="animate-in fade-in space-y-4 duration-200">
                  <IconSectionHeader
                    icon={Calendar}
                    title="Availability & Schedule"
                    subtitle="Days, hours, stock and kitchen notes"
                    isLight={isLight}
                  />
                  <div className="space-y-3">
                    <p className={`text-xs font-bold ${labelClass}`}>Available days</p>
                    <div className="flex flex-wrap gap-2">
                      {ALL_DAYS.map((day) => {
                        const selected = (form.availableDays || []).includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() =>
                              setForm((current) => ({
                                ...current,
                                availableDays: selected
                                  ? current.availableDays.filter((row) => row !== day)
                                  : [...(current.availableDays || []), day]
                              }))
                            }
                            className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-[10px] font-black uppercase transition-all ${
                              selected
                                ? "bg-[#FF5A1F] text-white shadow-md shadow-[#FF5A1F]/25"
                                : isLight
                                  ? "border border-slate-200 bg-white text-slate-500 hover:border-[#FF5A1F]/40"
                                  : "border border-[#292D35] bg-[#14171C] text-neutral-400 hover:border-[#FF5A1F]/40"
                            }`}
                          >
                            {day.slice(0, 3)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Available from
                      <input
                        type="time"
                        value={form.availableFrom}
                        onChange={(event) =>
                          setForm({ ...form, availableFrom: event.target.value })
                        }
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Available to
                      <input
                        type="time"
                        value={form.availableTo}
                        onChange={(event) => setForm({ ...form, availableTo: event.target.value })}
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Availability status
                      <select
                        value={form.availabilityStatus}
                        onChange={(event) =>
                          setForm({ ...form, availabilityStatus: event.target.value })
                        }
                        className={INPUT}
                      >
                        <option value="available">Available</option>
                        <option value="unavailable">Unavailable</option>
                        <option value="out_of_stock">Out of stock</option>
                      </select>
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Stock quantity
                      <input
                        type="number"
                        min="0"
                        value={form.stockQuantity}
                        onChange={(event) =>
                          setForm({ ...form, stockQuantity: event.target.value })
                        }
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Max per order
                      <input
                        type="number"
                        min="1"
                        value={form.maxPerOrder}
                        onChange={(event) =>
                          setForm({ ...form, maxPerOrder: event.target.value })
                        }
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Calories
                      <input
                        type="number"
                        min="0"
                        value={form.calories}
                        onChange={(event) => setForm({ ...form, calories: event.target.value })}
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      Prep time (mins)
                      <input
                        type="number"
                        min="0"
                        value={form.preparationTime}
                        onChange={(event) =>
                          setForm({ ...form, preparationTime: event.target.value })
                        }
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2">
                      Allergens (comma-separated)
                      <input
                        value={form.allergensText}
                        onChange={(event) =>
                          setForm({ ...form, allergensText: event.target.value })
                        }
                        placeholder="gluten, dairy"
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      <span className="mb-1 inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-[var(--color-admin-accent,#FF5A1F)]" />
                        Start date
                      </span>
                      <input
                        type="date"
                        value={form.startDate}
                        onChange={(event) => setForm({ ...form, startDate: event.target.value })}
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                      <span className="mb-1 inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-[var(--color-admin-accent,#FF5A1F)]" />
                        End date
                      </span>
                      <input
                        type="date"
                        value={form.endDate}
                        onChange={(event) => setForm({ ...form, endDate: event.target.value })}
                        className={INPUT}
                      />
                    </label>
                    <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)] sm:col-span-2">
                      Notes
                      <textarea
                        rows={3}
                        value={form.notes}
                        onChange={(event) => setForm({ ...form, notes: event.target.value })}
                        className={`${INPUT} min-h-[4rem] resize-y`}
                      />
                    </label>
                  </div>
                </div>
              )}

              {editorStep === 4 && (
                <div className="animate-in fade-in space-y-4 duration-200">
                  <IconSectionHeader
                    icon={Tag}
                    title="Publish settings"
                    subtitle="Tags, flags, sort order and terms"
                    isLight={isLight}
                  />
                  <fieldset className="space-y-2">
                    <legend className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">Tags</legend>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {RESTAURANT_DEAL_TAGS.map((tag) => {
                        const selected = (form.tags || []).includes(tag.value);
                        return (
                          <label
                            key={tag.value}
                            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                              selected
                                ? "border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_50%,transparent)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_10%,transparent)]"
                                : "border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] hover:border-[var(--admin-hover,#3A404A)]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() =>
                                setForm((current) => ({
                                  ...current,
                                  tags: selected
                                    ? current.tags.filter((row) => row !== tag.value)
                                    : [...(current.tags || []), tag.value]
                                }))
                              }
                              className="rounded border-[var(--admin-border,#292D35)] text-[var(--color-admin-accent,#FF5A1F)]"
                            />
                            <span className="text-[12px] font-semibold text-[var(--admin-muted,#D4D4D4)]">
                              {tag.label}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)]/80 p-3.5">
                      <input
                        type="checkbox"
                        checked={form.isFeatured}
                        onChange={(event) =>
                          setForm({ ...form, isFeatured: event.target.checked })
                        }
                        className="rounded border-[var(--admin-border,#292D35)] text-[var(--color-admin-accent,#FF5A1F)]"
                      />
                      <span className="text-[12px] font-semibold text-[var(--admin-muted,#D4D4D4)]">
                        Featured
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)]/80 p-3.5">
                      <input
                        type="checkbox"
                        checked={form.isRecommended}
                        onChange={(event) =>
                          setForm({ ...form, isRecommended: event.target.checked })
                        }
                        className="rounded border-[var(--admin-border,#292D35)] text-[var(--color-admin-accent,#FF5A1F)]"
                      />
                      <span className="text-[12px] font-semibold text-[var(--admin-muted,#D4D4D4)]">
                        Recommended
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)]/80 p-3.5">
                      <input
                        type="checkbox"
                        checked={form.isActive}
                        onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
                        className="rounded border-[var(--admin-border,#292D35)] text-[var(--color-admin-accent,#FF5A1F)]"
                      />
                      <span className="text-[12px] font-semibold text-[var(--admin-muted,#D4D4D4)]">
                        Active on website
                      </span>
                    </label>
                  </div>

                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    Display order
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={form.displayOrder}
                      onChange={(event) =>
                        setForm({ ...form, displayOrder: event.target.value })
                      }
                      className={INPUT}
                    />
                  </label>

                  <label className="block text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    Terms & conditions
                    <textarea
                      rows={4}
                      value={form.termsAndConditions}
                      onChange={(event) =>
                        setForm({ ...form, termsAndConditions: event.target.value })
                      }
                      placeholder="Dine-in only. Not valid with other offers."
                      className={`${INPUT} min-h-[7rem] resize-y`}
                    />
                  </label>
                </div>
              )}

              <div
                className={`flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between ${
                  isLight ? "border-slate-200" : "border-[#2A2F38]"
                }`}
              >
                <button
                  type="button"
                  disabled={editorStep === 0 || saving}
                  onClick={() => setEditorStep((step) => (step > 0 ? step - 1 : step))}
                  className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition-all disabled:opacity-40 ${
                    isLight
                      ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      : "border-[#2A2F38] bg-[#151920] text-neutral-300 hover:text-white"
                  }`}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                {editorStep < EDITOR_STEPS.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setEditorStep((step) => Math.min(EDITOR_STEPS.length - 1, step + 1))}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold !text-white transition-all hover:bg-[#E04810]"
                  >
                    Continue
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold !text-white transition-all hover:bg-[#E04810] disabled:opacity-60"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    {editingDeal ? "Save Changes" : "Publish Deal"}
                  </button>
                )}
              </div>
            </form>

            <aside className="order-first h-fit space-y-3 xl:order-none xl:sticky xl:top-6">
              <div className={`flex items-center gap-2 text-xs font-bold ${mutedClass}`}>
                <Eye className="h-3.5 w-3.5 text-[#FF5A1F]" />
                Menu card preview
              </div>
              <div
                className={`overflow-hidden rounded-2xl border shadow-sm transition-all ${
                  isLight ? "border-slate-200 bg-white" : "border-[#292D35] bg-[#191B20]"
                }`}
              >
                <div className="relative aspect-[16/10] bg-[#101216]">
                  {form.image ? (
                    <img
                      src={form.image}
                      alt={form.name || "Deal preview"}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-neutral-500">
                      <BadgePercent className="h-8 w-8" />
                      <span className="text-[11px] font-semibold">Banner preview</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
                  <div className="absolute left-2 top-2 flex flex-col gap-1">
                    {form.isFeatured ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[9px] font-black text-white">
                        Featured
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
                        form.isActive ? "bg-emerald-500 text-white" : "bg-slate-500 text-white"
                      }`}
                    >
                      {form.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
                <div className="space-y-3 p-3.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase text-[#FF5A1F]">{previewBranchLabel}</p>
                    <h3
                      className={`truncate font-['Outfit',sans-serif] text-[15px] font-extrabold ${
                        isLight ? "text-slate-900" : "text-white"
                      }`}
                    >
                      {form.name.trim() || "Deal title"}
                    </h3>
                    <p className={`mt-1 line-clamp-3 text-xs ${mutedClass}`}>
                      {form.shortDescription.trim() || "Add a short description for customers."}
                    </p>
                    <div className="mt-2 flex flex-wrap items-baseline gap-2">
                      <span className={`text-sm font-black ${isLight ? "text-slate-900" : "text-white"}`}>
                        {formatPrice(previewDeal || 0)}
                      </span>
                      {previewOriginal > previewDeal && previewDeal >= 0 ? (
                        <span className="text-xs text-neutral-400 line-through">
                          {formatPrice(previewOriginal)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {form.tags.length ? (
                      form.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${
                            isLight
                              ? "border-slate-200 bg-slate-50 text-slate-700"
                              : "border-[#292D35] bg-[#14171C] text-neutral-300"
                          }`}
                        >
                          {restaurantDealTagLabel(tag)}
                        </span>
                      ))
                    ) : (
                      <span className={`text-[11px] ${faintClass}`}>No tags yet</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <span
                      className={`inline-flex min-w-0 items-center gap-1 rounded-lg border px-2 py-1.5 ${
                        isLight
                          ? "border-slate-200 bg-slate-50 text-slate-700"
                          : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <MapPin className="h-3 w-3 shrink-0 text-[#FF5A1F]" />
                      <span className="truncate font-semibold">{previewBranchLabel}</span>
                    </span>
                    <span
                      className={`inline-flex items-center justify-between rounded-lg border px-2 py-1.5 ${
                        isLight
                          ? "border-slate-200 bg-slate-50 text-slate-700"
                          : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <span className="font-semibold">Items</span>
                      <span className="font-black tabular-nums">{previewItemCount}</span>
                    </span>
                    <span
                      className={`inline-flex items-center justify-between rounded-lg border px-2 py-1.5 ${
                        isLight
                          ? "border-slate-200 bg-slate-50 text-slate-700"
                          : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <span className="font-semibold">
                        {form.useVariants ? "Variants" : "Mode"}
                      </span>
                      <span className="font-black tabular-nums">
                        {form.useVariants ? (form.variants || []).length : "Simple"}
                      </span>
                    </span>
                    <span
                      className={`inline-flex items-center justify-between rounded-lg border px-2 py-1.5 ${
                        isLight
                          ? "border-slate-200 bg-slate-50 text-slate-700"
                          : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <span className="font-semibold">Order</span>
                      <span className="font-black tabular-nums">{form.displayOrder || 1}</span>
                    </span>
                  </div>
                </div>
              </div>
              <div
                className={`rounded-2xl border p-3.5 text-[11px] leading-relaxed ${
                  isLight
                    ? "border-slate-200 bg-slate-50 text-slate-500"
                    : "border-[#292D35] bg-[#14171C] text-neutral-500"
                }`}
              >
                This preview mirrors the deal card customers see. Image, price, tags, and status update as you edit.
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
              <BadgePercent className="h-5 w-5" />
            </span>
            <span>Deals & Combos</span>
          </h2>
          <p className={`mt-1.5 max-w-xl text-[13px] ${mutedClass}`}>
            Track combo offers, pricing modes, and availability — control what customers see on the storefront.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          title="Create a new deal"
          className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold !text-white shadow-md shadow-[#FF5A1F]/20 transition-all hover:-translate-y-0.5 hover:bg-[#E04810] active:translate-y-0"
        >
          <Plus className="h-4 w-4" />
          Add New Deal
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <MetaChip label="API count" value={apiMeta.count ?? stats.total} />
        <MetaChip
          label="Branch"
          value={
            typeof apiMeta.branch === "string" && apiMeta.branch
              ? apiMeta.branch
              : (isAllBranches ? "All" : branchName) || "null"
          }
        />
        <MetaChip label="Domain" value={domain || getFrontendDomainUrl()} />
        <MetaChip label="Success" value={apiMeta.success ? "true" : "false"} />
        <MetaChip label="Message" value={apiMeta.message || "—"} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {[
          {
            label: "Total",
            value: stats.total,
            hint: "All deals",
            icon: Layers,
            tone: "text-[var(--color-admin-accent,#FF5A1F)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_10%,transparent)]",
            filter: "all"
          },
          {
            label: "Active",
            value: stats.active,
            hint: `${stats.activePct}% enabled`,
            icon: CheckCircle2,
            tone: "text-emerald-400 bg-emerald-500/10",
            filter: "active"
          },
          {
            label: "Live now",
            value: stats.live,
            hint: `${stats.scheduled} scheduled`,
            icon: Sparkles,
            tone: "text-sky-400 bg-sky-500/10",
            filter: "live"
          },
          {
            label: "Expired",
            value: stats.expired,
            hint: "Past end date",
            icon: Clock,
            tone: "text-amber-300 bg-amber-500/10",
            filter: "expired"
          },
          {
            label: "Inactive",
            value: stats.inactive,
            hint: "Hidden",
            icon: Ban,
            tone: "text-red-400 bg-red-500/10",
            filter: "inactive"
          },
          {
            label: "Avg Off",
            value: `${stats.avgDiscount}%`,
            hint: `Save ${formatPrice(stats.savings)}`,
            icon: Percent,
            tone: "text-violet-400 bg-violet-500/10",
            filter: null
          }
        ].map((card) => {
          const Icon = card.icon;
          const isSelected = card.filter !== null && statusFilter === card.filter;
          return (
            <button
              key={card.label}
              type="button"
              disabled={card.filter === null}
              onClick={() => {
                if (card.filter === null) return;
                setStatusFilter((prev) => (prev === card.filter ? "all" : card.filter));
              }}
              className={`rounded-2xl border p-4 text-left transition-all sm:p-5 ${
                card.filter === null ? "cursor-default" : "cursor-pointer hover:-translate-y-0.5"
              } ${
                isSelected
                  ? "border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_50%,transparent)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_12%,transparent)]"
                  : "border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#191B20)] hover:border-[var(--admin-hover,#3A404A)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--admin-faint,#737373)]">
                    {card.label}
                  </p>
                  <p className="mt-2 text-2xl font-black tabular-nums tracking-tight text-[var(--admin-text,#fff)] sm:text-3xl">
                    {card.value}
                  </p>
                  <p className="mt-1 text-[12px] text-[var(--admin-faint,#737373)]">{card.hint}</p>
                </div>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.tone}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {stats.total > 0 && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className={`${SURFACE} p-5 xl:col-span-3`}>
            <div className="mb-4">
              <h3 className="text-sm font-bold text-[var(--admin-text,#fff)]">Status mix</h3>
              <p className="mt-0.5 text-[12px] text-[var(--admin-faint,#737373)]">Active vs inactive</p>
            </div>
            <div className="flex flex-col items-center gap-5 sm:flex-row xl:flex-col">
              <div className="relative h-36 w-36 shrink-0 rounded-full" style={donutStyle}>
                <div className="absolute inset-4 flex flex-col items-center justify-center rounded-full border border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#191B20)]">
                  <span className="text-2xl font-black tabular-nums text-[var(--admin-text,#fff)]">
                    {stats.activePct}%
                  </span>
                  <span className="text-[10px] font-bold uppercase text-[var(--admin-faint,#737373)]">
                    Active
                  </span>
                </div>
              </div>
              <div className="w-full space-y-2 text-xs">
                {[
                  { label: "Active", value: stats.active, color: "bg-emerald-400", filter: "active" },
                  { label: "Inactive", value: stats.inactive, color: "bg-red-400", filter: "inactive" },
                  { label: "All branches", value: stats.allBranches, color: "bg-sky-400", filter: null }
                ].map((row) => (
                  <button
                    key={row.label}
                    type="button"
                    disabled={row.filter === null}
                    onClick={() => {
                      if (row.filter === null) return;
                      setStatusFilter((prev) => (prev === row.filter ? "all" : row.filter));
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 transition-colors ${
                      row.filter === null ? "cursor-default" : "cursor-pointer"
                    } ${
                      statusFilter === row.filter
                        ? "border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_30%,transparent)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_10%,transparent)]"
                        : "border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)]"
                    }`}
                  >
                    <span className="flex items-center gap-2 text-[var(--admin-muted,#D4D4D4)]">
                      <span className={`h-2.5 w-2.5 rounded-full ${row.color}`} />
                      {row.label}
                    </span>
                    <span className="font-bold tabular-nums text-[var(--admin-text,#fff)]">{row.value}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className={`${SURFACE} space-y-5 p-5 xl:col-span-5`}>
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--admin-text,#fff)]">
                <Wallet className="h-4 w-4 text-[var(--color-admin-accent,#FF5A1F)]" />
                Biggest discounts
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--admin-faint,#737373)]">
                Top deals by % off
              </div>
            </div>
            {discountBars.rows.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--admin-faint,#737373)]">No deals yet.</p>
            ) : (
              <div className="space-y-3">
                {discountBars.rows.map((row) => (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-[var(--admin-subtle,#A3A3A3)]">{row.label}</span>
                      <span className="font-bold tabular-nums text-[var(--admin-text,#fff)]">
                        {row.value}% · {formatPrice(row.savings)}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--admin-surface,#101216)]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#C2410C] via-[var(--color-admin-accent,#FF5A1F)] to-[#FDBA74] transition-all duration-500"
                        style={{ width: `${(row.value / discountBars.max) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`${SURFACE} space-y-3 p-5 xl:col-span-4`}>
            <div className="text-sm font-bold text-[var(--admin-text,#fff)]">Schedule mix</div>
            <div className="flex h-32 items-end gap-2 sm:gap-3">
              {scheduleBars.rows.map((row) => (
                <div key={row.label} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <span className="text-[10px] font-bold tabular-nums text-[var(--admin-subtle,#A3A3A3)] opacity-0 transition-opacity group-hover:opacity-100">
                    {row.value}
                  </span>
                  <div className="flex h-[96px] w-full items-end overflow-hidden rounded-t-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0E1116)]">
                    <div
                      className={`w-full rounded-t-lg bg-gradient-to-t ${row.color} transition-all duration-500`}
                      style={{
                        height: `${Math.max(row.value > 0 ? 12 : 0, (row.value / scheduleBars.max) * 100)}%`
                      }}
                    />
                  </div>
                  <span className="text-center text-[9px] font-bold leading-tight text-[var(--admin-faint,#737373)] sm:text-[10px]">
                    {row.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#14171C)] p-3 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-md flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--admin-subtle,#A3A3A3)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search name, slug, id, branch, tags..."
            className={`${INPUT} pl-10`}
          />
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {["all", "active", "live", "scheduled", "expired", "inactive"].map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide transition-colors ${
                statusFilter === key
                  ? "border-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_15%,transparent)] text-[var(--color-admin-accent,#FF5A1F)]"
                  : "border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] text-[var(--admin-subtle,#A3A3A3)]"
              }`}
            >
              {key}
            </button>
          ))}
          <span className="rounded-md border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] px-2.5 py-1 text-[10px] font-extrabold uppercase text-[var(--admin-muted,#D4D4D4)]">
            {visibleDeals.length} shown
          </span>
          <div className="inline-flex rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] p-1">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              title="Card view"
              className={`cursor-pointer rounded-lg p-2 transition-colors ${viewMode === "cards" ? "bg-[var(--color-admin-accent,#FF5A1F)] text-white" : "text-[var(--admin-subtle,#A3A3A3)]"}`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("rows")}
              title="Row view"
              className={`cursor-pointer rounded-lg p-2 transition-colors ${viewMode === "rows" ? "bg-[var(--color-admin-accent,#FF5A1F)] text-white" : "text-[var(--admin-subtle,#A3A3A3)]"}`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {visibleDeals.length === 0 ? (
        <div className="space-y-4 rounded-2xl border border-dashed border-[var(--admin-border,#343943)] bg-[var(--admin-elevated,#14171C)] p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_10%,transparent)] text-[var(--color-admin-accent,#FF5A1F)]">
            <BadgePercent className="h-6 w-6" />
          </div>
          <p className="mx-auto max-w-md text-sm text-[var(--admin-subtle,#A3A3A3)]">
            {deals.length === 0
              ? "No deals found. Click “Add New Deal” to create one."
              : "No deals match these filters."}
          </p>
          {deals.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--color-admin-accent,#FF5A1F)] px-4 py-2.5 text-sm font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              Create deal
            </button>
          )}
        </div>
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleDeals.map((deal) => {
            const branches = dealBranches(deal);
            const expanded = expandedId === deal.id;
            const pct = dealDiscountPct(deal);
            const variantCount = Array.isArray(deal.variants) ? deal.variants.length : 0;
            const cardItems = (
              Array.isArray(deal.variants) && deal.variants.length
                ? deal.variants.flatMap((variant) => variant.items || [])
                : deal.items || []
            );
            return (
              <article
                key={deal.id}
                className={`group overflow-hidden rounded-2xl border transition-all hover:-translate-y-0.5 hover:shadow-lg ${
                  deal.isActive
                    ? "border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#14171C)]"
                    : "border-[var(--admin-border,#292D35)]/60 bg-[var(--admin-elevated,#14171C)] opacity-80"
                }`}
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-[var(--admin-hover,#1D2128)]">
                  {deal.image ? (
                    <img
                      src={deal.image}
                      alt={deal.name}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[var(--admin-faint,#737373)]">
                      <BadgePercent className="h-8 w-8" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                  <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                    {scheduleBadge(deal)}
                    {pct > 0 && (
                      <span className="rounded-md bg-[var(--color-admin-accent,#FF5A1F)] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                        {deal.discountLabel || `${pct}% OFF`}
                      </span>
                    )}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 space-y-1 p-3">
                    <h3 className="line-clamp-1 text-base font-black text-white">{deal.name}</h3>
                    <p className="line-clamp-1 text-[11px] text-white/75">{deal.shortDescription}</p>
                  </div>
                </div>

                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className="text-lg font-black tabular-nums text-[var(--admin-text,#fff)]">
                        {formatPrice(dealSellPrice(deal))}
                      </p>
                      <p className="text-[11px] text-[var(--admin-faint,#737373)] line-through">
                        {formatPrice(dealListPrice(deal))}
                      </p>
                    </div>
                    <div className="text-right text-[10px] font-bold text-[var(--admin-faint,#737373)]">
                      <div>Save {formatPrice(dealSavings(deal))}</div>
                      <div>
                        {variantCount} variant{variantCount === 1 ? "" : "s"} · Order #
                        {deal.displayOrder ?? deal.sort ?? "—"}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(deal.tags || []).map((tag) => {
                      const key = restaurantDealTagKey(tag) || restaurantDealTagLabel(tag);
                      return (
                        <span
                          key={key}
                          className="rounded-full bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_15%,transparent)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--color-admin-accent,#FF5A1F)]"
                        >
                          {typeof tag === "object" && tag.emoji ? `${tag.emoji} ` : ""}
                          {restaurantDealTagLabel(tag)}
                        </span>
                      );
                    })}
                  </div>

                  <div className="space-y-1 text-xs text-[var(--admin-muted,#D4D4D4)]">
                    {cardItems.slice(0, 3).map((item, index) => (
                      <div key={`${item.name}-${index}`}>
                        {item.quantity} × {item.name}
                      </div>
                    ))}
                    {cardItems.length > 3 && (
                      <div className="text-[10px] text-[var(--admin-faint,#737373)]">
                        +{cardItems.length - 3} more items
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-1.5 text-[10px]">
                    <div className="truncate rounded-lg border border-[var(--admin-border,#292D35)] px-2 py-1.5 font-mono text-[var(--admin-subtle,#A3A3A3)]">
                      ID: {deal.id}
                    </div>
                    {deal.slug ? (
                      <div className="truncate rounded-lg border border-[var(--admin-border,#292D35)] px-2 py-1.5 text-[var(--admin-subtle,#A3A3A3)]">
                        slug: {deal.slug}
                      </div>
                    ) : null}
                    <div className="flex items-center gap-1 truncate rounded-lg border border-[var(--admin-border,#292D35)] px-2 py-1.5 text-[var(--admin-subtle,#A3A3A3)]">
                      <MapPin className="h-3 w-3 shrink-0" />
                      {deal.showAllBranches
                        ? branches.length
                          ? `All · ${branches.join(", ")}`
                          : "All branches"
                        : branches.join(", ") || "—"}
                    </div>
                    <div className="flex items-center gap-1 truncate rounded-lg border border-[var(--admin-border,#292D35)] px-2 py-1.5 text-[var(--admin-subtle,#A3A3A3)]">
                      <Calendar className="h-3 w-3 shrink-0" />
                      {formatShortDate(deal.startDate)} → {formatShortDate(deal.endDate)}
                    </div>
                  </div>

                  {deal.termsAndConditions ? (
                    <p className="line-clamp-2 text-[11px] text-[var(--admin-faint,#737373)]">
                      {deal.termsAndConditions}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedId((prev) => (prev === deal.id ? "" : deal.id))}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#101216)] px-3 py-2 text-xs font-bold text-[var(--admin-muted,#D4D4D4)]"
                    >
                      {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {expanded ? "Hide" : "Details"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailDeal(deal)}
                      className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-[var(--admin-border,#292D35)] px-3 py-2 text-xs font-bold text-[var(--admin-muted,#D4D4D4)]"
                      title="Full panel"
                    >
                      <Layers className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(deal)}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--color-admin-accent,#FF5A1F)] px-3 py-2 text-xs font-bold text-white"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(togglingId)}
                      onClick={() => void handleToggleActive(deal)}
                      className={`inline-flex cursor-pointer items-center justify-center rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-60 ${
                        deal.isActive
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-[var(--admin-hover,#1D2128)] text-[var(--admin-subtle,#A3A3A3)]"
                      }`}
                      title={deal.isActive ? "Deactivate deal" : "Activate deal"}
                    >
                      {togglingId === deal.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Power className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDealToDelete(deal)}
                      className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-red-500/15 px-3 py-2 text-xs font-bold text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {expanded && (
                    <div className="animate-in fade-in slide-in-from-top-2 border-t border-[var(--admin-border,#292D35)] pt-3 duration-200">
                      {renderDealDetailBody(deal)}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleDeals.map((deal) => {
            const branches = dealBranches(deal);
            const expanded = expandedId === deal.id;
            const pct = dealDiscountPct(deal);
            const variantCount = Array.isArray(deal.variants) ? deal.variants.length : 0;
            return (
              <div
                key={deal.id}
                className={`${SURFACE} p-4 transition-all hover:border-[var(--admin-hover,#3A404A)] sm:p-5 ${!deal.isActive ? "opacity-75" : ""}`}
              >
                <div className="flex flex-col gap-4 lg:flex-row">
                  <div className="relative h-28 w-full shrink-0 self-start overflow-hidden rounded-xl bg-[var(--admin-hover,#1D2128)] sm:h-24 sm:w-36">
                    {deal.image ? (
                      <img src={deal.image} alt={deal.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--admin-faint,#737373)]">
                        <BadgePercent className="h-6 w-6" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {scheduleBadge(deal)}
                      {pct > 0 && (
                        <span className="rounded-full bg-[var(--color-admin-accent,#FF5A1F)] px-2 py-0.5 text-[10px] font-black uppercase text-white">
                          {deal.discountLabel || `${pct}% OFF`}
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-[var(--admin-faint,#737373)]">
                        {deal.id}
                      </span>
                    </div>
                    <h3 className="truncate text-base font-black text-[var(--admin-text,#fff)]">
                      {deal.name}
                    </h3>
                    <p className="line-clamp-2 text-xs text-[var(--admin-subtle,#A3A3A3)]">
                      {deal.shortDescription}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-black text-[var(--admin-text,#fff)]">
                        {formatPrice(dealSellPrice(deal))}
                      </span>
                      <span className="text-[var(--admin-faint,#737373)] line-through">
                        {formatPrice(dealListPrice(deal))}
                      </span>
                      <span className="text-[var(--admin-faint,#737373)]">
                        {variantCount} variant{variantCount === 1 ? "" : "s"}
                      </span>
                      <span className="text-[var(--admin-faint,#737373)]">
                        {deal.showAllBranches
                          ? branches.length
                            ? `All · ${branches.join(", ")}`
                            : "All branches"
                          : branches.join(", ") || "—"}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
                    <button
                      type="button"
                      onClick={() => setExpandedId((prev) => (prev === deal.id ? "" : deal.id))}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--admin-border,#292D35)] px-3 py-2 text-xs font-bold text-[var(--admin-muted,#D4D4D4)]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {expanded ? "Hide" : "All fields"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(deal)}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--color-admin-accent,#FF5A1F)] px-3 py-2 text-xs font-bold text-white"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(togglingId)}
                      onClick={() => void handleToggleActive(deal)}
                      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-60 ${
                        deal.isActive
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-[var(--admin-hover,#1D2128)] text-[var(--admin-subtle,#A3A3A3)]"
                      }`}
                    >
                      {togglingId === deal.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Power className="h-3.5 w-3.5" />
                      )}
                      {deal.isActive ? "Active" : "Inactive"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDealToDelete(deal)}
                      className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-red-500/15 px-3 py-2 text-xs font-bold text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
                {expanded && (
                  <div className="mt-4 animate-in fade-in border-t border-[var(--admin-border,#292D35)] pt-4 duration-200">
                    {renderDealDetailBody(deal)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

        </>
      )}

      {detailDeal && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#191B20)] shadow-2xl animate-in slide-in-from-bottom-4 sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--admin-border,#292D35)] p-4 sm:p-5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-admin-accent,#FF5A1F)]">
                  Full API payload
                </p>
                <h3 className="truncate text-lg font-black text-[var(--admin-text,#fff)]">
                  {detailDeal.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailDeal(null)}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--admin-border,#292D35)] text-[var(--admin-subtle,#A3A3A3)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 sm:p-5">{renderDealDetailBody(detailDeal)}</div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--admin-border,#292D35)] p-4">
              <button
                type="button"
                onClick={() => openEditModal(detailDeal)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--color-admin-accent,#FF5A1F)] px-4 py-2 text-sm font-bold text-white"
              >
                <Edit2 className="h-4 w-4" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setDetailDeal(null)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--admin-border,#292D35)] px-4 py-2 text-sm font-bold text-[var(--admin-muted,#D4D4D4)]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {dealToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <button
            type="button"
            aria-label="Close delete confirmation"
            className="fixed inset-0 bg-black/70"
            onClick={() => !deleting && setDealToDelete(null)}
          />
          <div className={`relative z-10 w-full max-w-sm ${SURFACE} p-5`}>
            <h3 className="font-black text-[var(--admin-text,#fff)]">Delete deal?</h3>
            <p className="mt-2 text-sm text-[var(--admin-subtle,#A3A3A3)]">
              Delete “{dealToDelete.name}” from the restaurant deals?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDealToDelete(null)}
                className="cursor-pointer rounded-lg bg-[var(--admin-hover,#252830)] px-4 py-2 text-[var(--admin-muted,#D4D4D4)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="cursor-pointer rounded-lg bg-red-600 px-4 py-2 text-white disabled:opacity-60"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export { DealsPage };
