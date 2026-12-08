"use client";

import React, { useCallback, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Sprout,
  XCircle,
} from "lucide-react";
import type { AdminCollectionItem, CollectionStatus } from "@/lib/marketplace/types";
import {
  adminGetCollectionList,
  adminUpdateItemCollection,
} from "@/services/sourceApi";

interface OrderSourceBreakdownProps {
  orderId: string;
  orderCode: string;
  onShowToast: (msg: string) => void;
  onUpdated?: () => void;
}

function getCollectionBadge(status: CollectionStatus) {
  switch (status) {
    case "collected":
      return {
        label: "Collected & QC Passed",
        cls: "bg-emerald-100 text-emerald-900 border-emerald-200",
        Icon: CheckCircle2,
      };
    case "qc_rejected":
      return {
        label: "QC Rejected",
        cls: "bg-rose-100 text-rose-900 border-rose-200",
        Icon: XCircle,
      };
    case "source_failed":
      return {
        label: "Source Failed",
        cls: "bg-red-100 text-red-900 border-red-200",
        Icon: AlertTriangle,
      };
    case "pending_collection":
    default:
      return {
        label: "Pending Pickup",
        cls: "bg-amber-100 text-amber-900 border-amber-200",
        Icon: Clock,
      };
  }
}

export default function OrderSourceBreakdown({
  orderId,
  orderCode,
  onShowToast,
  onUpdated,
}: OrderSourceBreakdownProps) {
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [items, setItems] = useState<AdminCollectionItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [qcNotes, setQcNotes] = useState<Record<string, string>>({});

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminGetCollectionList(orderId);
    setLoading(false);
    setLoadedOnce(true);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setItems(res.data.result.items || []);
  }, [orderId]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !loadedOnce) {
      void loadItems();
    }
  };

  const handleUpdateStatus = async (
    item: AdminCollectionItem,
    nextStatus: Exclude<CollectionStatus, "not_applicable">
  ) => {
    const note = (qcNotes[item.id] ?? item.qcNote ?? "").trim();
    if (nextStatus === "source_failed") {
      const ok = window.confirm(
        `Mark "${item.productTitle}" from ${item.source.fullName} as SOURCE FAILED?\nThis voids the source's payout item and increments their failed fulfillment counter.`
      );
      if (!ok) return;
    }

    setBusyId(item.id);
    const res = await adminUpdateItemCollection({
      orderItemId: item.id,
      collectionStatus: nextStatus,
      qcNote: note,
    });
    setBusyId(null);

    if (!res.ok) {
      onShowToast(`Collection update failed: ${res.error}`);
      return;
    }

    onShowToast(
      `Updated "${item.productTitle}" (${orderCode}) collection status to ${nextStatus.replace(/_/g, " ")}.`
    );
    await loadItems();
    onUpdated?.();
  };

  return (
    <div className="pt-2 border-t border-stone-100">
      <button
        type="button"
        onClick={handleToggle}
        className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#0F3D2E] border border-emerald-200 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
      >
        <Sprout className="w-3.5 h-3.5 text-emerald-700" />
        <span>
          Source Pickup &amp; QC Breakdown
          {loadedOnce ? ` (${items.length})` : ""}
        </span>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5" />
        )}
      </button>

      {expanded && (
        <div className="mt-3 rounded-2xl bg-stone-50 border border-stone-200 p-3.5 space-y-3">
          {loading ? (
            <div className="py-4 flex items-center justify-center gap-2 text-xs text-stone-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#0F3D2E]" />
              <span>Loading village source items...</span>
            </div>
          ) : error ? (
            <p className="text-xs text-rose-700 font-semibold">{error}</p>
          ) : items.length === 0 ? (
            <p className="text-xs text-stone-500">
              Store-owned items only — no external Verified Source collection required for this
              order.
            </p>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const badge = getCollectionBadge(item.collectionStatus);
                const BadgeIcon = badge.Icon;
                const cleanDigits = item.source.mobile.replace(/\D/g, "");
                const waUrl = `https://wa.me/${
                  cleanDigits.startsWith("88") ? cleanDigits : `88${cleanDigits}`
                }?text=${encodeURIComponent(
                  `Assalamu Alaikum ${item.source.fullName}, Sadhyer Bazar pickup coordination for order ${orderCode}: ${item.productTitle} (${item.variantLabel}) x${item.quantity}.`
                )}`;

                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-white border border-stone-200 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-extrabold text-stone-900">
                            {item.productTitle} ({item.variantLabel}) &times; {item.quantity}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${badge.cls}`}
                          >
                            <BadgeIcon className="w-3 h-3" />
                            <span>{badge.label}</span>
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600 flex flex-wrap items-center gap-1.5">
                          <strong className="text-stone-900">{item.source.fullName}</strong>
                          {item.source.businessName ? `(${item.source.businessName})` : ""}
                          <span>&bull;</span>
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin className="w-3 h-3 text-emerald-700" />
                            {[item.source.village, item.source.upazila, item.source.district]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        </p>
                        {/* Owner-only Margin Snapshot (undefined for Moderators) */}
                        {item.sourceLineTotal !== undefined &&
                          item.sellingLineTotal !== undefined && (
                            <p className="text-[11px] font-semibold text-emerald-900">
                              Source Payable: ৳{item.sourceLineTotal.toLocaleString()} &bull;
                              Selling: ৳{item.sellingLineTotal.toLocaleString()} &bull; Gross
                              Spread: ৳
                              {(item.sellingLineTotal - item.sourceLineTotal).toLocaleString()}
                            </p>
                          )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={`tel:${item.source.mobile}`}
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{item.source.mobile}</span>
                        </a>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    </div>

                    {/* QC Note + 1-Click Collection Status Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100">
                      <input
                        type="text"
                        value={qcNotes[item.id] ?? item.qcNote ?? ""}
                        onChange={(e) =>
                          setQcNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Optional QC / pickup note..."
                        className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-stone-50 border border-stone-200 text-[11px]"
                      />
                      <button
                        type="button"
                        disabled={busyId === item.id || item.collectionStatus === "collected"}
                        onClick={() => void handleUpdateStatus(item, "collected")}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {busyId === item.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        <span>Mark Collected</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id || item.collectionStatus === "qc_rejected"}
                        onClick={() => void handleUpdateStatus(item, "qc_rejected")}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 disabled:opacity-45 text-amber-950 border border-amber-300 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>QC Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id || item.collectionStatus === "source_failed"}
                        onClick={() => void handleUpdateStatus(item, "source_failed")}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-45 text-rose-800 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        <span>Source Failed</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
