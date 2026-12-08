"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import {
  prepareSafeUploadImage,
  type PreparedImageResult,
} from "@/lib/marketplace/imagePrep";
import { submitCustomerComplaint } from "@/services/sourceApi";
import type { Order, OrderItem, TrackedOrderComplaint } from "@/types";

interface OrderComplaintSectionProps {
  order: Order;
  phoneLast4: string;
  onComplaintSubmitted: () => void;
}

const PRESET_REASONS = [
  {
    en: "Damaged or leaking packaging",
    bn: "প্যাকেট ক্ষতিগ্রস্ত বা লিকেজ হয়েছে",
  },
  {
    en: "Quality or freshness issue",
    bn: "মান বা সতেজতায় সমস্যা",
  },
  {
    en: "Weight or quantity mismatch",
    bn: "ওজন বা পরিমাণে কমতি",
  },
  {
    en: "Wrong item delivered",
    bn: "ভুল পণ্য ডেলিভারি হয়েছে",
  },
];

function complaintStatusLabel(
  status: TrackedOrderComplaint["status"],
  isBn: boolean
) {
  switch (status) {
    case "resolved_refund":
      return {
        label: isBn ? "পূর্ণ রিফান্ড অনুমোদিত" : "Full Refund Approved",
        cls: "bg-emerald-100 text-emerald-900 border-emerald-200",
      };
    case "resolved_partial":
      return {
        label: isBn ? "আংশিক ক্ষতিপূরণ অনুমোদিত" : "Partial Compensation Approved",
        cls: "bg-teal-100 text-teal-900 border-teal-200",
      };
    case "dismissed":
      return {
        label: isBn ? "পর্যালোচনা সম্পন্ন" : "Reviewed & Closed",
        cls: "bg-stone-200 text-stone-800 border-stone-300",
      };
    case "under_review":
      return {
        label: isBn ? "অ্যাডমিন পর্যালোচনাধীন" : "Under Owner Review",
        cls: "bg-sky-100 text-sky-900 border-sky-200",
      };
    case "open":
    default:
      return {
        label: isBn ? "অভিযোগ গৃহীত" : "Report Received",
        cls: "bg-amber-100 text-amber-900 border-amber-200",
      };
  }
}

