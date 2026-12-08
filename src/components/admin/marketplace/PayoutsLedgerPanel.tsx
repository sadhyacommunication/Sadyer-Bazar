"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Hourglass,
  Loader2,
  PauseCircle,
  PlayCircle,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import type {
  AdminPayoutLedgerItem,
  AdminPayoutLedgerResponse,
  PayoutItemStatus,
} from "@/lib/marketplace/types";
import {
  adminCreateSourcePayout,
  adminListPayoutLedger,
  adminPlacePayoutHold,
  adminReleasePayoutHold,
} from "@/services/sourceApi";

interface PayoutsLedgerPanelProps {
  onShowToast: (msg: string) => void;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function isRecentlyChangedAccount(updatedAt: string | null): boolean {
  if (!updatedAt) return false;
  const ts = Date.parse(updatedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < SEVEN_DAYS_MS;
}

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-BD", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusBadge(status: PayoutItemStatus) {
  switch (status) {
    case "ready_for_payout":
      return {
        label: "Ready for Payout",
        cls: "bg-emerald-100 text-emerald-900 border-emerald-200",
        Icon: Banknote,
      };
    case "paid_to_source":
      return {
        label: "Paid to Source",
        cls: "bg-teal-100 text-teal-900 border-teal-200",
        Icon: CheckCircle2,
      };
    case "in_complaint_window":
      return {
        label: "In Hold Window",
        cls: "bg-amber-100 text-amber-900 border-amber-200",
        Icon: Hourglass,
      };
    case "dispute_hold":
      return {
        label: "Dispute Hold",
        cls: "bg-rose-100 text-rose-900 border-rose-200",
        Icon: ShieldAlert,
      };
    case "voided":
      return {
        label: "Voided",
        cls: "bg-stone-200 text-stone-700 border-stone-300",
        Icon: XCircle,
      };
    case "pending_delivery":
    default:
      return {
        label: "Pending Delivery / COD",
        cls: "bg-sky-100 text-sky-900 border-sky-200",
        Icon: Clock,
      };
  }
}

export default function PayoutsLedgerPanel({ onShowToast }: PayoutsLedgerPanelProps) {
  const [subTab, setSubTab] = useState<"queue" | "history">("queue");
  const [statusFilter, setStatusFilter] = useState<PayoutItemStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ledger, setLedger] = useState<AdminPayoutLedgerResponse | null>(null);

  // Batch settlement selection (strictly single-source per settlement batch)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [payChannel, setPayChannel] = useState<"bkash" | "nagad" | "bank">("bkash");
  const [trxRef, setTrxRef] = useState("");
  const [payNote, setPayNote] = useState("");
  const [submittingPayout, setSubmittingPayout] = useState(false);

