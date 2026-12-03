"use client";

import React, { useState, useRef, useMemo } from "react";
import {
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
  CheckCircle2,
  Loader2,
  RotateCcw,
  Sliders,
  X,
  Clock,
  Layers,
  MapPin,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import {
  DEPARTMENT_SECTION_KEYS,
  SECTION_LIMITS,
  type DepartmentSectionKey,
  type SectionBannerLayout,
  type SectionSlideInput,
  type SectionSliderSettingsInput,
} from "@/lib/sections/schema";
import { HERO_ICON_KEYS, type HeroIconKey } from "@/lib/hero/schema";
import {
  DEPARTMENT_METAS,
  DEFAULT_SECTION_SETTINGS,
  type SectionSlide,
} from "@/lib/sections/content";
import DepartmentSlider from "@/components/storefront/DepartmentSlider";
import { uploadSectionImage } from "@/services/sectionApi";
import {
  BilingualFieldTabs,
  LocalePreviewToggle,
} from "@/components/admin/BilingualFieldTabs";
import type { Locale } from "@/i18n/config";

const DEPARTMENT_PRESETS: Record<
  DepartmentSectionKey,
  { label: string; url: string }[]
> = {
  dept_jamuna_fish: [
    {
      label: "Jamuna Fishermen at Dawn",
      url: "/images/banners/jamuna-fisherman-banner.jpg",
    },
    {
      label: "River Sunrise Catch",
      url: "/images/banners/hero-jamuna-river-dawn.jpg",
    },
  ],
  dept_village_chicken: [
    {
      label: "Village Deshi Poultry Homestead",
      url: "/images/banners/village-chicken-banner.jpg",
    },
    {
      label: "Chalan Beel Wetland Duck",
      url: "/images/banners/hero-village-deshi-poultry.jpg",
    },
  ],
  dept_heritage_rice: [
    {
      label: "Dinajpur Kataribhog & Red Rice",
      url: "/images/banners/heritage-rice-banner.jpg",
    },
    {
      label: "Golden Polao Rice & Forest Honey",
      url: "/images/banners/hero-heritage-golden-rice.jpg",
    },
  ],
  dept_ghee_doi: [
    {
      label: "Sirajganj Gawa Ghee & Bogura Doi",
      url: "/images/banners/ghee-bogura-doi-banner.jpg",
    },
    {
      label: "Royal Bilona Ghee & Sora Khirsha",
      url: "/images/banners/hero-gawa-ghee-bogura-doi.jpg",
    },
  ],
};

function isoToLocalDatetimeInput(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  } catch {
    return "";
  }
}

function getSlideStatusBadge(slide: SectionSlide) {
  const now = Date.now();
  if (!slide.isActive) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
        <EyeOff className="w-3 h-3 text-amber-600" />
        Hidden
      </span>
    );
  }
  if (slide.startsAt && new Date(slide.startsAt).getTime() > now) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-blue-100 text-blue-800 border border-blue-300">
        <Calendar className="w-3 h-3 text-blue-600" />
        Scheduled
      </span>
    );
  }
  if (slide.endsAt && new Date(slide.endsAt).getTime() < now) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-stone-100 text-stone-600 border border-stone-300">
        <Clock className="w-3 h-3 text-stone-500" />
        Expired
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
      Live on Storefront
    </span>
  );
}

