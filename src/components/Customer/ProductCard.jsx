import {
  Star,
  Plus,
  Heart,
  Flame,
  Clock,
  SlidersHorizontal,
  Layers3,
  Sparkles,
  Leaf,
  Tag
} from "lucide-react";
import { useRestaurant } from "@/contexts/RestaurantContext";

function discountPercentOf(product) {
  const explicit = Number(product.discountPercent ?? product.discount);
  if (explicit > 0) return Math.round(explicit);
  const original = Number(product.originalPrice || product.listPrice || 0);
  const price = Number(product.price || product.finalPrice || 0);
  if (original > price && original > 0) {
    return Math.round(((original - price) / original) * 100);
  }
  return 0;
}

function statusBadge(product) {
  if (product.isDeal) {
    return {
      key: "deal",
      label: "Deal",
      className: "bg-[#E51B23] text-white",
      icon: <Sparkles className="h-3 w-3" />
    };
  }
  if (product.isBestseller) {
    return {
      key: "bestseller",
      label: "Best Seller",
      className: "bg-[#E51B23] text-white",
      icon: <Flame className="h-3 w-3 fill-current" />
    };
  }
  if (product.isNew) {
    return {
      key: "new",
      label: "New",
      className: "bg-[#F5B82E] text-[#191919]",
      icon: <Sparkles className="h-3 w-3" />
    };
  }
  if (product.isPopular) {
    return {
      key: "popular",
      label: "Popular",
      className: "bg-[#FF5A1F] text-white",
      icon: <Flame className="h-3 w-3 fill-current" />
    };
  }
  if (product.isFeatured) {
    return {
      key: "featured",
      label: "Featured",
      className: "bg-[#191919] text-white",
      icon: <Star className="h-3 w-3 fill-current" />
    };
  }
  if (product.isRecommended) {
    return {
      key: "recommended",
      label: "Recommended",
      className: "bg-[#0F766E] text-white",
      icon: <Heart className="h-3 w-3 fill-current" />
    };
  }
  return null;
}

