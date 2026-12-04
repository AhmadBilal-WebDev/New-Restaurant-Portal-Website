"use client";

import { useEffect, useRef, useState } from "react";
import { useRestaurant } from "@/contexts/RestaurantContext";
import { useOwnerNotifications } from "@/contexts/OwnerNotificationsContext";
import { useAdminNavigate } from "@/dashboard_components/useAdminNavigate";
import { useAdminOrderBridge } from "@/dashboard_components/Layout/adminOrderBridge";
import { unlockOrderAlertSound } from "@/shared/lib/orderAlertSound";
import {
  getStaffAccess,
  isChefStaff,
  isDeliveryStaff,
  isStaffSession
} from "@/shared/lib/staffAccess";
import {
  Bell,
  Bike,
  CheckCheck,
  ChefHat,
  Loader2,
  Package,
  Radio
} from "lucide-react";

function formatMoney(formatPrice, amount, currency = "PKR") {
  if (typeof formatPrice === "function") return formatPrice(amount || 0);
  return `${currency} ${Number(amount || 0).toLocaleString()}`;
}

function shortTime(value) {
  if (!value) return "";
  if (value === "Just now") return "Now";
  const d = new Date(value);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const text = String(value);
  return text.length > 12 ? text.slice(0, 12) : text;
}

function notifIcon(type) {
  const t = String(type || "").toLowerCase();
  if (t.includes("rider") || t.includes("delivery") || t.includes("out_for")) return Bike;
  if (t.includes("chef") || t.includes("kitchen") || t.includes("prepar")) return ChefHat;
  return Package;
}

function routeForNotification(item) {
  const type = String(item?.type || "").toLowerCase();
  const status = String(item?.orderStatus || item?.order?.status || "").toLowerCase();
  const staff = isStaffSession();
  const access = getStaffAccess();

  if (staff && isChefStaff(access)) return "kitchen";
  if (staff && isDeliveryStaff(access)) return "ops-delivery";

  if (
    type.includes("kitchen") ||
    type.includes("chef") ||
    ["confirmed", "kitchen_accepted", "preparing", "packing"].includes(status)
  ) {
    return "kitchen";
  }
  if (
    type.includes("delivery") ||
    type.includes("rider") ||
    ["delivery_assigned", "out_for_delivery"].includes(status)
  ) {
    return "ops-delivery";
  }
  if (status === "awaiting_delivery" || type === "delivery_ready") {
    return "orders";
  }
  return "orders";
}

