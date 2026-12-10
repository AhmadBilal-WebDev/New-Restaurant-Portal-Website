"use client";

import { usePathname } from "next/navigation";
import { useRestaurant } from "@/contexts/RestaurantContext";
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from "lucide-react";

const TYPE_META = {
  success: {
    Icon: CheckCircle2,
    accent: "text-[#FF5A1F]",
    accentBgLight: "bg-[#FFF4ED] border-[#FF5A1F]/25",
    accentBgDark: "bg-[#FF5A1F]/15 border-[#FF5A1F]/30",
    bar: "bg-[#FF5A1F]"
  },
  warning: {
    Icon: AlertTriangle,
    accent: "text-[#FF5A1F]",
    accentBgLight: "bg-[#FFF4ED] border-[#FF5A1F]/25",
    accentBgDark: "bg-[#FF5A1F]/15 border-[#FF5A1F]/30",
    bar: "bg-[#FF5A1F]"
  },
  error: {
    Icon: AlertCircle,
    accent: "text-[#FF5A1F]",
    accentBgLight: "bg-[#FFF4ED] border-[#FF5A1F]/25",
    accentBgDark: "bg-[#FF5A1F]/15 border-[#FF5A1F]/30",
    bar: "bg-[#FF5A1F]"
  },
  info: {
    Icon: Info,
    accent: "text-[#FF5A1F]",
    accentBgLight: "bg-[#FFF4ED] border-[#FF5A1F]/25",
    accentBgDark: "bg-[#FF5A1F]/15 border-[#FF5A1F]/30",
    bar: "bg-[#FF5A1F]"
  }
};

const GlobalToastContainer = () => {
  const { toasts, removeToast, adminTheme } = useRestaurant();
  const pathname = usePathname();
  const isAdminRoute = Boolean(pathname?.startsWith("/admin"));
  // Admin follows theme toggle; customer storefront stays light for readability.
  const isDark = isAdminRoute ? adminTheme !== "light" : false;

  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[100] flex flex-col gap-2 px-3 sm:inset-x-auto sm:right-4 sm:left-auto sm:w-full sm:max-w-sm sm:px-0 top-[max(0.75rem,env(safe-area-inset-top))] sm:top-[88px]"
      aria-live="polite"
      aria-relevant="additions"
    >
      {toasts.map((toast) => {
        const typeKey =
          toast.type === "warning" || toast.type === "error" || toast.type === "info"
            ? toast.type
            : "success";
        const meta = TYPE_META[typeKey];
        const Icon = meta.Icon;

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto relative mx-auto w-full max-w-sm overflow-hidden rounded-2xl border shadow-lg backdrop-blur-md transition-all duration-300 animate-in slide-in-from-top-3 fade-in sm:mx-0 ${
              isDark
                ? "border-[#292D35] bg-[#191B20]/95 text-white shadow-black/40"
                : "border-slate-200 bg-white/95 text-slate-900 shadow-slate-900/10"
            }`}
          >
            <div className={`absolute inset-y-0 left-0 w-1 ${meta.bar}`} />
            <div className="flex items-start gap-3 p-3.5 pl-4 sm:p-4">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                  isDark ? meta.accentBgDark : meta.accentBgLight
                }`}
              >
                <Icon className={`h-5 w-5 ${meta.accent}`} />
              </div>

              <div className="min-w-0 flex-1 pt-0.5">
                <p
                  className={`text-[13px] font-bold leading-snug break-words ${
                    isDark ? "text-neutral-100" : "text-slate-900"
                  }`}
                >
                  {toast.title}
                </p>
                {toast.message ? (
                  <p
                    className={`mt-0.5 text-[12px] leading-relaxed break-words [overflow-wrap:anywhere] ${
                      isDark ? "text-neutral-400" : "text-slate-500"
                    }`}
                  >
                    {toast.message}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                className={`shrink-0 cursor-pointer rounded-lg p-1.5 transition-colors ${
                  isDark
                    ? "text-neutral-500 hover:bg-white/5 hover:text-neutral-200"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                }`}
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export { GlobalToastContainer };
