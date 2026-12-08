"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import {
  CheckCircle2,
  Fish,
  Scale,
  Truck,
  Sparkles,
  Radio,
  Play,
  Pause,
  Compass,
  PackageCheck,
  ChevronRight,
  Clock,
  Layers,
} from "lucide-react";
import { OrderStatus } from "@/types";
import { useI18n } from "@/i18n/context";
import { formatPercent, toLocaleDigits } from "@/i18n/format";

interface MotionStageViewerProps {
  currentStatus: OrderStatus;
  orderCode: string;
  orderDate: string;
  hasPreorderItems?: boolean;
}

const STAGE_META: {
  key: OrderStatus;
  stepNum: number;
  imageBg: string;
  accentColor: string;
}[] = [
  {
    key: "pending",
    stepNum: 1,
    imageBg: "/images/banners/hero-gawa-ghee-bogura-doi.jpg",
    accentColor: "#F59E0B",
  },
  {
    key: "confirmed",
    stepNum: 2,
    imageBg: "/images/banners/hero-jamuna-river-dawn.jpg",
    accentColor: "#10B981",
  },
  {
    key: "processing",
    stepNum: 3,
    imageBg: "/images/banners/jamuna-fisherman-banner.jpg",
    accentColor: "#06B6D4",
  },
  {
    key: "shipped",
    stepNum: 4,
    imageBg: "/images/banners/hero-village-deshi-poultry.jpg",
    accentColor: "#3B82F6",
  },
  {
    key: "delivered",
    stepNum: 5,
    imageBg: "/images/hero-banner-bn.jpg",
    accentColor: "#059669",
  },
];

