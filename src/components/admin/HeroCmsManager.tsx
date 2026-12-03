"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Sparkles,
  Plus,
  Edit3,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Calendar,
  Upload,
  Check,
  AlertCircle,
  Loader2,
  RotateCcw,
  Layers,
  Sliders,
  X,
  ChevronRight,
  Clock,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import {
  HERO_ICON_KEYS,
  HERO_IMAGE_POSITIONS,
  HERO_MAX_SLIDES,
  type HeroIconKey,
  type HeroImagePosition,
  type HeroSettingsInput,
  type HeroSlideInput,
} from "@/lib/hero/schema";
import {
  BUILT_IN_HERO_IMAGES,
  listHeroUploads,
  uploadHeroImage,
  type HeroUploadedFile,
} from "@/services/heroApi";
import {
  heroSlideState,
  applyHeroPlaceholders,
  type HeroSlideState,
} from "@/lib/hero/content";
import HeroSlider, { renderHeroIcon } from "@/components/storefront/HeroSlider";
import {
  BilingualFieldTabs,
  LocalePreviewToggle,
} from "@/components/admin/BilingualFieldTabs";
import type { Locale } from "@/i18n/config";
import { pickText } from "@/i18n/pick";
import { formatNumber } from "@/i18n/format";
import type { HeroSlide, HeroSettings, HeroTrustItem } from "@/types";

const QUICK_CTA_LINKS = [
  { label: "Pre-Orders (Fresh Fish)", value: "/pre-orders" },
  { label: "All Products", value: "/shop" },
  { label: "Ghee & Dairy", value: "/shop?category=ghee-and-dairy" },
  { label: "Deshi Poultry & Eggs", value: "/shop?category=deshi-meat-poultry" },
  { label: "Rice & Honey", value: "/shop?category=organic-rice-honey" },
];

function getStatusBadge(state: HeroSlideState) {
  switch (state) {
    case "live":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
          Live on Storefront
        </span>
      );
    case "scheduled":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-blue-100 text-blue-800 border border-blue-300">
          <Calendar className="w-3 h-3 text-blue-600" />
          Scheduled Campaign
        </span>
      );
    case "expired":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-stone-100 text-stone-600 border border-stone-300">
          <Clock className="w-3 h-3 text-stone-500" />
          Campaign Expired
        </span>
      );
    case "hidden":
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
          <EyeOff className="w-3 h-3 text-amber-600" />
          Hidden (Inactive)
        </span>
      );
  }
}

function ensureAlignedTrustItems(
  base: HeroTrustItem[],
  en: HeroTrustItem[] | undefined
): HeroTrustItem[] {
  return base.map((item, idx) => ({
    icon: en?.[idx]?.icon || item.icon,
    title: en?.[idx]?.title || "",
    subtitle: en?.[idx]?.subtitle || "",
  }));
}

