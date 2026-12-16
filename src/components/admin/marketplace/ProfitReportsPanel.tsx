"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Download,
  Loader2,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import type { ProfitReportResponse } from "@/lib/marketplace/types";
import { adminGetProfitReport } from "@/services/sourceApi";

interface ProfitReportsPanelProps {
  onShowToast: (msg: string) => void;
}

function isoDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export default function ProfitReportsPanel({ onShowToast }: ProfitReportsPanelProps) {
  const [fromDate, setFromDate] = useState(() => isoDaysAgo(30));
  const [toDate, setToDate] = useState(() => isoDaysAgo(0));
  const [subTab, setSubTab] = useState<"daily" | "product" | "source">("daily");
  const [report, setReport] = useState<ProfitReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setError(null);
    const res = await adminGetProfitReport(from, to);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setReport(res.data.result);
  }, []);

  useEffect(() => {
    void loadReport(fromDate, toDate);
  }, [loadReport, fromDate, toDate]);

  const applyPreset = (days: number) => {
    setFromDate(isoDaysAgo(days));
    setToDate(isoDaysAgo(0));
  };

  const handleExportCsv = () => {
    if (!report) return;
    let headers: string[] = [];
    let rows: string[][] = [];

    if (subTab === "daily") {
      headers = ["Date", "Orders", "Total Billed (BDT)", "Source Payables (BDT)", "Operating Costs (BDT)", "Est. Net Profit (BDT)"];
      rows = report.daily.map((d) => [
        d.day,
        String(d.orders),
        String(d.totalBilled),
        String(d.sourcePayables),
        String(d.operatingCosts),
        String(d.netEstimate),
      ]);
    } else if (subTab === "product") {
      headers = ["Product", "Owner Type", "Units Sold", "Revenue (BDT)", "Source Cost (BDT)", "Gross Margin (BDT)"];
      rows = report.byProduct.map((p) => [
        p.productTitle,
        p.ownerType,
        String(p.unitsSold),
        String(p.revenue),
        String(p.sourceCost),
        String(p.grossMargin),
      ]);
    } else {
      headers = ["Source", "District", "Items Sold", "Retail Revenue (BDT)", "Source Payable (BDT)", "Gross Margin (BDT)"];
      rows = report.bySource.map((s) => [
        s.sourceName,
        s.district,
        String(s.itemsSold),
        String(s.retailRevenue),
        String(s.sourcePayable),
        String(s.grossMargin),
      ]);
    }

    // Neutralize Excel/Sheets formula injection (=, +, -, @, tab, CR) before RFC-4180 quoting
    const safeCell = (v: unknown): string => {
      const raw = String(v ?? "");
      const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv =
      "\uFEFF" +
      [headers, ...rows].map((r) => r.map(safeCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sadhyer-bazar-profit-${subTab}-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast(`Exported ${subTab} profitability report CSV.`);
  };

  const s = report?.summary;

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-3xl border border-stone-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-stone-500">Total Billed Sales</span>
          <p className="text-2xl font-black text-stone-900 mt-1">
            ৳{Number(s?.totalBilled ?? 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">
            {s?.totalOrders ?? 0} orders ({s?.deliveredOrders ?? 0} delivered)
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-amber-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-amber-700">Source Payables (COGS)</span>
          <p className="text-2xl font-black text-amber-950 mt-1">
            ৳{Number(s?.sourcePayables ?? 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">
            Source sales: ৳{Number(s?.sourceItemRevenue ?? 0).toLocaleString()}
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-emerald-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-emerald-700">Gross Margin</span>
          <p className="text-2xl font-black text-[#0F3D2E] mt-1">
            ৳{Number(s?.grossMargin ?? 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">
            Discounts: -৳{Number(s?.discounts ?? 0).toLocaleString()}
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-rose-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-rose-700">Ops Costs &amp; Refunds</span>
          <p className="text-2xl font-black text-rose-900 mt-1">
            ৳{(Number(s?.operatingCosts ?? 0) + Number(s?.compensationRefunds ?? 0)).toLocaleString()}
          </p>
          <p className="text-[11px] text-stone-500 mt-0.5">
            Refunds/Comp: ৳{Number(s?.compensationRefunds ?? 0).toLocaleString()}
          </p>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-[#0F3D2E] text-white rounded-3xl p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-emerald-300 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" /> True Net Profit
          </span>
          <p className="text-2xl font-black text-white mt-1">
            ৳{Number(s?.trueNetProfit ?? 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-emerald-200 mt-0.5">
            After COGS, ops &amp; refunds
          </p>
        </div>
      </div>

      {/* Controls + Tables */}
      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => applyPreset(7)}
              className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold cursor-pointer"
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={() => applyPreset(30)}
              className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold cursor-pointer"
            >
              30 Days
            </button>
            <button
              type="button"
              onClick={() => applyPreset(90)}
              className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold cursor-pointer"
            >
              90 Days
            </button>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono"
            />
            <span className="text-xs text-stone-400">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report}
              className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => void loadReport(fromDate, toDate)}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: "daily", label: `Daily Sales & Profit (${report?.daily.length ?? 0})` },
              { key: "product", label: `Product-Wise (${report?.byProduct.length ?? 0})` },
              { key: "source", label: `Source-Wise (${report?.bySource.length ?? 0})` },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setSubTab(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                subTab === t.key
                  ? "bg-[#0F3D2E] text-white"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              {t.label}
            </button>
          ))}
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
            <span>Calculating profit &amp; margin analytics...</span>
          </div>
        ) : !report ? null : subTab === "daily" ? (
          report.daily.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-500">
              <BarChart3 className="w-8 h-8 mx-auto text-stone-300 mb-2" />
              No orders in this date range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-[10px] uppercase text-stone-500">
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 px-3 text-center">Orders</th>
                    <th className="py-2.5 px-3 text-right">Total Billed</th>
                    <th className="py-2.5 px-3 text-right">Source Payables</th>
                    <th className="py-2.5 px-3 text-right">Ops Costs</th>
                    <th className="py-2.5 pl-3 text-right">Net Estimate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {report.daily.map((d) => (
                    <tr key={d.day} className="hover:bg-stone-50/70">
                      <td className="py-2.5 pr-3 font-mono font-bold text-stone-900">{d.day}</td>
                      <td className="py-2.5 px-3 text-center font-bold">{d.orders}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        ৳{Number(d.totalBilled).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-900">
                        ৳{Number(d.sourcePayables).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-stone-600">
                        ৳{Number(d.operatingCosts).toLocaleString()}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono font-black text-[#0F3D2E]">
                        ৳{Number(d.netEstimate).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : subTab === "product" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-[10px] uppercase text-stone-500">
                  <th className="py-2.5 pr-3">Product</th>
                  <th className="py-2.5 px-3">Owner</th>
                  <th className="py-2.5 px-3 text-center">Units</th>
                  <th className="py-2.5 px-3 text-right">Revenue</th>
                  <th className="py-2.5 px-3 text-right">Source Cost</th>
                  <th className="py-2.5 pl-3 text-right">Gross Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {report.byProduct.map((p) => (
                  <tr key={p.productId} className="hover:bg-stone-50/70">
                    <td className="py-2.5 pr-3 font-bold text-stone-900">{p.productTitle}</td>
                    <td className="py-2.5 px-3 uppercase text-[10px] font-extrabold text-stone-600">
                      {p.ownerType}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold">{p.unitsSold}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      ৳{Number(p.revenue).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-amber-900">
                      ৳{Number(p.sourceCost).toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono font-black text-emerald-700">
                      ৳{Number(p.grossMargin).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-[10px] uppercase text-stone-500">
                  <th className="py-2.5 pr-3">Verified Source</th>
                  <th className="py-2.5 px-3">District</th>
                  <th className="py-2.5 px-3 text-center">Items</th>
                  <th className="py-2.5 px-3 text-right">Retail Revenue</th>
                  <th className="py-2.5 px-3 text-right">Source Payable</th>
                  <th className="py-2.5 pl-3 text-right">Gross Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {report.bySource.map((src) => (
                  <tr key={src.sourceId} className="hover:bg-stone-50/70">
                    <td className="py-2.5 pr-3 font-bold text-stone-900">{src.sourceName}</td>
                    <td className="py-2.5 px-3 text-stone-600">{src.district}</td>
                    <td className="py-2.5 px-3 text-center font-bold">{src.itemsSold}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      ৳{Number(src.retailRevenue).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-amber-900">
                      ৳{Number(src.sourcePayable).toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono font-black text-emerald-700">
                      ৳{Number(src.grossMargin).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
