"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Printer,
  RefreshCw,
  Scale,
  Search,
  Sprout,
  X,
  XCircle,
} from "lucide-react";
import { prepareSafeUploadImage } from "@/lib/marketplace/imagePrep";
import type { AdminCollectionItem, CollectionStatus } from "@/lib/marketplace/types";
import {
  adminFetchQcPhotoUrl,
  adminGetCollectionList,
  adminUpdateItemCollection,
  adminUploadQcPhoto,
} from "@/services/sourceApi";

interface CollectionListPanelProps {
  onShowToast: (msg: string) => void;
  onUpdated?: () => void;
}

function collectionBadge(status: CollectionStatus) {
  switch (status) {
    case "collected":
      return {
        label: "Collected & QC Passed",
        cls: "bg-emerald-100 text-emerald-900 border-emerald-200",
        Icon: CheckCircle2,
      };
    case "qc_rejected":
      return {
        label: "QC Rejected (৳0)",
        cls: "bg-rose-100 text-rose-900 border-rose-200",
        Icon: XCircle,
      };
    case "source_failed":
      return {
        label: "Source Failed (Strike)",
        cls: "bg-red-100 text-red-900 border-red-200",
        Icon: AlertTriangle,
      };
    default:
      return {
        label: "Pending Pickup",
        cls: "bg-amber-100 text-amber-900 border-amber-200",
        Icon: Clock,
      };
  }
}