export default function OrderComplaintSection({
  order,
  phoneLast4,
  onComplaintSubmitted,
}: OrderComplaintSectionProps) {
  const { isBn, pick, formatPrice, formatDate, formatNumber } = useI18n();
  const [activeItem, setActiveItem] = useState<OrderItem | null>(null);
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<PreparedImageResult | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const complaints = order.complaints ?? [];
  const complainableItems = order.items.filter((i) => i.canComplain);

  if (
    order.orderStatus !== "delivered" &&
    complaints.length === 0
  ) {
    return null;
  }

  if (complainableItems.length === 0 && complaints.length === 0) {
    return null;
  }

  const handlePhotoSelect = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setPreparing(true);
    try {
      const prepared = await prepareSafeUploadImage(file, {
        maxBytes: 5 * 1024 * 1024,
        maxDimension: 1800,
      });
      setPhoto(prepared);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isBn
            ? "ছবি প্রক্রিয়াকরণ করা যায়নি।"
            : "Could not process photo."
      );
    } finally {
      setPreparing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    if (reason.trim().length < 3) {
      setError(
        isBn
          ? "অনুগ্রহ করে সমস্যার কারণ লিখুন বা নির্বাচন করুন।"
          : "Please select or describe the quality issue."
      );
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    const res = await submitCustomerComplaint({
      orderCode: order.orderCode,
      phoneLast4,
      orderItemId: activeItem.id,
      reason: reason.trim(),
      description: description.trim(),
      photoBlob: photo?.blob,
      photoMimeType: photo?.contentType,
    });

    setSubmitting(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    setActiveItem(null);
    setReason("");
    setDescription("");
    setPhoto(null);
    setSuccessMsg(
      isBn
        ? "আপনার মান সংক্রান্ত অভিযোগ সফলভাবে জমা হয়েছে। আমাদের টিম দ্রুত যাচাই করে যোগাযোগ করবে।"
        : "Your quality report has been submitted. Our Owner team will review it promptly."
    );
    onComplaintSubmitted();
  };

  return (
    <div className="p-6 sm:p-8 rounded-3xl bg-white border border-amber-200/90 shadow-xs space-y-5 no-print">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-800">
            <ShieldCheck className="w-4 h-4 text-[#058E63]" />
            <span>
              {isBn ? "ডেলিভারি-পরবর্তী মান সুরক্ষা" : "Post-Delivery Quality Protection"}
            </span>
          </span>
          <h3 className="text-lg font-black text-stone-900">
            {isBn
              ? "পণ্যের মান সংক্রান্ত সহায়তা ও অভিযোগ"
              : "Product Quality Assurance & Reports"}
          </h3>
          <p className="text-xs text-stone-600 max-w-2xl">
            {isBn
              ? "কোনো পণ্যে সমস্যা থাকলে নির্ধারিত সময়সীমার মধ্যে ছবিসহ আমাদের জানান — সাধ্যের বাজার সরাসরি যাচাই করে সমাধান করবে।"
              : "If any delivered item has a quality, packaging, or weight issue, report it within the item's protection window with an optional photo."}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-800 font-semibold flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 font-semibold flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Existing Submitted Complaints */}
      {complaints.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-500">
            {isBn ? "আপনার জমাকৃত রিপোর্টসমূহ" : "Submitted Quality Reports"}
          </h4>
          {complaints.map((c) => {
            const st = complaintStatusLabel(c.status, isBn);
            const itemMatch = order.items.find((i) => i.id === c.orderItemId);
            return (
              <div
                key={c.id}
                className="rounded-2xl bg-stone-50 border border-stone-200 p-4 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-extrabold text-stone-900">
                    {itemMatch
                      ? pick(itemMatch.productTitle, itemMatch.productTitleBn)
                      : c.orderItemId}
                  </p>
                  <p className="text-xs text-stone-600">{c.reason}</p>
                  <p className="text-[11px] text-stone-400">
                    {isBn ? "জমা:" : "Submitted:"} {formatDate(c.createdAt)}
                    {c.resolvedAt
                      ? ` · ${isBn ? "সমাধান:" : "Resolved:"} ${formatDate(c.resolvedAt)}`
                      : ""}
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${st.cls}`}
                  >
                    {st.label}
                  </span>
                  {c.compensationAmount > 0 && (
                    <p className="text-xs font-black text-emerald-700">
                      {isBn ? "ক্ষতিপূরণ:" : "Compensation:"}{" "}
                      {formatPrice(c.compensationAmount)}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Eligible Items Within Complaint Window */}
      {complainableItems.length > 0 && !activeItem && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-500">
            {isBn ? "সুরক্ষা সময়সীমায় থাকা পণ্যসমূহ" : "Eligible Items Within Protection Window"}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {complainableItems.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-stone-200 p-4 flex items-center justify-between gap-3 bg-stone-50/60"
              >
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-stone-900 truncate">
                    {pick(item.productTitle, item.productTitleBn)}
                  </p>
                  <p className="text-[11px] text-stone-500 flex items-center gap-1 mt-0.5">
                    <Clock className="w-3 h-3 text-amber-600" />
                    <span>
                      {isBn
                        ? `${formatNumber(item.complaintWindowHours || 24)} ঘণ্টার মান সুরক্ষা`
                        : `${formatNumber(item.complaintWindowHours || 24)}h quality window`}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveItem(item);
                    setError(null);
                    setReason("");
                    setDescription("");
                    setPhoto(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-extrabold shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{isBn ? "সমস্যা জানান" : "Report Issue"}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Complaint Form */}
      {activeItem && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-amber-50/60 border-2 border-amber-300 p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-900">
                {isBn ? "মান সংক্রান্ত রিপোর্ট ফর্ম" : "Quality Report Form"}
              </span>
              <h4 className="text-sm sm:text-base font-extrabold text-stone-900 mt-0.5">
                {pick(activeItem.productTitle, activeItem.productTitleBn)} (
                {activeItem.variantLabel})
              </h4>
            </div>
            <button
              type="button"
              onClick={() => setActiveItem(null)}
              className="p-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-stone-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-stone-800">
              {isBn ? "সমস্যার ধরন নির্বাচন করুন *" : "Select Issue Type *"}
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_REASONS.map((preset) => {
                const text = isBn ? preset.bn : preset.en;
                const active = reason === text;
                return (
                  <button
                    key={preset.en}
                    type="button"
                    onClick={() => setReason(text)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      active
                        ? "bg-[#058E63] text-white border-[#058E63]"
                        : "bg-white text-stone-700 border-stone-200 hover:border-amber-400"
                    }`}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              required
              minLength={3}
              maxLength={160}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isBn
                  ? "অথবা সংক্ষেপে সমস্যার কারণ লিখুন..."
                  : "Or type a brief issue summary..."
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-xs sm:text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold text-stone-800 mb-1">
              {isBn ? "বিস্তারিত বিবরণ (ঐচ্ছিক)" : "Additional Details (Optional)"}
            </label>
            <textarea
              rows={3}
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                isBn
                  ? "পণ্য পাওয়ার সময় কী সমস্যা দেখেছেন তা লিখুন..."
                  : "Describe what you observed upon delivery..."
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 text-xs sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-stone-200 hover:border-[#058E63] text-xs font-bold text-stone-700 cursor-pointer">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={preparing}
                onChange={(e) => {
                  void handlePhotoSelect(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {preparing ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#058E63]" />
              ) : (
                <Camera className="w-4 h-4 text-[#058E63]" />
              )}
              <span>
                {photo
                  ? isBn
                    ? "প্রমাণ ছবি সংযুক্ত হয়েছে (পরিবর্তন করুন)"
                    : "Evidence Photo Attached (Replace)"
                  : isBn
                    ? "প্রমাণ ছবি যুক্ত করুন (ঐচ্ছিক)"
                    : "Attach Evidence Photo (Optional)"}
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting || preparing}
              className="px-5 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer shadow-xs"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>{isBn ? "রিপোর্ট জমা দিন" : "Submit Quality Report"}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
