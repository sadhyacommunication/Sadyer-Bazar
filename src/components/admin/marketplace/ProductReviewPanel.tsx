"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import type {
  AdminSourceProductCounts,
  AdminSourceProductItem,
  CategoryMarketplaceFlag,
  MarketplaceSettingsData,
  ProductApprovalStatus,
} from "@/lib/marketplace/types";
import {
  adminGetMarketplaceSettings,
  adminListSourceProducts,
  adminReviewSourceProduct,
  adminToggleSourcePreorder,
} from "@/services/sourceApi";

interface ProductReviewPanelProps {
  onShowToast?: (msg: string) => void;
  onCatalogChanged?: () => void;
}

const EMPTY_COUNTS: AdminSourceProductCounts = {
  total: 0,
  pendingReview: 0,
  contentApproved: 0,
  published: 0,
  revisionRequested: 0,
  rejected: 0,
  hidden: 0,
};

function approvalBadge(status: ProductApprovalStatus): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "pending_review":
      return {
        label: "Pending Review",
        cls: "bg-amber-100 text-amber-900 border-amber-300",
      };
    case "content_approved":
      return {
        label: "Content Approved (Ready to Price)",
        cls: "bg-indigo-100 text-indigo-900 border-indigo-300",
      };
    case "published":
      return {
        label: "Published Live",
        cls: "bg-emerald-100 text-emerald-900 border-emerald-300",
      };
    case "revision_requested":
      return {
        label: "Revision Requested",
        cls: "bg-sky-100 text-sky-900 border-sky-300",
      };
    case "rejected":
      return {
        label: "Rejected",
        cls: "bg-rose-100 text-rose-900 border-rose-300",
      };
    case "hidden":
      return {
        label: "Hidden",
        cls: "bg-stone-200 text-stone-800 border-stone-300",
      };
    default:
      return {
        label: "Out of Stock",
        cls: "bg-stone-100 text-stone-700 border-stone-200",
      };
  }
}

function roundToNearest5(val: number): number {
  return Math.max(1, Math.round(val / 5) * 5);
}