export default function CollectionListPanel({
  onShowToast,
  onUpdated,
}: CollectionListPanelProps) {
  const [items, setItems] = useState<AdminCollectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("pending_collection");
  const [districtFilter, setDistrictFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  // Per-item operational inputs
  const [weights, setWeights] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pendingPhotos, setPendingPhotos] = useState<Record<string, string>>({});
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // 60s Private QC Photo Lightbox
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [loadingViewerId, setLoadingViewerId] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminGetCollectionList();
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setItems(res.data.result.items || []);
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const districts = useMemo(
    () => [...new Set(items.map((i) => i.source.district).filter(Boolean))].sort(),
    [items]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let collected = 0;
    let rejected = 0;
    let failed = 0;
    for (const i of items) {
      if (i.collectionStatus === "pending_collection") pending += 1;
      else if (i.collectionStatus === "collected") collected += 1;
      else if (i.collectionStatus === "qc_rejected") rejected += 1;
      else if (i.collectionStatus === "source_failed") failed += 1;
    }
    return { total: items.length, pending, collected, rejected, failed };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (statusFilter !== "all" && i.collectionStatus !== statusFilter) return false;
      if (districtFilter !== "all" && i.source.district !== districtFilter) return false;
      if (!q) return true;
      return [
        i.orderCode,
        i.productTitle,
        i.source.fullName,
        i.source.businessName,
        i.source.district,
        i.source.upazila,
        i.source.unionName,
        i.source.mobile,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [items, statusFilter, districtFilter, search]);

  // Hierarchical grouping: District -> Upazila -> Union -> Source -> Items
  const grouped = useMemo(() => {
    const map = new Map<
      string,
      {
        district: string;
        upazila: string;
        unionName: string;
        source: AdminCollectionItem["source"];
        items: AdminCollectionItem[];
      }
    >();
    for (const item of filtered) {
      const key = `${item.source.district}||${item.source.upazila}||${item.source.unionName}||${item.source.id}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(key, {
          district: item.source.district,
          upazila: item.source.upazila,
          unionName: item.source.unionName,
          source: item.source,
          items: [item],
        });
      }
    }
    return [...map.values()].sort((a, b) =>
      `${a.district}|${a.upazila}|${a.unionName}|${a.source.fullName}`.localeCompare(
        `${b.district}|${b.upazila}|${b.unionName}|${b.source.fullName}`
      )
    );
  }, [filtered]);

  const handleUploadQcPhoto = async (item: AdminCollectionItem, file: File | undefined) => {
    if (!file) return;
    setUploadingId(item.id);
    try {
      const prepared = await prepareSafeUploadImage(file, {
        maxBytes: 5 * 1024 * 1024,
        maxDimension: 1600,
      });
      const up = await adminUploadQcPhoto(item.orderId, prepared.blob, prepared.contentType);
      if (!up.ok) {
        onShowToast(`QC photo upload failed: ${up.error}`);
        return;
      }
      setPendingPhotos((prev) => ({ ...prev, [item.id]: up.data.path }));
      onShowToast("QC photo uploaded securely — click Mark Collected or QC Reject to save.");
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : "Could not prepare QC photo");
    } finally {
      setUploadingId(null);
    }
  };

  const handleViewQcPhoto = async (itemId: string) => {
    setLoadingViewerId(itemId);
    const res = await adminFetchQcPhotoUrl(itemId);
    setLoadingViewerId(null);
    if (!res.ok) {
      onShowToast(`Could not load QC photo: ${res.error}`);
      return;
    }
    setViewerUrl(res.data.url);
  };

  const handleAction = async (
    item: AdminCollectionItem,
    nextStatus: Exclude<CollectionStatus, "not_applicable">
  ) => {
    const qcNote = (notes[item.id] ?? item.qcNote ?? "").trim();
    const rawWeight = weights[item.id] ?? (item.actualWeightGrams ? String(item.actualWeightGrams) : "");
    const actualWeightGrams = rawWeight.trim() ? Number.parseInt(rawWeight.trim(), 10) : undefined;

    if (actualWeightGrams !== undefined && (Number.isNaN(actualWeightGrams) || actualWeightGrams <= 0)) {
      onShowToast("Measured weight must be a positive number in grams.");
      return;
    }
    if ((nextStatus === "qc_rejected" || nextStatus === "source_failed") && qcNote.length < 3) {
      onShowToast("Please enter a brief QC or failure reason (min 3 characters).");
      return;
    }
    if (nextStatus === "source_failed") {
      const ok = window.confirm(
        `Mark "${item.productTitle}" from ${item.source.fullName} as SOURCE FAILED?\nThis voids the source's payout and increments their failed fulfillment strike counter.`
      );
      if (!ok) return;
    }

    setBusyId(item.id);
    const res = await adminUpdateItemCollection({
      orderItemId: item.id,
      collectionStatus: nextStatus,
      actualWeightGrams,
      qcNote,
      qcPhotoPath: pendingPhotos[item.id] ?? null,
    });
    setBusyId(null);

    if (!res.ok) {
      onShowToast(`Collection update failed: ${res.error}`);
      return;
    }

    setPendingPhotos((prev) => {
      const copy = { ...prev };
      delete copy[item.id];
      return copy;
    });
    onShowToast(`Updated ${item.orderCode} (${item.productTitle}) to ${nextStatus.replace(/_/g, " ")}.`);
    await loadList();
    onUpdated?.();
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 no-print">
        {[
          { key: "pending_collection", label: "Pending Pickup", val: counts.pending, cls: "bg-amber-50 border-amber-200 text-amber-900" },
          { key: "collected", label: "Collected & QC Passed", val: counts.collected, cls: "bg-emerald-50 border-emerald-200 text-emerald-900" },
          { key: "qc_rejected", label: "QC Rejected", val: counts.rejected, cls: "bg-rose-50 border-rose-200 text-rose-900" },
          { key: "source_failed", label: "Source Failed", val: counts.failed, cls: "bg-red-50 border-red-200 text-red-900" },
        ].map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setStatusFilter(card.key)}
            className={`text-left rounded-3xl border p-4 transition cursor-pointer ${card.cls} ${
              statusFilter === card.key ? "ring-2 ring-[#0F3D2E]" : ""
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-wider opacity-80">
              {card.label}
            </span>
            <p className="text-2xl font-black mt-1">{card.val}</p>
          </button>
        ))}
      </div>

      {/* Controls Bar */}
      <div className="bg-white rounded-3xl border border-stone-200/90 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "pending_collection", label: `Pending (${counts.pending})` },
                { key: "collected", label: `Collected (${counts.collected})` },
                { key: "qc_rejected", label: `QC Rejected (${counts.rejected})` },
                { key: "source_failed", label: `Failed (${counts.failed})` },
                { key: "all", label: `All (${counts.total})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setStatusFilter(pill.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                  statusFilter === pill.key
                    ? "bg-[#0F3D2E] text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs font-bold"
            >
              <option value="all">All Districts ({districts.length})</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search farmer, union, order..."
                className="pl-8 pr-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs w-52"
              />
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Trip Manifest</span>
            </button>

            <button
              type="button"
              onClick={() => void loadList()}
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
            <span>Loading area-grouped collection list...</span>
          </div>
        ) : grouped.length === 0 ? (
          <div className="py-12 text-center space-y-2 text-stone-500">
            <Sprout className="w-10 h-10 mx-auto text-stone-300" />
            <p className="text-sm font-bold text-stone-700">
              No source collection items match this filter
            </p>
            <p className="text-xs">
              Active village source order items appear here automatically grouped by District →
              Upazila → Union → Farmer.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {grouped.map((group) => {
              const digits = group.source.mobile.replace(/\D/g, "");
              const waHref = `https://wa.me/${digits.startsWith("88") ? digits : `88${digits}`}`;

              return (
                <div
                  key={`${group.district}-${group.upazila}-${group.unionName}-${group.source.id}`}
                  className="rounded-2xl border border-stone-200 overflow-hidden"
                >
                  {/* Area & Farmer Header */}
                  <div className="bg-emerald-50/70 border-b border-emerald-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900">
                        <MapPin className="w-3.5 h-3.5 text-[#C83E2B]" />
                        <span>{group.district}</span>
                        <span>&rarr;</span>
                        <span>{group.upazila}</span>
                        <span>&rarr;</span>
                        <span>{group.unionName}</span>
                      </div>
                      <h4 className="text-sm font-extrabold text-stone-900">
                        {group.source.fullName}
                        {group.source.businessName ? ` (${group.source.businessName})` : ""}
                        <span className="font-normal text-stone-500 text-xs">
                          {" "}
                          &bull; Village: {group.source.village} &bull; {group.items.length} item
                          {group.items.length === 1 ? "" : "s"}
                        </span>
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 no-print">
                      <a
                        href={`tel:${group.source.mobile}`}
                        className="px-3 py-1.5 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{group.source.mobile}</span>
                      </a>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  </div>

                  {/* Items under this Source */}
                  <div className="divide-y divide-stone-100 bg-white">
                    {group.items.map((item) => {
                      const badge = collectionBadge(item.collectionStatus);
                      const BadgeIcon = badge.Icon;
                      const stagedPhoto = pendingPhotos[item.id];

                      return (
                        <div key={item.id} className="p-4 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1">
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
                                  Order: {item.orderStatus.replace(/_/g, " ")}
                                </span>
                              </div>
                              <p className="text-sm font-extrabold text-stone-900">
                                {item.productTitle} ({item.variantLabel}) &times; {item.quantity}
                              </p>
                              {item.sourceLineTotal !== undefined &&
                                item.sellingLineTotal !== undefined && (
                                  <p className="text-[11px] font-semibold text-emerald-900">
                                    Source Payable: ৳{item.sourceLineTotal.toLocaleString()} &bull;
                                    Selling: ৳{item.sellingLineTotal.toLocaleString()}
                                  </p>
                                )}
                            </div>

                            {item.hasQcPhoto && (
                              <button
                                type="button"
                                disabled={loadingViewerId === item.id}
                                onClick={() => void handleViewQcPhoto(item.id)}
                                className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer no-print"
                              >
                                {loadingViewerId === item.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                                <span>View QC Photo (60s)</span>
                              </button>
                            )}
                          </div>

                          {/* Pickup Measurement, QC Photo Upload & Actions */}
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100 no-print">
                            <div className="relative w-32">
                              <Scale className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                              <input
                                type="number"
                                min={1}
                                value={
                                  weights[item.id] ??
                                  (item.actualWeightGrams ? String(item.actualWeightGrams) : "")
                                }
                                onChange={(e) =>
                                  setWeights((prev) => ({ ...prev, [item.id]: e.target.value }))
                                }
                                placeholder="Weight (g)"
                                className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-stone-50 border border-stone-200 text-[11px] font-mono"
                              />
                            </div>

                            <input
                              type="text"
                              value={notes[item.id] ?? item.qcNote ?? ""}
                              onChange={(e) =>
                                setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                              placeholder="QC / pickup inspection note..."
                              className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-stone-50 border border-stone-200 text-[11px]"
                            />

                            <label className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                disabled={uploadingId === item.id}
                                onChange={(e) => {
                                  void handleUploadQcPhoto(item, e.target.files?.[0]);
                                  e.target.value = "";
                                }}
                              />
                              {uploadingId === item.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Camera className="w-3 h-3 text-[#0F3D2E]" />
                              )}
                              <span>{stagedPhoto ? "QC Photo Ready" : "QC Photo"}</span>
                            </label>

                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handleAction(item, "collected")}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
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
                              disabled={busyId === item.id}
                              onClick={() => void handleAction(item, "qc_rejected")}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 disabled:opacity-45 text-amber-950 border border-amber-300 text-[11px] font-bold cursor-pointer"
                            >
                              QC Reject
                            </button>

                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handleAction(item, "source_failed")}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-45 text-rose-800 border border-rose-200 text-[11px] font-bold cursor-pointer"
                            >
                              Source Failed
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 60s Private QC Photo Lightbox */}
      {viewerUrl && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/85 flex items-center justify-center p-4 no-print"
          onClick={() => setViewerUrl(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-2xl w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-stone-800">
                Private Pickup QC Photo (60s signed link)
              </span>
              <button
                type="button"
                onClick={() => setViewerUrl(null)}
                className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={viewerUrl}
              alt="QC Proof"
              className="w-full max-h-[70vh] object-contain rounded-2xl bg-stone-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}
