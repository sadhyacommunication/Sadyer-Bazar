"use client";

import React, { useState } from "react";
import {
  Truck,
  PhoneCall,
  Copy,
  Check,
  Compass,
  Building2,
  Home,
  CheckCircle2,
  Navigation,
} from "lucide-react";
import { OrderStatus } from "@/types";
import { useI18n } from "@/i18n/context";
import { formatPhoneDisplay } from "@/i18n/format";

interface TransitRadarProps {
  orderStatus: OrderStatus;
  deliveryZone: string;
  deliveryAddress: string;
  courierName?: string;
  trackingReference?: string;
  riderName?: string;
  riderPhone?: string;
  supportPhone: string;
}

const WAYPOINT_ICONS = [Navigation, Truck, Building2, Home] as const;

export default function TransitRadar({
  orderStatus,
  deliveryZone,
  deliveryAddress,
  courierName,
  trackingReference,
  riderName,
  riderPhone,
  supportPhone,
}: TransitRadarProps) {
  const { locale, dict } = useI18n();
  const t = dict.tracking.transit;
  const [copiedRef, setCopiedRef] = useState(false);

  const handleCopyRef = (refText: string) => {
    navigator.clipboard.writeText(refText);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  };

  const getActiveWaypointIndex = (status: OrderStatus) => {
    switch (status) {
      case "pending":
      case "confirmed":
      case "awaiting_collection":
        return 0; // Village Source / Dhunot Hub
      case "collected":
      case "processing":
        return 1; // Packaging & Jamuna Bridge Expressway
      case "shipped":
      case "delivery_failed":
      case "returned":
        return 2; // Dhaka Niketan Central Hub to Local Route
      case "delivered":
        return 3; // Doorstep
      default:
        return 0;
    }
  };

  const activeWaypoint = getActiveWaypointIndex(orderStatus);

  return (
    <div className="space-y-4">
      {/* Visual Route Schematic Card */}
      <div className="p-6 sm:p-8 rounded-3xl bg-white border border-stone-200/90 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#058E63]">
              <Compass className="w-4 h-4 text-emerald-700" />
              {t.headerBadge}
            </span>
            <h3 className="text-lg font-black text-stone-900">
              {t.headerTitle}
            </h3>
          </div>
          <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-900 border border-emerald-200 text-xs font-bold font-mono">
            {t.corridorPill}
          </span>
        </div>

        {/* 4-Step Animated Geographic Route Nodes */}
        <div className="relative">
          {/* Connecting Line (Desktop) */}
          <div className="hidden sm:block absolute top-7 left-8 right-8 h-1 bg-stone-200 z-0">
            <div
              className="h-full bg-[#058E63] transition-all duration-700 ease-out"
              style={{
                width: `${(activeWaypoint / (t.waypoints.length - 1)) * 100}%`,
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 relative z-10">
            {t.waypoints.map((wp, idx) => {
              const isPast = idx < activeWaypoint;
              const isCurrent = idx === activeWaypoint;
              const IconComp = WAYPOINT_ICONS[idx] || Home;
              const subtext =
                idx === 3
                  ? deliveryAddress ||
                    (deliveryZone === "inside_dhaka"
                      ? t.destinationInside
                      : t.destinationOutside)
                  : wp.desc;

              return (
                <div
                  key={idx}
                  className={`p-4 rounded-2xl border transition-all ${
                    isCurrent
                      ? "border-2 border-[#058E63] bg-emerald-50/60 shadow-xs ring-2 ring-emerald-500/20"
                      : isPast
                      ? "border-emerald-200 bg-emerald-50/20"
                      : "border-stone-200 bg-stone-50/50 opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div
                      className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold transition-all shadow-xs ${
                        isCurrent
                          ? "bg-[#058E63] text-amber-300 scale-105"
                          : isPast
                          ? "bg-emerald-600 text-white"
                          : "bg-stone-200 text-stone-600"
                      }`}
                    >
                      {isPast ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <IconComp className="w-5 h-5" />
                      )}
                    </div>

                    <span
                      className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                        isCurrent
                          ? "bg-[#D97706] text-white"
                          : isPast
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-stone-200 text-stone-600"
                      }`}
                    >
                      {isCurrent ? t.activeRadarPill : wp.badge}
                    </span>
                  </div>

                  <h4 className="text-xs sm:text-sm font-extrabold text-stone-900 line-clamp-1">
                    {wp.title}
                  </h4>
                  <p className="text-[11px] text-[#058E63] font-medium truncate">
                    {wp.subtitle}
                  </p>
                  <p className="text-[11px] text-stone-500 mt-1 line-clamp-2">
                    {subtext}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Assigned Courier & Delivery Rider Dispatch Card */}
      {courierName && (
        <div className="p-5 sm:p-6 rounded-3xl bg-blue-50/90 border border-blue-200/90 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-md">
              <Truck className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-800">
                {t.courierEyebrow}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-base sm:text-lg font-black text-stone-900">
                  {courierName}
                </h4>
                {trackingReference && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs px-2.5 py-1 rounded-xl bg-white border border-blue-200 text-blue-950 font-bold">
                    {t.refPrefix} {trackingReference}
                    <button
                      type="button"
                      onClick={() => handleCopyRef(trackingReference)}
                      className="p-0.5 hover:text-blue-600 cursor-pointer"
                      title={t.copyRefTitle}
                    >
                      {copiedRef ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-stone-400" />
                      )}
                    </button>
                  </span>
                )}
              </div>

              {riderName && (
                <p className="text-xs text-stone-700">
                  {t.riderLabel}{" "}
                  <strong className="text-stone-900 font-bold">
                    {riderName}
                  </strong>
                </p>
              )}
            </div>
          </div>

          {/* Quick Actions (Call Rider / Call Hotline) */}
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
            {riderPhone && (
              <a
                href={`tel:${riderPhone}`}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>
                  {t.callRiderPrefix} ({formatPhoneDisplay(riderPhone, locale)})
                </span>
              </a>
            )}
            <a
              href={`tel:${supportPhone}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 text-xs font-bold transition"
            >
              <span>{t.hotlineHelp}</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
