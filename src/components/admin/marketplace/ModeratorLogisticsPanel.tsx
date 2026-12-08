"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ModeratorLogisticsOrder } from "@/lib/marketplace/types";
import { adminListLogisticsOrders } from "@/services/sourceApi";

interface ModeratorLogisticsPanelProps {
  onShowToast: (msg: string) => void;
}

export default function ModeratorLogisticsPanel({
  onShowToast,
}: ModeratorLogisticsPanelProps) {
  const [orders, setOrders] = useState<ModeratorLogisticsOrder[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminListLogisticsOrders(statusFilter);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setOrders(res.data.result.orders || []);
  }, [statusFilter]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (orderId: string, newStatus: string) => {
    const supabase = getSupabaseBrowserClient();
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    if (!token) return;
    setBusyId(orderId);
    try {
      const res = await fetch("/api/admin/action", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: "set_order_status", orderId, newStatus }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };
      if (!res.ok) {
        const msg =
          typeof json.error === "object" && json.error?.message
            ? json.error.message
            : "Status update failed";
        onShowToast(msg);
        return;
      }
      onShowToast(`Order status updated to ${newStatus.replace(/_/g, " ")}.`);
      await loadOrders();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-indigo-50 border border-indigo-200 px-4 py-3 text-xs text-indigo-950 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
        <span>
          <strong>Moderator Logistics Scope:</strong> Advance order fulfillment &amp; delivery
          statuses safely. Cancellations, payments, COD cash confirmation, and billing remain
          Owner-only.
        </span>
      </div>

      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              "all",
              "confirmed",
              "awaiting_collection",
              "collected",
              "processing",
              "shipped",
              "delivered",
              "delivery_failed",
            ].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold uppercase cursor-pointer ${
                  statusFilter === st
                    ? "bg-[#0F3D2E] text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {st.replace(/_/g, " ")}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs text-red-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
            <Loader2 className="w-6 h-6 animate-spin text-[#0F3D2E]" />
            <span>Loading delivery logistics orders...</span>
          </div>
        ) : orders.length === 0 ? (
          <div className="py-12 text-center text-xs text-stone-500">
            <Truck className="w-8 h-8 mx-auto text-stone-300 mb-2" />
            No orders match this status.
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((ord) => (
              <div
                key={ord.id}
                className="rounded-2xl border border-stone-200 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-black text-stone-900">
                        {ord.orderCode}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200 text-[10px] font-extrabold uppercase">
                        {ord.orderStatus.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-stone-800 flex flex-wrap items-center gap-2">
                      <span>{ord.customerName}</span>
                      <a
                        href={`tel:${ord.customerPhone}`}
                        className="font-mono text-[#0F3D2E] inline-flex items-center gap-1 hover:underline"
                      >
                        <Phone className="w-3 h-3" /> {ord.customerPhone}
                      </a>
                    </p>
                    <p className="text-xs text-stone-500 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#C83E2B]" />
                      <span>
                        {ord.customerAddress} ({ord.customerDistrict})
                      </span>
                    </p>
                  </div>

                  <select
                    disabled={busyId === ord.id || ord.orderStatus === "cancelled"}
                    value={ord.orderStatus}
                    onChange={(e) => void handleStatusChange(ord.id, e.target.value)}
                    className="px-3 py-2 rounded-xl bg-stone-100 border border-stone-200 text-xs font-bold text-stone-900"
                  >
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="awaiting_collection">Awaiting Collection</option>
                    <option value="collected">Collected</option>
                    <option value="processing">Processing</option>
                    <option value="shipped">Shipped</option>
                    <option value="delivered">Delivered</option>
                    <option value="delivery_failed">Delivery Failed</option>
                    <option value="returned">Returned</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-stone-100">
                  {ord.items.map((item) => (
                    <span
                      key={item.id}
                      className="px-2.5 py-1 rounded-lg bg-stone-50 border border-stone-200 text-[11px] font-semibold text-stone-700"
                    >
                      {item.productTitle} ({item.variantLabel}) &times; {item.quantity}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
