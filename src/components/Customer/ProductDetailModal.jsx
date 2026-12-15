import { useState, useMemo, useEffect } from "react";
import {
  X,
  Star,
  Plus,
  Minus,
  Check,
  Clock,
  Flame,
  Heart,
  ShoppingCart,
  ArrowRight,
  Tag,
  ChefHat,
  Leaf,
  UtensilsCrossed,
  Pizza,
  AlertCircle
} from "lucide-react";
import { useRestaurant } from "@/contexts/RestaurantContext";

const ACCENT = "#FF5A1F";
const DAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday"
];

function parseTimeToMinutes(value) {
  if (!value || typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function capitalizeDay(day) {
  const text = String(day || "");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

function pickSchedule(product, variant) {
  const variantDays = Array.isArray(variant?.availableDays)
    ? variant.availableDays.map((day) => String(day).toLowerCase()).filter(Boolean)
    : [];
  const productDays = Array.isArray(product?.availableDays)
    ? product.availableDays.map((day) => String(day).toLowerCase()).filter(Boolean)
    : [];
  const availableFrom =
    String(variant?.availableFrom || "").trim() ||
    String(product?.availableFrom || "").trim();
  const availableTo =
    String(variant?.availableTo || "").trim() ||
    String(product?.availableTo || "").trim();
  return {
    availableDays: variantDays.length ? variantDays : productDays,
    availableFrom,
    availableTo
  };
}

function getProductAvailability(product, variant) {
  if (!product) return { ok: false, reason: "Product unavailable." };

  const status = String(product.availabilityStatus || "").toLowerCase();
  if (
    product.isActive === false ||
    product.inStock === false ||
    status === "unavailable" ||
    status === "out_of_stock"
  ) {
    return { ok: false, reason: "This item is currently unavailable." };
  }

  if (variant && variant.isActive === false) {
    return { ok: false, reason: "This size is currently unavailable." };
  }

  const schedule = pickSchedule(product, variant);
  const days = schedule.availableDays;
  if (days.length > 0) {
    const today = DAY_NAMES[new Date().getDay()];
    if (!days.includes(today)) {
      const label = days.map(capitalizeDay).join(", ");
      return {
        ok: false,
        reason: `Not available today. Available on ${label}.`
      };
    }
  }

  const fromMinutes = parseTimeToMinutes(schedule.availableFrom);
  const toMinutes = parseTimeToMinutes(schedule.availableTo);
  if (fromMinutes != null && toMinutes != null) {
    const now = new Date();
    const current = now.getHours() * 60 + now.getMinutes();
    const inWindow =
      fromMinutes <= toMinutes
        ? current >= fromMinutes && current <= toMinutes
        : current >= fromMinutes || current <= toMinutes;
    if (!inWindow) {
      return {
        ok: false,
        reason: `Available between ${schedule.availableFrom} – ${schedule.availableTo} only.`
      };
    }
  }

  return { ok: true, reason: "" };
}

function variantSellPrice(variant, product) {
  if (variant) {
    if (Number(variant.finalPrice) > 0 && variant.hasDiscount) {
      return Number(variant.finalPrice);
    }
    if (Number(variant.finalPrice) > 0 && Number(variant.listPrice) > Number(variant.finalPrice)) {
      return Number(variant.finalPrice);
    }
    if (Number(variant.price) > 0) return Number(variant.price);
  }
  if (product?.hasDiscount && Number(product.finalPrice) > 0) {
    return Number(product.finalPrice);
  }
  if (
    Number(product?.finalPrice) > 0 &&
    Number(product?.listPrice) > Number(product.finalPrice)
  ) {
    return Number(product.finalPrice);
  }
  return Number(product?.price) || 0;
}

function variantListPrice(variant, product) {
  if (variant) {
    const list =
      Number(variant.listPrice) ||
      Number(variant.originalPrice) ||
      Number(variant.sellingPrice) ||
      0;
    if (list > 0) return list;
    const sell = Number(variant.finalPrice) || Number(variant.price) || 0;
    const pct = Number(variant.discountPercent ?? variant.discount) || 0;
    if (sell > 0 && pct > 0 && pct < 100) {
      return Math.round((sell / (1 - pct / 100)) * 100) / 100;
    }
    return sell;
  }
  const list =
    Number(product?.listPrice) ||
    Number(product?.originalPrice) ||
    Number(product?.sellingPrice) ||
    0;
  if (list > 0) return list;
  return Number(product?.price) || Number(product?.finalPrice) || 0;
}

function variantDiscountPct(variant, product) {
  if (variant) {
    const pct = Number(variant.discountPercent ?? variant.discount) || 0;
    if (pct > 0) return Math.round(pct);
  }
  const list = variantListPrice(variant, product);
  const sell = variantSellPrice(variant, product);
  if (list > sell && list > 0) return Math.round(((list - sell) / list) * 100);
  return Math.round(Number(product?.discountPercent ?? product?.discount) || 0);
}

function activeDiscountType(variant, product) {
  const raw = String(variant?.discountType || product?.discountType || "").trim();
  return raw;
}

const ProductDetailModal = ({
  product,
  onClose,
  onAddToCart,
  isFavorite = false,
  onToggleFavorite
}) => {
  const { formatPrice } = useRestaurant();
  const activeVariants = (product?.variants || []).filter((variant) => variant.isActive !== false);
  const availableAddonsList = (product?.availableAddons || product?.addons || []).filter(
    (addon) => addon.isActive !== false
  );
  const availableExtrasList = (product?.availableExtras || product?.extras || []).filter(
    (extra) => extra.isActive !== false
  );

  const [quantity, setQuantity] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  /** @type {Array<{id:string,name:string,price:number,quantity:number,maxQuantity?:number}>} */
  const [selectedAddons, setSelectedAddons] = useState([]);
  /** @type {Array<{id:string,name:string,price:number,quantity:number,maxQuantity?:number}>} */
  const [selectedExtras, setSelectedExtras] = useState([]);
  const [specialInstructions, setSpecialInstructions] = useState("");

  useEffect(() => {
    if (!product) return undefined;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, product]);

  useEffect(() => {
    if (!product) return;
    const variants = (product.variants || []).filter((variant) => variant.isActive !== false);
    setQuantity(1);
    setSelectedVariantId(variants[0]?.id || "");
    setSelectedAddons([]);
    setSelectedExtras([]);
    setSpecialInstructions("");
  }, [product]);

  const selectedVariant =
    activeVariants.find((variant) => variant.id === selectedVariantId) || activeVariants[0];

  const basePrice = variantSellPrice(selectedVariant, product);
  const compareAtPrice = (() => {
    const list = variantListPrice(selectedVariant, product);
    return list > basePrice ? list : null;
  })();
  const discountPct = variantDiscountPct(selectedVariant, product);
  const discountTypeLabel = activeDiscountType(selectedVariant, product);
  const discountAmount =
    Number(selectedVariant?.discountAmount) ||
    (compareAtPrice && compareAtPrice > basePrice ? compareAtPrice - basePrice : 0) ||
    Number(product?.discountAmount) ||
    0;

  const addonSum = useMemo(
    () =>
      selectedAddons.reduce(
        (sum, item) => sum + (Number(item.price) || 0) * Math.max(1, Number(item.quantity) || 1),
        0
      ),
    [selectedAddons]
  );
  const extraSum = useMemo(
    () =>
      selectedExtras.reduce(
        (sum, item) => sum + (Number(item.price) || 0) * Math.max(1, Number(item.quantity) || 1),
        0
      ),
    [selectedExtras]
  );
  const unitPrice = basePrice + addonSum + extraSum;
  const totalPrice = unitPrice * quantity;

  const availability = useMemo(
    () => getProductAvailability(product, selectedVariant),
    [product, selectedVariant]
  );
  const canAddToCart = availability.ok;
  const maxPerOrder = Math.max(0, Number(product?.maxPerOrder) || 0);
  const maxQuantity = maxPerOrder > 0 ? maxPerOrder : 99;
  const comboItems = Array.isArray(selectedVariant?.items)
    ? selectedVariant.items.filter((item) => item && item.name)
    : Array.isArray(product?.items)
      ? product.items.filter((item) => item && item.name)
      : [];

  const prepMinutes =
    Number(selectedVariant?.preparationTime) ||
    product?.preparationTime ||
    (typeof product?.prepTime === "string"
      ? Number.parseInt(product.prepTime, 10) || 0
      : 0);
  const calories =
    Number(selectedVariant?.calories) || Number(product?.calories) || 0;
  const ingredientNames = (product?.ingredients || [])
    .map((item) => (typeof item === "string" ? item : item?.name))
    .filter(Boolean);
  const allergenList =
    (selectedVariant?.allergens?.length
      ? selectedVariant.allergens
      : product?.allergens) || [];
  const allergenText = allergenList.filter(Boolean).join(", ");
  const recipeText =
    String(selectedVariant?.recipe || "").trim() ||
    String(product?.recipe || "").trim();
  const notesText =
    String(selectedVariant?.notes || "").trim() ||
    String(product?.notes || "").trim();
  const schedule = pickSchedule(product, selectedVariant);
  const tags = product?.displayTags?.length
    ? product.displayTags
    : [
        ...(product?.isPopular ? [{ key: "popular", label: "Popular", emoji: "🔥" }] : []),
        ...(product?.isNew ? [{ key: "new", label: "New", emoji: "🆕" }] : []),
        ...(product?.isDeal ? [{ key: "deal", label: "Deal", emoji: "✨" }] : [])
      ];

  if (!product) return null;

  const isAddonSelected = (addonId) => selectedAddons.some((item) => item.id === addonId);
  const addonQuantity = (addonId) =>
    selectedAddons.find((item) => item.id === addonId)?.quantity || 0;
  const isExtraSelected = (extraId) => selectedExtras.some((item) => item.id === extraId);
  const extraQuantity = (extraId) =>
    selectedExtras.find((item) => item.id === extraId)?.quantity || 0;

  const toggleAddon = (addon) => {
    setSelectedAddons((prev) => {
      const exists = prev.some((item) => item.id === addon.id);
      if (exists) return prev.filter((item) => item.id !== addon.id);
      return [...prev, { ...addon, quantity: 1 }];
    });
  };

  const bumpAddonQty = (addon, delta) => {
    setSelectedAddons((prev) => {
      const existing = prev.find((item) => item.id === addon.id);
      const max = Number(addon.maxQuantity) > 0 ? Number(addon.maxQuantity) : 99;
      if (!existing) {
        if (delta < 0) return prev;
        return [...prev, { ...addon, quantity: 1 }];
      }
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) return prev.filter((item) => item.id !== addon.id);
      return prev.map((item) =>
        item.id === addon.id ? { ...item, quantity: Math.min(max, nextQty) } : item
      );
    });
  };

  const toggleExtra = (extra) => {
    setSelectedExtras((prev) => {
      const exists = prev.some((item) => item.id === extra.id);
      if (exists) return prev.filter((item) => item.id !== extra.id);
      return [...prev, { ...extra, quantity: 1 }];
    });
  };

  const bumpExtraQty = (extra, delta) => {
    setSelectedExtras((prev) => {
      const existing = prev.find((item) => item.id === extra.id);
      const max = Number(extra.maxQuantity) > 0 ? Number(extra.maxQuantity) : 99;
      if (!existing) {
        if (delta < 0) return prev;
        return [...prev, { ...extra, quantity: 1 }];
      }
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) return prev.filter((item) => item.id !== extra.id);
      return prev.map((item) =>
        item.id === extra.id ? { ...item, quantity: Math.min(max, nextQty) } : item
      );
    });
  };

  const handleAdd = () => {
    if (!canAddToCart) return;
    const cartModifiers = [
      ...selectedAddons,
      ...selectedExtras.map((extra) => ({ ...extra, isExtra: true }))
    ];
    onAddToCart(
      {
        ...product,
        price: basePrice,
        finalPrice: basePrice,
        selectedVariant: selectedVariant || null,
        calories: calories || product.calories,
        preparationTime: prepMinutes || product.preparationTime
      },
      quantity,
      selectedVariant?.name,
      undefined,
      cartModifiers,
      specialInstructions,
      totalPrice
    );
    onClose();
  };
  
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4 md:p-6">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />

      <div
        id="product-detail-modal"
        className="relative z-10 flex max-h-[96vh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl animate-in slide-in-from-bottom duration-300 sm:max-h-[92vh] sm:rounded-[28px] sm:animate-in sm:zoom-in-95"
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* Hero image */}
          <div className="relative aspect-[16/11] w-full overflow-hidden bg-[#F3F0EB] sm:aspect-[16/10]">
            <img
              src={product.image}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />

            <button
              type="button"
              onClick={onClose}
              className="absolute left-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-[#1A1A1A] shadow-md transition hover:bg-white"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="absolute left-3 top-14 z-10 flex flex-col gap-1.5 sm:top-3 sm:left-14 sm:flex-row">
              {tags.map((tag) => {
                const key = tag.key || tag.label;
                const isPopular = key === "popular";
                const isNew = key === "new";
                return (
                  <span
                    key={key}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white shadow-sm ${
                      isPopular
                        ? "bg-[#FF5A1F]"
                        : isNew
                          ? "bg-[#22A45D]"
                          : "bg-[#191919]/80"
                    }`}
                  >
                    {isPopular ? <Flame className="h-3 w-3 fill-current" /> : null}
                    {isNew ? <Star className="h-3 w-3 fill-current" /> : null}
                    {!isPopular && !isNew && tag.emoji ? <span>{tag.emoji}</span> : null}
                    {tag.label || key}
                  </span>
                );
              })}
            </div>

            {typeof onToggleFavorite === "function" ? (
              <button
                type="button"
                onClick={(e) => onToggleFavorite(product.id, e)}
                className={`absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center rounded-full shadow-md transition ${
                  isFavorite
                    ? "bg-[#FF5A1F] text-white"
                    : "bg-white text-[#1A1A1A] hover:text-[#FF5A1F]"
                }`}
                aria-label={isFavorite ? "Remove from favorites" : "Save to favorites"}
              >
                <Heart className={`h-4 w-4 ${isFavorite ? "fill-current" : ""}`} />
              </button>
            ) : null}

            <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between gap-2">
              {prepMinutes > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1.5 text-[11px] font-bold text-white backdrop-blur-sm">
                  <Clock className="h-3.5 w-3.5" />
                  {prepMinutes} mins
                </span>
              ) : (
                <span />
              )}
              {calories > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1.5 text-[11px] font-bold text-white backdrop-blur-sm">
                  <Flame className="h-3.5 w-3.5 text-[#FF8A3D]" />
                  {calories} kcal
                </span>
              ) : null}
            </div>
          </div>

          <div className="space-y-5 px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
            {/* Title + rating */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                {product.categoryName ? (
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#E51B23]">
                    {product.categoryName}
                  </p>
                ) : null}
                <h2 className="font-['Outfit'] text-[22px] font-extrabold leading-tight tracking-tight text-[#14181F] sm:text-2xl">
                  {product.name}
                </h2>
                {product.description ? (
                  <p className="mt-1.5 text-sm leading-relaxed text-[#7A7F87]">
                    {product.description}
                  </p>
                ) : null}
              </div>
              <div className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#EEE7DC] bg-[#FFF9F5] px-2.5 py-1.5">
                <Star className="h-3.5 w-3.5 fill-[#F5B82E] text-[#F5B82E]" />
                <span className="text-xs font-extrabold text-[#14181F]">
                  {product.rating ?? 4.8}
                </span>
                <span className="text-[11px] font-semibold text-[#9AA0A8]">
                  ({product.reviewsCount > 0 ? `${product.reviewsCount}+` : "120+"})
                </span>
              </div>
            </div>

            {/* Price row */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="font-['Outfit'] text-[26px] font-extrabold leading-none"
                style={{ color: ACCENT }}
              >
                {formatPrice(basePrice)}
              </span>
              {compareAtPrice ? (
                <span className="text-sm font-semibold text-[#9AA0A8] line-through">
                  {formatPrice(compareAtPrice)}
                </span>
              ) : null}
              {discountPct > 0 ? (
                <span className="rounded-full bg-[#FFE8E0] px-2.5 py-1 text-[11px] font-extrabold text-[#E51B23]">
                  {discountPct}% OFF
                </span>
              ) : null}
              {discountPct > 0 && discountTypeLabel ? (
                <span className="rounded-full bg-[#F6F4F1] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#6B7280]">
                  {discountTypeLabel}
                </span>
              ) : null}
              {discountAmount > 0 ? (
                <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#FFE8E0] px-2.5 py-1 text-[11px] font-bold text-[#FF5A1F]">
                  <Tag className="h-3 w-3" />
                  Save {formatPrice(discountAmount)}
                </span>
              ) : null}
            </div>

            {!canAddToCart ? (
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wide text-amber-800">
                    Ordering paused
                  </p>
                  <p className="mt-0.5 text-xs font-medium leading-relaxed text-amber-900/80">
                    {availability.reason}
                  </p>
                </div>
              </div>
            ) : null}

            {/* Select size / deal option */}
            {activeVariants.length > 0 ? (
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#14181F]">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full"
                    style={{ background: "#FFE8E0", color: ACCENT }}
                  >
                    <Pizza className="h-3.5 w-3.5" />
                  </span>
                  {product.isDeal ? "Select Option" : "Select Size"}
                </h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {activeVariants.map((variant) => {
                    const isSelected = selectedVariant?.id === variant.id;
                    const sell = variantSellPrice(variant, product);
                    const pct = variantDiscountPct(variant, product);
                    const portion = variant.portion
                      ? String(variant.portion).replace(/person/i, (m) =>
                          m.toLowerCase() === "person" ? "person" : m
                        )
                      : "";
                    const thumb = variant.image || product.image;
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setSelectedVariantId(variant.id)}
                        className={`relative flex flex-col items-center rounded-2xl border-2 px-2 pb-3 pt-3 text-center transition-all ${
                          isSelected
                            ? "border-[#FF5A1F] bg-[#FFF5F0] shadow-[0_0_0_1px_rgba(255,90,31,0.15)]"
                            : "border-[#ECE7E1] bg-white hover:border-[#FFD0BC]"
                        }`}
                      >
                        {isSelected ? (
                          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#FF5A1F] text-white">
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                        ) : pct > 0 ? (
                          <span className="absolute -right-1 -top-1 rounded-full bg-[#E51B23] px-1.5 py-0.5 text-[9px] font-black text-white shadow-sm">
                            {pct}% OFF
                          </span>
                        ) : null}

                        <span className="mb-2 flex h-11 w-11 items-center justify-center overflow-hidden rounded-full bg-[#F7F1E7]">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt=""
                              className="h-full w-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <Pizza className="h-5 w-5 text-[#FF5A1F]" />
                          )}
                        </span>
                        <span className="text-[12px] font-extrabold leading-tight text-[#14181F]">
                          {variant.name || variant.size}
                        </span>
                        {portion ? (
                          <span className="mt-0.5 text-[10px] font-semibold text-[#9AA0A8]">
                            {portion}
                          </span>
                        ) : null}
                        <span
                          className="mt-1.5 text-[12px] font-extrabold"
                          style={{ color: ACCENT }}
                        >
                          {formatPrice(sell)}
                        </span>
                        {pct > 0 && String(variant.discountType || "").trim() ? (
                          <span className="mt-1 text-[9px] font-bold uppercase tracking-wide text-[#9AA0A8]">
                            {variant.discountType}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Deal combo items */}
            {comboItems.length > 0 ? (
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#14181F]">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full"
                    style={{ background: "#FFE8E0", color: ACCENT }}
                  >
                    <UtensilsCrossed className="h-3.5 w-3.5" />
                  </span>
                  What&apos;s Included
                </h3>
                <div className="space-y-2">
                  {comboItems.map((item, index) => (
                    <div
                      key={`${item.id || item.name}-${index}`}
                      className="flex items-center gap-3 rounded-2xl border border-[#ECE7E1] bg-[#FBF9F6] px-3 py-2.5"
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F7F1E7]">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt=""
                            className="h-full w-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <ChefHat className="h-4 w-4 text-[#9AA0A8]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-extrabold text-[#14181F]">
                          {item.name}
                        </p>
                        <p className="text-[11px] font-semibold text-[#9AA0A8]">
                          Qty {Math.max(1, Number(item.quantity) || 1)}
                        </p>
                      </div>
                      {Number(item.price) > 0 ? (
                        <span className="shrink-0 text-[12px] font-extrabold text-[#14181F]">
                          {formatPrice(item.price)}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {product.isDeal && product.termsAndConditions ? (
              <p className="rounded-2xl border border-[#EEE7DC] bg-[#F6F4F1] px-3.5 py-3 text-[11px] font-medium leading-relaxed text-[#7A7F87]">
                {product.termsAndConditions}
              </p>
            ) : null}

            {/* Add-ons (modifiers) — same compact rows as extras */}
            {availableAddonsList.length > 0 ? (
              <section>
                <h3 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold text-[#14181F]">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full"
                    style={{ background: "#FFE8E0", color: ACCENT }}
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                  Add-ons
                  <span className="text-xs font-semibold text-[#9AA0A8]">(Optional)</span>
                </h3>
                <div className="overflow-hidden rounded-2xl border border-[#ECE7E1] bg-white">
                  {availableAddonsList.map((addon, index) => {
                    const checked = isAddonSelected(addon.id);
                    const qty = addonQuantity(addon.id);
                    const max = Number(addon.maxQuantity) > 0 ? Number(addon.maxQuantity) : 99;
                    const unitLabel = `${addon.unitQuantity || 1} ${addon.unit || "pc"}`;
                    return (
                      <div
                        key={addon.id}
                        className={`flex items-center gap-2.5 px-3 py-2.5 transition-colors ${
                          index > 0 ? "border-t border-[#F0EBE4]" : ""
                        } ${checked ? "bg-[#FFF5F0]" : "bg-white"}`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleAddon(addon)}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            checked
                              ? "border-[#FF5A1F] bg-[#FF5A1F] text-white"
                              : "border-[#CFC8BE] bg-white"
                          }`}
                          aria-label={`Toggle ${addon.name}`}
                        >
                          {checked ? <Check className="h-3 w-3 stroke-[3]" /> : null}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleAddon(addon)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          title={addon.name}
                        >
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[#F7F1E7]">
                            {addon.image ? (
                              <img
                                src={addon.image}
                                alt=""
                                className="h-full w-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Leaf className="h-3.5 w-3.5 text-[#7A7F87]" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate text-[12px] font-extrabold text-[#14181F]">
                                {addon.name}
                              </span>
                              <span className="shrink-0 rounded-md bg-[#F6F4F1] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#6B7280]">
                                {unitLabel}
                              </span>
                              {addon.isRequired ? (
                                <span className="shrink-0 rounded-md bg-[#FFE8E0] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#FF5A1F]">
                                  Required
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                              <span
                                className="shrink-0 text-[11px] font-bold"
                                style={{ color: ACCENT }}
                              >
                                {formatPrice(addon.price)}
                              </span>
                              {Number(addon.maxQuantity) > 0 ? (
                                <span className="text-[10px] font-medium text-[#9AA0A8]">
                                  · max {addon.maxQuantity}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {checked && qty > 1 ? (
                            <span className="min-w-4 text-center text-[11px] font-extrabold text-[#14181F]">
                              ×{qty}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => bumpAddonQty(addon, 1)}
                            disabled={checked && qty >= max}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FFE8E0] text-[#FF5A1F] transition hover:bg-[#FFD8C8] disabled:opacity-40"
                            aria-label={`Add more ${addon.name}`}
                          >
                            <Plus className="h-3.5 w-3.5 stroke-[3]" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Extras (upsells) — compact rows */}
            {availableExtrasList.length > 0 ? (
              <section>
                <h3 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold text-[#14181F]">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full"
                    style={{ background: "#FFE8E0", color: ACCENT }}
                  >
                    <UtensilsCrossed className="h-3.5 w-3.5" />
                  </span>
                  Extras
                  <span className="text-xs font-semibold text-[#9AA0A8]">(Optional)</span>
                </h3>
                <div className="overflow-hidden rounded-2xl border border-[#ECE7E1] bg-white">
                  {availableExtrasList.map((extra, index) => {
                    const checked = isExtraSelected(extra.id);
                    const qty = extraQuantity(extra.id);
                    const max = Number(extra.maxQuantity) > 0 ? Number(extra.maxQuantity) : 99;
                    const unitLabel = `${extra.unitQuantity || 1} ${extra.unit || "pc"}`;
                    return (
                      <div
                        key={extra.id}
                        className={`flex items-center gap-2.5 px-3 py-2.5 transition-colors ${
                          index > 0 ? "border-t border-[#F0EBE4]" : ""
                        } ${checked ? "bg-[#FFF5F0]" : "bg-white"}`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleExtra(extra)}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            checked
                              ? "border-[#FF5A1F] bg-[#FF5A1F] text-white"
                              : "border-[#CFC8BE] bg-white"
                          }`}
                          aria-label={`Toggle ${extra.name}`}
                        >
                          {checked ? <Check className="h-3 w-3 stroke-[3]" /> : null}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleExtra(extra)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                          title={extra.description || extra.name}
                        >
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[#F7F1E7]">
                            {extra.image ? (
                              <img
                                src={extra.image}
                                alt=""
                                className="h-full w-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Leaf className="h-3.5 w-3.5 text-[#7A7F87]" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate text-[12px] font-extrabold text-[#14181F]">
                                {extra.name}
                              </span>
                              <span className="shrink-0 rounded-md bg-[#F6F4F1] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#6B7280]">
                                {unitLabel}
                              </span>
                            </div>
                            <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                              <span
                                className="shrink-0 text-[11px] font-bold"
                                style={{ color: ACCENT }}
                              >
                                {formatPrice(extra.price)}
                              </span>
                              {Number(extra.maxQuantity) > 0 ? (
                                <span className="text-[10px] font-medium text-[#9AA0A8]">
                                  · max {extra.maxQuantity}
                                </span>
                              ) : null}
                              {extra.description ? (
                                <span className="min-w-0 truncate text-[10px] font-medium text-[#9AA0A8]">
                                  · {extra.description}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {checked && qty > 1 ? (
                            <span className="min-w-4 text-center text-[11px] font-extrabold text-[#14181F]">
                              ×{qty}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => bumpExtraQty(extra, 1)}
                            disabled={checked && qty >= max}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FFE8E0] text-[#FF5A1F] transition hover:bg-[#FFD8C8] disabled:opacity-40"
                            aria-label={`Add more ${extra.name}`}
                          >
                            <Plus className="h-3.5 w-3.5 stroke-[3]" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Info grid */}
            {(prepMinutes > 0 ||
              calories > 0 ||
              allergenText ||
              ingredientNames.length > 0 ||
              schedule.availableFrom ||
              schedule.availableDays.length > 0) && (
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#F6F4F1] p-3 sm:grid-cols-4 sm:gap-1">
                {prepMinutes > 0 ? (
                  <div className="flex flex-col items-center gap-1 px-1 py-2 text-center">
                    <ChefHat className="h-4 w-4 text-[#FF5A1F]" />
                    <span className="text-[10px] font-bold uppercase tracking-wide text-[#9AA0A8]">
                      Preparation
                    </span>
                    <span className="text-[11px] font-extrabold text-[#14181F]">
                      {prepMinutes} mins
                    </span>
                  </div>
                ) : null}
                {calories > 0 ? (
                  <div className="flex flex-col items-center gap-1 px-1 py-2 text-center">
                    <Flame className="h-4 w-4 text-[#FF5A1F]" />
                    <span className="text-[10px] font-bold uppercase tracking-wide text-[#9AA0A8]">
                      Calories
                    </span>
                    <span className="text-[11px] font-extrabold text-[#14181F]">
                      {calories} kcal
                    </span>
                  </div>
                ) : null}
                {schedule.availableFrom && schedule.availableTo ? (
                  <div className="flex flex-col items-center gap-1 px-1 py-2 text-center">
                    <Clock className="h-4 w-4 text-[#FF5A1F]" />
                    <span className="text-[10px] font-bold uppercase tracking-wide text-[#9AA0A8]">
                      Hours
                    </span>
                    <span className="text-[11px] font-extrabold text-[#14181F]">
                      {schedule.availableFrom}–{schedule.availableTo}
                    </span>
                  </div>
                ) : null}
                {allergenText ? (
                  <div className="flex flex-col items-center gap-1 px-1 py-2 text-center">
                    <Leaf className="h-4 w-4 text-[#22A45D]" />
                    <span className="text-[10px] font-bold uppercase tracking-wide text-[#9AA0A8]">
                      Allergens
                    </span>
                    <span className="line-clamp-2 text-[11px] font-extrabold text-[#14181F]">
                      {allergenText}
                    </span>
                  </div>
                ) : null}
                {ingredientNames.length > 0 ? (
                  <div className="flex flex-col items-center gap-1 px-1 py-2 text-center">
                    <UtensilsCrossed className="h-4 w-4 text-[#FF5A1F]" />
                    <span className="text-[10px] font-bold uppercase tracking-wide text-[#9AA0A8]">
                      Ingredients
                    </span>
                    <span className="line-clamp-2 text-[11px] font-extrabold text-[#14181F]">
                      {ingredientNames.join(", ")}
                    </span>
                  </div>
                ) : null}
              </div>
            )}

            {schedule.availableDays.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {schedule.availableDays.map((day) => (
                  <span
                    key={day}
                    className="rounded-lg bg-[#FF5A1F]/10 px-2.5 py-1 text-[10px] font-bold capitalize text-[#FF5A1F]"
                  >
                    {String(day).slice(0, 3)}
                  </span>
                ))}
              </div>
            ) : null}

            {recipeText ? (
              <div className="rounded-2xl border border-[#EEE7DC] bg-[#FBF9F6] px-3.5 py-3">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9AA0A8]">
                  Recipe
                </p>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#5B616B]">
                  {recipeText}
                </p>
              </div>
            ) : null}

            {notesText ? (
              <div className="rounded-2xl border border-[#EEE7DC] bg-[#FBF9F6] px-3.5 py-3">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9AA0A8]">
                  Notes
                </p>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#5B616B]">
                  {notesText}
                </p>
              </div>
            ) : null}

            {/* Special instructions */}
            <div>
              <label
                htmlFor="special-instructions"
                className="mb-2 block text-xs font-extrabold uppercase tracking-wider text-[#14181F]"
              >
                Special Instructions
              </label>
              <textarea
                id="special-instructions"
                rows={2}
                placeholder="e.g. Extra napkins, sauce on the side..."
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                className="w-full rounded-2xl border border-[#ECE7E1] bg-[#FBF9F6] p-3 text-xs text-[#14181F] placeholder-[#B0B5BC] outline-none transition focus:border-[#FF5A1F] sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* Sticky footer */}
        <div className="flex items-center gap-3 border-t border-[#EEE7DC] bg-white px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex items-center gap-1 rounded-full border border-[#ECE7E1] bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={quantity <= 1 || !canAddToCart}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#14181F] transition hover:bg-[#FFF5F0] disabled:opacity-30"
              aria-label="Decrease quantity"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-7 text-center text-sm font-extrabold text-[#14181F]">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
              disabled={!canAddToCart || quantity >= maxQuantity}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#14181F] transition hover:bg-[#FFF5F0] disabled:opacity-30"
              aria-label="Increase quantity"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <button
            id="modal-add-to-cart-cta"
            type="button"
            onClick={handleAdd}
            disabled={!canAddToCart}
            className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-full px-4 py-3.5 text-sm font-extrabold text-white shadow-lg transition enabled:hover:-translate-y-0.5 enabled:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-55"
            style={{ background: canAddToCart ? ACCENT : "#9AA0A8" }}
          >
            <ShoppingCart className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {canAddToCart
                ? `Add to Cart · ${formatPrice(totalPrice)}`
                : "Unavailable now"}
            </span>
            {canAddToCart ? <ArrowRight className="h-4 w-4 shrink-0" /> : null}
          </button>
        </div>
      </div>
    </div>
  );
};

export { ProductDetailModal };
