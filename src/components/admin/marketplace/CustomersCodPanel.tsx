"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { CustomerCodRiskRow } from "@/lib/marketplace/types";
import {
  adminListCustomersCodRisk,
  adminToggleCodBlock,
} from "@/services/sourceApi";

interface CustomersCodPanelProps {
  onShowToast: (msg: string) => void;
}

export default function CustomersCodPanel({ onShowToast }: CustomersCodPanelProps) {
  const [customers, setCustomers] = useState<CustomerCodRiskRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyPhone, setBusyPhone] = useState<string | null>(null);

  const loadCustomers = useCallback(async (q = search) => {
    setLoading(true);
    setError(null);
    const res = await adminListCustomersCodRisk(q);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setCustomers(res.data.result.customers || []);
  }, [search]);

  useEffect(() => {
    void loadCustomers("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleBlock = async (row: CustomerCodRiskRow) => {
    const nextBlock = !row.isCodBlocked;
    let reason = "";
    if (nextBlock) {
      const promptRes = window.prompt(
        `Block Cash on Delivery (COD) for ${row.customerName} (${row.phone})?\nEnter a short reason (prepaid orders will still be allowed):`,
        "Repeat COD refusal / failed delivery"
      );
      if (promptRes === null) return;
      reason = promptRes.trim();
    }

    setBusyPhone(row.phone);
    const res = await adminToggleCodBlock(row.phone, nextBlock, reason);
    setBusyPhone(null);
    if (!res.ok) {
      onShowToast(`Could not update COD status: ${res.error}`);
      return;
    }
    onShowToast(
      nextBlock
        ? `COD blocked for ${row.phone}. Future orders require prepaid payment.`
        : `COD restored for ${row.phone}.`
    );
    await loadCustomers(search);
  };

  const blockedCount = customers.filter((c) => c.isCodBlocked).length;
  const riskCount = customers.filter((c) => c.refusedOrFailedOrders >= 2).length;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-3xl border border-stone-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-stone-500">Tracked Customers</span>
          <p className="text-2xl font-black text-stone-900 mt-1">{customers.length}</p>
        </div>
        <div className="bg-white rounded-3xl border border-amber-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-amber-700">2+ Refusals / Failures</span>
          <p className="text-2xl font-black text-amber-900 mt-1">{riskCount}</p>
        </div>
        <div className="bg-white rounded-3xl border border-rose-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-rose-700">COD Blocked Phones</span>
          <p className="text-2xl font-black text-rose-900 mt-1">{blockedCount}</p>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadCustomers(search);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search mobile, name, district..."
                className="pl-8 pr-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs w-60"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] text-white text-xs font-extrabold cursor-pointer"
            >
              Search
            </button>
          </form>

          <button
            type="button"
            onClick={() => void loadCustomers(search)}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
            <span>Loading customer order history &amp; COD risk...</span>
          </div>
        ) : customers.length === 0 ? (
          <div className="py-12 text-center text-xs text-stone-500">
            <Users className="w-8 h-8 mx-auto text-stone-300 mb-2" />
            No customer records found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-[10px] uppercase text-stone-500">
                  <th className="py-2.5 pr-3">Customer</th>
                  <th className="py-2.5 px-3">Mobile</th>
                  <th className="py-2.5 px-3 text-center">Orders</th>
                  <th className="py-2.5 px-3 text-center">Delivered</th>
                  <th className="py-2.5 px-3 text-center">Refused / Failed</th>
                  <th className="py-2.5 px-3 text-right">Total Spend</th>
                  <th className="py-2.5 px-3">COD Status</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {customers.map((c) => (
                  <tr key={c.phone} className="hover:bg-stone-50/70">
                    <td className="py-3 pr-3">
                      <p className="font-bold text-stone-900">{c.customerName}</p>
                      <p className="text-[11px] text-stone-500">{c.district}</p>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-stone-800">{c.phone}</td>
                    <td className="py-3 px-3 text-center font-bold">{c.totalOrders}</td>
                    <td className="py-3 px-3 text-center font-bold text-emerald-700">
                      {c.deliveredOrders}
                    </td>
                    <td className="py-3 px-3 text-center font-black">
                      <span
                        className={
                          c.refusedOrFailedOrders >= 2 ? "text-rose-700" : "text-stone-600"
                        }
                      >
                        {c.refusedOrFailedOrders}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold">
                      ৳{Number(c.totalSpent).toLocaleString()}
                    </td>
                    <td className="py-3 px-3">
                      {c.isCodBlocked ? (
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-200 text-[10px] font-black">
                            <Ban className="w-3 h-3" /> COD Blocked
                          </span>
                          {c.blockReason && (
                            <p className="text-[10px] text-stone-500 mt-0.5 max-w-[160px] truncate">
                              {c.blockReason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Allowed
                        </span>
                      )}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        disabled={busyPhone === c.phone}
                        onClick={() => void handleToggleBlock(c)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                          c.isCodBlocked
                            ? "bg-emerald-100 hover:bg-emerald-200 text-emerald-900"
                            : "bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200"
                        }`}
                      >
                        {busyPhone === c.phone ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : c.isCodBlocked ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : (
                          <Ban className="w-3 h-3" />
                        )}
                        <span>{c.isCodBlocked ? "Unblock COD" : "Block COD"}</span>
                      </button>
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