const ProductCard = ({ product, onSelect, onQuickAdd, isFavorite, onToggleFavorite }) => {
  const { formatPrice } = useRestaurant();
  const pct = discountPercentOf(product);
  const sell = Number(product.price || product.finalPrice || 0);
  const original =
    Number(product.originalPrice || product.listPrice || 0) > sell
      ? Number(product.originalPrice || product.listPrice)
      : null;
  const variants = (product.variants || []).filter((v) => v.isActive !== false);
  const primaryVariant = variants[0] || null;
  const prepMinutes =
    Number(product.preparationTime) ||
    Number(primaryVariant?.preparationTime) ||
    (typeof product.prepTime === "string"
      ? Number.parseInt(product.prepTime, 10) || 0
      : 0);
  const prepLabel = prepMinutes > 0 ? `${prepMinutes} mins` : product.prepTime || "";
  const calories =
    Number(product.calories) || Number(primaryVariant?.calories) || 0;
  const addons = (product.availableAddons || product.addons || []).filter(
    (a) => a.isActive !== false
  );
  const extras = (product.availableExtras || product.extras || []).filter(
    (e) => e.isActive !== false
  );
  const hasVariants = variants.length > 0;
  const opensCustomize =
    hasVariants || product.isDeal === true || addons.length > 0 || extras.length > 0;
  const allergens = (
    product.allergens?.length
      ? product.allergens
      : primaryVariant?.allergens || []
  )
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  const badge = statusBadge(product);
  const availableFrom =
    String(product.availableFrom || "").trim() ||
    String(primaryVariant?.availableFrom || "").trim();
  const availableTo =
    String(product.availableTo || "").trim() ||
    String(primaryVariant?.availableTo || "").trim();
  const timeWindow =
    availableFrom && availableTo ? `${availableFrom}–${availableTo}` : "";

  const handleAction = (e) => {
    e.stopPropagation();
    if (opensCustomize) {
      onSelect(product);
      return;
    }
    onQuickAdd(product, e);
  };

  return (
    <article
      id={`product-card-${product.id}`}
      onClick={() => onSelect(product)}
      className="group relative flex h-full min-h-[360px] cursor-pointer flex-col overflow-hidden rounded-2xl border border-[#EEE7DC] bg-white shadow-soft-card transition-all duration-300 hover:-translate-y-1 hover:shadow-soft-card-hover sm:min-h-[400px] sm:rounded-3xl"
    >
      {/* Image — taller */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F7F1E7] sm:aspect-[5/4]">
        <img
          src={product.image}
          alt={product.name}
          referrerPolicy="no-referrer"
          decoding="async"
          className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
          loading="lazy"
        />

        {/* Status badge (once) */}
        {badge ? (
          <span
            className={`absolute left-2.5 top-2.5 z-10 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide shadow-sm ${badge.className}`}
          >
            {badge.icon}
            {badge.label}
          </span>
        ) : null}

        {/* Discount tag on image — separate, not duplicated below */}
        {pct > 0 ? (
          <span className="absolute right-2.5 top-12 z-10 inline-flex items-center gap-1 rounded-full bg-[#2E9B5B] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white shadow-md sm:top-2.5 sm:right-12">
            <Tag className="h-3 w-3" />
            {pct}% OFF
          </span>
        ) : null}

        <button
          type="button"
          onClick={(e) => onToggleFavorite(product.id, e)}
          className={`absolute right-2.5 top-2.5 z-20 flex h-8 w-8 items-center justify-center rounded-full shadow-sm transition-all duration-200 sm:h-9 sm:w-9 ${
            isFavorite
              ? "bg-[#E51B23] text-white"
              : "bg-white/95 text-neutral-500 hover:text-[#E51B23]"
          }`}
          aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
        >
          <Heart className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${isFavorite ? "fill-current" : ""}`} />
        </button>

        <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex flex-wrap items-center gap-1.5">
          {prepLabel ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur-sm">
              <Clock className="h-3 w-3" />
              {prepLabel}
            </span>
          ) : null}
          {calories > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur-sm">
              <Flame className="h-3 w-3 text-[#F5B82E]" />
              {calories} kcal
            </span>
          ) : null}
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:gap-2 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Star className="h-3.5 w-3.5 fill-[#F5B82E] text-[#F5B82E]" />
            <span className="text-xs font-extrabold text-[#191919]">
              {product.rating ?? 4.8}
            </span>
            <span className="text-[11px] text-[#777777]">
              ({product.reviewsCount || 0})
            </span>
          </div>
          {timeWindow ? (
            <span className="truncate text-[10px] font-semibold text-[#777777]">
              {timeWindow}
            </span>
          ) : null}
        </div>

        {product.categoryName ? (
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E51B23]">
            {product.categoryName}
          </p>
        ) : null}

        <h3 className="font-['Outfit'] text-[15px] font-black leading-snug text-[#191919] transition-colors group-hover:text-[#E51B23] sm:text-base">
          {product.name}
        </h3>

        {product.description ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-[#777777] sm:text-[13px]">
            {product.description}
          </p>
        ) : null}

        {/* Customer-useful facts — no duplicate promo chips */}
        <div className="mt-0.5 flex flex-wrap gap-1.5">
          {hasVariants ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF4ED] px-2 py-0.5 text-[10px] font-bold text-[#C94312]">
              <Layers3 className="h-3 w-3" />
              {variants.length} size{variants.length === 1 ? "" : "s"}
            </span>
          ) : null}
          {addons.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F1EC] px-2 py-0.5 text-[10px] font-bold text-[#5C564E]">
              <Plus className="h-3 w-3" />
              {addons.length} add-on{addons.length === 1 ? "" : "s"}
            </span>
          ) : null}
          {extras.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF4ED] px-2 py-0.5 text-[10px] font-bold text-[#C94312]">
              <Sparkles className="h-3 w-3" />
              {extras.length} upsell{extras.length === 1 ? "" : "s"}
            </span>
          ) : null}
          {allergens.length > 0 ? (
            <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#EEF8F0] px-2 py-0.5 text-[10px] font-bold text-[#2E9B5B]">
              <Leaf className="h-3 w-3 shrink-0" />
              <span className="truncate">{allergens.slice(0, 2).join(", ")}</span>
            </span>
          ) : null}
        </div>

        <div className="mt-auto flex items-end justify-between gap-2 border-t border-[#EEE7DC]/80 pt-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="font-['Outfit'] text-base font-black text-[#191919] sm:text-lg">
                {formatPrice(sell)}
              </span>
              {original ? (
                <span className="text-[11px] font-semibold text-[#777777] line-through">
                  {formatPrice(original)}
                </span>
              ) : null}
            </div>
            {hasVariants ? (
              <p className="mt-0.5 text-[10px] font-medium text-[#777777]">From base size</p>
            ) : product.isDeal ? (
              <p className="mt-0.5 text-[10px] font-medium text-[#777777]">Combo deal</p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleAction}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#E51B23] px-3 py-2 text-[11px] font-bold text-white shadow-glow-red transition-all duration-200 hover:bg-[#B90F16] active:scale-95 sm:text-xs"
            title={opensCustomize ? `Customize ${product.name}` : `Add ${product.name}`}
            aria-label={opensCustomize ? `Customize ${product.name}` : `Add ${product.name}`}
          >
            {opensCustomize ? (
              <>
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Customize</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Add</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
};

export { ProductCard };
