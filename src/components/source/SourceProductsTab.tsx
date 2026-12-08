"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  EyeOff,
  ImagePlus,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import {
  prepareSafeUploadImage,
  type PreparedImageResult,
} from "@/lib/marketplace/imagePrep";
import type {
  PilotCategoryOption,
  ProductApprovalStatus,
  ProductUnitType,
  SourceProductItem,
  SourceStatusResponse,
} from "@/lib/marketplace/types";
import {
  fetchMySourceProducts,
  fetchSourcePilotCategories,
  restockMySourceProduct,
  uploadSourceImage,
  upsertMySourceProduct,
} from "@/services/sourceApi";

interface SourceProductsTabProps {
  profile: SourceStatusResponse;
}

interface VariantDraft {
  id?: string;
  label: string;
  labelBn: string;
  weightGrams: string;
  sourcePrice: string;
  stockQty: string;
}

interface PhotoSlot {
  /** Existing public URL (when editing) OR uploaded storage path (`sources/<uid>/...`) */
  ref: string;
  previewUrl: string;
  pendingFile?: PreparedImageResult;
  blurWarning?: boolean;
}

const UNIT_OPTIONS: Array<{ value: ProductUnitType; en: string; bn: string }> = [
  { value: "kg", en: "kg", bn: "কেজি" },
  { value: "jar", en: "jar", bn: "জার" },
  { value: "liter", en: "liter", bn: "লিটার" },
  { value: "dozen", en: "dozen (12 pcs)", bn: "ডজন (১২ পিস)" },
  { value: "hali", en: "hali (4 pcs)", bn: "হালি (৪ পিস)" },
  { value: "piece", en: "piece", bn: "পিস" },
  { value: "pot", en: "pot", bn: "হাঁড়ি / সরা" },
  { value: "pack", en: "pack", bn: "প্যাক" },
];

function statusMeta(status: ProductApprovalStatus, isBn: boolean) {
  switch (status) {
    case "published":
      return {
        label: isBn ? "লাইভ প্রকাশিত" : "Published Live",
        cls: "bg-emerald-100 text-emerald-900 border-emerald-200",
        Icon: CheckCircle2,
      };
    case "pending_review":
      return {
        label: isBn ? "অ্যাডমিন পর্যালোচনাধীন" : "Pending Review",
        cls: "bg-amber-100 text-amber-900 border-amber-200",
        Icon: Clock,
      };
    case "content_approved":
      return {
        label: isBn ? "কনটেন্ট অনুমোদিত — মূল্য নির্ধারণ বাকি" : "Content Approved — Pricing Pending",
        cls: "bg-indigo-100 text-indigo-900 border-indigo-200",
        Icon: CheckCircle2,
      };
    case "revision_requested":
      return {
        label: isBn ? "সংশোধন প্রয়োজন" : "Revision Requested",
        cls: "bg-sky-100 text-sky-900 border-sky-200",
        Icon: AlertTriangle,
      };
    case "rejected":
      return {
        label: isBn ? "অনুমোদিত হয়নি" : "Not Approved",
        cls: "bg-rose-100 text-rose-900 border-rose-200",
        Icon: XCircle,
      };
    case "hidden":
      return {
        label: isBn ? "লুকানো আছে" : "Hidden",
        cls: "bg-stone-200 text-stone-800 border-stone-300",
        Icon: EyeOff,
      };
    default:
      return {
        label: isBn ? "স্টক শেষ" : "Out of Stock",
        cls: "bg-stone-100 text-stone-700 border-stone-200",
        Icon: Package,
      };
  }
}

