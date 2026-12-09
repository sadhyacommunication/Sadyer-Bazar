"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  Loader2,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import type {
  CollectionStatus,
  SourceOrderPrepItem,
  SourceStatusResponse,
} from "@/lib/marketplace/types";
import { fetchMySourceOrders, sourceMarkSelfDispatched } from "@/services/sourceApi";

type FilterKey = "all" | "pending_collection" | "collected" | "issues";

function getOrderStatusLabel(status: string, isBn: boolean): string {
  switch (status) {
    case "pending":
      return isBn ? "অপেক্ষমান" : "Pending";
    case "confirmed":
      return isBn ? "নিশ্চিত" : "Confirmed";
    case "awaiting_collection":
      return isBn ? "সংগ্রহের অপেক্ষায়" : "Awaiting Collection";
    case "collected":
      return isBn ? "সংগৃহীত" : "Collected";
    case "processing":
      return isBn ? "প্রক্রিয়াধীন" : "Processing";
    case "shipped":
      return isBn ? "পাঠানো হয়েছে" : "Shipped";
    case "delivered":
      return isBn ? "ডেলিভার্ড" : "Delivered";
    case "delivery_failed":
      return isBn ? "ডেলিভারি ব্যর্থ" : "Delivery Failed";
    case "returned":
      return isBn ? "রিটার্নড" : "Returned";
    case "cancelled":
      return isBn ? "বাতিল" : "Cancelled";
    default:
      return status;
  }
}

function getCollectionMeta(status: CollectionStatus, isBn: boolean) {
  switch (status) {
    case "collected":
      return {
        label: isBn ? "সংগৃহীত ও মান উত্তীর্ণ" : "Collected & QC Passed",
        cls: "bg-emerald-100 text-emerald-900 border-emerald-200",
        Icon: CheckCircle2,
      };
    case "qc_rejected":
      return {
        label: isBn ? "মান যাচাইয়ে বাতিল" : "QC Issue",
        cls: "bg-rose-100 text-rose-900 border-rose-200",
        Icon: XCircle,
      };
    case "source_failed":
      return {
        label: isBn ? "সরবরাহ ব্যর্থ" : "Source Failed",
        cls: "bg-red-100 text-red-900 border-red-200",
        Icon: AlertTriangle,
      };
    case "pending_collection":
    default:
      return {
        label: isBn ? "সংগ্রহের জন্য প্রস্তুত রাখুন" : "Pending Pickup",
        cls: "bg-amber-100 text-amber-900 border-amber-200",
        Icon: Clock,
      };
  }
}

