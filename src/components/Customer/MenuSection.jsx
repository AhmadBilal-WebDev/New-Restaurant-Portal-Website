import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { ProductCard } from "./ProductCard";
import {
  Search,
  X,
  SlidersHorizontal,
  Utensils,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Zap,
  Star
} from "lucide-react";
import { useRestaurant } from '@/contexts/RestaurantContext';
import heroMealImg from '@/assets/images/hero_burger_meal_1789195599245.jpg';
import { categoryTagLabel } from '@/shared/lib/catalogApi';

function CategoryProductScroller({
  products,
  onSelectProduct,
  onQuickAdd,
  favorites,
  onToggleFavorite
}) {
  const scrollerRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const useCarousel = products.length > 4;

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const max = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(max > 8 && el.scrollLeft < max - 8);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return undefined;
    const onScroll = () => updateScrollState();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", updateScrollState);
    const timer = window.setTimeout(updateScrollState, 80);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", updateScrollState);
      window.clearTimeout(timer);
    };
  }, [products, updateScrollState, useCarousel]);

  const scrollByDir = (direction) => {
    const el = scrollerRef.current;
    if (!el) return;
    const amount = Math.max(240, Math.floor(el.clientWidth * 0.85));
    el.scrollBy({
      left: direction === "left" ? -amount : amount,
      behavior: "smooth"
    });
  };

  if (!useCarousel) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 md:gap-5 lg:grid-cols-4">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onSelect={onSelectProduct}
            onQuickAdd={onQuickAdd}
            isFavorite={favorites.includes(product.id)}
            onToggleFavorite={onToggleFavorite}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="relative">
      {canScrollLeft ? (
        <button
          type="button"
          onClick={() => scrollByDir("left")}
          className="absolute left-0 top-1/2 z-20 hidden h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#EEE7DC] bg-white text-[#191919] shadow-md transition hover:border-[#FF5A1F]/40 hover:text-[#FF5A1F] sm:flex"
          aria-label="Scroll products left"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      ) : null}
      {canScrollRight ? (
        <button
          type="button"
          onClick={() => scrollByDir("right")}
          className="absolute right-0 top-1/2 z-20 hidden h-11 w-11 translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#EEE7DC] bg-white text-[#191919] shadow-md transition hover:border-[#FF5A1F]/40 hover:text-[#FF5A1F] sm:flex"
          aria-label="Scroll products right"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      ) : null}

      <div className="mb-2 flex items-center justify-end gap-2 sm:hidden">
        <button
          type="button"
          onClick={() => scrollByDir("left")}
          disabled={!canScrollLeft}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#EEE7DC] bg-white text-[#191919] shadow-sm disabled:opacity-35"
          aria-label="Scroll products left"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => scrollByDir("right")}
          disabled={!canScrollRight}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#EEE7DC] bg-white text-[#191919] shadow-sm disabled:opacity-35"
          aria-label="Scroll products right"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div
        ref={scrollerRef}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 [-ms-overflow-style:none] [scrollbar-width:none] sm:gap-4 md:gap-5 [&::-webkit-scrollbar]:hidden"
      >
        {products.map((product) => (
          <div
            key={product.id}
            className="w-[min(78vw,280px)] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] md:w-[calc((100%-2.5rem)/3)] lg:w-[calc((100%-3.75rem)/4)]"
          >
            <ProductCard
              product={product}
              onSelect={onSelectProduct}
              onQuickAdd={onQuickAdd}
              isFavorite={favorites.includes(product.id)}
              onToggleFavorite={onToggleFavorite}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

const MenuSection = ({
  products,
  categories: categoriesProp,
  catalogReady,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onSelectProduct,
  onQuickAdd,
  favorites,
  onToggleFavorite
}) => {
  const { categories: contextCategories } = useRestaurant();
  const categories = categoriesProp || contextCategories;
  const [sortBy, setSortBy] = useState("recommended");
  const scrollContainerRef = useRef(null);
  const activeCategories = catalogReady ? categories.filter(
    (c) => c.isActive !== false && c.id !== "all" && c.name.toLowerCase() !== "all items"
  ) : [];
  const scrollCategories = (direction) => {
    if (scrollContainerRef.current) {
      const scrollAmount = 260;
      scrollContainerRef.current.scrollBy({
        left: direction === "left" ? -scrollAmount : scrollAmount,
        behavior: "smooth"
      });
    }
  };
  const getNumericPrice = (p) => {
    if (typeof p.price === "number") return p.price;
    const parsed = parseFloat(String(p.price).replace(/[^0-9.]/g, ""));
    return isNaN(parsed) ? 0 : parsed;
  };
  const getNumericRating = (p) => {
    if (typeof p.rating === "number") return p.rating;
    const parsed = parseFloat(String(p.rating));
    return isNaN(parsed) ? 0 : parsed;
  };
  const sortProducts = (list) => {
    const result = [...list];
    if (sortBy === "price-asc") {
      result.sort((a, b) => getNumericPrice(a) - getNumericPrice(b));
    } else if (sortBy === "price-desc") {
      result.sort((a, b) => getNumericPrice(b) - getNumericPrice(a));
    } else if (sortBy === "rating") {
      result.sort((a, b) => getNumericRating(b) - getNumericRating(a));
    } else if (sortBy === "popular") {
      result.sort((a, b) => (b.reviewsCount || 0) - (a.reviewsCount || 0));
    } else {
      result.sort((a, b) => {
        const aBest = a.isBestseller || a.isPopular ? 1 : 0;
        const bBest = b.isBestseller || b.isPopular ? 1 : 0;
        if (aBest !== bBest) return bBest - aBest;
        return getNumericRating(b) - getNumericRating(a);
      });
    }
    return result;
  };
  const matchesSearch = (p, q) => {
    if (!q) return true;
    const tagMatch = (p.tags || []).some((t) => {
      const key = typeof t === "string" ? t : t?.key || t?.label || "";
      return String(key).toLowerCase().includes(q);
    });
    const displayTagMatch = (p.displayTags || []).some((t) =>
      `${t.label || ""} ${t.key || ""}`.toLowerCase().includes(q)
    );
    return (
      (p.name || "").toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q) ||
      (p.categoryName || "").toLowerCase().includes(q) ||
      (p.category || "").toLowerCase().includes(q) ||
      tagMatch ||
      displayTagMatch
    );
  };

  const filteredAndSortedProducts = useMemo(() => {
    let result = catalogReady ? [...products] : [];
    if (selectedCategory !== "all") {
      result = result.filter((p) => p.category === selectedCategory);
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) result = result.filter((p) => matchesSearch(p, q));
    return sortProducts(result);
  }, [catalogReady, products, selectedCategory, searchQuery, sortBy]);

  const categorySections = useMemo(() => {
    if (!catalogReady) return [];
    const q = searchQuery.trim().toLowerCase();
    const ordered = [...activeCategories].sort((a, b) => {
      const ao = Number(a.displayOrder ?? a.order ?? a.sort ?? 0);
      const bo = Number(b.displayOrder ?? b.order ?? b.sort ?? 0);
      if (ao !== bo) return ao - bo;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
    const source =
      selectedCategory === "all"
        ? ordered
        : ordered.filter((c) => c.id === selectedCategory);

    return source
      .map((category) => {
        let items = products.filter((p) => p.category === category.id);
        if (q) items = items.filter((p) => matchesSearch(p, q));
        items = sortProducts(items);
        return { category, products: items };
      })
      .filter((section) => (q ? section.products.length > 0 : true));
  }, [
    catalogReady,
    products,
    activeCategories,
    selectedCategory,
    searchQuery,
    sortBy
  ]);

  const useSectionLayout = !searchQuery.trim();
  const activeCategoryObj = activeCategories.find((c) => c.id === selectedCategory);

  const handleSelectCategory = (categoryId) => {
    onSelectCategory(categoryId);
    if (categoryId !== "all") {
      requestAnimationFrame(() => {
        document
          .getElementById(`menu-category-${categoryId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  const renderProductGrid = (list) => (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 md:gap-5 lg:grid-cols-4">
      {list.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          onSelect={onSelectProduct}
          onQuickAdd={onQuickAdd}
          isFavorite={favorites.includes(product.id)}
          onToggleFavorite={onToggleFavorite}
        />
      ))}
    </div>
  );
  return (
    <section
      id="menu-section"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 scroll-mt-20"
    >
      {
    /* ========================================================
        EXPLORE THE MENU SECTION HEADER (Matches Screenshot)
    ======================================================== */
  }
      <div className="text-center mb-6 sm:mb-8">
        <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#E51B23]/10 text-[#E51B23] text-xs font-black uppercase tracking-wider mb-2.5 shadow-2xs">
          <Zap className="w-3.5 h-3.5 fill-current" />
          <span>Fresh &amp; Tasty</span>
        </div>
        <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-[#191919] uppercase tracking-wider font-['Outfit']">
          Explore The Menu
        </h2>
      </div>

      {
    /* ========================================================
        1. SEARCH BAR WITH SORT (Positioned above Explore Categories)
    ======================================================== */
  }
      <div className="bg-white/90 backdrop-blur-xs rounded-2xl sm:rounded-full p-2.5 sm:p-3 shadow-soft-card border border-[#EEE7DC] mb-8 max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
          
          {
    /* Live Search Input */
  }
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <input
    id="menu-search-input"
    type="text"
    placeholder="Search your cravings..."
    value={searchQuery}
    onChange={(e) => onSearchChange(e.target.value)}
    className="w-full bg-[#FFF9EF]/80 text-sm text-[#191919] placeholder-neutral-400 pl-11 pr-10 py-3 rounded-xl sm:rounded-full border border-[#E9E2D8] focus:outline-none focus:border-[#E51B23] focus:ring-2 focus:ring-[#E51B23]/10 transition-all font-medium"
  />
            {searchQuery && <button
    type="button"
    onClick={() => onSearchChange("")}
    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 p-1 cursor-pointer"
    aria-label="Clear search"
  >
                <X className="w-4 h-4" />
              </button>}
          </div>

          {
    /* Sort By Dropdown */
  }
          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 px-2 sm:px-0">
            <div className="flex items-center gap-1.5 text-xs text-[#777777] font-bold">
              <SlidersHorizontal className="w-4 h-4 text-[#E51B23]" />
              <span>Sort:</span>
            </div>
            <select
    id="menu-sort-select"
    value={sortBy}
    onChange={(e) => setSortBy(e.target.value)}
    className="bg-[#FFF9EF] text-xs sm:text-sm font-bold text-[#191919] border border-[#E9E2D8] rounded-xl sm:rounded-full px-3.5 py-2.5 focus:outline-none focus:border-[#E51B23] cursor-pointer hover:border-[#E51B23] transition-colors"
  >
              <option value="recommended">Recommended</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating">Highest Rated</option>
              <option value="popular">Most Popular</option>
            </select>
          </div>

        </div>
      </div>

      {
    /* ========================================================
        2. EXPLORE CATEGORIES (Underneath Search & Sort bar)
    ======================================================== */
  }
      <div id="categories-section" className="mb-8 scroll-mt-24">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-[#191919] font-['Outfit']">
              Explore Categories
            </h2>
            <p className="text-xs sm:text-sm text-[#777777] font-medium mt-0.5">
              Tap to filter your favorite cravings
            </p>
          </div>

          {
    /* Scroll helper arrows */
  }
          <div className="hidden sm:flex items-center gap-1.5">
            <button
    type="button"
    onClick={() => scrollCategories("left")}
    className="w-8 h-8 rounded-full border border-[#E9E2D8] bg-white flex items-center justify-center text-[#191919] hover:border-[#E51B23] hover:text-[#E51B23] transition-colors shadow-xs cursor-pointer"
    aria-label="Scroll categories left"
  >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
    type="button"
    onClick={() => scrollCategories("right")}
    className="w-8 h-8 rounded-full border border-[#E9E2D8] bg-white flex items-center justify-center text-[#191919] hover:border-[#E51B23] hover:text-[#E51B23] transition-colors shadow-xs cursor-pointer"
    aria-label="Scroll categories right"
  >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {
    /* Horizontal Category Circular Cards Row */
  }
        <div
    ref={scrollContainerRef}
    className="flex items-center gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-3 pt-1 scroll-smooth"
  >
          {!catalogReady ? <p className="w-full py-6 text-center text-sm font-semibold text-[#777777]">
              Loading categories...
            </p> : activeCategories.length === 0 ? <p className="w-full py-6 text-center text-sm font-semibold text-[#777777]">
              Categories not found.
            </p> : <>
          {
    /* ALL ITEMS CARD */
  }
          <button
    type="button"
    onClick={() => handleSelectCategory("all")}
    className={`flex-shrink-0 group flex flex-col items-center p-3 rounded-2xl transition-all duration-200 focus:outline-none cursor-pointer ${selectedCategory === "all" ? "bg-white shadow-soft-card border-2 border-[#E51B23] -translate-y-1" : "bg-white/80 hover:bg-white border border-[#E9E2D8] hover:-translate-y-0.5 hover:shadow-sm"}`}
    style={{ minWidth: "105px" }}
  >
            <div
    className={`w-16 h-16 sm:w-18 sm:h-18 rounded-full overflow-hidden p-1 transition-all duration-200 flex items-center justify-center ${selectedCategory === "all" ? "ring-2 ring-[#E51B23] ring-offset-2 bg-[#FFF9EF]" : "group-hover:ring-2 group-hover:ring-[#F5B82E] bg-[#F7F1E7]"}`}
  >
              <div className="w-full h-full rounded-full bg-gradient-to-br from-[#E51B23] to-[#FF5A1F] text-white flex items-center justify-center shadow-inner">
                <Utensils className="w-6 h-6 text-white" />
              </div>
            </div>

            <span
    className={`mt-2.5 text-xs sm:text-sm font-bold tracking-tight transition-colors whitespace-nowrap ${selectedCategory === "all" ? "text-[#E51B23]" : "text-[#191919] group-hover:text-[#E51B23]"}`}
  >
              All Items
            </span>
            <span className="text-[10px] text-[#888888] font-semibold mt-0.5">
              {products.length} items
            </span>
          </button>

          {
    /* INDIVIDUAL CATEGORIES */
  }
          {activeCategories.map((category) => {
    const isActive = selectedCategory === category.id;
    const count = products.filter((p) => p.category === category.id).length;
    return <button
      key={category.id}
      type="button"
      onClick={() => handleSelectCategory(category.id)}
      className={`flex-shrink-0 group flex flex-col items-center p-3 rounded-2xl transition-all duration-200 focus:outline-none cursor-pointer ${isActive ? "bg-white shadow-soft-card border-2 border-[#E51B23] -translate-y-1" : "bg-white/80 hover:bg-white border border-[#E9E2D8] hover:-translate-y-0.5 hover:shadow-sm"}`}
      style={{ minWidth: "105px" }}
    >
                <div
      className={`w-16 h-16 sm:w-18 sm:h-18 rounded-full overflow-hidden p-1 transition-all duration-200 ${isActive ? "ring-2 ring-[#E51B23] ring-offset-2 bg-[#FFF9EF]" : "group-hover:ring-2 group-hover:ring-[#F5B82E] bg-[#F7F1E7]"}`}
    >
                  <img
      src={category.image || heroMealImg.src}
      alt={category.name}
      referrerPolicy="no-referrer"
      onError={(event) => {
        if (!event.currentTarget.src.endsWith(heroMealImg.src)) {
          event.currentTarget.src = heroMealImg.src;
        }
      }}
      className="w-full h-full object-cover rounded-full group-hover:scale-110 transition-transform duration-300"
    />
                </div>

                <span
      className={`mt-2.5 text-xs sm:text-sm font-bold tracking-tight transition-colors whitespace-nowrap ${isActive ? "text-[#E51B23]" : "text-[#191919] group-hover:text-[#E51B23]"}`}
    >
                  {category.name}
                </span>
                {(category.displayTags?.[0] || category.tags?.[0]) && (
                  <span className="mt-1 max-w-full truncate rounded-full bg-[#FFF1E8] px-2 py-0.5 text-[9px] font-bold text-[#C94312]">
                    {category.displayTags?.[0]
                      ? `${category.displayTags[0].emoji ? `${category.displayTags[0].emoji} ` : ""}${category.displayTags[0].label}`
                      : categoryTagLabel(category.tags[0])}
                  </span>
                )}
                <span className="text-[10px] text-[#888888] font-semibold mt-0.5">
                  {count} item{count === 1 ? "" : "s"}
                </span>
              </button>;
  })}
          </>}
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="text-sm font-bold text-[#191919] sm:text-base">
          Showing{" "}
          <span className="font-black text-[#E51B23]">{filteredAndSortedProducts.length}</span>{" "}
          delicious item{filteredAndSortedProducts.length === 1 ? "" : "s"}
          {selectedCategory !== "all" && activeCategoryObj ? (
            <span className="ml-2 inline-flex items-center gap-1.5 rounded-full border border-[#E9E2D8] bg-white px-3 py-0.5 text-xs font-semibold text-[#777777] shadow-2xs">
              <span>
                Category: <strong>{activeCategoryObj.name}</strong>
              </span>
              <button
                type="button"
                onClick={() => handleSelectCategory("all")}
                className="ml-0.5 text-sm font-black leading-none hover:text-[#E51B23]"
                title="Clear category filter"
              >
                ×
              </button>
            </span>
          ) : null}
          {searchQuery ? (
            <span className="ml-2 inline-flex items-center gap-1.5 rounded-full border border-[#E9E2D8] bg-white px-3 py-0.5 text-xs font-semibold text-[#777777] shadow-2xs">
              <span>
                Search: <strong>&quot;{searchQuery}&quot;</strong>
              </span>
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="ml-0.5 text-sm font-black leading-none hover:text-[#E51B23]"
                title="Clear search"
              >
                ×
              </button>
            </span>
          ) : null}
        </div>

        {(selectedCategory !== "all" || searchQuery) && (
          <button
            type="button"
            onClick={() => {
              handleSelectCategory("all");
              onSearchChange("");
            }}
            className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-[#E51B23] hover:underline sm:text-sm"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Reset Filters</span>
          </button>
        )}
      </div>

      {!catalogReady ? (
        <div className="mx-auto max-w-lg rounded-3xl border border-[#EEE7DC] bg-white p-12 text-center shadow-soft-card">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-[#E9E2D8] bg-[#FFF9EF] text-[#E51B23]">
            <Utensils className="h-8 w-8" />
          </div>
          <h3 className="mb-2 font-['Outfit'] text-xl font-black text-[#191919]">Loading menu...</h3>
          <p className="text-sm text-[#777777]">Please wait while the menu is prepared.</p>
        </div>
      ) : useSectionLayout ? (
        categorySections.length > 0 ? (
          <div className="space-y-10 sm:space-y-14">
            {categorySections.map(({ category, products: categoryProducts }, index) => {
              const imageLeft = index % 2 === 0;
              const tagSource =
                (Array.isArray(category.tagDetails) && category.tagDetails.length
                  ? category.tagDetails
                  : null) ||
                (Array.isArray(category.displayTags) && category.displayTags.length
                  ? category.displayTags
                  : null) ||
                category.tags ||
                [];
              const tagPreview = tagSource.slice(0, 3).map((tag) =>
                typeof tag === "string"
                  ? { key: tag, label: categoryTagLabel(tag), emoji: "" }
                  : {
                      key: tag.key || tag.label,
                      label: tag.label || categoryTagLabel(tag.key),
                      emoji: tag.emoji || ""
                    }
              );
              const featuredTag = tagPreview.find((tag) =>
                String(tag.key || tag.label || "")
                  .toLowerCase()
                  .includes("featured")
              );
              const otherTags = tagPreview
                .filter((tag) => tag !== featuredTag)
                .slice(0, 2);

              return (
                <section
                  key={category.id}
                  id={`menu-category-${category.id}`}
                  className="scroll-mt-28"
                >
                  <div className="relative mb-5 overflow-hidden rounded-[22px] border border-[#F0E4D8] bg-[#FFF9F5] shadow-[0_10px_30px_rgba(25,25,25,0.06)] sm:mb-6 sm:rounded-[28px]">
                    <div
                      className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-[#FFE8D6]/70"
                      aria-hidden
                    />
                    <div
                      className="pointer-events-none absolute -bottom-24 -right-16 h-64 w-64 rounded-full bg-[#FFDCC4]/55"
                      aria-hidden
                    />

                    <div
                      className={`relative grid grid-cols-1 items-center gap-5 p-4 sm:gap-6 sm:p-5 md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)] md:gap-0 md:p-6 lg:p-7 ${
                        imageLeft ? "" : "md:[&>*:first-child]:order-2 md:[&>*:last-child]:order-1"
                      }`}
                    >
                      <div className="relative flex items-center justify-center py-2 md:py-1">
                        <div className="absolute left-[12%] top-[10%] hidden flex-col gap-1.5 sm:flex" aria-hidden>
                          <span className="h-0.5 w-5 -rotate-[28deg] rounded-full bg-[#FF5A1F]/80" />
                          <span className="h-0.5 w-4 -rotate-[28deg] rounded-full bg-[#FF5A1F]/55" />
                          <span className="h-0.5 w-3 -rotate-[28deg] rounded-full bg-[#FF5A1F]/35" />
                        </div>

                        <div className="relative h-[190px] w-[190px] sm:h-[220px] sm:w-[220px] md:h-[240px] md:w-[240px] lg:h-[260px] lg:w-[260px]">
                          <div className="absolute inset-0 rounded-full bg-white shadow-[0_18px_40px_rgba(255,90,31,0.16)] ring-1 ring-[#FF5A1F]/10" />
                          {category.image ? (
                            <img
                              src={category.image}
                              alt={category.name}
                              referrerPolicy="no-referrer"
                              decoding="async"
                              className="absolute inset-[6%] h-[88%] w-[88%] rounded-full object-cover object-center"
                              onError={(event) => {
                                if (!event.currentTarget.src.endsWith(heroMealImg.src)) {
                                  event.currentTarget.src = heroMealImg.src;
                                }
                              }}
                            />
                          ) : (
                            <div className="absolute inset-[6%] flex h-[88%] w-[88%] items-center justify-center rounded-full bg-gradient-to-br from-[#FF5A1F] to-[#E51B23]">
                              <Utensils className="h-12 w-12 text-white/90" />
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        className={`flex flex-col justify-center gap-3 px-1 pb-1 sm:gap-3.5 sm:px-2 md:px-8 lg:px-10 ${
                          imageLeft
                            ? "md:border-l md:border-[#F0E4D8]"
                            : "md:border-r md:border-[#F0E4D8]"
                        }`}
                      >
                        <span className="inline-flex w-fit items-center rounded-md bg-[#FF5A1F] px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-white sm:text-[11px]">
                          Category
                        </span>

                        <div className="space-y-1.5">
                          <h3 className="font-['Outfit'] text-[26px] font-black uppercase leading-tight tracking-wide text-[#191919] sm:text-3xl lg:text-[40px]">
                            {category.name}
                          </h3>
                          <p className="max-w-md text-sm leading-relaxed text-[#777777] break-words [overflow-wrap:anywhere] sm:text-[15px]">
                            {category.description?.trim() ||
                              `Explore our ${category.name} selection.`}
                          </p>
                        </div>

                        {(category.isFeatured || featuredTag) ? (
                          <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#FFF0E5] px-2.5 py-1 text-[11px] font-bold text-[#FF5A1F]">
                            <Star className="h-3.5 w-3.5 fill-current" />
                            <span>{featuredTag?.label || "Featured"}</span>
                          </div>
                        ) : otherTags[0] ? (
                          <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#FFF0E5] px-2.5 py-1 text-[11px] font-bold text-[#FF5A1F]">
                            {otherTags[0].emoji ? <span>{otherTags[0].emoji}</span> : null}
                            <span>{otherTags[0].label || otherTags[0].key}</span>
                          </div>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <span className="inline-flex items-center rounded-full bg-[#FF5A1F] px-3.5 py-1.5 text-[11px] font-black text-white shadow-sm shadow-[#FF5A1F]/25">
                            {categoryProducts.length} item
                            {categoryProducts.length === 1 ? "" : "s"}
                          </span>
                          {(category.isFeatured || featuredTag) ? (
                            <span className="inline-flex items-center rounded-full bg-[#FFE8D6] px-3.5 py-1.5 text-[11px] font-black text-[#C94312]">
                              Featured
                            </span>
                          ) : null}
                          {otherTags.map((tag) => (
                            <span
                              key={tag.key || tag.label}
                              className="inline-flex items-center gap-1 rounded-full bg-[#FFF0E5] px-3 py-1.5 text-[11px] font-bold text-[#C94312]"
                            >
                              {tag.emoji ? <span>{tag.emoji}</span> : null}
                              <span>{tag.label || tag.key}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {categoryProducts.length > 0 ? (
                    <CategoryProductScroller
                      products={categoryProducts}
                      onSelectProduct={onSelectProduct}
                      onQuickAdd={onQuickAdd}
                      favorites={favorites}
                      onToggleFavorite={onToggleFavorite}
                    />
                  ) : (
                    <div className="rounded-2xl border border-dashed border-[#E9E2D8] bg-white/80 px-4 py-8 text-center sm:py-10">
                      <p className="text-sm font-semibold text-[#777777]">
                        No products in this category yet.
                      </p>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className="mx-auto max-w-lg rounded-3xl border border-[#EEE7DC] bg-white p-12 text-center shadow-soft-card">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-[#E9E2D8] bg-[#FFF9EF] text-[#E51B23]">
              <Utensils className="h-8 w-8" />
            </div>
            <h3 className="mb-2 font-['Outfit'] text-xl font-black text-[#191919]">
              {products.length === 0 ? "Products not found." : "No matching items found"}
            </h3>
            <p className="mb-6 text-sm text-[#777777]">
              {products.length === 0
                ? "There are no available products to display right now."
                : "We couldn't find items for this category."}
            </p>
          </div>
        )
      ) : filteredAndSortedProducts.length > 0 ? (
        renderProductGrid(filteredAndSortedProducts)
      ) : (
        <div className="mx-auto max-w-lg rounded-3xl border border-[#EEE7DC] bg-white p-12 text-center shadow-soft-card">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-[#E9E2D8] bg-[#FFF9EF] text-[#E51B23]">
            <Utensils className="h-8 w-8" />
          </div>
          <h3 className="mb-2 font-['Outfit'] text-xl font-black text-[#191919]">
            No matching items found
          </h3>
          <p className="mb-6 text-sm text-[#777777]">
            We couldn't find any items matching your search. Try resetting filters.
          </p>
          <button
            type="button"
            onClick={() => {
              handleSelectCategory("all");
              onSearchChange("");
            }}
            className="cursor-pointer rounded-full bg-[#E51B23] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#B90F16]"
          >
            Show All Menu Items
          </button>
        </div>
      )}
    </section>
  );
};
export {
  MenuSection
};