function NotificationBell({ onOpenChange }) {
  const { formatPrice, addToast, adminTheme } = useRestaurant();
  const isDark = adminTheme !== "light";
  const navigateAdmin = useAdminNavigate();
  const { setSelectedOrder } = useAdminOrderBridge();
  const {
    notifications,
    unreadCount,
    hasUnread,
    loading,
    connected,
    refresh,
    markRead,
    markAllRead
  } = useOwnerNotifications();

  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [markingAll, setMarkingAll] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleOpenToggle = async () => {
    void unlockOrderAlertSound();
    const next = !open;
    setOpen(next);
    if (next) refresh();
  };

  const handleMarkAll = async () => {
    if (markingAll || unreadCount <= 0) return;
    setMarkingAll(true);
    const result = await markAllRead();
    setMarkingAll(false);
    if (!result?.ok) {
      addToast("Could not update", result?.message || "Failed to mark all as read.", "error");
    }
  };

  const handleClickNotification = async (item) => {
    if (!item?.id) return;
    setBusyId(item.id);
    if (!item.isRead) {
      const result = await markRead(item.id);
      if (!result?.ok) {
        addToast("Could not update", result?.message || "Failed to mark as read.", "error");
      }
    }
    setBusyId("");
    setOpen(false);

    if (item.order) {
      setSelectedOrder(item.order);
    }
    navigateAdmin(routeForNotification(item));
  };

  const visibleNotifications = notifications.filter((n) => !n.isRead).slice(0, 30);
  const badgeLabel = unreadCount > 99 ? "99+" : String(unreadCount || 0);

  const panel = isDark
    ? "bg-[#191B20] border-[#292D35] text-white"
    : "bg-white border-[#E5E7EB] text-[#111827] shadow-xl";
  const header = isDark ? "bg-[#14171C] border-[#292D35]" : "bg-[#F8FAFC] border-[#E5E7EB]";
  const muted = isDark ? "text-neutral-500" : "text-[#6B7280]";
  const soft = isDark ? "text-neutral-400" : "text-[#4B5563]";
  const chip = isDark
    ? "bg-[#101216] border-[#292D35] text-neutral-300"
    : "bg-[#F3F4F6] border-[#E5E7EB] text-[#374151]";
  const rowHover = isDark ? "hover:bg-[#252830]/70" : "hover:bg-[#F3F4F6]";
  const unreadRow = isDark ? "bg-[#FF5A1F]/5" : "bg-[#FFF7F2]";
  const bellBtn = isDark
    ? "bg-[#191B20] hover:bg-[#252830] border-[#292D35] text-neutral-400 hover:text-white"
    : "bg-white hover:bg-[#F9FAFB] border-[#E5E7EB] text-[#6B7280] hover:text-[#111827]";

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={handleOpenToggle}
        className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition-colors cursor-pointer ${bellBtn}`}
        title="Notifications"
        aria-label="Notifications"
        aria-expanded={open}
      >
        <Bell className={`h-4 w-4 ${hasUnread ? "text-[#FF5A1F]" : ""}`} />
        {hasUnread && (
          <span
            className={`absolute -right-1 -top-1 h-[18px] min-w-[18px] rounded-full bg-[#FF5A1F] px-1 text-center text-[10px] font-black leading-[18px] text-white shadow ring-2 ${
              isDark ? "ring-[#101216]" : "ring-white"
            }`}
          >
            {badgeLabel}
          </span>
        )}
        <span
          className={`absolute bottom-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
            connected ? "bg-emerald-400" : isDark ? "bg-neutral-600" : "bg-[#D1D5DB]"
          }`}
          title={connected ? "Live connected" : "Live reconnecting"}
        />
      </button>

      {open && (
        <div
          className={`absolute right-0 top-full z-50 mt-2 w-[20rem] overflow-hidden rounded-2xl border text-xs animate-in fade-in zoom-in-95 sm:w-[24rem] ${panel}`}
        >
          <div className={`flex items-center justify-between gap-2 border-b px-3.5 py-3 ${header}`}>
            <div className="min-w-0">
              <div className={`text-sm font-bold ${isDark ? "text-white" : "text-[#111827]"}`}>
                Alerts
              </div>
              <div className={`mt-0.5 flex items-center gap-1.5 text-[10px] ${muted}`}>
                <Radio className={`h-3 w-3 ${connected ? "text-emerald-400" : muted}`} />
                {connected ? "Live" : "Connecting"}
                {unreadCount > 0 ? ` · ${unreadCount} new` : " · Clear"}
              </div>
            </div>
            <button
              type="button"
              onClick={handleMarkAll}
              disabled={markingAll || unreadCount <= 0}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                isDark
                  ? "border-[#292D35] bg-[#101216] text-neutral-300 hover:text-white hover:border-[#404550]"
                  : "border-[#E5E7EB] bg-white text-[#4B5563] hover:text-[#111827]"
              }`}
              title="Mark all as read"
            >
              {markingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCheck className="h-3.5 w-3.5 text-[#FF5A1F]" />
              )}
              <span className="font-semibold">Clear</span>
            </button>
          </div>

          <div className="max-h-[20rem] overflow-y-auto no-scrollbar">
            {loading && visibleNotifications.length === 0 ? (
              <div className={`px-4 py-10 text-center ${muted}`}>
                <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#FF5A1F]" />
                <div className="mt-2">Loading…</div>
              </div>
            ) : visibleNotifications.length === 0 ? (
              <div className={`px-4 py-10 text-center ${muted}`}>
                <Bell className={`mx-auto mb-2 h-7 w-7 ${isDark ? "text-neutral-600" : "text-[#D1D5DB]"}`} />
                No new alerts
              </div>
            ) : (
              <ul className={`divide-y ${isDark ? "divide-[#292D35]/70" : "divide-[#F3F4F6]"}`}>
                {visibleNotifications.map((item) => {
                  const unread = !item.isRead;
                  const Icon = notifIcon(item.type);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleClickNotification(item)}
                        className={`w-full cursor-pointer px-3.5 py-2.5 text-left transition-colors ${rowHover} ${
                          unread ? unreadRow : ""
                        }`}
                      >
                        <div className="flex gap-2.5">
                          <div className="relative shrink-0">
                            {item.customerImage ? (
                              <img
                                src={item.customerImage}
                                alt=""
                                className={`h-9 w-9 rounded-full object-cover border ${
                                  isDark ? "border-[#292D35]" : "border-[#E5E7EB]"
                                }`}
                              />
                            ) : (
                              <div
                                className={`flex h-9 w-9 items-center justify-center rounded-full border text-[#FF5A1F] ${
                                  isDark
                                    ? "border-[#292D35] bg-[#101216]"
                                    : "border-[#E5E7EB] bg-[#FFF7F2]"
                                }`}
                              >
                                <Icon className="h-4 w-4" />
                              </div>
                            )}
                            {unread && (
                              <span
                                className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#FF5A1F] ring-2 ${
                                  isDark ? "ring-[#191B20]" : "ring-white"
                                }`}
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div
                                className={`truncate text-[12px] font-bold ${
                                  unread
                                    ? isDark
                                      ? "text-white"
                                      : "text-[#111827]"
                                    : soft
                                }`}
                              >
                                {item.title}
                              </div>
                              {busyId === item.id ? (
                                <Loader2 className={`h-3.5 w-3.5 shrink-0 animate-spin ${muted}`} />
                              ) : (
                                <span className={`shrink-0 text-[10px] ${muted}`}>
                                  {shortTime(item.createdAtRaw || item.createdAt)}
                                </span>
                              )}
                            </div>
                            <p className={`mt-0.5 line-clamp-1 text-[11px] leading-snug ${soft}`}>
                              {item.message}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              {item.orderNumber ? (
                                <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] border ${chip}`}>
                                  {item.orderNumber}
                                </span>
                              ) : null}
                              {item.grandTotal > 0 ? (
                                <span className="rounded border border-[#FF5A1F]/30 bg-[#FF5A1F]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#FF5A1F]">
                                  {formatMoney(formatPrice, item.grandTotal, item.currency)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export { NotificationBell };
