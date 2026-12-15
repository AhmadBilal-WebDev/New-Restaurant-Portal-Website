import { useEffect, useMemo, useRef, useState } from "react";
import {
  getPublicDealBranchName,
  getPublicRestaurantDeals,
  mapDealToStorefrontProduct,
  restaurantDealApiMessage
} from "@/shared/lib/restaurantDealsApi";
import { getPublicFrontendDomainUrl } from "@/shared/lib/catalogApi";
import { ProductCard } from "@/components/Customer/ProductCard";
import { Loader2, MapPin, Sparkles, Utensils } from "lucide-react";

/** Public API already scopes deals for the branch — keep only active ones. */
function isPublicDealVisible(deal) {
  return deal && deal.isActive !== false && Boolean(deal.name);
}

const DealsSection = ({
  branchName,
  branchId,
  branch,
  enabled,
  favorites = [],
  onToggleFavorite,
  onSelectDeal,
  onQuickAddDeal
}) => {
  const [deals, setDeals] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [apiMeta, setApiMeta] = useState({
    count: null,
    branchLabel: "",
    message: ""
  });
  const dealsFetchKeyRef = useRef("");

  const primaryDealBranchName = useMemo(() => {
    const values = [
      typeof branchName === "string" ? branchName : "",
      getPublicDealBranchName(branch),
      branch?.name
    ];
    for (const value of values) {
      const trimmed = typeof value === "string" ? value.trim() : "";
      if (trimmed) return trimmed;
    }
    return "";
  }, [branchName, branch?.id, branch?.name]);

  const resolvedBranchId = useMemo(
    () =>
      String(branchId || branch?.id || "").trim(),
    [branchId, branch?.id]
  );

  const dealsFetchKey = useMemo(() => {
    if (!enabled || !primaryDealBranchName) return "";
    return `${resolvedBranchId}|${primaryDealBranchName}`;
  }, [enabled, primaryDealBranchName, resolvedBranchId]);

  useEffect(() => {
    let cancelled = false;
    if (!enabled || !dealsFetchKey || !primaryDealBranchName) {
      dealsFetchKeyRef.current = "";
      setDeals([]);
      setLoading(false);
      setErrorMessage("");
      setApiMeta({ count: null, branchLabel: "", message: "" });
      return;
    }

    if (dealsFetchKeyRef.current === dealsFetchKey) return;

    const domain = getPublicFrontendDomainUrl();
    setLoading(true);
    setErrorMessage("");

    void (async () => {
      const result = await getPublicRestaurantDeals({
        frontendDomainUrl: domain,
        domain,
        branchName: primaryDealBranchName,
        branchId: resolvedBranchId || undefined
      });
      if (cancelled) return;

      const message = restaurantDealApiMessage(
        result.data,
        "Deals are temporarily unavailable."
      );

      if (!result.ok) {
        setDeals([]);
        setErrorMessage(message);
        setApiMeta({
          count: 0,
          branchLabel: primaryDealBranchName,
          message
        });
        setLoading(false);
        console.error(
          "Public deals could not be loaded:",
          `/api/restaurant/deals/public`,
          result.status,
          message
        );
        return;
      }

      const mapped = (result.deals || [])
        .filter(isPublicDealVisible)
        .sort((first, second) => (first.displayOrder || 0) - (second.displayOrder || 0));

      const branchMeta = result.branch;
      const branchLabel =
        branchMeta && typeof branchMeta === "object"
          ? branchMeta.name || branchMeta.branchCode || primaryDealBranchName
          : primaryDealBranchName;

      dealsFetchKeyRef.current = dealsFetchKey;
      setDeals(mapped);
      setApiMeta({
        count: typeof result.count === "number" ? result.count : mapped.length,
        branchLabel,
        message: result.message || "Deals fetched successfully"
      });
      setErrorMessage("");
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [dealsFetchKey, enabled, primaryDealBranchName, resolvedBranchId]);

  const storefrontDeals = useMemo(
    () => deals.map(mapDealToStorefrontProduct).filter(Boolean),
    [deals]
  );

  return (
    <section
      id="deals-section"
      className="mx-auto max-w-7xl scroll-mt-20 px-4 py-12 sm:px-6 sm:py-16 lg:px-8"
    >
      <div className="mx-auto mb-8 max-w-2xl text-center sm:mb-10">
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#E51B23]/10 px-3.5 py-1.5 text-xs font-black uppercase tracking-wider text-[#E51B23]">
          <Sparkles className="h-3.5 w-3.5 fill-current" />
          <span>Exclusive Weekly Offers</span>
        </div>
        <h2 className="font-['Outfit'] text-3xl font-black tracking-tight text-[#191919] sm:text-4xl lg:text-5xl">
          Sizzling Combo Deals
        </h2>
        <p className="mt-2 text-sm font-medium text-[#777777] sm:text-base">
          Save more with exclusive restaurant offers and combo deals.
        </p>
        {apiMeta.branchLabel || primaryDealBranchName ? (
          <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#777777]">
            <MapPin className="h-3.5 w-3.5 text-[#E51B23]" />
            Showing for {apiMeta.branchLabel || primaryDealBranchName}
            {typeof apiMeta.count === "number"
              ? ` · ${apiMeta.count} deal${apiMeta.count === 1 ? "" : "s"}`
              : ""}
          </p>
        ) : null}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-neutral-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Loading deals...</span>
        </div>
      ) : storefrontDeals.length === 0 ? (
        <div className="mx-auto max-w-md rounded-3xl border border-[#EEE7DC] bg-white px-6 py-10 text-center shadow-soft-card">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF4ED] text-[#E51B23]">
            <Utensils className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-[#777777]">
            {errorMessage || "No active deals available right now."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 md:gap-5 lg:grid-cols-4">
          {storefrontDeals.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onSelect={() => onSelectDeal?.(product)}
              onQuickAdd={(p, e) => onQuickAddDeal?.(p, e)}
              isFavorite={favorites.includes(product.id)}
              onToggleFavorite={onToggleFavorite}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export { DealsSection };
