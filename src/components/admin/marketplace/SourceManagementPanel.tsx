"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Trash2,
  UserCheck,
  UserX,
  Wallet,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  BD_64_DISTRICTS,
  DEFAULT_PILOT_DISTRICTS,
} from "@/lib/marketplace/bdDistricts";
import {
  adminAssignSourceLogistics,
  adminFetchSourceKycUrls,
  adminGetMarketplaceSettings,
  adminListCollectionHubs,
  adminListSources,
  adminPurgeSourceNid,
  adminReviewSource,
  adminUpdateMarketplaceSettings,
} from "@/services/sourceApi";
import type {
  AdminSourceCounts,
  AdminSourceRecord,
  CategoryMarketplaceFlag,
  CollectionHubRecord,
  MarketplaceSettingsData,
  SourceStatus,
  VerificationChecklist,
} from "@/lib/marketplace/types";

interface SourceManagementPanelProps {
  onShowToast?: (msg: string) => void;
}

const DEFAULT_CHECKLIST: VerificationChecklist = {
  nid_clear_name_match: false,
  face_photo_match: false,
  address_checked: false,
  phone_call_verified: false,
  field_visit_notes: "",
};

const EMPTY_COUNTS: AdminSourceCounts = {
  total: 0,
  pending: 0,
  needsInfo: 0,
  approved: 0,
  rejected: 0,
  suspended: 0,
};

function statusBadgeStyle(status: SourceStatus): string {
  switch (status) {
    case "pending":
      return "bg-amber-100 text-amber-900 border-amber-300";
    case "needs_info":
      return "bg-sky-100 text-sky-900 border-sky-300";
    case "approved":
      return "bg-emerald-100 text-emerald-900 border-emerald-300";
    case "rejected":
      return "bg-rose-100 text-rose-900 border-rose-300";
    case "suspended":
      return "bg-stone-200 text-stone-800 border-stone-300";
    default:
      return "bg-stone-100 text-stone-700 border-stone-200";
  }
}

function statusLabel(status: SourceStatus): string {
  switch (status) {
    case "pending":
      return "Pending Review";
    case "needs_info":
      return "Needs More Info";
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    case "suspended":
      return "Suspended";
    default:
      return status;
  }
}

function isWithinLastDays(iso: string | null | undefined, days: number): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normalizeChecklist(
  raw: Partial<VerificationChecklist> | null | undefined
): VerificationChecklist {
  return {
    nid_clear_name_match: Boolean(raw?.nid_clear_name_match),
    face_photo_match: Boolean(raw?.face_photo_match),
    address_checked: Boolean(raw?.address_checked),
    phone_call_verified: Boolean(raw?.phone_call_verified),
    field_visit_notes:
      typeof raw?.field_visit_notes === "string" ? raw.field_visit_notes : "",
  };
}

