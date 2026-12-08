"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { ModeratorPreReviewProduct } from "@/lib/marketplace/types";
import {
  adminListPreReviewProducts,
  adminPreReviewProduct,
} from "@/services/sourceApi";

interface ModeratorPreReviewPanelProps {
  onShowToast: (msg: string) => void;
}

export default function ModeratorPreReviewPanel({
  onShowToast,
}: ModeratorPreReviewPanelProps) {
  const [products, setProducts] = useState<ModeratorPreReviewProduct[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending_review" | "content_approved" | "revision_requested" | "published"
  >("pending_review");
  const [counts, setCounts] = useState({
    total: 0,
    pendingReview: 0,
    contentApproved: 0,
    revisionRequested: 0,
    published: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminListPreReviewProducts(statusFilter);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setProducts(res.data.result.products || []);
    setCounts(res.data.result.counts);
  }, [statusFilter]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleReview = async (
    product: ModeratorPreReviewProduct,
    reviewAction: "approve_content" | "request_revision"
  ) => {
    const note = (notes[product.id] ?? "").trim();
    if (reviewAction === "request_revision" && note.length < 3) {
      onShowToast("Please write a clear revision note (min 3 characters) for the source.");
      return;
    }
    setBusyId(product.id);
    const res = await adminPreReviewProduct({
      productId: product.id,
      reviewAction,
      note,
    });
    setBusyId(null);
    if (!res.ok) {
      onShowToast(`Pre-review failed: ${res.error}`);
      return;
    }
    onShowToast(
      reviewAction === "approve_content"
        ? `Content approved for "${product.title}" — forwarded to Owner for pricing & publishing.`
        : `Revision requested for "${product.title}".`
    );
    await loadQueue();
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-indigo-50 border border-indigo-200 px-4 py-3 text-xs text-indigo-950 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
        <span>
          <strong>Moderator Content Pre-Review Scope:</strong> Verify photos, titles, descriptions,
          production origin, and pack weights. Pricing and final publishing are exclusively handled
          by Owner Admin.
        </span>
      </div>

      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "pending_review", label: `Pending Review (${counts.pendingReview})` },
                { key: "content_approved", label: `Sent to Owner (${counts.contentApproved})` },
                { key: "revision_requested", label: `Revision (${counts.revisionRequested})` },
                { key: "all", label: `All (${counts.total})` },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                  statusFilter === f.key
                    ? "bg-[#0F3D2E] text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadQueue()}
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
            <span>Loading pre-review queue...</span>
          </div>
        ) : products.length === 0 ? (
          <div className="py-12 text-center space-y-2 text-stone-500">
            <Package className="w-10 h-10 mx-auto text-stone-300" />
            <p className="text-sm font-bold text-stone-700">No products waiting in this filter</p>
          </div>
        ) : (
          <div className="space-y-4">
            {products.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl border border-stone-200 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start gap-4">
                  <img
                    src={p.primaryImage}
                    alt={p.title}
                    className="w-20 h-20 rounded-2xl object-cover border border-stone-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-200 uppercase">
                        {p.approvalStatus.replace(/_/g, " ")}
                      </span>
                      <span className="text-[11px] font-bold text-[#058E63]">{p.categoryName}</span>
                    </div>
                    <h4 className="text-sm font-extrabold text-stone-900">
                      {p.title} {p.titleBn ? `(${p.titleBn})` : ""}
                    </h4>
                    <p className="text-xs text-stone-600">{p.description || p.shortDescription}</p>
                    {p.source && (
                      <p className="text-[11px] text-stone-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#C83E2B]" />
                        <span>
                          {p.source.fullName} &bull; {p.source.upazila}, {p.source.district}
                        </span>
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {p.variants.map((v) => (
                        <span
                          key={v.id}
                          className="px-2.5 py-0.5 rounded-lg bg-stone-100 border border-stone-200 text-[11px] font-bold text-stone-700"
                        >
                          {v.label} ({v.weightGrams}g) &bull; Stock: {v.stockQty}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {p.approvalStatus !== "published" && (
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-stone-100">
                    <input
                      type="text"
                      value={notes[p.id] ?? p.adminReviewNote ?? ""}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      placeholder="Content quality note (required for Request Revision)..."
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyId === p.id || p.approvalStatus === "content_approved"}
                      onClick={() => void handleReview(p, "approve_content")}
                      className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-45 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {busyId === p.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Approve Content (Send to Owner)</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => void handleReview(p, "request_revision")}
                      className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-45 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Request Revision</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
