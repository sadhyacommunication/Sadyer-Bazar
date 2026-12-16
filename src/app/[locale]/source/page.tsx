"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Bell,
  LogOut,
  Loader2,
  Phone,
  MapPin,
  Wallet,
  Upload,
  RefreshCw,
  AlertCircle,
  Package,
  ExternalLink,
  ClipboardList,
  TrendingUp,
} from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { useStore } from "@/context/StoreContext";
import SourceProductsTab from "@/components/source/SourceProductsTab";
import SourceOrdersTab from "@/components/source/SourceOrdersTab";
import SourceEarningsTab from "@/components/source/SourceEarningsTab";
import { BD_64_DISTRICTS } from "@/lib/marketplace/bdDistricts";
import { prepareSafeUploadImage, type PreparedImageResult } from "@/lib/marketplace/imagePrep";
import type { InAppNotification, SourceStatusResponse } from "@/lib/marketplace/types";
import {
  fetchMySourceNotifications,
  fetchMySourceStatus,
  markMySourceNotificationsRead,
  resubmitSourceApplication,
  runSourceAuthGuard,
  updateSourcePayoutAccount,
  uploadSourceImage,
} from "@/services/sourceApi";

export default function SourcePortalPage() {
  const router = useRouter();
  const { isBn, href, formatPhone } = useI18n();
  const { settings } = useStore();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<SourceStatusResponse | null>(null);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    "products" | "orders" | "earnings" | "payout" | "notifications"
  >("products");
  const [suspendedView, setSuspendedView] = useState<"orders" | "earnings">("earnings");

  // Payout account state (approved sources only)
  const [payChannel, setPayChannel] = useState<"bkash" | "nagad" | "bank">("bkash");
  const [payNumber, setPayNumber] = useState("");
  const [payName, setPayName] = useState("");
  const [payBank, setPayBank] = useState("");
  const [payBranch, setPayBranch] = useState("");
  const [savingPayout, setSavingPayout] = useState(false);

  // Resubmission state (needs_info / rejected only)
  const [reFullName, setReFullName] = useState("");
  const [reMobile, setReMobile] = useState("");
  const [reDistrict, setReDistrict] = useState("Bogura");
  const [reUpazila, setReUpazila] = useState("");
  const [reUnion, setReUnion] = useState("");
  const [reVillage, setReVillage] = useState("");
  const [reNidFront, setReNidFront] = useState<PreparedImageResult | null>(null);
  const [reNidBack, setReNidBack] = useState<PreparedImageResult | null>(null);
  const [resubmitting, setResubmitting] = useState(false);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }
    const { data } = await supabase.auth.getSession();
    if (!data?.session) {
      router.replace(href("/login"));
      return;
    }

    const guard = await runSourceAuthGuard();
    if (!guard.ok) {
      setError(guard.error);
      setLoading(false);
      return;
    }
    if (guard.data.role === "admin") {
      router.replace("/admin");
      return;
    }
    if (guard.data.role === "unregistered") {
      router.replace(href("/become-a-source"));
      return;
    }

    const [statusRes, notifRes] = await Promise.all([
      fetchMySourceStatus(),
      fetchMySourceNotifications(25),
    ]);
    if (!statusRes.ok) {
      setError(statusRes.error);
      setLoading(false);
      return;
    }

    const p = statusRes.data.result;
    setProfile(p);
    setPayChannel(p.payoutChannel || "bkash");
    setPayNumber(p.payoutAccountNumber || "");
    setPayName(p.payoutAccountName || "");
    setPayBank(p.payoutBankName || "");
    setPayBranch(p.payoutBranchName || "");

    setReFullName(p.fullName || "");
    setReMobile(p.mobile || "");
    setReDistrict(p.district || "Bogura");
    setReUpazila(p.upazila || "");
    setReUnion(p.unionName || "");
    setReVillage(p.village || "");

    if (notifRes.ok) {
      setNotifications(notifRes.data.result.notifications || []);
      setUnreadCount(notifRes.data.result.unreadCount || 0);
    }
    setLoading(false);
  }, [router, href]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    router.replace(href("/login"));
  };

  const handleMarkAllRead = async () => {
    const res = await markMySourceNotificationsRead();
    if (res.ok) {
      setUnreadCount(0);
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() }))
      );
    }
  };

  const handleSavePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSavingPayout(true);
    const res = await updateSourcePayoutAccount({
      channel: payChannel,
      accountNumber: payNumber.trim(),
      accountName: payName.trim(),
      bankName: payBank.trim(),
      branchName: payBranch.trim(),
    });
    setSavingPayout(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSuccessMsg(
      isBn
        ? "আপনার পেআউট অ্যাকাউন্ট সফলভাবে সংরক্ষিত হয়েছে।"
        : "Your payout account has been saved."
    );
    await loadPortal();
  };

  const handleResubmitFile = async (which: "front" | "back", file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const prepared = await prepareSafeUploadImage(file, {
        maxBytes: 5 * 1024 * 1024,
        maxDimension: 1800,
        blurThreshold: 45,
      });
      if (which === "front") setReNidFront(prepared);
      else setReNidBack(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process image.");
    }
  };

  const handleResubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setResubmitting(true);
    try {
      let nidFrontPath: string | undefined;
      let nidBackPath: string | undefined;
      if (reNidFront) {
        const up = await uploadSourceImage("nid_front", reNidFront.blob, reNidFront.contentType);
        if (!up.ok) throw new Error(up.error);
        nidFrontPath = up.path;
      }
      if (reNidBack) {
        const up = await uploadSourceImage("nid_back", reNidBack.blob, reNidBack.contentType);
        if (!up.ok) throw new Error(up.error);
        nidBackPath = up.path;
      }
      const res = await resubmitSourceApplication({
        fullName: reFullName.trim(),
        mobile: reMobile.trim(),
        district: reDistrict.trim(),
        upazila: reUpazila.trim(),
        unionName: reUnion.trim(),
        village: reVillage.trim(),
        nidFrontPath,
        nidBackPath,
      });
      if (!res.ok) throw new Error(res.error);
      setReNidFront(null);
      setReNidBack(null);
      setSuccessMsg(
        isBn
          ? "আপনার হালনাগাদকৃত আবেদন পুনরায় জমা দেওয়া হয়েছে।"
          : "Your updated application has been resubmitted for verification."
      );
      await loadPortal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Resubmission failed.");
    } finally {
      setResubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] bg-[#F6FBF8] flex flex-col items-center justify-center gap-3 text-stone-500 text-sm">
        <Loader2 className="w-7 h-7 animate-spin text-[#058E63]" />
        <span>{isBn ? "সোর্স পোর্টাল লোড হচ্ছে..." : "Loading Source Portal..."}</span>
      </div>
    );
  }

  const status = profile?.status;

  return (
    <div className="min-h-[80vh] bg-[#F6FBF8] py-8 sm:py-12 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Source Header Bar */}
        <div className="bg-white rounded-3xl border border-emerald-100 p-5 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3.5">
            {profile?.profilePhotoUrl ? (
              <img
                src={profile.profilePhotoUrl}
                alt={profile.fullName || "Source"}
                className="w-14 h-14 rounded-2xl object-cover border border-emerald-200"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-[#058E63] border border-emerald-200 flex items-center justify-center font-black text-xl">
                {(profile?.fullName || "S").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-stone-900">
                {isBn && profile?.fullNameBn ? profile.fullNameBn : profile?.fullName}
              </h1>
              <p className="text-xs text-stone-500 flex items-center gap-1.5 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-[#058E63]" />
                <span>
                  {[profile?.village, profile?.unionName, profile?.upazila, profile?.district]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadPortal()}
              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isBn ? "রিফ্রেশ" : "Refresh"}</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isBn ? "লগআউট" : "Sign Out"}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs sm:text-sm text-red-800 font-medium flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs sm:text-sm text-emerald-900 font-medium flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* STRICT `pending` LOCKDOWN SCREEN */}
        {status === "pending" && (
          <div className="bg-white rounded-3xl border-2 border-amber-200 p-6 sm:p-8 shadow-xs space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-extrabold">
              <Clock className="w-4 h-4" />
              <span>{isBn ? "আবেদন যাচাইকরণের অধীনে আছে" : "Application Under Review"}</span>
            </div>
            <h2 className="text-2xl font-extrabold text-stone-900">
              {isBn
                ? "আপনার আবেদনটি আমাদের টিম যাচাই করছে"
                : "Your Application Is Under Verification"}
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              {isBn
                ? "ধন্যবাদ! আপনার এনআইডি ও পরিচয়ের তথ্য নিরাপদভাবে জমা হয়েছে। আমাদের অ্যাডমিন টিম আপনার দেওয়া মোবাইল নম্বরে সরাসরি ফোন কল করে যাচাই সম্পন্ন করবেন। অনুমোদন না হওয়া পর্যন্ত পণ্য আপলোড বা অন্য কোনো কার্যক্রম বন্ধ থাকবে।"
                : "Thank you for applying! Your NID and profile details have been securely received. Our Owner team will call your registered mobile number to complete manual verification. Product uploads and operational actions stay locked until your account is approved."}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-stone-50 border border-stone-200 text-xs">
              <div>
                <p className="text-stone-500 font-semibold">{isBn ? "নিবন্ধিত মোবাইল" : "Registered Mobile"}</p>
                <p className="font-mono font-bold text-stone-900 mt-0.5">{profile?.mobile}</p>
              </div>
              <div>
                <p className="text-stone-500 font-semibold">{isBn ? "পাইলট সংগ্রহ এলাকা" : "Pilot Serviceable Zone"}</p>
                <p className="font-bold text-stone-900 mt-0.5">
                  {profile?.isServiceableDistrict
                    ? isBn
                      ? "হ্যাঁ — সক্রিয় পাইলট জেলা"
                      : "Yes — Active Pilot District"
                    : isBn
                      ? "পাইলট জেলার বাইরে (ভবিষ্যৎ তালিকায় বিবেচিত)"
                      : "Outside current pilot districts (queued for review)"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 text-xs">
              <a
                href={`tel:${settings.supportPhone.split("-")[0]}`}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#045D41] font-bold border border-emerald-200"
              >
                <Phone className="w-4 h-4" />
                <span>
                  {isBn ? "হটলাইন:" : "Hotline:"} {formatPhone(settings.supportPhone)}
                </span>
              </a>
            </div>
          </div>
        )}

        {/* `needs_info` OR `rejected` RESUBMIT SCREEN */}
        {(status === "needs_info" || status === "rejected") && (
          <div className="bg-white rounded-3xl border-2 border-amber-300 p-6 sm:p-8 shadow-xs space-y-6">
            <div className="space-y-2">
              <div
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-extrabold ${
                  status === "rejected"
                    ? "bg-red-100 text-red-900"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {status === "rejected" ? (
                  <XCircle className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                <span>
                  {status === "rejected"
                    ? isBn
                      ? "আবেদন অনুমোদিত হয়নি"
                      : "Application Not Approved"
                    : isBn
                      ? "অতিরিক্ত তথ্য প্রয়োজন"
                      : "Additional Information Requested"}
                </span>
              </div>
              {profile?.rejectionReason && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-sm text-amber-950 font-semibold">
                  {isBn ? "অ্যাডমিনের নির্দেশনা: " : "Admin Note: "}
                  {profile.rejectionReason}
                </div>
              )}
            </div>

            <form onSubmit={handleResubmit} className="space-y-4">
              <h3 className="text-base font-extrabold text-stone-900">
                {isBn ? "তথ্য সংশোধন করে পুনরায় জমা দিন" : "Update Details & Resubmit"}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "পূর্ণ নাম *" : "Full Name *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={reFullName}
                    onChange={(e) => setReFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "মোবাইল নম্বর *" : "Mobile Number *"}
                  </label>
                  <input
                    type="tel"
                    required
                    value={reMobile}
                    onChange={(e) => setReMobile(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "জেলা *" : "District *"}
                  </label>
                  <select
                    value={reDistrict}
                    onChange={(e) => setReDistrict(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
                  >
                    {BD_64_DISTRICTS.map((d) => (
                      <option key={d.name} value={d.name}>
                        {isBn ? `${d.nameBn} (${d.name})` : d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "উপজেলা *" : "Upazila *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={reUpazila}
                    onChange={(e) => setReUpazila(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "ইউনিয়ন *" : "Union *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={reUnion}
                    onChange={(e) => setReUnion(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "গ্রাম *" : "Village *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={reVillage}
                    onChange={(e) => setReVillage(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block rounded-xl border-2 border-dashed border-stone-200 p-3.5 text-center cursor-pointer hover:border-[#058E63]">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleResubmitFile("front", e.target.files?.[0])}
                  />
                  <Upload className="w-5 h-5 mx-auto text-[#058E63]" />
                  <p className="text-xs font-bold text-stone-700 mt-1">
                    {reNidFront
                      ? isBn
                        ? "নতুন এনআইডি সামনের ছবি প্রস্তুত"
                        : "New NID Front Ready"
                      : isBn
                        ? "নতুন এনআইডি সামনের ছবি দিন (ঐচ্ছিক)"
                        : "Replace NID Front (Optional)"}
                  </p>
                </label>
                <label className="block rounded-xl border-2 border-dashed border-stone-200 p-3.5 text-center cursor-pointer hover:border-[#058E63]">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleResubmitFile("back", e.target.files?.[0])}
                  />
                  <Upload className="w-5 h-5 mx-auto text-[#058E63]" />
                  <p className="text-xs font-bold text-stone-700 mt-1">
                    {reNidBack
                      ? isBn
                        ? "নতুন এনআইডি পেছনের ছবি প্রস্তুত"
                        : "New NID Back Ready"
                      : isBn
                        ? "নতুন এনআইডি পেছনের ছবি দিন (ঐচ্ছিক)"
                        : "Replace NID Back (Optional)"}
                  </p>
                </label>
              </div>

              <button
                type="submit"
                disabled={resubmitting}
                className="px-6 py-3 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-60 text-white font-bold text-sm cursor-pointer inline-flex items-center gap-2"
              >
                {resubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isBn ? "পুনরায় আবেদন জমা দিন" : "Resubmit Application"}</span>
              </button>
            </form>
          </div>
        )}

        {/* `suspended` NOTICE + READ-ONLY PRESERVED HISTORY */}
        {status === "suspended" && (
          <div className="space-y-4">
            <div className="bg-white rounded-3xl border-2 border-red-200 p-6 sm:p-8 shadow-xs space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-100 text-red-900 text-xs font-extrabold">
                <AlertTriangle className="w-4 h-4" />
                <span>{isBn ? "অ্যাকাউন্ট সাময়িকভাবে স্থগিত" : "Account Temporarily Suspended"}</span>
              </div>
              <p className="text-sm text-stone-700">
                {profile?.rejectionReason ||
                  (isBn
                    ? "আপনার সোর্স অ্যাকাউন্ট বর্তমানে স্থগিত আছে। বিস্তারিত জানতে আমাদের হটলাইনে যোগাযোগ করুন।"
                    : "Your source account is currently suspended. Please contact our support hotline for assistance.")}
              </p>
              <p className="text-xs text-stone-500">
                {isBn
                  ? "আপনার পূর্বের সকল অর্ডার ও পেআউট ইতিহাস সম্পূর্ণ সুরক্ষিত আছে এবং নিচে দেখা যাবে।"
                  : "All prior orders and payout records remain safely preserved and visible below."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-stone-200 shadow-2xs">
              <button
                type="button"
                onClick={() => setSuspendedView("earnings")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                  suspendedView === "earnings"
                    ? "bg-[#058E63] text-white"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                <span>{isBn ? "আয় ও পেআউট ইতিহাস" : "Earnings & Payouts"}</span>
              </button>
              <button
                type="button"
                onClick={() => setSuspendedView("orders")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                  suspendedView === "orders"
                    ? "bg-[#058E63] text-white"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                <span>{isBn ? "অর্ডার ইতিহাস" : "Order History"}</span>
              </button>
            </div>

            {suspendedView === "earnings" ? <SourceEarningsTab /> : <SourceOrdersTab profile={profile} />}
          </div>
        )}

        {/* `approved` GATE 1B DASHBOARD */}
        {status === "approved" && profile && (
          <div className="space-y-6">
            <div className="bg-[#045D41] text-white rounded-3xl p-6 shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-emerald-100 text-xs font-extrabold">
                  <ShieldCheck className="w-4 h-4 text-amber-300" />
                  <span>{isBn ? "ভেরিফায়েড ও অনুমোদিত সোর্স" : "Verified & Approved Source"}</span>
                </div>
                <h2 className="text-xl font-extrabold">
                  {isBn
                    ? "স্বাগতম! আপনার সোর্স পোর্টাল সক্রিয় হয়েছে"
                    : "Welcome! Your Verified Source Portal Is Active"}
                </h2>
                <p className="text-xs text-emerald-100/90">
                  {isBn
                    ? "আপনার পাইলট পণ্য যোগ করুন এবং বিকাশ / নগদ / ব্যাংক পেআউট অ্যাকাউন্ট পরিচালনা করুন।"
                    : "Upload your pilot products with your source price and manage your payout account below."}
                </p>
              </div>
              {profile.slug && (
                <LocaleLink
                  href={`/sources/${profile.slug}`}
                  className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition"
                >
                  <span>{isBn ? "আমার পাবলিক প্রোফাইল দেখুন" : "View Public Profile"}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </LocaleLink>
              )}
            </div>

            {profile.authCollisionFlag && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs text-red-900 font-semibold">
                {isBn
                  ? "নিরাপত্তা সতর্কতা: আপনার অ্যাকাউন্টে লগইন সংঘর্ষ শনাক্ত হয়েছে। অ্যাডমিন পর্যালোচনা না করা পর্যন্ত পেআউট তথ্য পরিবর্তন সাময়িকভাবে বন্ধ আছে।"
                  : "Security Notice: An authentication collision was detected on your account. Payout account changes are locked pending Owner review."}
              </div>
            )}

            {/* Approved Source Portal Tab Navigation */}
            <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-emerald-100 shadow-2xs print:hidden">
              <button
                type="button"
                onClick={() => setActiveTab("products")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                  activeTab === "products"
                    ? "bg-[#058E63] text-white shadow-xs"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <Package className="w-4 h-4" />
                <span>{isBn ? "আমার পণ্যসমূহ" : "My Products"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("orders")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                  activeTab === "orders"
                    ? "bg-[#058E63] text-white shadow-xs"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                <span>{isBn ? "অর্ডার প্রস্তুতি" : "Order Prep"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("earnings")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                  activeTab === "earnings"
                    ? "bg-[#058E63] text-white shadow-xs"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                <span>{isBn ? "আয় ও পেআউট" : "Earnings & Payouts"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("payout")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                  activeTab === "payout"
                    ? "bg-[#058E63] text-white shadow-xs"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <Wallet className="w-4 h-4" />
                <span>{isBn ? "পেআউট অ্যাকাউন্ট" : "Payout Account"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("notifications")}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer ${
                  activeTab === "notifications"
                    ? "bg-[#058E63] text-white shadow-xs"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <Bell className="w-4 h-4" />
                <span>{isBn ? "নোটিফিকেশন" : "Notifications"}</span>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#D95D24] text-white text-[10px] font-black">
                    {unreadCount}
                  </span>
                )}
              </button>
            </div>

            {/* Tab 1: My Products */}
            {activeTab === "products" && <SourceProductsTab profile={profile} />}

            {/* Tab 2: Order Prep Queue */}
            {activeTab === "orders" && <SourceOrdersTab profile={profile} />}

            {/* Tab 3: Earnings & Payout Ledger */}
            {activeTab === "earnings" && <SourceEarningsTab />}

            {/* Tab 2: Payout Account Setup Form */}
            {activeTab === "payout" && (
            <form
              onSubmit={handleSavePayout}
              className="bg-white rounded-3xl border border-emerald-100 p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-[#058E63]" />
                <h3 className="text-base font-extrabold text-stone-900">
                  {isBn ? "পেআউট অ্যাকাউন্ট (বিকাশ / নগদ / ব্যাংক)" : "Payout Account (bKash / Nagad / Bank)"}
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "মাধ্যম *" : "Channel *"}
                  </label>
                  <select
                    value={payChannel}
                    disabled={Boolean(profile?.authCollisionFlag)}
                    onChange={(e) => setPayChannel(e.target.value as "bkash" | "nagad" | "bank")}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm bg-white"
                  >
                    <option value="bkash">bKash</option>
                    <option value="nagad">Nagad</option>
                    <option value="bank">{isBn ? "ব্যাংক অ্যাকাউন্ট" : "Bank Account"}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "অ্যাকাউন্ট / মোবাইল নম্বর *" : "Account / Mobile Number *"}
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(profile?.authCollisionFlag)}
                    value={payNumber}
                    onChange={(e) => setPayNumber(e.target.value)}
                    placeholder={payChannel === "bank" ? "Account Number" : "01XXXXXXXXX"}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    {isBn ? "অ্যাকাউন্টধারীর নাম" : "Account Holder Name"}
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(profile?.authCollisionFlag)}
                    value={payName}
                    onChange={(e) => setPayName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                  />
                </div>
              </div>

              {payChannel === "bank" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      {isBn ? "ব্যাংকের নাম" : "Bank Name"}
                    </label>
                    <input
                      type="text"
                      disabled={Boolean(profile?.authCollisionFlag)}
                      value={payBank}
                      onChange={(e) => setPayBank(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      {isBn ? "শাখার নাম" : "Branch Name"}
                    </label>
                    <input
                      type="text"
                      disabled={Boolean(profile?.authCollisionFlag)}
                      value={payBranch}
                      onChange={(e) => setPayBranch(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 text-sm"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={savingPayout || Boolean(profile?.authCollisionFlag)}
                className="px-5 py-2.5 rounded-xl bg-[#058E63] hover:bg-[#047852] disabled:opacity-50 text-white font-bold text-xs sm:text-sm cursor-pointer inline-flex items-center gap-2"
              >
                {savingPayout && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isBn ? "পেআউট তথ্য সংরক্ষণ করুন" : "Save Payout Account"}</span>
              </button>
            </form>
            )}
          </div>
        )}

        {/* In-App Notifications Inbox (visible for non-approved states, or Notifications tab when approved) */}
        {(status !== "approved" || activeTab === "notifications") && (
        <div className="bg-white rounded-3xl border border-emerald-100 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-stone-900 flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#058E63]" />
              <span>{isBn ? "ইন-অ্যাপ নোটিফিকেশন" : "In-App Notifications"}</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#D95D24] text-white text-[10px] font-black">
                  {unreadCount}
                </span>
              )}
            </h3>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-xs font-bold text-[#058E63] hover:underline cursor-pointer"
              >
                {isBn ? "সব পড়া হিসেবে চিহ্নিত করুন" : "Mark all read"}
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-stone-500 py-4 text-center">
              {isBn ? "এখনো কোনো নোটিফিকেশন নেই।" : "No notifications yet."}
            </p>
          ) : (
            <div className="divide-y divide-stone-100">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`py-3 flex items-start justify-between gap-3 ${
                    !n.readAt ? "bg-emerald-50/40 -mx-3 px-3 rounded-xl" : ""
                  }`}
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold text-stone-900">
                      {isBn && n.titleBn ? n.titleBn : n.titleEn}
                    </p>
                    <p className="text-xs text-stone-600">
                      {isBn && n.bodyBn ? n.bodyBn : n.bodyEn}
                    </p>
                  </div>
                  <span className="text-[10px] text-stone-400 whitespace-nowrap shrink-0">
                    {new Date(n.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
