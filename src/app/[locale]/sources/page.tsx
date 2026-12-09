"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  Search,
  ShieldCheck,
  Sprout,
  Star,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";
import { useStore } from "@/context/StoreContext";
import ProductCard from "@/components/storefront/ProductCard";
import type { PublicSourceProfile } from "@/lib/marketplace/types";
import {
  fetchPublicSourceProfileBySlug,
  fetchPublicSourceProfiles,
} from "@/services/sourceApi";

function extractSlugFromLocation(querySlug: string | null): string | null {
  if (querySlug && querySlug.trim()) {
    return querySlug.trim().toLowerCase();
  }
  if (typeof window !== "undefined") {
    const m = /^\/(?:en|bn)\/sources\/([^/?#]+)\/?$/i.exec(
      window.location.pathname
    );
    if (m?.[1]) {
      return decodeURIComponent(m[1]).trim().toLowerCase();
    }
  }
  return null;
}

function SourcesPageInner() {
  const searchParams = useSearchParams();
  const { isBn, pick, formatDate, formatNumber, toDigits } = useI18n();
  const { products, reviews, sourceProfiles: contextProfiles, supabaseStatus } = useStore();

  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [resolvedRoute, setResolvedRoute] = useState(false);

  const [singleProfile, setSingleProfile] = useState<PublicSourceProfile | null>(
    null
  );
  const [directoryProfiles, setDirectoryProfiles] = useState<
    PublicSourceProfile[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const slug = extractSlugFromLocation(searchParams.get("slug"));
    setActiveSlug(slug);
    setResolvedRoute(true);
  }, [searchParams]);

  useEffect(() => {
    if (!resolvedRoute) return;
    let active = true;

    const load = async () => {
      setLoading(true);
      if (activeSlug) {
        const cached = contextProfiles.find(
          (s) => s.slug.toLowerCase() === activeSlug
        );
        if (cached && active) {
          setSingleProfile(cached);
          setLoading(false);
          return;
        }
        const fetched = await fetchPublicSourceProfileBySlug(activeSlug);
        if (active) {
          setSingleProfile(fetched);
          setLoading(false);
        }
      } else {
        if (contextProfiles.length > 0 && active) {
          setDirectoryProfiles(contextProfiles);
          setLoading(false);
          return;
        }
        const list = await fetchPublicSourceProfiles();
        if (active) {
          setDirectoryProfiles(list);
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [resolvedRoute, activeSlug, contextProfiles]);

  const effectiveDirectory =
    contextProfiles.length > 0 ? contextProfiles : directoryProfiles;

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return effectiveDirectory;
    return effectiveDirectory.filter((s) =>
      [
        s.fullName,
        s.fullNameBn,
        s.businessName,
        s.businessNameBn,
        s.district,
        s.upazila,
        s.village,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [effectiveDirectory, searchQuery]);

  const publishedProductsForSource = useMemo(() => {
    if (!singleProfile) return [];
    return products.filter(
      (p) =>
        p.ownerType === "source" &&
        p.sourceId === singleProfile.id &&
        p.isActive
    );
  }, [products, singleProfile]);

  const sourceReviews = useMemo(() => {
    if (!singleProfile || publishedProductsForSource.length === 0) return [];
    const prodIds = new Set(publishedProductsForSource.map((p) => p.id));
    return reviews.filter((r) => prodIds.has(r.productId));
  }, [reviews, singleProfile, publishedProductsForSource]);

  const productTitleById = useMemo(() => {
    const m: Record<string, { en: string; bn: string }> = {};
    for (const p of publishedProductsForSource) {
      m[p.id] = { en: p.title, bn: p.titleBn };
    }
    return m;
  }, [publishedProductsForSource]);

  const productCountBySourceId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      if (p.ownerType === "source" && p.sourceId && p.isActive) {
        counts[p.sourceId] = (counts[p.sourceId] || 0) + 1;
      }
    }
    return counts;
  }, [products]);

  if (!resolvedRoute || (loading && supabaseStatus === "checking")) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-stone-500">
        <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
        <p className="text-sm font-semibold">
          {isBn ? "ভেরিফায়েড সোর্স তথ্য লোড হচ্ছে..." : "Loading verified source..."}
        </p>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: SINGLE VERIFIED SOURCE PROFILE (`/[locale]/sources/<slug>`)
  // Strictly approved-only safe public fields — ZERO mobile/email/NID/chat!
  // =========================================================================
  if (activeSlug) {
    if (loading) {
      return (
        <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-stone-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
          <p className="text-sm font-semibold">
            {isBn ? "সোর্স প্রোফাইল লোড হচ্ছে..." : "Loading source profile..."}
          </p>
        </div>
      );
    }

    if (!singleProfile) {
      return (
        <div className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
          <Sprout className="w-12 h-12 mx-auto text-emerald-300" />
          <h1 className="text-2xl font-extrabold text-stone-900">
            {isBn
              ? "ভেরিফায়েড সোর্স পাওয়া যায়নি"
              : "Verified Source Not Found"}
          </h1>
          <p className="text-sm text-stone-600">
            {isBn
              ? "এই সোর্স প্রোফাইলটি বর্তমানে সক্রিয় নেই অথবা লিংকটি সঠিক নয়।"
              : "This source profile is not currently active or the link may be incorrect."}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <LocaleLink
              href="/sources"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#058E63] hover:bg-[#047852] text-white text-xs font-bold transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isBn ? "সকল ভেরিফায়েড সোর্স" : "All Verified Sources"}</span>
            </LocaleLink>
            <LocaleLink
              href="/shop"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition"
            >
              <span>{isBn ? "সকল পণ্য দেখুন" : "Browse Shop"}</span>
            </LocaleLink>
          </div>
        </div>
      );
    }

    const displayName = pick(singleProfile.fullName, singleProfile.fullNameBn);
    const displayBusiness = pick(
      singleProfile.businessName,
      singleProfile.businessNameBn
    );
    const displayBio = pick(singleProfile.bio, singleProfile.bioBn);
    const structuredAddress = [
      singleProfile.village,
      singleProfile.unionName,
      singleProfile.upazila,
      singleProfile.district,
    ]
      .filter(Boolean)
      .join(", ");

    return (
      <div className="bg-[#F8FBF9] min-h-[75vh] py-8 sm:py-12 px-4">
        <div className="max-w-6xl mx-auto space-y-8">
          <LocaleLink
            href="/sources"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#058E63] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              {isBn ? "সকল ভেরিফায়েড গ্রামীণ সোর্স" : "Back to Verified Village Sources"}
            </span>
          </LocaleLink>

          {/* Verified Source Identity Hero Card (Public-Safe Fields ONLY) */}
          <div className="bg-white rounded-3xl border border-emerald-100 shadow-xs overflow-hidden">
            <div className="bg-[#045D41] px-6 py-5 text-white flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-emerald-50 text-xs font-extrabold">
                <ShieldCheck className="w-4 h-4 text-amber-300" />
                <span>
                  {isBn
                    ? "সাধ্যের বাজার ভেরিফায়েড গ্রামীণ সোর্স"
                    : "Sadhyer Bazar Verified Rural Source"}
                </span>
              </span>
              <span className="text-xs text-emerald-100/90 font-semibold">
                {isBn
                  ? "সকল অর্ডার ও মান নিয়ন্ত্রণ সাধ্যের বাজারের মাধ্যমে পরিচালিত"
                  : "All orders, quality checks & delivery are fulfilled by Sadhyer Bazar"}
              </span>
            </div>

            <div className="p-6 sm:p-8 flex flex-col sm:flex-row items-start gap-6">
              {singleProfile.profilePhotoUrl ? (
                <img
                  src={singleProfile.profilePhotoUrl}
                  alt={displayName}
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl object-cover border-2 border-emerald-200 shadow-xs shrink-0"
                />
              ) : (
                <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-emerald-100 text-[#045D41] font-black text-3xl flex items-center justify-center shrink-0">
                  {(displayName || "S").slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="space-y-2.5 flex-1">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900">
                    {displayBusiness || displayName}
                  </h1>
                  {displayBusiness && displayBusiness !== displayName && (
                    <p className="text-sm font-bold text-[#058E63] mt-0.5">
                      {isBn ? "উৎপাদক / খামারি:" : "Producer:"} {displayName}
                    </p>
                  )}
                </div>

                {structuredAddress && (
                  <p className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs font-bold text-stone-800">
                    <MapPin className="w-4 h-4 text-[#058E63] shrink-0" />
                    <span>{structuredAddress}</span>
                  </p>
                )}

                {displayBio && (
                  <p className="text-sm text-stone-600 leading-relaxed max-w-3xl">
                    {displayBio}
                  </p>
                )}

                {/* Source Trust Rating & Verified Deliveries Strip */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-extrabold text-amber-950">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    <span>
                      {(singleProfile.reviewCount ?? 0) > 0
                        ? `${toDigits((singleProfile.avgRating ?? 0).toFixed(1))} (${formatNumber(singleProfile.reviewCount ?? 0)} ${isBn ? "রিভিউ" : "reviews"})`
                        : isBn
                          ? "নতুন ভেরিফায়েড সোর্স"
                          : "New Verified Source"}
                    </span>
                  </span>
                  {(singleProfile.verifiedDeliveries ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-[#045D41]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#058E63]" />
                      <span>
                        {formatNumber(singleProfile.verifiedDeliveries ?? 0)}{" "}
                        {isBn ? "সফল ডেলিভারি" : "verified deliveries"}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Published Products by This Source */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg sm:text-xl font-extrabold text-stone-900 flex items-center gap-2">
                <Package className="w-5 h-5 text-[#058E63]" />
                <span>
                  {isBn
                    ? "এই সোর্সের প্রকাশিত পণ্যসমূহ"
                    : "Published Products from This Source"}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#046245] text-xs font-extrabold">
                  {publishedProductsForSource.length}
                </span>
              </h2>
            </div>

            {publishedProductsForSource.length === 0 ? (
              <div className="bg-white rounded-3xl border border-stone-200/80 p-10 text-center text-sm text-stone-500">
                {isBn
                  ? "এই সোর্সের নতুন তাজা ব্যাচ শীঘ্রই যুক্ত হচ্ছে।"
                  : "Fresh batches from this verified source are coming soon."}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                {publishedProductsForSource.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}
          </div>

          {/* Verified Customer Reviews Across This Source's Products */}
          {sourceReviews.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg sm:text-xl font-extrabold text-stone-900 flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#058E63]" />
                <span>
                  {isBn
                    ? "গ্রাহকদের যাচাইকৃত রিভিউ"
                    : "Verified Customer Reviews"}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-extrabold">
                  {formatNumber(sourceReviews.length)}
                </span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sourceReviews.slice(0, 8).map((rev) => {
                  const pTitles = productTitleById[rev.productId];
                  return (
                    <div
                      key={rev.id}
                      className="bg-white rounded-2xl border border-stone-200/80 p-4 space-y-2 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold text-stone-900">
                            {pick(rev.customerName, rev.customerNameBn)}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {pick(rev.customerDistrict, rev.customerDistrictBn)} &bull;{" "}
                            {formatDate(rev.createdAt)}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-black text-amber-900">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                          <span>{toDigits(rev.rating)}</span>
                        </span>
                      </div>
                      {pTitles && (
                        <p className="text-[11px] font-bold text-[#058E63]">
                          {pick(pTitles.en, pTitles.bn)}
                        </p>
                      )}
                      <p className="text-xs text-stone-700 leading-relaxed">
                        {pick(rev.comment, rev.commentBn)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: VERIFIED VILLAGE SOURCES DIRECTORY (`/[locale]/sources`)
  // =========================================================================
  return (
    <div className="bg-[#F8FBF9] min-h-[75vh] py-10 px-4">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="bg-[#045D41] text-white rounded-3xl p-6 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-emerald-100 text-xs font-extrabold">
              <ShieldCheck className="w-4 h-4 text-amber-300" />
              <span>
                {isBn
                  ? "এনআইডি ও ফোনে যাচাইকৃত গ্রামীণ সোর্স"
                  : "NID & Phone Verified Village Producers"}
              </span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">
              {isBn
                ? "আমাদের ভেরিফায়েড গ্রামীণ সোর্স ও খামারিগণ"
                : "Our Verified Village Sources & Farmers"}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
              {isBn
                ? "প্রতিটি সোর্সকে আমরা ব্যক্তিগতভাবে যাচাই করে যুক্ত করি—যাতে আপনি সরাসরি গ্রামের খাঁটি ঘি, খেজুরের গুড় ও দেশি ডিম নিশ্চিন্তে পান।"
                : "Every rural producer on Sadhyer Bazar is manually verified by our team before their products go live—ensuring authentic village purity from farm to city home."}
            </p>
          </div>
          <LocaleLink
            href="/become-a-source"
            className="px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shrink-0 shadow-sm transition"
          >
            <Sprout className="w-4 h-4" />
            <span>{isBn ? "সোর্স হিসেবে যোগ দিন" : "Join as a Village Source"}</span>
          </LocaleLink>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isBn
                ? "খামারি, জেলা বা উপজেলা খুঁজুন..."
                : "Search producer, district, or upazila..."
            }
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white border border-stone-200 text-sm focus:outline-none focus:border-[#058E63]"
          />
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-400 text-sm">
            <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
            <span>{isBn ? "লোড হচ্ছে..." : "Loading verified sources..."}</span>
          </div>
        ) : filteredDirectory.length === 0 ? (
          <div className="bg-white rounded-3xl border border-stone-200/80 p-12 text-center space-y-3">
            <Sprout className="w-10 h-10 mx-auto text-emerald-300" />
            <h2 className="text-lg font-extrabold text-stone-900">
              {isBn
                ? "শীঘ্রই আরও ভেরিফায়েড গ্রামীণ সোর্স যুক্ত হচ্ছে"
                : "Verified Village Sources Coming Soon"}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 max-w-md mx-auto">
              {isBn
                ? "আপনি কি খাঁটি ঘি, খেজুরের গুড় বা দেশি ডিমের উৎপাদক? আজই সোর্স হিসেবে আবেদন করুন।"
                : "Are you a rural producer of pure ghee, date-palm jaggery, or farm eggs? Apply today to join Sadhyer Bazar."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredDirectory.map((src) => {
              const displayName = pick(src.fullName, src.fullNameBn);
              const displayBusiness = pick(src.businessName, src.businessNameBn);
              const prodCount = productCountBySourceId[src.id] || 0;
              return (
                <LocaleLink
                  key={src.id}
                  href={`/sources/${src.slug}`}
                  className="group bg-white rounded-3xl border border-stone-200/80 hover:border-emerald-300 hover:shadow-md p-5 transition flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    {src.profilePhotoUrl ? (
                      <img
                        src={src.profilePhotoUrl}
                        alt={displayName}
                        className="w-14 h-14 rounded-2xl object-cover border border-emerald-100 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-[#045D41] font-black text-lg flex items-center justify-center shrink-0">
                        {(displayName || "S").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#046245] text-[10px] font-extrabold">
                        <ShieldCheck className="w-3 h-3 text-[#058E63]" />
                        <span>{isBn ? "ভেরিফায়েড সোর্স" : "Verified Source"}</span>
                      </span>
                      <h2 className="text-sm font-extrabold text-stone-900 group-hover:text-[#058E63] truncate">
                        {displayBusiness || displayName}
                      </h2>
                      <p className="text-xs text-stone-600 flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 text-[#058E63] shrink-0" />
                        <span>
                          {src.upazila}, {src.district}
                        </span>
                      </p>
                      {((src.reviewCount ?? 0) > 0 ||
                        (src.verifiedDeliveries ?? 0) > 0) && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                          {(src.reviewCount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 font-extrabold text-amber-800">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              <span>
                                {toDigits((src.avgRating ?? 0).toFixed(1))} ({formatNumber(src.reviewCount ?? 0)})
                              </span>
                            </span>
                          )}
                          {(src.verifiedDeliveries ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 font-bold text-[#046245]">
                              <CheckCircle2 className="w-3 h-3 text-[#058E63]" />
                              <span>
                                {formatNumber(src.verifiedDeliveries ?? 0)}{" "}
                                {isBn ? "ডেলিভারি" : "deliveries"}
                              </span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs">
                    <span className="text-stone-500 font-semibold">
                      {prodCount}{" "}
                      {isBn ? "টি প্রকাশিত পণ্য" : "published products"}
                    </span>
                    <span className="font-extrabold text-[#058E63] group-hover:translate-x-0.5 transition">
                      {isBn ? "প্রোফাইল দেখুন →" : "View Profile →"}
                    </span>
                  </div>
                </LocaleLink>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function SourcesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#058E63]" />
        </div>
      }
    >
      <SourcesPageInner />
    </Suspense>
  );
}
