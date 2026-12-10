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

const emptyForm = {
  name: "",
  slug: "",
  sku: "",
  sort: "1",
  description: "",
  category: "",
  image: "",
  price: "",
  discount: "0",
  stockQuantity: "100",
  calories: "520",
  preparationTime: "15",
  recipe: "",
  notes: "",
  allergens: "",
  availableFrom: "10:00",
  availableTo: "23:00",
  availableDays: [...ALL_DAYS],
  availabilityStatus: "available",
  tags: [],
  isActive: true,
  isFeatured: false,
  isRecommended: false,
  showAllBranches: false,
  branchName: "",
  variantName: "Regular",
  variantSize: "Regular",
  variantPortion: "1 person",
  variantPrice: "",
  variantDiscount: "0",
  variantSku: "",
  variantIsActive: true,
  addonName: "",
  addonPrice: "",
  addonMaxQuantity: "",
  addonIsRequired: false,
  addonIsActive: true,
  ingredientName: "",
  ingredientQty: "1",
  ingredientUnit: "piece"
};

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

function ProductCreatorCard({ product, onOpen, compact = false }) {
  const profile = product?.createdByProfile || {};
  const badge = creatorTypeBadge(product);
  const typeLabel =
    profile.accountType ||
    product?.createdByType ||
    profile.staffType ||
    badge.label ||
    "User";
  const name = profile.name || product?.createdByName || "Unknown";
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
        </div>
      </div>
    </button>
  );
}

function sanitizeVariantRow(v) {
  return {
    name: String(v.name || "").trim(),
    size: String(v.size || v.name || "Regular").trim(),
    portion: String(v.portion || "1 person").trim(),
    price: Number(v.price) || 0,
    discount: Math.min(100, Math.max(0, Number(v.discount ?? v.discountPercent) || 0)),
    sku: String(v.sku || "").trim(),
    isActive: v.isActive !== false
  };
}

function sanitizeAddonRow(a) {
  const row = {
    name: String(a.name || "").trim(),
    price: Number(a.price) || 0,
    isActive: a.isActive !== false,
    isRequired: a.isRequired === true
  };
  const maxQ = parseInt(a.maxQuantity, 10);
  if (maxQ > 0) row.maxQuantity = maxQ;
  return row;
}

