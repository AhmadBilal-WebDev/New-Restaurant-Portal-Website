import { useEffect, useMemo, useRef, useState } from "react";
import { useRestaurant } from '@/contexts/RestaurantContext';
import { useBranchScope } from '@/shared/lib/useBranchScope';
import { CatalogImageField } from '@/dashboard_components/Layout/CatalogImageField';
import { getOwnerProfile } from '@/shared/lib/ownerProfile';
import {
  apiMessage,
  CATALOG_TAGS,
  categoryTagLabel,
  createCategory,
  deleteCategory,
  getCategories,
  getFrontendDomainUrl,
  updateCategory
} from '@/shared/lib/catalogApi';
import {
  Plus,
  Edit2,
  Trash2,
  Layers,
  Loader2,
  Power,
  CheckCircle2,
  Ban,
  Package,
  FolderOpen,
  ImageIcon,
  Tag,
  Search,
  LayoutGrid,
  List,
  CalendarDays,
  CalendarRange,
  MapPin,
  ArrowLeft,
  Check,
  Eye,
  Sparkles,
  Star,
  Clock,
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
const SURFACE =
  "rounded-2xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#14171C)]";
const INPUT =
  "mt-1.5 w-full rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0F1217)] px-3.5 py-2.5 text-sm text-[var(--admin-text,#fff)] placeholder:text-[var(--admin-faint,#737373)] focus:border-[var(--color-admin-accent,#FF5A1F)] focus:outline-none focus:ring-[3px] focus:ring-[color-mix(in_srgb,var(--color-admin-accent,#FF5A1F)_15%,transparent)] transition-all";

function parseCategoryDate(value) {
  if (value === void 0 || value === null || value === "") return null;
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function formatCategoryDateTime(value) {
  const date = parseCategoryDate(value);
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

function creatorRoleLabel(category) {
  const profile = category?.createdByProfile || {};
  const role =
    profile.roleName ||
    category?.createdByRole ||
    profile.accountType ||
    category?.createdByType ||
    "";
  const staffType = profile.staffType || category?.createdByStaffType || "";
  if (!role && !staffType) return "Unknown";
  if (staffType && role && staffType.toLowerCase() !== role.toLowerCase()) {
    return `${role}`;
  }
  return role || staffType;
}

function creatorTypeBadge(category) {
  const type = String(
    category?.createdByProfile?.accountType || category?.createdByType || ""
  ).toLowerCase();
  if (type === "owner") return { label: "Owner", className: "bg-amber-500/15 text-amber-300 border-amber-500/25" };
  if (type === "staff" || type === "manager") {
    return { label: creatorRoleLabel(category) || "Staff", className: "bg-sky-500/15 text-sky-300 border-sky-500/25" };
  }
  return {
    label: creatorRoleLabel(category) || "User",
    className: "bg-[#252830] text-neutral-300 border-[#292D35]"
  };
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

function CategoryTags({ category, limit = 0, singleRow = false, stacked = false }) {
  const details =
    Array.isArray(category?.tagDetails) && category.tagDetails.length
      ? category.tagDetails
      : (category?.tags || []).map((tag) => {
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
          title={`${remaining} more tags in details`}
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

function CategoryCreatorCard({ category, onOpen, compact = false }) {
  const profile = category?.createdByProfile || {};
  const badge = creatorTypeBadge(category);
  const typeLabel =
    profile.accountType ||
    category?.createdByType ||
    profile.staffType ||
    badge.label ||
    "User";
  if (compact) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full min-w-0 items-center gap-2 rounded-xl border border-[#292D35] bg-[#14171C] px-2.5 py-2 text-left transition-colors hover:border-[#FF5A1F]/35 cursor-pointer"
      >
        <CreatorAvatar profile={profile} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate text-[11px] font-bold text-white">
              {profile.name || category?.createdByName || "Unknown"}
            </span>
            <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-black capitalize ${badge.className}`}>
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
      className="w-full rounded-xl border border-[#292D35] bg-[#14171C] p-3 text-left transition-colors hover:border-[#FF5A1F]/35 cursor-pointer"
    >
      <div className="flex items-center gap-2.5">
        <CreatorAvatar profile={profile} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-xs font-black text-white">
              {profile.name || category?.createdByName || "Unknown"}
            </span>
            <span className={`rounded-md border px-1.5 py-0.5 text-[9px] font-black capitalize ${badge.className}`}>
              {typeLabel}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

function slugifyCategory(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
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

function MetaChip({ label, value }) {
  const text = value == null || value === "" ? "—" : String(value);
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

const CategoriesPage = () => {
  const { categories, setCategories, products, addToast, adminTheme } = useRestaurant();
  const isLight = adminTheme === "light";
  const isDark = !isLight;
  const pageText = isDark ? "text-white" : "text-[#111827]";
  const { primaryBranchId, liveBranches, isAllBranches, activeBranchFilter } = useBranchScope();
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
        b.name.toLowerCase() === value.toLowerCase() ||
        b.shortName?.toLowerCase() === value.toLowerCase() ||
        b.branchCode?.toLowerCase() === value.toLowerCase()
    );
    return byName?.id || value;
  };
  const categoryBranches = (category) =>
    Array.isArray(category?.branches) && category.branches.length
      ? category.branches
      : category?.branchId || category?.branchName
        ? [
            {
              id: category.branchId || category.branchName,
              name: category.branchName || category.branchId
            }
          ]
        : [];
  const categoryBranchName = (category) => {
    if (category?.showAllBranches) return "All Branches";
    const names = categoryBranches(category)
      .map((branch) => branch.name || liveBranches.find((b) => b.id === branch.id)?.name || "")
      .filter(Boolean);
    if (names.length) return names.join(", ");
    return (
      liveBranches.find(
        (branch) => branch.id === category?.branchId || branch.name === category?.branchId
      )?.name ||
      category?.branchName ||
      branchName ||
      "—"
    );
  };
  const categoryMatchesActiveBranch = (category) => {
    if (isAllBranches || category?.showAllBranches) return true;
    const filterId = activeBranchFilter || activeBranchId;
    const branches = categoryBranches(category);
    if (branches.length) {
      return branches.some((branch) => {
        const resolved = resolveBranchId(branch.id || branch.name);
        return (
          resolved === filterId ||
          branch.id === filterId ||
          branch.name === branchName ||
          branch.id === branchName
        );
      });
    }
    const resolved = resolveBranchId(category?.branchId || category?.branchName);
    return (
      resolved === filterId ||
      category?.branchId === branchName ||
      category?.branchName === branchName
    );
  };
  const visibleCategories = categories.filter((c) => categoryMatchesActiveBranch(c));
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [detailCategory, setDetailCategory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [togglingCategoryId, setTogglingCategoryId] = useState("");
  const [frontendDomainUrl, setFrontendDomainUrl] = useState(getFrontendDomainUrl);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("cards");
  const [slugTouched, setSlugTouched] = useState(false);
  const loadingRef = useRef(false);
  const lastCategoriesQueryRef = useRef("");
  const categoriesRequestIdRef = useRef(0);
  const frontendDomainUrlRef = useRef(frontendDomainUrl);
  const editorTopRef = useRef(null);
  const resolveFrontendDomainUrl = async () => {
    const result = await getOwnerProfile();
    if (result.ok && result.data && typeof result.data === "object") {
      const raw = result.data;
      const nested = raw.profile ?? raw.data ?? raw.owner;
      const profile = nested && typeof nested === "object" ? nested : raw;
      const profileDomain = profile.frontendDomainUrl;
      if (typeof profileDomain === "string" && profileDomain.trim()) {
        const resolved = profileDomain.trim().replace(/\/$/, "");
        frontendDomainUrlRef.current = resolved;
        setFrontendDomainUrl(resolved);
        return resolved;
      }
    }
    return frontendDomainUrlRef.current;
  };
  const [formData, setFormData] = useState({
    name: "",
    slug: "",
    description: "",
    image: "",
    sort: 1,
    isActive: true,
    isFeatured: false,
    showAllBranches: false,
    branchName: "",
    tags: []
  });

  const closeEditor = () => {
    if (saving) return;
    setIsEditorOpen(false);
    setEditingCategory(null);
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
        isFeatured: tags.includes("featured")
      };
    });
  };

  const buildPayload = () => {
    const allBranches = formData.showAllBranches === true;
    const selectedBranchName = allBranches ? "" : String(formData.branchName || "").trim();
    const selectedBranch = liveBranches.find(
      (branch) =>
        branch.name === selectedBranchName ||
        branch.id === selectedBranchName ||
        branch.shortName === selectedBranchName ||
        branch.branchCode === selectedBranchName
    );
    const sort = Math.max(1, Number(formData.sort) || 1);
    const tags = Array.from(new Set(formData.tags || []));
    const slug = formData.slug.trim() || slugifyCategory(formData.name) || formData.name.trim();
    return {
      frontendDomainUrl: frontendDomainUrlRef.current,
      showAllBranches: allBranches,
      branchId: allBranches ? undefined : selectedBranch?.id || resolveBranchId(selectedBranchName) || undefined,
      branchName: selectedBranchName,
      name: formData.name.trim(),
      slug,
      description: formData.description.trim(),
      image: formData.image.trim(),
      displayOrder: sort,
      sort,
      isActive: formData.isActive,
      isFeatured: formData.isFeatured || tags.includes("featured"),
      tags
    };
  };
  const buildCategoriesQuery = () => {
    const scopedBranchId = activeBranchId || resolveBranchId(branchName) || "";
    const domain = frontendDomainUrlRef.current || "";
    if (isAllBranches) {
      return {
        key: `all|${domain}`,
        params: {
          frontendDomainUrl: domain,
          showAllBranches: true
        }
      };
    }
    return {
      key: `${scopedBranchId}|${branchName}|${domain}`,
      params: {
        frontendDomainUrl: domain,
        showAllBranches: false,
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        ...(branchName ? { branchName } : {})
      }
    };
  };

  const loadCategories = async ({ force = false } = {}) => {
    const { key, params } = buildCategoriesQuery();
    if (!params.frontendDomainUrl) return;
    if (!isAllBranches && !params.branchId && !params.branchName) return;
    if (!force && lastCategoriesQueryRef.current === key) return;
    if (loadingRef.current && !force) return;

    const requestId = categoriesRequestIdRef.current + 1;
    categoriesRequestIdRef.current = requestId;
    loadingRef.current = true;
    setLoading(true);
    try {
      const result = await getCategories(params);
      if (requestId !== categoriesRequestIdRef.current) return;
      if (result.ok) {
        const mapped = result.categories.map((cat) => ({
          ...cat,
          branchId: resolveBranchId(cat.branchId) || cat.branchId,
          branches: Array.isArray(cat.branches)
            ? cat.branches.map((branch) => ({
                ...branch,
                id: resolveBranchId(branch.id) || branch.id
              }))
            : cat.branches
        }));
        setCategories(mapped);
        lastCategoriesQueryRef.current = key;
      } else {
        addToast("Load Failed", apiMessage(result.data, "Categories could not be loaded."), "error");
      }
    } finally {
      if (requestId === categoriesRequestIdRef.current) {
        setLoading(false);
        loadingRef.current = false;
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await resolveFrontendDomainUrl();
      if (cancelled) return;
      // Wait until branch list settles so we don't fetch empty then refetch.
      if (!isAllBranches && liveBranches.length === 0) return;
      if (!isAllBranches && !activeBranchId && !branchName) return;
      await loadCategories();
    })();
    return () => {
      cancelled = true;
    };
  }, [branchName, activeBranchId, isAllBranches, liveBranches.length]);
  const handleOpenAdd = () => {
    const defaultBranch = !isAllBranches && branchName ? branchName : liveBranches[0]?.name || "";
    setFormData({
      name: "",
      slug: "",
      description: "",
      image: "",
      sort: visibleCategories.length + 1,
      isActive: true,
      isFeatured: false,
      showAllBranches: isAllBranches,
      branchName: isAllBranches ? "" : defaultBranch,
      tags: []
    });
    setSlugTouched(false);
    setEditingCategory(null);
    setIsEditorOpen(true);
    requestAnimationFrame(() => editorTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const handleOpenEdit = (c) => {
    const tags = Array.isArray(c.tags) ? [...c.tags] : [];
    const firstBranch = categoryBranches(c)[0];
    const catBranch =
      firstBranch?.name ||
      liveBranches.find((branch) => branch.id === firstBranch?.id)?.name ||
      "";
    setFormData({
      name: c.name,
      slug: c.slug || slugifyCategory(c.name),
      description: c.description || "",
      image: c.image || "",
      sort: c.order ?? c.displayOrder ?? 1,
      isActive: c.isActive !== false,
      isFeatured: c.isFeatured === true || tags.includes("featured"),
      showAllBranches: c.showAllBranches === true,
      branchName: c.showAllBranches === true ? "" : catBranch || branchName || liveBranches[0]?.name || "",
      tags
    });
    setSlugTouched(Boolean(c.slug));
    setEditingCategory(c);
    setIsEditorOpen(true);
    requestAnimationFrame(() => editorTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const handleSave = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      addToast("Validation Error", "Category name is required.", "error");
      return;
    }
    if (!formData.showAllBranches && !String(formData.branchName || "").trim()) {
      addToast("Branch Required", "Select a branch, or choose All Branches.", "error");
      return;
    }
    if (!formData.image.trim()) {
      addToast("Image Required", "Upload a category banner before saving.", "error");
      return;
    }
    setSaving(true);
    const payload = buildPayload();
    const result = editingCategory ? await updateCategory(editingCategory.id, payload) : await createCategory(payload);
    setSaving(false);
    if (!result.ok) {
      addToast("Save Failed", apiMessage(result.data, "Category could not be saved."), "error");
      return;
    }
    await loadCategories({ force: true });
    addToast(
      editingCategory ? "Category Updated" : "Category Added",
      `${formData.name} saved successfully.`,
      "success"
    );
    closeEditor();
  };
  const askConfirm = (type, category) => {
    if (!category) return;
    setConfirmAction({ type, category });
  };

  const closeConfirm = () => {
    if (confirmBusy) return;
    setConfirmAction(null);
  };

  const handleToggleActive = async (cat) => {
    if (togglingCategoryId) return;
    const nextActive = cat.isActive === false;
    setTogglingCategoryId(cat.id);
    const payload = {
      frontendDomainUrl: frontendDomainUrlRef.current,
      showAllBranches: cat.showAllBranches === true,
      name: cat.name,
      branchName: cat.showAllBranches === true ? "" : categoryBranchName(cat),
      description: cat.description || "",
      image: cat.image,
      sort: cat.order ?? 1,
      isActive: nextActive,
      tags: cat.tags || []
    };
    const result = await updateCategory(cat.id, payload);
    setTogglingCategoryId("");
    if (!result.ok) {
      addToast("Update Failed", apiMessage(result.data, "Status could not be updated."), "error");
      return false;
    }
    setCategories((prev) =>
      prev.map((item) => (item.id === cat.id ? { ...item, isActive: nextActive } : item))
    );
    setDetailCategory((prev) =>
      prev?.id === cat.id ? { ...prev, isActive: nextActive } : prev
    );
    addToast("Status Updated", `${cat.name} is now ${nextActive ? "active" : "inactive"}.`, "info");
    return true;
  };

  const handleConfirmDelete = async (cat) => {
    if (!cat) return false;
    const result = await deleteCategory(cat.id, frontendDomainUrlRef.current);
    if (!result.ok) {
      addToast("Delete Failed", apiMessage(result.data, "Category could not be deleted."), "error");
      return false;
    }
    await loadCategories({ force: true });
    addToast("Category Deleted", `${cat.name} removed.`, "info");
    if (detailCategory?.id === cat.id) setDetailCategory(null);
    return true;
  };

  const handleConfirmYes = async () => {
    if (!confirmAction || confirmBusy) return;
    const { type, category } = confirmAction;
    setConfirmBusy(true);
    try {
      if (type === "edit") {
        setConfirmAction(null);
        handleOpenEdit(category);
        return;
      }
      if (type === "toggle") {
        await handleToggleActive(category);
        setConfirmAction(null);
        return;
      }
      if (type === "delete") {
        const ok = await handleConfirmDelete(category);
        if (ok) setConfirmAction(null);
      }
    } finally {
      setConfirmBusy(false);
    }
  };
  const filteredCategories = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return visibleCategories.filter((cat) => {
      const isActive = cat.isActive !== false;
      if (statusFilter === "active" && !isActive) return false;
      if (statusFilter === "inactive" && isActive) return false;
      if (!query) return true;
      const branchLabel = categoryBranchName(cat).toLowerCase();
      return cat.name.toLowerCase().includes(query) || (cat.description || "").toLowerCase().includes(query) || branchLabel.includes(query);
    });
  }, [visibleCategories, searchQuery, statusFilter, liveBranches, branchName]);
  const stats = useMemo(() => {
    const total = visibleCategories.length;
    const active = visibleCategories.filter((c) => c.isActive !== false).length;
    const blocked = total - active;
    const withImage = visibleCategories.filter((c) => Boolean(c.image)).length;
    const tagged = visibleCategories.filter((c) => (c.tags || []).length > 0).length;
    const productCounts = visibleCategories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      count: products.filter((p) => p.category === cat.id).length,
      isActive: cat.isActive !== false
    }));
    const totalProducts = productCounts.reduce((sum, row) => sum + row.count, 0);
    const emptyCategories = productCounts.filter((row) => row.count === 0).length;
    const topByProducts = [...productCounts].sort((a, b) => b.count - a.count).slice(0, 5);
    const maxProductCount = Math.max(...topByProducts.map((row) => row.count), 1);
    const activePct = total > 0 ? Math.round(active / total * 100) : 0;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = now.getDay();
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const postedAt = (cat) => parseCategoryDate(cat?.createdAt || cat?.updatedAt);
    const countSince = (start) =>
      visibleCategories.filter((cat) => {
        const date = postedAt(cat);
        return date && date >= start;
      }).length;

    return {
      total,
      active,
      blocked,
      withImage,
      tagged,
      totalProducts,
      emptyCategories,
      topByProducts,
      maxProductCount,
      activePct,
      postedToday: countSince(startOfToday),
      postedWeek: countSince(startOfWeek),
      postedMonth: countSince(startOfMonth),
      postedYear: countSince(startOfYear)
    };
  }, [visibleCategories, products]);
  const donutStyle = {
    background: `conic-gradient(#00D084 0% ${stats.activePct}%, #EF4444 ${stats.activePct}% 100%)`
  };
  const inputClass = INPUT;
  const previewBranchLabel = formData.showAllBranches
    ? "All branches"
    : formData.branchName || "Select branch";

  const renderCategoryDetailBody = (category) => {
    const profile = category?.createdByProfile || {};
    const badge = creatorTypeBadge(category);
    const posted = formatCategoryDateTime(category?.createdAt);
    const updated = formatCategoryDateTime(category?.updatedAt);
    const branches = categoryBranches(category);
    const linkedProducts = products.filter((p) => p.category === category.id);
    const itemCount =
      typeof category.itemCount === "number" ? category.itemCount : linkedProducts.length;

    return (
      <div className="space-y-5">
        {category.image ? (
          <div className="relative overflow-hidden rounded-2xl border border-[var(--admin-border,#292D35)]">
            <img
              src={category.image}
              alt={category.name}
              className="h-44 w-full object-cover sm:h-52"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-4">
              <p className="text-[10px] font-black uppercase tracking-wider text-[#FF5A1F]">
                {category.showAllBranches ? "All Branches" : categoryBranchName(category)}
              </p>
              <h4 className="text-lg font-black text-white">{category.name}</h4>
            </div>
          </div>
        ) : null}

        <div className="grid gap-x-6 sm:grid-cols-2">
          <FieldRow label="Category ID">{category.id || "—"}</FieldRow>
          <FieldRow label="Merchant ID">{category.merchantId || "—"}</FieldRow>
          <FieldRow label="Slug">{category.slug || "—"}</FieldRow>
          <FieldRow label="Sort / Order">{category.order ?? category.displayOrder ?? "—"}</FieldRow>
          <FieldRow label="Active">{category.isActive !== false ? "Yes" : "No"}</FieldRow>
          <FieldRow label="Featured">{category.isFeatured ? "Yes" : "No"}</FieldRow>
          <FieldRow label="All Branches">{category.showAllBranches ? "Yes" : "No"}</FieldRow>
          <FieldRow label="Products">{itemCount}</FieldRow>
          <FieldRow label="Created">{posted.full}</FieldRow>
          <FieldRow label="Updated">{updated.full}</FieldRow>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Description
          </p>
          <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">
            {category.description || "No description provided."}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MetaChip label="Products" value={itemCount} />
          <MetaChip label="Tags" value={(category.tagDetails || category.tags || []).length} />
          <MetaChip label="Branches" value={category.showAllBranches ? "All" : branches.length || 1} />
          <MetaChip label="Status" value={category.isActive !== false ? "Active" : "Inactive"} />
        </div>

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Tags
          </p>
          <CategoryTags category={category} />
        </div>

        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
            Branches
          </p>
          {category.showAllBranches ? (
            <p className="text-sm text-[var(--admin-muted,#D4D4D4)]">Visible on all branches</p>
          ) : branches.length === 0 ? (
            <p className="text-sm text-[var(--admin-faint,#737373)]">No branch linked</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {branches.map((branch) => (
                <span
                  key={branch.id || branch.name}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--admin-muted,#D4D4D4)]"
                >
                  <MapPin className="h-3 w-3 text-[#FF5A1F]" />
                  {branch.name}
                  {branch.branchCode ? (
                    <span className="text-[10px] text-[var(--admin-faint,#737373)]">
                      ({branch.branchCode})
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className={`${SURFACE} p-3.5 sm:p-4`}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Posted by
            </p>
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-black ${badge.className}`}>
              {badge.label}
            </span>
          </div>
          <div className="flex items-start gap-3">
            <CreatorAvatar profile={profile} size="lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-sm font-black text-[var(--admin-text,#fff)]">
                  {profile.name || category.createdByName || "Unknown"}
                </p>
                <p className="mt-0.5 text-[11px] capitalize text-[var(--admin-faint,#737373)]">
                  {(profile.accountType || category.createdByType || "user")}
                  {profile.staffType ? ` · ${profile.staffType}` : ""}
                  {profile.gender ? ` · ${profile.gender}` : ""}
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-[var(--admin-faint,#737373)]">Email</p>
                  <p className="mt-0.5 break-all text-xs font-semibold text-[var(--admin-muted,#D4D4D4)]">
                    {profile.email || "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-[var(--admin-faint,#737373)]">Phone</p>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--admin-muted,#D4D4D4)]">
                    {profile.phone || profile.contactNumber || "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-3 py-2 sm:col-span-2">
                  <p className="text-[10px] font-bold uppercase text-[var(--admin-faint,#737373)]">Address</p>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--admin-muted,#D4D4D4)]">
                    {profile.fullAddress || profile.address || "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-[var(--admin-faint,#737373)]">Role</p>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--admin-muted,#D4D4D4)]">
                    {creatorRoleLabel(category)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-[var(--admin-faint,#737373)]">Creator ID</p>
                  <p className="mt-0.5 break-all text-xs font-semibold text-[var(--admin-muted,#D4D4D4)]">
                    {profile.id || category.createdBy || "—"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {linkedProducts.length > 0 ? (
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--admin-faint,#737373)]">
              Linked products ({linkedProducts.length})
            </p>
            <div className="space-y-1.5">
              {linkedProducts.slice(0, 8).map((product) => (
                <div
                  key={product.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-surface,#0D0F12)] px-3 py-2"
                >
                  <span className="truncate text-xs font-bold text-[var(--admin-text,#fff)]">
                    {product.name}
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold text-[var(--admin-faint,#737373)]">
                    {product.sku || product.id?.slice(-6) || ""}
                  </span>
                </div>
              ))}
              {linkedProducts.length > 8 ? (
                <p className="text-[11px] text-[var(--admin-faint,#737373)]">
                  +{linkedProducts.length - 8} more products
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  const renderCategoryActions = (cat, { layout = "card" } = {}) => {
    const isCategoryActive = cat.isActive !== false;
    const toggling = togglingCategoryId === cat.id;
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
        onClick={() => setDetailCategory(cat)}
        className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border shadow-sm transition-all ${detailsBtnClass}`}
        title="Category details"
      >
        <Layers className="h-4 w-4" />
      </button>
    );
    const toggleBtn = (
      <button
        type="button"
        disabled={Boolean(togglingCategoryId)}
        onClick={() => askConfirm("toggle", cat)}
        className={`inline-flex h-9 ${isRow ? "px-3.5" : "min-w-[5.5rem] flex-1 px-3"} cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-[12px] font-bold transition-all disabled:opacity-50 ${
          isCategoryActive ? activeBtnClass : inactiveBtnClass
        }`}
        title={isCategoryActive ? "Deactivate category" : "Activate category"}
      >
        {toggling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
        <span>{isCategoryActive ? "Active" : "Inactive"}</span>
      </button>
    );
    const editBtn = (
      <button
        type="button"
        onClick={() => askConfirm("edit", cat)}
        className={`inline-flex h-9 ${isRow ? "px-3.5" : "flex-[1.35] px-3.5"} cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#FF5A1F] text-[12px] font-bold text-white shadow-sm shadow-[#FF5A1F]/25 transition-all hover:bg-[#E04810]`}
        title="Edit category"
      >
        <Edit2 className="h-3.5 w-3.5" />
        <span>Edit</span>
      </button>
    );
    const deleteBtn = (
      <button
        type="button"
        onClick={() => askConfirm("delete", cat)}
        className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-all ${deleteBtnClass}`}
        title="Delete category"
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
      className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1500px] mx-auto font-['Plus_Jakarta_Sans',sans-serif]"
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
                title="Back to categories"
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
                    {editingCategory ? "Edit Category" : "New Category"}
                  </h2>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#FF5A1F]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FF5A1F]">
                    <Sparkles className="h-3 w-3" />
                    Live preview
                  </span>
                </div>
                <p className={`mt-1 max-w-xl text-xs sm:text-sm ${isLight ? "text-slate-500" : "text-neutral-400"}`}>
                  Upload banner, set branch, order, and promo tags. Preview updates instantly as you type.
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
                form="category-editor-form"
                disabled={saving}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-2.5 text-sm font-bold !text-white shadow-md shadow-[#FF5A1F]/20 transition-all hover:bg-[#E04810] hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {editingCategory ? "Save Changes" : "Publish Category"}
              </button>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
            <form
              id="category-editor-form"
              onSubmit={(event) => void handleSave(event)}
              className={`space-y-5 rounded-2xl border p-4 sm:p-5 lg:p-6 ${
                isLight ? "border-slate-200 bg-white shadow-sm" : "border-[#292D35] bg-[#191B20]"
              }`}
            >
              <section className="space-y-4">
                <div>
                  <p className={`text-[11px] font-black uppercase tracking-wider ${isLight ? "text-slate-400" : "text-neutral-500"}`}>
                    Basics
                  </p>
                  <h3 className={`mt-0.5 text-sm font-bold ${isLight ? "text-slate-900" : "text-white"}`}>
                    Name, slug & order
                  </h3>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className={`text-xs font-bold sm:col-span-2 ${isLight ? "text-slate-600" : "text-neutral-300"}`}>
                    Category Name *
                    <input
                      required
                      value={formData.name}
                      onChange={(e) => {
                        const name = e.target.value;
                        setFormData((current) => ({
                          ...current,
                          name,
                          slug: slugTouched ? current.slug : slugifyCategory(name)
                        }));
                      }}
                      placeholder="e.g. Shawarma"
                      className={INPUT}
                    />
                  </label>
                  <label className={`text-xs font-bold ${isLight ? "text-slate-600" : "text-neutral-300"}`}>
                    Slug
                    <input
                      value={formData.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setFormData({ ...formData, slug: e.target.value });
                      }}
                      placeholder="shawarma"
                      className={INPUT}
                    />
                  </label>
                  <label className={`text-xs font-bold ${isLight ? "text-slate-600" : "text-neutral-300"}`}>
                    Display Order *
                    <input
                      type="number"
                      required
                      min={1}
                      step={1}
                      value={formData.sort}
                      onChange={(e) => setFormData({ ...formData, sort: Number(e.target.value) })}
                      className={INPUT}
                    />
                  </label>
                </div>
              </section>

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <div>
                  <p className={`text-[11px] font-black uppercase tracking-wider ${isLight ? "text-slate-400" : "text-neutral-500"}`}>
                    Media
                  </p>
                  <h3 className={`mt-0.5 text-sm font-bold ${isLight ? "text-slate-900" : "text-white"}`}>
                    Banner image
                  </h3>
                </div>
                <CatalogImageField
                  label="Banner Image"
                  required
                  variant="banner"
                  imageUrl={formData.image}
                  showUrlInput={false}
                  onImageChange={(url) => setFormData({ ...formData, image: url })}
                  uploadType="category"
                  frontendDomainUrl={frontendDomainUrl}
                  onError={(message) => addToast("Upload Failed", message, "error")}
                />
              </section>

              <section className="space-y-3 border-t border-[var(--admin-border,#292D35)] pt-5">
                <label className={`text-xs font-bold ${isLight ? "text-slate-600" : "text-neutral-300"}`}>
                  Description
                  <textarea
                    rows={4}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="All Shawarma items for the storefront..."
                    className={`${INPUT} resize-y min-h-[6rem]`}
                  />
                </label>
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
                        branchName: e.target.checked
                          ? ""
                          : formData.branchName || branchName || liveBranches[0]?.name || ""
                      })
                    }
                    className="rounded border-[var(--admin-border,#292D35)] text-[#FF5A1F]"
                  />
                  <span className={`text-[12px] font-semibold ${isLight ? "text-slate-600" : "text-neutral-300"}`}>
                    Show this category in all branches
                  </span>
                </label>
                <select
                  disabled={formData.showAllBranches === true}
                  value={formData.showAllBranches ? "" : formData.branchName || ""}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      showAllBranches: false,
                      branchName: e.target.value
                    })
                  }
                  className={`${INPUT} disabled:cursor-not-allowed disabled:opacity-50`}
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
                    ? "Category will appear across every branch."
                    : "Choose the branch where this category should appear."}
                </p>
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
                      onClick={() => setFormData((current) => ({ ...current, tags: [], isFeatured: false }))}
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

              <section className="grid gap-3 border-t border-[var(--admin-border,#292D35)] pt-5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() =>
                    setFormData({
                      ...formData,
                      isFeatured: !formData.isFeatured,
                      tags: !formData.isFeatured
                        ? Array.from(new Set([...formData.tags, "featured"]))
                        : formData.tags.filter((tag) => tag !== "featured")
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
                      {formData.isFeatured ? "Featured category" : "Not featured"}
                    </span>
                    <span className={`mt-0.5 block text-[11px] ${isLight ? "text-slate-500" : "text-neutral-500"}`}>
                      Highlight on homepage / storefront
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

              <div
                className={`flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-end ${
                  isLight ? "border-slate-200" : "border-[#2A2F38]"
                }`}
              >
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-5 py-3 text-sm font-bold !text-white shadow-md shadow-[#FF5A1F]/20 transition-all hover:bg-[#E04810] disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  {editingCategory ? "Save Changes" : "Publish Category"}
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
                Category card preview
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
                      alt={formData.name || "Category preview"}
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
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3
                        className={`truncate text-[15px] font-extrabold font-['Outfit',sans-serif] ${
                          isLight ? "text-slate-900" : "text-white"
                        }`}
                      >
                        {formData.name.trim() || "Category title"}
                      </h3>
                      <p
                        className={`mt-1 line-clamp-3 max-w-full break-words text-xs [overflow-wrap:anywhere] ${
                          isLight ? "text-slate-500" : "text-neutral-400"
                        }`}
                      >
                        {formData.description.trim() || "Add a short description for customers."}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {formData.tags.length ? (
                      formData.tags.slice(0, 3).map((tag) => {
                        const known = CATALOG_TAGS.find((item) => item.key === tag);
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
                        /{formData.slug || slugifyCategory(formData.name) || "slug"}
                      </span>
                    </span>
                    <span
                      className={`col-span-2 inline-flex items-center justify-between rounded-lg border px-2 py-1.5 ${
                        isLight ? "border-slate-200 bg-slate-50 text-slate-700" : "border-[#292D35] bg-[#14171C] text-neutral-300"
                      }`}
                    >
                      <span className="font-semibold">Display order</span>
                      <span className="tabular-nums font-black">{formData.sort || 1}</span>
                    </span>
                  </div>
                </div>
              </div>

              <div
                className={`rounded-2xl border p-3.5 text-[11px] leading-relaxed ${
                  isLight ? "border-slate-200 bg-slate-50 text-slate-500" : "border-[#292D35] bg-[#14171C] text-neutral-500"
                }`}
              >
                This preview mirrors the category card customers see. Image, tags, branch, and status update as you edit.
              </div>
            </aside>
          </div>
        </div>
      ) : (
        <>
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2.5 font-['Outfit',sans-serif]">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF5A1F]/15 text-[#FF5A1F]">
              <Layers className="w-5 h-5" />
            </span>
            <span>Menu Categories</span>
          </h2>
          <p className="mt-1.5 text-[13px] text-neutral-400 max-w-xl">
            Track catalog health, reorder collections, and control what customers see on the storefront.
          </p>
        </div>

        <button
    onClick={handleOpenAdd}
    title="Add a category"
    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF5A1F] hover:bg-[#E04810] !text-white text-sm font-bold transition-all shadow-md shadow-[#FF5A1F]/20 shrink-0 cursor-pointer hover:-translate-y-0.5 active:translate-y-0"
  >
          <Plus className="w-4 h-4" />
          <span>Add New Category</span>
        </button>
      </div>

      {/* Stat cards — same UI as Orders */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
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
              <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-7 opacity-30">
                <SkeletonPulse className="h-full w-full rounded-none" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
          {[
            {
              key: "all",
              label: "Total Categories",
              count: stats.total,
              trend: "Live",
              icon: FolderOpen,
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
              key: "products",
              label: "Products",
              count: stats.totalProducts,
              trend: "Live",
              icon: Package,
              filter: null,
              lightBg: "bg-[#DBEAFE]",
              darkBg: "bg-sky-500/10 border-sky-500/25",
              iconWrap: isDark ? "bg-sky-500/20 text-sky-300" : "bg-white text-sky-600",
              spark: "#3B82F6",
              accent: isDark ? "text-sky-300" : "text-sky-700"
            },
            {
              key: "today",
              label: "Today",
              count: stats.postedToday,
              trend: "Posts",
              icon: Clock,
              filter: null,
              lightBg: "bg-[#FEF3C7]",
              darkBg: "bg-amber-500/10 border-amber-500/25",
              iconWrap: isDark ? "bg-amber-500/20 text-amber-300" : "bg-white text-amber-600",
              spark: "#F59E0B",
              accent: isDark ? "text-amber-300" : "text-amber-700"
            },
            {
              key: "week",
              label: "This Week",
              count: stats.postedWeek,
              trend: "Posts",
              icon: CalendarDays,
              filter: null,
              lightBg: "bg-[#FFEDD5]",
              darkBg: "bg-orange-500/10 border-orange-500/25",
              iconWrap: isDark ? "bg-orange-500/20 text-orange-300" : "bg-white text-orange-600",
              spark: "#F97316",
              accent: isDark ? "text-orange-300" : "text-orange-700"
            },
            {
              key: "month",
              label: "This Month",
              count: stats.postedMonth,
              trend: "Posts",
              icon: CalendarRange,
              filter: null,
              lightBg: "bg-[#FCE7F3]",
              darkBg: "bg-rose-500/10 border-rose-500/25",
              iconWrap: isDark ? "bg-rose-500/20 text-rose-300" : "bg-white text-rose-600",
              spark: "#F43F5E",
              accent: isDark ? "text-rose-300" : "text-rose-700"
            },
            {
              key: "year",
              label: "This Year",
              count: stats.postedYear,
              trend: String(new Date().getFullYear()),
              icon: Sparkles,
              filter: null,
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
            const className = `relative overflow-hidden text-left p-3.5 rounded-2xl border transition-all ${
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
                    <div
                      className={`h-9 w-9 shrink-0 rounded-full flex items-center justify-center shadow-sm ${stat.iconWrap}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span
                      className={`max-w-[4.75rem] truncate whitespace-nowrap text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded-full ${
                        isDark ? "bg-white/5 text-neutral-400" : "bg-white/70 text-[#6B7280]"
                      }`}
                      title={String(stat.trend)}
                    >
                      {stat.trend}
                    </span>
                  </div>
                  <div className={`text-[10px] uppercase font-bold mt-3 ${stat.accent}`}>
                    {stat.label}
                  </div>
                  <div className={`text-2xl font-extrabold mt-0.5 tabular-nums ${pageText}`}>
                    {stat.count}
                  </div>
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
                onClick={() =>
                  setStatusFilter((prev) => (prev === stat.filter ? "all" : stat.filter))
                }
                className={className}
              >
                {body}
              </button>
            );
          })}
        </div>
      )}

      {
    /* Charts row */
  }
      {loading ? <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 rounded-2xl border border-[#292D35] bg-[#191B20] p-5 space-y-4">
            <SkeletonPulse className="h-4 w-28" />
            <SkeletonPulse className="h-3 w-40" />
            <div className="flex items-center gap-5 pt-2">
              <SkeletonPulse className="h-28 w-28 rounded-full" />
              <div className="flex-1 space-y-3">
                <SkeletonPulse className="h-10 w-full" />
                <SkeletonPulse className="h-10 w-full" />
              </div>
            </div>
          </div>
          <div className="lg:col-span-3 rounded-2xl border border-[#292D35] bg-[#191B20] p-5 space-y-4">
            <SkeletonPulse className="h-4 w-40" />
            <SkeletonPulse className="h-3 w-52" />
            {[1, 2, 3, 4].map((n) => <div key={n} className="space-y-2">
                <SkeletonPulse className="h-3 w-1/2" />
                <SkeletonPulse className="h-2 w-full" />
              </div>)}
          </div>
        </div> : stats.total > 0 ? <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 rounded-2xl border border-[#292D35] bg-[#191B20] p-5">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-white font-['Outfit',sans-serif]">Status Mix</h3>
              <p className="text-[12px] text-neutral-500 mt-0.5">Active vs blocked categories</p>
            </div>

            <div className="flex items-center gap-5">
              <div className="relative h-28 w-28 shrink-0 rounded-full" style={donutStyle}>
                <div className="absolute inset-[18px] rounded-full bg-[#191B20] flex flex-col items-center justify-center">
                  <span className="text-xl font-black text-white font-['Outfit',sans-serif]">
                    {stats.activePct}%
                  </span>
                  <span className="text-[10px] text-neutral-500 font-bold uppercase tracking-wide">
                    Active
                  </span>
                </div>
              </div>

              <div className="flex-1 space-y-3">
                <button
    type="button"
    onClick={() => setStatusFilter((prev) => prev === "active" ? "all" : "active")}
    className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 border transition-colors cursor-pointer ${statusFilter === "active" ? "bg-emerald-500/10 border-emerald-500/30" : "bg-[#14171C] border-[#292D35]/70 hover:border-[#3A404A]"}`}
  >
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    <span className="text-[13px] text-neutral-300 font-medium">Active</span>
                  </div>
                  <span className="text-sm font-bold text-white">{stats.active}</span>
                </button>
                <button
    type="button"
    onClick={() => setStatusFilter((prev) => prev === "inactive" ? "all" : "inactive")}
    className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 border transition-colors cursor-pointer ${statusFilter === "inactive" ? "bg-red-500/10 border-red-500/30" : "bg-[#14171C] border-[#292D35]/70 hover:border-[#3A404A]"}`}
  >
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
                    <span className="text-[13px] text-neutral-300 font-medium">Blocked</span>
                  </div>
                  <span className="text-sm font-bold text-white">{stats.blocked}</span>
                </button>
                <div className="flex items-center gap-3 pt-1 text-[11px] text-neutral-500">
                  <span className="inline-flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5" /> {stats.withImage} with image
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5" /> {stats.tagged} tagged
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-3 rounded-2xl border border-[#292D35] bg-[#191B20] p-5">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-white font-['Outfit',sans-serif]">
                Products by Category
              </h3>
              <p className="text-[12px] text-neutral-500 mt-0.5">
                Top collections ranked by linked dishes
              </p>
            </div>

            <div className="space-y-3">
              {stats.topByProducts.map((row, index) => <div key={row.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-[13px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-bold text-neutral-500 w-4">
                        {index + 1}.
                      </span>
                      <span className="truncate font-semibold text-neutral-200">{row.name}</span>
                      {!row.isActive ? <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-neutral-700/80 text-neutral-200 font-bold">
                          Inactive
                        </span> : null}
                    </div>
                    <span className="shrink-0 text-xs font-bold text-white">
                      {row.count} items
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#101216] overflow-hidden border border-[#292D35]/60">
                    <div
    className="h-full rounded-full bg-gradient-to-r from-[#FF5A1F] to-[#FF8A4C] transition-all duration-500"
    style={{
      width: `${Math.max(6, row.count / stats.maxProductCount * 100)}%`
    }}
  />
                  </div>
                </div>)}
            </div>
          </div>
        </div> : null}

      {
    /* Toolbar: search + status chips + view toggle */
  }
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-sm">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
          <input
    type="search"
    value={searchQuery}
    onChange={(e) => setSearchQuery(e.target.value)}
    placeholder="Search categories, branch..."
    className="w-full bg-[#191B20] border border-[#292D35] rounded-xl pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-[#FF5A1F] transition-colors"
  />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
    { id: "all", label: "All" },
    { id: "active", label: "Active" },
    { id: "inactive", label: "Inactive" }
  ].map((chip) => <button
    key={chip.id}
    type="button"
    onClick={() => setStatusFilter(chip.id)}
    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
      statusFilter === chip.id
        ? "bg-[#FF5A1F] border-[#FF5A1F] !text-white"
        : isLight
          ? "bg-white border-slate-200 text-slate-600 hover:text-slate-900"
          : "bg-[#191B20] border-[#292D35] text-neutral-400 hover:text-white"
    }`}
  >
              {chip.label}
            </button>)}

          <div className="ml-1 inline-flex rounded-xl border border-[#292D35] bg-[#191B20] p-1">
            <button
    type="button"
    onClick={() => setViewMode("cards")}
    title="Card view"
    className={`p-2 rounded-lg cursor-pointer transition-colors ${viewMode === "cards" ? "bg-[#FF5A1F] !text-white" : "text-neutral-400 hover:text-white"}`}
  >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
    type="button"
    onClick={() => setViewMode("rows")}
    title="Row view"
    className={`p-2 rounded-lg cursor-pointer transition-colors ${viewMode === "rows" ? "bg-[#FF5A1F] !text-white" : "text-neutral-400 hover:text-white"}`}
  >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {
    /* Category list */
  }
      {loading ? viewMode === "cards" ? <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <div key={n} className="rounded-2xl border border-[#292D35] bg-[#191B20] p-4 space-y-3">
                <SkeletonPulse className="aspect-video w-full" />
                <SkeletonPulse className="h-4 w-2/3" />
                <SkeletonPulse className="h-3 w-full" />
                <SkeletonPulse className="h-3 w-1/2" />
                <div className="flex justify-between pt-2">
                  <SkeletonPulse className="h-8 w-16" />
                  <SkeletonPulse className="h-8 w-24" />
                </div>
              </div>)}
          </div> : <div className="space-y-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className={`rounded-2xl border p-3 sm:p-3.5 ${
                  isLight ? "border-slate-200 bg-white" : "border-[#292D35] bg-[#191B20]"
                }`}
              >
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <SkeletonPulse className="h-16 w-16 shrink-0 rounded-xl sm:h-[4.5rem] sm:w-[4.5rem]" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <SkeletonPulse className="h-4 w-36" />
                      <SkeletonPulse className="h-3 w-48 max-w-full" />
                      <div className="flex gap-2">
                        <SkeletonPulse className="h-5 w-14 rounded-full" />
                        <SkeletonPulse className="h-5 w-16 rounded-full" />
                      </div>
                    </div>
                  </div>
                  <SkeletonPulse className="hidden h-16 w-24 shrink-0 rounded-xl lg:block" />
                  <SkeletonPulse className="hidden h-16 w-44 shrink-0 rounded-xl md:block" />
                  <SkeletonPulse className="hidden h-12 w-40 shrink-0 rounded-xl xl:block" />
                  <div className="flex gap-2 xl:justify-end">
                    <SkeletonPulse className="h-9 w-20 rounded-xl" />
                    <SkeletonPulse className="h-9 w-16 rounded-xl" />
                    <SkeletonPulse className="h-9 w-9 rounded-xl" />
                    <SkeletonPulse className="h-9 w-9 rounded-xl" />
                  </div>
                </div>
              </div>
            ))}
          </div> : visibleCategories.length === 0 ? <div className="rounded-2xl border border-dashed border-[#292D35] bg-[#191B20]/60 py-16 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF5A1F]/10 text-[#FF5A1F]">
            <Layers className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-neutral-300">No categories yet</p>
          <p className="mt-1 text-xs text-neutral-500">
            Click &quot;Add New Category&quot; to create your first collection.
          </p>
        </div> : filteredCategories.length === 0 ? <div className="rounded-2xl border border-dashed border-[#292D35] bg-[#191B20]/60 py-14 text-center">
          <p className="text-sm font-semibold text-neutral-300">No matching categories</p>
          <p className="mt-1 text-xs text-neutral-500">
            Try another search or clear the active/blocked filter.
          </p>
        </div> : viewMode === "cards" ? <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCategories.map((cat) => {
    const linkedCount = products.filter((p) => p.category === cat.id).length;
    const itemCount = typeof cat.itemCount === "number" ? cat.itemCount : linkedCount;
    const isCategoryActive = cat.isActive !== false;
    const posted = formatCategoryDateTime(cat.createdAt || cat.updatedAt);
    return <div
      key={cat.id}
      className={`bg-[#191B20] border rounded-2xl p-4 flex flex-col justify-between transition-all group ${isCategoryActive ? "border-[#292D35] hover:border-[#FF5A1F]/40" : "border-[#292D35]/50 opacity-70"}`}
    >
                <div>
                  <div className="relative aspect-video rounded-xl overflow-hidden bg-[#101216] mb-3">
                    {cat.image ? <img
      src={cat.image}
      alt={cat.name}
      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
    /> : <div className="w-full h-full flex items-center justify-center text-neutral-600">
                        <ImageIcon className="w-8 h-8" />
                      </div>}
                    <div className="absolute top-2 left-2">
                      {cat.isFeatured ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[9px] font-black text-white shadow-sm">
                          <Star className="h-2.5 w-2.5" /> Featured
                        </span>
                      ) : null}
                    </div>
                    <div className="absolute top-2 right-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isCategoryActive
                            ? "bg-emerald-500 !text-white"
                            : isLight
                              ? "bg-slate-500 !text-white"
                              : "bg-neutral-500 !text-white"
                        }`}
                      >
                        {isCategoryActive ? "Active" : "Inactive"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-extrabold text-white text-[15px] group-hover:text-[#FF5A1F] transition-colors font-['Outfit',sans-serif] truncate">
                      {cat.name}
                    </h3>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#101216] border border-[#292D35] text-neutral-300 shrink-0">
                      {itemCount} items
                    </span>
                  </div>

                  <p className="text-xs text-neutral-400 mt-1.5 line-clamp-2 leading-relaxed">
                    {cat.description || `Browse our signature selection of fresh ${cat.name}.`}
                  </p>

                  <div className="mt-3">
                    <CategoryTags category={cat} limit={3} singleRow />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-[#14171C] border border-[#292D35] px-2 py-1.5 text-neutral-200">
                      <CalendarDays className="w-3 h-3 text-[#FF5A1F] shrink-0" />
                      <span className="truncate font-semibold">{posted.weekday || "—"}</span>
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-[#14171C] border border-[#292D35] px-2 py-1.5 text-neutral-200">
                      <CalendarDays className="w-3 h-3 text-[#FF5A1F] shrink-0" />
                      <span className="truncate font-semibold">{posted.date}</span>
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-[#14171C] border border-[#292D35] px-2 py-1.5 text-neutral-300">
                      <Clock className="w-3 h-3 text-[#FF5A1F] shrink-0" />
                      <span className="truncate font-semibold">{posted.time || "—"}</span>
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-[#14171C] border border-[#292D35] px-2 py-1.5 text-neutral-300">
                      <MapPin className="w-3 h-3 text-[#FF5A1F] shrink-0" />
                      <span className="truncate font-semibold">{categoryBranchName(cat) || "—"}</span>
                    </span>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    <p className="text-[10px] font-black uppercase tracking-wide text-neutral-500">Posted by</p>
                    <CategoryCreatorCard
                      category={cat}
                      onOpen={() => setDetailCategory(cat)}
                    />
                  </div>
                </div>

                <div className="mt-4 border-t border-[#292D35]/60 pt-3">
                  {renderCategoryActions(cat)}
                </div>
              </div>;
  })}
        </div> : <div className="space-y-3">
          {filteredCategories.map((cat) => {
            const linkedCount = products.filter((p) => p.category === cat.id).length;
            const itemCount = typeof cat.itemCount === "number" ? cat.itemCount : linkedCount;
            const isCategoryActive = cat.isActive !== false;
            const posted = formatCategoryDateTime(cat.createdAt || cat.updatedAt);
            const profile = cat?.createdByProfile || {};
            const badge = creatorTypeBadge(cat);
            const typeLabel =
              profile.accountType ||
              cat?.createdByType ||
              profile.staffType ||
              badge.label ||
              "User";
            const chipClass = isLight
              ? "border-slate-200 bg-slate-50 text-slate-700"
              : "border-[#292D35] bg-[#14171C] text-neutral-300";
            const dividerClass = isLight ? "border-slate-200" : "border-[#292D35]/70";
            const rowSurface = isCategoryActive
              ? isLight
                ? "border-slate-200 bg-white hover:border-[#FF5A1F]/35"
                : "border-[#292D35] bg-[#191B20] hover:border-[#FF5A1F]/35"
              : isLight
                ? "border-slate-200 bg-slate-50 opacity-80"
                : "border-[#292D35]/50 bg-[#191B20] opacity-70";

            return (
              <div
                key={cat.id}
                className={`rounded-2xl border p-3 sm:p-3.5 transition-all ${rowSurface}`}
              >
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                  {/* Info */}
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div
                      className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl sm:h-[4.5rem] sm:w-[4.5rem] ${
                        isLight ? "bg-slate-100" : "bg-[#101216]"
                      }`}
                    >
                      {cat.image ? (
                        <img src={cat.image} alt={cat.name} className="h-full w-full object-cover" />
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
                          {cat.name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isCategoryActive
                              ? "bg-emerald-500/15 text-emerald-400"
                              : isLight
                                ? "bg-slate-200 text-slate-600"
                                : "bg-neutral-700 text-neutral-300"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isCategoryActive ? "bg-emerald-400" : "bg-neutral-400"
                            }`}
                          />
                          {isCategoryActive ? "Active" : "Inactive"}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            isLight
                              ? "border-slate-200 bg-slate-100 text-slate-600"
                              : "border-[#292D35] bg-[#101216] text-neutral-300"
                          }`}
                        >
                          {itemCount} items
                        </span>
                      </div>
                      <p
                        className={`mt-1 line-clamp-1 text-xs ${
                          isLight ? "text-slate-500" : "text-neutral-500"
                        }`}
                      >
                        {cat.description || "No description"}
                      </p>
                    </div>
                  </div>

                  {/* Tags */}
                  <div
                    className={`shrink-0 border-t pt-3 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4 ${dividerClass}`}
                  >
                    <CategoryTags category={cat} limit={3} stacked />
                  </div>

                  {/* Day / date / time / branch */}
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
                        <span className="truncate font-semibold">{categoryBranchName(cat) || "—"}</span>
                      </span>
                    </div>
                  </div>

                  {/* Posted by */}
                  <div
                    className={`shrink-0 border-t pt-3 xl:w-[13.5rem] xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4 ${dividerClass}`}
                  >
                    <button
                      type="button"
                      onClick={() => setDetailCategory(cat)}
                      className={`flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors hover:border-[#FF5A1F]/40 ${
                        isLight
                          ? "border-slate-200 bg-slate-50"
                          : "border-[#292D35] bg-[#14171C]"
                      }`}
                    >
                      <CreatorAvatar profile={profile} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-[11px] font-bold ${
                            isLight ? "text-slate-900" : "text-white"
                          }`}
                        >
                          {profile.name || cat?.createdByName || "Unknown"}
                        </p>
                        <span
                          className={`mt-0.5 inline-flex rounded-md border px-1.5 py-0.5 text-[9px] font-black capitalize ${badge.className}`}
                        >
                          {typeLabel}
                        </span>
                      </div>
                    </button>
                  </div>

                  {/* Actions */}
                  <div
                    className={`border-t pt-3 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4 ${dividerClass}`}
                  >
                    {renderCategoryActions(cat, { layout: "row" })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>}
        </>
      )}

      {/* Category details modal (product-style) */}
      {detailCategory && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[var(--admin-border,#292D35)] bg-[var(--admin-elevated,#191B20)] shadow-2xl animate-in slide-in-from-bottom-4 sm:rounded-2xl sm:zoom-in-95">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--admin-border,#292D35)] p-4 sm:p-5">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-admin-accent,#FF5A1F)]">
                  Full category details
                </p>
                <h3 className="truncate text-lg font-black text-[var(--admin-text,#fff)]">
                  {detailCategory.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailCategory(null)}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--admin-border,#292D35)] text-[var(--admin-subtle,#A3A3A3)] hover:text-[var(--admin-text,#fff)]"
                title="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-5">
              {renderCategoryDetailBody(detailCategory)}
              </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--admin-border,#292D35)] p-4">
                <button
    type="button"
                onClick={() => {
                  const current = detailCategory;
                  setDetailCategory(null);
                  askConfirm("edit", current);
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--color-admin-accent,#FF5A1F)] px-4 py-2 text-sm font-bold text-white"
              >
                <Edit2 className="h-4 w-4" />
                Edit
                </button>
                <button
                type="button"
                onClick={() => setDetailCategory(null)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--admin-border,#292D35)] px-4 py-2 text-sm font-bold text-[var(--admin-muted,#D4D4D4)]"
              >
                Close
                </button>
              </div>
          </div>
        </div>
      )}

      {/* Confirm modal — Edit / Active-Inactive / Delete */}
      {confirmAction && (() => {
        const cat = confirmAction.category;
        const type = confirmAction.type;
        const willActivate = cat?.isActive === false;
        const hasLinked =
          type === "delete" && products.some((product) => product.category === cat.id);
        const nameClass = isLight ? "text-slate-900" : "text-white";
        const meta =
          type === "delete"
            ? {
                title: "Delete category?",
                message: (
                  <>
                    Are you sure you want to delete{" "}
                    <span className={`font-bold ${nameClass}`}>{cat.name}</span>?
                  </>
                ),
                icon: Trash2,
                iconWrap: isLight
                  ? "bg-red-50 text-red-500 border border-red-100"
                  : "bg-red-500/10 text-red-400 border border-red-500/20"
              }
            : type === "toggle"
              ? {
                  title: willActivate ? "Activate category?" : "Deactivate category?",
                  message: (
                    <>
                      Are you sure you want to mark{" "}
                      <span className={`font-bold ${nameClass}`}>{cat.name}</span> as{" "}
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
                  title: "Edit category?",
                  message: (
                    <>
                      Are you sure you want to edit{" "}
                      <span className={`font-bold ${nameClass}`}>{cat.name}</span>?
                    </>
                  ),
                  icon: Edit2,
                  iconWrap: isLight
                    ? "bg-[#FFF4ED] text-[#FF5A1F] border border-[#FF5A1F]/20"
                    : "bg-[#FF5A1F]/15 text-[#FF5A1F] border border-[#FF5A1F]/25"
                };
        const Icon = meta.icon;
        const statusLabel = cat?.isActive !== false ? "Active" : "Inactive";
        return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div
              className={`w-full max-w-md rounded-3xl border p-6 sm:p-7 shadow-2xl animate-in zoom-in-95 ${
                isLight ? "border-slate-200 bg-white" : "border-[#292D35] bg-[#191B20]"
              }`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="category-confirm-title"
            >
              <div className="flex flex-col items-center text-center">
                <div
                  className={`flex h-14 w-14 items-center justify-center rounded-2xl ${meta.iconWrap}`}
                >
                  <Icon className="h-6 w-6" />
                </div>

                <h3
                  id="category-confirm-title"
                  className={`mt-4 text-lg sm:text-xl font-black font-['Outfit',sans-serif] ${nameClass}`}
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
                  {cat?.image ? (
                    <img src={cat.image} alt={cat.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-neutral-500">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 text-left">
                  <p className={`truncate text-sm font-black ${nameClass}`}>{cat?.name}</p>
                  <p
                    className={`mt-0.5 line-clamp-1 text-xs ${
                      isLight ? "text-slate-500" : "text-neutral-500"
                    }`}
                  >
                    {cat?.description || "No description"}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        cat?.isActive !== false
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
                      {categoryBranchName(cat) || "—"}
                    </span>
                  </div>
                </div>
              </div>

              {hasLinked ? (
                <p
                  className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                    isLight
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-amber-500/20 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  This category still has linked dishes. Deleting it may leave them
                  uncategorized.
                </p>
              ) : null}

              <div className="mt-6 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={confirmBusy}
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
                  disabled={confirmBusy}
                  onClick={() => void handleConfirmYes()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF5A1F] px-4 py-3 text-sm font-extrabold !text-white shadow-md shadow-[#FF5A1F]/25 transition-all hover:bg-[#E04810] disabled:opacity-50 cursor-pointer"
                >
                  {confirmBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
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
export {
  CategoriesPage
};