export default function ProductReviewPanel({
  onShowToast,
  onCatalogChanged,
}: ProductReviewPanelProps) {
  const [items, setItems] = useState<AdminSourceProductItem[]>([]);
  const [counts, setCounts] = useState<AdminSourceProductCounts>(EMPTY_COUNTS);
  const [statusFilter, setStatusFilter] = useState<
    ProductApprovalStatus | "all"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activePhoto, setActivePhoto] = useState<string>("");

  // Owner pricing & review form state
  const [variantPrices, setVariantPrices] = useState<Record<string, string>>(
    {}
  );
  const [reviewNote, setReviewNote] = useState("");
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [preorderAdvInput, setPreorderAdvInput] = useState("");
  const [preorderBusy, setPreorderBusy] = useState(false);
  const [categoryRules, setCategoryRules] = useState<CategoryMarketplaceFlag[]>([]);
  const [mpSettings, setMpSettings] = useState<MarketplaceSettingsData | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await adminGetMarketplaceSettings();
      if (res.ok) {
        setCategoryRules(res.data.result.categories || []);
        setMpSettings(res.data.result.settings || null);
      }
    })();
  }, []);

  const notify = useCallback(
    (msg: string) => {
      if (onShowToast) onShowToast(msg);
    },
    [onShowToast]
  );

  const loadProducts = useCallback(
    async (filter: ProductApprovalStatus | "all" = statusFilter) => {
      setLoading(true);
      setError(null);
      const res = await adminListSourceProducts(filter);
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const list = res.data.result.products || [];
      setItems(list);
      setCounts(res.data.result.counts || EMPTY_COUNTS);
      setSelectedId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    },
    [statusFilter]
  );

  useEffect(() => {
    void loadProducts(statusFilter);
  }, [loadProducts, statusFilter]);

  const selectedProduct = useMemo(
    () => items.find((p) => p.id === selectedId) || null,
    [items, selectedId]
  );

  const activeCategoryRule = useMemo(
    () =>
      selectedProduct
        ? categoryRules.find((c) => c.id === selectedProduct.categoryId) ?? null
        : null,
    [selectedProduct, categoryRules]
  );

  const unitOverheadEstimate =
    Number(mpSettings?.defaultCollectionCost ?? 0) +
    Number(mpSettings?.defaultPackagingCost ?? 0);

  const computeSuggestedPrice = useCallback(
    (sourcePrice: number) => {
      const ruleType = activeCategoryRule?.defaultMarginType ?? "percent";
      const ruleVal = Number(activeCategoryRule?.defaultMarginValue ?? 20);
      if (ruleType === "flat") {
        return roundToNearest5(sourcePrice + ruleVal);
      }
      return roundToNearest5(sourcePrice * (1 + ruleVal / 100));
    },
    [activeCategoryRule]
  );

  // Sync pricing inputs whenever selected product changes
  useEffect(() => {
    if (!selectedProduct) {
      setVariantPrices({});
      setReviewNote("");
      setActivePhoto("");
      return;
    }
    setActivePhoto(selectedProduct.primaryImage || "");
    setReviewNote(selectedProduct.adminReviewNote || "");
    setPreorderAdvInput(
      selectedProduct.sourcePreorderAdvancePercent != null
        ? String(selectedProduct.sourcePreorderAdvancePercent)
        : ""
    );
    const nextPrices: Record<string, string> = {};
    for (const v of selectedProduct.variants || []) {
      const initial =
        v.sellingPrice > 0
          ? v.sellingPrice
          : computeSuggestedPrice(v.sourcePrice || selectedProduct.sourcePrice);
      nextPrices[v.id] = String(initial);
    }
    setVariantPrices(nextPrices);
  }, [selectedProduct, computeSuggestedPrice]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((p) =>
      [
        p.title,
        p.titleBn,
        p.categoryName,
        p.source?.fullName || "",
        p.source?.businessName || "",
        p.source?.district || "",
        p.slug,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [items, searchQuery]);

  const applyMarkupPreset = (percent: number) => {
    if (!selectedProduct) return;
    const next: Record<string, string> = {};
    for (const v of selectedProduct.variants || []) {
      const sp = v.sourcePrice || selectedProduct.sourcePrice || 0;
      next[v.id] = String(roundToNearest5(sp * (1 + percent / 100)));
    }
    setVariantPrices(next);
  };

  const handleAction = async (
    reviewAction: "publish" | "request_revision" | "reject" | "hide" | "unhide"
  ) => {
    if (!selectedProduct) return;
    setError(null);

    if (
      (reviewAction === "request_revision" || reviewAction === "reject") &&
      reviewNote.trim().length < 3
    ) {
      setError(
        `Please enter a clear feedback note (at least 3 characters) before choosing "${reviewAction.replace("_", " ")}".`
      );
      return;
    }

    let numericVariantPrices: Record<string, number> | undefined;
    let primarySellingPrice: number | undefined;

    if (reviewAction === "publish") {
      if (selectedProduct.source && selectedProduct.source.status !== "approved") {
        setError(
          "Cannot publish while the linked source account is not approved."
        );
        return;
      }
      numericVariantPrices = {};
      let hasLowMargin = false;
      for (const v of selectedProduct.variants || []) {
        const val = Number(variantPrices[v.id]);
        if (!Number.isFinite(val) || val <= 0) {
          setError(`Enter a valid positive selling price for "${v.label}".`);
          return;
        }
        numericVariantPrices[v.id] = val;
        if (val <= v.sourcePrice) hasLowMargin = true;
      }
      const firstVariant = selectedProduct.variants[0];
      primarySellingPrice = firstVariant
        ? numericVariantPrices[firstVariant.id]
        : Math.max(1, Number(selectedProduct.sourcePrice) * 1.2);

      if (
        hasLowMargin &&
        !window.confirm(
          "One or more variants have a Customer Selling Price at or below the farmer's Source Price (0% or negative margin). Publish anyway?"
        )
      ) {
        return;
      }
    }

    setActionBusy(reviewAction);
    const res = await adminReviewSourceProduct({
      productId: selectedProduct.id,
      reviewAction,
      sellingPrice: primarySellingPrice,
      variantPrices: numericVariantPrices,
      note: reviewNote.trim(),
    });
    setActionBusy(null);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    const msgMap: Record<typeof reviewAction, string> = {
      publish: `Published live on storefront: ${selectedProduct.title}`,
      request_revision: `Revision requested for ${selectedProduct.title}`,
      reject: `Rejected product: ${selectedProduct.title}`,
      hide: `Hidden from storefront: ${selectedProduct.title}`,
      unhide: `Unhidden & live again: ${selectedProduct.title}`,
    };
    notify(msgMap[reviewAction]);
    await loadProducts(statusFilter);
    if (onCatalogChanged) onCatalogChanged();
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
        {[
          {
            key: "pending_review" as const,
            label: "Pending Review",
            value: counts.pendingReview,
            tone: "bg-amber-50 border-amber-200 text-amber-900",
          },
          {
            key: "content_approved" as const,
            label: "Ready to Price",
            value: counts.contentApproved ?? 0,
            tone: "bg-indigo-50 border-indigo-200 text-indigo-900",
          },
          {
            key: "published" as const,
            label: "Published Live",
            value: counts.published,
            tone: "bg-emerald-50 border-emerald-200 text-emerald-900",
          },
          {
            key: "revision_requested" as const,
            label: "Revision Requested",
            value: counts.revisionRequested,
            tone: "bg-sky-50 border-sky-200 text-sky-900",
          },
          {
            key: "hidden" as const,
            label: "Hidden / Paused",
            value: counts.hidden,
            tone: "bg-stone-100 border-stone-300 text-stone-800",
          },
          {
            key: "all" as const,
            label: "All Source Products",
            value: counts.total,
            tone: "bg-white border-stone-200 text-stone-900",
          },
        ].map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => setStatusFilter(card.key)}
            className={`p-4 rounded-2xl border text-left transition cursor-pointer ${
              card.tone
            } ${
              statusFilter === card.key
                ? "ring-2 ring-[#0F3D2E] shadow-sm"
                : "hover:opacity-90"
            }`}
          >
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-80 block">
              {card.label}
            </span>
            <span className="text-2xl font-black mt-1 block">{card.value}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 hover:bg-rose-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Split Queue & Owner Pricing Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT 5 COLS: Product Queue */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/80 overflow-hidden">
          <div className="p-4 border-b border-stone-100 space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search product, category, farmer, district..."
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadProducts(statusFilter)}
                className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
                />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  "all",
                  "pending_review",
                  "published",
                  "revision_requested",
                  "rejected",
                  "hidden",
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                    statusFilter === st
                      ? "bg-[#0F3D2E] text-white"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                  }`}
                >
                  {st === "all" ? "All" : approvalBadge(st).label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[700px] overflow-y-auto divide-y divide-stone-100">
            {loading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Loading source product submissions...</span>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-16 px-6 text-center text-xs text-stone-500 space-y-1">
                <Package className="w-8 h-8 mx-auto text-stone-300" />
                <p className="font-bold text-stone-700">
                  No source products in this view
                </p>
                <p>
                  Approved farmers can submit pilot products from their Source
                  Portal (<code>/source</code>).
                </p>
              </div>
            ) : (
              filteredItems.map((prod) => {
                const active = prod.id === selectedId;
                const badge = approvalBadge(prod.approvalStatus);
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => setSelectedId(prod.id)}
                    className={`w-full text-left p-4 flex items-start gap-3 transition cursor-pointer ${
                      active
                        ? "bg-emerald-50/75 border-l-4 border-l-[#0F3D2E]"
                        : "hover:bg-stone-50"
                    }`}
                  >
                    <img
                      src={prod.primaryImage}
                      alt={prod.title}
                      className="w-14 h-14 rounded-2xl object-cover border border-stone-200 bg-stone-50 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-extrabold text-stone-900 line-clamp-2">
                          {prod.title}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold shrink-0 ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-emerald-800 truncate">
                        {prod.categoryName} •{" "}
                        {prod.source?.fullName || "Unknown Source"} (
                        {prod.source?.district || "—"})
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-mono font-bold text-stone-700">
                          Source: ৳{prod.sourcePrice}
                        </span>
                        {prod.variants[0]?.sellingPrice > 0 && (
                          <span className="font-mono font-bold text-emerald-700">
                            Retail: ৳{prod.variants[0].sellingPrice}
                          </span>
                        )}
                        {prod.availabilityType === "coming_soon" && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                            Coming Soon
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT 7 COLS: Owner Pricing & Publishing Workbench */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200/80 p-5 sm:p-6 space-y-6">
          {!selectedProduct ? (
            <div className="py-20 text-center text-xs text-stone-500">
              Select a source product on the left to inspect quality details,
              set customer selling prices, and publish live.
            </div>
          ) : (
            <>
              {/* Product Header & Gallery */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pb-4 border-b border-stone-100">
                <div className="sm:col-span-4 space-y-2">
                  <div className="aspect-square rounded-2xl overflow-hidden border border-stone-200 bg-stone-50">
                    <img
                      src={activePhoto || selectedProduct.primaryImage}
                      alt={selectedProduct.title}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  {selectedProduct.galleryImages.length > 1 && (
                    <div className="flex gap-1.5 overflow-x-auto">
                      {selectedProduct.galleryImages.map((img, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setActivePhoto(img)}
                          className={`w-11 h-11 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer ${
                            (activePhoto || selectedProduct.primaryImage) ===
                            img
                              ? "border-[#0F3D2E]"
                              : "border-stone-200"
                          }`}
                        >
                          <img
                            src={img}
                            alt={`Gallery ${i + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sm:col-span-8 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold ${
                        approvalBadge(selectedProduct.approvalStatus).cls
                      }`}
                    >
                      {approvalBadge(selectedProduct.approvalStatus).label}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 text-[11px] font-bold">
                      {selectedProduct.categoryName}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 text-[11px] font-bold">
                      Unit: {selectedProduct.unitType}
                    </span>
                    {selectedProduct.availabilityType === "coming_soon" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-extrabold">
                        <Calendar className="w-3 h-3" />
                        Coming Soon ({selectedProduct.availableFromDate || "TBA"})
                      </span>
                    )}
                  </div>

                  <h2 className="text-lg font-extrabold text-stone-900">
                    {selectedProduct.title}
                  </h2>
                  {selectedProduct.titleBn &&
                    selectedProduct.titleBn !== selectedProduct.title && (
                      <p className="text-xs font-semibold text-stone-600">
                        Bangla: {selectedProduct.titleBn}
                      </p>
                    )}

                  {selectedProduct.shortDescription && (
                    <p className="text-xs text-stone-700">
                      {selectedProduct.shortDescription}
                    </p>
                  )}
                  {selectedProduct.description &&
                    selectedProduct.description !==
                      selectedProduct.shortDescription && (
                      <p className="text-xs text-stone-600 whitespace-pre-line bg-stone-50 p-3 rounded-xl border border-stone-200/70">
                        {selectedProduct.description}
                      </p>
                    )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                    {selectedProduct.productionAddress && (
                      <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200/70">
                        <span className="font-bold text-stone-500 block">
                          Production Location:
                        </span>
                        <span className="font-semibold text-stone-800">
                          {selectedProduct.productionAddress}
                        </span>
                      </div>
                    )}
                    {selectedProduct.qualityNotes && (
                      <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/70">
                        <span className="font-bold text-emerald-800 block">
                          Source Quality Notes:
                        </span>
                        <span className="font-semibold text-stone-800">
                          {selectedProduct.qualityNotes}
                        </span>
                      </div>
                    )}
                  </div>

                  {selectedProduct.approvalStatus === "published" &&
                    selectedProduct.isActive && (
                      <a
                        href={`/en/product/${selectedProduct.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0F3D2E] hover:underline pt-1"
                      >
                        <span>Open Live Product Page</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                </div>
              </div>

              {/* Linked Source Card */}
              {selectedProduct.source && (
                <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {selectedProduct.source.profilePhotoUrl ? (
                      <img
                        src={selectedProduct.source.profilePhotoUrl}
                        alt={selectedProduct.source.fullName}
                        className="w-11 h-11 rounded-2xl object-cover border border-stone-200"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-[#0F3D2E] font-black text-sm flex items-center justify-center">
                        {selectedProduct.source.fullName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="text-xs space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-stone-900">
                          {selectedProduct.source.fullName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            selectedProduct.source.status === "approved"
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-rose-100 text-rose-900"
                          }`}
                        >
                          {selectedProduct.source.status.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-600 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#C83E2B]" />
                        {selectedProduct.source.upazila},{" "}
                        {selectedProduct.source.district} •{" "}
                        <span className="font-mono">
                          {selectedProduct.source.mobile}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`tel:+88${selectedProduct.source.mobile}`}
                      className="px-3 py-1.5 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Phone className="w-3 h-3" />
                      Call
                    </a>
                    <a
                      href={`https://wa.me/88${selectedProduct.source.mobile}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <MessageCircle className="w-3 h-3" />
                      WhatsApp
                    </a>
                    {selectedProduct.source.status === "approved" && (
                      <a
                        href={`/en/sources/${selectedProduct.source.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        Profile <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* OWNER-ONLY PRICING & MARGIN WORKBENCH */}
              <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/60 border-2 border-emerald-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Owner-Only Pricing &amp; Margin Control (S2 / S8 Protected)
                    </span>
                    <h3 className="text-sm font-extrabold text-stone-900 mt-0.5">
                      Set Customer Selling Price per Pack
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-stone-500 font-bold inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-600" />
                      Quick Markup:
                    </span>
                    {activeCategoryRule && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedProduct) return;
                          const next: Record<string, string> = {};
                          for (const v of selectedProduct.variants || []) {
                            next[v.id] = String(
                              computeSuggestedPrice(v.sourcePrice || selectedProduct.sourcePrice)
                            );
                          }
                          setVariantPrices(next);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#0F3D2E] hover:bg-[#165b44] text-amber-300 font-extrabold cursor-pointer"
                      >
                        Category Rule (
                        {activeCategoryRule.defaultMarginType === "flat"
                          ? `+৳${activeCategoryRule.defaultMarginValue ?? 0}`
                          : `+${activeCategoryRule.defaultMarginValue ?? 20}%`}
                        )
                      </button>
                    )}
                    {[15, 20, 25, 30].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyMarkupPreset(pct)}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-extrabold cursor-pointer"
                      >
                        +{pct}%
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto bg-white rounded-2xl border border-emerald-200/80">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-[10px] uppercase tracking-wider text-stone-500 bg-stone-50/70">
                        <th className="py-2.5 px-3 font-extrabold">Pack</th>
                        <th className="py-2.5 px-3 font-extrabold">Stock</th>
                        <th className="py-2.5 px-3 font-extrabold">
                          Source Price (Private)
                        </th>
                        <th className="py-2.5 px-3 font-extrabold">
                          Customer Price (৳)
                        </th>
                        <th className="py-2.5 px-3 font-extrabold">
                          Gross Margin
                        </th>
                        <th className="py-2.5 px-3 font-extrabold">
                          Est. Net Profit
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {(selectedProduct.variants || []).map((v) => {
                        const sellVal = Number(variantPrices[v.id] || 0);
                        const profit = sellVal - v.sourcePrice;
                        const estNet = profit - unitOverheadEstimate;
                        const marginPct =
                          sellVal > 0 ? Math.round((profit / sellVal) * 100) : 0;
                        const lowMargin = sellVal <= v.sourcePrice;

                        return (
                          <tr key={v.id}>
                            <td className="py-2.5 px-3">
                              <p className="font-extrabold text-stone-900">
                                {v.label}
                              </p>
                              <p className="text-[10px] text-stone-500">
                                {v.weightGrams}g
                              </p>
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-stone-700">
                              {v.stockQty}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-extrabold text-stone-800">
                              ৳{v.sourcePrice}
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                min={1}
                                step="1"
                                value={variantPrices[v.id] ?? ""}
                                onChange={(e) =>
                                  setVariantPrices((prev) => ({
                                    ...prev,
                                    [v.id]: e.target.value,
                                  }))
                                }
                                className={`w-28 px-3 py-1.5 rounded-xl border font-mono font-extrabold text-sm ${
                                  lowMargin
                                    ? "border-rose-400 bg-rose-50 text-rose-900"
                                    : "border-emerald-400 bg-emerald-50/40 text-stone-900"
                                }`}
                              />
                            </td>
                            <td className="py-2.5 px-3 font-mono font-extrabold">
                              {lowMargin ? (
                                <span className="text-rose-600">
                                  ৳{profit} ({marginPct}%)
                                </span>
                              ) : (
                                <span className="text-emerald-700">
                                  +৳{profit} ({marginPct}%)
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold">
                              <span
                                className={
                                  estNet <= 0 ? "text-rose-600" : "text-teal-800"
                                }
                                title={`Gross margin minus ৳${unitOverheadEstimate} default collection+packaging overhead`}
                              >
                                {estNet >= 0 ? `+৳${estNet}` : `-৳${Math.abs(estNet)}`}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <p className="text-[11px] text-emerald-900/80">
                  Security guarantee: Publishing writes only your{" "}
                  <strong>Customer Selling Price</strong> to the public
                  storefront JSONB. The farmer&apos;s{" "}
                  <code>source_price</code> never reaches customers, public APIs,
                  or Moderators.
                </p>
              </div>

              {/* Decision & Review Note Box */}
              <div className="p-4 rounded-2xl bg-white border-2 border-stone-200 space-y-3.5">
                <div className="text-xs">
                  <label className="block font-extrabold text-stone-800 mb-1">
                    Review Note / Feedback to Source (Required for Request
                    Revision or Reject)
                  </label>
                  <textarea
                    rows={2}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="e.g., Please upload a brighter daytime photo of the ghee jar seal..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleAction("publish")}
                    disabled={
                      actionBusy !== null ||
                      selectedProduct.source?.status !== "approved"
                    }
                    className="px-4 py-2.5 rounded-2xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    {actionBusy === "publish" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-amber-300" />
                    )}
                    <span>
                      {selectedProduct.approvalStatus === "published"
                        ? "Update Selling Price & Keep Live"
                        : "Set Price & Publish Live"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleAction("request_revision")}
                    disabled={actionBusy !== null}
                    className="px-4 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {actionBusy === "request_revision" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" />
                    )}
                    <span>Request Revision</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleAction("reject")}
                    disabled={actionBusy !== null}
                    className="px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    {actionBusy === "reject" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    <span>Reject</span>
                  </button>

                  {selectedProduct.approvalStatus === "published" && (
                    <button
                      type="button"
                      onClick={() => void handleAction("hide")}
                      disabled={actionBusy !== null}
                      className="ml-auto px-3.5 py-2.5 rounded-2xl bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {actionBusy === "hide" ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <EyeOff className="w-4 h-4" />
                      )}
                      <span>Hide</span>
                    </button>
                  )}

                  {selectedProduct.approvalStatus === "hidden" && (
                    <button
                      type="button"
                      onClick={() => void handleAction("unhide")}
                      disabled={actionBusy !== null}
                      className="ml-auto px-3.5 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {actionBusy === "unhide" ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                      <span>Unhide</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Isolated Seasonal Source Pre-Order Control (§2.8 — coming_soon items only) */}
              {selectedProduct.availabilityType === "coming_soon" && (
                <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-extrabold text-[#045D41] flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-[#058E63]" />
                        <span>Isolated Seasonal Source Pre-Order (§2.8)</span>
                      </h4>
                      <p className="text-[11px] text-emerald-900/80 mt-0.5">
                        Keeps <code>is_preorder = false</code> so Admin&apos;s global Pre-Orders
                        Batch CMS never overwrites this farmer&apos;s harvest date (
                        {selectedProduct.availableFromDate || "date set by source"}).
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        selectedProduct.sourcePreorderEnabled
                          ? "bg-emerald-600 text-white border-emerald-700"
                          : "bg-amber-100 text-amber-900 border-amber-300"
                      }`}
                    >
                      {selectedProduct.sourcePreorderEnabled
                        ? "Pre-Orders Open"
                        : "Coming Soon Only (Ordering Locked)"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <label className="inline-flex items-center gap-1.5 font-bold text-stone-700">
                      <span>Advance % (10-100, optional):</span>
                      <input
                        type="number"
                        min={10}
                        max={100}
                        value={preorderAdvInput}
                        onChange={(e) => setPreorderAdvInput(e.target.value)}
                        placeholder="Default 25%"
                        className="w-24 px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 font-mono text-xs"
                      />
                    </label>

                    <button
                      type="button"
                      disabled={preorderBusy}
                      onClick={async () => {
                        setPreorderBusy(true);
                        const nextEnabled = !selectedProduct.sourcePreorderEnabled;
                        const parsedPct =
                          preorderAdvInput.trim() !== ""
                            ? Math.min(100, Math.max(10, Math.round(Number(preorderAdvInput))))
                            : null;
                        const res = await adminToggleSourcePreorder({
                          productId: selectedProduct.id,
                          enabled: nextEnabled,
                          advancePercent: nextEnabled ? parsedPct : null,
                        });
                        setPreorderBusy(false);
                        if (!res.ok) {
                          setError(res.error);
                          return;
                        }
                        notify(
                          nextEnabled
                            ? "Seasonal source pre-orders enabled (isolated from Admin CMS)"
                            : "Seasonal source pre-orders disabled"
                        );
                        await loadProducts(statusFilter);
                        onCatalogChanged?.();
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        selectedProduct.sourcePreorderEnabled
                          ? "bg-amber-600 hover:bg-amber-700 text-white"
                          : "bg-[#0F3D2E] hover:bg-[#165b44] text-white"
                      }`}
                    >
                      {preorderBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {selectedProduct.sourcePreorderEnabled
                          ? "Disable Seasonal Pre-Orders"
                          : "Enable Seasonal Pre-Orders"}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