function sanitizeIngredientRow(ing) {
  return {
    name: String(ing.name || "").trim(),
    quantity: Number(ing.quantity) || 1,
    unit: String(ing.unit || "piece").trim()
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

function MetaChip({ label, value }) {
  const text =
    value != null && typeof value === "object"
      ? branchDisplayName(value)
      : value == null || value === ""
        ? "—"
        : String(value);
  return (
    <div className="min-w-0 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--admin-faint,#737373)]">
        {label}
      </p>
      <p className="mt-0.5 truncate text-xs font-bold text-[var(--admin-text,#fff)]" title={text}>
        {text}
      </p>
    </div>
  );
}

function FieldRow({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4 py-2 border-b border-[var(--admin-border,#292D35)] last:border-0">
      <span className="shrink-0 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
        {label}
      </span>
      <div className="min-w-0 text-sm text-[var(--admin-muted,#D4D4D4)] sm:text-right break-words">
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

  const resolveBranchId = (value) => {
    if (!value) return void 0;
    const byId = liveBranches.find((b) => b.id === value);
    if (byId) return byId.id;
    const byName = liveBranches.find(
      (b) =>
        b.name?.toLowerCase() === String(value).toLowerCase() ||
        b.shortName?.toLowerCase() === String(value).toLowerCase() ||
        b.branchCode?.toLowerCase() === String(value).toLowerCase()
    );
    return byName?.id || value;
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
  const [variants, setVariants] = useState([]);
  const [addons, setAddons] = useState([]);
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
    const list = productListPrice(p);
    return {
      formData: {
        ...emptyForm,
        name: p.name || "",
        slug: p.slug || slugifyProduct(p.name),
        sku: p.sku || "",
        sort: String(p.displayOrder ?? p.sort ?? 1),
        description: p.description || "",
        category: p.categoryId || p.category || "",
        image: p.image || "",
        price: String(list || ""),
        discount: String(p.discountPercent ?? p.discount ?? 0),
        stockQuantity: String(p.stockQuantity ?? 100),
        calories: String(p.calories ?? 520),
        preparationTime: String(p.preparationTime ?? 15),
        recipe: p.recipe || "",
        notes: p.notes || "",
        allergens: (p.allergens || []).join(", "),
        availableFrom: p.availableFrom || "10:00",
        availableTo: p.availableTo || "23:00",
        availableDays: p.availableDays?.length ? [...p.availableDays] : [...ALL_DAYS],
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
          branchName ||
          liveBranches[0]?.name ||
          ""
      },
      variants: (p.variants || []).map(sanitizeVariantRow),
      addons: (p.addons || []).map(sanitizeAddonRow),
      ingredients: (p.ingredients || []).map(sanitizeIngredientRow)
    };
  };

  const buildPayload = (override = {}) => {
    const fd = override.formData || formData;
    const variantList = override.variants ?? variants;
    const addonList = override.addons ?? addons;
    const ingredientList = override.ingredients ?? ingredients;
    const allBranches = fd.showAllBranches === true;
    // API still expects a context branch even when showAllBranches is true
    const selectedBranchName = String(fd.branchName || "").trim();
    const selectedBranch = liveBranches.find(
      (branch) =>
        branch.name === selectedBranchName ||
        branch.id === selectedBranchName ||
        branch.shortName === selectedBranchName ||
        branch.branchCode === selectedBranchName
    );
    const resolvedBranchId =
      selectedBranch?.id ||
      resolveBranchId(selectedBranchName) ||
      override.branchId ||
      activeBranchId ||
      undefined;
    const price = parseFloat(fd.price) || 0;
    const discount = Math.min(100, Math.max(0, parseFloat(fd.discount) || 0));
    const displayOrder = Math.max(1, parseInt(fd.sort, 10) || 1);
    const tags = Array.from(new Set(fd.tags || []));
    const slug = fd.slug.trim() || slugifyProduct(fd.name) || fd.name.trim();
    const payloadVariants =
      variantList.length > 0
        ? variantList.map(sanitizeVariantRow)
        : [
            sanitizeVariantRow({
              name: "Regular",
              size: "Regular",
              portion: "1 person",
              price,
              discount,
              sku: `${fd.sku || "SKU"}-R`,
              isActive: true
            })
          ];
    return {
      frontendDomainUrl: getFrontendDomainUrl(),
      showAllBranches: allBranches,
      branchId: resolvedBranchId,
      branchName:
        selectedBranchName ||
        selectedBranch?.name ||
        liveBranches.find((b) => b.id === resolvedBranchId)?.name ||
        "",
      name: fd.name.trim(),
      slug,
      sku: fd.sku.trim(),
      categoryId: fd.category,
      description: fd.description.trim(),
      image: fd.image.trim(),
      price,
      discount,
      availabilityStatus: fd.availabilityStatus || "available",
      availableDays: fd.availableDays,
      availableFrom: fd.availableFrom || "10:00",
      availableTo: fd.availableTo || "23:00",
      stockQuantity: parseInt(fd.stockQuantity, 10) || 0,
      calories: parseInt(fd.calories, 10) || 0,
      preparationTime: parseInt(fd.preparationTime, 10) || 15,
      recipe: fd.recipe.trim(),
      notes: fd.notes.trim(),
      allergens: fd.allergens
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      isFeatured: fd.isFeatured === true || tags.includes("featured"),
      isRecommended: fd.isRecommended === true || tags.includes("recommended"),
      isActive: fd.isActive !== false,
      displayOrder,
      tags,
      variants: payloadVariants,
      addons: addonList.map(sanitizeAddonRow),
      ingredients: ingredientList.map(sanitizeIngredientRow)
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
      branchName: branchName || liveBranches[0]?.name || "",
      variantPrice: "",
      variantDiscount: "0"
    });
    setVariants([]);
    setAddons([]);
    setIngredients([]);
    setEditingProduct(null);
    setSlugTouched(false);
    setIsEditorOpen(true);
    scrollEditorTop();
  };

  const handleOpenEdit = (p) => {
    const snap = snapshotFromProduct(p);
    setFormData(snap.formData);
    setVariants(snap.variants);
    setAddons(snap.addons);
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
    if (String(formData.price).trim() === "") {
      addToast("Validation Error", "List price is required.", "error");
      return;
    }
    if (!String(formData.branchName || "").trim()) {
      addToast("Branch Required", "Select a branch context for this product.", "error");
      return;
    }
    if (formData.availableDays.length === 0) {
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
    const payload = buildPayload();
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
    const payload = buildPayload({
      ...snap,
      formData: { ...snap.formData, isActive: nextActive },
      branchId: product.branchId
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

  const addVariant = () => {
    if (!formData.variantName.trim()) return;
    const price =
      parseFloat(formData.variantPrice) ||
      parseFloat(formData.price) ||
      0;
    const discount = Math.min(
      100,
      Math.max(0, parseFloat(formData.variantDiscount) || parseFloat(formData.discount) || 0)
    );
    setVariants((prev) => [
      ...prev,
      sanitizeVariantRow({
        name: formData.variantName.trim(),
        size: formData.variantSize.trim() || formData.variantName.trim(),
        portion: formData.variantPortion.trim() || "1 person",
        price,
        discount,
        sku: formData.variantSku.trim() || `${formData.sku || "SKU"}-${prev.length + 1}`,
        isActive: formData.variantIsActive !== false
      })
    ]);
    setFormData((prev) => ({
      ...prev,
      variantName: "",
      variantSize: "Regular",
      variantPortion: "1 person",
      variantPrice: "",
      variantDiscount: prev.discount || "0",
      variantSku: "",
      variantIsActive: true
    }));
  };

  const addAddon = () => {
    if (!formData.addonName.trim()) return;
    setAddons((prev) => [
      ...prev,
      sanitizeAddonRow({
        name: formData.addonName.trim(),
        price: parseFloat(formData.addonPrice) || 0,
        maxQuantity: formData.addonMaxQuantity,
        isRequired: formData.addonIsRequired === true,
        isActive: formData.addonIsActive !== false
      })
    ]);
    setFormData((prev) => ({
      ...prev,
      addonName: "",
      addonPrice: "",
      addonMaxQuantity: "",
      addonIsRequired: false,
      addonIsActive: true
    }));
  };

  const updateAddonAt = (index, key, value) => {
    setAddons((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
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
  const previewListPrice = parseFloat(formData.price) || 0;
  const previewDiscountPct = Math.min(100, Math.max(0, parseFloat(formData.discount) || 0));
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
    return (
      <div className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-x-6">
          <FieldRow label="Product ID">{product.id || "—"}</FieldRow>
          <FieldRow label="Merchant ID">{product.merchantId || "—"}</FieldRow>
          <FieldRow label="SKU">{product.sku || "—"}</FieldRow>
          <FieldRow label="Slug">/{product.slug || "—"}</FieldRow>
          <FieldRow label="Display order">{product.displayOrder ?? product.sort ?? "—"}</FieldRow>
          <FieldRow label="Category">{categoryObj?.name || product.categoryName || product.category || "—"}</FieldRow>
          <FieldRow label="Branch">{productBranchLabel(product)}</FieldRow>
          <FieldRow label="All Branches">{product.showAllBranches ? "Yes" : "No"}</FieldRow>
          <FieldRow label="Active">{isProductActive(product) ? "Yes" : "No"}</FieldRow>
          <FieldRow label="Featured">{product.isFeatured ? "Yes" : "No"}</FieldRow>
          <FieldRow label="Recommended">{product.isRecommended ? "Yes" : "No"}</FieldRow>
          <FieldRow label="Availability">{product.availabilityStatus || "—"}</FieldRow>
          <FieldRow label="In stock">{product.inStock === false ? "No" : "Yes"}</FieldRow>
          <FieldRow label="Created">{createdMeta.full}</FieldRow>
          <FieldRow label="Updated">{updatedMeta.full}</FieldRow>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Description
          </p>
          <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">
            {product.description || "—"}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <MetaChip label="List price" value={formatPrice(list)} />
          <MetaChip label="Final price" value={formatPrice(final)} />
          <MetaChip label="Discount %" value={`${pct}%`} />
          <MetaChip label="Discount amt" value={formatPrice(product.discountAmount || Math.max(0, list - final))} />
          <MetaChip label="Stock" value={product.stockQuantity ?? 0} />
          <MetaChip label="Calories" value={product.calories ?? "—"} />
          <MetaChip label="Prep (min)" value={product.preparationTime ?? "—"} />
          <MetaChip label="Rating" value={product.rating ?? "—"} />
          <MetaChip label="Reviews" value={product.reviewsCount ?? 0} />
          <MetaChip
            label="Window"
            value={
              product.availableFrom || product.availableTo
                ? `${product.availableFrom || "—"} – ${product.availableTo || "—"}`
                : "—"
            }
          />
          <MetaChip
            label="Branches"
            value={
              product.showAllBranches
                ? `All (${productBranchNames(product).length || "—"})`
                : productBranchNames(product).length || 1
            }
          />
        </div>

        {productBranchNames(product).length > 0 ? (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Branch list
            </p>
            <div className="flex flex-wrap gap-1.5">
              {productBranchNames(product).map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#FF5A1F]/20 bg-[#FF5A1F]/10 px-2 py-1 text-[10px] font-bold text-[#FF5A1F]"
                >
                  <MapPin className="h-3 w-3" />
                  {name}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Tags
          </p>
          <ProductTags product={product} />
        </div>

        {product.createdByProfile || product.createdByName ? (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Creator
            </p>
            <ProductCreatorCard product={product} onOpen={() => setDetailProduct(product)} />
          </div>
        ) : null}

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Available days
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(product.availableDays || []).length === 0 ? (
              <span className="text-xs text-[var(--admin-faint,#737373)]">—</span>
            ) : (
              (product.availableDays || []).map((day) => (
                <span
                  key={day}
                  className="rounded-md bg-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_12%,transparent)] px-2 py-1 text-[10px] font-bold capitalize text-[var(--color-admin-accent,#FF5A1F)]"
                >
                  {String(day).slice(0, 3)}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className={`${SURFACE} p-3`}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Allergens
            </p>
            <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">
              {(product.allergens || []).join(", ") || "None listed"}
            </p>
          </div>
          <div className={`${SURFACE} p-3`}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Recipe
            </p>
            <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">{product.recipe || "—"}</p>
          </div>
          <div className={`${SURFACE} p-3 sm:col-span-2`}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Notes
            </p>
            <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">{product.notes || "—"}</p>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div className={`${SURFACE} p-3`}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Variants ({(product.variants || []).length})
            </p>
            {(product.variants || []).length === 0 ? (
              <p className="text-xs text-[var(--admin-faint,#737373)]">None</p>
            ) : (
              <ul className="space-y-1.5">
                {(product.variants || []).map((v, i) => {
                  const vFinal = v.finalPrice ?? computeFinalPrice(v.price, v.discount ?? 0);
                  const vPct = Number(v.discount ?? v.discountPercent ?? 0) || 0;
                  return (
                    <li key={`${v.sku || v.name}-${i}`} className="text-xs text-[var(--admin-muted,#D4D4D4)]">
                      <span className="font-bold text-[var(--admin-text,#fff)]">{v.name}</span>
                      {v.size ? ` · ${v.size}` : ""}
                      {v.portion ? ` · ${v.portion}` : ""}
                      {" — "}
                      {formatPrice(vFinal)}
                      {vPct > 0 ? ` (${vPct}% off · was ${formatPrice(v.price || 0)})` : ""}
                      {v.sku ? ` · ${v.sku}` : ""}
                      {v.isActive === false ? " · inactive" : ""}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className={`${SURFACE} p-3`}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Addons ({(product.addons || []).length})
            </p>
            {(product.addons || []).length === 0 ? (
              <p className="text-xs text-[var(--admin-faint,#737373)]">None</p>
            ) : (
              <ul className="space-y-1.5">
                {(product.addons || []).map((a, i) => (
                  <li key={`${a.name}-${i}`} className="text-xs text-[var(--admin-muted,#D4D4D4)]">
                    <span className="font-bold text-[var(--admin-text,#fff)]">{a.name}</span>
                    {" — "}
                    {formatPrice(a.price || 0)}
                    {a.maxQuantity ? ` · max ${a.maxQuantity}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={`${SURFACE} p-3`}>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Ingredients ({(product.ingredients || []).length})
            </p>
            {(product.ingredients || []).length === 0 ? (
              <p className="text-xs text-[var(--admin-faint,#737373)]">None</p>
            ) : (
              <ul className="space-y-1.5">
                {(product.ingredients || []).map((ing, i) => (
                  <li key={`${ing.name}-${i}`} className="text-xs text-[var(--admin-muted,#D4D4D4)]">
                    <span className="font-bold text-[var(--admin-text,#fff)]">{ing.name}</span>
                    {" — "}
                    {ing.quantity} {ing.unit}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {product.image ? (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Image URL
            </p>
            <p className="break-all text-[11px] text-[var(--admin-subtle,#A3A3A3)]">{product.image}</p>
          </div>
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
                <SectionHeader kicker="Basics" title="Name, slug & SKU" isLight={isLight} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={`text-xs font-bold sm:col-span-2 ${labelClass}`}>
                    Product Name *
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
                      placeholder="Zinger Burger"
                      className={INPUT}
                    />
                  </label>
                  <label className={`text-xs font-bold ${labelClass}`}>
                    Slug
                    <input
                      value={formData.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setFormData({ ...formData, slug: e.target.value });
                      }}
                      placeholder="zinger-burger"
                      className={INPUT}
                    />
                  </label>
                  <label className={`text-xs font-bold ${labelClass}`}>
                    SKU *
                    <input
                      required
                      value={formData.sku}
                      onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                      placeholder="ZB-001"
                      className={INPUT}
                    />
                    <span className="mt-1 block text-[10px] font-medium text-[var(--admin-faint,#737373)]">
                      Same SKU can be used on different branches. Duplicate SKU on the same branch is blocked.
                    </span>
                  </label>
                  <label className={`text-xs font-bold ${labelClass}`}>
                    Display Order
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
                <SectionHeader kicker="Pricing" title="List price & discount %" isLight={isLight} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    List Price *
                    <input
                      type="number"
                      required
                      min={0}
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                      className={INPUT}
                    />
                  </label>
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    Discount %
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={formData.discount}
                      onChange={(e) => setFormData({ ...formData, discount: e.target.value })}
                      className={INPUT}
                    />
                  </label>
                </div>
                <div className="rounded-xl border border-[#FF5A1F]/25 bg-[#FF5A1F]/10 px-3 py-2.5 text-sm">
                  <span className="text-[var(--admin-muted,#D4D4D4)]">Customer pays </span>
                  <span className="font-black text-white">{formatPrice(previewFinalPrice)}</span>
                  {previewDiscountPct > 0 ? (
                    <span className="ml-2 text-xs text-neutral-400 line-through">
                      {formatPrice(previewListPrice)}
                    </span>
                  ) : null}
                </div>
              </section>

              <section className="grid gap-4 border-t border-[var(--admin-border,#292D35)] pt-5 sm:grid-cols-3">
                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                  Stock Qty
                  <input
                    type="number"
                    min={0}
                    value={formData.stockQuantity}
                    onChange={(e) => setFormData({ ...formData, stockQuantity: e.target.value })}
                    className={INPUT}
                  />
                </label>
                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                  Calories
                  <input
                    type="number"
                    min={0}
                    value={formData.calories}
                    onChange={(e) => setFormData({ ...formData, calories: e.target.value })}
                    className={INPUT}
                  />
                </label>
                <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                  Prep (mins)
                  <input
                    type="number"
                    min={1}
                    value={formData.preparationTime}
                    onChange={(e) => setFormData({ ...formData, preparationTime: e.target.value })}
                    className={INPUT}
                  />
                </label>
              </section>

              <section className="space-y-4 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader kicker="Availability" title="Days, hours & status" isLight={isLight} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    From
                    <input
                      type="time"
                      value={formData.availableFrom}
                      onChange={(e) => setFormData({ ...formData, availableFrom: e.target.value })}
                      className={INPUT}
                    />
                  </label>
                  <label className="text-xs font-bold text-[var(--admin-muted,#D4D4D4)]">
                    To
                    <input
                      type="time"
                      value={formData.availableTo}
                      onChange={(e) => setFormData({ ...formData, availableTo: e.target.value })}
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

              <section className="space-y-4 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader kicker="Variants" title="Sizes & portions" isLight={isLight} />
                <div className="space-y-3">
                  {variants.map((v, i) => {
                    const vFinal = computeFinalPrice(v.price, v.discount ?? 0);
                    return (
                      <div
                        key={`variant-${i}-${v.sku || v.name}`}
                        className="rounded-xl border border-[#292D35] bg-[#14171C] p-3 space-y-2"
                      >
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          <input
                            value={v.name}
                            onChange={(e) => updateVariantAt(i, "name", e.target.value)}
                            placeholder="Name"
                            className={INPUT}
                          />
                          <input
                            value={v.size}
                            onChange={(e) => updateVariantAt(i, "size", e.target.value)}
                            placeholder="Size"
                            className={INPUT}
                          />
                          <input
                            value={v.portion}
                            onChange={(e) => updateVariantAt(i, "portion", e.target.value)}
                            placeholder="Portion"
                            className={INPUT}
                          />
                          <input
                            type="number"
                            min={0}
                            value={v.price}
                            onChange={(e) => updateVariantAt(i, "price", parseFloat(e.target.value) || 0)}
                            placeholder="Price"
                            className={INPUT}
                          />
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={v.discount ?? 0}
                            onChange={(e) => updateVariantAt(i, "discount", parseFloat(e.target.value) || 0)}
                            placeholder="Discount %"
                            className={INPUT}
                          />
                          <input
                            value={v.sku}
                            onChange={(e) => updateVariantAt(i, "sku", e.target.value)}
                            placeholder="SKU"
                            className={INPUT}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-neutral-400">
                            Final: <span className="font-bold text-white">{formatPrice(vFinal)}</span>
                          </span>
                          <label className="inline-flex items-center gap-2 text-neutral-300">
                            <input
                              type="checkbox"
                              checked={v.isActive !== false}
                              onChange={(e) => updateVariantAt(i, "isActive", e.target.checked)}
                              className="rounded text-[#FF5A1F]"
                            />
                            Active
                          </label>
                          <button
                            type="button"
                            onClick={() => setVariants((prev) => prev.filter((_, idx) => idx !== i))}
                            className="font-bold text-red-400"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="rounded-xl border border-dashed border-[#343943] p-3 space-y-2">
                  <p className="text-[11px] font-bold text-neutral-400">Add variant</p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    <input
                      placeholder="Name"
                      value={formData.variantName}
                      onChange={(e) => setFormData({ ...formData, variantName: e.target.value })}
                      className={INPUT}
                    />
                    <input
                      placeholder="Size"
                      value={formData.variantSize}
                      onChange={(e) => setFormData({ ...formData, variantSize: e.target.value })}
                      className={INPUT}
                    />
                    <input
                      placeholder="Portion"
                      value={formData.variantPortion}
                      onChange={(e) => setFormData({ ...formData, variantPortion: e.target.value })}
                      className={INPUT}
                    />
                    <input
                      type="number"
                      placeholder="Price"
                      value={formData.variantPrice}
                      onChange={(e) => setFormData({ ...formData, variantPrice: e.target.value })}
                      className={INPUT}
                    />
                    <input
                      type="number"
                      placeholder="Discount %"
                      value={formData.variantDiscount}
                      onChange={(e) => setFormData({ ...formData, variantDiscount: e.target.value })}
                      className={INPUT}
                    />
                    <input
                      placeholder="SKU"
                      value={formData.variantSku}
                      onChange={(e) => setFormData({ ...formData, variantSku: e.target.value })}
                      className={INPUT}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={addVariant}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#252830] px-3 py-1.5 text-xs font-bold text-neutral-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add variant
                  </button>
                </div>
              </section>

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader kicker="Addons" title="Optional extras" isLight={isLight} />
                {addons.map((a, i) => (
                  <div key={`addon-${i}`} className="grid gap-2 rounded-xl border border-[#292D35] bg-[#14171C] p-3 sm:grid-cols-4">
                    <input value={a.name} onChange={(e) => updateAddonAt(i, "name", e.target.value)} className={INPUT} />
                    <input
                      type="number"
                      value={a.price}
                      onChange={(e) => updateAddonAt(i, "price", parseFloat(e.target.value) || 0)}
                      className={INPUT}
                    />
                    <input
                      type="number"
                      min={1}
                      value={a.maxQuantity ?? ""}
                      onChange={(e) => updateAddonAt(i, "maxQuantity", parseInt(e.target.value, 10) || void 0)}
                      placeholder="Max qty"
                      className={INPUT}
                    />
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={a.isRequired === true}
                          onChange={(e) => updateAddonAt(i, "isRequired", e.target.checked)}
                        />
                        Required
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={a.isActive !== false}
                          onChange={(e) => updateAddonAt(i, "isActive", e.target.checked)}
                        />
                        Active
                      </label>
                      <button type="button" onClick={() => setAddons((p) => p.filter((_, idx) => idx !== i))} className="text-red-400 font-bold">
                        ×
                      </button>
                    </div>
                  </div>
                ))}
                <div className="grid gap-2 sm:grid-cols-3">
                  <input
                    placeholder="Addon name"
                    value={formData.addonName}
                    onChange={(e) => setFormData({ ...formData, addonName: e.target.value })}
                    className={INPUT}
                  />
                  <input
                    type="number"
                    placeholder="Price"
                    value={formData.addonPrice}
                    onChange={(e) => setFormData({ ...formData, addonPrice: e.target.value })}
                    className={INPUT}
                  />
                  <input
                    type="number"
                    placeholder="Max qty"
                    value={formData.addonMaxQuantity}
                    onChange={(e) => setFormData({ ...formData, addonMaxQuantity: e.target.value })}
                    className={INPUT}
                  />
                </div>
                <div className="flex flex-wrap gap-4 text-[11px]">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={formData.addonIsRequired}
                      onChange={(e) => setFormData({ ...formData, addonIsRequired: e.target.checked })}
                    />
                    Required default
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={formData.addonIsActive}
                      onChange={(e) => setFormData({ ...formData, addonIsActive: e.target.checked })}
                    />
                    Active default
                  </label>
                </div>
                <button type="button" onClick={addAddon} className="text-xs font-bold text-[#FF5A1F]">
                  + Add addon
                </button>
              </section>

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <SectionHeader kicker="Ingredients" title="Recipe breakdown" isLight={isLight} />
                {ingredients.map((ing, i) => (
                  <div key={`ing-${i}`} className="grid gap-2 sm:grid-cols-4 rounded-xl border border-[#292D35] bg-[#14171C] p-3">
                    <input value={ing.name} onChange={(e) => updateIngredientAt(i, "name", e.target.value)} className={INPUT} />
                    <input
                      type="number"
                      value={ing.quantity}
                      onChange={(e) => updateIngredientAt(i, "quantity", parseFloat(e.target.value) || 0)}
                      className={INPUT}
                    />
                    <input value={ing.unit} onChange={(e) => updateIngredientAt(i, "unit", e.target.value)} className={INPUT} />
                    <button type="button" onClick={() => setIngredients((p) => p.filter((_, idx) => idx !== i))} className="text-red-400 font-bold text-xs">
                      Remove
                    </button>
                  </div>
                ))}
                <div className="grid grid-cols-3 gap-2">
                  <input
                    placeholder="Name"
                    value={formData.ingredientName}
                    onChange={(e) => setFormData({ ...formData, ingredientName: e.target.value })}
                    className={INPUT}
                  />
                  <input
                    type="number"
                    placeholder="Qty"
                    value={formData.ingredientQty}
                    onChange={(e) => setFormData({ ...formData, ingredientQty: e.target.value })}
                    className={INPUT}
                  />
                  <input
                    placeholder="Unit"
                    value={formData.ingredientUnit}
                    onChange={(e) => setFormData({ ...formData, ingredientUnit: e.target.value })}
                    className={INPUT}
                  />
                </div>
                <button type="button" onClick={addIngredient} className="text-xs font-bold text-[#FF5A1F]">
                  + Add ingredient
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
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#191B20)] shadow-2xl animate-in slide-in-from-bottom-4 sm:rounded-2xl sm:zoom-in-95">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--admin-border,#292D35)] p-4 sm:p-5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-admin-accent,#FF5A1F)]">
                  Full product details
                </p>
                <h3 className="truncate text-lg font-black text-[var(--admin-text,#fff)]">
                  {detailProduct.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--admin-border,#292D35)] text-[var(--admin-subtle,#A3A3A3)] hover:text-[var(--admin-text,#fff)]"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {detailProduct.image ? (
              <div className="relative max-h-48 w-full shrink-0 overflow-hidden border-b border-[var(--admin-border,#292D35)]">
                <img src={detailProduct.image} alt={detailProduct.name} className="h-full w-full object-cover" />
              </div>
            ) : null}
            <div className="overflow-y-auto p-4 sm:p-5">{renderProductDetailBody(detailProduct)}</div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--admin-border,#292D35)] p-4">
              <button
                type="button"
                onClick={() => {
                  const current = detailProduct;
                  setDetailProduct(null);
                  askConfirm("edit", current);
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--color-admin-accent,#FF5A1F)] px-4 py-2 text-sm font-bold text-white"
              >
                <Edit2 className="h-4 w-4" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--admin-border,#292D35)] px-4 py-2 text-sm font-bold text-[var(--admin-muted,#D4D4D4)]"
              >
                Close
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
