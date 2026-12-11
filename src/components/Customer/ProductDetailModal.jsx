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

function getProductAvailability(product) {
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

  const days = Array.isArray(product.availableDays)
    ? product.availableDays.map((day) => String(day).toLowerCase())
    : [];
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

  const fromMinutes = parseTimeToMinutes(product.availableFrom);
  const toMinutes = parseTimeToMinutes(product.availableTo);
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
        reason: `Available between ${product.availableFrom} – ${product.availableTo} only.`
      };
    }
  }

  return { ok: true, reason: "" };
}

function variantSellPrice(variant, product) {
  if (variant) {
    if (variant.hasDiscount && Number(variant.finalPrice) > 0) return Number(variant.finalPrice);
    if (Number(variant.price) > 0) return Number(variant.price);
  }
  if (product?.hasDiscount && Number(product.finalPrice) > 0) return Number(product.finalPrice);
  return Number(product?.price) || 0;
}

function variantListPrice(variant, product) {
  if (variant) {
    return (
      Number(variant.listPrice ?? variant.originalPrice ?? variant.sellingPrice) ||
      Number(variant.price) ||
      0
    );
  }
  return Number(product?.listPrice ?? product?.originalPrice ?? product?.sellingPrice) || 0;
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

  const [quantity, setQuantity] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  /** @type {Array<{id:string,name:string,price:number,quantity:number,maxQuantity?:number}>} */
  const [selectedAddons, setSelectedAddons] = useState([]);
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
  const unitPrice = basePrice + addonSum;
  const totalPrice = unitPrice * quantity;

  const availability = useMemo(() => getProductAvailability(product), [product]);
  const canAddToCart = availability.ok;

  const prepMinutes =
    product?.preparationTime ||
    (typeof product?.prepTime === "string"
      ? Number.parseInt(product.prepTime, 10) || 0
      : 0);
  const calories = Number(product?.calories) || 0;
  const ingredientNames = (product?.ingredients || [])
    .map((item) => (typeof item === "string" ? item : item?.name))
    .filter(Boolean);
  const allergenText = (product?.allergens || []).filter(Boolean).join(", ");
  const tags = product?.displayTags?.length
    ? product.displayTags
    : [
        ...(product?.isPopular ? [{ key: "popular", label: "Popular", emoji: "🔥" }] : []),
        ...(product?.isNew ? [{ key: "new", label: "New", emoji: "🆕" }] : [])
      ];

  if (!product) return null;

  const isAddonSelected = (addonId) => selectedAddons.some((item) => item.id === addonId);
  const addonQuantity = (addonId) =>
    selectedAddons.find((item) => item.id === addonId)?.quantity || 0;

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

  const handleAdd = () => {
    if (!canAddToCart) return;
    onAddToCart(
      {
        ...product,
        price: basePrice,
        finalPrice: basePrice,
        selectedVariant: selectedVariant || null
      },
      quantity,
      selectedVariant?.name,
      undefined,
      selectedAddons,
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

            {/* Select size */}
            {activeVariants.length > 0 ? (
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#14181F]">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full"
                    style={{ background: "#FFE8E0", color: ACCENT }}
                  >
                    <Pizza className="h-3.5 w-3.5" />
                  </span>
                  Select Size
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
                          {product.image ? (
                            <img
                              src={product.image}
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
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Add extras */}
            {availableAddonsList.length > 0 ? (
              <section>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#14181F]">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full"
                    style={{ background: "#FFE8E0", color: ACCENT }}
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                  Add Extras
                  <span className="text-xs font-semibold text-[#9AA0A8]">(Optional)</span>
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {availableAddonsList.map((addon) => {
                    const checked = isAddonSelected(addon.id);
                    const qty = addonQuantity(addon.id);
                    const max = Number(addon.maxQuantity) > 0 ? Number(addon.maxQuantity) : 99;
                    return (
                      <div
                        key={addon.id}
                        className={`flex items-center gap-2.5 rounded-2xl border px-2.5 py-2.5 transition-all ${
                          checked
                            ? "border-[#FF5A1F] bg-[#FFF5F0]"
                            : "border-[#ECE7E1] bg-white"
                        }`}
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

                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F7F1E7]">
                          {addon.image ? (
                            <img
                              src={addon.image}
                              alt=""
                              className="h-full w-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <Leaf className="h-4 w-4 text-[#7A7F87]" />
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleAddon(addon)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block truncate text-[12px] font-extrabold text-[#14181F]">
                            {addon.name}
                          </span>
                          <span
                            className="mt-0.5 block text-[11px] font-bold"
                            style={{ color: ACCENT }}
                          >
                            {formatPrice(addon.price)}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => bumpAddonQty(addon, 1)}
                          disabled={checked && qty >= max}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FFE8E0] text-[#FF5A1F] transition hover:bg-[#FFD8C8] disabled:opacity-40"
                          aria-label={`Add more ${addon.name}`}
                        >
                          <Plus className="h-3.5 w-3.5 stroke-[3]" />
                        </button>
                        {checked && qty > 1 ? (
                          <span className="min-w-4 text-center text-[11px] font-extrabold text-[#14181F]">
                            ×{qty}
                          </span>
                        ) : null}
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
              ingredientNames.length > 0) && (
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
                placeholder={product.notes || "e.g. Extra napkins, sauce on the side..."}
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
              onClick={() => setQuantity((q) => q + 1)}
              disabled={!canAddToCart}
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