export default function SourceOrdersTab({
  profile,
}: {
  profile?: SourceStatusResponse | null;
}) {
  const { isBn, pick, formatPrice, formatDate, formatNumber } = useI18n();
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<SourceOrderPrepItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [dispatchNotes, setDispatchNotes] = useState<Record<string, string>>({});
  const [dispatchBusyId, setDispatchBusyId] = useState<string | null>(null);
  const [dispatchSuccessMsg, setDispatchSuccessMsg] = useState<string | null>(null);

  const canSelfDispatch =
    profile?.status === "approved" && Boolean(profile?.selfDeliveryEnabled);
  const hub = profile?.collectionHub ?? null;

  const handleSelfDispatch = async (orderItemId: string) => {
    setDispatchBusyId(orderItemId);
    setError(null);
    setDispatchSuccessMsg(null);
    const note = (dispatchNotes[orderItemId] ?? "").trim();
    const res = await sourceMarkSelfDispatched(orderItemId, note);
    setDispatchBusyId(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDispatchSuccessMsg(
      isBn
        ? "সেলফ-ডেলিভারি ডিসপ্যাচ সফলভাবে নথিভুক্ত হয়েছে এবং অ্যাডমিনকে জানানো হয়েছে।"
        : "Self-delivery dispatch recorded and Admin notified."
    );
    await loadOrders();
  };

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchMySourceOrders();
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }
    setOrders(res.data.result.orders || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const counts = useMemo(() => {
    let pending = 0;
    let collected = 0;
    let issues = 0;
    for (const item of orders) {
      if (item.collectionStatus === "collected") {
        collected += 1;
      } else if (
        item.collectionStatus === "qc_rejected" ||
        item.collectionStatus === "source_failed"
      ) {
        issues += 1;
      } else if (
        item.collectionStatus === "pending_collection" &&
        item.orderStatus !== "cancelled" &&
        item.orderStatus !== "returned"
      ) {
        pending += 1;
      }
    }
    return { total: orders.length, pending, collected, issues };
  }, [orders]);

  const filtered = useMemo(() => {
    if (filter === "all") return orders;
    if (filter === "pending_collection") {
      return orders.filter(
        (i) =>
          i.collectionStatus === "pending_collection" &&
          i.orderStatus !== "cancelled" &&
          i.orderStatus !== "returned"
      );
    }
    if (filter === "collected") {
      return orders.filter((i) => i.collectionStatus === "collected");
    }
    return orders.filter(
      (i) =>
        i.collectionStatus === "qc_rejected" || i.collectionStatus === "source_failed"
    );
  }, [orders, filter]);

  return (
    <div className="space-y-4">
      {/* Header + Privacy Note */}
      <div className="bg-white rounded-3xl border border-emerald-100 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#058E63]" />
              <span>{isBn ? "অর্ডার প্রস্তুতির তালিকা" : "Order Preparation Queue"}</span>
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              {isBn
                ? "আপনার পণ্যের সক্রিয় ও পূর্ববর্তী অর্ডারসমূহ এবং সংগ্রহের অবস্থা এখানে দেখুন।"
                : "Track active and completed customer orders for your products and pickup status."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 disabled:opacity-50 text-stone-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{isBn ? "রিফ্রেশ" : "Refresh"}</span>
          </button>
        </div>

        {/* Assigned Regional Collection Hub Card (if assigned) */}
        {hub && (
          <div className="rounded-2xl bg-sky-50/80 border border-sky-200 px-4 py-3 text-xs text-sky-950 flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Building2 className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-extrabold text-sky-900">
                  {isBn ? "আপনার নির্ধারিত আঞ্চলিক সংগ্রহ হাব: " : "Assigned Regional Collection Hub: "}
                  <span>{pick(hub.name, hub.nameBn)}</span>
                </p>
                <p className="text-[11px] text-sky-800 inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>
                    {[hub.address, hub.upazila, hub.district].filter(Boolean).join(", ")}
                  </span>
                </p>
              </div>
            </div>
            {(hub.managerName || hub.managerPhone) && (
              <div className="text-right text-[11px] font-bold text-sky-900">
                {hub.managerName && <p>{hub.managerName}</p>}
                {hub.managerPhone && (
                  <a
                    href={`tel:${hub.managerPhone}`}
                    className="inline-flex items-center gap-1 text-sky-700 hover:underline font-mono"
                  >
                    <Phone className="w-3 h-3" />
                    <span>{hub.managerPhone}</span>
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* Privacy & Coordination Trust Strip */}
        <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-3 text-xs text-emerald-950 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#058E63] shrink-0 mt-0.5" />
          <span>
            {isBn
              ? "গ্রাহকের ব্যক্তিগত যোগাযোগ ও ঠিকানা গোপন রাখা হয়। নিচের প্রতিটি অর্ডার আইটেম আপনার নির্ধারিত সোর্স মূল্যে প্রস্তুত রাখুন — সাধ্যের বাজার সংগ্রহ, মান যাচাই এবং ডেলিভারি সমন্বয় করবে।"
              : "Customer contact details and addresses are kept private. Prepare each item below at your agreed source price — Sadhyer Bazar coordinates pickup, QC, and delivery."}
          </span>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              {
                key: "all" as const,
                label: isBn ? "সব" : "All",
                count: counts.total,
              },
              {
                key: "pending_collection" as const,
                label: isBn ? "সংগ্রহ বাকি" : "Needs Prep",
                count: counts.pending,
              },
              {
                key: "collected" as const,
                label: isBn ? "সংগৃহীত" : "Collected",
                count: counts.collected,
              },
              {
                key: "issues" as const,
                label: isBn ? "সমস্যা / বাতিল" : "QC / Issues",
                count: counts.issues,
              },
            ] as const
          ).map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setFilter(pill.key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 ${
                filter === pill.key
                  ? "bg-[#058E63] text-white shadow-2xs"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  filter === pill.key
                    ? "bg-white/20 text-white"
                    : "bg-white text-stone-600"
                }`}
              >
                {formatNumber(pill.count)}
              </span>
            </button>
          ))}
        </div>
      </div>

      {dispatchSuccessMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs sm:text-sm text-emerald-900 font-semibold flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{dispatchSuccessMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs sm:text-sm text-red-800 font-medium flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-emerald-100 p-10 flex flex-col items-center justify-center gap-2 text-stone-500 text-xs">
          <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
          <span>{isBn ? "অর্ডার তালিকা লোড হচ্ছে..." : "Loading order queue..."}</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-emerald-100 p-10 text-center space-y-2">
          <Package className="w-10 h-10 mx-auto text-stone-300" />
          <p className="text-sm font-bold text-stone-700">
            {isBn ? "এই তালিকায় কোনো অর্ডার নেই" : "No orders in this view yet"}
          </p>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            {isBn
              ? "গ্রাহকরা আপনার প্রকাশিত পণ্য অর্ডার করলে সেগুলো এখানে স্বয়ংক্রিয়ভাবে দেখাবে এবং আপনি নোটিফিকেশন পাবেন।"
              : "When customers order your published products, items will appear here immediately and you will receive an in-app alert."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const colMeta = getCollectionMeta(item.collectionStatus, isBn);
            const ColIcon = colMeta.Icon;
            const title = pick(item.productTitle, item.productTitleBn);

            return (
              <div
                key={item.orderItemId}
                className="bg-white rounded-3xl border border-emerald-100 p-4 sm:p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {item.productImage ? (
                      <img
                        src={item.productImage}
                        alt={title}
                        className="w-14 h-14 rounded-2xl object-cover border border-stone-200 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                        <Package className="w-6 h-6 text-[#058E63]" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#045D41] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">
                          {item.orderCode}
                        </span>
                        <span className="text-[11px] text-stone-400">
                          {formatDate(item.createdAt)}
                        </span>
                      </div>
                      <h4 className="text-sm sm:text-base font-extrabold text-stone-900 leading-snug">
                        {title}
                      </h4>
                      <p className="text-xs text-stone-600 font-semibold">
                        {item.variantLabel} &times; {formatNumber(item.quantity)}
                      </p>
                    </div>
                  </div>

                  {/* Frozen Source Payable (NEVER retail price) */}
                  <div className="text-right shrink-0">
                    <p className="text-[10px] uppercase tracking-wide font-bold text-stone-400">
                      {isBn ? "আপনার প্রাপ্য (সোর্স মূল্য)" : "Your Source Payable"}
                    </p>
                    <p className="text-lg font-black text-[#045D41]">
                      {formatPrice(item.sourceLineTotal)}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      {formatPrice(item.sourceUnitPrice)} &times; {formatNumber(item.quantity)}
                    </p>
                  </div>
                </div>

                {/* Status Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${colMeta.cls}`}
                    >
                      <ColIcon className="w-3.5 h-3.5" />
                      <span>{colMeta.label}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-700 border border-stone-200">
                      <Truck className="w-3 h-3 text-stone-500" />
                      <span>
                        {isBn ? "অর্ডার: " : "Order: "}
                        {getOrderStatusLabel(item.orderStatus, isBn)}
                      </span>
                    </span>
                  </div>

                  <div className="text-[11px] text-stone-500 flex flex-wrap items-center gap-3">
                    {item.estimatedPickupWindow && (
                      <span>
                        {isBn ? "সম্ভাব্য সংগ্রহ: " : "Est. Pickup: "}
                        <strong className="text-stone-700">
                          {item.estimatedPickupWindow}
                        </strong>
                      </span>
                    )}
                    {item.collectedAt && (
                      <span>
                        {isBn ? "সংগৃহীত: " : "Collected: "}
                        <strong className="text-stone-700">
                          {formatDate(item.collectedAt)}
                        </strong>
                      </span>
                    )}
                    {item.deliveredAt && (
                      <span>
                        {isBn ? "ডেলিভার্ড: " : "Delivered: "}
                        <strong className="text-emerald-700">
                          {formatDate(item.deliveredAt)}
                        </strong>
                      </span>
                    )}
                  </div>
                </div>

                {item.qcNote && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950 font-medium">
                    <strong className="font-extrabold">
                      {isBn ? "মান যাচাই নোট: " : "QC Note: "}
                    </strong>
                    {item.qcNote}
                  </div>
                )}

                {/* Self-Delivery Dispatch Status / Action (Phase 3) */}
                {item.dispatchMode === "source_self_delivery" && item.sourceDispatchedAt ? (
                  <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-indigo-900">
                      <Send className="w-3.5 h-3.5 text-indigo-600" />
                      <span>
                        {isBn ? "সেলফ-ডেলিভারি পাঠানো হয়েছে" : "Marked Self-Dispatched"}
                      </span>
                    </span>
                    <span className="text-[11px] text-indigo-800">
                      {formatDate(item.sourceDispatchedAt)}
                      {item.sourceDispatchNote ? ` · ${item.sourceDispatchNote}` : ""}
                    </span>
                  </div>
                ) : canSelfDispatch &&
                  item.collectionStatus === "pending_collection" &&
                  !["cancelled", "delivered", "returned"].includes(item.orderStatus) ? (
                  <div className="rounded-2xl bg-stone-50 border border-stone-200 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      value={dispatchNotes[item.orderItemId] ?? ""}
                      onChange={(e) =>
                        setDispatchNotes((prev) => ({
                          ...prev,
                          [item.orderItemId]: e.target.value,
                        }))
                      }
                      maxLength={250}
                      placeholder={
                        isBn
                          ? "কুরিয়ার রসিদ / ড্রাইভারের তথ্য লিখুন (ঐচ্ছিক)"
                          : "Courier slip / driver dispatch note (optional)"
                      }
                      className="flex-1 px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs text-stone-800 focus:outline-none focus:border-[#058E63]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSelfDispatch(item.orderItemId)}
                      disabled={dispatchBusyId === item.orderItemId}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {dispatchBusyId === item.orderItemId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isBn ? "সেলফ-ডিসপ্যাচ নিশ্চিত করুন" : "Mark Self-Dispatched"}
                      </span>
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
