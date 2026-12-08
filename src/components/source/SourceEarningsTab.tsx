"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Hourglass,
  Info,
  Loader2,
  Receipt,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import type { PayoutItemStatus, SourceEarningsSummary } from "@/lib/marketplace/types";
import { fetchMySourceEarnings } from "@/services/sourceApi";

function getPayoutStatusMeta(status: PayoutItemStatus, isBn: boolean) {
  switch (status) {
    case "ready_for_payout":
      return {
        label: isBn ? "পেআউটের জন্য প্রস্তুত" : "Ready for Payout",
        cls: "bg-emerald-100 text-emerald-900 border-emerald-200",
        Icon: Banknote,
      };
    case "paid_to_source":
      return {
        label: isBn ? "পরিশোধিত" : "Paid",
        cls: "bg-teal-100 text-teal-900 border-teal-200",
        Icon: CheckCircle2,
      };
    case "in_complaint_window":
      return {
        label: isBn ? "যাচাই সময়সীমায়" : "In Hold Window",
        cls: "bg-amber-100 text-amber-900 border-amber-200",
        Icon: Hourglass,
      };
    case "dispute_hold":
      return {
        label: isBn ? "হোল্ডে রাখা হয়েছে" : "On Dispute Hold",
        cls: "bg-rose-100 text-rose-900 border-rose-200",
        Icon: ShieldAlert,
      };
    case "voided":
      return {
        label: isBn ? "বাতিল / প্রযোজ্য নয়" : "Voided",
        cls: "bg-stone-200 text-stone-700 border-stone-300",
        Icon: XCircle,
      };
    case "pending_delivery":
    default:
      return {
        label: isBn ? "ডেলিভারির অপেক্ষায়" : "Pending Delivery",
        cls: "bg-sky-100 text-sky-900 border-sky-200",
        Icon: Clock,
      };
  }
}

function getChannelLabel(channel: "bkash" | "nagad" | "bank", isBn: boolean) {
  if (channel === "bkash") return "bKash";
  if (channel === "nagad") return "Nagad";
  return isBn ? "ব্যাংক ট্রান্সফার" : "Bank Transfer";
}

