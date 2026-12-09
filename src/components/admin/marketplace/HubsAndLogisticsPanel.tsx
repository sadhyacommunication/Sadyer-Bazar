"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Loader2,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Send,
  Truck,
} from "lucide-react";
import type {
  CollectionHubRecord,
  CourierConsignmentRecord,
  CourierProvider,
  CourierProviderCapabilities,
  PayoutAutomationCapabilities,
  PayoutDisbursementJobRecord,
} from "@/lib/marketplace/types";
import {
  adminCreateCourierConsignment,
  adminListCollectionHubs,
  adminListCourierConsignments,
  adminListDisbursementJobs,
  adminListLogisticsOrders,
  adminUpsertCollectionHub,
} from "@/services/sourceApi";

interface OrderChoice {
  id: string;
  orderCode: string;
  customerDistrict: string;
  orderStatus: string;
}

interface HubsAndLogisticsPanelProps {
  adminRole: "owner" | "moderator";
  orders?: OrderChoice[];
  onShowToast?: (msg: string) => void;
  onOrderUpdated?: () => void;
}

const PROVIDER_LABELS: Record<CourierProvider, string> = {
  steadfast: "Steadfast Courier",
  pathao: "Pathao Parcel",
  redx: "RedX Logistics",
  manual: "Manual Courier",
};