export default function MotionStageViewer({
  currentStatus,
  orderCode,
}: MotionStageViewerProps) {
  const { locale, dict } = useI18n();
  const t = dict.tracking.motion;

  // Map extended marketplace collection/delivery statuses cleanly onto the 5 visual stages
  const normalizedStageKey: OrderStatus =
    currentStatus === "awaiting_collection" || currentStatus === "collected"
      ? "processing"
      : currentStatus === "delivery_failed" || currentStatus === "returned"
        ? "shipped"
        : currentStatus;

  // Determine actual current stage index from order status
  const currentActualIndex = Math.max(
    0,
    STAGE_META.findIndex((s) => s.key === normalizedStageKey)
  );

  // Selected stage for interactive storyboard preview (defaults to current actual status)
  const [selectedStageIndex, setSelectedStageIndex] =
    useState<number>(currentActualIndex);
  const [isPlayingMotion, setIsPlayingMotion] = useState<boolean>(true);
  const [motionTick, setMotionTick] = useState<number>(0);

  // Update selected stage when order updates
  useEffect(() => {
    setSelectedStageIndex(currentActualIndex);
  }, [currentActualIndex]);

  // Motion animation ticker for live dynamic effects (pulses, waves, gauges)
  useEffect(() => {
    if (!isPlayingMotion) return;
    const interval = setInterval(() => {
      setMotionTick((prev) => (prev + 1) % 360);
    }, 50);
    return () => clearInterval(interval);
  }, [isPlayingMotion]);

  const activeMeta = STAGE_META[selectedStageIndex] || STAGE_META[0];
  const activeCopy = t.stages[selectedStageIndex] || t.stages[0];
  const isViewingLiveStage = selectedStageIndex === currentActualIndex;

  // Calculate dynamic progress percent
  const progressPercent = Math.min(
    100,
    Math.round(((currentActualIndex + 1) / STAGE_META.length) * 100)
  );

  return (
    <div className="rounded-3xl overflow-hidden border border-emerald-950/20 bg-stone-900 text-white shadow-2xl space-y-0">
      {/* Top Header / Live Telemetry Bar */}
      <div className="bg-[#0A291F] px-5 sm:px-8 py-3.5 border-b border-emerald-800/40 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
          </span>
          <span className="font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            {t.topBarTitle}
          </span>
          <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-emerald-900/80 text-[10px] font-mono text-emerald-200 border border-emerald-700/50">
            {t.orderPrefix}
            {orderCode}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 bg-black/40 px-3 py-1 rounded-xl border border-white/10 text-[11px] text-stone-300">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>{t.progressLabel}</span>
            <strong className="text-white font-mono">
              {formatPercent(progressPercent, locale)}
            </strong>
          </div>

          <button
            type="button"
            onClick={() => setIsPlayingMotion(!isPlayingMotion)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold transition cursor-pointer"
            title={isPlayingMotion ? t.pauseTitle : t.playTitle}
          >
            {isPlayingMotion ? (
              <>
                <Pause className="w-3 h-3 text-amber-400" /> {t.motionActive}
              </>
            ) : (
              <>
                <Play className="w-3 h-3 text-emerald-400" /> {t.playMotion}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Cinematic Motion Canvas Window */}
      <div className="relative min-h-[380px] sm:min-h-[460px] flex flex-col justify-between p-6 sm:p-10 overflow-hidden bg-stone-950">
        {/* Dynamic Background Image with Ken-Burns Motion & Ambient Glow */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          <Image
            src={activeMeta.imageBg}
            alt={activeCopy.label}
            fill
            sizes="(max-width: 768px) 100vw, 1200px"
            priority
            className={`object-cover transition-transform duration-1000 ease-out ${
              isPlayingMotion ? "scale-105" : "scale-100"
            }`}
            style={{
              filter: "brightness(0.32) saturate(1.2)",
              transform: isPlayingMotion
                ? `scale(1.08) translate(${Math.sin(motionTick * 0.02) * 4}px, ${
                    Math.cos(motionTick * 0.02) * 3
                  }px)`
                : "none",
            }}
          />
          {/* Radial Ambient Gradient Overlays */}
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/60 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-stone-950/90 via-stone-950/40 to-transparent" />

          {/* Animated SVG River Waves / Water Ripples (Stages 1 & 2) */}
          {(selectedStageIndex === 0 || selectedStageIndex === 1) && (
            <svg
              className="absolute bottom-0 left-0 right-0 w-full h-32 opacity-25 pointer-events-none"
              viewBox="0 0 1440 320"
              preserveAspectRatio="none"
            >
              <path
                fill="#10B981"
                d={`M0,${160 + Math.sin(motionTick * 0.05) * 20} C320,${
                  220 + Math.cos(motionTick * 0.05) * 20
                } 480,${100 - Math.sin(motionTick * 0.05) * 20} 720,${
                  180 + Math.sin(motionTick * 0.05) * 15
                } C960,${240 - Math.cos(motionTick * 0.05) * 20} 1200,${
                  120 + Math.sin(motionTick * 0.05) * 15
                } 1440,${180} L1440,320 L0,320 Z`}
              />
            </svg>
          )}

          {/* Animated Cold Mist Vapor Particles (Stage 3 - Cold-Chain Ice Box) */}
          {selectedStageIndex === 2 && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              <div
                className="absolute w-96 h-96 rounded-full bg-cyan-500/10 blur-3xl"
                style={{
                  top: `${20 + Math.sin(motionTick * 0.04) * 10}%`,
                  right: `${15 + Math.cos(motionTick * 0.03) * 10}%`,
                }}
              />
              <div
                className="absolute w-72 h-72 rounded-full bg-emerald-400/10 blur-3xl"
                style={{
                  bottom: `${10 + Math.cos(motionTick * 0.03) * 10}%`,
                  left: `${20 + Math.sin(motionTick * 0.04) * 10}%`,
                }}
              />
            </div>
          )}

          {/* Animated Speed Lines / Highway Radar (Stage 4 - Transit) */}
          {selectedStageIndex === 3 && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-30">
              <div
                className="w-full h-0.5 bg-gradient-to-r from-transparent via-blue-400 to-transparent absolute"
                style={{
                  top: "45%",
                  transform: `translateX(${((motionTick * 8) % 1400) - 700}px)`,
                }}
              />
              <div
                className="w-full h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent absolute"
                style={{
                  top: "60%",
                  transform: `translateX(${((motionTick * 12) % 1400) - 700}px)`,
                }}
              />
            </div>
          )}

          {/* Golden Celebration Sparkles (Stage 5 - Delivered) */}
          {selectedStageIndex === 4 && (
            <div className="absolute inset-0 pointer-events-none">
              <div
                className="absolute w-full h-full bg-radial from-emerald-500/20 via-transparent to-transparent animate-pulse"
                style={{ animationDuration: "3s" }}
              />
            </div>
          )}
        </div>

        {/* Top HUD: Stage Number & Status Pill */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center font-black text-lg shadow-lg border"
              style={{
                backgroundColor: activeMeta.accentColor,
                color: "#FFFFFF",
                borderColor: "rgba(255,255,255,0.25)",
              }}
            >
              {toLocaleDigits(activeMeta.stepNum, locale)}
            </div>
            <div>
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-amber-400" />
                {t.stageOfPrefix} {toLocaleDigits(activeMeta.stepNum, locale)}{" "}
                {t.stageOfMiddle} {toLocaleDigits(STAGE_META.length, locale)}:{" "}
                {activeCopy.subLabel}
              </span>
              <h2 className="text-xl sm:text-3xl font-black text-white mt-0.5 drop-shadow-md">
                {activeCopy.label}
              </h2>
            </div>
          </div>

          {/* Active Live Indicator Badge */}
          <div className="flex items-center gap-2">
            {isViewingLiveStage ? (
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-xs font-black shadow-inner">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                {t.liveMilestoneBadge}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setSelectedStageIndex(currentActualIndex)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-emerald-600 border border-white/20 text-white text-xs font-bold transition cursor-pointer"
              >
                <span>
                  {t.jumpToLivePrefix}
                  {toLocaleDigits(currentActualIndex + 1, locale)}
                </span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Middle Stage Content & Dynamic Graphic Widget */}
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 my-6 items-center">
          {/* Left Description & Tagline */}
          <div className="lg:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 text-amber-300 text-xs font-extrabold">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{activeCopy.badge}</span>
            </div>

            <p className="text-base sm:text-lg font-bold text-emerald-200">
              {activeCopy.tagline}
            </p>

            <p className="text-xs sm:text-sm text-stone-300 leading-relaxed max-w-xl">
              {activeCopy.description}
            </p>

            {/* Quick Live Verification Metrics Card */}
            <div className="grid grid-cols-3 gap-2.5 pt-2 max-w-lg">
              {activeCopy.metrics.map((m, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl bg-black/40 backdrop-blur-md border border-white/10 text-center"
                >
                  <span className="block text-[10px] uppercase font-bold text-stone-400">
                    {m.label}
                  </span>
                  <span className="block text-xs font-black text-emerald-300 font-mono mt-0.5 truncate">
                    {m.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Visual Motion Stage Icon / Hologram */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
              {/* Pulsing Concentric Radar Rings */}
              <div
                className="absolute inset-0 rounded-full border border-emerald-400/30 animate-ping pointer-events-none"
                style={{ animationDuration: "3s" }}
              />
              <div
                className="absolute inset-4 rounded-full border-2 border-emerald-500/20 pointer-events-none"
                style={{
                  transform: `rotate(${motionTick * 0.5}deg)`,
                  borderStyle: "dashed",
                }}
              />
              <div
                className="absolute inset-8 rounded-full border border-cyan-400/30 pointer-events-none"
                style={{
                  transform: `rotate(-${motionTick * 0.8}deg)`,
                }}
              />

              {/* Central Glowing Icon Sphere */}
              <div
                className="relative w-28 h-28 rounded-3xl flex items-center justify-center shadow-2xl backdrop-blur-md border border-white/30"
                style={{
                  backgroundColor: "rgba(10, 41, 31, 0.85)",
                  boxShadow: `0 0 35px ${activeMeta.accentColor}55`,
                }}
              >
                {activeMeta.key === "pending" && (
                  <CheckCircle2 className="w-12 h-12 text-amber-400 animate-pulse" />
                )}
                {activeMeta.key === "confirmed" && (
                  <Fish
                    className="w-12 h-12 text-emerald-400"
                    style={{
                      transform: `rotate(${Math.sin(motionTick * 0.08) * 12}deg)`,
                    }}
                  />
                )}
                {activeMeta.key === "processing" && (
                  <Scale
                    className="w-12 h-12 text-cyan-400"
                    style={{
                      transform: `rotate(${Math.sin(motionTick * 0.05) * 8}deg)`,
                    }}
                  />
                )}
                {activeMeta.key === "shipped" && (
                  <Truck
                    className="w-12 h-12 text-blue-400"
                    style={{
                      transform: `translateX(${
                        Math.sin(motionTick * 0.1) * 6
                      }px)`,
                    }}
                  />
                )}
                {activeMeta.key === "delivered" && (
                  <PackageCheck className="w-12 h-12 text-emerald-400 scale-110 animate-bounce" />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Interactive Storyboard Scrubber (Click any stage to inspect) */}
        <div className="relative z-10 pt-4 border-t border-white/10">
          <div className="flex items-center justify-between text-xs text-stone-400 mb-2">
            <span className="flex items-center gap-1 font-bold text-stone-300">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              {t.storyboardLabel}
            </span>
            <span className="font-mono text-[11px] text-emerald-400">
              {t.activeStagePrefix}
              {toLocaleDigits(activeMeta.stepNum, locale)}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1.5 sm:gap-3">
            {STAGE_META.map((s, idx) => {
              const stageCopy = t.stages[idx] || t.stages[0];
              const isCompleted = idx <= currentActualIndex;
              const isSelected = idx === selectedStageIndex;
              const isActualCurrent = idx === currentActualIndex;

              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setSelectedStageIndex(idx)}
                  className={`p-2 sm:p-3 rounded-2xl text-left transition-all cursor-pointer relative ${
                    isSelected
                      ? "bg-white/20 border-2 border-emerald-400 shadow-md scale-[1.02]"
                      : isCompleted
                      ? "bg-emerald-950/40 hover:bg-white/10 border border-emerald-500/30"
                      : "bg-black/30 hover:bg-white/5 border border-white/10 opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center ${
                        isCompleted
                          ? "bg-emerald-500 text-white"
                          : "bg-stone-700 text-stone-300"
                      }`}
                    >
                      {isCompleted ? "✓" : toLocaleDigits(idx + 1, locale)}
                    </span>
                    {isActualCurrent && (
                      <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-full bg-[#C83E2B] text-[9px] font-bold text-white">
                        {t.livePill}
                      </span>
                    )}
                  </div>
                  <span className="block text-[11px] sm:text-xs font-bold text-white mt-1.5 truncate">
                    {stageCopy.shortLabel}
                  </span>
                  <span className="hidden sm:block text-[10px] text-stone-400 truncate">
                    {stageCopy.subLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