export default function SourceManagementPanel({
  onShowToast,
}: SourceManagementPanelProps) {
  const [subTab, setSubTab] = useState<"queue" | "settings">("queue");

  // Queue state
  const [sources, setSources] = useState<AdminSourceRecord[]>([]);
  const [counts, setCounts] = useState<AdminSourceCounts>(EMPTY_COUNTS);
  const [statusFilter, setStatusFilter] = useState<SourceStatus | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingSources, setLoadingSources] = useState(true);
  const [sourcesError, setSourcesError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Selected source editor state
  const [checklist, setChecklist] =
    useState<VerificationChecklist>(DEFAULT_CHECKLIST);
  const [adminNote, setAdminNote] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [copiedMobile, setCopiedMobile] = useState(false);

  // Private NID Vault state (60s signed URLs — auto-cleared on expiry or selection change!)
  const [kycLoading, setKycLoading] = useState(false);
  const [kycError, setKycError] = useState<string | null>(null);
  const [kycFrontUrl, setKycFrontUrl] = useState<string | null>(null);
  const [kycBackUrl, setKycBackUrl] = useState<string | null>(null);
  const [kycRemainingSec, setKycRemainingSec] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<{
    label: string;
    url: string;
  } | null>(null);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const [lightboxRotation, setLightboxRotation] = useState(0);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [purgeReason, setPurgeReason] = useState(
    "Post-verification privacy purge"
  );

  // Pilot settings & category flags state
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsForm, setSettingsForm] = useState<MarketplaceSettingsData>({
    comingSoonOrderMode: "disabled",
    payoutHoldHours: 24,
    hideSellingPriceFromSource: true,
    serviceableDistricts: [...DEFAULT_PILOT_DISTRICTS],
    defaultCollectionCost: 0,
    defaultPackagingCost: 0,
  });
  const [categoryFlags, setCategoryFlags] = useState<CategoryMarketplaceFlag[]>(
    []
  );
  const [districtSearch, setDistrictSearch] = useState("");

  const notify = useCallback(
    (msg: string) => {
      if (onShowToast) onShowToast(msg);
    },
    [onShowToast]
  );

  const clearKycVault = useCallback(() => {
    setKycFrontUrl(null);
    setKycBackUrl(null);
    setKycRemainingSec(0);
    setKycError(null);
    setLightboxImage(null);
    setLightboxZoomed(false);
    setLightboxRotation(0);
    setConfirmPurge(false);
  }, []);

  const loadSources = useCallback(
    async (filter: SourceStatus | "all" = statusFilter) => {
      setLoadingSources(true);
      setSourcesError(null);
      const res = await adminListSources(filter);
      setLoadingSources(false);
      if (!res.ok) {
        setSourcesError(res.error);
        return;
      }
      const list = res.data.result.sources || [];
      setSources(list);
      setCounts(res.data.result.counts || EMPTY_COUNTS);
      setSelectedId((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    },
    [statusFilter]
  );

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    setSettingsError(null);
    const res = await adminGetMarketplaceSettings();
    setLoadingSettings(false);
    if (!res.ok) {
      setSettingsError(res.error);
      return;
    }
    setSettingsForm(res.data.result.settings);
    setCategoryFlags(res.data.result.categories || []);
  }, []);

  useEffect(() => {
    void loadSources(statusFilter);
  }, [loadSources, statusFilter]);

  useEffect(() => {
    if (subTab === "settings") {
      void loadSettings();
    }
  }, [subTab, loadSettings]);

  const selectedSource = useMemo(
    () => sources.find((s) => s.id === selectedId) || null,
    [sources, selectedId]
  );

  // Regional Collection Hubs & Source Self-Delivery state (Phase 3)
  const [hubs, setHubs] = useState<CollectionHubRecord[]>([]);
  const [assignedHubId, setAssignedHubId] = useState<string>("");
  const [selfDeliveryFlag, setSelfDeliveryFlag] = useState<boolean>(false);
  const [savingLogistics, setSavingLogistics] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await adminListCollectionHubs();
      if (res.ok) setHubs(res.data.result.hubs || []);
    })();
  }, []);

  // Sync editor state & ALWAYS clear sensitive signed NID URLs whenever selection changes
  useEffect(() => {
    clearKycVault();
    if (selectedSource) {
      setChecklist(normalizeChecklist(selectedSource.verificationChecklist));
      setAdminNote(selectedSource.adminNote || "");
      setDecisionReason(selectedSource.rejectionReason || "");
      setAssignedHubId(selectedSource.collectionHubId || "");
      setSelfDeliveryFlag(Boolean(selectedSource.selfDeliveryEnabled));
    } else {
      setChecklist(DEFAULT_CHECKLIST);
      setAdminNote("");
      setDecisionReason("");
      setAssignedHubId("");
      setSelfDeliveryFlag(false);
    }
  }, [selectedSource, clearKycVault]);

  const handleSaveSourceLogistics = async () => {
    if (!selectedSource) return;
    setSavingLogistics(true);
    const res = await adminAssignSourceLogistics({
      sourceId: selectedSource.id,
      hubId: assignedHubId || null,
      selfDeliveryEnabled: selfDeliveryFlag,
    });
    setSavingLogistics(false);
    if (!res.ok) {
      setSourcesError(res.error);
      return;
    }
    notify("Source collection hub & self-delivery settings saved");
    await loadSources(statusFilter);
  };

  // Live 60-second signed NID URL auto-expiry timer
  useEffect(() => {
    if (kycRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setKycRemainingSec((sec) => {
        if (sec <= 1) {
          setKycFrontUrl(null);
          setKycBackUrl(null);
          setLightboxImage(null);
          return 0;
        }
        return sec - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [kycRemainingSec]);

  const filteredSources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sources;
    return sources.filter((s) =>
      [
        s.fullName,
        s.fullNameBn,
        s.businessName,
        s.businessNameBn,
        s.mobile,
        s.email,
        s.district,
        s.upazila,
        s.village,
        s.slug,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [sources, searchQuery]);

  const checklistCompletedCount = useMemo(() => {
    let n = 0;
    if (checklist.nid_clear_name_match) n += 1;
    if (checklist.face_photo_match) n += 1;
    if (checklist.address_checked) n += 1;
    if (checklist.phone_call_verified) n += 1;
    return n;
  }, [checklist]);

  const handleLoadNidVault = async () => {
    if (!selectedSource) return;
    setKycLoading(true);
    setKycError(null);
    const res = await adminFetchSourceKycUrls(selectedSource.id);
    setKycLoading(false);
    if (!res.ok) {
      setKycError(res.error);
      return;
    }
    setKycFrontUrl(res.data.frontUrl);
    setKycBackUrl(res.data.backUrl);
    setKycRemainingSec(res.data.expiresInSeconds || 60);
    notify("Audited 60-second NID viewer opened");
  };

  const handlePurgeNid = async () => {
    if (!selectedSource) return;
    setActionBusy("purge_nid");
    const res = await adminPurgeSourceNid(
      selectedSource.id,
      purgeReason.trim() || "Post-verification privacy purge"
    );
    setActionBusy(null);
    if (!res.ok) {
      setKycError(res.error);
      return;
    }
    clearKycVault();
    notify(
      "NID image files permanently deleted from private storage (SHA-256 duplicate hashes retained)."
    );
    await loadSources(statusFilter);
  };

  const handleReviewAction = async (
    reviewAction:
      | "approve"
      | "reject"
      | "needs_info"
      | "suspend"
      | "reinstate"
      | "save_checklist"
      | "clear_collision_flag"
  ) => {
    if (!selectedSource) return;

    if (
      (reviewAction === "reject" ||
        reviewAction === "needs_info" ||
        reviewAction === "suspend") &&
      decisionReason.trim().length < 4
    ) {
      setSourcesError(
        `Please enter a clear reason (at least 4 characters) before choosing "${reviewAction.replace("_", " ")}".`
      );
      return;
    }

    if (
      reviewAction === "approve" &&
      checklistCompletedCount < 4 &&
      !window.confirm(
        `Only ${checklistCompletedCount}/4 verification checklist items are ticked. Approve ${selectedSource.fullName} anyway?`
      )
    ) {
      return;
    }

    if (
      reviewAction === "suspend" &&
      !window.confirm(
        `Suspend ${selectedSource.fullName}? All their published products will be immediately hidden from the storefront, while existing orders and payout history remain preserved.`
      )
    ) {
      return;
    }

    setActionBusy(reviewAction);
    setSourcesError(null);
    const res = await adminReviewSource({
      sourceId: selectedSource.id,
      reviewAction,
      checklist,
      reason: decisionReason.trim(),
      adminNote: adminNote.trim(),
    });
    setActionBusy(null);

    if (!res.ok) {
      setSourcesError(res.error);
      return;
    }

    const msgMap: Record<typeof reviewAction, string> = {
      approve: `Approved source: ${selectedSource.fullName}`,
      reject: `Rejected application: ${selectedSource.fullName}`,
      needs_info: `Requested more info from ${selectedSource.fullName}`,
      suspend: `Suspended source: ${selectedSource.fullName}`,
      reinstate: `Reinstated source: ${selectedSource.fullName}`,
      save_checklist: "Verification checklist & internal note saved",
      clear_collision_flag: "Pre-ATO auth collision lock cleared",
    };
    notify(msgMap[reviewAction]);
    await loadSources(statusFilter);
  };

  const handleCopyMobile = async (mobile: string) => {
    try {
      await navigator.clipboard.writeText(mobile);
      setCopiedMobile(true);
      window.setTimeout(() => setCopiedMobile(false), 1800);
    } catch {
      notify(`Mobile: ${mobile}`);
    }
  };

  const toggleDistrict = (districtEn: string) => {
    setSettingsForm((prev) => {
      const exists = prev.serviceableDistricts.includes(districtEn);
      return {
        ...prev,
        serviceableDistricts: exists
          ? prev.serviceableDistricts.filter((d) => d !== districtEn)
          : [...prev.serviceableDistricts, districtEn].sort(),
      };
    });
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setSettingsError(null);
    const res = await adminUpdateMarketplaceSettings({
      settings: {
        comingSoonOrderMode: settingsForm.comingSoonOrderMode,
        payoutHoldHours: Number(settingsForm.payoutHoldHours) || 0,
        hideSellingPriceFromSource: settingsForm.hideSellingPriceFromSource,
        serviceableDistricts: settingsForm.serviceableDistricts,
        defaultCollectionCost: Number(settingsForm.defaultCollectionCost) || 0,
        defaultPackagingCost: Number(settingsForm.defaultPackagingCost) || 0,
      },
      categoryFlags: categoryFlags.map((c) => ({
        id: c.id,
        sourceSubmissionsEnabled: c.sourceSubmissionsEnabled,
        complaintWindowHours: Math.max(
          1,
          Math.min(336, Math.round(Number(c.complaintWindowHours) || 6))
        ),
        isPerishable: Boolean(c.isPerishable),
        requiresAdvancePayment: Boolean(c.requiresAdvancePayment),
        defaultMarginType: c.defaultMarginType === "flat" ? "flat" : "percent",
        defaultMarginValue: Math.max(0, Number(c.defaultMarginValue ?? 20) || 0),
      })),
    });
    setSavingSettings(false);
    if (!res.ok) {
      setSettingsError(res.error);
      return;
    }
    setSettingsForm(res.data.result.settings);
    setCategoryFlags(res.data.result.categories || []);
    notify("Marketplace pilot settings & category flags saved");
  };

  const filteredDistricts = useMemo(() => {
    const q = districtSearch.trim().toLowerCase();
    if (!q) return BD_64_DISTRICTS;
    return BD_64_DISTRICTS.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.division.toLowerCase().includes(q) ||
        d.nameBn.includes(districtSearch.trim())
    );
  }, [districtSearch]);

  const migrationHintVisible =
    sourcesError &&
    /admin_list_sources|does not exist|schema cache|404/i.test(sourcesError);

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-stone-200/80">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("queue")}
            className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              subTab === "queue"
                ? "bg-[#0F3D2E] text-amber-300 shadow-sm"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            <Sprout className="w-4 h-4" />
            <span>Source Applications &amp; Directory</span>
            {counts.pending > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                {counts.pending}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("settings")}
            className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              subTab === "settings"
                ? "bg-[#0F3D2E] text-amber-300 shadow-sm"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            <Settings2 className="w-4 h-4" />
            <span>Pilot Categories &amp; Serviceable Settings</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            subTab === "queue"
              ? void loadSources(statusFilter)
              : void loadSettings()
          }
          className="px-3.5 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${
              loadingSources || loadingSettings ? "animate-spin" : ""
            }`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {/* Pre-migration friendly notice */}
      {migrationHintVisible && (
        <div className="p-5 rounded-3xl bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>Migration 17a Not Yet Applied on This Database</span>
          </div>
          <p className="text-xs leading-relaxed">
            Run{" "}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
              supabase/migrations/20261208120017_17a_source_marketplace_core.sql
            </code>{" "}
            in your Supabase Dashboard SQL Editor to activate the Source
            Marketplace queue, Private NID Vault, and Pilot Settings.
          </p>
        </div>
      )}

      {/* ================================================================== */}
      {/* SUB-TAB 1: SOURCE APPLICATIONS & VERIFICATION WORKBENCH            */}
      {/* ================================================================== */}
      {subTab === "queue" && (
        <div className="space-y-5">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              {
                key: "pending" as const,
                label: "Pending Review",
                value: counts.pending,
                tone: "bg-amber-50 border-amber-200 text-amber-900",
              },
              {
                key: "needs_info" as const,
                label: "Needs More Info",
                value: counts.needsInfo,
                tone: "bg-sky-50 border-sky-200 text-sky-900",
              },
              {
                key: "approved" as const,
                label: "Approved Sources",
                value: counts.approved,
                tone: "bg-emerald-50 border-emerald-200 text-emerald-900",
              },
              {
                key: "suspended" as const,
                label: "Suspended",
                value: counts.suspended,
                tone: "bg-stone-100 border-stone-300 text-stone-800",
              },
              {
                key: "all" as const,
                label: "Total Applications",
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
                <span className="text-2xl font-black mt-1 block">
                  {card.value}
                </span>
              </button>
            ))}
          </div>

          {sourcesError && !migrationHintVisible && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{sourcesError}</span>
              <button
                type="button"
                onClick={() => setSourcesError(null)}
                className="p-1 hover:bg-rose-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Queue + Verification Workbench Split View */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT 5 COLS: Filterable Source List */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/80 overflow-hidden">
              <div className="p-4 border-b border-stone-100 space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, phone, district, upazila..."
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      "all",
                      "pending",
                      "needs_info",
                      "approved",
                      "rejected",
                      "suspended",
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
                      {st === "all" ? "All" : statusLabel(st)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-[680px] overflow-y-auto divide-y divide-stone-100">
                {loadingSources ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Loading source applications...</span>
                  </div>
                ) : filteredSources.length === 0 ? (
                  <div className="py-16 px-6 text-center text-xs text-stone-500 space-y-1">
                    <p className="font-bold text-stone-700">
                      No source applications match this view
                    </p>
                    <p>
                      Farmers who apply at <code>/become-a-source</code> will
                      appear here for manual verification.
                    </p>
                  </div>
                ) : (
                  filteredSources.map((src) => {
                    const active = src.id === selectedId;
                    const payoutRecent = isWithinLastDays(
                      src.payoutAccountUpdatedAt,
                      7
                    );
                    return (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => setSelectedId(src.id)}
                        className={`w-full text-left p-4 flex items-start gap-3 transition cursor-pointer ${
                          active
                            ? "bg-emerald-50/75 border-l-4 border-l-[#0F3D2E]"
                            : "hover:bg-stone-50"
                        }`}
                      >
                        {src.profilePhotoUrl ? (
                          <img
                            src={src.profilePhotoUrl}
                            alt={src.fullName}
                            className="w-11 h-11 rounded-2xl object-cover border border-stone-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-[#0F3D2E] font-black text-sm flex items-center justify-center shrink-0">
                            {(src.fullName || "S").slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold text-stone-900 truncate">
                                {src.fullName}
                              </p>
                              {src.businessName && (
                                <p className="text-[11px] font-semibold text-stone-500 truncate">
                                  {src.businessName}
                                </p>
                              )}
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold shrink-0 ${statusBadgeStyle(
                                src.status
                              )}`}
                            >
                              {statusLabel(src.status)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-600">
                            <span className="font-mono">{src.mobile}</span>
                            <span>•</span>
                            <span className="truncate">
                              {src.upazila}, {src.district}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                                src.isServiceableDistrict
                                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border border-amber-200"
                              }`}
                            >
                              {src.isServiceableDistrict
                                ? "Serviceable Zone"
                                : "Outside Pilot Zone"}
                            </span>
                            {src.authCollisionFlag && (
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                                AUTH COLLISION LOCK
                              </span>
                            )}
                            {payoutRecent && (
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                Payout Changed
                              </span>
                            )}
                            {src.nidPurgedAt && (
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-stone-100 text-stone-600 border border-stone-200">
                                NID Purged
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

            {/* RIGHT 7 COLS: Selected Source Verification Workbench */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200/80 p-5 sm:p-6 space-y-6">
              {!selectedSource ? (
                <div className="py-20 text-center text-xs text-stone-500">
                  Select a source application from the list to inspect details,
                  verify NID, and approve or request updates.
                </div>
              ) : (
                <>
                  {/* Source Identity Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-stone-100">
                    <div className="flex items-start gap-3.5">
                      {selectedSource.profilePhotoUrl ? (
                        <img
                          src={selectedSource.profilePhotoUrl}
                          alt={selectedSource.fullName}
                          className="w-16 h-16 rounded-2xl object-cover border border-stone-200 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-[#0F3D2E] font-black text-xl flex items-center justify-center shrink-0">
                          {(selectedSource.fullName || "S")
                            .slice(0, 2)
                            .toUpperCase()}
                        </div>
                      )}
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-extrabold text-stone-900">
                            {selectedSource.fullName}
                          </h2>
                          <span
                            className={`px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold ${statusBadgeStyle(
                              selectedSource.status
                            )}`}
                          >
                            {statusLabel(selectedSource.status)}
                          </span>
                        </div>
                        {selectedSource.fullNameBn && (
                          <p className="text-xs font-semibold text-stone-600">
                            Bangla Name: {selectedSource.fullNameBn}
                          </p>
                        )}
                        {(selectedSource.businessName ||
                          selectedSource.businessNameBn) && (
                          <p className="text-xs text-stone-600">
                            Farm / Business:{" "}
                            <span className="font-bold text-stone-800">
                              {selectedSource.businessName ||
                                selectedSource.businessNameBn}
                            </span>
                            {selectedSource.businessName &&
                              selectedSource.businessNameBn &&
                              ` (${selectedSource.businessNameBn})`}
                          </p>
                        )}
                        <p className="text-[11px] text-stone-500">
                          Slug:{" "}
                          <code className="font-mono text-stone-700">
                            {selectedSource.slug}
                          </code>{" "}
                          • Email: {selectedSource.email || "—"} • Applied:{" "}
                          {formatDateTime(selectedSource.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right text-[11px] text-stone-500">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-stone-100 text-stone-700 font-bold">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                        Terms {selectedSource.termsVersion || "v1.0"} Accepted
                      </span>
                      <p className="mt-1">
                        {formatDateTime(selectedSource.termsAcceptedAt)}
                      </p>
                    </div>
                  </div>

                  {/* Pre-ATO Security Collision Lock Banner */}
                  {selectedSource.authCollisionFlag && (
                    <div className="p-4 rounded-2xl bg-rose-50 border border-rose-300 space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                        <div className="text-xs text-rose-900 space-y-1">
                          <p className="font-extrabold">
                            Pre-ATO Auth Collision Flag Active
                          </p>
                          <p className="leading-relaxed">
                            Our 4-layer Pre-ATO guard detected an unverified
                            email/Google identity collision and rotated the
                            unverified password automatically. Verify identity by
                            phone call before clearing this lock.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleReviewAction("clear_collision_flag")
                        }
                        disabled={actionBusy !== null}
                        className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                      >
                        {actionBusy === "clear_collision_flag" && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Clear Auth Collision Lock (Verified by Phone)</span>
                      </button>
                    </div>
                  )}

                  {/* 1-Click Manual Phone & WhatsApp Verification Bar */}
                  <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 block">
                        Manual Phone Verification (No Automated OTP)
                      </span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-base font-black font-mono text-stone-900">
                          {selectedSource.mobile}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyMobile(selectedSource.mobile)
                          }
                          className="p-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-200 text-emerald-800 transition cursor-pointer"
                          title="Copy Mobile Number"
                        >
                          {copiedMobile ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`tel:+88${selectedSource.mobile}`}
                        className="px-3.5 py-2 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] text-white text-xs font-extrabold flex items-center gap-1.5 transition"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>Call Farmer</span>
                      </a>
                      <a
                        href={`https://wa.me/88${selectedSource.mobile}?text=${encodeURIComponent(
                          `Assalamu Alaikum ${selectedSource.fullName}, this is Sadhyer Bazar verification team calling regarding your source application.`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    </div>
                  </div>

                  {/* Structured Address + Payout Account Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-stone-800 flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-[#C83E2B]" />
                          Farm / Source Address
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            selectedSource.isServiceableDistrict
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {selectedSource.isServiceableDistrict
                            ? "Serviceable"
                            : "Outside Pilot"}
                        </span>
                      </div>
                      <dl className="grid grid-cols-2 gap-y-1 text-[11px]">
                        <dt className="text-stone-500">Village:</dt>
                        <dd className="font-bold text-stone-800">
                          {selectedSource.village}
                        </dd>
                        <dt className="text-stone-500">Union:</dt>
                        <dd className="font-bold text-stone-800">
                          {selectedSource.unionName}
                        </dd>
                        <dt className="text-stone-500">Upazila:</dt>
                        <dd className="font-bold text-stone-800">
                          {selectedSource.upazila}
                        </dd>
                        <dt className="text-stone-500">District:</dt>
                        <dd className="font-bold text-stone-800">
                          {selectedSource.district}
                        </dd>
                      </dl>
                      {(selectedSource.bio || selectedSource.bioBn) && (
                        <div className="pt-2 border-t border-stone-200/80 text-[11px] text-stone-600 space-y-1">
                          {selectedSource.bio && <p>{selectedSource.bio}</p>}
                          {selectedSource.bioBn && (
                            <p className="text-stone-500">
                              {selectedSource.bioBn}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-stone-800 flex items-center gap-1.5">
                          <Wallet className="w-4 h-4 text-[#0F3D2E]" />
                          Payout Account
                        </span>
                        {isWithinLastDays(
                          selectedSource.payoutAccountUpdatedAt,
                          7
                        ) && (
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                            Recently Changed
                          </span>
                        )}
                      </div>
                      {selectedSource.payoutChannel ? (
                        <dl className="grid grid-cols-2 gap-y-1 text-[11px]">
                          <dt className="text-stone-500">Channel:</dt>
                          <dd className="font-extrabold uppercase text-stone-900">
                            {selectedSource.payoutChannel}
                          </dd>
                          <dt className="text-stone-500">Account No:</dt>
                          <dd className="font-mono font-bold text-stone-900">
                            {selectedSource.payoutAccountNumber}
                          </dd>
                          {selectedSource.payoutAccountName && (
                            <>
                              <dt className="text-stone-500">Holder Name:</dt>
                              <dd className="font-semibold text-stone-800">
                                {selectedSource.payoutAccountName}
                              </dd>
                            </>
                          )}
                          {selectedSource.payoutChannel === "bank" && (
                            <>
                              <dt className="text-stone-500">Bank / Branch:</dt>
                              <dd className="font-semibold text-stone-800">
                                {selectedSource.payoutBankName}
                                {selectedSource.payoutBranchName
                                  ? ` — ${selectedSource.payoutBranchName}`
                                  : ""}
                              </dd>
                            </>
                          )}
                          <dt className="text-stone-500">Updated:</dt>
                          <dd className="text-stone-600">
                            {formatDateTime(
                              selectedSource.payoutAccountUpdatedAt
                            )}
                          </dd>
                        </dl>
                      ) : (
                        <p className="text-[11px] text-stone-500 pt-1">
                          Not configured yet. Approved sources can add their
                          bKash, Nagad, or Bank account from their Source
                          Portal.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Private NID Vault (S3: Owner-only, 60s audited signed URLs, purge option) */}
                  <div className="p-4 rounded-2xl bg-stone-900 text-stone-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400 block">
                          Private NID Vault (S3 • Audited 60-Second Signed URLs)
                        </span>
                        <p className="text-xs text-stone-300 mt-0.5">
                          Every view is permanently logged in{" "}
                          <code className="text-amber-300">
                            admin_audit_logs
                          </code>
                          . URLs expire automatically after 60 seconds.
                        </p>
                      </div>
                      {kycRemainingSec > 0 && (
                        <span className="px-3 py-1 rounded-full bg-amber-400 text-stone-950 text-xs font-black flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          Expires in {kycRemainingSec}s
                        </span>
                      )}
                    </div>

                    {kycError && (
                      <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-700 text-rose-200 text-xs">
                        {kycError}
                      </div>
                    )}

                    {selectedSource.nidPurgedAt ? (
                      <div className="p-3.5 rounded-xl bg-stone-800 border border-stone-700 text-xs text-stone-300 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          NID image files were purged on{" "}
                          <strong className="text-white">
                            {formatDateTime(selectedSource.nidPurgedAt)}
                          </strong>
                          . Duplicate-prevention SHA-256 hashes remain safely
                          retained.
                        </span>
                      </div>
                    ) : !selectedSource.hasNidFiles ? (
                      <div className="p-3.5 rounded-xl bg-stone-800 text-xs text-stone-400">
                        No NID image files stored on this record.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleLoadNidVault()}
                            disabled={kycLoading}
                            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            {kycLoading ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                            <span>
                              {kycFrontUrl || kycBackUrl
                                ? "Refresh 60s NID URLs"
                                : "View NID Photos (Audited 60s)"}
                            </span>
                          </button>

                          {(kycFrontUrl || kycBackUrl) && (
                            <button
                              type="button"
                              onClick={clearKycVault}
                              className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Hide Now</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setConfirmPurge((v) => !v)}
                            className="ml-auto px-3 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-800 text-rose-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Purge NID Files</span>
                          </button>
                        </div>

                        {confirmPurge && (
                          <div className="p-3.5 rounded-xl bg-rose-950/90 border border-rose-700 space-y-2.5 text-xs">
                            <p className="font-bold text-rose-100">
                              Permanently delete Front &amp; Back NID images
                              from private storage?
                            </p>
                            <p className="text-[11px] text-rose-200/90">
                              Recommended after approval to minimize stored KYC
                              data. SHA-256 hashes stay in the database to block
                              duplicate registrations.
                            </p>
                            <input
                              type="text"
                              value={purgeReason}
                              onChange={(e) => setPurgeReason(e.target.value)}
                              placeholder="Purge audit reason..."
                              className="w-full px-3 py-2 rounded-lg bg-stone-900 border border-rose-800 text-white text-xs"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handlePurgeNid()}
                                disabled={actionBusy !== null}
                                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-extrabold flex items-center gap-1.5 cursor-pointer"
                              >
                                {actionBusy === "purge_nid" && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                )}
                                Confirm Permanent Purge
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmPurge(false)}
                                className="px-3 py-1.5 rounded-lg bg-stone-800 text-stone-300 font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}

                        {(kycFrontUrl || kycBackUrl) && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            {[
                              { label: "NID Front Side", url: kycFrontUrl },
                              { label: "NID Back Side", url: kycBackUrl },
                            ].map((item) => (
                              <div
                                key={item.label}
                                className="rounded-2xl bg-stone-950 border border-stone-700 overflow-hidden"
                              >
                                <div className="px-3 py-2 flex items-center justify-between border-b border-stone-800 text-[11px]">
                                  <span className="font-bold text-stone-200">
                                    {item.label}
                                  </span>
                                  {item.url && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setLightboxImage({
                                          label: item.label,
                                          url: item.url as string,
                                        });
                                        setLightboxZoomed(false);
                                        setLightboxRotation(0);
                                      }}
                                      className="text-amber-300 hover:text-amber-200 font-bold flex items-center gap-1 cursor-pointer"
                                    >
                                      <ZoomIn className="w-3.5 h-3.5" />
                                      Inspect
                                    </button>
                                  )}
                                </div>
                                {item.url ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLightboxImage({
                                        label: item.label,
                                        url: item.url as string,
                                      });
                                      setLightboxZoomed(false);
                                      setLightboxRotation(0);
                                    }}
                                    className="w-full block cursor-zoom-in"
                                  >
                                    <img
                                      src={item.url}
                                      alt={item.label}
                                      className="w-full h-44 object-contain bg-black"
                                    />
                                  </button>
                                ) : (
                                  <div className="h-44 flex items-center justify-center text-xs text-stone-500">
                                    Not available
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Interactive 4-Point Manual Verification Checklist */}
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-stone-800">
                          4-Point Manual Verification Checklist
                        </h3>
                        <p className="text-[11px] text-stone-500">
                          All trust comes from Owner Admin verification (no
                          auto-approval).
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                          checklistCompletedCount === 4
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {checklistCompletedCount} / 4 Checked
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {(
                        [
                          {
                            key: "nid_clear_name_match",
                            label: "NID clear & full name matches",
                          },
                          {
                            key: "face_photo_match",
                            label: "Profile photo matches NID face",
                          },
                          {
                            key: "address_checked",
                            label: "Village / Upazila / District verified",
                          },
                          {
                            key: "phone_call_verified",
                            label: "Phone call completed & confirmed",
                          },
                        ] as const
                      ).map((item) => (
                        <label
                          key={item.key}
                          className={`p-3 rounded-xl border flex items-center gap-2.5 cursor-pointer transition ${
                            checklist[item.key]
                              ? "bg-emerald-50 border-emerald-300 text-emerald-950 font-bold"
                              : "bg-white border-stone-200 text-stone-700"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checklist[item.key]}
                            onChange={(e) =>
                              setChecklist((prev) => ({
                                ...prev,
                                [item.key]: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-[#0F3D2E] rounded"
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Phone Call / Field Visit Notes
                        </label>
                        <textarea
                          rows={2}
                          value={checklist.field_visit_notes}
                          onChange={(e) =>
                            setChecklist((prev) => ({
                              ...prev,
                              field_visit_notes: e.target.value,
                            }))
                          }
                          placeholder="e.g., Spoke on 017..., confirmed dairy farm in Pabna..."
                          className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Internal Admin Note (Hidden from Source)
                        </label>
                        <textarea
                          rows={2}
                          value={adminNote}
                          onChange={(e) => setAdminNote(e.target.value)}
                          placeholder="Private notes for admin reference..."
                          className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleReviewAction("save_checklist")}
                      disabled={actionBusy !== null}
                      className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-900 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {actionBusy === "save_checklist" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Save Checklist &amp; Notes</span>
                    </button>
                  </div>

                  {/* Decision Actions */}
                  <div className="p-4 rounded-2xl bg-white border-2 border-stone-200 space-y-3.5">
                    <div className="text-xs">
                      <label className="block font-extrabold text-stone-800 mb-1">
                        Reason / Instructions Sent to Source (Required for
                        Request Info, Reject, Suspend)
                      </label>
                      <textarea
                        rows={2}
                        value={decisionReason}
                        onChange={(e) => setDecisionReason(e.target.value)}
                        placeholder="e.g., Please upload a clearer photo of the back of your NID card..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {selectedSource.status !== "approved" &&
                        selectedSource.status !== "suspended" && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleReviewAction("approve")}
                              disabled={actionBusy !== null}
                              className="px-4 py-2.5 rounded-2xl bg-[#0F3D2E] hover:bg-[#165b44] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                            >
                              {actionBusy === "approve" ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <UserCheck className="w-4 h-4" />
                              )}
                              <span>Approve Source</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleReviewAction("needs_info")
                              }
                              disabled={actionBusy !== null}
                              className="px-4 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                            >
                              {actionBusy === "needs_info" ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <AlertTriangle className="w-4 h-4" />
                              )}
                              <span>Request More Info</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleReviewAction("reject")}
                              disabled={actionBusy !== null}
                              className="px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                            >
                              {actionBusy === "reject" ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <XCircle className="w-4 h-4" />
                              )}
                              <span>Reject Application</span>
                            </button>
                          </>
                        )}

                      {selectedSource.status === "approved" && (
                        <button
                          type="button"
                          onClick={() => void handleReviewAction("suspend")}
                          disabled={actionBusy !== null}
                          className="px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {actionBusy === "suspend" ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <UserX className="w-4 h-4" />
                          )}
                          <span>Suspend Source</span>
                        </button>
                      )}

                      {selectedSource.status === "suspended" && (
                        <button
                          type="button"
                          onClick={() => void handleReviewAction("reinstate")}
                          disabled={actionBusy !== null}
                          className="px-4 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {actionBusy === "reinstate" ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <UserCheck className="w-4 h-4" />
                          )}
                          <span>Reinstate Source</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Regional Collection Hub & Self-Delivery Dispatch Assignment (Phase 3) */}
                  <div className="p-4 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-sky-950 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-sky-700" />
                        <span>Regional Collection Hub &amp; Self-Delivery Mode</span>
                      </h3>
                      {selectedSource.collectionHubName && (
                        <span className="px-2 py-0.5 rounded-full bg-white border border-sky-200 text-[10px] font-bold text-sky-900">
                          Current: {selectedSource.collectionHubName}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center text-xs">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Assigned Regional Collection Hub
                        </label>
                        <select
                          value={assignedHubId}
                          onChange={(e) => setAssignedHubId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs font-semibold text-stone-800"
                        >
                          <option value="">None (Direct District Pickup)</option>
                          {hubs.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name} ({h.district}){h.isActive ? "" : " [Inactive]"}
                            </option>
                          ))}
                        </select>
                      </div>

                      <label className="flex items-start gap-2.5 pt-4 sm:pt-5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selfDeliveryFlag}
                          onChange={(e) => setSelfDeliveryFlag(e.target.checked)}
                          className="mt-0.5 rounded border-stone-300 text-[#0F3D2E]"
                        />
                        <span className="leading-snug">
                          <strong className="block text-stone-900">
                            Allow Source Self-Delivery Dispatch
                          </strong>
                          <span className="text-[11px] text-stone-500">
                            Lets this verified source mark items dispatched directly from their portal.
                          </span>
                        </span>
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSaveSourceLogistics()}
                      disabled={savingLogistics}
                      className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {savingLogistics ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Save Logistics Assignment</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* SUB-TAB 2: PILOT CATEGORIES, COMPLAINT WINDOWS & SERVICEABLE ZONES */}
      {/* ================================================================== */}
      {subTab === "settings" && (
        <div className="space-y-6">
          {settingsError && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {settingsError}
            </div>
          )}

          {loadingSettings ? (
            <div className="py-16 bg-white rounded-3xl border border-stone-200 flex flex-col items-center justify-center gap-2 text-stone-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Loading marketplace settings...</span>
            </div>
          ) : (
            <>
              {/* 1. Pilot Category Feature Flags & Per-Category Complaint Windows */}
              <div className="bg-white rounded-3xl border border-stone-200/80 p-5 sm:p-6 space-y-4">
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C83E2B]">
                    Pilot Launch Scope &amp; Payout Safety
                  </span>
                  <h2 className="text-lg font-extrabold text-stone-900">
                    Category Submission Flags &amp; Complaint Windows
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Pilot defaults enable{" "}
                    <strong>Ghee, Date-Palm Jaggery, and Eggs</strong>. Fish &amp;
                    Poultry can be toggled ON anytime without a code deployment.
                    Payouts become eligible after{" "}
                    <code>
                      max(Category Complaint Window, Global Payout Hold)
                    </code>
                    .
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-[11px] uppercase tracking-wider text-stone-500">
                        <th className="py-2.5 pr-4 font-extrabold">Category</th>
                        <th className="py-2.5 px-4 font-extrabold">
                          Source Submissions
                        </th>
                        <th className="py-2.5 px-4 font-extrabold">
                          Complaint Window (Hours)
                        </th>
                        <th className="py-2.5 px-4 font-extrabold">
                          Default Margin Rule (Private)
                        </th>
                        <th className="py-2.5 px-4 font-extrabold">
                          Perishable / Advance Pay
                        </th>
                        <th className="py-2.5 pl-4 font-extrabold">
                          Effective Payout Wait
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {categoryFlags.map((cat) => {
                        const effectiveWait = Math.max(
                          Number(cat.complaintWindowHours) || 0,
                          Number(settingsForm.payoutHoldHours) || 0
                        );
                        return (
                          <tr key={cat.id} className="hover:bg-stone-50/70">
                            <td className="py-3 pr-4">
                              <p className="font-extrabold text-stone-900">
                                {cat.name}
                              </p>
                              <p className="text-[11px] text-stone-500">
                                {cat.nameBn} • <code>{cat.slug}</code>
                              </p>
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() =>
                                  setCategoryFlags((prev) =>
                                    prev.map((c) =>
                                      c.id === cat.id
                                        ? {
                                            ...c,
                                            sourceSubmissionsEnabled:
                                              !c.sourceSubmissionsEnabled,
                                          }
                                        : c
                                    )
                                  )
                                }
                                className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                                  cat.sourceSubmissionsEnabled
                                    ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                                    : "bg-stone-100 text-stone-600 border border-stone-200"
                                }`}
                              >
                                {cat.sourceSubmissionsEnabled
                                  ? "ENABLED (Pilot Active)"
                                  : "DISABLED"}
                              </button>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={1}
                                  max={336}
                                  value={cat.complaintWindowHours}
                                  onChange={(e) => {
                                    const val = Math.max(
                                      1,
                                      Math.min(
                                        336,
                                        parseInt(e.target.value || "6", 10)
                                      )
                                    );
                                    setCategoryFlags((prev) =>
                                      prev.map((c) =>
                                        c.id === cat.id
                                          ? { ...c, complaintWindowHours: val }
                                          : c
                                      )
                                    );
                                  }}
                                  className="w-20 px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-200 font-mono font-bold text-stone-900"
                                />
                                <span className="text-stone-500">hrs</span>
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={cat.defaultMarginType || "percent"}
                                  onChange={(e) =>
                                    setCategoryFlags((prev) =>
                                      prev.map((c) =>
                                        c.id === cat.id
                                          ? {
                                              ...c,
                                              defaultMarginType:
                                                e.target.value === "flat"
                                                  ? "flat"
                                                  : "percent",
                                            }
                                          : c
                                      )
                                    )
                                  }
                                  className="px-2 py-1.5 rounded-xl bg-stone-50 border border-stone-200 text-xs font-bold"
                                >
                                  <option value="percent">%</option>
                                  <option value="flat">৳ Flat</option>
                                </select>
                                <input
                                  type="number"
                                  min={0}
                                  value={cat.defaultMarginValue ?? 20}
                                  onChange={(e) => {
                                    const val = Math.max(
                                      0,
                                      Number(e.target.value || 0)
                                    );
                                    setCategoryFlags((prev) =>
                                      prev.map((c) =>
                                        c.id === cat.id
                                          ? { ...c, defaultMarginValue: val }
                                          : c
                                      )
                                    );
                                  }}
                                  className="w-20 px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-200 font-mono font-bold text-stone-900"
                                />
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex flex-col gap-1 text-[11px]">
                                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-stone-700">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(cat.isPerishable)}
                                    onChange={(e) =>
                                      setCategoryFlags((prev) =>
                                        prev.map((c) =>
                                          c.id === cat.id
                                            ? {
                                                ...c,
                                                isPerishable: e.target.checked,
                                              }
                                            : c
                                        )
                                      )
                                    }
                                    className="accent-[#0F3D2E]"
                                  />
                                  <span>Perishable</span>
                                </label>
                                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-amber-900">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(cat.requiresAdvancePayment)}
                                    onChange={(e) =>
                                      setCategoryFlags((prev) =>
                                        prev.map((c) =>
                                          c.id === cat.id
                                            ? {
                                                ...c,
                                                requiresAdvancePayment:
                                                  e.target.checked,
                                              }
                                            : c
                                        )
                                      )
                                    }
                                    className="accent-amber-600"
                                  />
                                  <span>Require Prepaid (No COD)</span>
                                </label>
                              </div>
                            </td>
                            <td className="py-3 pl-4 font-mono font-bold text-stone-700">
                              {effectiveWait}h after delivery
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2. Core Controls + Serviceable Districts Allow-List */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/80 p-5 sm:p-6 space-y-4">
                  <div>
                    <h3 className="text-base font-extrabold text-stone-900">
                      Core Marketplace Rules
                    </h3>
                    <p className="text-xs text-stone-500">
                      Controls pricing visibility, payout hold buffer, and
                      default logistics costs.
                    </p>
                  </div>

                  <div className="space-y-3.5 text-xs">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        Global Payout Hold Buffer (Hours)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={720}
                        value={settingsForm.payoutHoldHours}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({
                            ...prev,
                            payoutHoldHours: Math.max(
                              0,
                              Math.min(720, parseInt(e.target.value || "0", 10))
                            ),
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-mono font-bold"
                      />
                      <p className="text-[11px] text-stone-500 mt-1">
                        Default: 24h. Combined with each category&apos;s
                        complaint window via <code>max()</code>.
                      </p>
                    </div>

                    <label className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200 flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsForm.hideSellingPriceFromSource}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({
                            ...prev,
                            hideSellingPriceFromSource: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 mt-0.5 accent-[#0F3D2E]"
                      />
                      <span>
                        <strong className="block text-stone-900">
                          Hide Customer Selling Price inside Source Portal
                        </strong>
                        <span className="text-[11px] text-stone-500">
                          Sources see only their own source price and payout
                          amounts in their dashboard.
                        </span>
                      </span>
                    </label>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        Coming-Soon Product Order Mode
                      </label>
                      <select
                        value={settingsForm.comingSoonOrderMode}
                        onChange={(e) =>
                          setSettingsForm((prev) => ({
                            ...prev,
                            comingSoonOrderMode:
                              e.target.value === "preorder"
                                ? "preorder"
                                : "disabled",
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-semibold"
                      >
                        <option value="disabled">
                          Disabled — Notify / Display Only (Recommended)
                        </option>
                        <option value="preorder">
                          Pre-Order Allowed (Separate from Admin Batch CMS)
                        </option>
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Default Collection Cost (৳)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={settingsForm.defaultCollectionCost}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({
                              ...prev,
                              defaultCollectionCost: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            }))
                          }
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Default Packaging Cost (৳)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={settingsForm.defaultPackagingCost}
                          onChange={(e) =>
                            setSettingsForm((prev) => ({
                              ...prev,
                              defaultPackagingCost: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            }))
                          }
                          className="w-full px-3 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-mono font-bold"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200/80 p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-stone-900">
                        Serviceable Districts Allow-List (
                        {settingsForm.serviceableDistricts.length} / 64)
                      </h3>
                      <p className="text-xs text-stone-500">
                        All 64 districts stay in the application form; only
                        selected districts are marked serviceable for pilot
                        pickup.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsForm((prev) => ({
                            ...prev,
                            serviceableDistricts: [...DEFAULT_PILOT_DISTRICTS],
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold cursor-pointer"
                      >
                        Pilot Defaults
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsForm((prev) => ({
                            ...prev,
                            serviceableDistricts: BD_64_DISTRICTS.map(
                              (d) => d.name
                            ),
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold cursor-pointer"
                      >
                        Select All 64
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsForm((prev) => ({
                            ...prev,
                            serviceableDistricts: [],
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-rose-50 text-stone-600 hover:text-rose-700 font-bold cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={districtSearch}
                      onChange={(e) => setDistrictSearch(e.target.value)}
                      placeholder="Filter 64 Bangladesh districts..."
                      className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                    />
                  </div>

                  <div className="max-h-[280px] overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 pr-1">
                    {filteredDistricts.map((d) => {
                      const active =
                        settingsForm.serviceableDistricts.includes(d.name);
                      return (
                        <button
                          key={d.name}
                          type="button"
                          onClick={() => toggleDistrict(d.name)}
                          className={`px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer flex items-center justify-between gap-1 ${
                            active
                              ? "bg-emerald-50 border-emerald-400 text-emerald-950 font-extrabold"
                              : "bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100 font-semibold"
                          }`}
                        >
                          <span className="truncate">{d.name}</span>
                          {active && (
                            <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSaveSettings()}
                  disabled={savingSettings}
                  className="px-6 py-3 rounded-2xl bg-[#0F3D2E] hover:bg-[#165b44] text-amber-300 text-sm font-extrabold flex items-center gap-2 shadow-md transition cursor-pointer"
                >
                  {savingSettings ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Save Marketplace Pilot Settings</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Zoomable + Rotatable Full-Screen NID Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col p-4 sm:p-6"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 pb-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <span className="text-sm font-extrabold">
                {lightboxImage.label}
              </span>
              {kycRemainingSec > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-400 text-stone-950 text-xs font-black">
                  Auto-closes in {kycRemainingSec}s
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLightboxZoomed((z) => !z)}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {lightboxZoomed ? (
                  <>
                    <ZoomOut className="w-4 h-4" />
                    Fit
                  </>
                ) : (
                  <>
                    <ZoomIn className="w-4 h-4" />
                    Zoom 2x
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setLightboxRotation((r) => (r + 90) % 360)}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                Rotate
              </button>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-2 rounded-xl bg-white/15 hover:bg-rose-600 cursor-pointer"
                aria-label="Close NID preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 overflow-auto flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxImage.url}
              alt={lightboxImage.label}
              style={{
                transform: `rotate(${lightboxRotation}deg) scale(${
                  lightboxZoomed ? 1.85 : 1
                })`,
              }}
              className="max-h-[80vh] max-w-full object-contain transition-transform duration-200 select-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}
