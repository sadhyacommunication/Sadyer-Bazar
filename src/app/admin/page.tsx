"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  CreditCard,
  Settings,
  ClipboardList,
  Plus,
  Trash2,
  Printer,
  CheckCircle2,
  Flame,
  Truck,
  ExternalLink,
  Search,
  Lock,
  ShieldCheck,
  TrendingUp,
  Edit3,
  X,
  Leaf,
  Scale,
  Tag,
  Download,
  Copy,
  Check,
  MessageSquare,
  Phone,
  Mail,
  AlertCircle,
  Loader2,
  LogOut,
  RefreshCw,
  Layers,
  Sparkles,
  Database,
  Palette,
  Sliders,
  Sprout,
  Banknote,
  Activity,
  BarChart3,
  AlertTriangle,
  Users,
  KeyRound,
  MapPin,
  Building2,
} from "lucide-react";
import { rememberRecentOrderInSession, useStore } from "@/context/StoreContext";
import { checkRateLimit } from "@/lib/security";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchAuthenticatedAdminDataFromSupabase } from "@/services/supabaseSync";
import {
  adminFetchQrProofUrl,
  adminGetMyProfile,
  adminMarkCodCollected,
} from "@/services/sourceApi";
import HeroCmsManager from "@/components/admin/HeroCmsManager";
import PreorderManager from "@/components/admin/PreorderManager";
import BrandIdentityManager from "@/components/admin/BrandIdentityManager";
import SectionCmsManager from "@/components/admin/SectionCmsManager";
import SourceManagementPanel from "@/components/admin/marketplace/SourceManagementPanel";
import ProductReviewPanel from "@/components/admin/marketplace/ProductReviewPanel";
import ModeratorPreReviewPanel from "@/components/admin/marketplace/ModeratorPreReviewPanel";
import ModeratorLogisticsPanel from "@/components/admin/marketplace/ModeratorLogisticsPanel";
import PayoutsLedgerPanel from "@/components/admin/marketplace/PayoutsLedgerPanel";
import CollectionListPanel from "@/components/admin/marketplace/CollectionListPanel";
import ComplaintsPanel from "@/components/admin/marketplace/ComplaintsPanel";
import ProfitReportsPanel from "@/components/admin/marketplace/ProfitReportsPanel";
import ActivityLogPanel from "@/components/admin/marketplace/ActivityLogPanel";
import CustomersCodPanel from "@/components/admin/marketplace/CustomersCodPanel";
import TeamAndMfaPanel from "@/components/admin/marketplace/TeamAndMfaPanel";
import HubsAndLogisticsPanel from "@/components/admin/marketplace/HubsAndLogisticsPanel";
import OrderSourceBreakdown from "@/components/admin/marketplace/OrderSourceBreakdown";
import AdminNotificationBell from "@/components/admin/marketplace/AdminNotificationBell";
import { BilingualFieldTabs } from "@/components/admin/BilingualFieldTabs";
import type { Locale } from "@/i18n/config";
import {
  Category,
  ContactMessage,
  Coupon,
  Order,
  OrderStatus,
  Product,
  SiteSettings,
} from "@/types";

const PRESET_PRODUCT_IMAGES = [
  {
    label: "Jamuna Mixed Fish",
    value: "/images/products/jamuna-fish.jpg",
  },
  {
    label: "Jamuna Big Fish",
    value: "/images/products/jamuna-big-fish.jpg",
  },
  {
    label: "Pure Gawa Ghee",
    value: "/images/products/gawa-ghee.jpg",
  },
  {
    label: "Bogura Shahi Doi",
    value: "/images/products/bogura-doi.jpg",
  },
  {
    label: "Deshi Chicken",
    value: "/images/products/deshi-chicken.jpg",
  },
  {
    label: "Deshi Eggs",
    value: "/images/products/deshi-eggs.jpg",
  },
  {
    label: "Full Fiber Red Rice",
    value: "/images/products/red-rice.jpg",
  },
  {
    label: "Pure Sundarban Honey",
    value: "/images/products/sundarban-honey.jpg",
  },
];

const PRESET_CATEGORY_IMAGES = [
  {
    label: "Jamuna Mixed Fish",
    value: "/images/products/jamuna-fish.jpg",
  },
  {
    label: "Jamuna Big Fish",
    value: "/images/products/jamuna-big-fish.jpg",
  },
  {
    label: "Pure Gawa Ghee",
    value: "/images/products/gawa-ghee.jpg",
  },
  {
    label: "Bogura Shahi Doi",
    value: "/images/products/bogura-doi.jpg",
  },
  {
    label: "Deshi Meat & Poultry",
    value: "/images/products/deshi-chicken.jpg",
  },
  {
    label: "Deshi Chicken Eggs",
    value: "/images/products/deshi-eggs.jpg",
  },
  {
    label: "Full Fiber Red Rice",
    value: "/images/products/red-rice.jpg",
  },
  {
    label: "Pure Sundarban Honey",
    value: "/images/products/sundarban-honey.jpg",
  },
];

const getOrderStatusBadgeClass = (status: OrderStatus) => {
  switch (status) {
    case "pending":
      return "bg-amber-100 text-amber-800 border border-amber-200";
    case "confirmed":
      return "bg-emerald-100 text-emerald-800 border border-emerald-200";
    case "awaiting_collection":
      return "bg-orange-100 text-orange-800 border border-orange-200";
    case "collected":
      return "bg-teal-100 text-teal-800 border border-teal-200";
    case "processing":
      return "bg-indigo-100 text-indigo-800 border border-indigo-200";
    case "shipped":
      return "bg-blue-100 text-blue-800 border border-blue-200";
    case "delivered":
      return "bg-green-100 text-green-800 border border-green-200";
    case "delivery_failed":
      return "bg-red-100 text-red-800 border border-red-200";
    case "returned":
      return "bg-purple-100 text-purple-800 border border-purple-200";
    case "cancelled":
      return "bg-rose-100 text-rose-800 border border-rose-200";
    default:
      return "bg-stone-100 text-stone-800 border border-stone-200";
  }
};

type AdminTab =
  | "overview"
  | "orders"
  | "procurement"
  | "collection"
  | "sources"
  | "source_products"
  | "pre_review"
  | "logistics_orders"
  | "hubs_logistics"
  | "payouts"
  | "complaints"
  | "profit_reports"
  | "customers_cod"
  | "products"
  | "categories"
  | "hero"
  | "section_sliders"
  | "preorders"
  | "brand"
  | "coupons"
  | "payments"
  | "messages"
  | "activity_logs"
  | "settings"
  | "team_mfa";

