"use client";

import { Check, ShoppingBag, X } from "lucide-react";

const ToastNotification = ({ toast, onClose, onOpenCart, theme = "light" }) => {
  if (!toast) return null;
  const isDark = theme === "dark";

  return (
    <div
      className={`fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-3 right-3 z-50 mx-auto flex w-auto max-w-sm items-center gap-3.5 rounded-2xl border p-4 shadow-2xl animate-in slide-in-from-bottom-5 duration-300 sm:left-auto sm:right-5 sm:mx-0 sm:w-full ${
        isDark
          ? "border-[#292D35] bg-[#191B20] text-white"
          : "border-slate-200 bg-white text-slate-900"
      }`}
    >
      {toast.image ? (
        <img
          src={toast.image}
          alt={toast.title}
          referrerPolicy="no-referrer"
          className={`h-12 w-12 shrink-0 rounded-xl object-cover ${
            isDark ? "bg-[#101216]" : "bg-slate-100"
          }`}
        />
      ) : (
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            isDark ? "bg-[#FF5A1F]/15 text-[#FF5A1F]" : "bg-[#FFF4ED] text-[#FF5A1F]"
          }`}
        >
          <Check className="h-5 w-5 stroke-[2.5]" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <h4
          className={`truncate text-xs font-black ${
            isDark ? "text-white" : "text-slate-900"
          }`}
        >
          {toast.title}
        </h4>
        <p
          className={`truncate text-[11px] ${
            isDark ? "text-neutral-400" : "text-slate-500"
          }`}
        >
          {toast.description}
        </p>
      </div>

      {toast.type === "cart" ? (
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenCart();
          }}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#FF5A1F] px-2.5 py-1.5 text-xs font-black text-white transition-colors hover:bg-[#E04810]"
        >
          <ShoppingBag className="h-3 w-3" />
          <span>Cart</span>
        </button>
      ) : null}

      <button
        type="button"
        onClick={onClose}
        className={`cursor-pointer p-1 transition-colors ${
          isDark ? "text-neutral-500 hover:text-white" : "text-slate-400 hover:text-slate-900"
        }`}
        aria-label="Dismiss notification"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export { ToastNotification };
