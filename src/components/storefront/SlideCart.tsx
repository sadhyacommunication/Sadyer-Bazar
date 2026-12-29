"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Truck,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import LocaleLink from "@/i18n/LocaleLink";

export default function SlideCart() {
  const router = useRouter();
  const { dict, pick, pickOption, formatPrice, formatPercent, toDigits, href } =
    useI18n();
  const {
    cart,
    isCartOpen,
    setIsCartOpen,
    removeFromCart,
    updateCartQty,
    cartSubtotal,
    settings,
    products,
    comingSoonOrderMode,
    addToCart,
  } = useStore();

  useEffect(() => {
    if (!isCartOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsCartOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCartOpen, setIsCartOpen]);

  if (!isCartOpen) return null;

  const c = dict.storefront.cart;
  // Re-compute live subtotal against current catalog variant prices so stale localStorage prices never mislead
  const liveCartSubtotal = cart.reduce((sum, item) => {
    const liveProd = products.find((p) => p.id === item.productId);
    const liveVar = liveProd?.variants.find((v) => v.id === item.variantId);
    return sum + (liveVar?.price ?? item.unitPrice) * item.quantity;
  }, 0);
  const effectiveSubtotal = liveCartSubtotal > 0 ? liveCartSubtotal : cartSubtotal;

  const threshold = settings.freeDeliveryThreshold || 3000;
  const remainingForFree = Math.max(0, threshold - effectiveSubtotal);
  const progressPercent = Math.min(
    100,
    Math.round((effectiveSubtotal / threshold) * 100)
  );

  // Exclude coming_soon blocked, closed pre-orders, and out-of-stock products from quick-add upsell
  const upsellProduct = products.find((p) => {
    if (!p.isActive || cart.some((ci) => ci.productId === p.id)) return false;
    const isSourcePreorder =
      p.ownerType === "source" &&
      p.availabilityType === "coming_soon" &&
      (Boolean(p.sourcePreorderEnabled) || comingSoonOrderMode === "preorder");
    const isComingSoonBlocked =
      !p.isPreorder && p.availabilityType === "coming_soon" && !isSourcePreorder;
    if (isComingSoonBlocked) return false;
    if (
      p.isPreorder &&
      ((p.preorderCutoffAt &&
        !Number.isNaN(Date.parse(p.preorderCutoffAt)) &&
        Date.parse(p.preorderCutoffAt) < Date.now()) ||
        (p.ownerType !== "source" &&
          p.batchTargetQty > 0 &&
          p.batchBookedQty >= p.batchTargetQty))
    ) {
      return false;
    }
    const firstVar =
      p.variants.find((v) => v.isDefault) || p.variants[0];
    if (!firstVar) return false;
    return p.isPreorder || isSourcePreorder || firstVar.stockQty > 0;
  });
  const upsellVariant = upsellProduct
    ? upsellProduct.variants.find((v) => v.isDefault) ||
      upsellProduct.variants[0]
    : undefined;

  const handleProceedToCheckout = () => {
    setIsCartOpen(false);
    router.push(href("/checkout"));
  };

  const deliveryLine = c.deliveryLine
    .replace("{insideFee}", formatPrice(settings.insideDhakaFee))
    .replace("{outsideFee}", formatPrice(settings.outsideDhakaFee));

  return (
    <div className="fixed inset-0 z-50 overflow-hidden no-print">
      {/* Backdrop */}
      <div
        onClick={() => setIsCartOpen(false)}
        className="fixed inset-0 bg-stone-950/45 backdrop-blur-xs transition-opacity"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-0 sm:pl-10">
        <div className="w-screen max-w-full sm:max-w-md bg-[#F8FBF9] shadow-2xl flex flex-col justify-between border-l border-emerald-100">
          {/* Header */}
          <div className="p-5 bg-white border-b border-stone-200/85 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-[#ECF8F3] text-[#058E63] border border-emerald-100 flex items-center justify-center">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-stone-900">{c.title}</h2>
                <p className="text-xs text-stone-500">{deliveryLine}</p>
              </div>
            </div>
            <button
              onClick={() => setIsCartOpen(false)}
              className="p-2 rounded-full text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition cursor-pointer"
              aria-label={c.closeAria}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Free Delivery Progress Bar */}
          {settings.enableFreeDelivery && (
            <div className="px-5 py-3 bg-[#045D41] text-white">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="flex items-center gap-1.5 font-medium">
                  <Truck className="w-4 h-4 text-amber-300" />
                  {remainingForFree === 0 ? (
                    <span className="text-amber-300 font-bold">
                      {c.freeDeliveryUnlocked}
                    </span>
                  ) : (
                    <>
                      {c.addMorePrefix}{" "}
                      <strong className="text-amber-300">
                        {formatPrice(remainingForFree)}
                      </strong>{" "}
                      {c.addMoreSuffix}{" "}
                      <span className="underline">{c.freeHomeDelivery}</span>
                    </>
                  )}
                </span>
                <span className="font-bold text-emerald-200">
                  {formatPercent(progressPercent)}
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
            {cart.length === 0 ? (
              <div className="text-center py-14 space-y-4">
                <div className="w-16 h-16 rounded-full bg-[#ECF8F3] text-[#058E63] flex items-center justify-center mx-auto">
                  <ShoppingBag className="w-7 h-7" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-stone-800">
                    {c.emptyTitle}
                  </h3>
                  <p className="text-xs text-stone-500 mt-1 max-w-xs mx-auto">
                    {c.emptyDesc}
                  </p>
                </div>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#058E63] text-white text-xs font-semibold hover:bg-[#047852] transition cursor-pointer"
                >
                  {c.browseFresh} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <>
                {cart.map((item) => {
                  const liveProd = products.find((p) => p.id === item.productId);
                  const liveVar = liveProd?.variants.find(
                    (v) => v.id === item.variantId
                  );
                  const liveUnitPrice = liveVar?.price ?? item.unitPrice;
                  const isItemPreorder =
                    Boolean(liveProd?.isPreorder) ||
                    (liveProd?.ownerType === "source" &&
                      liveProd.availabilityType === "coming_soon" &&
                      (Boolean(liveProd.sourcePreorderEnabled) ||
                        comingSoonOrderMode === "preorder"));
                  const maxQty = isItemPreorder
                    ? 50
                    : Math.min(50, Math.max(1, liveVar?.stockQty ?? 50));
                  const displayTitle = pick(
                    liveProd?.title || item.title,
                    liveProd?.titleBn || item.titleBn
                  );
                  const displayVariant = pick(
                    liveVar?.label || item.variantLabel,
                    liveVar?.labelBn || item.variantLabelBn
                  );
                  const displayCut = item.cuttingPreference
                    ? pick(
                        item.cuttingPreference,
                        item.cuttingPreferenceBn ||
                          pickOption(
                            item.cuttingPreference,
                            liveProd?.cuttingOptions,
                            liveProd?.cuttingOptionsBn
                          )
                      )
                    : "";

                  return (
                    <div
                      key={item.cartItemId}
                      className="bg-white p-3.5 rounded-2xl border border-stone-200/85 flex gap-3.5"
                    >
                      <img
                        src={item.image}
                        alt={displayTitle}
                        className="w-20 h-20 rounded-xl object-contain bg-[#F4F8F6] p-1 border border-stone-200/80 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <LocaleLink
                            href={`/product/${item.slug}`}
                            onClick={() => setIsCartOpen(false)}
                            className="text-xs sm:text-sm font-bold text-stone-900 hover:text-[#058E63] line-clamp-2 leading-snug"
                          >
                            {displayTitle}
                          </LocaleLink>
                          <button
                            onClick={() => removeFromCart(item.cartItemId)}
                            className="text-stone-400 hover:text-red-600 p-1 cursor-pointer shrink-0"
                            title={c.removeTitle}
                            aria-label={c.removeTitle}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-[#F4F8F6] border border-emerald-100 text-stone-700 text-[11px] font-semibold">
                            {displayVariant}
                          </span>
                          {item.isPreorder && (
                            <span className="px-2 py-0.5 rounded-md bg-[#FFF7EB] border border-amber-200 text-[#B45309] text-[10px] font-bold">
                              {c.preOrderBadge}
                            </span>
                          )}
                        </div>

                        {displayCut && (
                          <p className="text-[11px] text-stone-500 mt-1 truncate">
                            {c.prepLabel} {displayCut}
                          </p>
                        )}

                        <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-stone-100">
                          <div className="inline-flex items-center border border-stone-200 rounded-lg bg-[#F8FBF9]">
                            <button
                              onClick={() =>
                                updateCartQty(item.cartItemId, item.quantity - 1)
                              }
                              className="p-1.5 text-stone-600 hover:text-stone-950 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2.5 text-xs font-bold text-stone-900">
                              {toDigits(item.quantity)}
                            </span>
                            <button
                              disabled={item.quantity >= maxQty}
                              onClick={() =>
                                updateCartQty(
                                  item.cartItemId,
                                  Math.min(maxQty, item.quantity + 1)
                                )
                              }
                              className="p-1.5 text-stone-600 hover:text-stone-950 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <span className="text-sm font-extrabold text-[#0F3D2E] tabular-nums">
                            {formatPrice(liveUnitPrice * item.quantity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Smart Upsell Card */}
                {upsellProduct && upsellVariant && (
                  <div className="mt-4 p-3.5 rounded-2xl bg-[#EFF8F4] border border-emerald-200/80">
                    <div className="text-[11px] font-bold text-[#046245] mb-2">
                      {c.upsellHeading}
                    </div>
                    <div className="flex items-center gap-3">
                      <img
                        src={upsellProduct.primaryImage}
                        alt={pick(upsellProduct.title, upsellProduct.titleBn)}
                        className="w-14 h-14 rounded-xl object-contain bg-white p-1 border border-emerald-100 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-stone-900 line-clamp-1">
                          {pick(upsellProduct.title, upsellProduct.titleBn)}
                        </p>
                        <p className="text-xs font-bold text-[#058E63] mt-0.5 tabular-nums">
                          {formatPrice(upsellVariant.price)} (
                          {pick(upsellVariant.label, upsellVariant.labelBn)})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          addToCart(
                            upsellProduct,
                            upsellVariant,
                            1,
                            undefined,
                            true
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-[#058E63] text-white text-xs font-bold hover:bg-[#047852] transition shrink-0 cursor-pointer"
                      >
                        {c.addPlus}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer / 1-Click Checkout Trigger */}
          {cart.length > 0 && (
            <div className="p-5 bg-white border-t border-stone-200/85 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-stone-600 font-medium">
                  {c.subtotalLabel}
                </span>
                <span className="text-lg font-extrabold text-stone-900">
                  {formatPrice(effectiveSubtotal)}
                </span>
              </div>
              <p className="text-[11px] text-stone-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#058E63] shrink-0" />
                {c.guestCheckoutNote}
              </p>
              <button
                onClick={handleProceedToCheckout}
                className="w-full py-3.5 px-5 rounded-xl bg-[#058E63] hover:bg-[#047852] text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>{c.proceedCta}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
