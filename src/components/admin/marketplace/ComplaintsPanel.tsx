"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Loader2,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import type {
  AdminComplaintCounts,
  AdminComplaintRecord,
  ComplaintLiabilityParty,
  ComplaintStatus,
} from "@/lib/marketplace/types";
import {
  adminFetchComplaintPhotoUrl,
  adminListComplaints,
  adminResolveComplaint,
} from "@/services/sourceApi";

interface ComplaintsPanelProps {
  onShowToast: (msg: string) => void;
}

const EMPTY_COUNTS: AdminComplaintCounts = {
  total: 0,
  open: 0,
  underReview: 0,
  resolved: 0,
  dismissed: 0,
};

function statusBadge(status: ComplaintStatus) {
  switch (status) {
    case "open":
      return { label: "Open — Needs Review", cls: "bg-amber-100 text-amber-900 border-amber-300" };
    case "under_review":
      return { label: "Under Review", cls: "bg-sky-100 text-sky-900 border-sky-300" };
    case "resolved_refund":
      return { label: "Resolved — Full Refund", cls: "bg-emerald-100 text-emerald-900 border-emerald-300" };
    case "resolved_partial":
      return { label: "Resolved — Partial Comp", cls: "bg-teal-100 text-teal-900 border-teal-300" };
    case "dismissed":
      return { label: "Dismissed", cls: "bg-stone-200 text-stone-700 border-stone-300" };
  }
}