export default function SourceProductsTab({ profile }: SourceProductsTabProps) {
  const { isBn, formatPrice } = useI18n();

  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<SourceProductItem[]>([]);
  const [pilotCategories, setPilotCategories] = useState<PilotCategoryOption[]>(
    []
  );
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Editor form state
  const [showForm, setShowForm] = useState(false);
  const [editingProduct, setEditingProduct] =
    useState<SourceProductItem | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [titleBn, setTitleBn] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [description, setDescription] = useState("");
  const [productionAddress, setProductionAddress] = useState("");
  const [qualityNotes, setQualityNotes] = useState("");
  const [unitType, setUnitType] = useState<ProductUnitType>("kg");
  const [availabilityType, setAvailabilityType] = useState<
    "ready_now" | "coming_soon"
  >("ready_now");
  const [availableFromDate, setAvailableFromDate] = useState("");
  const [variants, setVariants] = useState<VariantDraft[]>([
    {
      label: "500g",
      labelBn: "",
      weightGrams: "500",
      sourcePrice: "",
      stockQty: "10",
    },
  ]);
  const [photos, setPhotos] = useState<PhotoSlot[]>([]);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Phase 2 Quick-Restock inline editor (updates stock_qty ONLY — no re-review!)
  const [restockProductId, setRestockProductId] = useState<string | null>(null);
  const [restockMap, setRestockMap] = useState<Record<string, string>>({});
  const [savingRestock, setSavingRestock] = useState(false);

  const openQuickRestock = (item: SourceProductItem) => {
    setError(null);
    setSuccessMsg(null);
    if (restockProductId === item.id) {
      setRestockProductId(null);
      return;
    }
    const nextMap: Record<string, string> = {};
    for (const v of item.variants || []) {
      nextMap[v.id] = String(v.stockQty ?? 0);
    }
    setRestockMap(nextMap);
    setRestockProductId(item.id);
  };

  const handleSaveRestock = async (item: SourceProductItem) => {
    setError(null);
    setSuccessMsg(null);
    const payload: Record<string, number> = {};
    for (const v of item.variants || []) {
      const parsed = Number.parseInt(restockMap[v.id] ?? String(v.stockQty ?? 0), 10);
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 100000) {
        setError(
          isBn
            ? "স্টক সংখ্যা ০ থেকে ১,০০,০০০ এর মধ্যে হতে হবে।"
            : "Stock quantity must be a whole number between 0 and 100,000."
        );
        return;
      }
      payload[v.id] = parsed;
    }
    setSavingRestock(true);
    const res = await restockMySourceProduct(item.id, payload);
    setSavingRestock(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setRestockProductId(null);
    setSuccessMsg(
      isBn
        ? "স্টক সফলভাবে আপডেট হয়েছে — পুনরায় পর্যালোচনা ছাড়াই পণ্য লাইভ আছে।"
        : "Stock updated instantly — your listing stays live without re-review."
    );
    await loadData();
  };

  const defaultProdAddress = [profile.village, profile.upazila, profile.district]
    .filter(Boolean)
    .join(", ");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [prodRes, catRes] = await Promise.all([
      fetchMySourceProducts(),
      fetchSourcePilotCategories(),
    ]);
    setLoading(false);
    if (!prodRes.ok) {
      setError(prodRes.error);
      return;
    }
    setProducts(prodRes.data.result.products || []);
    if (catRes.ok) {
      const cats = catRes.data.result.categories || [];
      setPilotCategories(cats);
      setCategoryId((prev) =>
        prev && cats.some((c) => c.id === prev) ? prev : cats[0]?.id || ""
      );
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateForm = () => {
    setEditingProduct(null);
    setCategoryId(pilotCategories[0]?.id || "");
    setTitle("");
    setTitleBn("");
    setShortDescription("");
    setDescription("");
    setProductionAddress(defaultProdAddress);
    setQualityNotes("");
    setUnitType("kg");
    setAvailabilityType("ready_now");
    setAvailableFromDate("");
    setVariants([
      {
        label: "500g",
        labelBn: "",
        weightGrams: "500",
        sourcePrice: "",
        stockQty: "10",
      },
    ]);
    setPhotos([]);
    setError(null);
    setSuccessMsg(null);
    setShowForm(true);
  };

  const openEditForm = (item: SourceProductItem) => {
    setEditingProduct(item);
    setCategoryId(item.categoryId || pilotCategories[0]?.id || "");
    setTitle(item.title || "");
    setTitleBn(item.titleBn || "");
    setShortDescription(item.shortDescription || "");
    setDescription(item.description || "");
    setProductionAddress(item.productionAddress || defaultProdAddress);
    setQualityNotes(item.qualityNotes || "");
    setUnitType(item.unitType || "kg");
    setAvailabilityType(item.availabilityType || "ready_now");
    setAvailableFromDate(item.availableFromDate || "");
    setVariants(
      item.variants && item.variants.length > 0
        ? item.variants.map((v) => ({
            id: v.id,
            label: v.label,
            labelBn: v.labelBn || "",
            weightGrams: String(v.weightGrams || 500),
            sourcePrice: String(v.sourcePrice || item.sourcePrice || ""),
            stockQty: String(v.stockQty ?? 10),
          }))
        : [
            {
              label: `1 ${item.unitType || "kg"}`,
              labelBn: "",
              weightGrams: "1000",
              sourcePrice: String(item.sourcePrice || ""),
              stockQty: "10",
            },
          ]
    );
    const existingUrls = Array.from(
      new Set([item.primaryImage, ...(item.galleryImages || [])].filter(Boolean))
    );
    setPhotos(
      existingUrls.map((url) => ({
        ref: url,
        previewUrl: url,
      }))
    );
    setError(null);
    setSuccessMsg(null);
    setShowForm(true);
  };

  const handleAddPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (photos.length >= 5) {
      setError(
        isBn
          ? "সর্বোচ্চ ৫টি ছবি আপলোড করা যাবে।"
          : "You can upload up to 5 photos per product."
      );
      return;
    }
    setPreparingPhoto(true);
    setError(null);
    try {
      const prepared = await prepareSafeUploadImage(file, {
        maxDimension: 1600,
        maxBytes: 3 * 1024 * 1024,
      });
      setPhotos((prev) => [
        ...prev,
        {
          ref: "",
          previewUrl: prepared.previewUrl,
          pendingFile: prepared,
          blurWarning: prepared.isBlurryWarning,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process image");
    } finally {
      setPreparingPhoto(false);
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleAddVariantRow = () => {
    if (variants.length >= 12) return;
    setVariants((prev) => [
      ...prev,
      {
        label: "1kg",
        labelBn: "",
        weightGrams: "1000",
        sourcePrice: "",
        stockQty: "10",
      },
    ]);
  };

  const handleRemoveVariantRow = (index: number) => {
    if (variants.length <= 1) return;
    setVariants((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!categoryId) {
      setError(
        isBn
          ? "একটি অনুমোদিত পাইলট ক্যাটাগরি নির্বাচন করুন।"
          : "Please select an active pilot category."
      );
      return;
    }
    if (photos.length === 0) {
      setError(
        isBn
          ? "কমপক্ষে ১টি পণ্যের পরিষ্কার ছবি দিন।"
          : "Please upload at least one clear product photo."
      );
      return;
    }
    if (availabilityType === "coming_soon" && !availableFromDate) {
      setError(
        isBn
          ? "শীঘ্রই আসছে পণ্যের জন্য সম্ভাব্য তারিখ দিন।"
          : "Please provide the expected available date for Coming Soon products."
      );
      return;
    }

    const parsedVariants = variants.map((v) => ({
      ...(v.id ? { id: v.id } : {}),
      label: v.label.trim(),
      labelBn: v.labelBn.trim() || v.label.trim(),
      weightGrams: Math.max(1, parseInt(v.weightGrams || "500", 10)),
      sourcePrice: Number(v.sourcePrice),
      stockQty: Math.max(0, parseInt(v.stockQty || "0", 10)),
    }));

    if (
      parsedVariants.some(
        (v) => !v.label || !Number.isFinite(v.sourcePrice) || v.sourcePrice <= 0
      )
    ) {
      setError(
        isBn
          ? "প্রতিটি প্যাকের নাম এবং সঠিক সোর্স মূল্য (০-এর বেশি) দিন।"
          : "Each pack/variant must have a label and a valid positive source price."
      );
      return;
    }

    setSubmitting(true);
    try {
      // Upload any newly picked photos via scoped signed URLs
      const uploadedRefs: string[] = [];
      for (const slot of photos) {
        if (slot.pendingFile) {
          const up = await uploadSourceImage(
            "product_photo",
            slot.pendingFile.blob,
            slot.pendingFile.contentType
          );
          if (!up.ok) {
            setError(up.error);
            setSubmitting(false);
            return;
          }
          uploadedRefs.push(up.path);
        } else if (slot.ref) {
          uploadedRefs.push(slot.ref);
        }
      }

      const [primaryImage, ...galleryImages] = uploadedRefs;
      const res = await upsertMySourceProduct({
        ...(editingProduct ? { productId: editingProduct.id } : {}),
        categoryId,
        title: title.trim(),
        titleBn: titleBn.trim() || title.trim(),
        shortDescription: shortDescription.trim(),
        description: description.trim() || shortDescription.trim(),
        productionAddress: productionAddress.trim() || defaultProdAddress,
        qualityNotes: qualityNotes.trim(),
        primaryImage,
        galleryImages,
        sourcePrice: parsedVariants[0].sourcePrice,
        unitType,
        availabilityType,
        availableFromDate:
          availabilityType === "coming_soon" ? availableFromDate : null,
        variants: parsedVariants,
      });

      if (!res.ok) {
        setError(res.error);
        setSubmitting(false);
        return;
      }

      setShowForm(false);
      setEditingProduct(null);
      setSuccessMsg(
        isBn
          ? "পণ্যটি সফলভাবে জমা হয়েছে! সাধ্যের বাজার অ্যাডমিন পর্যালোচনা করে বিক্রয়মূল্য নির্ধারণ ও প্রকাশ করবেন।"
          : "Product submitted! Sadhyer Bazar Admin will review your listing, set the retail price, and publish it."
      );
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="bg-white rounded-3xl border border-emerald-100 p-5 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-stone-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-[#058E63]" />
            <span>{isBn ? "আমার পণ্যসমূহ" : "My Products"}</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[#046245] text-xs font-extrabold">
              {products.length}
            </span>
          </h3>
          <p className="text-xs text-stone-600 mt-1">
            {isBn
              ? "আপনার নিজের সোর্স মূল্য দিন। প্রতিটি অর্ডারে আপনি আপনার নির্ধারিত সোর্স মূল্যই পাবেন।"
              : "List your products with your own source price. For every delivered order, you are paid your listed source price."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3.5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{isBn ? "রিফ্রেশ" : "Refresh"}</span>
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            disabled={pilotCategories.length === 0}
            className="px-4 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isBn ? "নতুন পণ্য যোগ করুন" : "Add New Product"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs sm:text-sm text-red-800 flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-0.5 hover:bg-red-100 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs sm:text-sm text-emerald-900 flex items-start gap-2 font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Add / Edit Product Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-3xl border-2 border-[#058E63]/30 p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-100">
            <div>
              <h4 className="text-base font-extrabold text-stone-900">
                {editingProduct
                  ? isBn
                    ? "পণ্য সম্পাদনা ও পুনরায় জমা দিন"
                    : "Edit & Resubmit Product"
                  : isBn
                    ? "নতুন পণ্যের তথ্য দিন"
                    : "Submit New Village Product"}
              </h4>
              <p className="text-xs text-stone-500">
                {isBn
                  ? "সক্রিয় পাইলট ক্যাটাগরিগুলোতে পণ্য জমা দিতে পারবেন।"
                  : "Submissions are open for active pilot categories."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingProduct(null);
              }}
              className="p-2 rounded-xl hover:bg-stone-100 text-stone-500 cursor-pointer"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Atomic Re-Review Lock Warning when editing a published product */}
          {editingProduct?.approvalStatus === "published" && (
            <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-extrabold">
                  {isBn
                    ? "পুনঃ-পর্যালোচনা লক সতর্কতা"
                    : "Re-Review Lock Notice"}
                </p>
                <p>
                  {isBn
                    ? "প্রকাশিত পণ্যে কোনো পরিবর্তন করলে তা সাময়িকভাবে স্টোর থেকে সরে যাবে এবং অ্যাডমিন পুনরায় অনুমোদন করলে আবার লাইভ হবে।"
                    : "Saving edits to a published product will temporarily hide it from the storefront until Sadhyer Bazar Admin reviews and re-publishes it."}
                </p>
              </div>
            </div>
          )}

          {/* Category + Unit + Availability */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "ক্যাটাগরি (পাইলট সক্রিয়) *" : "Category (Pilot Active) *"}
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
              >
                {pilotCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isBn ? c.nameBn : c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "একক (Unit) *" : "Unit Type *"}
              </label>
              <select
                value={unitType}
                onChange={(e) => setUnitType(e.target.value as ProductUnitType)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
              >
                {UNIT_OPTIONS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {isBn ? u.bn : u.en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "প্রাপ্যতা *" : "Availability *"}
              </label>
              <select
                value={availabilityType}
                onChange={(e) =>
                  setAvailabilityType(
                    e.target.value === "coming_soon"
                      ? "coming_soon"
                      : "ready_now"
                  )
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
              >
                <option value="ready_now">
                  {isBn ? "এখনই প্রস্তুত (Ready Now)" : "Ready Now"}
                </option>
                <option value="coming_soon">
                  {isBn ? "শীঘ্রই আসছে (Coming Soon)" : "Coming Soon"}
                </option>
              </select>
            </div>
          </div>

          {availabilityType === "coming_soon" && (
            <div className="max-w-xs">
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn
                  ? "সম্ভাব্য প্রাপ্যতার তারিখ *"
                  : "Expected Available From Date *"}
              </label>
              <input
                type="date"
                required
                value={availableFromDate}
                onChange={(e) => setAvailableFromDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
              />
            </div>
          )}

          {/* Titles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "পণ্যের নাম (ইংরেজি) *" : "Product Name (English) *"}
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  isBn
                    ? "যেমন: Pure Village Gawa Ghee"
                    : "e.g., Pure Pabna Cow Gawa Ghee"
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "পণ্যের নাম (বাংলায়)" : "Product Name (Bangla, Optional)"}
              </label>
              <input
                type="text"
                maxLength={160}
                value={titleBn}
                onChange={(e) => setTitleBn(e.target.value)}
                placeholder={isBn ? "যেমন: খাঁটি গাওয়া ঘি" : "Bangla product name"}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
              />
            </div>
          </div>

          {/* Descriptions & Quality Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "সংক্ষিপ্ত বিবরণ" : "Short Summary"}
              </label>
              <input
                type="text"
                maxLength={260}
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder={
                  isBn
                    ? "যেমন: দেশি গরুর দুধের সর থেকে কাঠের চুলায় তৈরি"
                    : "e.g., Hand-churned from village cow milk cream"
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "উৎপাদন স্থান" : "Production Location"}
              </label>
              <input
                type="text"
                maxLength={300}
                value={productionAddress}
                onChange={(e) => setProductionAddress(e.target.value)}
                placeholder={defaultProdAddress}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "বিস্তারিত বিবরণ" : "Full Description"}
              </label>
              <textarea
                rows={3}
                maxLength={4000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isBn
                    ? "পণ্যের তৈরির পদ্ধতি, খামারের তথ্য ও বৈশিষ্ট্য লিখুন..."
                    : "Describe how this product is prepared, sourced, and packed..."
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                {isBn ? "বিশুদ্ধতা ও মানের নোট" : "Purity & Quality Notes"}
              </label>
              <textarea
                rows={3}
                maxLength={1500}
                value={qualityNotes}
                onChange={(e) => setQualityNotes(e.target.value)}
                placeholder={
                  isBn
                    ? "যেমন: কোনো চিনি, রঙ বা প্রিজারভেটিভ নেই; তাজা ব্যাচ"
                    : "e.g., Zero sugar, zero preservatives, wood-fired batch"
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
              />
            </div>
          </div>

          {/* Multi-Pack Variants with Source Price */}
          <div className="rounded-2xl bg-emerald-50/50 border border-emerald-200/80 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="text-xs font-extrabold uppercase tracking-wider text-[#046245]">
                  {isBn
                    ? "প্যাক / ওজন এবং আপনার সোর্স মূল্য (৳)"
                    : "Packs / Weights & Your Source Price (৳)"}
                </h5>
                <p className="text-[11px] text-stone-600">
                  {isBn
                    ? "প্রতিটি প্যাকের জন্য আপনি যে দাম পাবেন (সোর্স মূল্য) তা লিখুন।"
                    : "Enter the exact amount you want to be paid per pack (source price)."}
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddVariantRow}
                disabled={variants.length >= 12}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-300 text-[#046245] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isBn ? "আরেকটি প্যাক যোগ করুন" : "Add Pack"}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {variants.map((v, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-white p-3 rounded-xl border border-stone-200 items-end"
                >
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      {isBn ? "প্যাক লেবেল *" : "Pack Label *"}
                    </label>
                    <input
                      type="text"
                      required
                      value={v.label}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, label: e.target.value } : row
                          )
                        )
                      }
                      placeholder="e.g., 500g Jar"
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      {isBn ? "বাংলা লেবেল" : "Bangla Label"}
                    </label>
                    <input
                      type="text"
                      value={v.labelBn}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, labelBn: e.target.value }
                              : row
                          )
                        )
                      }
                      placeholder={isBn ? "৫০০ গ্রাম জার" : "Optional Bangla"}
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      {isBn ? "ওজন (গ্রাম) *" : "Weight (g) *"}
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={100000}
                      value={v.weightGrams}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, weightGrams: e.target.value }
                              : row
                          )
                        )
                      }
                      className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-[#046245] mb-1">
                      {isBn ? "সোর্স মূল্য (৳) *" : "Source Price (৳) *"}
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      step="1"
                      value={v.sourcePrice}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, sourcePrice: e.target.value }
                              : row
                          )
                        )
                      }
                      placeholder="650"
                      className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50/40 text-xs font-mono font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-end gap-1.5">
                    <div className="flex-1">
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">
                        {isBn ? "মজুদ" : "Stock"}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={v.stockQty}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, stockQty: e.target.value }
                                : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-stone-200 text-xs font-mono"
                      />
                    </div>
                    {variants.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveVariantRow(idx)}
                        className="p-2 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Remove pack"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* EXIF-Stripped Product Photos (1-5) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-stone-700">
                {isBn
                  ? `পণ্যের ছবি (${photos.length}/৫) * — প্রথম ছবিটি মূল ছবি হবে`
                  : `Product Photos (${photos.length}/5) * — First image is primary`}
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {photos.map((slot, idx) => (
                <div
                  key={idx}
                  className="relative rounded-2xl border border-stone-200 bg-stone-50 overflow-hidden aspect-square"
                >
                  <img
                    src={slot.previewUrl}
                    alt={`Product preview ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  {idx === 0 && (
                    <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-[#045D41] text-white text-[10px] font-bold">
                      {isBn ? "মূল ছবি" : "Primary"}
                    </span>
                  )}
                  {slot.blurWarning && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-amber-400 text-stone-950 text-[9px] font-black">
                      {isBn ? "ঝাপসা হতে পারে" : "May be blurry"}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(idx)}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                    aria-label="Remove photo"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {photos.length < 5 && (
                <label className="aspect-square rounded-2xl border-2 border-dashed border-stone-300 hover:border-[#058E63] bg-stone-50/70 flex flex-col items-center justify-center gap-1.5 p-3 text-center cursor-pointer transition">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={preparingPhoto}
                    onChange={(e) => {
                      void handleAddPhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  {preparingPhoto ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#058E63]" />
                  ) : (
                    <ImagePlus className="w-6 h-6 text-[#058E63]" />
                  )}
                  <span className="text-[11px] font-bold text-stone-600">
                    {isBn ? "ছবি যোগ করুন" : "Add Photo"}
                  </span>
                </label>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {editingProduct
                  ? isBn
                    ? "পরিবর্তন সংরক্ষণ ও পর্যালোচনায় পাঠান"
                    : "Save & Send for Review"
                  : isBn
                    ? "পর্যালোচনার জন্য জমা দিন"
                    : "Submit Product for Review"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingProduct(null);
              }}
              className="px-4 py-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
            >
              {isBn ? "বাতিল" : "Cancel"}
            </button>
          </div>
        </form>
      )}

      {/* Product List */}
      {loading ? (
        <div className="bg-white rounded-3xl border border-emerald-100 py-14 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
          <Loader2 className="w-5 h-5 animate-spin text-[#058E63]" />
          <span>{isBn ? "পণ্য লোড হচ্ছে..." : "Loading your products..."}</span>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-3xl border border-emerald-100 p-10 text-center space-y-3">
          <Package className="w-10 h-10 mx-auto text-emerald-300" />
          <h4 className="text-base font-extrabold text-stone-900">
            {isBn ? "এখনো কোনো পণ্য যোগ করা হয়নি" : "No Products Submitted Yet"}
          </h4>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            {isBn
              ? "আপনার খাঁটি ঘি, খেজুরের গুড় বা দেশি ডিম যোগ করুন। অ্যাডমিন যাচাই করে মূল্য নির্ধারণের পর পণ্যটি গ্রাহকদের কাছে প্রকাশিত হবে।"
              : "Add your pure ghee, date-palm jaggery, or farm eggs. Once approved and priced by Sadhyer Bazar Admin, customers can order directly."}
          </p>
          {!showForm && pilotCategories.length > 0 && (
            <button
              type="button"
              onClick={openCreateForm}
              className="px-5 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? "প্রথম পণ্য যোগ করুন" : "Add Your First Product"}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {products.map((item) => {
            const st = statusMeta(item.approvalStatus, isBn);
            const StatusIcon = st.Icon;
            return (
              <div
                key={item.id}
                className="bg-white rounded-3xl border border-stone-200/90 p-4 sm:p-5 shadow-2xs flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <img
                    src={item.primaryImage}
                    alt={isBn && item.titleBn ? item.titleBn : item.title}
                    className="w-20 h-20 rounded-2xl object-cover border border-stone-100 bg-stone-50 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold ${st.cls}`}
                      >
                        <StatusIcon className="w-3 h-3" />
                        <span>{st.label}</span>
                      </span>
                      {item.availabilityType === "coming_soon" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-bold">
                          <Calendar className="w-3 h-3" />
                          <span>
                            {isBn ? "শীঘ্রই আসছে" : "Coming Soon"}
                            {item.availableFromDate
                              ? ` · ${item.availableFromDate}`
                              : ""}
                          </span>
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm font-extrabold text-stone-900 leading-snug">
                      {isBn && item.titleBn ? item.titleBn : item.title}
                    </h4>
                    <p className="text-[11px] font-semibold text-[#058E63]">
                      {item.categoryName}
                    </p>
                  </div>
                </div>

                {/* Variant Source Prices ONLY (never retail price!) */}
                <div className="flex flex-wrap gap-1.5">
                  {(item.variants || []).map((v) => (
                    <span
                      key={v.id}
                      className="px-2.5 py-1 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-[11px] font-bold text-stone-800"
                    >
                      {isBn && v.labelBn ? v.labelBn : v.label}:{" "}
                      <span className="text-[#046245] font-extrabold">
                        {formatPrice(v.sourcePrice)}
                      </span>{" "}
                      <span className="text-stone-500 font-medium">
                        ({isBn ? "স্টক" : "Qty"}: {v.stockQty})
                      </span>
                    </span>
                  ))}
                </div>

                {/* Admin Revision / Rejection Note */}
                {item.adminReviewNote &&
                  (item.approvalStatus === "revision_requested" ||
                    item.approvalStatus === "rejected") && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
                      <span className="font-extrabold block mb-0.5">
                        {isBn ? "অ্যাডমিনের নোট:" : "Admin Feedback:"}
                      </span>
                      <span>{item.adminReviewNote}</span>
                    </div>
                  )}

                {/* Phase 2 Inline Quick-Restock Drawer */}
                {restockProductId === item.id && (
                  <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-emerald-950">
                        {isBn
                          ? "দ্রুত স্টক আপডেট (পুনঃপর্যালোচনা লাগবে না)"
                          : "Quick Restock (No Re-Review Required)"}
                      </p>
                      <button
                        type="button"
                        onClick={() => setRestockProductId(null)}
                        className="text-stone-500 hover:text-stone-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(item.variants || []).map((v) => (
                        <label
                          key={v.id}
                          className="flex items-center justify-between gap-2 bg-white rounded-xl border border-emerald-200 px-3 py-2 text-xs"
                        >
                          <span className="font-bold text-stone-700 truncate">
                            {isBn && v.labelBn ? v.labelBn : v.label}
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={100000}
                            value={restockMap[v.id] ?? String(v.stockQty ?? 0)}
                            onChange={(e) =>
                              setRestockMap((prev) => ({
                                ...prev,
                                [v.id]: e.target.value,
                              }))
                            }
                            className="w-20 px-2 py-1 rounded-lg border border-stone-200 text-right font-mono font-bold"
                          />
                        </label>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={savingRestock}
                      onClick={() => void handleSaveRestock(item)}
                      className="px-4 py-2 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {savingRestock && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isBn ? "স্টক সংরক্ষণ করুন" : "Save Stock Now"}</span>
                    </button>
                  </div>
                )}

                {/* Card Actions */}
                <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditForm(item)}
                      className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>
                        {item.approvalStatus === "revision_requested" ||
                        item.approvalStatus === "rejected"
                          ? isBn
                            ? "সংশোধন ও পুনরায় জমা দিন"
                            : "Revise & Resubmit"
                          : isBn
                            ? "সম্পাদনা করুন"
                            : "Edit Listing"}
                      </span>
                    </button>
                    {(item.approvalStatus === "published" ||
                      item.approvalStatus === "out_of_stock") && (
                      <button
                        type="button"
                        onClick={() => openQuickRestock(item)}
                        className="px-3 py-2 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-[#045D41] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{isBn ? "স্টক আপডেট" : "Quick Restock"}</span>
                      </button>
                    )}
                  </div>

                  {item.approvalStatus === "published" && item.isActive && (
                    <LocaleLink
                      href={`/product/${item.slug}`}
                      className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#046245] text-xs font-bold inline-flex items-center gap-1"
                    >
                      <span>{isBn ? "স্টোরে দেখুন" : "View in Store"}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </LocaleLink>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