export default function HeroCmsManager() {
  const {
    heroSlides,
    heroSettings,
    settings,
    saveHeroSlide,
    deleteHeroSlide,
    reorderHeroSlides,
    setHeroSlideActive,
    saveHeroSettings,
    resetHeroDefaults,
    showToast,
  } = useStore();

  // Active section view inside Hero tab
  const [activeSection, setActiveSection] = useState<
    "slides" | "settings" | "preview"
  >("slides");
  const [previewLocale, setPreviewLocale] = useState<Locale>("en");
  const [settingsLang, setSettingsLang] = useState<Locale>("en");

  // Slide Add / Edit Modal state
  const [isSlideModalOpen, setIsSlideModalOpen] = useState(false);
  const [editingSlide, setEditingSlide] = useState<HeroSlide | null>(null);
  const [slideLang, setSlideLang] = useState<Locale>("en");

  // Slide Form Fields (Shared + EN + BN)
  const [slideImageUrl, setSlideImageUrl] = useState<string>(
    "/images/banners/hero-jamuna-river-dawn.jpg"
  );
  const [slideImageUrlEn, setSlideImageUrlEn] = useState<string>("");
  const [imageSourceTab, setImageSourceTab] = useState<
    "presets" | "upload" | "gallery" | "custom"
  >("presets");
  const [slideImagePosition, setSlideImagePosition] =
    useState<HeroImagePosition>("center");
  const [slideImageAlt, setSlideImageAlt] = useState<string>("");
  const [slideImageAltEn, setSlideImageAltEn] = useState<string>("");
  const [slideBadgeText, setSlideBadgeText] = useState<string>(
    "যমুনার মোহনা থেকে সরাসরি"
  );
  const [slideBadgeTextEn, setSlideBadgeTextEn] = useState<string>(
    "Direct from Jamuna River Basin"
  );
  const [slideBadgeIcon, setSlideBadgeIcon] = useState<HeroIconKey>("fish");
  const [slideTitle, setSlideTitle] = useState<string>("");
  const [slideTitleEn, setSlideTitleEn] = useState<string>("");
  const [slideSubtitle, setSlideSubtitle] = useState<string>("");
  const [slideSubtitleEn, setSlideSubtitleEn] = useState<string>("");
  const [slideCtaText, setSlideCtaText] = useState<string>(
    "তাজা মাছ প্রি-অর্ডার করুন"
  );
  const [slideCtaTextEn, setSlideCtaTextEn] = useState<string>(
    "Pre-Order Fresh Fish"
  );
  const [slideCtaLink, setSlideCtaLink] = useState<string>("/pre-orders");
  const [slideIsActive, setSlideIsActive] = useState<boolean>(true);
  const [slideStartsAt, setSlideStartsAt] = useState<string>("");
  const [slideEndsAt, setSlideEndsAt] = useState<string>("");

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [storageGallery, setStorageGallery] = useState<HeroUploadedFile[]>([]);
  const [loadingGallery, setLoadingGallery] = useState<boolean>(false);

  // Saving state
  const [isSavingSlide, setIsSavingSlide] = useState<boolean>(false);

  // Delete modal confirmation
  const [deletingSlide, setDeletingSlide] = useState<HeroSlide | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Reset defaults confirmation modal
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<boolean>(false);

  // Hero Global Settings state
  const [settingsForm, setSettingsForm] = useState<HeroSettings>(() => ({
    ...heroSettings,
    trustItemsEn: ensureAlignedTrustItems(
      heroSettings.trustItems,
      heroSettings.trustItemsEn
    ),
  }));
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);

  useEffect(() => {
    setSettingsForm({
      ...heroSettings,
      trustItemsEn: ensureAlignedTrustItems(
        heroSettings.trustItems,
        heroSettings.trustItemsEn
      ),
    });
  }, [heroSettings]);

  // Load storage gallery when switching to gallery tab
  useEffect(() => {
    if (imageSourceTab === "gallery") {
      setLoadingGallery(true);
      listHeroUploads()
        .then((files) => setStorageGallery(files))
        .catch(() => {})
        .finally(() => setLoadingGallery(false));
    }
  }, [imageSourceTab]);

  // Open modal for Create
  const handleOpenCreateSlide = () => {
    setEditingSlide(null);
    setSlideLang("en");
    setSlideImageUrl("/images/banners/hero-jamuna-river-dawn.jpg");
    setSlideImageUrlEn("");
    setImageSourceTab("presets");
    setSlideImagePosition("center");
    setSlideImageAlt("");
    setSlideImageAltEn("");
    setSlideBadgeText("যমুনার মোহনা থেকে সরাসরি");
    setSlideBadgeTextEn("Direct from Jamuna River Basin");
    setSlideBadgeIcon("fish");
    setSlideTitle("");
    setSlideTitleEn("");
    setSlideSubtitle("");
    setSlideSubtitleEn("");
    setSlideCtaText("তাজা মাছ প্রি-অর্ডার করুন");
    setSlideCtaTextEn("Pre-Order Fresh Fish");
    setSlideCtaLink("/pre-orders");
    setSlideIsActive(true);
    setSlideStartsAt("");
    setSlideEndsAt("");
    setUploadError(null);
    setIsSlideModalOpen(true);
  };

  // Open modal for Edit
  const handleOpenEditSlide = (slide: HeroSlide) => {
    setEditingSlide(slide);
    setSlideLang("en");
    setSlideImageUrl(slide.imageUrl);
    setSlideImageUrlEn(slide.imageUrlEn || "");
    const isPreset = BUILT_IN_HERO_IMAGES.some((p) => p.url === slide.imageUrl);
    setImageSourceTab(
      isPreset
        ? "presets"
        : slide.imageUrl.startsWith("http")
        ? "gallery"
        : "custom"
    );
    setSlideImagePosition(slide.imagePosition || "center");
    setSlideImageAlt(slide.imageAlt || "");
    setSlideImageAltEn(slide.imageAltEn || "");
    setSlideBadgeText(slide.badgeText || "");
    setSlideBadgeTextEn(slide.badgeTextEn || "");
    setSlideBadgeIcon(slide.badgeIcon || "sparkles");
    setSlideTitle(slide.title || "");
    setSlideTitleEn(slide.titleEn || "");
    setSlideSubtitle(slide.subtitle || "");
    setSlideSubtitleEn(slide.subtitleEn || "");
    setSlideCtaText(slide.ctaText || "");
    setSlideCtaTextEn(slide.ctaTextEn || "");
    setSlideCtaLink(slide.ctaLink || "");
    setSlideIsActive(slide.isActive);
    setSlideStartsAt(slide.startsAt ? slide.startsAt.slice(0, 16) : "");
    setSlideEndsAt(slide.endsAt ? slide.endsAt.slice(0, 16) : "");
    setUploadError(null);
    setIsSlideModalOpen(true);
  };

  // Handle local image file upload
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setUploadError(null);
    try {
      const res = await uploadHeroImage(file);
      if (res.ok) {
        setSlideImageUrl(res.url);
        showToast("Image uploaded and optimized to WebP successfully!");
      } else {
        setUploadError(res.error);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Submit slide form
  const handleSaveSlideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedBnTitle = slideTitle.trim() || slideTitleEn.trim();
    if (!resolvedBnTitle) {
      showToast("Please enter at least one slide title (English or Bangla).");
      return;
    }
    if (!slideImageUrl.trim()) {
      showToast("Please select or upload a banner image.");
      return;
    }
    if (
      (slideCtaText.trim() || slideCtaTextEn.trim()) &&
      !slideCtaLink.trim()
    ) {
      showToast("Please provide a button link for the CTA button.");
      return;
    }

    setIsSavingSlide(true);
    try {
      const payload: HeroSlideInput = {
        id: editingSlide ? editingSlide.id : undefined,
        imageUrl: slideImageUrl.trim(),
        imageUrlEn: slideImageUrlEn.trim(),
        imageAlt: slideImageAlt.trim(),
        imageAltEn: slideImageAltEn.trim(),
        imagePosition: slideImagePosition,
        badgeText: slideBadgeText.trim(),
        badgeTextEn: slideBadgeTextEn.trim(),
        badgeIcon: slideBadgeIcon,
        title: resolvedBnTitle,
        titleEn: slideTitleEn.trim(),
        subtitle: slideSubtitle.trim(),
        subtitleEn: slideSubtitleEn.trim(),
        ctaText: slideCtaText.trim(),
        ctaTextEn: slideCtaTextEn.trim(),
        ctaLink: slideCtaLink.trim(),
        isActive: slideIsActive,
        startsAt: slideStartsAt ? new Date(slideStartsAt).toISOString() : null,
        endsAt: slideEndsAt ? new Date(slideEndsAt).toISOString() : null,
      };

      const res = await saveHeroSlide(payload);
      if (res.success) {
        setIsSlideModalOpen(false);
      }
    } finally {
      setIsSavingSlide(false);
    }
  };

  // Handle slide deletion
  const handleConfirmDelete = async () => {
    if (!deletingSlide) return;
    setIsDeleting(true);
    try {
      await deleteHeroSlide(deletingSlide.id);
      setDeletingSlide(null);
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle reorder move
  const handleMoveSlide = async (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= heroSlides.length) return;

    const newSlides = [...heroSlides];
    const [moved] = newSlides.splice(index, 1);
    newSlides.splice(targetIndex, 0, moved);

    const ids = newSlides.map((s) => s.id);
    await reorderHeroSlides(ids);
  };

  // Handle reset to factory defaults
  const handleConfirmReset = async () => {
    setIsResetting(true);
    try {
      await resetHeroDefaults();
      setIsResetConfirmOpen(false);
    } finally {
      setIsResetting(false);
    }
  };

  // Handle saving hero global settings
  const handleSaveSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      const cleanedTrustItemsEn = (settingsForm.trustItemsEn || [])
        .map((item, idx) => ({
          icon: item.icon || settingsForm.trustItems[idx]?.icon || "sparkles",
          title: item.title.trim(),
          subtitle: item.subtitle.trim(),
        }))
        .filter((item) => item.title.length > 0);

      const payload: HeroSettingsInput = {
        showHeadline: settingsForm.showHeadline,
        headline: settingsForm.headline.trim(),
        headlineEn: (settingsForm.headlineEn || "").trim(),
        subheadline: settingsForm.subheadline.trim(),
        subheadlineEn: (settingsForm.subheadlineEn || "").trim(),
        showGuarantee: settingsForm.showGuarantee,
        guaranteeText: settingsForm.guaranteeText.trim(),
        guaranteeTextEn: (settingsForm.guaranteeTextEn || "").trim(),
        showCounter: settingsForm.showCounter,
        autoplay: settingsForm.autoplay,
        autoplaySeconds: Number(settingsForm.autoplaySeconds) || 4.5,
        showTrustItems: settingsForm.showTrustItems,
        trustItems: settingsForm.trustItems,
        trustItemsEn: cleanedTrustItemsEn,
      };
      await saveHeroSettings(payload);
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Live preview slide for modal preview card
  const modalPreviewSlide = useMemo(() => {
    const useEn = slideLang === "en";
    return {
      imageUrl: (useEn && slideImageUrlEn.trim()) || slideImageUrl,
      badgeText: useEn
        ? slideBadgeTextEn || slideBadgeText
        : slideBadgeText || slideBadgeTextEn,
      badgeIcon: slideBadgeIcon,
      title: useEn
        ? slideTitleEn || "Dawn-Caught Fresh Jamuna River Fish"
        : slideTitle || "ভোরবেলা ধরা যমুনার তাজা নদীর মাছ",
      subtitle: useEn
        ? slideSubtitleEn ||
          "100% Formalin & Chemical Free • Delivered Chilled Straight to Your Door"
        : slideSubtitle ||
          "ফরমালিন ও রাসায়নিকমুক্ত • নদী থেকে সরাসরি আপনার ঘরে",
      ctaText: useEn
        ? slideCtaTextEn || "Pre-Order Fresh Fish"
        : slideCtaText || "তাজা মাছ প্রি-অর্ডার করুন",
    };
  }, [
    slideLang,
    slideImageUrl,
    slideImageUrlEn,
    slideBadgeText,
    slideBadgeTextEn,
    slideBadgeIcon,
    slideTitle,
    slideTitleEn,
    slideSubtitle,
    slideSubtitleEn,
    slideCtaText,
    slideCtaTextEn,
  ]);

  const previewHeadline = pickText(
    previewLocale,
    heroSettings.headlineEn,
    heroSettings.headline
  );
  const previewSubheadline = pickText(
    previewLocale,
    heroSettings.subheadlineEn,
    heroSettings.subheadline
  );
  const previewTrustItems =
    previewLocale === "en" &&
    heroSettings.trustItemsEn &&
    heroSettings.trustItemsEn.length > 0
      ? heroSettings.trustItemsEn
      : heroSettings.trustItems;

  return (
    <div className="space-y-6">
      {/* Top Banner & Quick Metrics */}
      <div className="bg-gradient-to-br from-[#0F3D2E] to-emerald-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-amber-300 text-xs font-bold mb-2">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Storefront Hero Carousel CMS</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                Hero Slider &amp; Banner Control
              </h2>
              <p className="text-xs sm:text-sm text-emerald-200/90 max-w-2xl mt-1">
                Manage homepage banners, photography, bilingual English &amp;
                Bangla headlines, promo badges, and CTAs dynamically. Changes
                sync live to both /en and /bn storefronts.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleOpenCreateSlide}
                className="px-4 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-lg transition active:scale-95 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Slide</span>
              </button>

              <button
                type="button"
                onClick={() => setIsResetConfirmOpen(true)}
                className="px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                title="Restore default 4 photography slides & bilingual copy"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Factory Reset</span>
              </button>
            </div>
          </div>

          {/* Quick Stat Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xs">
              <span className="text-emerald-300 font-semibold block text-[11px]">
                Total Slides
              </span>
              <strong className="text-xl font-extrabold text-white mt-0.5 block">
                {heroSlides.length} / {HERO_MAX_SLIDES}
              </strong>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xs">
              <span className="text-emerald-300 font-semibold block text-[11px]">
                Active Slides
              </span>
              <strong className="text-xl font-extrabold text-white mt-0.5 block">
                {heroSlides.filter((s) => s.isActive).length}
              </strong>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xs">
              <span className="text-emerald-300 font-semibold block text-[11px]">
                Autoplay Speed
              </span>
              <strong className="text-xl font-extrabold text-white mt-0.5 block">
                {heroSettings.autoplay
                  ? `${heroSettings.autoplaySeconds}s`
                  : "Manual"}
              </strong>
            </div>
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-xs">
              <span className="text-emerald-300 font-semibold block text-[11px]">
                Trust Highlights
              </span>
              <strong className="text-xl font-extrabold text-white mt-0.5 block">
                {heroSettings.trustItems?.length || 4} Items
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex border-b border-stone-200 gap-2">
        <button
          type="button"
          onClick={() => setActiveSection("slides")}
          className={`pb-3 px-4 font-bold text-xs sm:text-sm border-b-2 transition flex items-center gap-2 cursor-pointer ${
            activeSection === "slides"
              ? "border-[#0F3D2E] text-[#0F3D2E]"
              : "border-transparent text-stone-500 hover:text-stone-800"
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Banner Slides ({heroSlides.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection("settings")}
          className={`pb-3 px-4 font-bold text-xs sm:text-sm border-b-2 transition flex items-center gap-2 cursor-pointer ${
            activeSection === "settings"
              ? "border-[#0F3D2E] text-[#0F3D2E]"
              : "border-transparent text-stone-500 hover:text-stone-800"
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>Headline &amp; Trust Settings</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection("preview")}
          className={`pb-3 px-4 font-bold text-xs sm:text-sm border-b-2 transition flex items-center gap-2 cursor-pointer ${
            activeSection === "preview"
              ? "border-[#0F3D2E] text-[#0F3D2E]"
              : "border-transparent text-stone-500 hover:text-stone-800"
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>Live Storefront Preview</span>
        </button>
      </div>

      {/* SECTION 1: SLIDES LIST */}
      {activeSection === "slides" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>
              Reorder slides using the arrow controls. Top slides appear first
              on the storefront.
            </span>
            <span className="font-semibold text-stone-700">
              Supports up to {HERO_MAX_SLIDES} slides
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {heroSlides.map((slide, idx) => {
              const state = heroSlideState(slide);
              const hasEn = Boolean(slide.titleEn?.trim());
              const hasBn = Boolean(slide.title?.trim());
              return (
                <div
                  key={slide.id}
                  className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-xs transition hover:shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
                    slide.isActive
                      ? "border-stone-200"
                      : "border-amber-200 bg-amber-50/20 opacity-80"
                  }`}
                >
                  {/* Left: Thumbnail & Content Info */}
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div className="relative w-28 h-20 sm:w-36 sm:h-24 rounded-xl overflow-hidden bg-stone-900 shrink-0 border border-stone-200 shadow-xs">
                      <img
                        src={slide.imageUrl}
                        alt={slide.imageAltEn || slide.imageAlt || slide.title}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-stone-950/70 text-white font-mono text-[10px] font-bold">
                        #{idx + 1}
                      </span>
                    </div>

                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {getStatusBadge(state)}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            hasEn
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                          }`}
                        >
                          EN {hasEn ? "✓" : "Missing"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            hasBn
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                          }`}
                        >
                          BN {hasBn ? "✓" : "Missing"}
                        </span>

                        {(slide.badgeTextEn || slide.badgeText) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                            {renderHeroIcon(
                              slide.badgeIcon,
                              "w-3 h-3 text-amber-700"
                            )}
                            <span>{slide.badgeTextEn || slide.badgeText}</span>
                          </span>
                        )}
                      </div>

                      <h3 className="font-extrabold text-stone-900 text-sm sm:text-base truncate">
                        {slide.titleEn || slide.title}
                      </h3>

                      {slide.title && slide.titleEn && (
                        <p className="text-xs text-stone-500 truncate">
                          BN: {slide.title}
                        </p>
                      )}

                      {(slide.ctaTextEn || slide.ctaText) && (
                        <div className="text-[11px] text-stone-400 flex items-center gap-2 pt-0.5">
                          <span className="text-[#C83E2B] font-bold">
                            CTA: {slide.ctaTextEn || slide.ctaText}
                          </span>
                          <span>→</span>
                          <span className="font-mono">{slide.ctaLink}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex items-center gap-1.5 self-end md:self-center shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-stone-100 w-full md:w-auto justify-end">
                    <div className="flex items-center bg-stone-100 rounded-xl p-0.5">
                      <button
                        type="button"
                        onClick={() => handleMoveSlide(idx, "up")}
                        disabled={idx === 0}
                        className="p-1.5 text-stone-600 hover:text-stone-950 disabled:opacity-30 disabled:hover:text-stone-600 transition cursor-pointer"
                        title="Move Up"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveSlide(idx, "down")}
                        disabled={idx === heroSlides.length - 1}
                        className="p-1.5 text-stone-600 hover:text-stone-950 disabled:opacity-30 disabled:hover:text-stone-600 transition cursor-pointer"
                        title="Move Down"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setHeroSlideActive(slide.id, !slide.isActive)
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                        slide.isActive
                          ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          : "bg-amber-50 text-amber-800 hover:bg-amber-100"
                      }`}
                      title={
                        slide.isActive ? "Hide this slide" : "Publish this slide"
                      }
                    >
                      {slide.isActive ? (
                        <>
                          <Eye className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Active</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-amber-600" />
                          <span>Hidden</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEditSlide(slide)}
                      className="p-2 text-stone-600 hover:text-[#0F3D2E] hover:bg-emerald-50 rounded-xl transition cursor-pointer"
                      title="Edit slide contents"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingSlide(slide)}
                      className="p-2 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                      title="Delete slide"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 2: HERO HEADLINE & TRUST SETTINGS */}
      {activeSection === "settings" && (
        <form
          onSubmit={handleSaveSettingsSubmit}
          className="space-y-6 bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 shadow-xs"
        >
          <div>
            <h3 className="text-lg font-extrabold text-stone-900">
              Hero Headline &amp; Global Configuration
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Customize the main SEO H1 headline, guarantee badge, slider
              behavior, and the 4 trust highlight cards in both English and
              Bangla.
            </p>
          </div>

          <BilingualFieldTabs
            activeLang={settingsLang}
            onChange={setSettingsLang}
            enComplete={Boolean(settingsForm.headlineEn?.trim())}
            bnComplete={Boolean(settingsForm.headline?.trim())}
            label="Settings Copy Language"
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top H1 Headline Control */}
            <div className="space-y-4 p-5 rounded-2xl bg-stone-50 border border-stone-200">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-stone-800 flex items-center gap-2">
                  <span>
                    Main H1 Headline Section (
                    {settingsLang === "en" ? "English" : "Bangla"})
                  </span>
                </label>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.showHeadline}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        showHeadline: e.target.checked,
                      }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#0F3D2E]" />
                </label>
              </div>

              {settingsForm.showHeadline && (
                <div className="space-y-3 pt-2">
                  {settingsLang === "en" ? (
                    <>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          H1 Title (English, max 180 chars)
                        </label>
                        <input
                          type="text"
                          maxLength={180}
                          value={settingsForm.headlineEn || ""}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({
                              ...prev,
                              headlineEn: e.target.value,
                            }))
                          }
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                          placeholder="Sadhyer Bazar — Fresh Jamuna River Fish, Pure Gawa Ghee & Bogura Doi"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Sub-headline (English, max 260 chars)
                        </label>
                        <input
                          type="text"
                          maxLength={260}
                          value={settingsForm.subheadlineEn || ""}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({
                              ...prev,
                              subheadlineEn: e.target.value,
                            }))
                          }
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                          placeholder="100% Chemical & Formalin Free • Direct from River & Rural Farms"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          H1 Title (Bangla, max 160 chars)
                        </label>
                        <input
                          type="text"
                          maxLength={160}
                          value={settingsForm.headline}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({
                              ...prev,
                              headline: e.target.value,
                            }))
                          }
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                          placeholder="সাধ্যের বাজার — যমুনা নদীর তাজা দেশি মাছ..."
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-600 mb-1">
                          Sub-headline (Bangla, max 240 chars)
                        </label>
                        <input
                          type="text"
                          maxLength={240}
                          value={settingsForm.subheadline}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({
                              ...prev,
                              subheadline: e.target.value,
                            }))
                          }
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                          placeholder="১০০% কেমিক্যাল ও ফরমালিনমুক্ত • নদী ও প্রান্তিক খামার থেকে সরাসরি..."
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Slider Behavior & Guarantee Badge */}
            <div className="space-y-4 p-5 rounded-2xl bg-stone-50 border border-stone-200">
              <label className="text-xs font-bold text-stone-800 block">
                Slider Controls &amp; Guarantee Badge
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center justify-between p-3 rounded-xl bg-white border border-stone-200 text-xs font-semibold cursor-pointer">
                  <span>Enable Autoplay</span>
                  <input
                    type="checkbox"
                    checked={settingsForm.autoplay}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        autoplay: e.target.checked,
                      }))
                    }
                    className="accent-[#0F3D2E]"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl bg-white border border-stone-200 text-xs font-semibold cursor-pointer">
                  <span>Show Slide Counter (01/04)</span>
                  <input
                    type="checkbox"
                    checked={settingsForm.showCounter}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        showCounter: e.target.checked,
                      }))
                    }
                    className="accent-[#0F3D2E]"
                  />
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-bold text-stone-600">
                    Slide Interval Speed
                  </span>
                  <span className="font-bold text-[#0F3D2E] font-mono">
                    {settingsForm.autoplaySeconds}s
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={12}
                  step={0.5}
                  value={settingsForm.autoplaySeconds}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      autoplaySeconds: parseFloat(e.target.value) || 4.5,
                    }))
                  }
                  className="w-full accent-[#0F3D2E]"
                />
              </div>

              <div className="pt-2 border-t border-stone-200">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-stone-700">
                    Top Guarantee Badge (
                    {settingsLang === "en" ? "English" : "Bangla"})
                  </label>
                  <input
                    type="checkbox"
                    checked={settingsForm.showGuarantee}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        showGuarantee: e.target.checked,
                      }))
                    }
                    className="accent-[#0F3D2E]"
                  />
                </div>
                {settingsForm.showGuarantee &&
                  (settingsLang === "en" ? (
                    <input
                      type="text"
                      maxLength={80}
                      value={settingsForm.guaranteeTextEn || ""}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          guaranteeTextEn: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                      placeholder="100% Natural & Formalin Free"
                    />
                  ) : (
                    <input
                      type="text"
                      maxLength={60}
                      value={settingsForm.guaranteeText}
                      onChange={(e) =>
                        setSettingsForm((prev) => ({
                          ...prev,
                          guaranteeText: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                      placeholder="১০০% প্রাকৃতিক ও ফরমালিনমুক্ত"
                    />
                  ))}
              </div>
            </div>
          </div>

          {/* Trust Items Editor */}
          <div className="space-y-4 pt-4 border-t border-stone-200">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-stone-900">
                  Trust Highlights Strip (
                  {settingsLang === "en" ? "English" : "Bangla"})
                </h4>
                <p className="text-xs text-stone-500">
                  Supports{" "}
                  <code className="text-[#0F3D2E] font-bold">
                    {"{insideDhakaFee}"}
                  </code>{" "}
                  and{" "}
                  <code className="text-[#0F3D2E] font-bold">
                    {"{outsideDhakaFee}"}
                  </code>{" "}
                  placeholders automatically formatted per language.
                </p>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-stone-700 cursor-pointer shrink-0">
                <span>Show Trust Strip</span>
                <input
                  type="checkbox"
                  checked={settingsForm.showTrustItems}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      showTrustItems: e.target.checked,
                    }))
                  }
                  className="accent-[#0F3D2E]"
                />
              </label>
            </div>

            {settingsForm.showTrustItems && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {settingsForm.trustItems.map((bnItem, idx) => {
                  const enItem = settingsForm.trustItemsEn?.[idx] || {
                    icon: bnItem.icon,
                    title: "",
                    subtitle: "",
                  };
                  const activeItem = settingsLang === "en" ? enItem : bnItem;

                  return (
                    <div
                      key={idx}
                      className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[11px] text-stone-400">
                          Card #{idx + 1}
                        </span>
                        <select
                          value={bnItem.icon}
                          onChange={(e) => {
                            const icon = e.target.value as HeroIconKey;
                            setSettingsForm((prev) => {
                              const nextBn = [...prev.trustItems];
                              nextBn[idx] = { ...nextBn[idx], icon };
                              const nextEn = ensureAlignedTrustItems(
                                nextBn,
                                prev.trustItemsEn
                              );
                              nextEn[idx] = { ...nextEn[idx], icon };
                              return {
                                ...prev,
                                trustItems: nextBn,
                                trustItemsEn: nextEn,
                              };
                            });
                          }}
                          className="text-xs px-2 py-1 rounded-lg bg-white border border-stone-200 focus:outline-none"
                        >
                          {HERO_ICON_KEYS.map((key) => (
                            <option key={key} value={key}>
                              {key}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase">
                          Title ({settingsLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={activeItem.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSettingsForm((prev) => {
                              if (settingsLang === "en") {
                                const nextEn = ensureAlignedTrustItems(
                                  prev.trustItems,
                                  prev.trustItemsEn
                                );
                                nextEn[idx] = { ...nextEn[idx], title: val };
                                return { ...prev, trustItemsEn: nextEn };
                              }
                              const nextBn = [...prev.trustItems];
                              nextBn[idx] = { ...nextBn[idx], title: val };
                              return { ...prev, trustItems: nextBn };
                            });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 text-xs font-bold focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-stone-500 uppercase">
                          Subtitle ({settingsLang.toUpperCase()})
                        </label>
                        <input
                          type="text"
                          maxLength={100}
                          value={activeItem.subtitle}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSettingsForm((prev) => {
                              if (settingsLang === "en") {
                                const nextEn = ensureAlignedTrustItems(
                                  prev.trustItems,
                                  prev.trustItemsEn
                                );
                                nextEn[idx] = { ...nextEn[idx], subtitle: val };
                                return { ...prev, trustItemsEn: nextEn };
                              }
                              const nextBn = [...prev.trustItems];
                              nextBn[idx] = { ...nextBn[idx], subtitle: val };
                              return { ...prev, trustItems: nextBn };
                            });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 text-xs text-stone-600 focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-4 border-t border-stone-200">
            <button
              type="submit"
              disabled={isSavingSettings}
              className="px-6 py-3 rounded-2xl bg-[#0F3D2E] hover:bg-emerald-950 text-white font-bold text-sm shadow-md transition cursor-pointer flex items-center gap-2"
            >
              {isSavingSettings ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Save Headline &amp; Trust Settings</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* SECTION 3: LIVE PREVIEW */}
      {activeSection === "preview" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-stone-200">
            <span className="text-xs font-bold text-stone-600">
              Switch storefront preview language to inspect EN and BN rendering:
            </span>
            <LocalePreviewToggle
              value={previewLocale}
              onChange={setPreviewLocale}
            />
          </div>

          <div className="bg-[#0F3D2E] text-white p-6 sm:p-8 rounded-3xl space-y-4 shadow-xl">
            {heroSettings.showHeadline && (
              <div className="text-center space-y-1">
                <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                  {previewHeadline}
                </h1>
                {previewSubheadline && (
                  <p className="text-xs text-emerald-200/90">
                    {previewSubheadline}
                  </p>
                )}
              </div>
            )}

            <HeroSlider previewMode={true} previewLocale={previewLocale} />

            {heroSettings.showTrustItems && previewTrustItems.length > 0 && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-2 text-xs">
                {previewTrustItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="bg-emerald-950/60 border border-emerald-800/50 rounded-2xl p-3 flex items-center gap-3 shadow-xs"
                  >
                    <div className="w-9 h-9 rounded-xl bg-emerald-800/80 text-amber-300 flex items-center justify-center shrink-0">
                      {renderHeroIcon(item.icon, "w-4 h-4 text-emerald-300")}
                    </div>
                    <div>
                      <strong className="text-white block font-bold text-xs">
                        {item.title}
                      </strong>
                      {item.subtitle && (
                        <span className="text-emerald-200/80 text-[11px] block">
                          {applyHeroPlaceholders(
                            item.subtitle,
                            settings,
                            (n) => formatNumber(n, previewLocale)
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT SLIDE */}
      {isSlideModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-stone-200 space-y-6 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200">
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-stone-900">
                  {editingSlide ? "Edit Hero Slide" : "Add New Hero Banner Slide"}
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Configure banner image, English &amp; Bangla copy, offer
                  badge, and call-to-action button.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSlideModalOpen(false)}
                className="p-2 text-stone-400 hover:text-stone-800 rounded-full hover:bg-stone-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSlideSubmit} className="space-y-6">
              {/* IMAGE SELECTION BLOCK */}
              <div className="space-y-3">
                <label className="text-xs font-bold text-stone-800 block">
                  1. Banner Photography
                </label>

                <div className="flex flex-wrap gap-1.5 p-1 bg-stone-100 rounded-xl text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setImageSourceTab("presets")}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      imageSourceTab === "presets"
                        ? "bg-white text-stone-900 shadow-xs"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Preset Collection
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageSourceTab("upload")}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                      imageSourceTab === "upload"
                        ? "bg-white text-stone-900 shadow-xs"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageSourceTab("gallery")}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      imageSourceTab === "gallery"
                        ? "bg-white text-stone-900 shadow-xs"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Uploaded Gallery
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageSourceTab("custom")}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      imageSourceTab === "custom"
                        ? "bg-white text-stone-900 shadow-xs"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Custom Path / URL
                  </button>
                </div>

                {imageSourceTab === "presets" && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    {BUILT_IN_HERO_IMAGES.map((item) => {
                      const isSelected = slideImageUrl === item.url;
                      return (
                        <button
                          key={item.url}
                          type="button"
                          onClick={() => setSlideImageUrl(item.url)}
                          className={`group relative rounded-xl overflow-hidden aspect-video border-2 transition text-left cursor-pointer ${
                            isSelected
                              ? "border-[#0F3D2E] ring-2 ring-[#0F3D2E]/20"
                              : "border-stone-200 hover:border-stone-400"
                          }`}
                        >
                          <img
                            src={item.url}
                            alt={item.label}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-stone-950/80 p-1 text-[10px] text-white truncate">
                            {item.label}
                          </div>
                          {isSelected && (
                            <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0F3D2E] text-white flex items-center justify-center">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {imageSourceTab === "upload" && (
                  <div className="p-6 rounded-2xl border-2 border-dashed border-stone-300 hover:border-[#0F3D2E] bg-stone-50 transition text-center space-y-3">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={handleFileUpload}
                      className="hidden"
                      id="hero-image-file-input"
                    />
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#0F3D2E] flex items-center justify-center mx-auto">
                      {isUploading ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : (
                        <Upload className="w-6 h-6" />
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="hero-image-file-input"
                        className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-emerald-950 text-white font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 transition"
                      >
                        {isUploading
                          ? "Optimizing & Uploading..."
                          : "Choose Image from Device"}
                      </label>
                      <p className="text-[11px] text-stone-500 mt-2">
                        JPG, PNG, WebP, or AVIF (max 15 MB). Automatically
                        compressed to WebP.
                      </p>
                    </div>

                    {uploadError && (
                      <div className="p-2.5 rounded-xl bg-red-50 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{uploadError}</span>
                      </div>
                    )}
                  </div>
                )}

                {imageSourceTab === "gallery" && (
                  <div className="space-y-2">
                    {loadingGallery ? (
                      <div className="p-8 text-center text-xs text-stone-500 flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#0F3D2E]" />
                        <span>Loading gallery...</span>
                      </div>
                    ) : storageGallery.length === 0 ? (
                      <div className="p-8 rounded-2xl bg-stone-50 text-center text-xs text-stone-400">
                        No images uploaded to cloud storage yet. Use the Upload
                        Image tab to add one.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-48 overflow-y-auto p-1">
                        {storageGallery.map((file) => {
                          const isSelected = slideImageUrl === file.url;
                          return (
                            <button
                              key={file.url}
                              type="button"
                              onClick={() => setSlideImageUrl(file.url)}
                              className={`group relative rounded-xl overflow-hidden aspect-video border-2 transition text-left cursor-pointer ${
                                isSelected
                                  ? "border-[#0F3D2E] ring-2 ring-[#0F3D2E]/20"
                                  : "border-stone-200 hover:border-stone-400"
                              }`}
                            >
                              <img
                                src={file.url}
                                alt={file.name}
                                className="w-full h-full object-cover"
                              />
                              {isSelected && (
                                <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0F3D2E] text-white flex items-center justify-center">
                                  <Check className="w-3 h-3" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {imageSourceTab === "custom" && (
                  <div>
                    <input
                      type="text"
                      value={slideImageUrl}
                      onChange={(e) => setSlideImageUrl(e.target.value.trim())}
                      placeholder="/images/banners/... or https://..."
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2 text-xs">
                  <span className="font-bold text-stone-600">
                    Image Focus Position:
                  </span>
                  <div className="flex items-center gap-1 bg-stone-100 rounded-xl p-0.5">
                    {HERO_IMAGE_POSITIONS.map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => setSlideImagePosition(pos)}
                        className={`px-2.5 py-1 rounded-lg capitalize font-bold transition cursor-pointer text-xs ${
                          slideImagePosition === pos
                            ? "bg-white text-stone-900 shadow-xs"
                            : "text-stone-500 hover:text-stone-900"
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* CONTENT INPUTS WITH BILINGUAL TABS */}
              <div className="space-y-4 pt-4 border-t border-stone-200">
                <label className="text-xs font-bold text-stone-800 block">
                  2. Slide Content &amp; Copy (English &amp; Bangla)
                </label>

                <BilingualFieldTabs
                  activeLang={slideLang}
                  onChange={setSlideLang}
                  enComplete={Boolean(slideTitleEn.trim())}
                  bnComplete={Boolean(slideTitle.trim())}
                  label="Slide Language"
                />

                {/* Badge Row */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Badge Text ({slideLang === "en" ? "English" : "Bangla"})
                    </label>
                    {slideLang === "en" ? (
                      <input
                        type="text"
                        maxLength={80}
                        value={slideBadgeTextEn}
                        onChange={(e) => setSlideBadgeTextEn(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                        placeholder="Direct from Jamuna River Basin"
                      />
                    ) : (
                      <input
                        type="text"
                        maxLength={60}
                        value={slideBadgeText}
                        onChange={(e) => setSlideBadgeText(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                        placeholder="যমুনার মোহনা থেকে সরাসরি"
                      />
                    )}
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Badge Icon (Shared)
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-stone-900 text-amber-300 flex items-center justify-center shrink-0">
                        {renderHeroIcon(slideBadgeIcon)}
                      </div>
                      <select
                        value={slideBadgeIcon}
                        onChange={(e) =>
                          setSlideBadgeIcon(e.target.value as HeroIconKey)
                        }
                        className="w-full px-2.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                      >
                        {HERO_ICON_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {key}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Title */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">
                    Headline Title ({slideLang === "en" ? "English" : "Bangla"})
                    <span className="text-rose-500"> *</span>
                  </label>
                  {slideLang === "en" ? (
                    <input
                      type="text"
                      maxLength={140}
                      value={slideTitleEn}
                      onChange={(e) => setSlideTitleEn(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-sm font-extrabold focus:outline-none focus:border-[#0F3D2E]"
                      placeholder="Dawn-Caught Fresh Jamuna River Fish"
                    />
                  ) : (
                    <input
                      type="text"
                      maxLength={120}
                      value={slideTitle}
                      onChange={(e) => setSlideTitle(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-sm font-extrabold focus:outline-none focus:border-[#0F3D2E]"
                      placeholder="ভোরবেলা ধরা যমুনার তাজা নদীর মাছ"
                    />
                  )}
                </div>

                {/* Subtitle */}
                <div>
                  <label className="block text-[11px] font-bold text-stone-600 mb-1">
                    Subtitle ({slideLang === "en" ? "English" : "Bangla"})
                  </label>
                  {slideLang === "en" ? (
                    <textarea
                      rows={2}
                      maxLength={240}
                      value={slideSubtitleEn}
                      onChange={(e) => setSlideSubtitleEn(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E] resize-none"
                      placeholder="100% Formalin & Chemical Free • Delivered Chilled Straight to Your Home"
                    />
                  ) : (
                    <textarea
                      rows={2}
                      maxLength={220}
                      value={slideSubtitle}
                      onChange={(e) => setSlideSubtitle(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E] resize-none"
                      placeholder="ফরমালিন ও রাসায়নিকমুক্ত • নদী থেকে সরাসরি আপনার ঘরে"
                    />
                  )}
                </div>

                {/* CTA + Alt + Optional EN Image */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      CTA Button Text ({slideLang === "en" ? "English" : "Bangla"})
                    </label>
                    {slideLang === "en" ? (
                      <input
                        type="text"
                        maxLength={60}
                        value={slideCtaTextEn}
                        onChange={(e) => setSlideCtaTextEn(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs font-bold focus:outline-none focus:border-[#0F3D2E]"
                        placeholder="Pre-Order Fresh Fish"
                      />
                    ) : (
                      <input
                        type="text"
                        maxLength={40}
                        value={slideCtaText}
                        onChange={(e) => setSlideCtaText(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs font-bold focus:outline-none focus:border-[#0F3D2E]"
                        placeholder="তাজা মাছ প্রি-অর্ডার করুন"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      CTA Link URL (Locale-Neutral, e.g. /pre-orders)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={slideCtaLink}
                      onChange={(e) => setSlideCtaLink(e.target.value.trim())}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono focus:outline-none focus:border-[#0F3D2E]"
                      placeholder="/pre-orders or /shop"
                    />
                  </div>
                </div>

                {/* Image Alt & Optional EN Banner Override */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      SEO Image Alt ({slideLang === "en" ? "English" : "Bangla"})
                    </label>
                    {slideLang === "en" ? (
                      <input
                        type="text"
                        maxLength={220}
                        value={slideImageAltEn}
                        onChange={(e) => setSlideImageAltEn(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                        placeholder="Fresh Jamuna river fish caught at dawn"
                      />
                    ) : (
                      <input
                        type="text"
                        maxLength={200}
                        value={slideImageAlt}
                        onChange={(e) => setSlideImageAlt(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                        placeholder="ভোরবেলা ধরা যমুনার তাজা নদীর মাছ"
                      />
                    )}
                  </div>

                  {slideLang === "en" && (
                    <div>
                      <label className="block text-[11px] font-bold text-stone-600 mb-1">
                        Optional English-Only Banner Image URL
                      </label>
                      <input
                        type="text"
                        value={slideImageUrlEn}
                        onChange={(e) =>
                          setSlideImageUrlEn(e.target.value.trim())
                        }
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono focus:outline-none focus:border-[#0F3D2E]"
                        placeholder="Leave blank to reuse main image"
                      />
                    </div>
                  )}
                </div>

                {/* Quick CTA Presets */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[11px] text-stone-400 font-semibold mr-1">
                    Quick Links:
                  </span>
                  {QUICK_CTA_LINKS.map((link) => (
                    <button
                      key={link.value}
                      type="button"
                      onClick={() => setSlideCtaLink(link.value)}
                      className="px-2 py-0.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[10px] font-bold transition cursor-pointer"
                    >
                      {link.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* SCHEDULE & VISIBILITY */}
              <div className="space-y-3 pt-4 border-t border-stone-200">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-stone-800">
                    3. Scheduling &amp; Visibility
                  </label>
                  <label className="flex items-center gap-2 text-xs font-bold text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={slideIsActive}
                      onChange={(e) => setSlideIsActive(e.target.checked)}
                      className="accent-[#0F3D2E]"
                    />
                    <span>Active on Storefront</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-stone-50 border border-stone-200">
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      Start Date &amp; Time (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={slideStartsAt}
                      onChange={(e) => setSlideStartsAt(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none"
                    />
                    <span className="text-[10px] text-stone-400 block mt-0.5">
                      Leave blank to publish immediately
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                      End Date &amp; Time (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={slideEndsAt}
                      onChange={(e) => setSlideEndsAt(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none"
                    />
                    <span className="text-[10px] text-stone-400 block mt-0.5">
                      Automatically hides after expiry
                    </span>
                  </div>
                </div>
              </div>

              {/* INSTANT LIVE PREVIEW CARD */}
              <div className="space-y-2 pt-4 border-t border-stone-200">
                <label className="text-xs font-bold text-stone-700 block">
                  Live Card Preview ({slideLang === "en" ? "English" : "Bangla"})
                </label>
                <div className="relative w-full h-56 rounded-2xl overflow-hidden bg-stone-950 border border-stone-300 shadow-md">
                  <img
                    src={modalPreviewSlide.imageUrl}
                    alt={modalPreviewSlide.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/95 via-stone-950/40 to-transparent sm:bg-gradient-to-r sm:from-stone-950/90 sm:via-stone-950/40 sm:to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 sm:inset-y-0 sm:left-0 sm:w-3/5 p-4 sm:p-6 flex flex-col justify-end sm:justify-center text-left">
                    {modalPreviewSlide.badgeText && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-900/80 border border-white/20 text-amber-300 text-xs font-bold w-fit mb-1.5">
                        {renderHeroIcon(
                          modalPreviewSlide.badgeIcon,
                          "w-3 h-3 text-amber-300"
                        )}
                        <span>{modalPreviewSlide.badgeText}</span>
                      </div>
                    )}
                    <h4 className="text-base sm:text-lg font-extrabold text-white leading-snug drop-shadow-sm">
                      {modalPreviewSlide.title}
                    </h4>
                    {modalPreviewSlide.subtitle && (
                      <p className="text-[11px] text-emerald-100/90 mt-1 line-clamp-2">
                        {modalPreviewSlide.subtitle}
                      </p>
                    )}
                    {modalPreviewSlide.ctaText && (
                      <div className="pt-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#C83E2B] text-white text-[11px] font-bold shadow-md">
                          <span>{modalPreviewSlide.ctaText}</span>
                          <ChevronRight className="w-3 h-3" />
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ACTION FOOTER */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsSlideModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={isSavingSlide}
                  className="px-6 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-emerald-950 text-white font-extrabold text-xs shadow-md transition cursor-pointer flex items-center gap-2"
                >
                  {isSavingSlide ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>
                        {editingSlide ? "Save Slide Changes" : "Publish Slide"}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DELETE CONFIRMATION */}
      {deletingSlide && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-stone-900">
                Delete Hero Slide?
              </h3>
              <p className="text-xs text-stone-500 mt-1">
                Are you sure you want to permanently delete{" "}
                <strong>
                  &ldquo;{deletingSlide.titleEn || deletingSlide.title}&rdquo;
                </strong>
                ? Any associated uploaded image in cloud storage will also be
                cleaned up.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingSlide(null)}
                className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition cursor-pointer"
              >
                Keep Slide
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                {isDeleting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : null}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: FACTORY RESET CONFIRMATION */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <RotateCcw className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-stone-900">
                Restore Factory Defaults?
              </h3>
              <p className="text-xs text-stone-500 mt-1">
                This will replace custom hero slides with the 4 original
                high-resolution photography banners and bilingual English &amp;
                Bangla default copy.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsResetConfirmOpen(false)}
                className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                disabled={isResetting}
                className="px-4 py-2 rounded-xl bg-[#0F3D2E] hover:bg-emerald-950 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                {isResetting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : null}
                <span>Restore Defaults</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
