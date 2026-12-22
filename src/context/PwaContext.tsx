"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export type PwaPlatformHint = "native" | "ios" | "in_app" | "browser";

interface PwaContextValue {
  isReady: boolean;
  isInstalled: boolean;
  canNativeInstall: boolean;
  isIos: boolean;
  isInAppBrowser: boolean;
  platformHint: PwaPlatformHint;
  isOffline: boolean;
  updateAvailable: boolean;
  isPrompting: boolean;
  justInstalled: boolean;
  isBannerDismissed: boolean;
  isGuideOpen: boolean;
  openGuide: () => void;
  closeGuide: () => void;
  dismissBanner: () => void;
  promptInstall: () => Promise<"accepted" | "dismissed" | "guide">;
  applyUpdate: () => void;
}

const DISMISS_KEY = "sb_pwa_install_dismissed_at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes

const PwaContext = createContext<PwaContextValue | undefined>(undefined);

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const mq = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
    true;
  const twa = document.referrer?.startsWith("android-app://") ?? false;
  return mq || iosStandalone || twa;
}

function detectIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS 13+ reports Macintosh with touch points
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

function detectInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|MicroMessenger|;\s*wv\)/i.test(
    ua
  );
}

function readBannerDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [canNativeInstall, setCanNativeInstall] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const [isBannerDismissed, setIsBannerDismissed] = useState(true);
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const reloadingRef = useRef(false);
  const lastUpdateCheckRef = useRef(0);

  const dismissBanner = useCallback(() => {
    setIsBannerDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, []);

  const openGuide = useCallback(() => setIsGuideOpen(true), []);
  const closeGuide = useCallback(() => setIsGuideOpen(false), []);

  // Platform, install state, and network connectivity listeners
  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsInstalled(detectStandalone());
    setIsIos(detectIos());
    setIsInAppBrowser(detectInAppBrowser());
    setIsOffline(!navigator.onLine);
    setIsBannerDismissed(readBannerDismissed());
    setIsReady(true);

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredPromptRef.current = event as BeforeInstallPromptEvent;
      setCanNativeInstall(true);
    };

    const onAppInstalled = () => {
      deferredPromptRef.current = null;
      setCanNativeInstall(false);
      setIsInstalled(true);
      setIsGuideOpen(false);
      setJustInstalled(true);
      window.setTimeout(() => setJustInstalled(false), 5000);
    };

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    const displayModeMq = window.matchMedia?.("(display-mode: standalone)");
    const onDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) setIsInstalled(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    displayModeMq?.addEventListener?.("change", onDisplayModeChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      displayModeMq?.removeEventListener?.("change", onDisplayModeChange);
    };
  }, []);

  // Service Worker registration and safe update detection
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    const isSecureOrigin =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecureOrigin) return;

    let reg: ServiceWorkerRegistration | null = null;
    let cancelled = false;

    const markWaiting = (worker: ServiceWorker | null) => {
      if (!worker || cancelled) return;
      waitingWorkerRef.current = worker;
      setUpdateAvailable(true);
    };

    const registerSw = async () => {
      try {
        reg = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        if (cancelled) return;

        if (reg.waiting && navigator.serviceWorker.controller) {
          markWaiting(reg.waiting);
        }

        reg.addEventListener("updatefound", () => {
          const installing = reg?.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              markWaiting(installing);
            }
          });
        });

        lastUpdateCheckRef.current = Date.now();
      } catch {
        // Non-fatal: site remains 100% functional without SW
      }
    };

    const onVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        reg &&
        Date.now() - lastUpdateCheckRef.current > UPDATE_CHECK_INTERVAL_MS
      ) {
        lastUpdateCheckRef.current = Date.now();
        reg.update().catch(() => {});
      }
    };

    if (document.readyState === "complete") {
      registerSw();
    } else {
      window.addEventListener("load", registerSw, { once: true });
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      window.removeEventListener("load", registerSw);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    const promptEvent = deferredPromptRef.current;
    if (!promptEvent) {
      setIsGuideOpen(true);
      return "guide" as const;
    }

    setIsPrompting(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      deferredPromptRef.current = null;
      setCanNativeInstall(false);
      if (choice.outcome === "accepted") {
        setIsInstalled(true);
        setJustInstalled(true);
        window.setTimeout(() => setJustInstalled(false), 5000);
        return "accepted" as const;
      }
      dismissBanner();
      return "dismissed" as const;
    } catch {
      setIsGuideOpen(true);
      return "guide" as const;
    } finally {
      setIsPrompting(false);
    }
  }, [dismissBanner]);

  const applyUpdate = useCallback(() => {
    const worker = waitingWorkerRef.current;
    if (!worker || !("serviceWorker" in navigator)) {
      window.location.reload();
      return;
    }
    const onControllerChange = () => {
      if (reloadingRef.current) return;
      reloadingRef.current = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
      { once: true }
    );
    worker.postMessage({ type: "SKIP_WAITING" });
    setUpdateAvailable(false);
  }, []);

  const platformHint: PwaPlatformHint = useMemo(() => {
    if (canNativeInstall) return "native";
    if (isInAppBrowser) return "in_app";
    if (isIos) return "ios";
    return "browser";
  }, [canNativeInstall, isInAppBrowser, isIos]);

  const value = useMemo<PwaContextValue>(
    () => ({
      isReady,
      isInstalled,
      canNativeInstall,
      isIos,
      isInAppBrowser,
      platformHint,
      isOffline,
      updateAvailable,
      isPrompting,
      justInstalled,
      isBannerDismissed,
      isGuideOpen,
      openGuide,
      closeGuide,
      dismissBanner,
      promptInstall,
      applyUpdate,
    }),
    [
      isReady,
      isInstalled,
      canNativeInstall,
      isIos,
      isInAppBrowser,
      platformHint,
      isOffline,
      updateAvailable,
      isPrompting,
      justInstalled,
      isBannerDismissed,
      isGuideOpen,
      openGuide,
      closeGuide,
      dismissBanner,
      promptInstall,
      applyUpdate,
    ]
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) {
    throw new Error("usePwa must be used within a PwaProvider");
  }
  return ctx;
}