export default function SectionCmsManager() {
  const {
    sectionSlides,
    sectionSettings,
    saveSectionSlide,
    deleteSectionSlide,
    reorderSectionSlides,
    setSectionSlideActive,
    saveSectionSettings,
    resetSectionDefaults,
    showToast,
  } = useStore();

  const [selectedDept, setSelectedDept] =
    useState<DepartmentSectionKey>("dept_jamuna_fish");
  const [activeView, setActiveView] = useState<
    "slides" | "settings" | "preview"
  >("slides");
  const [previewLocale, setPreviewLocale] = useState<Locale>("en");

  const currentDeptSlides = useMemo(() => {
    return (sectionSlides || [])
      .filter((s) => s.sectionId === selectedDept)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [sectionSlides, selectedDept]);

  const currentDeptSettings =
    sectionSettings[selectedDept] ||
    DEFAULT_SECTION_SETTINGS[selectedDept] ||
    DEFAULT_SECTION_SETTINGS.dept_jamuna_fish;

  // Slide Modal state
  const [isSlideModalOpen, setIsSlideModalOpen] = useState(false);
  const [editingSlide, setEditingSlide] = useState<SectionSlide | null>(null);
  const [modalLang, setModalLang] = useState<Locale>("en");

  // Form Fields (Shared + EN + BN)
  const [slideImageUrl, setSlideImageUrl] = useState<string>("");
  const [slideImageUrlEn, setSlideImageUrlEn] = useState<string>("");
  const [slideImageAlt, setSlideImageAlt] = useState<string>("");
  const [slideImageAltEn, setSlideImageAltEn] = useState<string>("");
  const [slideBannerLayout, setSlideBannerLayout] =
    useState<SectionBannerLayout>("default");
  const [slideBadgeTextBn, setSlideBadgeTextBn] = useState<string>("");
  const [slideBadgeTextEn, setSlideBadgeTextEn] = useState<string>("");
  const [slideBadgeIcon, setSlideBadgeIcon] = useState<HeroIconKey>("sparkles");
  const [slideHeadlineBn, setSlideHeadlineBn] = useState<string>("");
  const [slideTitleEn, setSlideTitleEn] = useState<string>("");
  const [slideConvincingSubtextBn, setSlideConvincingSubtextBn] =
    useState<string>("");
  const [slideDescriptionEn, setSlideDescriptionEn] = useState<string>("");
  const [slideOriginLocation, setSlideOriginLocation] = useState<string>("");
  const [slideOriginLocationBn, setSlideOriginLocationBn] =
    useState<string>("");
  const [slideHighlights, setSlideHighlights] = useState<string[]>([]);
  const [slideHighlightsBn, setSlideHighlightsBn] = useState<string[]>([]);
  const [newHighlightText, setNewHighlightText] = useState<string>("");
  const [newHighlightTextBn, setNewHighlightTextBn] = useState<string>("");
  const [slidePairingTipText, setSlidePairingTipText] = useState<string>("");
  const [slidePairingTipTextBn, setSlidePairingTipTextBn] =
    useState<string>("");
  const [slidePairingTargetHref, setSlidePairingTargetHref] =
    useState<string>("");
  const [slidePairingTargetLabel, setSlidePairingTargetLabel] =
    useState<string>("");
  const [slidePairingTargetLabelBn, setSlidePairingTargetLabelBn] =
    useState<string>("");
  const [slideCtaText, setSlideCtaText] = useState<string>("");
  const [slideCtaTextBn, setSlideCtaTextBn] = useState<string>("");
  const [slideCtaLink, setSlideCtaLink] = useState<string>("");
  const [slideIsActive, setSlideIsActive] = useState<boolean>(true);
  const [slideStartsAt, setSlideStartsAt] = useState<string>("");
  const [slideEndsAt, setSlideEndsAt] = useState<string>("");

  // Upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imageTab, setImageTab] = useState<"presets" | "upload" | "custom">(
    "presets"
  );

  // Carousel Settings Form
  const [autoplay, setAutoplay] = useState(currentDeptSettings.autoplay);
  const [autoplaySeconds, setAutoplaySeconds] = useState(
    currentDeptSettings.autoplaySeconds
  );
  const [showCounter, setShowCounter] = useState(
    currentDeptSettings.showCounter
  );
  const [showNavigation, setShowNavigation] = useState(
    currentDeptSettings.showNavigation
  );
  const [showDots, setShowDots] = useState(currentDeptSettings.showDots);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const handleDepartmentChange = (key: DepartmentSectionKey) => {
    setSelectedDept(key);
    const s = sectionSettings[key] || DEFAULT_SECTION_SETTINGS[key];
    setAutoplay(s.autoplay);
    setAutoplaySeconds(s.autoplaySeconds);
    setShowCounter(s.showCounter);
    setShowNavigation(s.showNavigation);
    setShowDots(s.showDots);
  };

  const handleOpenAddModal = () => {
    const meta = DEPARTMENT_METAS[selectedDept];
    setEditingSlide(null);
    setModalLang("en");
    const presets = DEPARTMENT_PRESETS[selectedDept];
    setSlideImageUrl(
      presets[0]?.url || "/images/banners/jamuna-fisherman-banner.jpg"
    );
    setSlideImageUrlEn("");
    setSlideImageAlt("");
    setSlideImageAltEn("");
    setSlideBannerLayout(meta.defaultLayout);
    setSlideBadgeTextBn(meta.nameBn);
    setSlideBadgeTextEn(meta.nameEn);
    setSlideBadgeIcon("sparkles");
    setSlideHeadlineBn("");
    setSlideTitleEn("");
    setSlideConvincingSubtextBn("");
    setSlideDescriptionEn("");
    setSlideOriginLocation("");
    setSlideOriginLocationBn("");
    setSlideHighlights([]);
    setSlideHighlightsBn([]);
    setNewHighlightText("");
    setNewHighlightTextBn("");
    setSlidePairingTipText("");
    setSlidePairingTipTextBn("");
    setSlidePairingTargetHref("");
    setSlidePairingTargetLabel("");
    setSlidePairingTargetLabelBn("");
    setSlideCtaText(`Shop All ${meta.nameEn}`);
    setSlideCtaTextBn(`${meta.nameBn} দেখুন`);
    setSlideCtaLink(`/shop?category=${meta.categorySlug}`);
    setSlideIsActive(true);
    setSlideStartsAt("");
    setSlideEndsAt("");
    setImageTab("presets");
    setUploadError(null);
    setIsSlideModalOpen(true);
  };

  const handleOpenEditModal = (slide: SectionSlide) => {
    setEditingSlide(slide);
    setModalLang("en");
    setSlideImageUrl(slide.imageUrl);
    setSlideImageUrlEn(slide.imageUrlEn || "");
    setSlideImageAlt(slide.imageAlt || "");
    setSlideImageAltEn(slide.imageAltEn || "");
    setSlideBannerLayout(slide.bannerLayout || "default");
    setSlideBadgeTextBn(slide.badgeTextBn);
    setSlideBadgeTextEn(slide.badgeTextEn);
    setSlideBadgeIcon(slide.badgeIcon || "sparkles");
    setSlideHeadlineBn(slide.headlineBn);
    setSlideTitleEn(slide.titleEn);
    setSlideConvincingSubtextBn(slide.convincingSubtextBn);
    setSlideDescriptionEn(slide.descriptionEn);
    setSlideOriginLocation(slide.originLocation);
    setSlideOriginLocationBn(slide.originLocationBn || "");
    setSlideHighlights([...slide.highlights]);
    setSlideHighlightsBn([...(slide.highlightsBn || [])]);
    setNewHighlightText("");
    setNewHighlightTextBn("");
    setSlidePairingTipText(slide.pairingTipText);
    setSlidePairingTipTextBn(slide.pairingTipTextBn || "");
    setSlidePairingTargetHref(slide.pairingTargetHref);
    setSlidePairingTargetLabel(slide.pairingTargetLabel);
    setSlidePairingTargetLabelBn(slide.pairingTargetLabelBn || "");
    setSlideCtaText(slide.ctaText);
    setSlideCtaTextBn(slide.ctaTextBn || "");
    setSlideCtaLink(slide.ctaLink);
    setSlideIsActive(slide.isActive);
    setSlideStartsAt(isoToLocalDatetimeInput(slide.startsAt));
    setSlideEndsAt(isoToLocalDatetimeInput(slide.endsAt));
    setImageTab("custom");
    setUploadError(null);
    setIsSlideModalOpen(true);
  };

  const handleAddHighlight = () => {
    const text = newHighlightText.trim();
    if (!text) return;
    if (slideHighlights.length >= 6) {
      showToast("Maximum 6 English highlights allowed.");
      return;
    }
    setSlideHighlights([...slideHighlights, text]);
    setNewHighlightText("");
  };

  const handleAddHighlightBn = () => {
    const text = newHighlightTextBn.trim();
    if (!text) return;
    if (slideHighlightsBn.length >= 6) {
      showToast("Maximum 6 Bangla highlights allowed.");
      return;
    }
    setSlideHighlightsBn([...slideHighlightsBn, text]);
    setNewHighlightTextBn("");
  };

  const handleRemoveHighlight = (idx: number) => {
    setSlideHighlights(slideHighlights.filter((_, i) => i !== idx));
  };

  const handleRemoveHighlightBn = (idx: number) => {
    setSlideHighlightsBn(slideHighlightsBn.filter((_, i) => i !== idx));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      setUploadError(null);
      const res = await uploadSectionImage(file);
      if (res.ok) {
        setSlideImageUrl(res.url);
        showToast("Banner image uploaded and optimized to WebP!");
      } else {
        setUploadError(res.error);
        showToast(res.error);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      setUploadError(msg);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSaveSlide = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!slideTitleEn.trim()) {
      showToast("English title is required.");
      setModalLang("en");
      return;
    }
    if (!slideHeadlineBn.trim()) {
      showToast("Bangla headline is required.");
      setModalLang("bn");
      return;
    }
    if (!slideImageUrl.trim()) {
      showToast("Please select or upload a banner image.");
      return;
    }

    const payload: SectionSlideInput = {
      id: editingSlide?.id,
      sectionId: selectedDept,
      sortOrder: editingSlide
        ? editingSlide.sortOrder
        : currentDeptSlides.length + 1,
      isActive: slideIsActive,
      imageUrl: slideImageUrl.trim(),
      imageUrlEn: slideImageUrlEn.trim(),
      imageAlt: slideImageAlt.trim(),
      imageAltEn: slideImageAltEn.trim(),
      bannerLayout: slideBannerLayout,
      badgeTextBn: slideBadgeTextBn.trim(),
      badgeTextEn: slideBadgeTextEn.trim(),
      badgeIcon: slideBadgeIcon,
      headlineBn: slideHeadlineBn.trim(),
      titleEn: slideTitleEn.trim(),
      convincingSubtextBn: slideConvincingSubtextBn.trim(),
      descriptionEn: slideDescriptionEn.trim(),
      originLocation: slideOriginLocation.trim(),
      originLocationBn: slideOriginLocationBn.trim(),
      highlights: slideHighlights,
      highlightsBn: slideHighlightsBn,
      pairingTipText: slidePairingTipText.trim(),
      pairingTipTextBn: slidePairingTipTextBn.trim(),
      pairingTargetHref: slidePairingTargetHref.trim(),
      pairingTargetLabel: slidePairingTargetLabel.trim(),
      pairingTargetLabelBn: slidePairingTargetLabelBn.trim(),
      ctaText: slideCtaText.trim(),
      ctaTextBn: slideCtaTextBn.trim(),
      ctaLink: slideCtaLink.trim(),
      startsAt: slideStartsAt ? new Date(slideStartsAt).toISOString() : null,
      endsAt: slideEndsAt ? new Date(slideEndsAt).toISOString() : null,
    };

    const res = await saveSectionSlide(payload);
    if (res.success) {
      setIsSlideModalOpen(false);
    } else {
      showToast(res.error || "Failed to save slide.");
    }
  };

  const handleDeleteSlide = async (id: string) => {
    if (currentDeptSlides.length <= 1) {
      showToast("At least one slide is required per department section.");
      return;
    }
    if (confirm("Are you sure you want to delete this section banner slide?")) {
      await deleteSectionSlide(id);
    }
  };

  const handleMakeLiveNow = async (slide: SectionSlide) => {
    try {
      const payload: SectionSlideInput = {
        id: slide.id,
        sectionId: slide.sectionId,
        sortOrder: slide.sortOrder,
        isActive: true,
        imageUrl: slide.imageUrl,
        imageUrlEn: slide.imageUrlEn || "",
        imageAlt: slide.imageAlt,
        imageAltEn: slide.imageAltEn || "",
        badgeTextEn: slide.badgeTextEn,
        badgeTextBn: slide.badgeTextBn,
        badgeIcon: slide.badgeIcon,
        titleEn: slide.titleEn,
        headlineBn: slide.headlineBn,
        convincingSubtextBn: slide.convincingSubtextBn,
        descriptionEn: slide.descriptionEn,
        originLocation: slide.originLocation,
        originLocationBn: slide.originLocationBn || "",
        highlights: slide.highlights,
        highlightsBn: slide.highlightsBn || [],
        pairingTipText: slide.pairingTipText,
        pairingTipTextBn: slide.pairingTipTextBn || "",
        pairingTargetHref: slide.pairingTargetHref,
        pairingTargetLabel: slide.pairingTargetLabel,
        pairingTargetLabelBn: slide.pairingTargetLabelBn || "",
        ctaText: slide.ctaText,
        ctaTextBn: slide.ctaTextBn || "",
        ctaLink: slide.ctaLink,
        bannerLayout: slide.bannerLayout,
        startsAt: null,
        endsAt: slide.endsAt,
      };
      const res = await saveSectionSlide(payload);
      if (res.success) {
        showToast("Slide is now live on the storefront!");
      }
    } catch (err) {
      console.error("Failed to make slide live now:", err);
      showToast("Failed to publish slide immediately.");
    }
  };

  const handleMoveSlide = async (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= currentDeptSlides.length) return;

    const newSlides = [...currentDeptSlides];
    const temp = newSlides[index];
    newSlides[index] = newSlides[targetIndex];
    newSlides[targetIndex] = temp;

    const ids = newSlides.map((s) => s.id);
    await reorderSectionSlides(selectedDept, ids);
  };

  const handleSaveSettings = async () => {
    try {
      setIsSavingSettings(true);
      const payload: SectionSliderSettingsInput = {
        sectionId: selectedDept,
        autoplay,
        autoplaySeconds,
        showCounter,
        showNavigation,
        showDots,
      };
      await saveSectionSettings(payload);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleResetDefaults = async () => {
    const meta = DEPARTMENT_METAS[selectedDept];
    if (
      confirm(
        `Reset '${meta.nameEn}' department banners and carousel settings back to factory defaults?`
      )
    ) {
      await resetSectionDefaults(selectedDept);
    }
  };

  const currentMeta = DEPARTMENT_METAS[selectedDept];

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-[#0F3D2E]/10 text-[#0F3D2E] rounded-xl">
              <Layers className="w-5 h-5" />
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-stone-900">
              Department Section Sliders CMS
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-stone-600 mt-1 max-w-2xl">
            Manage all 4 homepage department carousels with full English &amp;
            Bangla storytelling, guarantees, pairing tips, CTAs, and autoplay
            controls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-3.5 py-2 text-xs font-bold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
            title="Restore default slides for this section"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Factory Reset</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="px-4 py-2.5 text-xs font-extrabold text-white bg-[#0F3D2E] hover:bg-[#14533e] rounded-xl transition shadow-sm flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Slide</span>
          </button>
        </div>
      </div>

      {/* 4 Departments Switcher Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {DEPARTMENT_SECTION_KEYS.map((key) => {
          const meta = DEPARTMENT_METAS[key];
          const isSelected = selectedDept === key;
          const count = (sectionSlides || []).filter(
            (s) => s.sectionId === key
          ).length;

          return (
            <button
              key={key}
              type="button"
              onClick={() => handleDepartmentChange(key)}
              className={`p-4 rounded-2xl border text-left transition-all cursor-pointer relative overflow-hidden ${
                isSelected
                  ? "bg-white border-[#0F3D2E] shadow-md ring-2 ring-[#0F3D2E]/20"
                  : "bg-white/80 border-stone-200 hover:bg-stone-50"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                    isSelected
                      ? "bg-[#0F3D2E] text-white"
                      : "bg-stone-100 text-stone-600"
                  }`}
                >
                  DEPT {meta.deptNumber}
                </span>
                <span className="text-[11px] font-bold text-stone-500">
                  {count} {count === 1 ? "Slide" : "Slides"}
                </span>
              </div>
              <h3 className="text-sm font-extrabold text-stone-900 leading-snug line-clamp-1">
                {meta.nameEn}
              </h3>
              <p className="text-[11px] text-stone-500 line-clamp-1 mt-0.5">
                {meta.nameBn}
              </p>
            </button>
          );
        })}
      </div>

      {/* View Switcher: Slides / Settings / Preview */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveView("slides")}
          className={`px-4 py-2 text-xs font-extrabold rounded-xl transition cursor-pointer ${
            activeView === "slides"
              ? "bg-[#0F3D2E] text-white shadow-xs"
              : "text-stone-600 hover:bg-stone-100"
          }`}
        >
          Banner Slides ({currentDeptSlides.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveView("settings")}
          className={`px-4 py-2 text-xs font-extrabold rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
            activeView === "settings"
              ? "bg-[#0F3D2E] text-white shadow-xs"
              : "text-stone-600 hover:bg-stone-100"
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Carousel &amp; Autoplay Settings</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView("preview")}
          className={`px-4 py-2 text-xs font-extrabold rounded-xl transition flex items-center gap-1.5 cursor-pointer ${
            activeView === "preview"
              ? "bg-[#0F3D2E] text-white shadow-xs"
              : "text-stone-600 hover:bg-stone-100"
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Live Storefront Preview</span>
        </button>
      </div>

      {/* VIEW 1: Slides List */}
      {activeView === "slides" && (
        <div className="space-y-4">
          {currentDeptSlides.map((slide, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === currentDeptSlides.length - 1;
            const bnComplete = Boolean(
              slide.headlineBn?.trim() && slide.ctaTextBn?.trim()
            );

            return (
              <div
                key={slide.id}
                className={`bg-white rounded-2xl p-4 sm:p-5 border transition-all ${
                  slide.isActive
                    ? "border-stone-200/90 shadow-xs hover:border-emerald-300"
                    : "border-stone-200 opacity-70 bg-stone-50"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start sm:items-center gap-4 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-stone-100 text-stone-700 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                      {String(idx + 1).padStart(2, "0")}
                    </div>

                    <div className="w-28 sm:w-36 h-20 rounded-xl overflow-hidden bg-stone-900 border border-stone-200 shrink-0">
                      <img
                        src={slide.imageUrl}
                        alt={slide.titleEn}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {getSlideStatusBadge(slide)}
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          EN ✓
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            bnComplete
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                          }`}
                        >
                          BN {bnComplete ? "✓" : "Partial"}
                        </span>
                        {slide.isActive &&
                          slide.startsAt &&
                          new Date(slide.startsAt).getTime() > Date.now() && (
                            <button
                              type="button"
                              onClick={() => handleMakeLiveNow(slide)}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition active:scale-95 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Make Live Now</span>
                            </button>
                          )}
                        <span className="text-[11px] font-bold text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">
                          Layout:{" "}
                          {slide.bannerLayout === "reversed"
                            ? "Image Right"
                            : "Image Left"}
                        </span>
                        {slide.originLocation && (
                          <span className="text-[11px] text-stone-600 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-amber-500" />
                            {slide.originLocation}
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm sm:text-base font-extrabold text-stone-900 line-clamp-1">
                        {slide.titleEn}
                      </h4>
                      <p className="text-xs text-stone-600 line-clamp-1">
                        BN: {slide.headlineBn}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end lg:self-auto shrink-0">
                    <button
                      type="button"
                      disabled={isFirst}
                      onClick={() => handleMoveSlide(idx, "up")}
                      className="p-2 text-stone-600 hover:bg-stone-100 rounded-xl disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer"
                      title="Move up"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isLast}
                      onClick={() => handleMoveSlide(idx, "down")}
                      className="p-2 text-stone-600 hover:bg-stone-100 rounded-xl disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer"
                      title="Move down"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSectionSlideActive(slide.id, !slide.isActive)
                      }
                      className={`p-2 rounded-xl transition cursor-pointer ${
                        slide.isActive
                          ? "text-emerald-700 hover:bg-emerald-50"
                          : "text-stone-400 hover:bg-stone-100"
                      }`}
                      title={slide.isActive ? "Hide slide" : "Show slide"}
                    >
                      {slide.isActive ? (
                        <Eye className="w-4 h-4" />
                      ) : (
                        <EyeOff className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(slide)}
                      className="px-3 py-1.5 text-xs font-extrabold text-[#0F3D2E] bg-[#0F3D2E]/10 hover:bg-[#0F3D2E]/20 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSlide(slide.id)}
                      className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                      title="Delete slide"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 2: Settings Panel */}
      {activeView === "settings" && (
        <div className="bg-white rounded-2xl p-6 border border-stone-200/80 shadow-sm max-w-2xl space-y-6">
          <div>
            <h3 className="text-base font-extrabold text-stone-900">
              {currentMeta.nameEn} — Carousel Controls
            </h3>
            <p className="text-xs text-stone-600 mt-0.5">
              Configure autoplay timing and navigation controls for this
              department banner slider.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 rounded-xl bg-stone-50 border border-stone-200">
              <div>
                <p className="text-sm font-extrabold text-stone-900">
                  Auto-Play
                </p>
                <p className="text-xs text-stone-500">
                  Automatically cycle through active banners in this section
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoplay}
                onChange={(e) => setAutoplay(e.target.checked)}
                className="w-5 h-5 accent-[#0F3D2E] rounded cursor-pointer"
              />
            </div>

            {autoplay && (
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-stone-700">
                  <span>Slide Transition Interval</span>
                  <span className="font-mono text-[#0F3D2E] font-extrabold">
                    {autoplaySeconds.toFixed(1)} seconds
                  </span>
                </div>
                <input
                  type="range"
                  min="2"
                  max="15"
                  step="0.5"
                  value={autoplaySeconds}
                  onChange={(e) =>
                    setAutoplaySeconds(parseFloat(e.target.value))
                  }
                  className="w-full accent-[#0F3D2E] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-stone-400">
                  <span>Fast (2s)</span>
                  <span>Slow (15s)</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between p-4 rounded-xl bg-stone-50 border border-stone-200">
              <div>
                <p className="text-sm font-extrabold text-stone-900">
                  Slide Counter (01 / 02)
                </p>
                <p className="text-xs text-stone-500">
                  Display slide number badge overlay
                </p>
              </div>
              <input
                type="checkbox"
                checked={showCounter}
                onChange={(e) => setShowCounter(e.target.checked)}
                className="w-5 h-5 accent-[#0F3D2E] rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-stone-50 border border-stone-200">
              <div>
                <p className="text-sm font-extrabold text-stone-900">
                  Next / Prev Arrows
                </p>
                <p className="text-xs text-stone-500">
                  Enable left and right slider navigation chevrons
                </p>
              </div>
              <input
                type="checkbox"
                checked={showNavigation}
                onChange={(e) => setShowNavigation(e.target.checked)}
                className="w-5 h-5 accent-[#0F3D2E] rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-stone-50 border border-stone-200">
              <div>
                <p className="text-sm font-extrabold text-stone-900">
                  Pagination Dots
                </p>
                <p className="text-xs text-stone-500">
                  Display indicator dots along the bottom bar
                </p>
              </div>
              <input
                type="checkbox"
                checked={showDots}
                onChange={(e) => setShowDots(e.target.checked)}
                className="w-5 h-5 accent-[#0F3D2E] rounded cursor-pointer"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={isSavingSettings}
            onClick={handleSaveSettings}
            className="w-full py-3 rounded-xl bg-[#0F3D2E] hover:bg-[#14533e] text-white font-extrabold text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
          >
            {isSavingSettings ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Save Carousel Settings</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* VIEW 3: Live Preview */}
      {activeView === "preview" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-900 font-medium">
            <span>
              Live storefront preview — toggle EN / BN to verify bilingual
              rendering before publishing.
            </span>
            <LocalePreviewToggle
              value={previewLocale}
              onChange={setPreviewLocale}
            />
          </div>

          <DepartmentSlider
            sectionId={selectedDept}
            accentTheme={currentMeta.accentTheme}
            categorySlug={currentMeta.categorySlug}
            defaultLayout={currentMeta.defaultLayout}
            previewMode={true}
            previewLocale={previewLocale}
            previewSlides={currentDeptSlides}
            previewSettings={{
              sectionId: selectedDept,
              autoplay,
              autoplaySeconds,
              showCounter,
              showNavigation,
              showDots,
            }}
          />
        </div>
      )}

      {/* Slide Add / Edit Modal */}
      {isSlideModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-stone-200 p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <div>
                <h3 className="text-lg font-black text-stone-900">
                  {editingSlide
                    ? "Edit Department Banner Slide"
                    : "Add New Department Banner Slide"}
                </h3>
                <p className="text-xs text-stone-600 mt-0.5">
                  Department:{" "}
                  <strong className="text-[#0F3D2E]">
                    {currentMeta.nameEn}
                  </strong>{" "}
                  (DEPT {currentMeta.deptNumber})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSlideModalOpen(false)}
                className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-full transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSlide} className="space-y-6">
              {/* Image Picker Section */}
              <div className="space-y-3">
                <label className="block text-xs font-extrabold text-stone-800">
                  Banner Image *
                </label>

                <div className="flex items-center gap-2 border-b border-stone-200 pb-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setImageTab("presets")}
                    className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                      imageTab === "presets"
                        ? "bg-[#0F3D2E] text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    Presets ({DEPARTMENT_PRESETS[selectedDept].length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageTab("upload")}
                    className={`px-3 py-1.5 rounded-lg font-extrabold transition flex items-center gap-1.5 cursor-pointer ${
                      imageTab === "upload"
                        ? "bg-[#0F3D2E] text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageTab("custom")}
                    className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                      imageTab === "custom"
                        ? "bg-[#0F3D2E] text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    Custom Path / URL
                  </button>
                </div>

                {imageTab === "presets" && (
                  <div className="grid grid-cols-2 gap-3">
                    {DEPARTMENT_PRESETS[selectedDept].map((preset) => {
                      const isSelected = slideImageUrl === preset.url;
                      return (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() => setSlideImageUrl(preset.url)}
                          className={`relative rounded-xl overflow-hidden border-2 text-left transition cursor-pointer ${
                            isSelected
                              ? "border-[#0F3D2E] ring-2 ring-[#0F3D2E]/20"
                              : "border-stone-200 hover:border-stone-300"
                          }`}
                        >
                          <img
                            src={preset.url}
                            alt={preset.label}
                            className="w-full h-24 object-cover"
                          />
                          <div className="p-2 bg-stone-900/90 text-white text-[11px] font-bold line-clamp-1">
                            {preset.label}
                          </div>
                          {isSelected && (
                            <div className="absolute top-2 right-2 w-5 h-5 bg-[#0F3D2E] text-white rounded-full flex items-center justify-center">
                              <Check className="w-3 h-3" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {imageTab === "upload" && (
                  <div className="p-4 border-2 border-dashed border-stone-300 rounded-2xl text-center space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={handleFileUpload}
                      className="hidden"
                      id="section-banner-upload-input"
                    />
                    <label
                      htmlFor="section-banner-upload-input"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold cursor-pointer transition"
                    >
                      {isUploading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Uploading &amp; Compressing...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" />
                          <span>Choose Image from Computer</span>
                        </>
                      )}
                    </label>
                    <p className="text-[11px] text-stone-500">
                      JPG, PNG, or WebP. Automatically optimized to WebP.
                    </p>
                    {uploadError && (
                      <p className="text-xs text-rose-600 font-bold">
                        {uploadError}
                      </p>
                    )}
                  </div>
                )}

                {imageTab === "custom" && (
                  <input
                    type="text"
                    value={slideImageUrl}
                    onChange={(e) => setSlideImageUrl(e.target.value)}
                    placeholder="/images/banners/..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs font-mono focus:outline-hidden focus:ring-2 focus:ring-[#0F3D2E]"
                  />
                )}

                {slideImageUrl && (
                  <div className="flex items-center gap-3 p-3 bg-stone-50 rounded-xl border border-stone-200">
                    <img
                      src={slideImageUrl}
                      alt="Selected preview"
                      className="w-20 h-14 object-cover rounded-lg border border-stone-300"
                    />
                    <div className="text-xs min-w-0">
                      <p className="font-extrabold text-stone-800">
                        Selected Image:
                      </p>
                      <p className="text-[11px] text-stone-500 truncate font-mono">
                        {slideImageUrl}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Layout & Badge Icon (Shared) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-stone-800 mb-1">
                    Banner Layout
                  </label>
                  <select
                    value={slideBannerLayout}
                    onChange={(e) =>
                      setSlideBannerLayout(
                        e.target.value as SectionBannerLayout
                      )
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs font-extrabold bg-white"
                  >
                    <option value="default">
                      Default (Image Left, Copy Right)
                    </option>
                    <option value="reversed">
                      Reversed (Copy Left, Image Right)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-stone-800 mb-1">
                    Badge Icon
                  </label>
                  <select
                    value={slideBadgeIcon}
                    onChange={(e) =>
                      setSlideBadgeIcon(e.target.value as HeroIconKey)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs font-extrabold bg-white"
                  >
                    {HERO_ICON_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* BILINGUAL CONTENT TABS */}
              <BilingualFieldTabs
                activeLang={modalLang}
                onChange={setModalLang}
                enComplete={Boolean(slideTitleEn.trim())}
                bnComplete={Boolean(slideHeadlineBn.trim())}
                label="Slide Copy Language"
              />

              {modalLang === "en" ? (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-extrabold text-stone-800 mb-1">
                      Title (English) *
                    </label>
                    <input
                      type="text"
                      maxLength={SECTION_LIMITS.titleEn}
                      value={slideTitleEn}
                      onChange={(e) => setSlideTitleEn(e.target.value)}
                      placeholder="Wild-Caught Fresh Fish Directly from Jamuna River"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs font-bold focus:outline-hidden focus:ring-2 focus:ring-[#0F3D2E]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Badge Text (English)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.badgeText}
                        value={slideBadgeTextEn}
                        onChange={(e) => setSlideBadgeTextEn(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Origin Location (English)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.originLocation}
                        value={slideOriginLocation}
                        onChange={(e) => setSlideOriginLocation(e.target.value)}
                        placeholder="Sirajganj & Sariakandi Jamuna Ghat"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-stone-800 mb-1">
                      Story Description (English)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={SECTION_LIMITS.descriptionEn}
                      value={slideDescriptionEn}
                      onChange={(e) => setSlideDescriptionEn(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs"
                    />
                  </div>

                  {/* Highlights Checklist EN */}
                  <div className="space-y-2">
                    <label className="block text-xs font-extrabold text-stone-800">
                      Quality Guarantees / Highlights (English)
                    </label>
                    <div className="space-y-1.5">
                      {slideHighlights.map((hl, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between p-2 bg-stone-50 border border-stone-200 rounded-xl text-xs"
                        >
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{hl}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveHighlight(i)}
                            className="text-stone-400 hover:text-rose-600 p-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {slideHighlights.length < 6 && (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={newHighlightText}
                          onChange={(e) => setNewHighlightText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddHighlight();
                            }
                          }}
                          placeholder="Add an English guarantee point and press Add..."
                          className="flex-1 px-3 py-1.5 rounded-xl border border-stone-300 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddHighlight}
                          className="px-3 py-1.5 text-xs font-extrabold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-xl cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Pairing Tip EN */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-amber-50/60 border border-amber-200/80 rounded-2xl">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Pairing Tip Text (English)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.pairingTipText}
                        value={slidePairingTipText}
                        onChange={(e) => setSlidePairingTipText(e.target.value)}
                        placeholder="Cook fresh river fish with unpolished Red Rice"
                        className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Pairing Button Label (English)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.pairingTargetLabel}
                        value={slidePairingTargetLabel}
                        onChange={(e) =>
                          setSlidePairingTargetLabel(e.target.value)
                        }
                        placeholder="See Heritage Rice"
                        className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs bg-white"
                      />
                    </div>
                  </div>

                  {/* CTA EN + Alt EN + Optional EN Image */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        CTA Button Text (English)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.ctaText}
                        value={slideCtaText}
                        onChange={(e) => setSlideCtaText(e.target.value)}
                        placeholder="Shop All Fresh Fish"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Image Alt Text (English)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.alt + 20}
                        value={slideImageAltEn}
                        onChange={(e) => setSlideImageAltEn(e.target.value)}
                        placeholder="Fresh river fish banner"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-stone-800 mb-1">
                      Optional English-Only Banner Image URL
                    </label>
                    <input
                      type="text"
                      value={slideImageUrlEn}
                      onChange={(e) =>
                        setSlideImageUrlEn(e.target.value.trim())
                      }
                      placeholder="Leave blank to reuse main image"
                      className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-mono"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-extrabold text-stone-800 mb-1">
                      Headline (Bangla) *
                    </label>
                    <input
                      type="text"
                      maxLength={SECTION_LIMITS.headlineBn}
                      value={slideHeadlineBn}
                      onChange={(e) => setSlideHeadlineBn(e.target.value)}
                      placeholder="যমুনার ভোরের তাজা মাছ — জেলের জাল থেকে সরাসরি আপনার ঘরে!"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs font-bold focus:outline-hidden focus:ring-2 focus:ring-[#0F3D2E]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Badge Text (Bangla)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.badgeText}
                        value={slideBadgeTextBn}
                        onChange={(e) => setSlideBadgeTextBn(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Origin Location (Bangla)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.originLocation + 20}
                        value={slideOriginLocationBn}
                        onChange={(e) =>
                          setSlideOriginLocationBn(e.target.value)
                        }
                        placeholder="সিরাজগঞ্জ ও সারিয়াকান্দি যমুনা ঘাট"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-stone-800 mb-1">
                      Story Subtext Quote (Bangla)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={SECTION_LIMITS.convincingSubtextBn}
                      value={slideConvincingSubtextBn}
                      onChange={(e) =>
                        setSlideConvincingSubtextBn(e.target.value)
                      }
                      placeholder="১০০% ফরমালিন ও হিমাগার মুক্ত। ভোরবেলা সিরাজগঞ্জ ও সারিয়াকান্দি ঘাটে..."
                      className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs"
                    />
                  </div>

                  {/* Highlights Checklist BN */}
                  <div className="space-y-2">
                    <label className="block text-xs font-extrabold text-stone-800">
                      Quality Guarantees / Highlights (Bangla)
                    </label>
                    <div className="space-y-1.5">
                      {slideHighlightsBn.map((hl, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between p-2 bg-stone-50 border border-stone-200 rounded-xl text-xs"
                        >
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>{hl}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveHighlightBn(i)}
                            className="text-stone-400 hover:text-rose-600 p-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {slideHighlightsBn.length < 6 && (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={newHighlightTextBn}
                          onChange={(e) =>
                            setNewHighlightTextBn(e.target.value)
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddHighlightBn();
                            }
                          }}
                          placeholder="Add a Bangla guarantee point (e.g., ১০০% ফরমালিনমুক্ত)..."
                          className="flex-1 px-3 py-1.5 rounded-xl border border-stone-300 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddHighlightBn}
                          className="px-3 py-1.5 text-xs font-extrabold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-xl cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Pairing Tip BN */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-amber-50/60 border border-amber-200/80 rounded-2xl">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Pairing Tip Text (Bangla)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.pairingTipText + 20}
                        value={slidePairingTipTextBn}
                        onChange={(e) =>
                          setSlidePairingTipTextBn(e.target.value)
                        }
                        placeholder="তাজা নদীর মাছের সাথে ঢেঁকিছাঁটা লাল চাল রান্না করুন"
                        className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Pairing Button Label (Bangla)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.pairingTargetLabel + 20}
                        value={slidePairingTargetLabelBn}
                        onChange={(e) =>
                          setSlidePairingTargetLabelBn(e.target.value)
                        }
                        placeholder="ঐতিহ্যবাহী চাল দেখুন"
                        className="w-full px-3 py-1.5 rounded-xl border border-stone-300 text-xs bg-white"
                      />
                    </div>
                  </div>

                  {/* CTA BN + Alt BN */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        CTA Button Text (Bangla)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.ctaText + 20}
                        value={slideCtaTextBn}
                        onChange={(e) => setSlideCtaTextBn(e.target.value)}
                        placeholder="সব তাজা মাছ দেখুন"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-800 mb-1">
                        Image Alt Text (Bangla)
                      </label>
                      <input
                        type="text"
                        maxLength={SECTION_LIMITS.alt}
                        value={slideImageAlt}
                        onChange={(e) => setSlideImageAlt(e.target.value)}
                        placeholder="যমুনার তাজা মাছের ব্যানার"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Locale-Neutral Links (Shared) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-stone-100">
                <div>
                  <label className="block text-xs font-extrabold text-stone-800 mb-1">
                    CTA Link (Locale-Neutral)
                  </label>
                  <input
                    type="text"
                    value={slideCtaLink}
                    onChange={(e) => setSlideCtaLink(e.target.value)}
                    placeholder="/shop?category=jamuna-river-fish"
                    className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-800 mb-1">
                    Pairing Target Href (Locale-Neutral)
                  </label>
                  <input
                    type="text"
                    value={slidePairingTargetHref}
                    onChange={(e) => setSlidePairingTargetHref(e.target.value)}
                    placeholder="#dept-heritage-rice"
                    className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Schedule and Active Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-stone-50 border border-stone-200 rounded-2xl items-start">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-stone-700">
                      Starts At
                    </label>
                    {slideStartsAt && (
                      <button
                        type="button"
                        onClick={() => setSlideStartsAt("")}
                        className="text-[10px] font-bold text-rose-600 hover:text-rose-800 underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    type="datetime-local"
                    value={slideStartsAt}
                    onChange={(e) => setSlideStartsAt(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs bg-white"
                  />
                  <p className="text-[10px] text-stone-500 mt-1">
                    Leave blank to go live immediately.
                  </p>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-stone-700">
                      Ends At
                    </label>
                    {slideEndsAt && (
                      <button
                        type="button"
                        onClick={() => setSlideEndsAt("")}
                        className="text-[10px] font-bold text-rose-600 hover:text-rose-800 underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    type="datetime-local"
                    value={slideEndsAt}
                    onChange={(e) => setSlideEndsAt(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs bg-white"
                  />
                  <p className="text-[10px] text-stone-500 mt-1">
                    Leave blank for no expiry date.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-4 sm:pt-6">
                  <input
                    type="checkbox"
                    id="slide-is-active-chk"
                    checked={slideIsActive}
                    onChange={(e) => setSlideIsActive(e.target.checked)}
                    className="w-5 h-5 accent-[#0F3D2E] rounded cursor-pointer"
                  />
                  <label
                    htmlFor="slide-is-active-chk"
                    className="text-xs font-extrabold text-stone-800 cursor-pointer"
                  >
                    Slide Active
                  </label>
                </div>
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setIsSlideModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-stone-300 text-xs font-bold text-stone-700 hover:bg-stone-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#14533e] text-white text-xs font-black shadow-md transition cursor-pointer"
                >
                  {editingSlide ? "Save Slide Changes" : "Publish Slide"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