export default function HubsAndLogisticsPanel({
  adminRole,
  orders = [],
  onShowToast,
  onOrderUpdated,
}: HubsAndLogisticsPanelProps) {
  const isOwner = adminRole === "owner";
  const [subTab, setSubTab] = useState<"hubs" | "couriers" | "disbursements">("hubs");

  // Hubs state
  const [hubs, setHubs] = useState<CollectionHubRecord[]>([]);
  const [loadingHubs, setLoadingHubs] = useState(true);
  const [hubError, setHubError] = useState<string | null>(null);
  const [editingHubId, setEditingHubId] = useState<string | null>(null);
  const [hubName, setHubName] = useState("");
  const [hubNameBn, setHubNameBn] = useState("");
  const [hubDistrict, setHubDistrict] = useState("");
  const [hubUpazila, setHubUpazila] = useState("");
  const [hubAddress, setHubAddress] = useState("");
  const [hubManagerName, setHubManagerName] = useState("");
  const [hubManagerPhone, setHubManagerPhone] = useState("");
  const [hubActive, setHubActive] = useState(true);
  const [savingHub, setSavingHub] = useState(false);

  // Couriers state
  const [consignments, setConsignments] = useState<CourierConsignmentRecord[]>([]);
  const [caps, setCaps] = useState<CourierProviderCapabilities | null>(null);
  const [loadingCouriers, setLoadingCouriers] = useState(false);
  const [courierError, setCourierError] = useState<string | null>(null);
  const [modOrders, setModOrders] = useState<OrderChoice[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [provider, setProvider] = useState<CourierProvider>("steadfast");
  const [manualTracking, setManualTracking] = useState("");
  const [dispatchNote, setDispatchNote] = useState("");
  const [dispatching, setDispatching] = useState(false);
  const [copiedTracking, setCopiedTracking] = useState<string | null>(null);

  // Disbursements state (Owner-only)
  const [jobs, setJobs] = useState<PayoutDisbursementJobRecord[]>([]);
  const [payoutCaps, setPayoutCaps] = useState<PayoutAutomationCapabilities | null>(null);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [jobsError, setJobsError] = useState<string | null>(null);

  const loadHubs = useCallback(async () => {
    setLoadingHubs(true);
    setHubError(null);
    const res = await adminListCollectionHubs();
    setLoadingHubs(false);
    if (!res.ok) {
      setHubError(res.error);
      return;
    }
    setHubs(res.data.result.hubs || []);
  }, []);

  const loadCouriers = useCallback(async () => {
    setLoadingCouriers(true);
    setCourierError(null);
    const res = await adminListCourierConsignments(80);
    if (!res.ok) {
      setCourierError(res.error);
      setLoadingCouriers(false);
      return;
    }
    setConsignments(res.data.result.consignments || []);
    setCaps(res.data.result.providerCapabilities || null);

    if (!isOwner) {
      const ordRes = await adminListLogisticsOrders("all");
      if (ordRes.ok) {
        const list = (ordRes.data.result.orders || [])
          .filter((o) => !["cancelled", "delivered", "returned"].includes(o.orderStatus))
          .map((o) => ({
            id: o.id,
            orderCode: o.orderCode,
            customerDistrict: o.customerDistrict,
            orderStatus: o.orderStatus,
          }));
        setModOrders(list);
      }
    }
    setLoadingCouriers(false);
  }, [isOwner]);

  const loadJobs = useCallback(async () => {
    if (!isOwner) return;
    setLoadingJobs(true);
    setJobsError(null);
    const res = await adminListDisbursementJobs(60);
    setLoadingJobs(false);
    if (!res.ok) {
      setJobsError(res.error);
      return;
    }
    setJobs(res.data.result.jobs || []);
    setPayoutCaps(res.data.result.capabilities || null);
  }, [isOwner]);

  useEffect(() => {
    void loadHubs();
  }, [loadHubs]);

  useEffect(() => {
    if (subTab === "couriers") void loadCouriers();
    if (subTab === "disbursements" && isOwner) void loadJobs();
  }, [subTab, isOwner, loadCouriers, loadJobs]);

  const resetHubForm = () => {
    setEditingHubId(null);
    setHubName("");
    setHubNameBn("");
    setHubDistrict("");
    setHubUpazila("");
    setHubAddress("");
    setHubManagerName("");
    setHubManagerPhone("");
    setHubActive(true);
  };

  const startEditHub = (h: CollectionHubRecord) => {
    setEditingHubId(h.id);
    setHubName(h.name);
    setHubNameBn(h.nameBn);
    setHubDistrict(h.district);
    setHubUpazila(h.upazila);
    setHubAddress(h.address);
    setHubManagerName(h.managerName);
    setHubManagerPhone(h.managerPhone);
    setHubActive(h.isActive);
  };

  const handleSaveHub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setSavingHub(true);
    setHubError(null);
    const res = await adminUpsertCollectionHub({
      hubId: editingHubId,
      name: hubName.trim(),
      nameBn: hubNameBn.trim(),
      district: hubDistrict.trim(),
      upazila: hubUpazila.trim(),
      address: hubAddress.trim(),
      managerName: hubManagerName.trim(),
      managerPhone: hubManagerPhone.trim(),
      isActive: hubActive,
    });
    setSavingHub(false);
    if (!res.ok) {
      setHubError(res.error);
      return;
    }
    onShowToast?.(
      editingHubId ? "Regional collection hub updated" : "Regional collection hub created"
    );
    resetHubForm();
    await loadHubs();
  };

  const activeOrderChoices = (isOwner ? orders : modOrders).filter(
    (o) => !["cancelled", "returned"].includes(o.orderStatus)
  );

  const handleCreateConsignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderId) {
      setCourierError("Select an active order first.");
      return;
    }
    setDispatching(true);
    setCourierError(null);
    const res = await adminCreateCourierConsignment({
      orderId: selectedOrderId,
      provider,
      manualTrackingCode: manualTracking.trim(),
      note: dispatchNote.trim(),
    });
    setDispatching(false);
    if (!res.ok) {
      setCourierError(res.error);
      return;
    }
    onShowToast?.(
      `Consignment created (${res.data.result.trackingCode}) and synced to order.`
    );
    setManualTracking("");
    setDispatchNote("");
    await loadCouriers();
    onOrderUpdated?.();
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedTracking(code);
      setTimeout(() => setCopiedTracking(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const migrationMissing =
    (hubError && /admin_list_collection_hubs|does not exist|schema cache/i.test(hubError)) ||
    (courierError && /admin_list_courier_consignments|does not exist|schema cache/i.test(courierError));

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-3xl border border-stone-200/80">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("hubs")}
            className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              subTab === "hubs"
                ? "bg-[#0F3D2E] text-amber-300 shadow-sm"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Regional Collection Hubs ({hubs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("couriers")}
            className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
              subTab === "couriers"
                ? "bg-[#0F3D2E] text-amber-300 shadow-sm"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Courier Partner Consignments</span>
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setSubTab("disbursements")}
              className={`px-4 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer ${
                subTab === "disbursements"
                  ? "bg-[#0F3D2E] text-amber-300 shadow-sm"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              <Banknote className="w-4 h-4" />
              <span>Payout Disbursement API</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (subTab === "hubs") void loadHubs();
            else if (subTab === "couriers") void loadCouriers();
            else void loadJobs();
          }}
          className="px-3.5 py-2 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${
              loadingHubs || loadingCouriers || loadingJobs ? "animate-spin" : ""
            }`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {migrationMissing && (
        <div className="p-5 rounded-3xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1.5">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>Migration 17e Not Yet Applied</span>
          </div>
          <p className="text-xs leading-relaxed">
            Run{" "}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
              supabase/migrations/20261209120021_17e_phase3_expansion_scale.sql
            </code>{" "}
            in Supabase SQL Editor to activate Regional Collection Hubs, Courier Partner
            Consignments, and Payout Disbursement Jobs.
          </p>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 1: REGIONAL COLLECTION HUBS                                  */}
      {/* ==================================================================== */}
      {subTab === "hubs" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {isOwner && (
            <form
              onSubmit={handleSaveHub}
              className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/80 p-5 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-stone-900 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#058E63]" />
                  <span>
                    {editingHubId ? "Edit Collection Hub" : "Create Regional Hub"}
                  </span>
                </h3>
                {editingHubId && (
                  <button
                    type="button"
                    onClick={resetHubForm}
                    className="text-xs font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              {hubError && !migrationMissing && (
                <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
                  {hubError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Hub Name (EN) *
                  </label>
                  <input
                    required
                    value={hubName}
                    onChange={(e) => setHubName(e.target.value)}
                    placeholder="e.g. Bogura Cold-Chain Hub"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Hub Name (Bangla)
                  </label>
                  <input
                    value={hubNameBn}
                    onChange={(e) => setHubNameBn(e.target.value)}
                    placeholder="Optional Bangla name"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    District *
                  </label>
                  <input
                    required
                    value={hubDistrict}
                    onChange={(e) => setHubDistrict(e.target.value)}
                    placeholder="e.g. Bogura"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Upazila / Area
                  </label>
                  <input
                    value={hubUpazila}
                    onChange={(e) => setHubUpazila(e.target.value)}
                    placeholder="e.g. Sherpur"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-bold text-stone-700 mb-1">
                  Drop-off Street Address
                </label>
                <input
                  value={hubAddress}
                  onChange={(e) => setHubAddress(e.target.value)}
                  placeholder="Holding, road, bazaar landmark..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Hub Manager Name
                  </label>
                  <input
                    value={hubManagerName}
                    onChange={(e) => setHubManagerName(e.target.value)}
                    placeholder="Lead collector name"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Manager Phone
                  </label>
                  <input
                    value={hubManagerPhone}
                    onChange={(e) => setHubManagerPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hubActive}
                  onChange={(e) => setHubActive(e.target.checked)}
                  className="rounded border-stone-300 text-[#0F3D2E]"
                />
                <span>Hub Active (visible to assigned sources)</span>
              </label>

              <button
                type="submit"
                disabled={savingHub}
                className="w-full py-2.5 rounded-2xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {savingHub && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{editingHubId ? "Update Collection Hub" : "Create Collection Hub"}</span>
              </button>
            </form>
          )}

          <div
            className={`${isOwner ? "lg:col-span-7" : "lg:col-span-12"} bg-white rounded-3xl border border-stone-200/80 p-5 space-y-4`}
          >
            <h3 className="text-sm font-extrabold text-stone-900">
              Active Regional Hubs Directory
            </h3>
            {loadingHubs ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-stone-500">
                <Loader2 className="w-5 h-5 animate-spin text-[#058E63]" />
                <span>Loading regional collection hubs...</span>
              </div>
            ) : hubs.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-500">
                No regional hubs configured yet. Create district hubs (e.g. Bogura, Jashore,
                Sirajganj) and assign sources inside Sources &amp; Pilot.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {hubs.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            h.isActive
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-stone-200 text-stone-700"
                          }`}
                        >
                          {h.isActive ? "Active" : "Inactive"}
                        </span>
                        <h4 className="text-sm font-extrabold text-stone-900 mt-1">
                          {h.name}
                        </h4>
                        <p className="text-xs text-stone-600 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#058E63]" />
                          <span>
                            {[h.upazila, h.district].filter(Boolean).join(", ")}
                          </span>
                        </p>
                      </div>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => startEditHub(h)}
                          className="p-2 rounded-xl bg-white border border-stone-200 hover:border-[#0F3D2E] text-stone-700 cursor-pointer"
                          title="Edit Hub"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {h.address && (
                      <p className="text-[11px] text-stone-500">{h.address}</p>
                    )}
                    <div className="pt-2 border-t border-stone-200/70 flex items-center justify-between text-[11px] text-stone-600">
                      <span className="font-bold text-[#045D41]">
                        {h.assignedSourceCount} assigned source(s)
                      </span>
                      {(h.managerName || h.managerPhone) && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="w-3 h-3" />
                          {h.managerName ? `${h.managerName} · ` : ""}
                          {h.managerPhone}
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

      {/* ==================================================================== */}
      {/* SUB-TAB 2: COURIER PARTNER CONSIGNMENTS                              */}
      {/* ==================================================================== */}
      {subTab === "couriers" && (
        <div className="space-y-5">
          {/* Provider API Readiness Chips */}
          {caps && (
            <div className="bg-white rounded-3xl border border-stone-200/80 p-4 flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-extrabold text-stone-700 mr-1">
                Courier Partner API Status:
              </span>
              {(["steadfast", "pathao", "redx", "manual"] as const).map((p) => {
                const status = caps[p];
                const isLive = status === "live" || status === "ready";
                return (
                  <span
                    key={p}
                    className={`px-3 py-1 rounded-full font-extrabold border ${
                      isLive
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : "bg-amber-50 border-amber-200 text-amber-900"
                    }`}
                  >
                    {PROVIDER_LABELS[p]}: {status === "live" ? "Live API" : status === "ready" ? "Ready" : "Manual-Ready"}
                  </span>
                );
              })}
            </div>
          )}

          {/* Create Consignment Form */}
          <form
            onSubmit={handleCreateConsignment}
            className="bg-white rounded-3xl border border-stone-200/80 p-5 space-y-4"
          >
            <h3 className="text-sm font-extrabold text-stone-900 flex items-center gap-2">
              <Send className="w-4 h-4 text-[#058E63]" />
              <span>Book Courier Consignment &amp; Sync Order Tracking</span>
            </h3>

            {courierError && !migrationMissing && (
              <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
                {courierError}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Active Order *
                </label>
                <select
                  required
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E]"
                >
                  <option value="">Select Order...</option>
                  {activeOrderChoices.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderCode} ({o.customerDistrict} · {o.orderStatus})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Courier Partner *
                </label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as CourierProvider)}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E]"
                >
                  <option value="steadfast">Steadfast Courier</option>
                  <option value="pathao">Pathao Parcel</option>
                  <option value="redx">RedX Logistics</option>
                  <option value="manual">Manual Courier</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Tracking Code (Optional override)
                </label>
                <input
                  value={manualTracking}
                  onChange={(e) => setManualTracking(e.target.value)}
                  placeholder="Auto-generated if empty"
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#0F3D2E]"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={dispatching}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] disabled:opacity-50 text-white font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {dispatching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Truck className="w-4 h-4 text-amber-300" />
                  )}
                  <span>Dispatch Consignment</span>
                </button>
              </div>
            </div>
          </form>

          {/* Consignments History Table */}
          <div className="bg-white rounded-3xl border border-stone-200/80 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-stone-900">
              Recent Courier Consignments ({consignments.length})
            </h3>
            {loadingCouriers ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-stone-500">
                <Loader2 className="w-5 h-5 animate-spin text-[#058E63]" />
                <span>Loading consignments...</span>
              </div>
            ) : consignments.length === 0 ? (
              <p className="py-8 text-center text-xs text-stone-500">
                No courier consignments dispatched yet.
              </p>
            ) : (
              <div className="overflow-x-auto border border-stone-200 rounded-2xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 text-stone-600 font-extrabold border-b border-stone-200">
                    <tr>
                      <th className="px-3.5 py-2.5">Order ID</th>
                      <th className="px-3.5 py-2.5">Provider</th>
                      <th className="px-3.5 py-2.5">Tracking Code</th>
                      <th className="px-3.5 py-2.5">District</th>
                      {isOwner && <th className="px-3.5 py-2.5 text-right">COD Amount</th>}
                      <th className="px-3.5 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {consignments.map((c) => (
                      <tr key={c.id} className="hover:bg-stone-50/70">
                        <td className="px-3.5 py-2.5 font-mono font-bold text-[#0F3D2E]">
                          {c.orderCode}
                        </td>
                        <td className="px-3.5 py-2.5 font-bold text-stone-800">
                          {PROVIDER_LABELS[c.provider] || c.provider}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span className="inline-flex items-center gap-1.5 font-mono font-bold bg-stone-100 px-2 py-0.5 rounded-lg">
                            {c.trackingCode || c.consignmentId || "—"}
                            {c.trackingCode && (
                              <button
                                type="button"
                                onClick={() => void handleCopy(c.trackingCode)}
                                className="text-stone-500 hover:text-stone-900 cursor-pointer"
                                title="Copy tracking code"
                              >
                                {copiedTracking === c.trackingCode ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            )}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-stone-600">
                          {c.recipientDistrict || "—"}
                        </td>
                        {isOwner && (
                          <td className="px-3.5 py-2.5 text-right font-mono font-bold text-stone-900">
                            {c.codAmount != null ? `৳${c.codAmount}` : "—"}
                          </td>
                        )}
                        <td className="px-3.5 py-2.5">
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-extrabold uppercase">
                            {c.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 3: AUTOMATED PAYOUT DISBURSEMENT READINESS (OWNER ONLY)      */}
      {/* ==================================================================== */}
      {subTab === "disbursements" && isOwner && (
        <div className="bg-white rounded-3xl border border-stone-200/80 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-stone-900">
                Payout Automation Readiness &amp; Disbursement Ledger
              </h3>
              <p className="text-xs text-stone-500">
                Manual verified TrxID payouts remain active in Payouts &amp; Holds. Add
                bKash B2C or Nagad Disbursement secrets to Cloudflare Workers when ready to
                automate settlements.
              </p>
            </div>
            {payoutCaps && (
              <div className="flex flex-wrap gap-2 text-[11px] font-extrabold">
                <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Manual Ledger: Active
                </span>
                <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900">
                  bKash B2C: {payoutCaps.bkashB2c === "live" ? "Live" : "Manual Mode"}
                </span>
                <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-900">
                  Nagad Disburse: {payoutCaps.nagadDisburse === "live" ? "Live" : "Manual Mode"}
                </span>
              </div>
            )}
          </div>

          {jobsError && (
            <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
              {jobsError}
            </p>
          )}

          {loadingJobs ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-stone-500">
              <Loader2 className="w-5 h-5 animate-spin text-[#058E63]" />
              <span>Loading disbursement jobs...</span>
            </div>
          ) : jobs.length === 0 ? (
            <p className="py-8 text-center text-xs text-stone-500">
              No automated payout disbursement jobs recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto border border-stone-200 rounded-2xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 text-stone-600 font-extrabold border-b border-stone-200">
                  <tr>
                    <th className="px-3.5 py-2.5">Source</th>
                    <th className="px-3.5 py-2.5">Provider</th>
                    <th className="px-3.5 py-2.5">Account</th>
                    <th className="px-3.5 py-2.5 text-right">Amount</th>
                    <th className="px-3.5 py-2.5">External Ref</th>
                    <th className="px-3.5 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {jobs.map((j) => (
                    <tr key={j.id}>
                      <td className="px-3.5 py-2.5 font-bold text-stone-900">
                        {j.sourceName}
                      </td>
                      <td className="px-3.5 py-2.5 uppercase font-bold text-stone-700">
                        {j.provider}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono">{j.accountNumber}</td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-black text-[#0F3D2E]">
                        ৳{j.amount}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-stone-600">
                        {j.externalRef || "—"}
                      </td>
                      <td className="px-3.5 py-2.5 uppercase font-extrabold text-[10px]">
                        {j.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
