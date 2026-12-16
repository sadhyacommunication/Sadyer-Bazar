"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  Hourglass,
  Info,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import type {
  PayoutItemStatus,
  SourceEarningsSummary,
  SourceMonthlyStatement,
} from "@/lib/marketplace/types";
import {
  fetchMySourceEarnings,
  fetchSourceMonthlyStatement,
} from "@/services/sourceApi";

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

const MONTH_LABELS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTH_LABELS_BN = [
  "জানুয়ারি",
  "ফেব্রুয়ারি",
  "মার্চ",
  "এপ্রিল",
  "মে",
  "জুন",
  "জুলাই",
  "আগস্ট",
  "সেপ্টেম্বর",
  "অক্টোবর",
  "নভেম্বর",
  "ডিসেম্বর",
];

function csvCell(val: unknown): string {
  const raw = String(val ?? "");
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const str = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function SourceEarningsTab() {
  const { isBn, pick, formatPrice, formatDate, formatNumber } = useI18n();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SourceEarningsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<"items" | "payouts" | "statement">("items");
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // Monthly Statement state
  const now = new Date();
  const [stmtYear, setStmtYear] = useState<number>(now.getFullYear());
  const [stmtMonth, setStmtMonth] = useState<number>(now.getMonth() + 1);
  const [stmtLoading, setStmtLoading] = useState(false);
  const [stmtError, setStmtError] = useState<string | null>(null);
  const [statement, setStatement] = useState<SourceMonthlyStatement | null>(null);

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

  const loadStatement = useCallback(async (year: number, month: number) => {
    setStmtLoading(true);
    setStmtError(null);
    const res = await fetchSourceMonthlyStatement(year, month);
    if (!res.ok) {
      setStmtError(res.error);
      setStmtLoading(false);
      return;
    }
    setStatement(res.data.result);
    setStmtLoading(false);
  }, []);

  useEffect(() => {
    void loadEarnings();
  }, [loadEarnings]);

  useEffect(() => {
    if (subTab === "statement") {
      void loadStatement(stmtYear, stmtMonth);
    }
  }, [subTab, stmtYear, stmtMonth, loadStatement]);

  const handleDownloadStatementCsv = () => {
    if (!statement) return;
    const rows: string[][] = [
      ["Sadhyer Bazar — Source Monthly Earnings Statement"],
      ["Period", `${MONTH_LABELS_EN[statement.period.month - 1]} ${statement.period.year}`],
      ["Source", statement.source.businessName || statement.source.fullName],
      ["District", statement.source.district],
      [],
      [
        "Order Code",
        "Date",
        "Product",
        "Variant",
        "Qty",
        "Source Unit Price (BDT)",
        "Source Payable (BDT)",
        "Status",
        "Payout TrxID",
      ],
      ...statement.items.map((item) => [
        item.orderCode,
        item.createdAt.slice(0, 10),
        item.productTitle,
        item.variantLabel,
        String(item.quantity),
        String(item.sourceUnitPrice),
        String(item.amount),
        item.effectiveStatus,
        item.payoutTrxRef || "",
      ]),
      [],
      ["Monthly Payouts Settled"],
      ["Paid Date", "Channel", "Account Number", "Transaction Ref", "Items", "Total Paid (BDT)"],
      ...statement.payouts.map((p) => [
        p.paidAt.slice(0, 10),
        p.channel,
        p.accountNumber,
        p.transactionRef,
        String(p.itemCount),
        String(p.totalAmount),
      ]),
    ];
    const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `source-statement-${statement.period.year}-${String(statement.period.month).padStart(2, "0")}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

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
      {/* Header + 5 KPI Summary Cards (hidden on print when viewing printable Monthly Statement) */}
      <div
        className={`bg-white rounded-3xl border border-emerald-100 p-5 sm:p-6 shadow-xs space-y-5 ${
          subTab === "statement" ? "print:hidden" : ""
        }`}
      >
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
          <button
            type="button"
            onClick={() => setSubTab("statement")}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer inline-flex items-center gap-2 ${
              subTab === "statement"
                ? "bg-[#058E63] text-white"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isBn ? "মাসিক স্টেটমেন্ট" : "Monthly Statement"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs sm:text-sm text-red-800 font-medium flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {subTab === "statement" ? (
        <div className="bg-white rounded-3xl border border-emerald-100 p-5 sm:p-6 shadow-xs space-y-5">
          {/* Period Picker + CSV / Print Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="w-4 h-4 text-[#058E63]" />
              <select
                value={stmtMonth}
                onChange={(e) => setStmtMonth(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-800 bg-white"
                aria-label={isBn ? "মাস নির্বাচন করুন" : "Select month"}
              >
                {(isBn ? MONTH_LABELS_BN : MONTH_LABELS_EN).map((lbl, idx) => (
                  <option key={lbl} value={idx + 1}>
                    {lbl}
                  </option>
                ))}
              </select>
              <select
                value={stmtYear}
                onChange={(e) => setStmtYear(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-stone-200 text-xs font-bold text-stone-800 bg-white"
                aria-label={isBn ? "বছর নির্বাচন করুন" : "Select year"}
              >
                {[now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2].map((y) => (
                  <option key={y} value={y}>
                    {formatNumber(y)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadStatementCsv}
                disabled={!statement || stmtLoading}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-[#045D41] border border-emerald-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isBn ? "CSV ডাউনলোড" : "Download CSV"}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!statement || stmtLoading}
                className="px-3.5 py-2 rounded-xl bg-[#045D41] hover:bg-[#034731] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isBn ? "প্রিন্ট / PDF" : "Print / Save PDF"}</span>
              </button>
            </div>
          </div>

          {stmtError && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs text-red-800 font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{stmtError}</span>
            </div>
          )}

          {stmtLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-stone-500 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
              <span>{isBn ? "মাসিক স্টেটমেন্ট তৈরি হচ্ছে..." : "Generating monthly statement..."}</span>
            </div>
          ) : statement ? (
            <div className="space-y-5">
              {/* Printable Statement Header */}
              <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#058E63]">
                    {isBn ? "সাধ্যের বাজার · সোর্স মাসিক স্টেটমেন্ট" : "Sadhyer Bazar · Source Monthly Statement"}
                  </p>
                  <h4 className="text-base font-black text-stone-900 mt-0.5">
                    {isBn
                      ? `${MONTH_LABELS_BN[statement.period.month - 1]} ${formatNumber(statement.period.year)}`
                      : `${MONTH_LABELS_EN[statement.period.month - 1]} ${statement.period.year}`}
                  </h4>
                  <p className="text-xs text-stone-600 mt-0.5">
                    {pick(
                      statement.source.businessName || statement.source.fullName,
                      statement.source.businessNameBn || statement.source.fullNameBn
                    )}{" "}
                    &bull; {statement.source.district}
                  </p>
                </div>
                {statement.source.payoutChannel && (
                  <div className="text-right text-xs text-stone-600">
                    <p className="font-bold text-stone-800">
                      {getChannelLabel(statement.source.payoutChannel, isBn)}
                    </p>
                    <p className="font-mono">{statement.source.payoutAccountNumber}</p>
                  </div>
                )}
              </div>

              {/* Monthly KPI Summary */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-stone-50 border border-stone-200 p-3.5">
                  <p className="text-[11px] font-bold text-stone-500">
                    {isBn ? "মোট অর্ডার / ইউনিট" : "Orders / Units"}
                  </p>
                  <p className="text-lg font-black text-stone-900 mt-1">
                    {formatNumber(statement.summary.totalOrders)} / {formatNumber(statement.summary.totalUnits)}
                  </p>
                </div>
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5">
                  <p className="text-[11px] font-bold text-emerald-800">
                    {isBn ? "এই মাসে মোট সোর্স আয়" : "Monthly Source Earnings"}
                  </p>
                  <p className="text-lg font-black text-[#045D41] mt-1">
                    {formatPrice(statement.summary.totalEarned)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#045D41] text-white p-3.5">
                  <p className="text-[11px] font-bold text-emerald-100">
                    {isBn ? "এই মাসে পরিশোধিত" : "Settled in Month"}
                  </p>
                  <p className="text-lg font-black text-white mt-1">
                    {formatPrice(statement.summary.totalPaidInMonth)}
                  </p>
                </div>
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5">
                  <p className="text-[11px] font-bold text-amber-800">
                    {isBn ? "পেআউটের জন্য প্রস্তুত" : "Ready for Payout"}
                  </p>
                  <p className="text-lg font-black text-amber-900 mt-1">
                    {formatPrice(statement.summary.readyForPayout)}
                  </p>
                </div>
              </div>

              {/* Monthly Itemized Table */}
              {statement.items.length === 0 ? (
                <p className="text-center text-xs text-stone-500 py-6">
                  {isBn
                    ? "নির্বাচিত মাসে কোনো অর্ডার আইটেম পাওয়া যায়নি।"
                    : "No order items recorded for this period."}
                </p>
              ) : (
                <div className="overflow-x-auto border border-stone-200 rounded-2xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 text-stone-600 font-extrabold border-b border-stone-200">
                      <tr>
                        <th className="px-3.5 py-2.5">{isBn ? "অর্ডার আইডি" : "Order ID"}</th>
                        <th className="px-3.5 py-2.5">{isBn ? "পণ্য" : "Product"}</th>
                        <th className="px-3.5 py-2.5 text-right">{isBn ? "পরিমাণ" : "Qty"}</th>
                        <th className="px-3.5 py-2.5 text-right">{isBn ? "সোর্স প্রাপ্য" : "Source Payable"}</th>
                        <th className="px-3.5 py-2.5">{isBn ? "অবস্থা" : "Status"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {statement.items.map((item) => {
                        const meta = getPayoutStatusMeta(item.effectiveStatus, isBn);
                        return (
                          <tr key={item.payoutItemId} className="hover:bg-stone-50/70">
                            <td className="px-3.5 py-2.5 font-mono font-bold text-[#045D41] whitespace-nowrap">
                              <div>{item.orderCode}</div>
                              <div className="text-[10px] font-sans text-stone-400">
                                {formatDate(item.createdAt)}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="font-bold text-stone-900">
                                {pick(item.productTitle, item.productTitleBn)}
                              </div>
                              <div className="text-[11px] text-stone-500">{item.variantLabel}</div>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-bold text-stone-700">
                              {formatNumber(item.quantity)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-black text-stone-900 whitespace-nowrap">
                              {formatPrice(item.amount)}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${meta.cls}`}
                              >
                                {meta.label}
                              </span>
                              {item.payoutTrxRef && (
                                <div className="font-mono text-[10px] text-stone-500 mt-0.5">
                                  Trx: {item.payoutTrxRef}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Settled Payouts in Selected Month */}
              {statement.payouts.length > 0 && (
                <div className="space-y-2">
                  <h5 className="text-xs font-extrabold text-stone-700 uppercase tracking-wide">
                    {isBn ? "এই মাসে প্রাপ্ত পেআউট রসিদ" : "Payout Settlements Received in Period"}
                  </h5>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {statement.payouts.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-extrabold text-stone-900">
                            {getChannelLabel(p.channel, isBn)} &bull; {p.accountNumber}
                          </p>
                          <p className="text-[11px] text-stone-500 mt-0.5">
                            {formatDate(p.paidAt)} &bull; TrxID: <span className="font-mono font-bold text-stone-700">{p.transactionRef}</span>
                          </p>
                        </div>
                        <p className="text-sm font-black text-[#045D41] whitespace-nowrap">
                          {formatPrice(p.totalAmount)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : loading ? (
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