export default function ComplaintsPanel({ onShowToast }: ComplaintsPanelProps) {
  const [counts, setCounts] = useState<AdminComplaintCounts>(EMPTY_COUNTS);
  const [complaints, setComplaints] = useState<AdminComplaintRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<ComplaintStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active resolution editor state
  const [activeId, setActiveId] = useState<string | null>(null);
  const [resStatus, setResStatus] = useState<Exclude<ComplaintStatus, "open">>("under_review");
  const [compAmount, setCompAmount] = useState("0");
  const [liability, setLiability] = useState<ComplaintLiabilityParty>("sadhyer_bazar");
  const [payoutAction, setPayoutAction] = useState<"none" | "place_hold" | "release_hold">("none");
  const [adminNote, setAdminNote] = useState("");
  const [saving, setSaving] = useState(false);

  // 60s signed evidence photo viewer
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [loadingPhotoId, setLoadingPhotoId] = useState<string | null>(null);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminListComplaints(statusFilter);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setCounts(res.data.result.counts || EMPTY_COUNTS);
    setComplaints(res.data.result.complaints || []);
  }, [statusFilter]);

  useEffect(() => {
    void loadComplaints();
  }, [loadComplaints]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return complaints;
    return complaints.filter((c) =>
      [
        c.orderCode,
        c.customerName,
        c.customerPhone,
        c.productTitle,
        c.reason,
        c.source?.fullName || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [complaints, search]);

  const openEditor = (c: AdminComplaintRecord) => {
    if (activeId === c.id) {
      setActiveId(null);
      return;
    }
    setActiveId(c.id);
    setResStatus(c.status === "open" ? "resolved_partial" : c.status);
    setCompAmount(String(c.compensationAmount || 0));
    setLiability(c.liabilityParty || "sadhyer_bazar");
    setPayoutAction("none");
    setAdminNote(c.adminNote || "");
  };

  const handleViewEvidence = async (complaintId: string) => {
    setLoadingPhotoId(complaintId);
    const res = await adminFetchComplaintPhotoUrl(complaintId);
    setLoadingPhotoId(null);
    if (!res.ok) {
      onShowToast(`Could not load evidence photo: ${res.error}`);
      return;
    }
    setPhotoUrl(res.data.url);
  };

  const handleSaveResolution = async (c: AdminComplaintRecord) => {
    const numericComp = Number(compAmount || 0);
    if (Number.isNaN(numericComp) || numericComp < 0) {
      onShowToast("Compensation amount must be 0 or greater.");
      return;
    }
    setSaving(true);
    const res = await adminResolveComplaint({
      complaintId: c.id,
      status: resStatus,
      compensationAmount:
        resStatus === "resolved_refund" || resStatus === "resolved_partial" ? numericComp : 0,
      liabilityParty:
        resStatus === "resolved_refund" || resStatus === "resolved_partial" ? liability : null,
      adminNote: adminNote.trim(),
      payoutAction,
    });
    setSaving(false);

    if (!res.ok) {
      onShowToast(`Could not resolve complaint: ${res.error}`);
      return;
    }

    onShowToast(
      `Complaint on ${c.orderCode} updated to ${resStatus.replace(/_/g, " ")}${
        payoutAction !== "none" ? ` (payout: ${payoutAction.replace(/_/g, " ")})` : ""
      }.`
    );
    setActiveId(null);
    await loadComplaints();
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-3xl border border-amber-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-amber-700">Open Complaints</span>
          <p className="text-2xl font-black text-amber-900 mt-1">{counts.open}</p>
        </div>
        <div className="bg-white rounded-3xl border border-sky-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-sky-700">Under Review</span>
          <p className="text-2xl font-black text-sky-900 mt-1">{counts.underReview}</p>
        </div>
        <div className="bg-white rounded-3xl border border-emerald-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-emerald-700">Resolved (Refund/Comp)</span>
          <p className="text-2xl font-black text-[#0F3D2E] mt-1">{counts.resolved}</p>
        </div>
        <div className="bg-white rounded-3xl border border-stone-200 p-4 shadow-2xs">
          <span className="text-[11px] font-extrabold uppercase text-stone-500">Dismissed</span>
          <p className="text-2xl font-black text-stone-800 mt-1">{counts.dismissed}</p>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 sm:p-6 space-y-5">
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>Owner Policy:</strong> Customer complaints create a review task here and{" "}
            <strong>never auto-hold</strong> a farmer&apos;s payout. Inspect evidence first, then
            optionally place a manual payout hold or attribute liability below.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: "All" },
                { key: "open", label: "Open" },
                { key: "under_review", label: "Under Review" },
                { key: "resolved_refund", label: "Full Refund" },
                { key: "resolved_partial", label: "Partial Comp" },
                { key: "dismissed", label: "Dismissed" },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer ${
                  statusFilter === f.key
                    ? "bg-[#0F3D2E] text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order, customer, source..."
                className="pl-8 pr-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs w-56"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadComplaints()}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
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
            <span>Loading customer quality complaints...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2 text-stone-500">
            <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-300" />
            <p className="text-sm font-bold text-stone-700">No complaints in this view</p>
            <p className="text-xs">
              Customer post-delivery quality reports submitted on Track Order appear here for Owner review.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((c) => {
              const st = statusBadge(c.status);
              const isOpen = activeId === c.id;

              return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-[#0F3D2E] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                          {c.orderCode}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${st.cls}`}
                        >
                          {st.label}
                        </span>
                        {c.payoutStatus && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                              c.payoutStatus === "dispute_hold"
                                ? "bg-rose-100 text-rose-900 border-rose-300"
                                : "bg-stone-100 text-stone-700 border-stone-200"
                            }`}
                          >
                            Payout: {c.payoutStatus.replace(/_/g, " ")} (৳
                            {Number(c.payoutAmount || 0).toLocaleString()})
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-extrabold text-stone-900">
                        {c.productTitle} ({c.variantLabel}) &times; {c.quantity} &mdash;{" "}
                        <span className="text-rose-700">{c.reason}</span>
                      </h4>
                      {c.description && (
                        <p className="text-xs text-stone-600">{c.description}</p>
                      )}
                      <p className="text-[11px] text-stone-500">
                        Customer: <strong className="text-stone-800">{c.customerName}</strong> (
                        <span className="font-mono">{c.customerPhone}</span>)
                        {c.source && (
                          <>
                            {" "}
                            &bull; Source:{" "}
                            <strong className="text-stone-800">{c.source.fullName}</strong> (
                            {c.source.district})
                          </>
                        )}
                      </p>
                      {c.compensationAmount > 0 && (
                        <p className="text-xs font-extrabold text-emerald-800">
                          Compensation: ৳{c.compensationAmount.toLocaleString()} &bull; Liability:{" "}
                          {(c.liabilityParty || "sadhyer_bazar").replace(/_/g, " ")}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={`tel:${c.customerPhone}`}
                        className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Phone className="w-3 h-3" /> Call Customer
                      </a>
                      <a
                        href={`https://wa.me/88${c.customerPhone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3 h-3" /> WhatsApp
                      </a>
                      {c.hasPhoto && (
                        <button
                          type="button"
                          disabled={loadingPhotoId === c.id}
                          onClick={() => void handleViewEvidence(c.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {loadingPhotoId === c.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                          <span>Evidence Photo (60s)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditor(c)}
                        className="px-3 py-1.5 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] text-white text-[11px] font-extrabold cursor-pointer"
                      >
                        {isOpen ? "Close" : "Review & Resolve"}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="rounded-2xl bg-stone-50 border border-stone-200 p-4 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                        <div>
                          <label className="block font-extrabold text-stone-700 mb-1">
                            Resolution Status
                          </label>
                          <select
                            value={resStatus}
                            onChange={(e) =>
                              setResStatus(e.target.value as Exclude<ComplaintStatus, "open">)
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 font-bold"
                          >
                            <option value="under_review">Under Review</option>
                            <option value="resolved_refund">Resolved — Full Refund</option>
                            <option value="resolved_partial">Resolved — Partial Compensation</option>
                            <option value="dismissed">Dismissed</option>
                          </select>
                        </div>

                        <div>
                          <label className="block font-extrabold text-stone-700 mb-1">
                            Compensation (৳)
                          </label>
                          <input
                            type="number"
                            min={0}
                            disabled={resStatus === "under_review" || resStatus === "dismissed"}
                            value={compAmount}
                            onChange={(e) => setCompAmount(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 font-mono font-bold disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label className="block font-extrabold text-stone-700 mb-1">
                            Liability Party
                          </label>
                          <select
                            disabled={resStatus === "under_review" || resStatus === "dismissed"}
                            value={liability}
                            onChange={(e) => setLiability(e.target.value as ComplaintLiabilityParty)}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 font-bold disabled:opacity-50"
                          >
                            <option value="sadhyer_bazar">Sadhyer Bazar</option>
                            <option value="source">Village Source</option>
                            <option value="shared">Shared (50/50)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block font-extrabold text-stone-700 mb-1">
                            Manual Payout Hold Action
                          </label>
                          <select
                            disabled={!c.payoutItemId}
                            value={payoutAction}
                            onChange={(e) =>
                              setPayoutAction(
                                e.target.value as "none" | "place_hold" | "release_hold"
                              )
                            }
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 font-bold disabled:opacity-50"
                          >
                            <option value="none">No Payout Change</option>
                            {c.payoutStatus !== "dispute_hold" &&
                              c.payoutStatus !== "paid_to_source" &&
                              c.payoutStatus !== "voided" && (
                                <option value="place_hold">Place Dispute Hold</option>
                              )}
                            {c.payoutStatus === "dispute_hold" && (
                              <option value="release_hold">Release Dispute Hold</option>
                            )}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Owner Resolution Note
                        </label>
                        <input
                          type="text"
                          value={adminNote}
                          onChange={(e) => setAdminNote(e.target.value)}
                          placeholder="Internal decision notes & customer/source follow-up..."
                          className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs"
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveId(null)}
                          className="px-3.5 py-2 rounded-xl bg-white border border-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSaveResolution(c)}
                          className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {saving ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                          )}
                          <span>Save Owner Decision</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 60s Evidence Photo Lightbox */}
      {photoUrl && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/85 flex items-center justify-center p-4"
          onClick={() => setPhotoUrl(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-stone-800">
                Customer Complaint Evidence Photo (60s audited signed link)
              </span>
              <button
                type="button"
                onClick={() => setPhotoUrl(null)}
                className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={photoUrl}
              alt="Complaint Evidence"
              className="w-full max-h-[70vh] object-contain rounded-2xl bg-stone-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}
