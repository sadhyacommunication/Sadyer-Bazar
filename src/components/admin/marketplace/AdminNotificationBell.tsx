"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  CheckCheck,
  Loader2,
  RefreshCw,
  Sprout,
  Package,
  ShoppingCart,
  ShieldAlert,
  Banknote,
  AlertTriangle,
  X,
} from "lucide-react";
import {
  adminListNotifications,
  adminMarkNotificationsRead,
} from "@/services/sourceApi";
import type { InAppNotification } from "@/lib/marketplace/types";

export interface AdminNotificationBellProps {
  onNavigateTab: (
    tab: "sources" | "source_products" | "payouts" | "complaints" | "collection" | "products" | "orders"
  ) => void;
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function resolveTabFromNotification(
  n: InAppNotification
): "sources" | "source_products" | "payouts" | "complaints" | "collection" | "products" | "orders" {
  const url = (n.actionUrl || "").toLowerCase();
  if (n.eventKey.startsWith("complaint.") || url.includes("tab=complaints")) {
    return "complaints";
  }
  if (n.eventKey.startsWith("payout.") || url.includes("tab=payouts")) {
    return "payouts";
  }
  if (url.includes("tab=collection")) {
    return "collection";
  }
  if (n.eventKey.startsWith("product.") || url.includes("tab=source_products")) {
    return "source_products";
  }
  if (url.includes("tab=products")) {
    return "products";
  }
  if (url.includes("tab=orders") || n.eventKey.startsWith("order.")) {
    return "orders";
  }
  return "sources";
}

function EventIcon({ eventKey }: { eventKey: string }) {
  if (eventKey.includes("collision") || eventKey.includes("security")) {
    return <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />;
  }
  if (eventKey.startsWith("complaint.")) {
    return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />;
  }
  if (eventKey.startsWith("payout.")) {
    return <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />;
  }
  if (eventKey.startsWith("product.")) {
    return <Package className="w-4 h-4 text-amber-600 shrink-0" />;
  }
  if (eventKey.startsWith("order.")) {
    return <ShoppingCart className="w-4 h-4 text-sky-600 shrink-0" />;
  }
  return <Sprout className="w-4 h-4 text-emerald-700 shrink-0" />;
}

export default function AdminNotificationBell({
  onNavigateTab,
}: AdminNotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const res = await adminListNotifications(25);
    if (!silent) setLoading(false);
    if (!res.ok) {
      // Gracefully ignore before Migration 17a is applied on the database
      setUnavailable(true);
      return;
    }
    setUnavailable(false);
    setNotifications(res.data.result.notifications || []);
    setUnreadCount(res.data.result.unreadCount || 0);
  }, []);

  useEffect(() => {
    void loadNotifications(true);
    const onFocus = () => void loadNotifications(true);
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadNotifications(true);
      }
    }, 45_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadNotifications(false);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    const res = await adminMarkNotificationsRead();
    setMarkingAll(false);
    if (res.ok) {
      const now = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => (n.readAt ? n : { ...n, readAt: now }))
      );
      setUnreadCount(0);
    }
  };

  const handleItemClick = async (item: InAppNotification) => {
    if (!item.readAt) {
      void adminMarkNotificationsRead([item.id]);
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n
        )
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setOpen(false);
    onNavigateTab(resolveTabFromNotification(item));
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        className="relative px-3 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
        title="Marketplace & Source In-App Notifications"
        aria-label="In-App Notifications"
      >
        <Bell className="w-4 h-4" />
        <span className="hidden sm:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="px-1.5 py-0.5 min-w-[20px] text-center rounded-full bg-rose-600 text-white text-[10px] font-black leading-none">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[340px] sm:w-[400px] bg-white rounded-3xl border border-stone-200 shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-stone-100 bg-stone-50/80">
            <div>
              <h3 className="text-sm font-extrabold text-stone-900">
                In-App Notifications
              </h3>
              <p className="text-[11px] text-stone-500">
                {unreadCount > 0
                  ? `${unreadCount} unread alert${unreadCount === 1 ? "" : "s"}`
                  : "All caught up"}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAll}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                >
                  {markingAll ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCheck className="w-3.5 h-3.5" />
                  )}
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadNotifications(false)}
                className="p-1.5 rounded-xl hover:bg-stone-200 text-stone-500 transition cursor-pointer"
                title="Refresh"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-xl hover:bg-stone-200 text-stone-500 transition cursor-pointer"
                title="Close"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto divide-y divide-stone-100">
            {loading && notifications.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Loading notifications...</span>
              </div>
            ) : unavailable ? (
              <div className="p-5 text-xs text-stone-500 text-center space-y-1">
                <p className="font-bold text-stone-700">
                  Notifications activate after Migration 17a
                </p>
                <p>
                  Run Migration 17a in Supabase SQL Editor to enable live
                  in-app source alerts.
                </p>
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-400">
                No marketplace notifications yet.
              </div>
            ) : (
              notifications.map((n) => {
                const isUnread = !n.readAt;
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void handleItemClick(n)}
                    className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition cursor-pointer ${
                      isUnread
                        ? "bg-emerald-50/50 hover:bg-emerald-50"
                        : "hover:bg-stone-50"
                    }`}
                  >
                    <div className="mt-0.5 p-2 rounded-xl bg-white border border-stone-200/80 shadow-2xs">
                      <EventIcon eventKey={n.eventKey} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            isUnread
                              ? "font-extrabold text-stone-900"
                              : "font-semibold text-stone-700"
                          }`}
                        >
                          {n.titleEn}
                        </p>
                        {isUnread && (
                          <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0 mt-1" />
                        )}
                      </div>
                      <p className="text-[11px] text-stone-600 line-clamp-2">
                        {n.bodyEn}
                      </p>
                      <p className="text-[10px] font-semibold text-stone-400 pt-0.5">
                        {formatRelativeTime(n.createdAt)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