export default function SourceEarningsTab() {
  const { isBn, pick, formatPrice, formatDate, formatNumber } = useI18n();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SourceEarningsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<"items" | "payouts">("items");
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const loadEarnings = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchMySourceEarnings();
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }
    setData(res.data.result);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadEarnings();
  }, [loadEarnings]);

  const handleCopyTrx = async (ref: string) => {
    try {
      await navigator.clipboard.writeText(ref);
      setCopiedRef(ref);
      setTimeout(() => setCopiedRef(null), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const kpis = data?.kpis ?? {
    pendingDelivery: 0,
    inWindow: 0,
    onHold: 0,
    readyForPayout: 0,
    totalPaid: 0,
  };
  const items = data?.items ?? [];
  const payouts = data?.payouts ?? [];

  return (
    <div className="space-y-5">
      {/* Header + 5 KPI Summary Cards */}
      <div className="bg-white rounded-3xl border border-emerald-100 p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#058E63]" />
              <span>{isBn ? "আয় ও পেআউট হিসাব" : "Earnings & Payout Ledger"}</span>
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              {isBn
                ? "প্রতিটি অর্ডারের সোর্স প্রাপ্য এবং সম্পন্ন হওয়া বিকাশ / নগদ / ব্যাংক পেআউট রসিদ।"
                : "Itemized source payables and completed bKash, Nagad, or bank settlement receipts."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadEarnings()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 disabled:opacity-50 text-stone-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{isBn ? "রিফ্রেশ" : "Refresh"}</span>
          </button>
        </div>

        {/* 5 KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5">
            <p className="text-[11px] font-bold text-emerald-800">
              {isBn ? "পেআউটের জন্য প্রস্তুত" : "Ready for Payout"}
            </p>
            <p className="text-lg sm:text-xl font-black text-[#045D41] mt-1">
              {formatPrice(kpis.readyForPayout)}
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5">
            <p className="text-[11px] font-bold text-amber-800">
              {isBn ? "যাচাই সময়সীমায়" : "In Hold Window"}
            </p>
            <p className="text-lg sm:text-xl font-black text-amber-900 mt-1">
              {formatPrice(kpis.inWindow)}
            </p>
          </div>
          <div className="rounded-2xl bg-sky-50 border border-sky-200 p-3.5">
            <p className="text-[11px] font-bold text-sky-800">
              {isBn ? "ডেলিভারির অপেক্ষায়" : "Pending Delivery"}
            </p>
            <p className="text-lg sm:text-xl font-black text-sky-900 mt-1">
              {formatPrice(kpis.pendingDelivery)}
            </p>
          </div>
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5">
            <p className="text-[11px] font-bold text-rose-800">
              {isBn ? "হোল্ডে আছে" : "On Hold"}
            </p>
            <p className="text-lg sm:text-xl font-black text-rose-900 mt-1">
              {formatPrice(kpis.onHold)}
            </p>
          </div>
          <div className="col-span-2 lg:col-span-1 rounded-2xl bg-[#045D41] text-white p-3.5">
            <p className="text-[11px] font-bold text-emerald-100">
              {isBn ? "মোট পরিশোধিত" : "Total Paid"}
            </p>
            <p className="text-lg sm:text-xl font-black text-white mt-1">
              {formatPrice(kpis.totalPaid)}
            </p>
          </div>
        </div>

        {/* Payout Eligibility Policy Note */}
        <div className="rounded-2xl bg-stone-50 border border-stone-200 px-4 py-3 text-xs text-stone-700 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#058E63] shrink-0 mt-0.5" />
          <span>
            {isBn
              ? "অর্ডার ডেলিভারি সম্পন্ন, গ্রাহকের পেমেন্ট নিশ্চিত এবং পণ্যের মান-যাচাই সময়সীমা শেষ হলেই আপনার প্রাপ্য স্বয়ংক্রিয়ভাবে 'পেআউটের জন্য প্রস্তুত' তালিকায় চলে আসে।"
              : "Payables move to Ready for Payout automatically once the order is delivered, payment is settled, and the product quality/complaint window has passed."}
          </span>
        </div>

        {/* Sub-tab Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("items")}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer inline-flex items-center gap-2 ${
              subTab === "items"
                ? "bg-[#058E63] text-white"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>{isBn ? "অর্ডারভিত্তিক হিসাব" : "Itemized Payables"}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                subTab === "items"
                  ? "bg-white/20 text-white"
                  : "bg-white text-stone-600"
              }`}
            >
              {formatNumber(items.length)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("payouts")}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer inline-flex items-center gap-2 ${
              subTab === "payouts"
                ? "bg-[#058E63] text-white"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>{isBn ? "সম্পন্ন পেআউট ইতিহাস" : "Completed Payout History"}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                subTab === "payouts"
                  ? "bg-white/20 text-white"
                  : "bg-white text-stone-600"
              }`}
            >
              {formatNumber(payouts.length)}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs sm:text-sm text-red-800 font-medium flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-emerald-100 p-10 flex flex-col items-center justify-center gap-2 text-stone-500 text-xs">
          <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
          <span>{isBn ? "আয়ের হিসাব লোড হচ্ছে..." : "Loading earnings ledger..."}</span>
        </div>
      ) : subTab === "items" ? (
        items.length === 0 ? (
          <div className="bg-white rounded-3xl border border-emerald-100 p-10 text-center space-y-2">
            <Receipt className="w-10 h-10 mx-auto text-stone-300" />
            <p className="text-sm font-bold text-stone-700">
              {isBn ? "এখনো কোনো আয়ের এন্ট্রি তৈরি হয়নি" : "No payable entries yet"}
            </p>
            <p className="text-xs text-stone-500">
              {isBn
                ? "আপনার পণ্যের অর্ডার তৈরি হলে প্রতিটি আইটেমের হিসাব এখানে যুক্ত হবে।"
                : "Each order item for your products will appear here automatically."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const meta = getPayoutStatusMeta(item.status, isBn);
              const StatusIcon = meta.Icon;
              const title = pick(item.productTitle, item.productTitleBn);

              return (
                <div
                  key={item.id}
                  className="bg-white rounded-3xl border border-emerald-100 p-4 sm:p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#045D41] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">
                          {item.orderCode}
                        </span>
                        <span className="text-[11px] text-stone-400">
                          {formatDate(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm font-extrabold text-stone-900">
                        {title}
                        {item.variantLabel ? (
                          <span className="font-semibold text-stone-500">
                            {" "}
                            &bull; {item.variantLabel} &times; {formatNumber(item.quantity)}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-lg font-black text-stone-900">
                        {formatPrice(item.amount)}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border mt-1 ${meta.cls}`}
                      >
                        <StatusIcon className="w-3 h-3" />
                        <span>{meta.label}</span>
                      </span>
                    </div>
                  </div>

                  {item.eligibleAt && item.status === "in_complaint_window" && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                      {isBn ? "পেআউটের সম্ভাব্য তারিখ: " : "Eligible for payout on: "}
                      <strong className="font-extrabold">
                        {formatDate(item.eligibleAt)}
                      </strong>
                    </p>
                  )}

                  {item.status === "dispute_hold" && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-extrabold">
                          {isBn
                            ? "এই আইটেমের পেআউট সাময়িকভাবে হোল্ডে রাখা হয়েছে"
                            : "This payable is currently on Owner hold"}
                        </p>
                        {item.holdReason && (
                          <p className="mt-0.5 text-rose-800">{item.holdReason}</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : payouts.length === 0 ? (
        <div className="bg-white rounded-3xl border border-emerald-100 p-10 text-center space-y-2">
          <Banknote className="w-10 h-10 mx-auto text-stone-300" />
          <p className="text-sm font-bold text-stone-700">
            {isBn ? "এখনো কোনো পেআউট সম্পন্ন হয়নি" : "No completed payouts yet"}
          </p>
          <p className="text-xs text-stone-500">
            {isBn
              ? "অ্যাডমিন আপনার বিকাশ, নগদ বা ব্যাংক অ্যাকাউন্টে টাকা পাঠানোর পর TrxID সহ রসিদ এখানে দেখা যাবে।"
              : "Once a settlement is sent to your bKash, Nagad, or bank account, the receipt and TrxID will appear here."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {payouts.map((p) => (
            <div
              key={p.id}
              className="bg-white rounded-3xl border border-emerald-100 p-4 sm:p-5 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-200 uppercase">
                      {getChannelLabel(p.channel, isBn)}
                    </span>
                    <span className="text-xs font-mono font-bold text-stone-700">
                      {p.accountNumber}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500">
                    {isBn ? "পরিশোধের তারিখ: " : "Paid on: "}
                    <strong className="text-stone-700">{formatDate(p.paidAt)}</strong>{" "}
                    &bull;{" "}
                    {isBn
                      ? `${formatNumber(p.itemCount)}টি অর্ডার আইটেম`
                      : `${formatNumber(p.itemCount)} order item${p.itemCount === 1 ? "" : "s"}`}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-lg font-black text-[#045D41]">
                    {formatPrice(p.totalAmount)}
                  </p>
                  <div className="inline-flex items-center gap-1.5 mt-1">
                    <span className="font-mono text-[11px] font-bold bg-stone-100 border border-stone-200 text-stone-800 px-2 py-0.5 rounded-lg">
                      TrxID: {p.transactionRef}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyTrx(p.transactionRef)}
                      className="p-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-600 cursor-pointer"
                      title={isBn ? "TrxID কপি করুন" : "Copy TrxID"}
                    >
                      {copiedRef === p.transactionRef ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {p.note && (
                <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2">
                  {p.note}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