export default function AdminDashboardPage() {
  const {
    products,
    categories,
    coupons,
    orders,
    transactions,
    paymentAttempts,
    settings,
    procurementSummary,
    messages,
    unreadMessageCount,
    updateMessageStatus,
    deleteContactMessage,
    updateOrderStatus,
    updateOrderPaymentStatus,
    adjustOrderWeightAndBill,
    assignOrderLogistics,
    verifyCodOrderPhone,
    verifyManualQrPayment,
    resolvePaymentAttempt,
    addProduct,
    updateProduct,
    deleteProduct,
    addCategory,
    updateCategory,
    deleteCategory,
    addCoupon,
    toggleCouponStatus,
    deleteCoupon,
    updateSiteSettings,
    supabaseStatus,
    syncDatabaseWithSupabase,
    refreshLiveStore,
    showToast,
    hydrateAdminRecords,
    syncResilientOrder,
    heroSlides,
    refreshHero,
    sectionSlides,
    preorderSettings,
  } = useStore();

  // Supabase Auth + public.admins Allow-List + Owner TOTP 2FA (AAL2) Gate
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [loggedInEmail, setLoggedInEmail] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);
  const [refreshingAdminData, setRefreshingAdminData] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [unauthorizedPortalEmail, setUnauthorizedPortalEmail] = useState<string | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaVerifying, setMfaVerifying] = useState(false);
  const [resolveTrxInput, setResolveTrxInput] = useState<Record<string, string>>({});
  const [loadingProofOrderId, setLoadingProofOrderId] = useState<string | null>(null);

  const checkMfaChallengeNeeded = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return { needed: false as const };
    try {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const totp = factors?.totp?.find((f) => f.status === "verified");
        if (totp) {
          return { needed: true as const, factorId: totp.id };
        }
      }
    } catch {
      // If MFA query is unavailable, do not block non-MFA accounts
    }
    return { needed: false as const };
  }, []);

  const loadAdminRecords = useCallback(async () => {
    setRefreshingAdminData(true);
    try {
      const profileRes = await adminGetMyProfile();
      if (!profileRes.ok) {
        return { ok: false as const, code: profileRes.code };
      }

      const resolvedRole =
        profileRes.data.result.role === "owner" ? "owner" : "moderator";
      setAdminRole(resolvedRole);

      if (resolvedRole === "moderator") {
        await Promise.all([refreshLiveStore(), refreshHero()]);
        setActiveTab((prev) =>
          prev === "collection" ||
          prev === "pre_review" ||
          prev === "logistics_orders" ||
          prev === "hubs_logistics"
            ? prev
            : "collection"
        );
        return { ok: true as const, role: resolvedRole };
      }

      const [adminData] = await Promise.all([
        fetchAuthenticatedAdminDataFromSupabase(),
        refreshLiveStore(),
        refreshHero(),
      ]);
      if (adminData.authorized) {
        hydrateAdminRecords(
          adminData.orders,
          adminData.messages,
          adminData.transactions,
          adminData.paymentAttempts,
          adminData.coupons
        );
        return { ok: true as const, role: resolvedRole };
      }
      return { ok: false as const, code: "not_authorized" };
    } finally {
      setRefreshingAdminData(false);
    }
  }, [hydrateAdminRecords, refreshLiveStore, refreshHero]);

  useEffect(() => {
    let active = true;

    const timeoutTimer = setTimeout(() => {
      if (active) {
        setCheckingSession(false);
      }
    }, 8000);

    const checkSession = async () => {
      try {
        // Purge any legacy client-side passkey session keys
        sessionStorage.removeItem("sb_admin_session_token");
        sessionStorage.removeItem("sb_admin_hash");
        sessionStorage.removeItem("sb_admin_auth_v2");

        const supabase = getSupabaseBrowserClient();
        if (!supabase) {
          if (active) setCheckingSession(false);
          return;
        }

        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session?.user) {
          if (active) setCheckingSession(false);
          return;
        }

        // 1. Enforce Owner TOTP 2FA (AAL2) BEFORE unlocking or loading admin records
        const mfaCheck = await checkMfaChallengeNeeded();
        if (active && mfaCheck.needed) {
          setLoggedInEmail(session.user.email || "Authorized Admin");
          setMfaFactorId(mfaCheck.factorId);
          setMfaRequired(true);
          setCheckingSession(false);
          return;
        }

        // 2. Verify active public.admins membership server-side BEFORE unlocking UI (closes auth race!)
        const verify = await loadAdminRecords();
        if (!active) return;

        if (verify.ok) {
          setLoggedInEmail(session.user.email || "Authorized Admin");
          setUnauthorizedPortalEmail(null);
          setIsUnlocked(true);
        } else {
          // Do NOT sign out non-admin users (e.g. Verified Sources) on passive visit — show non-destructive gate!
          setIsUnlocked(false);
          setUnauthorizedPortalEmail(session.user.email || "Current signed-in account");
        }
      } catch (err) {
        console.error("Admin session verification error:", err);
        if (active) setCheckingSession(false);
      } finally {
        clearTimeout(timeoutTimer);
        if (active) setCheckingSession(false);
      }
    };

    void checkSession();

    return () => {
      active = false;
      clearTimeout(timeoutTimer);
    };
  }, [checkMfaChallengeNeeded, loadAdminRecords]);

  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [adminRole, setAdminRole] = useState<"owner" | "moderator">("moderator");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const param = new URLSearchParams(window.location.search).get("tab");
    const moderatorAllowed =
      param === "collection" ||
      param === "pre_review" ||
      param === "logistics_orders" ||
      param === "hubs_logistics";
    const ownerAllowed =
      param === "sources" ||
      param === "source_products" ||
      param === "payouts" ||
      param === "complaints" ||
      param === "profit_reports" ||
      param === "customers_cod" ||
      param === "activity_logs" ||
      param === "team_mfa" ||
      param === "products" ||
      param === "orders";
    if (moderatorAllowed) {
      setActiveTab(param);
    } else if (ownerAllowed && adminRole === "owner") {
      setActiveTab(param);
    }
  }, [adminRole]);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] =
    useState<Order | null>(null);
  const [selectedProofImage, setSelectedProofImage] = useState<string | null>(null);
  const [verifyingQrOrderId, setVerifyingQrOrderId] = useState<string | null>(null);
  const [markingCodOrderId, setMarkingCodOrderId] = useState<string | null>(null);

  // Messages Inbox State
  const [messageSearch, setMessageSearch] = useState("");
  const [messageStatusFilter, setMessageStatusFilter] = useState<string>("all");
  const [selectedMessage, setSelectedMessage] = useState<ContactMessage | null>(null);
  const [replyText, setReplyText] = useState("");

  // Scale Weight Adjustment Modal State (Step 1)
  const [scaleOrder, setScaleOrder] = useState<Order | null>(null);
  const [scaleDeltaAmount, setScaleDeltaAmount] = useState<number>(0);
  const [scaleNote, setScaleNote] = useState<string>("");

  // Cold-Chain Courier & Rider Assignment Modal State (Step 4)
  const [logisticsOrder, setLogisticsOrder] = useState<Order | null>(null);
  const [courierName, setCourierName] = useState(
    "Sadhyer Bazar Chilled Rider (Dhaka Express)"
  );
  const [trackingRef, setTrackingRef] = useState("");
  const [riderName, setRiderName] = useState("");
  const [riderPhone, setRiderPhone] = useState("01713477780");

  // Coupon Creation Form State (Step 3)
  const [newCouponCode, setNewCouponCode] = useState("");
  const [newCouponTitle, setNewCouponTitle] = useState("");
  const [newCouponTitleBn, setNewCouponTitleBn] = useState("");
  const [newCouponType, setNewCouponType] = useState<"flat" | "percentage">(
    "flat"
  );
  const [newCouponValue, setNewCouponValue] = useState(100);
  const [newCouponMinOrder, setNewCouponMinOrder] = useState(1000);

  // Product Modal State (Create / Edit)
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodLang, setProdLang] = useState<Locale>("en");
  const [prodTitle, setProdTitle] = useState("");
  const [prodTitleBn, setProdTitleBn] = useState("");
  const [prodCategorySlug, setProdCategorySlug] =
    useState("jamuna-river-fish");
  const [prodImage, setProdImage] = useState("/images/products/jamuna-fish.jpg");
  const [prodImageMode, setProdImageMode] = useState<"preset" | "custom">(
    "preset"
  );
  const [prodImageError, setProdImageError] = useState(false);
  const [prodShortDesc, setProdShortDesc] = useState("");
  const [prodShortDescBn, setProdShortDescBn] = useState("");
  const [prodDesc, setProdDesc] = useState("");
  const [prodDescBn, setProdDescBn] = useState("");
  const [prodOrigin, setProdOrigin] = useState("Sirajganj / Jamuna Basin");
  const [prodOriginBn, setProdOriginBn] = useState("সিরাজগঞ্জ / যমুনা অববাহিকা");
  const [prodIsPreorder, setProdIsPreorder] = useState(true);
  const [prodDeliveryDate, setProdDeliveryDate] = useState(
    "Friday Morning Batch"
  );
  const [prodDeliveryDateBn, setProdDeliveryDateBn] = useState(
    "শুক্রবার সকালের ব্যাচ"
  );
  const [prodTargetQty, setProdTargetQty] = useState(50);
  const [prodCuttingEn, setProdCuttingEn] = useState("");
  const [prodCuttingBn, setProdCuttingBn] = useState("");
  const [prodHighlightsEn, setProdHighlightsEn] = useState("");
  const [prodHighlightsBn, setProdHighlightsBn] = useState("");
  const [prodSeoTitle, setProdSeoTitle] = useState("");
  const [prodSeoTitleBn, setProdSeoTitleBn] = useState("");
  const [prodSeoDesc, setProdSeoDesc] = useState("");
  const [prodSeoDescBn, setProdSeoDescBn] = useState("");
  const [prodVariants, setProdVariants] = useState<
    Array<{
      id: string;
      label: string;
      labelBn: string;
      weightGrams: number;
      price: number;
      compareAtPrice?: number;
      stockQty: number;
      isDefault: boolean;
    }>
  >([
    {
      id: "var-default-1",
      label: "500g Pack",
      labelBn: "৫০০ গ্রাম প্যাক",
      weightGrams: 500,
      price: 550,
      stockQty: 40,
      isDefault: true,
    },
    {
      id: "var-default-2",
      label: "1kg Pack",
      labelBn: "১ কেজি প্যাক",
      weightGrams: 1000,
      price: 1050,
      stockQty: 30,
      isDefault: false,
    },
  ]);

  // Category Modal State (Create / Edit)
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [catLang, setCatLang] = useState<Locale>("en");
  const [catName, setCatName] = useState("");
  const [catNameBn, setCatNameBn] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [catDescription, setCatDescription] = useState("");
  const [catDescriptionBn, setCatDescriptionBn] = useState("");
  const [catImageUrl, setCatImageUrl] = useState(
    "/images/products/jamuna-fish.jpg"
  );
  const [catImageMode, setCatImageMode] = useState<"preset" | "custom">(
    "preset"
  );
  const [catImageError, setCatImageError] = useState(false);
  const [catBadgeText, setCatBadgeText] = useState("");
  const [catBadgeTextBn, setCatBadgeTextBn] = useState("");
  const [catSortOrder, setCatSortOrder] = useState<number>(1);
  const [catIsActive, setCatIsActive] = useState<boolean>(true);

  // Settings Form State (Synced live with Supabase settings)
  const [settingsForm, setSettingsForm] = useState<SiteSettings>(settings);
  const [copiedTrxId, setCopiedTrxId] = useState<string | null>(null);

  const handleCopyTrx = (trxId: string) => {
    try {
      navigator.clipboard.writeText(trxId);
      setCopiedTrxId(trxId);
      setTimeout(() => setCopiedTrxId(null), 2000);
    } catch {}
  };

  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  // Executive KPIs
  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.orderStatus !== "cancelled");
    const totalRevenue = validOrders.reduce((s, o) => s + o.totalAmount, 0);
    const totalCollected = validOrders.reduce((s, o) => s + o.advancePaid, 0);
    const totalDueCod = validOrders.reduce((s, o) => s + o.dueAmount, 0);
    const pendingCount = orders.filter(
      (o) => o.orderStatus === "pending"
    ).length;
    const preorderOrdersCount = validOrders.filter(
      (o) => o.hasPreorderItems
    ).length;

    return {
      totalOrders: orders.length,
      totalRevenue,
      totalCollected,
      totalDueCod,
      pendingCount,
      preorderOrdersCount,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((ord) => {
      if (orderStatusFilter === "suspicious") {
        const isUnverifiedCod = ord.paymentMethod === "cod" && !ord.isPhoneVerified;
        if (!ord.isSuspicious && !isUnverifiedCod) return false;
      } else if (orderStatusFilter === "qr_review") {
        if (ord.paymentMethod !== "qr_pay" || ord.paymentStatus === "paid") return false;
      } else if (
        orderStatusFilter !== "all" &&
        ord.orderStatus !== orderStatusFilter
      ) {
        return false;
      }
      if (orderSearch.trim()) {
        const q = orderSearch.toLowerCase();
        return (
          ord.orderCode.toLowerCase().includes(q) ||
          ord.customerName.toLowerCase().includes(q) ||
          ord.customerPhone.toLowerCase().includes(q) ||
          ord.customerDistrict.toLowerCase().includes(q) ||
          Boolean(ord.manualPayTrxId && ord.manualPayTrxId.toLowerCase().includes(q)) ||
          Boolean(ord.manualPaySender && ord.manualPaySender.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [orders, orderStatusFilter, orderSearch]);

  const filteredMessages = useMemo(() => {
    return messages.filter((m) => {
      if (messageStatusFilter !== "all" && m.status !== messageStatusFilter) {
        return false;
      }
      if (messageSearch.trim()) {
        const q = messageSearch.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          m.phone.toLowerCase().includes(q) ||
          (m.email && m.email.toLowerCase().includes(q)) ||
          m.subject.toLowerCase().includes(q) ||
          m.message.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [messages, messageStatusFilter, messageSearch]);

  // Step 6: 1-Click CSV Export Helper (Courier Bulk Upload & Accounting, formula-injection safe)
  const downloadCsv = (filename: string, rows: string[][]) => {
    const csvContent = rows
      .map((r) =>
        r
          .map((cell) => {
            const raw = String(cell ?? "");
            const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
            return `"${safe.replace(/"/g, '""')}"`;
          })
          .join(",")
      )
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenQrProof = async (ord: Order) => {
    const rawProof = (ord.manualPayProofUrl || "").trim();
    if (!rawProof) return;
    if (rawProof.startsWith("qr-proofs/")) {
      setLoadingProofOrderId(ord.id);
      try {
        const res = await adminFetchQrProofUrl(ord.id);
        if (!res.ok) {
          showToast(res.error || "Could not load private payment proof");
          return;
        }
        setSelectedProofImage(res.data.url);
      } finally {
        setLoadingProofOrderId(null);
      }
      return;
    }
    if (/^https:\/\//i.test(rawProof)) {
      setSelectedProofImage(rawProof);
      return;
    }
    showToast("Unsupported payment proof format");
  };

  const handleExportOrdersCsv = () => {
    const headers = [
      "Order ID",
      "Recipient Name",
      "Phone",
      "Zone",
      "District",
      "Full Address",
      "Items",
      "Total Bill (BDT)",
      "Advance Paid (BDT)",
      "COD Collectible (BDT)",
      "Payment Status",
      "Order Status",
      "Courier",
      "Tracking Ref",
    ];
    const rows = filteredOrders.map((o) => [
      o.orderCode,
      o.customerName,
      o.customerPhone,
      o.deliveryZone,
      o.customerDistrict,
      o.customerAddress,
      o.items
        .map((i) => `${i.productTitleBn} (${i.variantLabel}) x${i.quantity}`)
        .join(" | "),
      String(o.totalAmount),
      String(o.advancePaid),
      String(o.dueAmount),
      o.paymentStatus,
      o.orderStatus,
      o.courierName || "",
      o.trackingReference || "",
    ]);
    downloadCsv(`sadhyer-bazar-orders-${new Date().toISOString().slice(0, 10)}.csv`, [
      headers,
      ...rows,
    ]);
  };

  const handleExportProcurementCsv = () => {
    const headers = [
      "Product (Bangla)",
      "Product (English)",
      "Pack / Variant",
      "Preparation / Cut",
      "Total Units Needed",
      "Customer Orders Count",
    ];
    const rows = procurementSummary.map((item) => [
      item.productTitleBn,
      item.productTitle,
      item.variantLabel,
      item.cuttingPreference || "Standard",
      String(item.totalQuantity),
      String(item.orderCount),
    ]);
    downloadCsv(
      `sadhyer-bazar-procurement-${new Date().toISOString().slice(0, 10)}.csv`,
      [headers, ...rows]
    );
  };

  const openCreateProductModal = () => {
    setEditingProduct(null);
    setProdLang("en");
    setProdTitle("");
    setProdTitleBn("");
    setProdCategorySlug(categories[0]?.slug || "jamuna-river-fish");
    setProdImage(PRESET_PRODUCT_IMAGES[0].value);
    setProdImageMode("preset");
    setProdImageError(false);
    setProdShortDesc("");
    setProdShortDescBn("");
    setProdDesc("");
    setProdDescBn("");
    setProdOrigin("Sirajganj / Jamuna River Basin");
    setProdOriginBn("সিরাজগঞ্জ / যমুনা নদী অববাহিকা");
    setProdIsPreorder(true);
    setProdDeliveryDate("Friday Morning Batch");
    setProdDeliveryDateBn("শুক্রবার সকালের ব্যাচ");
    setProdTargetQty(50);
    setProdCuttingEn("Standard Bengali Curry Cut\nWhole Uncut (Fresh on Ice)");
    setProdCuttingBn("স্ট্যান্ডার্ড বাঙালি কারি কাট\nআস্ত কাটা ছাড়া (তাজা বরফে)");
    setProdHighlightsEn(
      "100% Chemical & Formalin Free\nDirect Source Harvest\nInsulated Nationwide Home Delivery"
    );
    setProdHighlightsBn(
      "১০০% কেমিক্যাল ও ফরমালিনমুক্ত\nসরাসরি নদী ও খামার থেকে সংগ্রহ\nইনসুলেটেড হোম ডেলিভারি"
    );
    setProdSeoTitle("");
    setProdSeoTitleBn("");
    setProdSeoDesc("");
    setProdSeoDescBn("");
    setProdVariants([
      {
        id: `var-${Date.now()}-1`,
        label: "500g Jar / Pack",
        labelBn: "৫০০ গ্রাম জার / প্যাক",
        weightGrams: 500,
        price: 550,
        stockQty: 40,
        isDefault: true,
      },
      {
        id: `var-${Date.now()}-2`,
        label: "1kg Family Pack",
        labelBn: "১ কেজি ফ্যামিলি প্যাক",
        weightGrams: 1000,
        price: 1050,
        stockQty: 30,
        isDefault: false,
      },
    ]);
    setIsProductModalOpen(true);
  };

  const openEditProductModal = (product: Product) => {
    setEditingProduct(product);
    setProdLang("en");
    setProdTitle(product.title);
    setProdTitleBn(product.titleBn);
    setProdCategorySlug(product.categorySlug);
    setProdImage(product.primaryImage);
    const isPreset = PRESET_PRODUCT_IMAGES.some(
      (p) => p.value === product.primaryImage
    );
    setProdImageMode(isPreset ? "preset" : "custom");
    setProdImageError(false);
    setProdShortDesc(product.shortDescription);
    setProdShortDescBn(product.shortDescriptionBn || "");
    setProdDesc(product.description || "");
    setProdDescBn(product.descriptionBn || "");
    setProdOrigin(product.originSource);
    setProdOriginBn(product.originSourceBn || "");
    setProdIsPreorder(product.isPreorder);
    setProdDeliveryDate(product.expectedDeliveryDate || "Friday Morning Batch");
    setProdDeliveryDateBn(product.expectedDeliveryDateBn || "");
    setProdTargetQty(product.batchTargetQty);
    setProdCuttingEn((product.cuttingOptions || []).join("\n"));
    setProdCuttingBn((product.cuttingOptionsBn || []).join("\n"));
    setProdHighlightsEn((product.nutritionHighlights || []).join("\n"));
    setProdHighlightsBn((product.nutritionHighlightsBn || []).join("\n"));
    setProdSeoTitle(product.seoTitle || "");
    setProdSeoTitleBn(product.seoTitleBn || "");
    setProdSeoDesc(product.seoDescription || "");
    setProdSeoDescBn(product.seoDescriptionBn || "");
    setProdVariants(
      product.variants.length > 0
        ? product.variants.map((v, idx) => ({
            id: v.id,
            label: v.label,
            labelBn: v.labelBn || "",
            weightGrams: v.weightGrams || (idx === 0 ? 500 : 1000),
            price: v.price,
            compareAtPrice: v.compareAtPrice,
            stockQty: v.stockQty ?? 30,
            isDefault: Boolean(v.isDefault || idx === 0),
          }))
        : [
            {
              id: `var-${Date.now()}-1`,
              label: "500g Pack",
              labelBn: "৫০০ গ্রাম প্যাক",
              weightGrams: 500,
              price: 500,
              stockQty: 40,
              isDefault: true,
            },
          ]
    );
    setIsProductModalOpen(true);
  };

  const handleDeleteProduct = (prod: Product) => {
    if (
      typeof window !== "undefined" &&
      window.confirm(
        `Are you sure you want to delete "${prod.title}" (${prod.titleBn}) from the catalog?\n\nThis will remove it from the active storefront.`
      )
    ) {
      deleteProduct(prod.id);
    }
  };

  // Category Actions
  const openCreateCategoryModal = () => {
    setEditingCategory(null);
    setCatLang("en");
    setCatName("");
    setCatNameBn("");
    setCatSlug("");
    setCatDescription("");
    setCatDescriptionBn("");
    setCatImageUrl(PRESET_CATEGORY_IMAGES[0].value);
    setCatImageMode("preset");
    setCatImageError(false);
    setCatBadgeText("");
    setCatBadgeTextBn("");
    setCatSortOrder(categories.length + 1);
    setCatIsActive(true);
    setIsCategoryModalOpen(true);
  };

  const openEditCategoryModal = (cat: Category) => {
    setEditingCategory(cat);
    setCatLang("en");
    setCatName(cat.name);
    setCatNameBn(cat.nameBn);
    setCatSlug(cat.slug);
    setCatDescription(cat.description || "");
    setCatDescriptionBn(cat.descriptionBn || "");
    setCatImageUrl(cat.imageUrl || PRESET_CATEGORY_IMAGES[0].value);
    const isPreset = PRESET_CATEGORY_IMAGES.some(
      (p) => p.value === cat.imageUrl
    );
    setCatImageMode(isPreset ? "preset" : "custom");
    setCatImageError(false);
    setCatBadgeText(cat.badgeText || "");
    setCatBadgeTextBn(cat.badgeTextBn || "");
    setCatSortOrder(cat.sortOrder ?? 1);
    setCatIsActive(cat.isActive !== false);
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim() || !catNameBn.trim()) {
      showToast("Please provide both English and Bengali category names.");
      return;
    }

    const autoSlug = (catSlug || catName)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const categoryObj: Category = {
      id: editingCategory ? editingCategory.id : `cat-${Date.now()}`,
      name: catName.trim(),
      nameBn: catNameBn.trim(),
      slug: autoSlug || `cat-${Date.now().toString().slice(-4)}`,
      description:
        catDescription.trim() ||
        `${catName.trim()} available fresh at Sadhyer Bazar.`,
      descriptionBn: catDescriptionBn.trim() || undefined,
      imageUrl: catImageUrl.trim() || PRESET_CATEGORY_IMAGES[0].value,
      badgeText: catBadgeText.trim() || undefined,
      badgeTextBn: catBadgeTextBn.trim() || undefined,
      sortOrder: Number(catSortOrder) || 1,
      isActive: catIsActive,
    };

    if (editingCategory) {
      await updateCategory(categoryObj);
    } else {
      await addCategory(categoryObj);
    }
    setIsCategoryModalOpen(false);
  };

  const handleDeleteCategory = async (cat: Category) => {
    const assignedCount = products.filter(
      (p) => p.categoryId === cat.id || p.categorySlug === cat.slug
    ).length;

    if (assignedCount > 0) {
      alert(
        `Cannot delete "${cat.name}".\n\nThere are ${assignedCount} products currently assigned to this category.\n\nPlease reassign or delete those products before removing this category.`
      );
      return;
    }

    if (
      typeof window !== "undefined" &&
      window.confirm(
        `Are you sure you want to delete category "${cat.name}" (${cat.nameBn})?\n\nThis will remove it from the catalog and store navigation.`
      )
    ) {
      await deleteCategory(cat.id);
    }
  };

  const handleDeleteCoupon = (coup: Coupon) => {
    if (
      typeof window !== "undefined" &&
      window.confirm(
        `Are you sure you want to delete promo code "${coup.code}"?\n\nCustomers will no longer be able to use this discount.`
      )
    ) {
      deleteCoupon(coup.id);
    }
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodTitle.trim() || !prodTitleBn.trim()) {
      showToast("Please enter both English and Bangla product titles.");
      return;
    }

    const cat =
      categories.find((c) => c.slug === prodCategorySlug) ||
      categories[0] || {
        id: "cat-general",
        name: "General",
        nameBn: "সাধারণ",
        slug: prodCategorySlug || "general",
      };
    const slug = prodTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const parseLines = (raw: string) =>
      raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

    const cuttingEnList = parseLines(prodCuttingEn);
    const cuttingBnList = parseLines(prodCuttingBn);
    const highlightsEnList = parseLines(prodHighlightsEn);
    const highlightsBnList = parseLines(prodHighlightsBn);

    const productId = editingProduct ? editingProduct.id : `prod-${Date.now()}`;
    const validVariants = prodVariants
      .filter((v) => v.label.trim() && Number(v.price) > 0)
      .map((v, idx) => ({
        id: v.id || `var-${Date.now()}-${idx + 1}`,
        productId,
        label: v.label.trim(),
        labelBn: v.labelBn.trim() || undefined,
        weightGrams: Number(v.weightGrams) || (idx === 0 ? 500 : 1000),
        price: Number(v.price),
        compareAtPrice:
          v.compareAtPrice && v.compareAtPrice > Number(v.price)
            ? v.compareAtPrice
            : Math.round(Number(v.price) * 1.12),
        stockQty: Number.isFinite(v.stockQty) ? v.stockQty : 30,
        isDefault: Boolean(v.isDefault),
      }));

    if (validVariants.length === 0) {
      showToast("Please add at least one pack variant with a valid label and price.");
      return;
    }
    if (!validVariants.some((v) => v.isDefault)) {
      validVariants[0].isDefault = true;
    }

    const newProductObj: Product = {
      id: productId,
      categoryId: cat.id,
      categoryName: cat.name,
      categoryNameBn: cat.nameBn,
      categorySlug: cat.slug,
      title: prodTitle.trim(),
      titleBn: prodTitleBn.trim(),
      slug: editingProduct
        ? editingProduct.slug
        : `${slug}-${Date.now().toString().slice(-3)}`,
      shortDescription:
        prodShortDesc.trim() ||
        `100% pure & chemical-free ${prodTitle.trim()} from Sadhyer Bazar.`,
      shortDescriptionBn: prodShortDescBn.trim() || undefined,
      description:
        prodDesc.trim() ||
        prodShortDesc.trim() ||
        `Authentic ${prodTitle.trim()} sourced directly from rural producers and dispatched fresh across Bangladesh.`,
      descriptionBn:
        prodDescBn.trim() || prodShortDescBn.trim() || undefined,
      originSource: prodOrigin.trim(),
      originSourceBn: prodOriginBn.trim() || undefined,
      primaryImage: prodImage,
      galleryImages:
        editingProduct?.galleryImages && editingProduct.galleryImages.length > 0
          ? [prodImage, ...editingProduct.galleryImages.filter((u) => u !== prodImage)]
          : [prodImage],
      isPreorder: prodIsPreorder,
      preorderCutoffAt: prodIsPreorder
        ? editingProduct?.preorderCutoffAt &&
          !Number.isNaN(Date.parse(editingProduct.preorderCutoffAt)) &&
          Date.parse(editingProduct.preorderCutoffAt) > Date.now()
          ? editingProduct.preorderCutoffAt
          : undefined
        : undefined,
      expectedDeliveryDate: prodDeliveryDate.trim(),
      expectedDeliveryDateBn: prodDeliveryDateBn.trim() || undefined,
      batchTargetQty: Number(prodTargetQty) || 50,
      batchBookedQty: editingProduct ? editingProduct.batchBookedQty : 0,
      unitType: editingProduct?.unitType || "kg",
      cuttingOptions: cuttingEnList,
      cuttingOptionsBn: cuttingBnList.length > 0 ? cuttingBnList : undefined,
      nutritionHighlights:
        highlightsEnList.length > 0
          ? highlightsEnList
          : [
              "100% Chemical & Formalin Free",
              "Direct Source Harvest",
              "Insulated Nationwide Home Delivery",
            ],
      nutritionHighlightsBn:
        highlightsBnList.length > 0 ? highlightsBnList : undefined,
      seoTitle: (
        prodSeoTitle.trim() ||
        `${prodTitle
          .replace(/\([^()]*[\u0980-\u09FF][^()]*\)/g, "")
          .replace(/\s{2,}/g, " ")
          .trim() || prodTitle.trim()} | Sadhyer Bazar`
      ).replace(/(\s*\|\s*Sadhyer Bazar\s*){2,}$/i, " | Sadhyer Bazar"),
      seoTitleBn:
        prodSeoTitleBn.trim() || `${prodTitleBn.trim()} | সাধ্যের বাজার`,
      seoDescription: prodSeoDesc.trim() || prodShortDesc.trim(),
      seoDescriptionBn:
        prodSeoDescBn.trim() || prodShortDescBn.trim() || undefined,
      searchKeywords: [
        prodTitle.toLowerCase(),
        prodTitleBn,
        cat.name.toLowerCase(),
        cat.nameBn || "",
      ].filter(Boolean),
      isFeatured: editingProduct ? editingProduct.isFeatured : true,
      isActive: editingProduct ? editingProduct.isActive : true,
      rating: editingProduct ? editingProduct.rating : 5.0,
      reviewCount: editingProduct ? editingProduct.reviewCount : 0,
      variants: validVariants,
      createdAt: editingProduct
        ? editingProduct.createdAt
        : new Date().toISOString(),
    };

    if (editingProduct) {
      updateProduct(newProductObj);
    } else {
      addProduct(newProductObj);
    }
    setIsProductModalOpen(false);
  };

  const handleCreateCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCouponCode.trim()) return;
    const coup: Coupon = {
      id: `coup-${Date.now()}`,
      code: newCouponCode.trim().toUpperCase(),
      title:
        newCouponTitle.trim() ||
        `${
          newCouponType === "flat"
            ? `৳${newCouponValue}`
            : `${newCouponValue}%`
        } Discount (Min ৳${newCouponMinOrder})`,
      titleBn: newCouponTitleBn.trim() || undefined,
      discountType: newCouponType,
      discountValue: Number(newCouponValue),
      minOrderAmount: Number(newCouponMinOrder),
      isActive: true,
      usageCount: 0,
    };
    addCoupon(coup);
    setNewCouponCode("");
    setNewCouponTitle("");
    setNewCouponTitleBn("");
  };

  const handleSaveDeliverySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSiteSettings(settingsForm);
  };

  const handleAdminVerifyQr = async (
    orderId: string,
    action: "verify_confirm" | "reject_mismatch",
    note?: string
  ) => {
    setVerifyingQrOrderId(orderId);
    try {
      await verifyManualQrPayment(orderId, action, note);
    } finally {
      setVerifyingQrOrderId(null);
    }
  };

  const handleMarkCodCollected = async (orderId: string, orderCode: string) => {
    setMarkingCodOrderId(orderId);
    try {
      const res = await adminMarkCodCollected(orderId);
      if (!res.ok) {
        showToast(`Could not mark COD cash collected: ${res.error}`);
        return;
      }
      showToast(
        `COD cash confirmed for ${orderCode} — payout eligibility clock synced automatically.`
      );
      await loadAdminRecords();
    } finally {
      setMarkingCodOrderId(null);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#0F3D2E] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-2xl text-center space-y-4">
          <Loader2 className="w-8 h-8 animate-spin text-[#0F3D2E] mx-auto" />
          <p className="text-sm font-bold text-stone-700">
            Verifying Supabase Admin Session...
          </p>
          <button
            type="button"
            onClick={() => setCheckingSession(false)}
            className="text-xs text-stone-400 hover:text-stone-700 hover:underline cursor-pointer pt-2"
          >
            Taking too long? Open Login Form →
          </button>
        </div>
      </div>
    );
  }

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-[#0F3D2E] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl p-8 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-[#0F3D2E] flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-extrabold text-stone-900">
              {mfaRequired
                ? "Two-Factor Verification Required"
                : "Sadhyer Bazar Admin Security Gate"}
            </h1>
            <p className="text-xs text-stone-500">
              {mfaRequired
                ? "Enter the 6-digit code from your Authenticator app to unlock the Owner Portal."
                : "Restricted access for authorized Sadhyer Bazar staff."}
            </p>
          </div>

          {unauthorizedPortalEmail && !mfaRequired ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5">
                <p className="font-extrabold">
                  Signed in as {unauthorizedPortalEmail}
                </p>
                <p className="leading-relaxed">
                  This account does not have Administrator access. If you are a
                  Verified Village Source, continue to the Source Portal without
                  signing out.
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <Link
                  href="/en/source"
                  className="w-full py-3 rounded-2xl bg-[#0F3D2E] hover:bg-[#15533f] text-white text-center font-bold text-sm transition"
                >
                  Go to Source Portal →
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    const supabase = getSupabaseBrowserClient();
                    if (supabase) await supabase.auth.signOut();
                    setUnauthorizedPortalEmail(null);
                    setPinError(null);
                  }}
                  className="w-full py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs transition cursor-pointer"
                >
                  Sign Out &amp; Sign In with Admin Account
                </button>
              </div>
            </div>
          ) : mfaRequired && mfaFactorId ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPinError(null);
                const code = mfaCode.replace(/\D/g, "").slice(0, 6);
                if (code.length !== 6) {
                  setPinError("Please enter a valid 6-digit authenticator code.");
                  return;
                }
                const supabase = getSupabaseBrowserClient();
                if (!supabase) return;
                setMfaVerifying(true);
                try {
                  const { error: mfaErr } =
                    await supabase.auth.mfa.challengeAndVerify({
                      factorId: mfaFactorId,
                      code,
                    });
                  if (mfaErr) {
                    setPinError(
                      mfaErr.message || "Invalid verification code. Please try again."
                    );
                    return;
                  }
                  const verify = await loadAdminRecords();
                  if (!verify.ok) {
                    await supabase.auth.signOut();
                    setMfaRequired(false);
                    setMfaFactorId(null);
                    setPinError(
                      "Access denied. This account does not have active administrator privileges."
                    );
                    return;
                  }
                  setMfaRequired(false);
                  setMfaCode("");
                  setIsUnlocked(true);
                  showToast("2FA verified. Welcome to the Merchant Portal.");
                } catch (err) {
                  setPinError(
                    err instanceof Error ? err.message : "2FA verification failed."
                  );
                } finally {
                  setMfaVerifying(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  6-Digit Authenticator Code *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  autoFocus
                  value={mfaCode}
                  onChange={(e) =>
                    setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  placeholder="000000"
                  className="w-full px-4 py-3 rounded-2xl bg-stone-50 border border-stone-200 text-center font-mono text-xl tracking-[0.4em] font-black focus:outline-none focus:border-[#0F3D2E]"
                />
              </div>

              {pinError && (
                <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold break-words">
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                disabled={mfaVerifying}
                className="w-full py-3.5 rounded-2xl bg-[#0F3D2E] hover:bg-[#15533f] disabled:opacity-60 text-white font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
              >
                {mfaVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying 2FA Code...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Verify &amp; Unlock Portal</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={async () => {
                  const supabase = getSupabaseBrowserClient();
                  if (supabase) await supabase.auth.signOut();
                  setMfaRequired(false);
                  setMfaFactorId(null);
                  setMfaCode("");
                  setPinError(null);
                }}
                className="w-full py-2 rounded-xl text-xs font-bold text-stone-500 hover:text-stone-800 cursor-pointer"
              >
                Cancel &amp; Sign Out
              </button>
            </form>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPinError(null);

                const rl = checkRateLimit("admin_login_gate", 5, 60_000);
                if (!rl.allowed) {
                  setPinError("Rate limit reached. Please wait 60 seconds.");
                  return;
                }

                const supabase = getSupabaseBrowserClient();
                if (!supabase) {
                  setPinError("Authentication service is not configured.");
                  return;
                }

                setLoginLoading(true);
                try {
                  const { data, error } = await supabase.auth.signInWithPassword({
                    email: adminEmail.trim(),
                    password: adminPassword,
                  });

                  if (error || !data.session) {
                    setPinError(
                      error?.message || "Invalid admin email or password."
                    );
                    return;
                  }

                  setAdminPassword("");

                  // Check if TOTP 2FA (AAL2) is enrolled on this account before unlocking
                  const mfaCheck = await checkMfaChallengeNeeded();
                  if (mfaCheck.needed) {
                    setLoggedInEmail(data.user?.email || adminEmail.trim());
                    setMfaFactorId(mfaCheck.factorId);
                    setMfaRequired(true);
                    return;
                  }

                  const verify = await loadAdminRecords();
                  if (!verify.ok) {
                    await supabase.auth.signOut();
                    setPinError(
                      verify.code === "account_deactivated"
                        ? "This staff account has been deactivated."
                        : "Access denied. This account does not have administrator privileges."
                    );
                    return;
                  }

                  setLoggedInEmail(data.user?.email || adminEmail.trim());
                  setIsUnlocked(true);
                  showToast("Welcome back! Admin session verified.");
                } catch (err) {
                  setPinError(
                    err instanceof Error
                      ? err.message
                      : "Failed to authenticate."
                  );
                } finally {
                  setLoginLoading(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Admin Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@sadyerbazar.com"
                    autoFocus
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#0F3D2E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:border-[#0F3D2E]"
                  />
                </div>
              </div>

              {pinError && (
                <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold break-words">
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3.5 rounded-2xl bg-[#0F3D2E] hover:bg-[#15533f] disabled:opacity-60 text-white font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
              >
                {loginLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Admin Credentials...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Sign In to Merchant Portal</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F4] flex flex-col lg:flex-row">
      {/* Left Admin Sidebar */}
      <aside className="w-full lg:w-68 bg-[#0F3D2E] text-white shrink-0 flex flex-col justify-between no-print">
        <div className="p-6 space-y-6">
          {/* Brand Header */}
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-white flex flex-col items-center justify-center">
                <Leaf className="w-3 h-3 text-emerald-600 -mb-0.5" />
                <span className="text-[9px] font-extrabold text-[#0F3D2E] leading-none">
                  সাধ্যের
                </span>
                <span className="text-[8px] font-bold text-[#C83E2B] leading-tight">
                  বাজার
                </span>
              </div>
              <div>
                <span className="text-base font-extrabold text-white block leading-none">
                  Sadhyer Bazar
                </span>
                <span className="text-[11px] text-emerald-300 font-medium truncate max-w-[140px] block">
                  {loggedInEmail || "Admin Session"}
                </span>
              </div>
            </Link>
            <button
              onClick={async () => {
                const supabase = getSupabaseBrowserClient();
                await supabase?.auth.signOut();
                setIsUnlocked(false);
                setLoggedInEmail(null);
                setAdminPassword("");
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-200 text-xs cursor-pointer"
              title="Sign Out of Admin Session"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation Menu (Role-Aware: Moderators see ONLY Collection, Pre-Review & Logistics!) */}
          <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1.5">
            {(adminRole === "moderator"
              ? [
                  {
                    id: "collection",
                    label: "Collection List",
                    icon: MapPin,
                  },
                  {
                    id: "pre_review",
                    label: "Product Pre-Review",
                    icon: ShieldCheck,
                  },
                  {
                    id: "logistics_orders",
                    label: "Orders Logistics",
                    icon: Truck,
                  },
                  {
                    id: "hubs_logistics",
                    label: "Hubs & Couriers",
                    icon: Building2,
                  },
                ]
              : [
                  {
                    id: "overview",
                    label: "Dashboard Overview",
                    icon: LayoutDashboard,
                  },
                  {
                    id: "orders",
                    label: `Orders & Scale (${orders.length})`,
                    icon: ShoppingCart,
                  },
                  {
                    id: "procurement",
                    label: "Batch Buying List",
                    icon: ClipboardList,
                  },
                  {
                    id: "collection",
                    label: "Collection List",
                    icon: MapPin,
                  },
                  {
                    id: "hubs_logistics",
                    label: "Hubs & Couriers",
                    icon: Building2,
                  },
                  {
                    id: "sources",
                    label: "Sources & Pilot",
                    icon: Sprout,
                  },
                  {
                    id: "source_products",
                    label: "Source Products",
                    icon: ShieldCheck,
                  },
                  {
                    id: "payouts",
                    label: "Payouts & Holds",
                    icon: Banknote,
                  },
                  {
                    id: "complaints",
                    label: "Quality Complaints",
                    icon: AlertTriangle,
                  },
                  {
                    id: "profit_reports",
                    label: "Profit & Margins",
                    icon: BarChart3,
                  },
                  {
                    id: "customers_cod",
                    label: "Customers & COD",
                    icon: Users,
                  },
                  {
                    id: "products",
                    label: `Products (${products.length})`,
                    icon: Package,
                  },
                  {
                    id: "categories",
                    label: `Categories (${categories.length})`,
                    icon: Layers,
                  },
                  {
                    id: "hero",
                    label: `Hero & Slider (${heroSlides.length})`,
                    icon: Sparkles,
                  },
                  {
                    id: "section_sliders",
                    label: `Section Sliders (${sectionSlides.length})`,
                    icon: Sliders,
                  },
                  {
                    id: "preorders",
                    label: "Pre-Order Batches",
                    icon: Flame,
                    badge: preorderSettings.isBatchActive ? "LIVE" : null,
                  },
                  {
                    id: "brand",
                    label: "Logo, Name & Slogan",
                    icon: Palette,
                  },
                  {
                    id: "coupons",
                    label: `Promo Codes (${coupons.length})`,
                    icon: Tag,
                  },
                  {
                    id: "payments",
                    label: "bKash & Nagad Ledger",
                    icon: CreditCard,
                    badge:
                      paymentAttempts.filter((a) => a.status === "needs_review")
                        .length || null,
                  },
                  {
                    id: "messages",
                    label: `Messages & Helpdesk (${messages.length})`,
                    icon: MessageSquare,
                    badge: unreadMessageCount > 0 ? unreadMessageCount : null,
                  },
                  {
                    id: "activity_logs",
                    label: "Activity & Security",
                    icon: Activity,
                  },
                  {
                    id: "settings",
                    label: "Delivery Fees & Config",
                    icon: Settings,
                  },
                  {
                    id: "team_mfa",
                    label: "Team & Owner 2FA",
                    icon: KeyRound,
                  },
                ]
            ).map((item: { id: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string | number | null }) => {
              const IconComp = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id as AdminTab);
                    if (item.id === "settings") setSettingsForm(settings);
                  }}
                  className={`flex items-center justify-between px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold transition cursor-pointer text-left ${
                    active
                      ? "bg-amber-400 text-stone-950 shadow-md"
                      : "text-emerald-100/85 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center gap-3 truncate">
                    <IconComp className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                  {item.badge ? (
                    <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white animate-pulse">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Storefront Link & Live Delivery Fee Badge */}
        <div className="p-6 border-t border-emerald-800/80 space-y-3 hidden lg:block">
          <div className="p-3.5 rounded-2xl bg-emerald-950/80 border border-emerald-800 text-xs space-y-1">
            <span className="text-emerald-300 font-semibold block">
              Active Delivery Rates:
            </span>
            <p className="text-white font-bold">
              Inside Dhaka: ৳{settings.insideDhakaFee}
            </p>
            <p className="text-white font-bold">
              Outside Dhaka: ৳{settings.outsideDhakaFee}
            </p>
          </div>
          <Link
            href="/"
            className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <span>View Live Storefront</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </aside>

      {/* Main Content Area (keep Collection Manifest printable when packing-label modal is closed!) */}
      <div
        className={`flex-1 p-4 sm:p-8 overflow-y-auto space-y-8 ${
          activeTab !== "collection" || Boolean(selectedInvoiceOrder) ? "no-print" : ""
        }`}
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-stone-200/80 shadow-2xs no-print">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#0F3D2E] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> Sadhyer Bazar Merchant Cloud
              </span>
              {supabaseStatus === "connected_live" && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-extrabold">
                  ● LIVE DATABASE SYNCED
                </span>
              )}
              {supabaseStatus === "schema_missing" && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-extrabold">
                  ⚠ Database migrations pending
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-stone-900 mt-0.5">
              {activeTab === "overview" && "Executive Business Overview"}
              {activeTab === "orders" &&
                "Orders, Digital Scale Weight Adjuster & Courier Dispatch"}
              {activeTab === "procurement" &&
                "Automated Pre-Order Batch Buying / Procurement List"}
              {activeTab === "collection" &&
                "Area-Grouped Village Collection List, Trip Manifest & Pickup QC"}
              {activeTab === "sources" &&
                "Verified Village Sources, Private NID Vault & Pilot Settings"}
              {activeTab === "source_products" &&
                "Source Product Review Queue, Owner Pricing & Publishing"}
              {activeTab === "pre_review" &&
                "Moderator Content Pre-Review Queue (Zero Pricing Exposure)"}
              {activeTab === "logistics_orders" &&
                "Moderator Delivery & Fulfillment Logistics"}
              {activeTab === "hubs_logistics" &&
                "Regional Collection Hubs, Courier Partner Consignments & Disbursement API"}
              {activeTab === "payouts" &&
                "Owner Source Payouts Ledger, Dispute Holds & Settlement History"}
              {activeTab === "complaints" &&
                "Post-Delivery Customer Quality Complaints & Liability Resolution"}
              {activeTab === "profit_reports" &&
                "Owner Profit, Margin & Source/Product Profitability Analytics"}
              {activeTab === "customers_cod" &&
                "Customer Order Directory, Refusal Risk & COD Blocklist"}
              {activeTab === "activity_logs" &&
                "Immutable Admin Audit, Status Transitions & Security Event Logs"}
              {activeTab === "team_mfa" &&
                "Team Moderator RBAC & Optional Owner TOTP 2FA"}
              {activeTab === "products" &&
                "Product, Variant & Pre-Order Batch Manager"}
              {activeTab === "categories" &&
                "Store Category & Department Manager"}
              {activeTab === "hero" &&
                "Hero Banners, Carousel Slider & Homepage Highlights CMS"}
              {activeTab === "section_sliders" &&
                "Homepage Section Banners & Carousel Slider CMS"}
              {activeTab === "preorders" &&
                "Live Pre-Order Batch Booking & Catch Schedule CMS"}
              {activeTab === "brand" &&
                "Brand Identity, Company Logo, Name & Slogan CMS"}
              {activeTab === "coupons" &&
                "Promo Code & Campaign Discount Manager"}
              {activeTab === "payments" &&
                "Payment Ledger & Gateway Attempts (bKash, Nagad & COD)"}
              {activeTab === "messages" &&
                "Customer Inquiries & Helpdesk Messages"}
              {activeTab === "settings" &&
                "Inside / Outside Dhaka Delivery Charges & Site Settings"}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <AdminNotificationBell
              onNavigateTab={(tab) => {
                if (adminRole === "moderator") {
                  if (tab === "source_products" || tab === "products") {
                    setActiveTab("pre_review");
                  } else if (tab === "orders") {
                    setActiveTab("logistics_orders");
                  } else {
                    setActiveTab("collection");
                  }
                  return;
                }
                setActiveTab(tab);
              }}
            />
            <button
              onClick={() => void loadAdminRecords()}
              disabled={refreshingAdminData}
              className="px-3.5 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
              title="Refresh Orders, Payment Attempts, Catalog & Settings from Supabase"
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  refreshingAdminData ? "animate-spin" : ""
                }`}
              />
              <span>Refresh Live</span>
            </button>
            {adminRole === "owner" && (
              <>
                <button
                  onClick={syncDatabaseWithSupabase}
                  className="px-3.5 py-2.5 rounded-2xl bg-[#0F3D2E] hover:bg-[#165b44] text-amber-300 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                  title="Push Catalog, Coupons & Safe Settings to Supabase"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Sync Catalog</span>
                </button>
                <button
                  onClick={handleExportOrdersCsv}
                  className="px-3.5 py-2.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-[#0F3D2E] border border-emerald-200 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                  title="Export Orders for Steadfast/Pathao/Excel"
                >
                  <Download className="w-4 h-4" />
                  <span>Export Orders CSV</span>
                </button>
                <button
                  onClick={openCreateProductModal}
                  className="px-4 py-2.5 rounded-2xl bg-[#C83E2B] hover:bg-[#b03221] text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add New Product</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && adminRole === "owner" && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-white p-6 rounded-3xl border border-stone-200/90 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-stone-500">
                  <span>TOTAL ORDER VALUE</span>
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                </div>
                <p className="text-3xl font-black text-stone-900">
                  ৳{metrics.totalRevenue.toLocaleString()}
                </p>
                <p className="text-xs text-emerald-700 font-semibold">
                  Across {metrics.totalOrders} total orders
                </p>
              </div>

              <div className="bg-white p-6 rounded-3xl border border-stone-200/90 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-stone-500">
                  <span>COLLECTED ONLINE (BKASH/SSL)</span>
                  <CreditCard className="w-4 h-4 text-pink-600" />
                </div>
                <p className="text-3xl font-black text-[#0F3D2E]">
                  ৳{metrics.totalCollected.toLocaleString()}
                </p>
                <p className="text-xs text-stone-500">
                  Verified advance & full payments
                </p>
              </div>

              <div className="bg-white p-6 rounded-3xl border border-stone-200/90 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-stone-500">
                  <span>DUE ON DELIVERY (COD)</span>
                  <Truck className="w-4 h-4 text-amber-600" />
                </div>
                <p className="text-3xl font-black text-[#C83E2B]">
                  ৳{metrics.totalDueCod.toLocaleString()}
                </p>
                <p className="text-xs text-stone-500">
                  Collectible by delivery riders
                </p>
              </div>

              <div className="bg-white p-6 rounded-3xl border border-stone-200/90 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-stone-500">
                  <span>PRE-ORDER BATCH ORDERS</span>
                  <Flame className="w-4 h-4 text-[#C83E2B] fill-current" />
                </div>
                <p className="text-3xl font-black text-stone-900">
                  {metrics.preorderOrdersCount}
                </p>
                <p className="text-xs text-amber-800 font-semibold">
                  {metrics.pendingCount} orders awaiting confirmation
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/90 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C83E2B]">
                      Auto-Calculated Sourcing List
                    </span>
                    <h3 className="text-lg font-extrabold text-stone-900">
                      Total Items Needed for Active Orders
                    </h3>
                  </div>
                  <button
                    onClick={() => setActiveTab("procurement")}
                    className="text-xs font-bold text-[#0F3D2E] hover:underline cursor-pointer"
                  >
                    Full List →
                  </button>
                </div>

                <div className="divide-y divide-stone-100">
                  {procurementSummary.slice(0, 5).map((item, idx) => (
                    <div
                      key={idx}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={item.productImage}
                          alt={item.productTitle}
                          className="w-11 h-11 rounded-xl object-contain bg-stone-950 p-0.5 border border-stone-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0F3D2E] truncate">
                            {item.productTitleBn}
                          </p>
                          <p className="text-xs font-semibold text-stone-800 truncate">
                            {item.variantLabel}
                            {item.cuttingPreference
                              ? ` • ${item.cuttingPreference}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-xl bg-emerald-100 text-[#0F3D2E] text-xs font-black shrink-0">
                        {item.totalQuantity} Units
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200/90 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F3D2E]">
                      Live Incoming Orders
                    </span>
                    <h3 className="text-lg font-extrabold text-stone-900">
                      Recent Customer Orders
                    </h3>
                  </div>
                  <button
                    onClick={() => setActiveTab("orders")}
                    className="text-xs font-bold text-[#0F3D2E] hover:underline cursor-pointer"
                  >
                    Manage All Orders →
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-stone-500 uppercase">
                        <th className="py-2.5 pr-3">Order ID</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3">Total / Due</th>
                        <th className="py-2.5 px-3">Payment</th>
                        <th className="py-2.5 pl-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {orders.slice(0, 5).map((ord) => (
                        <tr key={ord.id} className="hover:bg-stone-50/80">
                          <td className="py-3 pr-3 font-mono font-bold text-stone-900">
                            {ord.orderCode}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-bold text-stone-900">
                              {ord.customerName}
                            </p>
                            <p className="text-stone-500">
                              {ord.customerPhone} • {ord.customerDistrict}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-extrabold text-stone-900">
                              ৳{ord.totalAmount.toLocaleString()}
                            </p>
                            <p className="text-[#C83E2B] font-semibold">
                              Due: ৳{ord.dueAmount.toLocaleString()}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                ord.paymentStatus === "paid"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : ord.paymentStatus === "advance_paid"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-stone-100 text-stone-700"
                              }`}
                            >
                              {ord.paymentStatus.replace("_", " ")}
                            </span>
                          </td>
                          <td className="py-3 pl-3">
                            <select
                              value={ord.orderStatus}
                              onChange={(e) =>
                                updateOrderStatus(
                                  ord.id,
                                  e.target.value as OrderStatus
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200 font-bold text-stone-800 text-xs"
                            >
                              <option value="pending">Pending</option>
                              <option value="confirmed">Confirmed</option>
                              <option value="awaiting_collection">Awaiting Collection</option>
                              <option value="collected">Collected</option>
                              <option value="processing">Processing</option>
                              <option value="shipped">Shipped</option>
                              <option value="delivered">Delivered</option>
                              <option value="delivery_failed">Delivery Failed</option>
                              <option value="returned">Returned</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ORDERS, SCALE WEIGHT ADJUSTER & COURIER DISPATCH */}
        {activeTab === "orders" && adminRole === "owner" && (
          <div className="bg-white rounded-3xl border border-stone-200/90 p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const qrPendingCount = orders.filter(
                    (o) => o.paymentMethod === "qr_pay" && o.paymentStatus !== "paid"
                  ).length;

                  return [
                    { key: "all", label: "All" },
                    { key: "pending", label: "Pending" },
                    {
                      key: "qr_review",
                      label: `⚡ QR Review ${qrPendingCount > 0 ? `(${qrPendingCount})` : ""}`,
                      isHighlight: qrPendingCount > 0,
                    },
                    { key: "confirmed", label: "Confirmed" },
                    { key: "awaiting_collection", label: "Awaiting Collection" },
                    { key: "collected", label: "Collected" },
                    { key: "processing", label: "Processing" },
                    { key: "shipped", label: "Shipped" },
                    { key: "delivered", label: "Delivered" },
                    { key: "delivery_failed", label: "Failed" },
                    { key: "returned", label: "Returned" },
                    { key: "cancelled", label: "Cancelled" },
                    { key: "suspicious", label: "⚠️ Security & COD Verify" },
                  ].map((st) => (
                    <button
                      key={st.key}
                      onClick={() => setOrderStatusFilter(st.key)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold uppercase transition cursor-pointer flex items-center gap-1.5 ${
                        orderStatusFilter === st.key
                          ? st.key === "suspicious"
                            ? "bg-red-700 text-white"
                            : st.key === "qr_review"
                            ? "bg-emerald-800 text-white"
                            : "bg-[#0F3D2E] text-white"
                          : st.key === "suspicious"
                          ? "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
                          : st.isHighlight
                          ? "bg-amber-100 text-amber-900 border border-amber-300 animate-pulse hover:bg-amber-200"
                          : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                      }`}
                    >
                      {st.label}
                    </button>
                  ));
                })()}
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search Order ID, Name, Phone..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs"
                  />
                </div>
                <button
                  onClick={handleExportOrdersCsv}
                  className="px-3.5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </div>
            </div>

            {orders.some((o) => o.isPendingDbSync) && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-amber-900 text-xs font-semibold">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>{orders.filter((o) => o.isPendingDbSync).length}</strong> offline/resilient order(s) waiting to sync to the database.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const pending = orders.filter((o) => o.isPendingDbSync);
                    for (const o of pending) {
                      await syncResilientOrder(o);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer transition text-xs flex items-center gap-1.5 shadow-xs"
                >
                  <Database className="w-3.5 h-3.5" />
                  Sync All to DB
                </button>
              </div>
            )}

            <div className="space-y-4">
              {filteredOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="p-5 rounded-2xl border border-stone-200/90 hover:border-[#0F3D2E]/40 transition space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-stone-100">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-black font-mono text-stone-900">
                          {ord.orderCode}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${getOrderStatusBadgeClass(
                            ord.orderStatus
                          )}`}
                        >
                          {ord.orderStatus}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            ord.deliveryZone === "inside_dhaka"
                              ? "bg-emerald-100 text-[#0F3D2E]"
                              : "bg-blue-100 text-blue-800"
                          }`}
                        >
                          {ord.deliveryZone === "inside_dhaka"
                            ? "Inside Dhaka"
                            : "Outside Dhaka"}
                        </span>
                        {ord.hasPreorderItems && (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-extrabold">
                            Pre-Order Batch
                          </span>
                        )}
                        {ord.couponCode && (
                          <span className="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-mono font-bold">
                            Promo: {ord.couponCode} (-৳{ord.discountAmount})
                          </span>
                        )}
                        {ord.isSuspicious && (
                          <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-[10px] font-extrabold flex items-center gap-1">
                            ⚠️ Suspicious Risk ({ord.fraudRiskScore || 35})
                          </span>
                        )}
                        {ord.paymentMethod === "cod" && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                              ord.isPhoneVerified
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-100 text-amber-900 border border-amber-300"
                            }`}
                          >
                            {ord.isPhoneVerified
                              ? "✓ COD Phone Verified"
                              : "📞 COD Unverified"}
                          </span>
                        )}
                        {ord.paymentMethod === "cod" && ord.codCollectedAt && (
                          <span className="px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-900 border border-teal-300 text-[10px] font-extrabold">
                            ✓ COD Cash Collected
                          </span>
                        )}
                        {ord.paymentMethod === "qr_pay" && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              ord.paymentStatus === "paid"
                                ? "bg-emerald-100 text-emerald-800"
                                : ord.paymentStatus === "failed"
                                ? "bg-red-100 text-red-800"
                                : "bg-amber-100 text-amber-900 border border-amber-400 animate-pulse"
                            }`}
                          >
                            {ord.paymentStatus === "paid"
                              ? "✓ QR Verified & Paid"
                              : ord.paymentStatus === "failed"
                              ? "✕ QR Mismatch"
                              : "⚡ QR Review Pending"}
                          </span>
                        )}
                        {ord.isPendingDbSync ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold flex items-center gap-1">
                            ⚡ Offline / Pending DB Sync
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold border border-emerald-200">
                            ✓ Cloud DB Synced
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-stone-800 mt-1">
                        {ord.customerName} •{" "}
                        <span className="font-mono text-[#0F3D2E]">
                          {ord.customerPhone}
                        </span>
                      </p>
                      <p className="text-xs text-stone-500">
                        Address: {ord.customerAddress} ({ord.customerDistrict})
                      </p>
                      {/* COD Phone Verification Actions */}
                      {ord.paymentMethod === "cod" && !ord.isPhoneVerified && (
                        <div className="flex flex-wrap items-center gap-2 mt-2 p-2 rounded-xl bg-amber-50 border border-amber-200">
                          <span className="text-[11px] font-bold text-amber-900">
                            COD Delivery Verification:
                          </span>
                          <a
                            href={`https://wa.me/88${ord.customerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(
                              `Assalamu Alaikum ${ord.customerName}, reaching out from Sadhyer Bazar to confirm your order ${ord.orderCode}.`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Phone className="w-3 h-3" /> WhatsApp
                          </a>
                          <a
                            href={`tel:${ord.customerPhone}`}
                            className="px-2.5 py-1 rounded-lg bg-stone-700 hover:bg-stone-800 text-white text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Phone className="w-3 h-3" /> Call Customer
                          </a>
                          <button
                            onClick={() => verifyCodOrderPhone(ord.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#0F3D2E] hover:bg-[#15533F] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Verify & Confirm
                          </button>
                        </div>
                      )}

                      {/* Bangla QR Payment Verification Block */}
                      {ord.paymentMethod === "qr_pay" && (
                        <div className="mt-3 p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50/80 to-stone-50 border-2 border-emerald-600/30 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-[#0F3D2E] text-white text-[10px] font-black uppercase">
                                Bangla QR Payment
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                                  ord.paymentStatus === "paid"
                                    ? "bg-emerald-700 text-white"
                                    : ord.paymentStatus === "failed"
                                    ? "bg-red-700 text-white"
                                    : "bg-amber-500 text-white animate-pulse"
                                }`}
                              >
                                {ord.paymentStatus === "paid"
                                  ? "✓ Verified & Paid"
                                  : ord.paymentStatus === "failed"
                                  ? "✕ Mismatch / Rejected"
                                  : "⏳ Verification Pending"}
                              </span>
                            </div>
                            <span className="text-xs font-black text-[#0F3D2E]">
                              Total Payable: ৳{ord.totalAmount.toLocaleString()}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                            <div className="p-2 rounded-xl bg-white border border-stone-200">
                              <span className="text-[10px] text-stone-500 block">Channel</span>
                              <span className="font-bold text-stone-900 uppercase">
                                {ord.manualPayChannel || "MFS / Bank"}
                              </span>
                            </div>
                            <div className="p-2 rounded-xl bg-white border border-stone-200">
                              <span className="text-[10px] text-stone-500 block">Sender Number</span>
                              <span className="font-bold font-mono text-stone-900">
                                {ord.manualPaySender || ord.customerPhone}
                              </span>
                            </div>
                            <div className="p-2 rounded-xl bg-white border border-stone-200 flex items-center justify-between">
                              <div className="min-w-0 pr-1">
                                <span className="text-[10px] text-stone-500 block">Transaction ID (TrxID)</span>
                                <span className="font-black font-mono text-emerald-800 tracking-wider truncate block">
                                  {ord.manualPayTrxId || "NOT PROVIDED"}
                                </span>
                              </div>
                              {ord.manualPayTrxId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(ord.manualPayTrxId || "");
                                    showToast(`TrxID "${ord.manualPayTrxId}" copied to clipboard!`);
                                  }}
                                  title="Copy TrxID to clipboard"
                                  className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 transition cursor-pointer shrink-0"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {ord.manualPayProofUrl && (
                            <div className="flex items-center gap-3 p-2 bg-white rounded-xl border border-stone-200">
                              <span className="text-xs text-stone-600 font-medium">Customer Payment Proof:</span>
                              <button
                                type="button"
                                disabled={loadingProofOrderId === ord.id}
                                onClick={() => void handleOpenQrProof(ord)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-900 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                {loadingProofOrderId === ord.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ExternalLink className="w-3.5 h-3.5" />
                                )}
                                <span>View Screenshot</span>
                              </button>
                            </div>
                          )}

                          {ord.manualPayRejectReason && (
                            <div className="p-2 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs">
                              <strong>Rejection Reason:</strong> {ord.manualPayRejectReason}
                            </div>
                          )}

                          {ord.paymentStatus !== "paid" ? (
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-600/20">
                              <span className="text-[11px] font-bold text-stone-700">Verification Action:</span>
                              <button
                                type="button"
                                disabled={verifyingQrOrderId === ord.id}
                                onClick={() => handleAdminVerifyQr(ord.id, "verify_confirm")}
                                className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition"
                              >
                                {verifyingQrOrderId === ord.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>Payment Received — Mark Paid &amp; Confirm</span>
                              </button>
                              <button
                                type="button"
                                disabled={verifyingQrOrderId === ord.id}
                                onClick={() => {
                                  const reason = window.prompt(
                                    "Enter reason for TrxID mismatch or rejection:",
                                    "Transaction not found in bank/MFS statement"
                                  );
                                  if (reason) handleAdminVerifyQr(ord.id, "reject_mismatch", reason);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Not Received / TrxID Mismatch (Reject)</span>
                              </button>
                            </div>
                          ) : (
                            <div className="text-[11px] text-emerald-800 font-semibold flex items-center gap-1.5 pt-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                              <span>
                                Payment verified against bank/MFS statement &amp; confirmed{" "}
                                {ord.manualPayVerifiedAt
                                  ? `(${new Date(ord.manualPayVerifiedAt).toLocaleString("en-BD")})`
                                  : ""}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Suspicious Order Review Reasons */}
                      {ord.isSuspicious && ord.reviewReasons && ord.reviewReasons.length > 0 && (
                        <div className="mt-2 p-2 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs space-y-0.5">
                          <span className="font-bold flex items-center gap-1 text-[11px]">
                            <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                            Suspicious Order Flags:
                          </span>
                          <ul className="list-disc list-inside text-[11px] text-red-800 pl-1">
                            {ord.reviewReasons.map((reason, idx) => (
                              <li key={idx}>{reason}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {ord.courierName && (
                        <p className="text-xs text-blue-700 font-bold mt-1">
                          🚚 Courier: {ord.courierName} (Ref:{" "}
                          {ord.trackingReference || "N/A"}) • Rider:{" "}
                          {ord.riderName || "Assigned"} ({ord.riderPhone})
                        </p>
                      )}
                      {ord.weightAdjustmentAmount !== undefined &&
                        ord.weightAdjustmentAmount !== 0 && (
                          <p className="text-xs text-amber-800 font-bold mt-1">
                            ⚖️ Scale Weight Adj:{" "}
                            {ord.weightAdjustmentAmount > 0 ? "+" : ""}৳
                            {ord.weightAdjustmentAmount} (
                            {ord.weightAdjustmentNote})
                          </p>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={ord.orderStatus}
                        onChange={(e) =>
                          updateOrderStatus(
                            ord.id,
                            e.target.value as OrderStatus
                          )
                        }
                        className="px-3 py-2 rounded-xl bg-stone-100 border border-stone-200 text-xs font-bold text-stone-900"
                      >
                        <option value="pending">Status: Pending</option>
                        <option value="confirmed">Status: Confirmed</option>
                        <option value="awaiting_collection">
                          Status: Awaiting Collection
                        </option>
                        <option value="collected">Status: Collected</option>
                        <option value="processing">
                          Status: Processing / Catch
                        </option>
                        <option value="shipped">Status: Shipped</option>
                        <option value="delivered">Status: Delivered</option>
                        <option value="delivery_failed">
                          Status: Delivery Failed
                        </option>
                        <option value="returned">Status: Returned</option>
                        <option value="cancelled">Status: Cancelled</option>
                      </select>

                      {ord.paymentMethod === "cod" &&
                        !ord.codCollectedAt &&
                        ord.orderStatus !== "cancelled" &&
                        ord.orderStatus !== "returned" && (
                          <button
                            type="button"
                            disabled={markingCodOrderId === ord.id}
                            onClick={() =>
                              void handleMarkCodCollected(ord.id, ord.orderCode)
                            }
                            className="px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                            title="Owner-only COD cash receipt confirmation (unlocks source payout hold clock)"
                          >
                            {markingCodOrderId === ord.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Banknote className="w-3.5 h-3.5" />
                            )}
                            <span>Mark COD Cash Collected</span>
                          </button>
                        )}

                      {/* Scale Weight Adjust Button (Step 1) */}
                      <button
                        onClick={() => {
                          setScaleOrder(ord);
                          setScaleDeltaAmount(ord.weightAdjustmentAmount || 0);
                          setScaleNote(
                            ord.weightAdjustmentNote ||
                              "Actual digital scale fish/meat weight adjustment"
                          );
                        }}
                        className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        title="Adjust Final Fish/Meat Scale Weight & Bill"
                      >
                        <Scale className="w-3.5 h-3.5" />
                        <span>Scale Weight</span>
                      </button>

                      {/* Assign Courier / Rider Button (Step 4) */}
                      <button
                        onClick={() => {
                          setLogisticsOrder(ord);
                          setCourierName(
                            ord.courierName ||
                              (ord.deliveryZone === "inside_dhaka"
                                ? "Sadhyer Bazar Chilled Rider (Dhaka Express)"
                                : "Steadfast Cold-Chain Express")
                          );
                          setTrackingRef(
                            ord.trackingReference ||
                              `SBR-${Math.floor(1000 + Math.random() * 9000)}`
                          );
                          setRiderName(ord.riderName || "Md. Rafiqul Islam");
                          setRiderPhone(ord.riderPhone || "01713477780");
                        }}
                        className="px-3 py-2 rounded-xl bg-blue-100 hover:bg-blue-200 text-blue-900 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        title="Assign Cold-Chain Rider or Courier"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Dispatch</span>
                      </button>

                      <a
                        href={`/track-order?code=${encodeURIComponent(ord.orderCode)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          rememberRecentOrderInSession(
                            ord.orderCode,
                            ord.customerPhone.slice(-4)
                          );
                        }}
                        className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                        title="Open Customer Tracking Page in New Tab (Pre-authenticated)"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-stone-600" />
                        <span>Track View</span>
                      </a>

                      <button
                        onClick={() => setSelectedInvoiceOrder(ord)}
                        className="px-3 py-2 rounded-xl bg-[#0F3D2E] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Label</span>
                      </button>

                      {ord.isPendingDbSync && (
                        <button
                          type="button"
                          onClick={() => void syncResilientOrder(ord)}
                          className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                          title="Sync this offline order directly into Supabase database"
                        >
                          <Database className="w-3.5 h-3.5" />
                          <span>Sync to DB</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Order Items & Payment Ledger Row */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                    <div className="lg:col-span-7 flex flex-wrap gap-2">
                      {ord.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-2.5 bg-stone-50 px-3 py-2 rounded-xl border border-stone-200/80 text-xs"
                        >
                          <img
                            src={item.productImage}
                            alt={item.productTitle}
                            className="w-9 h-9 rounded-lg object-contain bg-stone-950 p-0.5"
                          />
                          <div>
                            <p className="font-bold text-stone-900">
                              {item.productTitleBn} ({item.variantLabel}) ×{" "}
                              {item.quantity}
                            </p>
                            {item.cuttingPreference && (
                              <p className="text-[10px] text-stone-500">
                                {item.cuttingPreference}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-4 text-xs">
                      <div>
                        <span className="text-stone-400 block">Final Bill</span>
                        <strong className="text-sm text-stone-900">
                          ৳{ord.totalAmount.toLocaleString()}
                        </strong>
                      </div>
                      <div>
                        <span className="text-stone-400 block">
                          Paid ({ord.paymentMethod.toUpperCase()})
                        </span>
                        <strong className="text-sm text-emerald-700">
                          ৳{ord.advancePaid.toLocaleString()}
                        </strong>
                      </div>
                      <div>
                        <span className="text-stone-400 block">COD Due</span>
                        <strong className="text-sm text-[#C83E2B]">
                          ৳{ord.dueAmount.toLocaleString()}
                        </strong>
                      </div>
                      {ord.dueAmount > 0 && (
                        <button
                          onClick={() =>
                            updateOrderPaymentStatus(
                              ord.id,
                              "paid",
                              ord.totalAmount
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-100 hover:bg-emerald-200 text-[#0F3D2E] font-extrabold text-xs cursor-pointer"
                        >
                          Mark Full Paid
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Gate 1C: Per-Item Village Source Pickup & QC Controls */}
                  <OrderSourceBreakdown
                    orderId={ord.id}
                    orderCode={ord.orderCode}
                    onShowToast={showToast}
                    onUpdated={() => void loadAdminRecords()}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: AUTOMATED PROCUREMENT / BUYING SUMMARY */}
        {activeTab === "procurement" && adminRole === "owner" && (
          <div className="bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#C83E2B]">
                  Zero-Math Sourcing Aggregator
                </span>
                <h2 className="text-xl font-extrabold text-stone-900 mt-0.5">
                  Total Quantity to Collect from Jamuna River, Bogura & Farms
                </h2>
                <p className="text-xs text-stone-500">
                  Calculated automatically across all active (non-delivered /
                  non-cancelled) orders.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportProcurementCsv}
                  className="px-4 py-2.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Export CSV</span>
                </button>
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2.5 rounded-2xl bg-[#0F3D2E] text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Buying Sheet</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {procurementSummary.map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-2xl bg-[#FAF8F5] border border-stone-200 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={item.productImage}
                      alt={item.productTitle}
                      className="w-14 h-14 rounded-xl object-contain bg-stone-950 p-0.5 border border-stone-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#C83E2B] truncate">
                        {item.productTitleBn}
                      </p>
                      <p className="text-sm font-bold text-stone-900 truncate">
                        {item.variantLabel}
                      </p>
                      {item.cuttingPreference && (
                        <p className="text-[11px] text-stone-600 truncate">
                          Cut: {item.cuttingPreference}
                        </p>
                      )}
                      <p className="text-[11px] text-stone-400">
                        Across {item.orderCount} customer order(s)
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-2xl font-black text-[#0F3D2E] block">
                      {item.totalQuantity}
                    </span>
                    <span className="text-[11px] font-bold text-stone-500 uppercase">
                      Packs
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: PRODUCTS & PRE-ORDER BATCH MANAGEMENT */}
        {activeTab === "products" && adminRole === "owner" && (
          <div className="bg-white rounded-3xl border border-stone-200/90 p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-stone-900">
                  Active Store Catalog ({products.length} Products)
                </h2>
                <p className="text-xs text-stone-500">
                  Click &ldquo;Edit&rdquo; on any product to update 500g / 1kg
                  prices, toggle Pre-Order mode, or change batch dates.
                </p>
              </div>
              <button
                onClick={openCreateProductModal}
                className="px-4 py-2.5 rounded-2xl bg-[#0F3D2E] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add Product
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {products.map((prod) => (
                <div
                  key={prod.id}
                  className="p-4 rounded-2xl border border-stone-200 flex items-start gap-4 bg-[#FAF8F5]/60"
                >
                  <img
                    src={prod.primaryImage}
                    alt={prod.title}
                    className="w-24 h-24 rounded-2xl object-contain bg-stone-950 p-1 border border-stone-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#C83E2B]">
                        {prod.titleBn}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          prod.isPreorder
                            ? "bg-amber-100 text-amber-900"
                            : "bg-emerald-100 text-[#0F3D2E]"
                        }`}
                      >
                        {prod.isPreorder ? "Pre-Order Batch" : "Ready Stock"}
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold text-stone-900 truncate">
                      {prod.title}
                    </h3>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {prod.variants.map((v) => (
                        <span
                          key={v.id}
                          className="px-2.5 py-0.5 rounded-lg bg-white border border-stone-200 text-xs font-bold text-stone-800"
                        >
                          {v.label}: ৳{v.price}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 pt-2">
                      <button
                        onClick={() => openEditProductModal(prod)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 hover:border-[#0F3D2E] text-xs font-bold text-stone-800 flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit Price / Batch
                      </button>
                      <button
                        onClick={() => handleDeleteProduct(prod)}
                        className="p-1.5 rounded-xl text-stone-400 hover:text-red-600 cursor-pointer"
                        title="Delete product"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: STORE CATEGORY & DEPARTMENT MANAGER */}
        {activeTab === "categories" && adminRole === "owner" && (
          <div className="bg-white rounded-3xl border border-stone-200/90 p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-extrabold text-stone-900">
                  Store Categories & Departments ({categories.length})
                </h2>
                <p className="text-xs text-stone-500">
                  Manage store product groupings, bilingual titles, banners, display badges, and ordering.
                </p>
              </div>
              <button
                onClick={openCreateCategoryModal}
                className="px-4 py-2.5 rounded-2xl bg-[#0F3D2E] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs hover:bg-[#165640] transition"
              >
                <Plus className="w-4 h-4" /> Add Category
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {categories.map((cat) => {
                const assignedProducts = products.filter(
                  (p) => p.categoryId === cat.id || p.categorySlug === cat.slug
                );
                return (
                  <div
                    key={cat.id}
                    className="p-5 rounded-2xl border border-stone-200/90 bg-[#FAF8F5]/80 hover:bg-[#FAF8F5] transition flex flex-col justify-between space-y-4 shadow-2xs"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start gap-3.5">
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-stone-950 p-0.5 border border-stone-200 shrink-0">
                          <img
                            src={cat.imageUrl}
                            alt={cat.name}
                            className="w-full h-full object-cover rounded-lg"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src =
                                "/images/products/jamuna-fish.jpg";
                            }}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black text-[#C83E2B] truncate">
                              {cat.nameBn}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                cat.isActive
                                  ? "bg-emerald-100 text-[#0F3D2E] border border-emerald-200"
                                  : "bg-stone-200 text-stone-600 border border-stone-300"
                              }`}
                            >
                              {cat.isActive ? "Active" : "Hidden"}
                            </span>
                          </div>
                          <h3 className="text-sm font-extrabold text-stone-900 truncate mt-0.5">
                            {cat.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 text-[10px] font-mono border border-stone-200 truncate max-w-[140px]">
                              {cat.slug}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold">
                              Order #{cat.sortOrder ?? 1}
                            </span>
                          </div>
                        </div>
                      </div>

                      {cat.description && (
                        <p className="text-xs text-stone-600 line-clamp-2">
                          {cat.description}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-200/60 text-xs">
                        <div className="flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5 text-stone-500" />
                          <span className="font-bold text-stone-700">
                            {assignedProducts.length} Product{assignedProducts.length === 1 ? "" : "s"}
                          </span>
                        </div>
                        {cat.badgeText && (
                          <span className="px-2 py-0.5 rounded-full bg-[#0F3D2E]/10 text-[#0F3D2E] text-[10px] font-extrabold border border-[#0F3D2E]/20">
                            ★ {cat.badgeText}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200">
                      <button
                        onClick={() => openEditCategoryModal(cat)}
                        className="flex-1 py-1.5 px-3 rounded-xl bg-white border border-stone-200 hover:border-[#0F3D2E] hover:text-[#0F3D2E] text-xs font-bold text-stone-800 flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit Category
                      </button>
                      <button
                        onClick={() => handleDeleteCategory(cat)}
                        disabled={assignedProducts.length > 0}
                        className={`p-2 rounded-xl text-xs font-bold transition flex items-center justify-center ${
                          assignedProducts.length > 0
                            ? "bg-stone-100 text-stone-300 cursor-not-allowed"
                            : "bg-stone-100 hover:bg-rose-50 text-stone-400 hover:text-rose-600 cursor-pointer"
                        }`}
                        title={
                          assignedProducts.length > 0
                            ? `Cannot delete while ${assignedProducts.length} products belong to this category`
                            : "Delete category"
                        }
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

        {/* TAB: HERO CAROUSEL, BANNERS & HOMEPAGE CMS */}
        {activeTab === "hero" && adminRole === "owner" && <HeroCmsManager />}

        {/* TAB: SECTION BANNERS & DEPARTMENT CAROUSELS CMS */}
        {activeTab === "section_sliders" && adminRole === "owner" && <SectionCmsManager />}

        {/* TAB: PRE-ORDER BATCH BOOKING & SCHEDULE CMS */}
        {activeTab === "preorders" && adminRole === "owner" && <PreorderManager />}

        {/* TAB: BRAND IDENTITY, LOGO, NAME & SLOGAN CMS */}
        {activeTab === "brand" && adminRole === "owner" && <BrandIdentityManager />}

        {/* TAB: VERIFIED VILLAGE SOURCES & PILOT SETTINGS (Gate 1A) */}
        {activeTab === "sources" && adminRole === "owner" && (
          <SourceManagementPanel onShowToast={showToast} />
        )}

        {/* TAB: SOURCE PRODUCT REVIEW & OWNER PRICING QUEUE (Gate 1B) */}
        {activeTab === "source_products" && adminRole === "owner" && (
          <ProductReviewPanel
            onShowToast={showToast}
            onCatalogChanged={() => void refreshLiveStore()}
          />
        )}

        {/* TAB: OWNER SOURCE PAYOUTS LEDGER & DISPUTE HOLDS (Gate 1C) */}
        {activeTab === "payouts" && adminRole === "owner" && (
          <PayoutsLedgerPanel onShowToast={showToast} />
        )}

        {/* TAB: AREA-GROUPED COLLECTION LIST & PICKUP QC (Phase 2 — Owner + Moderator) */}
        {activeTab === "collection" && (
          <CollectionListPanel
            onShowToast={showToast}
            onUpdated={() => void loadAdminRecords()}
          />
        )}

        {/* TAB: MODERATOR SCOPED CONTENT PRE-REVIEW (Phase 2 — Zero Pricing) */}
        {activeTab === "pre_review" && (
          <ModeratorPreReviewPanel onShowToast={showToast} />
        )}

        {/* TAB: MODERATOR SCOPED ORDERS LOGISTICS (Phase 2 — Non-Financial) */}
        {activeTab === "logistics_orders" && (
          <ModeratorLogisticsPanel onShowToast={showToast} />
        )}

        {/* TAB: POST-DELIVERY QUALITY COMPLAINTS (Phase 2 — Owner Only) */}
        {activeTab === "complaints" && adminRole === "owner" && (
          <ComplaintsPanel onShowToast={showToast} />
        )}

        {/* TAB: OWNER PROFIT & MARGIN REPORTS (Phase 2 — Owner Only) */}
        {activeTab === "profit_reports" && adminRole === "owner" && (
          <ProfitReportsPanel onShowToast={showToast} />
        )}

        {/* TAB: CUSTOMERS & COD BLOCKLIST (Phase 2 — Owner Only) */}
        {activeTab === "customers_cod" && adminRole === "owner" && (
          <CustomersCodPanel onShowToast={showToast} />
        )}

        {/* TAB: ACTIVITY & SECURITY LOGS (Phase 2 — Owner Only) */}
        {activeTab === "activity_logs" && adminRole === "owner" && (
          <ActivityLogPanel />
        )}

        {/* TAB: TEAM MODERATORS & OPTIONAL OWNER TOTP 2FA (Phase 2 — Owner Only) */}
        {activeTab === "team_mfa" && adminRole === "owner" && (
          <TeamAndMfaPanel onShowToast={showToast} />
        )}

        {/* TAB: REGIONAL HUBS, COURIER PARTNER CONSIGNMENTS & DISBURSEMENTS (Phase 3 — Owner + Moderator) */}
        {activeTab === "hubs_logistics" && (
          <HubsAndLogisticsPanel
            adminRole={adminRole}
            orders={orders.map((o) => ({
              id: o.id,
              orderCode: o.orderCode,
              customerDistrict: o.customerDistrict,
              orderStatus: o.orderStatus,
            }))}
            onShowToast={showToast}
            onOrderUpdated={() => void loadAdminRecords()}
          />
        )}

        {/* TAB 5: PROMO CODES & COUPON MANAGER (Step 3 Upgrade) */}
        {activeTab === "coupons" && adminRole === "owner" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 5 Cols: Create New Promo Code */}
            <form
              onSubmit={handleCreateCoupon}
              className="lg:col-span-5 bg-white rounded-3xl border border-stone-200/90 p-6 space-y-4"
            >
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#C83E2B]">
                  Campaign Marketing Engine
                </span>
                <h2 className="text-lg font-extrabold text-stone-900">
                  Create New Promo / Discount Code
                </h2>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Promo Code (Uppercase) *
                  </label>
                  <input
                    type="text"
                    required
                    value={newCouponCode}
                    onChange={(e) =>
                      setNewCouponCode(e.target.value.toUpperCase())
                    }
                    placeholder="e.g., EIDSPECIAL or JAMUNA150"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-mono uppercase"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">
                      Discount Type
                    </label>
                    <select
                      value={newCouponType}
                      onChange={(e) =>
                        setNewCouponType(
                          e.target.value as "flat" | "percentage"
                        )
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-bold"
                    >
                      <option value="flat">Flat Amount (৳ BDT)</option>
                      <option value="percentage">Percentage (%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-stone-700 mb-1">
                      Discount Value ({newCouponType === "flat" ? "৳" : "%"})
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={newCouponValue}
                      onChange={(e) =>
                        setNewCouponValue(Number(e.target.value))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Minimum Order Subtotal (৳ BDT)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newCouponMinOrder}
                    onChange={(e) =>
                      setNewCouponMinOrder(Number(e.target.value))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Campaign Title / Description (English)
                  </label>
                  <input
                    type="text"
                    value={newCouponTitle}
                    onChange={(e) => setNewCouponTitle(e.target.value)}
                    placeholder="e.g., Friday Pre-Order Special Discount"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200"
                  />
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Campaign Title / Description (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={newCouponTitleBn}
                    onChange={(e) => setNewCouponTitleBn(e.target.value)}
                    placeholder="e.g., শুক্রবারের প্রি-অর্ডার বিশেষ ডিসকাউন্ট"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-[#0F3D2E] hover:bg-[#165b44] text-white font-extrabold cursor-pointer"
                >
                  Publish Promo Code
                </button>
              </div>
            </form>

            {/* Right 7 Cols: Active Promo Codes List */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-stone-200/90 p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-stone-900">
                Active & Scheduled Promo Codes ({coupons.length})
              </h2>
              <div className="space-y-3">
                {coupons.map((coup) => (
                  <div
                    key={coup.id}
                    className="p-4 rounded-2xl border border-stone-200 flex items-center justify-between gap-4 bg-[#FAF8F5]"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1 rounded-lg bg-[#0F3D2E] text-amber-300 font-mono text-xs font-black">
                          {coup.code}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            coup.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-stone-200 text-stone-600"
                          }`}
                        >
                          {coup.isActive ? "ACTIVE" : "PAUSED"}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-stone-900 mt-1.5">
                        {coup.title}
                      </p>
                      {coup.titleBn && (
                        <p className="text-[11px] text-emerald-900 font-medium">
                          BN: {coup.titleBn}
                        </p>
                      )}
                      <p className="text-[11px] text-stone-500">
                        Min Order: ৳{coup.minOrderAmount} • Used{" "}
                        {coup.usageCount} times
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => toggleCouponStatus(coup.id)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer"
                      >
                        {coup.isActive ? "Pause" : "Enable"}
                      </button>
                      <button
                        onClick={() => handleDeleteCoupon(coup)}
                        className="p-1.5 text-stone-400 hover:text-red-600 cursor-pointer"
                        title="Delete promo code"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: PAYMENTS & BKASH / NAGAD LEDGER + GATEWAY ATTEMPTS QUEUE */}
        {activeTab === "payments" && adminRole === "owner" && (
          <div className="space-y-6">
            {/* Gateway Payment Attempts & Needs Review Triage */}
            <div className="bg-white rounded-3xl border border-stone-200/90 p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#C83E2B]">
                    Server-to-Server Gateway Audit Log
                  </span>
                  <h2 className="text-lg font-extrabold text-stone-900">
                    bKash & Nagad Payment Attempts ({paymentAttempts.length})
                  </h2>
                  <p className="text-xs text-stone-500">
                    If a gateway callback is delayed or ambiguous, it is marked{" "}
                    <code className="font-mono font-bold text-amber-800">
                      needs_review
                    </code>{" "}
                    so an admin can verify the bank/MFS portal and settle or reject it safely.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                    Needs Review:{" "}
                    {
                      paymentAttempts.filter((a) => a.status === "needs_review")
                        .length
                    }
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadAdminRecords()}
                    className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 uppercase">
                      <th className="py-3 pr-3">Gateway Ref</th>
                      <th className="py-3 px-3">Gateway</th>
                      <th className="py-3 px-3">Payment ID / TrxID</th>
                      <th className="py-3 px-3">Expected</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 pl-3 text-right">Admin Resolution</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {paymentAttempts.map((att) => {
                      const isReview =
                        att.status === "needs_review" ||
                        att.status === "executing" ||
                        att.status === "created" ||
                        att.status === "redirected";
                      return (
                        <tr
                          key={att.id}
                          className={`hover:bg-stone-50 transition ${
                            att.status === "needs_review"
                              ? "bg-amber-50/50"
                              : ""
                          }`}
                        >
                          <td className="py-3.5 pr-3 font-mono font-bold text-stone-900">
                            {att.gatewayOrderRef}
                            <span className="block text-[10px] text-stone-400">
                              {new Date(att.createdAt).toLocaleString("en-BD", {
                                dateStyle: "short",
                                timeStyle: "short",
                              })}
                            </span>
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`px-2.5 py-1 rounded-md text-white font-extrabold uppercase text-[10px] ${
                                att.gateway === "bkash"
                                  ? "bg-[#E2136E]"
                                  : "bg-[#E35124]"
                              }`}
                            >
                              {att.gateway} ({att.purpose})
                            </span>
                          </td>
                          <td className="py-3.5 px-3 font-mono text-stone-700">
                            <div>ID: {att.gatewayPaymentId || "—"}</div>
                            {att.gatewayTrxId && (
                              <div className="text-emerald-800 font-bold">
                                TrxID: {att.gatewayTrxId}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 font-extrabold text-[#0F3D2E]">
                            ৳{att.expectedAmount.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-bold text-[11px] uppercase ${
                                att.status === "succeeded"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : att.status === "needs_review"
                                  ? "bg-amber-200 text-amber-950"
                                  : att.status === "failed" ||
                                    att.status === "cancelled"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-blue-100 text-blue-800"
                              }`}
                            >
                              {att.status.replace("_", " ")}
                            </span>
                          </td>
                          <td className="py-3.5 pl-3 text-right">
                            {isReview ? (
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <input
                                  type="text"
                                  value={resolveTrxInput[att.id] || ""}
                                  onChange={(e) =>
                                    setResolveTrxInput((prev) => ({
                                      ...prev,
                                      [att.id]: e.target.value.toUpperCase(),
                                    }))
                                  }
                                  placeholder="Verified TrxID"
                                  className="px-2.5 py-1 rounded-lg bg-white border border-stone-300 font-mono text-[11px] w-28"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const trx = (
                                      resolveTrxInput[att.id] ||
                                      att.gatewayTrxId ||
                                      ""
                                    ).trim();
                                    if (!trx) {
                                      showToast(
                                        "Please enter the verified gateway TrxID before approving."
                                      );
                                      return;
                                    }
                                    await updateOrderPaymentStatus(
                                      att.orderId,
                                      "paid",
                                      undefined,
                                      trx
                                    );
                                    const ok = await resolvePaymentAttempt(
                                      att.id,
                                      "dismissed",
                                      `Approved & settled by admin (${trx})`
                                    );
                                    if (ok) void loadAdminRecords();
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#0F3D2E] hover:bg-[#165a44] text-white font-bold text-[11px] cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await resolvePaymentAttempt(
                                      att.id,
                                      "dismissed",
                                      "Dismissed by admin"
                                    );
                                    if (ok) void loadAdminRecords();
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-red-100 hover:bg-red-200 text-red-800 font-bold text-[11px] cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-stone-400 text-[11px]">
                                Settled
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {paymentAttempts.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-6 text-center text-stone-400"
                        >
                          No gateway payment attempts recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Verified Payment Transactions Ledger */}
            <div className="bg-white rounded-3xl border border-stone-200/90 p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-stone-900">
                    Verified bKash, Nagad & COD Settlement Ledger
                  </h2>
                  <p className="text-xs text-stone-500">
                    Every server-verified gateway transaction and admin settlement is recorded with anti-replay uniqueness on TrxID.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                    Total Verified Transactions: {transactions.length}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 uppercase">
                      <th className="py-3 pr-4">Transaction ID (TrxID)</th>
                      <th className="py-3 px-4">Order Code</th>
                      <th className="py-3 px-4">Gateway / MFS</th>
                      <th className="py-3 px-4">Sender Phone</th>
                      <th className="py-3 px-4">Paid Amount</th>
                      <th className="py-3 px-4">Order Payment Status</th>
                      <th className="py-3 pl-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {transactions.map((trx) => {
                      const linkedOrder = orders.find(
                        (o) =>
                          o.id === trx.orderId || o.orderCode === trx.orderCode
                      );
                      const isFullyPaid =
                        linkedOrder?.paymentStatus === "paid" ||
                        linkedOrder?.dueAmount === 0;

                      return (
                        <tr
                          key={trx.id}
                          className="hover:bg-stone-50 transition"
                        >
                          <td className="py-3.5 pr-4">
                            <div className="flex items-center gap-1.5 font-mono font-black text-stone-900">
                              <span>{trx.transactionId}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyTrx(trx.transactionId)}
                                className="p-1 rounded hover:bg-stone-200 text-stone-500 cursor-pointer"
                                title="Copy TrxID"
                              >
                                {copiedTrxId === trx.transactionId ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold text-[#0F3D2E]">
                            <button
                              type="button"
                              onClick={() => {
                                setOrderSearch(trx.orderCode);
                                setActiveTab("orders");
                              }}
                              className="hover:underline cursor-pointer"
                              title="View this order"
                            >
                              {trx.orderCode}
                            </button>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2.5 py-1 rounded-md text-white font-extrabold uppercase text-[10px] ${
                                trx.gateway === "bkash"
                                  ? "bg-[#E2136E]"
                                  : trx.gateway === "nagad"
                                  ? "bg-[#E35124]"
                                  : trx.gateway === "sslcommerz"
                                  ? "bg-[#1A4B8C]"
                                  : "bg-[#0F3D2E]"
                              }`}
                            >
                              {trx.gateway}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-stone-600">
                            {trx.senderPhone || "Verified Wallet"}
                          </td>
                          <td className="py-3.5 px-4 font-extrabold text-sm text-[#0F3D2E]">
                            ৳{trx.amount.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                                isFullyPaid
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              {linkedOrder
                                ? linkedOrder.paymentStatus.toUpperCase()
                                : trx.status.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-3.5 pl-4 text-right">
                            {linkedOrder && !isFullyPaid && (
                              <button
                                type="button"
                                onClick={() => {
                                  void updateOrderPaymentStatus(
                                    linkedOrder.id,
                                    "paid",
                                    linkedOrder.totalAmount,
                                    trx.transactionId
                                  );
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#0F3D2E] hover:bg-[#165a44] text-white font-bold text-[11px] cursor-pointer transition shadow-2xs"
                              >
                                Verify & Mark Paid
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {transactions.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-8 text-center text-stone-400"
                        >
                          No transactions recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB: CUSTOMER INQUIRIES & HELPDESK MESSAGES */}
        {activeTab === "messages" && adminRole === "owner" && (
          <div className="space-y-6">
            {/* Header & Stats Banner */}
            <div className="bg-white rounded-3xl border border-stone-200/90 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#0F3D2E]">
                    Customer Inbox &amp; Inquiries
                  </span>
                  {unreadMessageCount > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-rose-500 text-white">
                      {unreadMessageCount} Unread
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                      All Messages Reviewed
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-black text-stone-900">
                  Customer Messages &amp; Inquiries
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Messages submitted from the storefront Contact page, including river fish cutting and bulk order inquiries.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <Link
                  href="/en/contact"
                  target="_blank"
                  className="px-4 py-2.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50 transition flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Live Contact Page</span>
                </Link>
              </div>
            </div>

            {/* Quick Stats Pills */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white p-4 rounded-2xl border border-stone-200/80">
                <span className="text-[11px] font-bold text-stone-400 block uppercase">
                  Total Messages
                </span>
                <span className="text-2xl font-black text-stone-900 mt-1 block">
                  {messages.length}
                </span>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-amber-200/80 bg-amber-50/20">
                <span className="text-[11px] font-bold text-amber-700 block uppercase">
                  Unread / Pending
                </span>
                <span className="text-2xl font-black text-amber-900 mt-1 block">
                  {unreadMessageCount}
                </span>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/20">
                <span className="text-[11px] font-bold text-emerald-700 block uppercase">
                  Replied
                </span>
                <span className="text-2xl font-black text-emerald-900 mt-1 block">
                  {messages.filter((m) => m.status === "replied").length}
                </span>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-blue-200/80 bg-blue-50/20">
                <span className="text-[11px] font-bold text-blue-700 block uppercase">
                  Read
                </span>
                <span className="text-2xl font-black text-blue-900 mt-1 block">
                  {messages.filter((m) => m.status === "read").length}
                </span>
              </div>
            </div>

            {/* Search & Status Filter Controls */}
            <div className="bg-white rounded-3xl border border-stone-200/90 p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={messageSearch}
                  onChange={(e) => setMessageSearch(e.target.value)}
                  placeholder="Search by name, phone, subject, or message..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E]"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                {[
                  { id: "all", label: `All (${messages.length})` },
                  { id: "unread", label: `Unread (${unreadMessageCount})` },
                  {
                    id: "read",
                    label: `Read (${
                      messages.filter((m) => m.status === "read").length
                    })`,
                  },
                  {
                    id: "replied",
                    label: `Replied (${
                      messages.filter((m) => m.status === "replied").length
                    })`,
                  },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setMessageStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      messageStatusFilter === f.id
                        ? "bg-[#0F3D2E] text-white shadow-xs"
                        : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Messages Table */}
            <div className="bg-white rounded-3xl border border-stone-200/90 overflow-hidden shadow-xs">
              {filteredMessages.length === 0 ? (
                <div className="p-12 text-center text-stone-400">
                  <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p className="text-sm font-bold text-stone-600">
                    No messages found
                  </p>
                  <p className="text-xs text-stone-400 mt-1">
                    Try adjusting your search query or status filter.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-bold uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Date &amp; Time</th>
                        <th className="py-3 px-4">Sender (Name &amp; Phone)</th>
                        <th className="py-3 px-4">Subject</th>
                        <th className="py-3 px-4">Message</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 font-medium text-stone-800">
                      {filteredMessages.map((msg) => {
                        const cleanP = msg.phone.replace(/[^0-9]/g, "");
                        return (
                          <tr
                            key={msg.id}
                            className={`hover:bg-stone-50/80 transition ${
                              msg.status === "unread"
                                ? "bg-amber-50/20 font-semibold"
                                : ""
                            }`}
                          >
                            <td className="py-3.5 px-4 whitespace-nowrap text-stone-500 text-[11px]">
                              {new Date(msg.createdAt).toLocaleDateString(
                                "en-BD",
                                {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                }
                              )}
                              <span className="block text-[10px] text-stone-400">
                                {new Date(msg.createdAt).toLocaleTimeString(
                                  "en-US",
                                  {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  }
                                )}
                              </span>
                            </td>

                            <td className="py-3.5 px-4">
                              <span className="font-bold text-stone-900 block">
                                {msg.name}
                              </span>
                              <a
                                href={`tel:${cleanP}`}
                                className="text-emerald-700 font-mono text-[11px] hover:underline inline-flex items-center gap-1"
                              >
                                <Phone className="w-3 h-3 inline" />
                                {msg.phone}
                              </a>
                              {msg.email && (
                                <span className="block text-[10px] text-stone-400">
                                  {msg.email}
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 px-4">
                              <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold bg-stone-100 text-stone-700">
                                {msg.subject}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 max-w-xs sm:max-w-md">
                              <p className="line-clamp-2 text-stone-700 text-xs">
                                {msg.message}
                              </p>
                              {msg.adminReply && (
                                <p className="text-[11px] text-emerald-800 mt-1 line-clamp-1 italic bg-emerald-50 px-2 py-0.5 rounded">
                                  Reply: {msg.adminReply}
                                </p>
                              )}
                            </td>

                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {msg.status === "unread" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                                  Unread
                                </span>
                              )}
                              {msg.status === "read" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800">
                                  Read
                                </span>
                              )}
                              {msg.status === "replied" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                                  <Check className="w-3 h-3" />
                                  Replied
                                </span>
                              )}
                              {msg.status === "archived" && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-stone-100 text-stone-600">
                                  Archived
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {/* 1-Click WhatsApp Reply */}
                                <a
                                  href={`https://wa.me/${cleanP}?text=${encodeURIComponent(
                                    `Assalamu Alaikum ${msg.name},\nFollowing up from Sadhyer Bazar Customer Care regarding your message...`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-lg bg-green-50 text-green-700 hover:bg-green-100 transition"
                                  title="Reply on WhatsApp"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </a>

                                {/* Direct Call */}
                                <a
                                  href={`tel:${cleanP}`}
                                  className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition"
                                  title="Call Customer"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </a>

                                {/* View & Reply Button */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedMessage(msg);
                                    setReplyText(msg.adminReply || "");
                                    if (msg.status === "unread") {
                                      updateMessageStatus(msg.id, "read");
                                    }
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#0F3D2E] text-white hover:bg-emerald-950 font-bold text-[11px] transition cursor-pointer"
                                >
                                  View
                                </button>

                                {/* Delete Button */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (
                                      confirm(
                                        `Are you sure you want to delete the message from "${msg.name}"?`
                                      )
                                    ) {
                                      deleteContactMessage(msg.id);
                                    }
                                  }}
                                  className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                                  title="Delete Message"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: DYNAMIC INSIDE / OUTSIDE DHAKA DELIVERY FEES & SETTINGS */}
        {activeTab === "settings" && adminRole === "owner" && (
          <form
            onSubmit={handleSaveDeliverySettings}
            className="bg-white rounded-3xl border border-stone-200/90 p-6 sm:p-8 space-y-8 max-w-4xl"
          >
            {/* Delivery Fees & Policies */}
            <div>
              <div className="border-b border-stone-200 pb-3 mb-4">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#0F3D2E]">
                  1. Delivery Charges &amp; Thresholds
                </span>
                <h2 className="text-lg font-extrabold text-stone-900 mt-0.5">
                  Home Delivery Fees &amp; Free Delivery Rules
                </h2>
                <p className="text-xs text-stone-500">
                  Changes apply immediately across the storefront, cart drawer, and checkout totals.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                  <label className="block text-xs font-extrabold uppercase text-[#0F3D2E] mb-1.5">
                    Inside Dhaka Delivery Charge (৳ BDT) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={settingsForm.insideDhakaFee}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        insideDhakaFee: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-emerald-300 text-lg font-extrabold text-stone-900"
                  />
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200">
                  <label className="block text-xs font-extrabold uppercase text-amber-900 mb-1.5">
                    Outside Dhaka Nationwide Charge (৳ BDT) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={settingsForm.outsideDhakaFee}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        outsideDhakaFee: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-amber-300 text-lg font-extrabold text-stone-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Free Home Delivery Threshold (৳ BDT)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={settingsForm.freeDeliveryThreshold}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        freeDeliveryThreshold: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Pre-Order Advance Percentage (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settingsForm.preorderAdvancePercent}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        preorderAdvancePercent: Number(e.target.value),
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm font-bold"
                  />
                </div>
              </div>
            </div>

            {/* bKash MFS Gateway Configuration */}
            <div>
              <div className="border-b border-pink-200 pb-3 mb-4">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#E2136E]">
                  2. bKash Configuration
                </span>
                <h3 className="text-lg font-extrabold text-stone-900 mt-0.5">
                  bKash Account &amp; Gateway Settings
                </h3>
                <p className="text-xs text-stone-500">
                  Displayed to customers at checkout with 1-click copy support.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    bKash Account Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.bkashMerchantNumber}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        bkashMerchantNumber: e.target.value,
                      })
                    }
                    placeholder="e.g. 01713-477780"
                    className="w-full px-4 py-2.5 rounded-xl bg-pink-50/50 border border-pink-200 text-sm font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    bKash Account Type
                  </label>
                  <select
                    value={settingsForm.bkashAccountType || "merchant"}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        bkashAccountType: e.target.value as "merchant" | "personal",
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm font-bold cursor-pointer"
                  >
                    <option value="merchant">
                      Merchant Account (Customers use &ldquo;Make Payment&rdquo;)
                    </option>
                    <option value="personal">
                      Personal Account (Customers use &ldquo;Send Money&rdquo;)
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-50 border border-stone-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.bkashEnabled ?? false}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          bkashEnabled: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-[#E2136E]"
                    />
                    <span className="text-xs font-bold text-stone-800">
                      Enable bKash Payment Option in Checkout
                    </span>
                    {!settingsForm.bkashEnabled && (
                      <span className="ml-auto px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                        Currently On Hold
                      </span>
                    )}
                  </label>
                </div>

                <div className="sm:col-span-2 bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Zero-Leakage Secret Vault:</span>{" "}
                    bKash Merchant API credentials (<code className="font-mono">BKASH_APP_KEY</code>,{" "}
                    <code className="font-mono">BKASH_APP_SECRET</code>,{" "}
                    <code className="font-mono">BKASH_USERNAME</code>,{" "}
                    <code className="font-mono">BKASH_PASSWORD</code>) are stored
                    exclusively in <code className="font-mono">.env</code> /{" "}
                    <code className="font-mono">.dev.vars</code> / Cloudflare
                    Secrets and never saved in the public database.
                  </div>
                </div>
              </div>
            </div>

            {/* Nagad MFS Gateway Configuration */}
            <div>
              <div className="border-b border-orange-200 pb-3 mb-4">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#E35124]">
                  3. Nagad Configuration
                </span>
                <h3 className="text-lg font-extrabold text-stone-900 mt-0.5">
                  Nagad Merchant Account &amp; Gateway Settings
                </h3>
                <p className="text-xs text-stone-500">
                  Configure Nagad merchant payment availability and display number at checkout.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Nagad Account Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.nagadNumber || "01713-477780"}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        nagadNumber: e.target.value,
                      })
                    }
                    placeholder="e.g. 01713-477780"
                    className="w-full px-4 py-2.5 rounded-xl bg-orange-50/50 border border-orange-200 text-sm font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Nagad Account Type
                  </label>
                  <select
                    value={settingsForm.nagadAccountType || "merchant"}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        nagadAccountType: e.target.value as "merchant" | "personal",
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm font-bold cursor-pointer"
                  >
                    <option value="merchant">
                      Merchant Account (Customers use &ldquo;Merchant Pay&rdquo;)
                    </option>
                    <option value="personal">
                      Personal Account (Customers use &ldquo;Send Money&rdquo;)
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-50 border border-stone-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.nagadEnabled ?? false}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          nagadEnabled: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-[#E35124]"
                    />
                    <span className="text-xs font-bold text-stone-800">
                      Enable Nagad Payment Option in Checkout
                    </span>
                    {!settingsForm.nagadEnabled && (
                      <span className="ml-auto px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                        Currently On Hold
                      </span>
                    )}
                  </label>
                </div>

                <div className="sm:col-span-2 bg-orange-50 border border-orange-200 rounded-xl p-3.5 text-xs text-orange-950 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#E35124] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">RSA Asymmetric Security:</span>{" "}
                    Nagad Merchant keys (<code className="font-mono">NAGAD_MERCHANT_ID</code>,{" "}
                    <code className="font-mono">NAGAD_PG_PUBLIC_KEY</code>,{" "}
                    <code className="font-mono">NAGAD_MERCHANT_PRIVATE_KEY</code>)
                    are stored strictly in <code className="font-mono">.env</code>{" "}
                    / <code className="font-mono">.dev.vars</code> / Cloudflare
                    Secrets.
                  </div>
                </div>
              </div>
            </div>

            {/* Bangla QR MFS & Card Scan & Pay Configuration */}
            <div>
              <div className="border-b border-emerald-300 pb-3 mb-4">
                <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                  4. Bangla QR Configuration
                </span>
                <h3 className="text-lg font-extrabold text-stone-900 mt-0.5">
                  Bangla QR Merchant Code &amp; Display Settings
                </h3>
                <p className="text-xs text-stone-500">
                  Displayed at checkout so customers can scan and pay via bKash, Nagad, or any Bangla QR banking app.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Merchant Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.qrMerchantName || "Sadhyer Bazar"}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        qrMerchantName: e.target.value,
                      })
                    }
                    placeholder="e.g. Sadhyer Bazar"
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    QR Code Image URL *
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.qrCodeImageUrl || "/images/payments/sadhyer-bazar-qr.jpg"}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        qrCodeImageUrl: e.target.value,
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-50 border border-stone-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsForm.qrPaymentEnabled ?? true}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          qrPaymentEnabled: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-[#0F3D2E]"
                    />
                    <span className="text-xs font-bold text-stone-800">
                      Enable Bangla QR Payment in Checkout
                    </span>
                  </label>
                </div>

                {/* Preview Thumbnail */}
                <div className="sm:col-span-2 p-3 rounded-xl bg-stone-50 border border-stone-200 flex items-center gap-4">
                  <img
                    src={settingsForm.qrCodeImageUrl || "/images/payments/sadhyer-bazar-qr.jpg"}
                    alt="Bangla QR Preview"
                    className="w-20 h-20 object-contain bg-white rounded-lg border border-stone-300 p-1"
                  />
                  <div className="text-xs text-stone-600">
                    <p className="font-bold text-stone-900">Current QR Code Image</p>
                    <p className="text-[11px] text-stone-500">
                      SADHYER BAZAR Official Interoperable Bangla QR Code
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Payment Gateways Status (On Hold) */}
            <div>
              <div className="border-b border-stone-200 pb-3 mb-4">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-700">
                  5. Online Payment Gateways (Currently On Hold)
                </span>
                <h3 className="text-lg font-extrabold text-stone-900 mt-0.5">
                  Gateway Status (bKash, Nagad &amp; SSLCommerz On Hold)
                </h3>
              </div>

              <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4 text-xs text-amber-950 flex items-start gap-3">
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-amber-900">
                    Online Gateways On Hold per Store Configuration:
                  </span>{" "}
                  Currently <strong>Cash on Delivery (COD)</strong> and <strong>Bangla QR Pay</strong> are the active checkout methods. Direct bKash, Nagad, and SSLCommerz backend integrations remain ready to re-enable whenever needed.
                </div>
              </div>
            </div>

            {/* Store Contact & Banner */}
            <div>
              <div className="border-b border-stone-200 pb-3 mb-4">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#0F3D2E]">
                  6. Customer Support &amp; Announcement Banner
                </span>
                <h3 className="text-lg font-extrabold text-stone-900 mt-0.5">
                  Support Hotline &amp; Bilingual Top Announcement Bar
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Customer Hotline / Support Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.supportPhone}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        supportPhone: e.target.value,
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm font-bold font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Top Bar Announcement Banner (English)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.announcementEn}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        announcementEn: e.target.value,
                      })
                    }
                    placeholder="Pre-Order Live: Fresh Jamuna River Fish & Authentic Bogura Shahi Doi..."
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Top Bar Announcement Banner (Bangla)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.announcementBn}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        announcementBn: e.target.value,
                      })
                    }
                    placeholder="যমুনা নদীর তাজা মাছ ও বগুড়ার শাহী দইয়ের প্রি-অর্ডার চলছে!"
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-stone-200">
              <button
                type="submit"
                className="px-8 py-4 rounded-2xl bg-[#0F3D2E] hover:bg-[#165b44] text-white font-black text-sm shadow-xl transition cursor-pointer flex items-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>Save All Store & Payment Settings</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* MODAL 1: DIGITAL SCALE WEIGHT & BILL ADJUSTER (Step 1 Upgrade) */}
      {scaleOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/65 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-extrabold text-stone-900">
                  Digital Scale Weight Adjuster ({scaleOrder.orderCode})
                </h3>
              </div>
              <button
                onClick={() => setScaleOrder(null)}
                className="p-1 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-600">
              Use this when wild river fish or village Deshi chicken weighs
              slightly more or less than the booked estimate on harvest morning.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                adjustOrderWeightAndBill(
                  scaleOrder.id,
                  Number(scaleDeltaAmount),
                  scaleNote
                );
                setScaleOrder(null);
              }}
              className="space-y-3.5 text-xs"
            >
              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Bill Adjustment Amount in ৳ BDT (Use + or -) *
                </label>
                <input
                  type="number"
                  required
                  value={scaleDeltaAmount}
                  onChange={(e) => setScaleDeltaAmount(Number(e.target.value))}
                  placeholder="e.g., 140 or -90"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 text-base font-extrabold"
                />
                <div className="flex gap-1.5 mt-1.5">
                  {[-120, -60, 0, 85, 150, 220].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setScaleDeltaAmount(val)}
                      className="px-2 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 font-mono font-bold text-[11px] cursor-pointer"
                    >
                      {val >= 0 ? `+৳${val}` : `-৳${Math.abs(val)}`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Scale Verification Note (Shown on Customer Invoice) *
                </label>
                <input
                  type="text"
                  required
                  value={scaleNote}
                  onChange={(e) => setScaleNote(e.target.value)}
                  placeholder="e.g., Jamuna Ayer fish weighed 1.65kg on digital scale (+150g)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setScaleOrder(null)}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 text-stone-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#0F3D2E] text-white font-extrabold cursor-pointer"
                >
                  Apply Weight Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: COLD-CHAIN COURIER & RIDER ASSIGNMENT (Step 4 Upgrade) */}
      {logisticsOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/65 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div className="flex items-center gap-2">
                <Truck className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-extrabold text-stone-900">
                  Assign Cold-Chain Dispatch ({logisticsOrder.orderCode})
                </h3>
              </div>
              <button
                onClick={() => setLogisticsOrder(null)}
                className="p-1 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                assignOrderLogistics(
                  logisticsOrder.id,
                  courierName,
                  trackingRef,
                  riderName,
                  riderPhone
                );
                setLogisticsOrder(null);
              }}
              className="space-y-3.5 text-xs"
            >
              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Courier / Cold-Chain Method
                </label>
                <select
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-bold"
                >
                  <option value="Sadhyer Bazar Chilled Rider (Dhaka Express)">
                    Sadhyer Bazar Chilled Rider (Dhaka Express)
                  </option>
                  <option value="Steadfast Cold-Chain Express">
                    Steadfast Cold-Chain Express
                  </option>
                  <option value="Pathao Parcel Express">
                    Pathao Parcel Express
                  </option>
                  <option value="Inter-District AC Bus Thermal Box">
                    Inter-District AC Bus Thermal Box
                  </option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Consignment / Tracking Reference ID
                </label>
                <input
                  type="text"
                  required
                  value={trackingRef}
                  onChange={(e) => setTrackingRef(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Rider / Supervisor Name
                  </label>
                  <input
                    type="text"
                    required
                    value={riderName}
                    onChange={(e) => setRiderName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-stone-50 border border-stone-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Rider Contact Phone
                  </label>
                  <input
                    type="tel"
                    required
                    value={riderPhone}
                    onChange={(e) => setRiderPhone(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLogisticsOrder(null)}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 text-stone-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-blue-600 text-white font-extrabold cursor-pointer"
                >
                  Dispatch & Notify Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD / EDIT PRODUCT */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-stone-950/70 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-5xl w-full p-6 sm:p-8 md:p-10 shadow-2xl space-y-6 max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-[#C83E2B]">
                  Catalog Management
                </span>
                <h3 className="text-xl sm:text-2xl font-extrabold text-stone-900">
                  {editingProduct
                    ? "Edit Product & Pricing Details"
                    : "Add New Organic Product to Store"}
                </h3>
              </div>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="p-2 rounded-full hover:bg-stone-100 text-stone-500 hover:text-stone-800 transition cursor-pointer"
                title="Close Window"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-6 text-xs">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT COLUMN: Core Details & Pricing (7 Cols) */}
                <div className="lg:col-span-7 space-y-4">
                  <BilingualFieldTabs
                    activeLang={prodLang}
                    onChange={setProdLang}
                    enComplete={Boolean(prodTitle.trim() && prodShortDesc.trim())}
                    bnComplete={Boolean(prodTitleBn.trim() && prodShortDescBn.trim())}
                    label="Product Copy Language"
                  />

                  <div className="bg-stone-50/70 p-4 rounded-2xl border border-stone-200 space-y-3.5">
                    <h4 className="text-xs font-black uppercase text-stone-700 tracking-wider flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-[#0F3D2E]" />
                      Product Information ({prodLang === "en" ? "English" : "Bangla"})
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Product Title (English) *
                        </label>
                        <input
                          type="text"
                          required
                          value={prodTitle}
                          onChange={(e) => setProdTitle(e.target.value)}
                          placeholder="e.g., Jamuna River Fresh Pabda Fish"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 focus:border-[#0F3D2E] focus:outline-none font-semibold text-xs text-stone-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Product Title (বাংলা) *
                        </label>
                        <input
                          type="text"
                          required
                          value={prodTitleBn}
                          onChange={(e) => setProdTitleBn(e.target.value)}
                          placeholder="e.g., যমুনার তাজা পাবদা মাছ"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 focus:border-[#0F3D2E] focus:outline-none font-semibold text-xs text-stone-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block font-bold text-stone-700">
                            Category *
                          </label>
                          <button
                            type="button"
                            onClick={() => openCreateCategoryModal()}
                            className="text-[10px] font-extrabold text-[#0F3D2E] hover:underline flex items-center gap-0.5 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            New Category
                          </button>
                        </div>
                        <select
                          value={prodCategorySlug}
                          onChange={(e) => setProdCategorySlug(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 font-semibold focus:border-[#0F3D2E] focus:outline-none text-xs text-stone-900"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.slug}>
                              {c.name} ({c.nameBn})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Harvest / Origin Source (
                          {prodLang === "en" ? "English" : "বাংলা"})
                        </label>
                        {prodLang === "en" ? (
                          <input
                            type="text"
                            value={prodOrigin}
                            onChange={(e) => setProdOrigin(e.target.value)}
                            placeholder="e.g., Sirajganj, Jamuna River Basin"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 focus:border-[#0F3D2E] focus:outline-none text-xs text-stone-900"
                          />
                        ) : (
                          <input
                            type="text"
                            value={prodOriginBn}
                            onChange={(e) => setProdOriginBn(e.target.value)}
                            placeholder="e.g., সিরাজগঞ্জ, যমুনা নদী অববাহিকা"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 focus:border-[#0F3D2E] focus:outline-none text-xs text-stone-900"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Pricing & Weight Variants (Dynamic Multi-Variant Editor) */}
                  <div className="bg-stone-50/70 p-4 rounded-2xl border border-stone-200 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-black uppercase text-stone-700 tracking-wider flex items-center gap-1.5">
                        <Scale className="w-3.5 h-3.5 text-[#0F3D2E]" />
                        Weight Packs &amp; Pricing ({prodVariants.length}) —{" "}
                        {prodLang === "en" ? "English Labels" : "Bangla Labels"}
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          setProdVariants((prev) => [
                            ...prev,
                            {
                              id: `var-${Date.now()}-${prev.length + 1}`,
                              label: "",
                              labelBn: "",
                              weightGrams: 1000,
                              price: 0,
                              stockQty: 25,
                              isDefault: prev.length === 0,
                            },
                          ])
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#0F3D2E] hover:bg-[#165b44] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <Plus className="w-3 h-3" /> Add Pack Size
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {prodVariants.map((variant, vIdx) => (
                        <div
                          key={variant.id}
                          className={`p-3 bg-white rounded-xl border space-y-2 ${
                            variant.isDefault
                              ? "border-[#0F3D2E]/50 ring-1 ring-emerald-500/20"
                              : "border-stone-200"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label className="font-bold text-stone-700 flex items-center gap-1.5">
                              <span>Pack {vIdx + 1}</span>
                              {variant.isDefault && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[#0F3D2E] text-[9px] font-black uppercase">
                                  Default
                                </span>
                              )}
                            </label>
                            <div className="flex items-center gap-1">
                              {!variant.isDefault && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setProdVariants((prev) =>
                                      prev.map((v, i) => ({
                                        ...v,
                                        isDefault: i === vIdx,
                                      }))
                                    )
                                  }
                                  className="px-2 py-0.5 rounded bg-stone-100 hover:bg-emerald-50 text-stone-600 hover:text-[#0F3D2E] text-[10px] font-bold cursor-pointer"
                                >
                                  Set Default
                                </button>
                              )}
                              {prodVariants.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setProdVariants((prev) => {
                                      const next = prev.filter((_, i) => i !== vIdx);
                                      if (next.length > 0 && !next.some((v) => v.isDefault)) {
                                        next[0] = { ...next[0], isDefault: true };
                                      }
                                      return next;
                                    })
                                  }
                                  className="p-1 rounded text-stone-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                  title="Remove pack variant"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {prodLang === "en" ? (
                            <input
                              type="text"
                              required={vIdx === 0}
                              value={variant.label}
                              onChange={(e) =>
                                setProdVariants((prev) =>
                                  prev.map((v, i) =>
                                    i === vIdx ? { ...v, label: e.target.value } : v
                                  )
                                )
                              }
                              placeholder="e.g. 500g Pack / 2 kg Pack"
                              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-xs"
                            />
                          ) : (
                            <input
                              type="text"
                              value={variant.labelBn}
                              onChange={(e) =>
                                setProdVariants((prev) =>
                                  prev.map((v, i) =>
                                    i === vIdx ? { ...v, labelBn: e.target.value } : v
                                  )
                                )
                              }
                              placeholder="e.g. ৫০০ গ্রাম প্যাক / ২ কেজি প্যাক"
                              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-xs"
                            />
                          )}

                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-bold text-stone-500">৳</span>
                              <input
                                type="number"
                                required={vIdx === 0}
                                min={0}
                                value={variant.price}
                                onChange={(e) =>
                                  setProdVariants((prev) =>
                                    prev.map((v, i) =>
                                      i === vIdx
                                        ? { ...v, price: Number(e.target.value) }
                                        : v
                                    )
                                  )
                                }
                                placeholder="Price"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-stone-50 border border-stone-200 font-black text-xs text-[#0F3D2E]"
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-stone-400">Stock</span>
                              <input
                                type="number"
                                min={0}
                                value={variant.stockQty}
                                onChange={(e) =>
                                  setProdVariants((prev) =>
                                    prev.map((v, i) =>
                                      i === vIdx
                                        ? { ...v, stockQty: Number(e.target.value) }
                                        : v
                                    )
                                  )
                                }
                                className="w-full px-2 py-1.5 rounded-lg bg-stone-50 border border-stone-200 font-bold text-xs text-stone-700"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Pre-Order Batch Mode Toggle */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-amber-50/80 border border-amber-200">
                    <label className="flex items-center gap-2.5 font-bold text-amber-950 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={prodIsPreorder}
                        onChange={(e) => setProdIsPreorder(e.target.checked)}
                        className="w-4 h-4 accent-[#C83E2B]"
                      />
                      <span>Enable Pre-Order Batch Sourcing Mode</span>
                    </label>
                    {prodIsPreorder && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-amber-900 shrink-0">
                          Batch Date ({prodLang.toUpperCase()}):
                        </span>
                        {prodLang === "en" ? (
                          <input
                            type="text"
                            value={prodDeliveryDate}
                            onChange={(e) => setProdDeliveryDate(e.target.value)}
                            placeholder="e.g. Friday Morning Batch"
                            className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-bold text-amber-950"
                          />
                        ) : (
                          <input
                            type="text"
                            value={prodDeliveryDateBn}
                            onChange={(e) => setProdDeliveryDateBn(e.target.value)}
                            placeholder="e.g. শুক্রবার সকালের ব্যাচ"
                            className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-bold text-amber-950"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bilingual Descriptions, Cutting Options, Highlights & SEO */}
                  <div className="bg-stone-50/70 p-4 rounded-2xl border border-stone-200 space-y-3">
                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        Short Description ({prodLang === "en" ? "English" : "বাংলা"})
                      </label>
                      {prodLang === "en" ? (
                        <textarea
                          rows={2}
                          value={prodShortDesc}
                          onChange={(e) => setProdShortDesc(e.target.value)}
                          placeholder="e.g., Harvested fresh early morning from Jamuna river fishermen, shipped on ice..."
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 focus:border-[#0F3D2E] focus:outline-none text-xs text-stone-900"
                        />
                      ) : (
                        <textarea
                          rows={2}
                          value={prodShortDescBn}
                          onChange={(e) => setProdShortDescBn(e.target.value)}
                          placeholder="e.g., যমুনার জেলেদের কাছ থেকে ভোরবেলা সংগৃহীত শতভাগ ফরমালিনমুক্ত তাজা মাছ..."
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 focus:border-[#0F3D2E] focus:outline-none text-xs text-stone-900"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block font-bold text-stone-700 mb-1">
                        Full Product Description ({prodLang === "en" ? "English" : "বাংলা"})
                      </label>
                      {prodLang === "en" ? (
                        <textarea
                          rows={3}
                          value={prodDesc}
                          onChange={(e) => setProdDesc(e.target.value)}
                          placeholder="Full sourcing story, preparation notes, and freshness details..."
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-200 focus:border-[#0F3D2E] focus:outline-none text-xs text-stone-900"
                        />
                      ) : (
                        <textarea
                          rows={3}
                          value={prodDescBn}
                          onChange={(e) => setProdDescBn(e.target.value)}
                          placeholder="পণ্যের পূর্ণাঙ্গ বিবরণ, সংগ্রহ পদ্ধতি ও গুণগত মান..."
                          className="w-full px-3.5 py-2 rounded-xl bg-white border border-stone-200 focus:border-[#0F3D2E] focus:outline-none text-xs text-stone-900"
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Cutting / Prep Options — 1 per line ({prodLang.toUpperCase()})
                        </label>
                        {prodLang === "en" ? (
                          <textarea
                            rows={2}
                            value={prodCuttingEn}
                            onChange={(e) => setProdCuttingEn(e.target.value)}
                            placeholder={"Standard Bengali Curry Cut\nWhole Uncut (Fresh on Ice)"}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-900"
                          />
                        ) : (
                          <textarea
                            rows={2}
                            value={prodCuttingBn}
                            onChange={(e) => setProdCuttingBn(e.target.value)}
                            placeholder={"স্ট্যান্ডার্ড বাঙালি কারি কাট\nআস্ত কাটা ছাড়া (তাজা বরফে)"}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-900"
                          />
                        )}
                      </div>

                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          Nutrition / Quality Highlights — 1 per line ({prodLang.toUpperCase()})
                        </label>
                        {prodLang === "en" ? (
                          <textarea
                            rows={2}
                            value={prodHighlightsEn}
                            onChange={(e) => setProdHighlightsEn(e.target.value)}
                            placeholder={"100% Chemical & Formalin Free\nDirect River Harvest"}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-900"
                          />
                        ) : (
                          <textarea
                            rows={2}
                            value={prodHighlightsBn}
                            onChange={(e) => setProdHighlightsBn(e.target.value)}
                            placeholder={"১০০% কেমিক্যাল ও ফরমালিনমুক্ত\nসরাসরি নদী থেকে সংগ্রহ"}
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-900"
                          />
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          SEO Title ({prodLang.toUpperCase()})
                        </label>
                        {prodLang === "en" ? (
                          <input
                            type="text"
                            value={prodSeoTitle}
                            onChange={(e) => setProdSeoTitle(e.target.value)}
                            placeholder="Optional custom SEO title"
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-900"
                          />
                        ) : (
                          <input
                            type="text"
                            value={prodSeoTitleBn}
                            onChange={(e) => setProdSeoTitleBn(e.target.value)}
                            placeholder="ঐচ্ছিক বাংলা SEO শিরোনাম"
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-900"
                          />
                        )}
                      </div>
                      <div>
                        <label className="block font-bold text-stone-700 mb-1">
                          SEO Meta Description ({prodLang.toUpperCase()})
                        </label>
                        {prodLang === "en" ? (
                          <input
                            type="text"
                            value={prodSeoDesc}
                            onChange={(e) => setProdSeoDesc(e.target.value)}
                            placeholder="Optional search engine summary"
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-900"
                          />
                        ) : (
                          <input
                            type="text"
                            value={prodSeoDescBn}
                            onChange={(e) => setProdSeoDescBn(e.target.value)}
                            placeholder="ঐচ্ছিক বাংলা SEO মেটা বিবরণ"
                            className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs text-stone-900"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: Media & Image Preview (5 Cols) */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="bg-stone-50/70 p-4 rounded-2xl border border-stone-200 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-stone-800 text-xs flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-[#0F3D2E]" />
                        Product Poster Image *
                      </label>
                      <div className="flex items-center gap-1 bg-stone-200/80 p-0.5 rounded-lg">
                        <button
                          type="button"
                          onClick={() => {
                            setProdImageMode("preset");
                            setProdImageError(false);
                            if (
                              !PRESET_PRODUCT_IMAGES.some(
                                (p) => p.value === prodImage
                              )
                            ) {
                              setProdImage(PRESET_PRODUCT_IMAGES[0].value);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                            prodImageMode === "preset"
                              ? "bg-white text-stone-900 shadow-xs"
                              : "text-stone-500 hover:text-stone-800"
                          }`}
                        >
                          Preset
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setProdImageMode("custom");
                            setProdImageError(false);
                          }}
                          className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                            prodImageMode === "custom"
                              ? "bg-white text-stone-900 shadow-xs"
                              : "text-stone-500 hover:text-stone-800"
                          }`}
                        >
                          Custom URL
                        </button>
                      </div>
                    </div>

                    {prodImageMode === "preset" ? (
                      <select
                        value={prodImage}
                        onChange={(e) => {
                          setProdImage(e.target.value);
                          setProdImageError(false);
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 font-semibold focus:border-[#0F3D2E] focus:outline-none text-xs text-stone-900"
                      >
                        {PRESET_PRODUCT_IMAGES.map((preset) => (
                          <option key={preset.value} value={preset.value}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="space-y-1">
                        <input
                          type="url"
                          required
                          value={prodImage}
                          onChange={(e) => {
                            setProdImage(e.target.value);
                            setProdImageError(false);
                          }}
                          placeholder="https://ik.imagekit.io/... or https://..."
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-200 font-mono text-[11px] focus:border-[#0F3D2E] focus:outline-none"
                        />
                        <p className="text-[10px] text-stone-500">
                          Supports ImageKit, Cloudinary, Supabase Storage, and all HTTPS image CDNs.
                        </p>
                      </div>
                    )}

                    {/* EXPANDED LIVE POSTER PREVIEW */}
                    <div className="rounded-2xl border border-stone-200 bg-white p-3.5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-extrabold text-stone-700">
                          Live Poster Preview
                        </span>
                        {!prodImageError ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Image Valid
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                            <AlertCircle className="w-3 h-3 text-rose-600" />
                            Load Failed
                          </span>
                        )}
                      </div>

                      {/* Large Canvas Preview */}
                      <div className="relative w-full h-52 rounded-xl overflow-hidden bg-stone-950/5 border border-stone-200 flex items-center justify-center">
                        {!prodImageError ? (
                          <img
                            key={prodImage}
                            src={prodImage}
                            alt="Product Poster"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-2"
                            onLoad={() => setProdImageError(false)}
                            onError={() => setProdImageError(true)}
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center p-6 text-center space-y-2 text-rose-600 bg-rose-50/50 w-full h-full">
                            <AlertCircle className="w-8 h-8 text-rose-500" />
                            <div className="space-y-0.5">
                              <p className="text-xs font-extrabold text-rose-700">
                                Image Load Failed
                              </p>
                              <p className="text-[10px] text-stone-500 max-w-xs">
                                Could not display image from this URL. Make sure the URL is public and direct.
                              </p>
                            </div>
                            {prodImage.startsWith("http") && (
                              <a
                                href={prodImage}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-bold hover:bg-rose-200 transition"
                              >
                                <ExternalLink className="w-3 h-3" /> Test Link in New Tab
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      {/* URL Display & External Quick Test */}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-100 text-[10px]">
                        <span className="font-mono text-stone-400 truncate flex-1">
                          {prodImage}
                        </span>
                        {!prodImageError && prodImage.startsWith("http") && (
                          <a
                            href={prodImage}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#0F3D2E] hover:underline flex items-center gap-1 font-bold shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" /> Open Full Image
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Batch Target Inventory / Booking */}
                  <div className="p-4 rounded-2xl bg-stone-50/70 border border-stone-200 flex items-center justify-between gap-3">
                    <div>
                      <label className="block font-bold text-stone-700 text-xs">
                        Target Sourcing Quantity (Units)
                      </label>
                      <span className="text-[10px] text-stone-500">
                        Maximum capacity before batch shows as &quot;Fully Booked&quot;.
                      </span>
                    </div>
                    <input
                      type="number"
                      min={1}
                      value={prodTargetQty}
                      onChange={(e) => setProdTargetQty(Number(e.target.value))}
                      className="w-24 px-3 py-2 rounded-xl bg-white border border-stone-200 font-black text-sm text-center text-stone-900"
                    />
                  </div>
                </div>
              </div>

              {/* Bottom Actions Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-stone-200">
                <span className="text-stone-400 text-[11px]">
                  All catalog updates are synchronized live with Supabase &amp; edge CDN.
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsProductModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold cursor-pointer transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-[#0F3D2E] hover:bg-[#165640] text-white font-extrabold cursor-pointer transition shadow-md flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {editingProduct ? "Save Product Changes" : "Publish Product"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: ADD / EDIT CATEGORY */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-stone-950/70 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-2xl sm:max-w-3xl w-full p-6 sm:p-8 md:p-10 shadow-2xl space-y-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-[#C83E2B]">
                  Department Manager
                </span>
                <h3 className="text-xl sm:text-2xl font-extrabold text-stone-900">
                  {editingCategory ? "Edit Category Details" : "Add New Store Category"}
                </h3>
              </div>
              <button
                onClick={() => setIsCategoryModalOpen(false)}
                className="p-2 rounded-full hover:bg-stone-100 text-stone-500 hover:text-stone-800 transition cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4 text-xs">
              <BilingualFieldTabs
                activeLang={catLang}
                onChange={setCatLang}
                enComplete={Boolean(catName.trim() && catDescription.trim())}
                bnComplete={Boolean(catNameBn.trim() && catDescriptionBn.trim())}
                label="Category Copy Language"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Category Name (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => {
                      setCatName(e.target.value);
                      if (!editingCategory && !catSlug) {
                        setCatSlug(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, "-")
                            .replace(/(^-|-$)/g, "")
                        );
                      }
                    }}
                    placeholder="e.g., Jamuna River Fish"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Category Name (বাংলা) *
                  </label>
                  <input
                    type="text"
                    required
                    value={catNameBn}
                    onChange={(e) => setCatNameBn(e.target.value)}
                    placeholder="e.g., যমুনা নদীর মাছ"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Slug / URL Identifier *
                  </label>
                  <input
                    type="text"
                    required
                    value={catSlug}
                    onChange={(e) =>
                      setCatSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                      )
                    }
                    placeholder="e.g., jamuna-river-fish"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-mono text-[11px] focus:border-[#0F3D2E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Badge Text ({catLang === "en" ? "English" : "বাংলা"} - Optional)
                  </label>
                  {catLang === "en" ? (
                    <input
                      type="text"
                      value={catBadgeText}
                      onChange={(e) => setCatBadgeText(e.target.value)}
                      placeholder="e.g., Best Seller, Pre-Order Catch"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 focus:border-[#0F3D2E] focus:outline-none"
                    />
                  ) : (
                    <input
                      type="text"
                      value={catBadgeTextBn}
                      onChange={(e) => setCatBadgeTextBn(e.target.value)}
                      placeholder="e.g., বেস্টসেলার, প্রি-অর্ডার ক্যাচ"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 focus:border-[#0F3D2E] focus:outline-none"
                    />
                  )}
                </div>
              </div>

              {/* Category Image Selection */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-stone-700">
                    Category Banner Image *
                  </label>
                  <div className="flex items-center gap-1 bg-stone-100 p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setCatImageMode("preset");
                        setCatImageError(false);
                        if (
                          !PRESET_CATEGORY_IMAGES.some(
                            (p) => p.value === catImageUrl
                          )
                        ) {
                          setCatImageUrl(PRESET_CATEGORY_IMAGES[0].value);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                        catImageMode === "preset"
                          ? "bg-white text-stone-900 shadow-xs"
                          : "text-stone-500 hover:text-stone-800"
                      }`}
                    >
                      Preset
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCatImageMode("custom");
                        setCatImageError(false);
                      }}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                        catImageMode === "custom"
                          ? "bg-white text-stone-900 shadow-xs"
                          : "text-stone-500 hover:text-stone-800"
                      }`}
                    >
                      Custom URL
                    </button>
                  </div>
                </div>

                {catImageMode === "preset" ? (
                  <select
                    value={catImageUrl}
                    onChange={(e) => {
                      setCatImageUrl(e.target.value);
                      setCatImageError(false);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-semibold focus:border-[#0F3D2E] focus:outline-none"
                  >
                    {PRESET_CATEGORY_IMAGES.map((preset) => (
                      <option key={preset.value} value={preset.value}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="url"
                    required
                    value={catImageUrl}
                    onChange={(e) => {
                      setCatImageUrl(e.target.value);
                      setCatImageError(false);
                    }}
                    placeholder="https://ik.imagekit.io/... or https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 font-mono text-[11px] focus:border-[#0F3D2E] focus:outline-none"
                  />
                )}

                {/* Live Preview for Category */}
                {catImageUrl && (
                  <div className="mt-2 p-3 rounded-2xl bg-stone-100 border border-stone-200">
                    <div className="flex items-center gap-3">
                      <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-white shrink-0 border border-stone-200 flex items-center justify-center">
                        {!catImageError ? (
                          <img
                            key={catImageUrl}
                            src={catImageUrl}
                            alt="Category Preview"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            onLoad={() => setCatImageError(false)}
                            onError={() => setCatImageError(true)}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-rose-50 text-rose-500 text-[9px] font-bold">
                            <AlertCircle className="w-5 h-5 mb-0.5" />
                            Error
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-[11px] font-bold text-stone-700 truncate">
                            Live Banner Preview
                          </p>
                          {!catImageError ? (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Valid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                              <AlertCircle className="w-3 h-3 text-rose-600" />
                              Load Failed
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-stone-500 truncate font-mono mt-0.5">
                          {catImageUrl}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Description ({catLang === "en" ? "English" : "বাংলা"})
                </label>
                {catLang === "en" ? (
                  <textarea
                    rows={2}
                    value={catDescription}
                    onChange={(e) => setCatDescription(e.target.value)}
                    placeholder="Short English description of this product department..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 focus:border-[#0F3D2E] focus:outline-none"
                  />
                ) : (
                  <textarea
                    rows={2}
                    value={catDescriptionBn}
                    onChange={(e) => setCatDescriptionBn(e.target.value)}
                    placeholder="এই ক্যাটাগরির সংক্ষিপ্ত বাংলা বিবরণ..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 border border-stone-200 focus:border-[#0F3D2E] focus:outline-none"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3.5 items-center p-3.5 rounded-2xl bg-stone-50 border border-stone-200">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={catSortOrder}
                    onChange={(e) => setCatSortOrder(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-stone-200 font-bold"
                  />
                </div>
                <div className="pt-4">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={catIsActive}
                      onChange={(e) => setCatIsActive(e.target.checked)}
                      className="w-4 h-4 text-[#0F3D2E] rounded accent-[#0F3D2E]"
                    />
                    <span className="font-bold text-stone-800 text-xs">
                      Active / Visible in Store
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCategoryModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 text-stone-700 font-bold cursor-pointer hover:bg-stone-200 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#0F3D2E] text-white font-extrabold cursor-pointer hover:bg-[#165640] transition shadow-xs"
                >
                  {editingCategory ? "Save Category Changes" : "Create Category"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: PRINTABLE DELIVERY SLIP / INVOICE */}
      {selectedInvoiceOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-7 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <div>
                <h3 className="text-lg font-black text-[#0F3D2E]">
                  Sadhyer Bazar — Delivery Label
                </h3>
                <p className="text-xs text-stone-500">
                  Hotline: {settings.supportPhone}
                </p>
              </div>
              <span className="font-mono text-base font-black px-3 py-1 rounded-xl bg-stone-100">
                {selectedInvoiceOrder.orderCode}
              </span>
            </div>

            <div className="space-y-1.5 text-xs bg-stone-50 p-4 rounded-2xl border border-stone-200">
              <p className="text-sm font-extrabold text-stone-900">
                Recipient: {selectedInvoiceOrder.customerName}
              </p>
              <p className="font-mono font-bold text-[#0F3D2E]">
                Phone: {selectedInvoiceOrder.customerPhone}
              </p>
              <p className="text-stone-700">
                Address: {selectedInvoiceOrder.customerAddress} (
                {selectedInvoiceOrder.customerDistrict})
              </p>
              {selectedInvoiceOrder.courierName && (
                <p className="text-blue-800 font-bold pt-1">
                  Courier: {selectedInvoiceOrder.courierName} (Ref:{" "}
                  {selectedInvoiceOrder.trackingReference})
                </p>
              )}
            </div>

            <div className="divide-y divide-stone-100 text-xs border border-stone-200 rounded-2xl p-3">
              {selectedInvoiceOrder.items.map((item) => (
                <div
                  key={item.id}
                  className="py-2 flex items-center justify-between"
                >
                  <div>
                    <p className="font-bold text-stone-900">
                      {item.productTitleBn} ({item.variantLabel}) ×{" "}
                      {item.quantity}
                    </p>
                    {item.cuttingPreference && (
                      <p className="text-[11px] text-stone-500">
                        Prep: {item.cuttingPreference}
                      </p>
                    )}
                  </div>
                  <span className="font-bold">
                    ৳{item.lineTotal.toLocaleString()}
                  </span>
                </div>
              ))}
              {selectedInvoiceOrder.weightAdjustmentAmount !== undefined &&
                selectedInvoiceOrder.weightAdjustmentAmount !== 0 && (
                  <div className="py-2 flex items-center justify-between text-amber-900 font-bold">
                    <span>
                      Scale Weight Adjustment (
                      {selectedInvoiceOrder.weightAdjustmentNote})
                    </span>
                    <span>
                      {selectedInvoiceOrder.weightAdjustmentAmount > 0
                        ? "+"
                        : ""}
                      ৳{selectedInvoiceOrder.weightAdjustmentAmount}
                    </span>
                  </div>
                )}
            </div>

            <div className="p-4 rounded-2xl bg-emerald-950 text-white flex items-center justify-between">
              <div className="text-xs">
                <p>
                  Final Bill: ৳
                  {selectedInvoiceOrder.totalAmount.toLocaleString()}
                </p>
                <p className="text-emerald-300">
                  Paid Online: ৳
                  {selectedInvoiceOrder.advancePaid.toLocaleString()}
                </p>
              </div>
              <div className="text-right">
                <span className="text-[11px] uppercase text-amber-300 font-bold block">
                  Collect on Delivery (COD)
                </span>
                <strong className="text-2xl font-black text-amber-300">
                  ৳{selectedInvoiceOrder.dueAmount.toLocaleString()}
                </strong>
              </div>
            </div>

            <div className="flex justify-end gap-2 no-print">
              <button
                onClick={() => setSelectedInvoiceOrder(null)}
                className="px-4 py-2.5 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={() => window.print()}
                className="px-5 py-2.5 rounded-xl bg-[#0F3D2E] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> Print Label
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: MESSAGE DETAIL & REPLIER */}
      {selectedMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/65 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#0F3D2E]" />
                <h3 className="text-base font-extrabold text-stone-900">
                  Customer Message &amp; Follow-up
                </h3>
              </div>
              <button
                onClick={() => setSelectedMessage(null)}
                className="p-1 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sender Details Box */}
            <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-2 text-xs">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-bold">
                    Sender Name
                  </span>
                  <span className="text-sm font-extrabold text-stone-900">
                    {selectedMessage.name}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-stone-400 block text-[10px] uppercase font-bold">
                    Date &amp; Time
                  </span>
                  <span className="text-stone-600 font-mono text-[11px]">
                    {new Date(selectedMessage.createdAt).toLocaleString("en-BD")}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-200/60">
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-bold">
                    Mobile Number
                  </span>
                  <a
                    href={`tel:${selectedMessage.phone.replace(/[^0-9]/g, "")}`}
                    className="text-emerald-700 font-mono font-bold hover:underline inline-flex items-center gap-1"
                  >
                    <Phone className="w-3 h-3 inline" />
                    {selectedMessage.phone}
                  </a>
                </div>
                <div>
                  <span className="text-stone-400 block text-[10px] uppercase font-bold">
                    Email Address
                  </span>
                  <span className="text-stone-700 font-mono">
                    {selectedMessage.email || "Not provided"}
                  </span>
                </div>
              </div>
            </div>

            {/* Inquiry Content */}
            <div>
              <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block mb-1">
                Subject: <span className="text-stone-800">{selectedMessage.subject}</span>
              </span>
              <div className="p-4 rounded-2xl bg-amber-50/40 border border-amber-200/60 text-xs text-stone-800 leading-relaxed whitespace-pre-wrap">
                {selectedMessage.message}
              </div>
            </div>

            {/* Quick Action Channels */}
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={`https://wa.me/${selectedMessage.phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(
                  `Assalamu Alaikum ${selectedMessage.name},\nFollowing up from Sadhyer Bazar Customer Care regarding your inquiry...`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 px-3 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Reply on WhatsApp</span>
              </a>

              <a
                href={`tel:${selectedMessage.phone.replace(/[^0-9]/g, "")}`}
                className="py-2.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call Directly</span>
              </a>
            </div>

            {/* Admin Reply & Internal Notes */}
            <div className="space-y-2 pt-2 border-t border-stone-200">
              <label className="block text-xs font-bold text-stone-700">
                Admin Notes / Resolution Log (Internal Log &amp; Status)
              </label>
              <textarea
                rows={3}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Log notes from your phone or WhatsApp follow-up with the customer..."
                className="w-full px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0F3D2E] resize-none"
              />
              <div className="flex justify-between items-center gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateMessageStatus(
                        selectedMessage.id,
                        "replied",
                        replyText
                      );
                      setSelectedMessage(null);
                    }}
                    className="px-4 py-2 bg-[#0F3D2E] text-white rounded-xl text-xs font-bold hover:bg-emerald-950 transition cursor-pointer"
                  >
                    Mark as Replied
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateMessageStatus(selectedMessage.id, "unread");
                      setSelectedMessage(null);
                    }}
                    className="px-3 py-2 bg-stone-100 text-stone-700 rounded-xl text-xs font-semibold hover:bg-stone-200 transition cursor-pointer"
                  >
                    Keep Unread
                  </button>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    if (confirm("Are you sure you want to permanently delete this message?")) {
                      await deleteContactMessage(selectedMessage.id);
                      setSelectedMessage(null);
                    }
                  }}
                  className="p-2 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition cursor-pointer"
                  title="Delete Message"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Customer Payment Proof Screenshot Lightbox Modal */}
      {selectedProofImage && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-4 shadow-2xl border border-stone-200">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200">
              <h3 className="text-base font-extrabold text-stone-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-700" />
                <span>Customer Claimed Payment Proof Screenshot</span>
              </h3>
              <button
                type="button"
                onClick={() => setSelectedProofImage(null)}
                className="p-1 rounded-lg hover:bg-stone-100 text-stone-500 hover:text-stone-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto rounded-2xl bg-stone-950 flex items-center justify-center p-2">
              <img
                src={selectedProofImage}
                alt="Payment Proof"
                className="max-h-[70vh] w-auto object-contain rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedProofImage(null)}
                className="px-5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