  // Inline hold drawer state
  const [holdTargetId, setHoldTargetId] = useState<string | null>(null);
  const [holdReason, setHoldReason] = useState("");
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminListPayoutLedger(statusFilter);
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }
    setLedger(res.data.result);
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const items = useMemo(() => ledger?.items ?? [], [ledger]);
  const payouts = useMemo(() => ledger?.payouts ?? [], [ledger]);
  const kpis = ledger?.kpis ?? {
    pendingDeliveryAmount: 0,
    pendingDeliveryCount: 0,
    inWindowAmount: 0,
    inWindowCount: 0,
    disputeHoldAmount: 0,
    disputeHoldCount: 0,
    readyForPayoutAmount: 0,
    readyForPayoutCount: 0,
    paidTotalAmount: 0,
    paidCount: 0,
  };

  // Prune any selected IDs that are no longer ready_for_payout after refresh
  useEffect(() => {
    setSelectedIds((prev) =>
      prev.filter((id) =>
        items.some(
          (i) =>
            i.id === id &&
            i.status === "ready_for_payout" &&
            !i.source.authCollisionFlag
        )
      )
    );
  }, [items]);

  const selectedItems = useMemo(
    () => items.filter((i) => selectedIds.includes(i.id)),
    [items, selectedIds]
  );

  const activeSource = selectedItems[0]?.source ?? null;
  const activeSourceId = activeSource?.id ?? null;
  const selectedTotal = useMemo(
    () => selectedItems.reduce((sum, i) => sum + Number(i.amount || 0), 0),
    [selectedItems]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.orderCode.toLowerCase().includes(q) ||
        i.productTitle.toLowerCase().includes(q) ||
        i.source.fullName.toLowerCase().includes(q) ||
        i.source.businessName.toLowerCase().includes(q) ||
        i.source.district.toLowerCase().includes(q) ||
        i.source.mobile.toLowerCase().includes(q)
    );
  }, [items, search]);

  const handleToggleItem = (item: AdminPayoutLedgerItem) => {
    if (item.status !== "ready_for_payout") return;
    if (item.source.authCollisionFlag) {
      onShowToast(
        "Payout blocked: Source has an active Auth Collision lock. Clear it in Sources tab first."
      );
      return;
    }
    if (!item.source.payoutAccountNumber) {
      onShowToast(
        "Source has not saved a bKash/Nagad/Bank payout account yet."
      );
      return;
    }

    setSelectedIds((prev) => {
      if (prev.includes(item.id)) {
        return prev.filter((id) => id !== item.id);
      }
      if (activeSourceId && activeSourceId !== item.source.id) {
        onShowToast(
          `Batch payouts cover one source at a time. Clear current selection (${activeSource?.fullName}) first.`
        );
        return prev;
      }
      if (prev.length === 0) {
        setPayChannel(item.source.payoutChannel || "bkash");
      }
      return [...prev, item.id];
    });
  };

  const handleSelectAllForSource = (sourceId: string) => {
    const eligible = items.filter(
      (i) =>
        i.source.id === sourceId &&
        i.status === "ready_for_payout" &&
        !i.source.authCollisionFlag &&
        Boolean(i.source.payoutAccountNumber)
    );
    if (eligible.length === 0) return;
    setPayChannel(eligible[0].source.payoutChannel || "bkash");
    setSelectedIds(eligible.map((i) => i.id));
  };

  const handleCreatePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSourceId || selectedIds.length === 0) return;
    if (trxRef.trim().length < 4) {
      onShowToast("Please enter a valid bKash/Nagad/Bank Transaction Ref (min 4 chars).");
      return;
    }

    setSubmittingPayout(true);
    const res = await adminCreateSourcePayout({
      sourceId: activeSourceId,
      payoutItemIds: selectedIds,
      channel: payChannel,
      transactionRef: trxRef.trim(),
      note: payNote.trim(),
    });
    setSubmittingPayout(false);

    if (!res.ok) {
      onShowToast(`Payout failed: ${res.error}`);
      return;
    }

    onShowToast(
      `Recorded ৳${res.data.result.totalAmount.toLocaleString()} payout (${res.data.result.channel.toUpperCase()} TrxID: ${res.data.result.transactionRef}) & notified source.`
    );
    setSelectedIds([]);
    setTrxRef("");
    setPayNote("");
    await loadLedger();
  };

  const handlePlaceHold = async (payoutItemId: string) => {
    if (holdReason.trim().length < 4) {
      onShowToast("Please provide a clear hold reason (min 4 characters).");
      return;
    }
    setBusyItemId(payoutItemId);
    const res = await adminPlacePayoutHold(payoutItemId, holdReason.trim());
    setBusyItemId(null);
    if (!res.ok) {
      onShowToast(`Could not place hold: ${res.error}`);
      return;
    }
    onShowToast("Dispute hold placed on payout item. Source has been notified.");
    setHoldTargetId(null);
    setHoldReason("");
    setSelectedIds((prev) => prev.filter((id) => id !== payoutItemId));
    await loadLedger();
  };

  const handleReleaseHold = async (payoutItemId: string) => {
    setBusyItemId(payoutItemId);
    const res = await adminReleasePayoutHold(payoutItemId, "Dispute resolved by Owner");
    setBusyItemId(null);
    if (!res.ok) {
      onShowToast(`Could not release hold: ${res.error}`);
      return;
    }
    onShowToast("Dispute hold released — payout eligibility re-evaluated automatically.");
    await loadLedger();
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-3xl border border-emerald-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
            Ready for Payout
          </span>
          <p className="text-2xl font-black text-[#0F3D2E] mt-1">
            ৳{kpis.readyForPayoutAmount.toLocaleString()}
          </p>
          <p className="text-[11px] text-stone-500 font-semibold mt-0.5">
            {kpis.readyForPayoutCount} item{kpis.readyForPayoutCount === 1 ? "" : "s"} eligible
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-amber-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700">
            In Hold Window
          </span>
          <p className="text-2xl font-black text-amber-900 mt-1">
            ৳{kpis.inWindowAmount.toLocaleString()}
          </p>
          <p className="text-[11px] text-stone-500 font-semibold mt-0.5">
            {kpis.inWindowCount} awaiting window expiry
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-sky-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-700">
            Pending Delivery / COD
          </span>
          <p className="text-2xl font-black text-sky-950 mt-1">
            ৳{kpis.pendingDeliveryAmount.toLocaleString()}
          </p>
          <p className="text-[11px] text-stone-500 font-semibold mt-0.5">
            {kpis.pendingDeliveryCount} in transit / uncollected COD
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-rose-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">
            On Dispute Hold
          </span>
          <p className="text-2xl font-black text-rose-900 mt-1">
            ৳{kpis.disputeHoldAmount.toLocaleString()}
          </p>
          <p className="text-[11px] text-stone-500 font-semibold mt-0.5">
            {kpis.disputeHoldCount} frozen by Owner
          </p>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-[#0F3D2E] text-white rounded-3xl p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
            Total Paid Out
          </span>
          <p className="text-2xl font-black text-white mt-1">
            ৳{kpis.paidTotalAmount.toLocaleString()}
          </p>
          <p className="text-[11px] text-emerald-200 font-semibold mt-0.5">
            {kpis.paidCount} settled ({payouts.length} batch{payouts.length === 1 ? "" : "es"})
          </p>
        </div>
      </div>

      {/* Main Container */}
      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 space-y-5">
        {/* Sub-tab & Refresh Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab("queue")}
              className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                subTab === "queue"
                  ? "bg-[#0F3D2E] text-white shadow-xs"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              <Wallet className="w-4 h-4" />
              <span>Payables &amp; Settlement Queue</span>
              {kpis.readyForPayoutCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-stone-950 text-[10px] font-black">
                  {kpis.readyForPayoutCount} ready
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubTab("history")}
              className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                subTab === "history"
                  ? "bg-[#0F3D2E] text-white shadow-xs"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              <Receipt className="w-4 h-4" />
              <span>Completed Payout History ({payouts.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadLedger()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 disabled:opacity-50 text-stone-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh Ledger</span>
          </button>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs text-red-900 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">Unable to load Payouts Ledger</p>
              <p className="mt-0.5 text-red-800">{error}</p>
            </div>
          </div>
        )}

        {/* SUB-TAB 1: PAYABLES & SETTLEMENT QUEUE */}
        {subTab === "queue" && (
          <div className="space-y-5">
            {/* Batch Settlement Drawer (Active when 1+ Ready items selected) */}
            {selectedIds.length > 0 && activeSource && (
              <form
                onSubmit={handleCreatePayout}
                className="rounded-3xl bg-gradient-to-br from-emerald-50 to-amber-50/40 border-2 border-[#0F3D2E]/30 p-5 space-y-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                      Manual Settlement Batch &bull; Owner Only
                    </span>
                    <h3 className="text-base sm:text-lg font-extrabold text-stone-900 mt-1.5">
                      Paying {activeSource.fullName}
                      {activeSource.businessName ? ` (${activeSource.businessName})` : ""}
                    </h3>
                    <p className="text-xs text-stone-600">
                      {selectedIds.length} ready item{selectedIds.length === 1 ? "" : "s"} selected
                      &bull; {activeSource.district} &bull; Mobile:{" "}
                      <span className="font-mono font-bold">{activeSource.mobile}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase text-stone-500 block">
                        Batch Total
                      </span>
                      <span className="text-2xl font-black text-[#0F3D2E]">
                        ৳{selectedTotal.toLocaleString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="p-2 rounded-xl bg-white border border-stone-200 hover:bg-stone-100 text-stone-600 cursor-pointer"
                      title="Clear Selection"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Saved Account Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white rounded-2xl border border-stone-200 p-3.5 text-xs">
                  <div>
                    <span className="text-[10px] text-stone-400 font-bold uppercase block">
                      Saved Payout Destination
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 font-extrabold uppercase text-[10px]">
                        {activeSource.payoutChannel || "N/A"}
                      </span>
                      <span className="font-mono font-black text-stone-900">
                        {activeSource.payoutAccountNumber || "Not set"}
                      </span>
                      {activeSource.payoutAccountNumber && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(activeSource.payoutAccountNumber, "active-acct")
                          }
                          className="p-1 rounded bg-stone-100 hover:bg-stone-200 text-stone-600 cursor-pointer"
                          title="Copy Account Number"
                        >
                          {copiedKey === "active-acct" ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-stone-400 font-bold uppercase block">
                      Account Holder Name
                    </span>
                    <span className="font-bold text-stone-900 mt-0.5 block">
                      {activeSource.payoutAccountName || activeSource.fullName}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-stone-400 font-bold uppercase block">
                      Bank / Branch (if bank)
                    </span>
                    <span className="font-semibold text-stone-700 mt-0.5 block">
                      {activeSource.payoutBankName
                        ? `${activeSource.payoutBankName}${
                            activeSource.payoutBranchName
                              ? ` (${activeSource.payoutBranchName})`
                              : ""
                          }`
                        : "—"}
                    </span>
                  </div>
                </div>

                {/* 7-Day Recent Account Change Security Warning */}
                {isRecentlyChangedAccount(activeSource.payoutAccountUpdatedAt) && (
                  <div className="rounded-2xl bg-amber-100 border border-amber-300 px-4 py-3 text-xs text-amber-950 font-semibold flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      <strong>Security Warning:</strong> This source updated their payout account
                      within the last 7 days ({formatDateTimeShort(activeSource.payoutAccountUpdatedAt)}
                      ). Confirm the account number with the farmer by phone before transferring
                      funds!
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 mb-1">
                      Transfer Channel *
                    </label>
                    <select
                      value={payChannel}
                      onChange={(e) =>
                        setPayChannel(e.target.value as "bkash" | "nagad" | "bank")
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-200 text-xs font-bold"
                    >
                      <option value="bkash">bKash</option>
                      <option value="nagad">Nagad</option>
                      <option value="bank">Bank Transfer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 mb-1">
                      Transaction Reference / TrxID * (Unique)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={4}
                      value={trxRef}
                      onChange={(e) => setTrxRef(e.target.value)}
                      placeholder="e.g. BKS8A92KLM1"
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-200 text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-stone-700 mb-1">
                      Settlement Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="e.g. Weekly batch payout"
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-200 text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[11px] text-stone-600">
                    Replay-protected by <code className="font-mono">UNIQUE(channel, TrxID)</code>{" "}
                    and double-payout row locks.
                  </p>
                  <button
                    type="submit"
                    disabled={submittingPayout}
                    className="px-5 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-xs cursor-pointer"
                  >
                    {submittingPayout ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>
                      Record ৳{selectedTotal.toLocaleString()} Settlement &amp; Notify Source
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* Filters + Search */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "all", label: "All" },
                    { key: "ready_for_payout", label: "Ready for Payout" },
                    { key: "in_complaint_window", label: "In Hold Window" },
                    { key: "dispute_hold", label: "Dispute Hold" },
                    { key: "pending_delivery", label: "Pending Delivery" },
                    { key: "paid_to_source", label: "Paid" },
                    { key: "voided", label: "Voided" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setStatusFilter(f.key)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                      statusFilter === f.key
                        ? "bg-[#0F3D2E] text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Order ID, Source, Product..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs"
                />
              </div>
            </div>

            {/* Payables List */}
            {loading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
                <Loader2 className="w-6 h-6 animate-spin text-[#0F3D2E]" />
                <span>Loading payout ledger...</span>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-12 text-center space-y-2 text-stone-500">
                <Banknote className="w-10 h-10 mx-auto text-stone-300" />
                <p className="text-sm font-bold text-stone-700">
                  No payout ledger entries match this filter
                </p>
                <p className="text-xs text-stone-500">
                  Source order items automatically appear here as soon as customers place orders
                  containing Verified Source products.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredItems.map((item) => {
                  const badge = getStatusBadge(item.status);
                  const BadgeIcon = badge.Icon;
                  const isReady = item.status === "ready_for_payout";
                  const isSelected = selectedIds.includes(item.id);
                  const isOtherSourceLocked =
                    Boolean(activeSourceId) && activeSourceId !== item.source.id;
                  const accountRecent = isRecentlyChangedAccount(
                    item.source.payoutAccountUpdatedAt
                  );
                  const canPlaceHold =
                    item.status === "pending_delivery" ||
                    item.status === "in_complaint_window" ||
                    item.status === "ready_for_payout";

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-4 transition space-y-3 ${
                        isSelected
                          ? "border-[#0F3D2E] bg-emerald-50/40 ring-1 ring-[#0F3D2E]/20"
                          : "border-stone-200 bg-white hover:border-stone-300"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          {/* Checkbox for batching Ready items */}
                          <div className="pt-0.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={
                                !isReady ||
                                item.source.authCollisionFlag ||
                                !item.source.payoutAccountNumber ||
                                isOtherSourceLocked
                              }
                              onChange={() => handleToggleItem(item)}
                              title={
                                !isReady
                                  ? "Only Ready for Payout items can be settled"
                                  : item.source.authCollisionFlag
                                    ? "Blocked: Auth Collision Lock active"
                                    : !item.source.payoutAccountNumber
                                      ? "Source has not saved a payout account"
                                      : isOtherSourceLocked
                                        ? "Batch one source at a time"
                                        : "Select for manual payout batch"
                              }
                              className="w-4 h-4 accent-[#0F3D2E] rounded cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          </div>

                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-black text-[#0F3D2E] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                                {item.orderCode}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${badge.cls}`}
                              >
                                <BadgeIcon className="w-3 h-3" />
                                <span>{badge.label}</span>
                              </span>
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-stone-100 text-stone-600">
                                {item.paymentMethod} &bull; {item.orderStatus.replace(/_/g, " ")}
                              </span>
                              {item.paymentMethod === "cod" &&
                                item.orderStatus === "delivered" &&
                                !item.codCollectedAt && (
                                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                                    ⚠ Awaiting COD Cash Gate
                                  </span>
                                )}
                            </div>

                            <p className="text-sm font-extrabold text-stone-900">
                              {item.productTitle}
                              {item.variantLabel ? (
                                <span className="font-semibold text-stone-500">
                                  {" "}
                                  ({item.variantLabel}) &times; {item.quantity}
                                </span>
                              ) : null}
                            </p>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                              <span>
                                Source:{" "}
                                <strong className="text-stone-900">{item.source.fullName}</strong>{" "}
                                ({item.source.district})
                              </span>
                              <span className="font-mono text-stone-500">
                                {item.source.payoutChannel
                                  ? `${item.source.payoutChannel.toUpperCase()}: ${item.source.payoutAccountNumber || "Not set"}`
                                  : "No payout account saved"}
                              </span>
                            </div>

                            {/* Security & Risk Badges */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {item.source.authCollisionFlag && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-300 text-[10px] font-black">
                                  <ShieldAlert className="w-3 h-3" />
                                  AUTH COLLISION LOCK — PAYOUT FROZEN
                                </span>
                              )}
                              {accountRecent && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold">
                                  <AlertTriangle className="w-3 h-3" />
                                  Payout Account Changed (&lt;7d)
                                </span>
                              )}
                              {item.eligibleAt && item.status === "in_complaint_window" && (
                                <span className="text-[11px] font-semibold text-amber-800">
                                  Eligible at: {formatDateTimeShort(item.eligibleAt)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Right Column: Amount & Inline Actions */}
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <p className="text-lg font-black text-stone-900">
                            ৳{Number(item.amount || 0).toLocaleString()}
                          </p>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isReady &&
                              !item.source.authCollisionFlag &&
                              item.source.payoutAccountNumber &&
                              !isOtherSourceLocked && (
                                <button
                                  type="button"
                                  onClick={() => handleSelectAllForSource(item.source.id)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                                >
                                  Select All Ready ({item.source.fullName.split(" ")[0]})
                                </button>
                              )}

                            {canPlaceHold && (
                              <button
                                type="button"
                                disabled={busyItemId === item.id}
                                onClick={() => {
                                  setHoldTargetId(holdTargetId === item.id ? null : item.id);
                                  setHoldReason("");
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <PauseCircle className="w-3.5 h-3.5" />
                                <span>Place Hold</span>
                              </button>
                            )}

                            {item.status === "dispute_hold" && (
                              <button
                                type="button"
                                disabled={busyItemId === item.id}
                                onClick={() => void handleReleaseHold(item.id)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                {busyItemId === item.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <PlayCircle className="w-3.5 h-3.5" />
                                )}
                                <span>Release Hold</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Dispute Hold Reason Display */}
                      {item.status === "dispute_hold" && item.holdReason && (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-900">
                          <strong>Hold Reason:</strong> {item.holdReason}
                          {item.holdPlacedAt && (
                            <span className="text-rose-700/80">
                              {" "}
                              ({formatDateTimeShort(item.holdPlacedAt)})
                            </span>
                          )}
                        </div>
                      )}

                      {/* Inline Place Hold Form */}
                      {holdTargetId === item.id && (
                        <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-3 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={holdReason}
                            onChange={(e) => setHoldReason(e.target.value)}
                            placeholder="Reason for dispute hold (e.g. Customer reported leakage / weight mismatch)..."
                            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-white border border-rose-200 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyItemId === item.id}
                            onClick={() => void handlePlaceHold(item.id)}
                            className="px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {busyItemId === item.id && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            <span>Confirm Hold</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHoldTargetId(null);
                              setHoldReason("");
                            }}
                            className="px-3 py-2 rounded-lg bg-white border border-stone-200 text-stone-600 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SUB-TAB 2: COMPLETED PAYOUT HISTORY */}
        {subTab === "history" && (
          <div>
            {payouts.length === 0 ? (
              <div className="py-12 text-center space-y-2 text-stone-500">
                <Receipt className="w-10 h-10 mx-auto text-stone-300" />
                <p className="text-sm font-bold text-stone-700">
                  No completed source payouts recorded yet
                </p>
                <p className="text-xs">
                  Select &ldquo;Ready for Payout&rdquo; items in the Payables Queue to record your
                  first bKash, Nagad, or bank settlement.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 uppercase text-[10px]">
                      <th className="py-2.5 pr-3">Paid Date</th>
                      <th className="py-2.5 px-3">Source</th>
                      <th className="py-2.5 px-3">Channel &amp; Account</th>
                      <th className="py-2.5 px-3">TrxID</th>
                      <th className="py-2.5 px-3 text-center">Items</th>
                      <th className="py-2.5 px-3 text-right">Total Paid</th>
                      <th className="py-2.5 pl-3">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {payouts.map((p) => (
                      <tr key={p.id} className="hover:bg-stone-50/80">
                        <td className="py-3 pr-3 whitespace-nowrap text-stone-600 font-medium">
                          {formatDateTimeShort(p.paidAt)}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-stone-900">{p.sourceName}</p>
                          <p className="text-[11px] text-stone-500">{p.sourceDistrict}</p>
                        </td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-200 text-[10px] font-extrabold uppercase mr-1.5">
                            {p.channel}
                          </span>
                          <span className="font-mono font-bold text-stone-800">
                            {p.accountNumber}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-mono font-black text-[#0F3D2E] bg-stone-100 px-2 py-0.5 rounded">
                              {p.transactionRef}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(p.transactionRef, p.id)}
                              className="p-1 rounded bg-stone-100 hover:bg-stone-200 text-stone-600 cursor-pointer"
                              title="Copy TrxID"
                            >
                              {copiedKey === p.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-stone-700">
                          {p.itemCount}
                        </td>
                        <td className="py-3 px-3 text-right font-black text-[#0F3D2E] whitespace-nowrap">
                          ৳{Number(p.totalAmount || 0).toLocaleString()}
                        </td>
                        <td className="py-3 pl-3 text-stone-600 max-w-[200px] truncate">
                          {p.note || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
