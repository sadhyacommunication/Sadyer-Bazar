"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Order } from "@/types";
import { maskAddress, maskPhoneNumber } from "@/lib/security";
import {
  generateQrMatrix,
  qrMatrixToSvgPath,
} from "@/lib/receipt/qrGenerator";
import { generateReceiptVerificationHash } from "@/lib/receipt/receiptGenerator";
import { useStore } from "@/context/StoreContext";
import { useI18n } from "@/i18n/context";
import { resolveOrderItemLabels } from "@/i18n/pick";
import { SITE_URL } from "@/i18n/seo";
import {
  formatDateTime,
  formatPhoneDisplay,
  formatPrice,
  toLocaleDigits,
} from "@/i18n/format";

const SITE_HOST = SITE_URL.replace(/^https?:\/\//i, "");

interface PrintableInvoiceProps {
  order: Order;
  supportPhone: string;
}

export default function PrintableInvoice({
  order,
  supportPhone,
}: PrintableInvoiceProps) {
  const { settings, products } = useStore();
  const { locale, dict, pick } = useI18n();
  const t = dict.tracking.receipt;
  const orderStatusMap = dict.tracking.orderStatuses;
  const paymentStatusMap = dict.tracking.paymentStatuses;
  const paymentMethodMap = dict.tracking.paymentMethods;

  const [verificationHash, setVerificationHash] = useState("");

  useEffect(() => {
    if (!order) return;
    void generateReceiptVerificationHash(
      order.orderCode,
      order.totalAmount,
      order.customerPhone
    ).then((hash) => setVerificationHash(hash));
  }, [order]);

  const qrSvgPath = useMemo(() => {
    if (!order?.orderCode) return "";
    try {
      const url = `${SITE_URL}/${locale}/track-order?code=${encodeURIComponent(
        order.orderCode
      )}`;
      const matrix = generateQrMatrix(url);
      return qrMatrixToSvgPath(matrix, 3);
    } catch {
      return "";
    }
  }, [order?.orderCode, locale]);

  const brandName = pick(
    settings.brandNameEn || "Sadhyer Bazar",
    settings.brandNameBn || "সাধ্যের বাজার"
  );
  const brandSlogan = pick(
    settings.sloganEn || "Village Freshness in the City, at Your Home",
    settings.sloganBn || "গ্রামের পণ্য শহরে, আপনার ঘরে"
  );
  const supportPhoneDisplay = formatPhoneDisplay(supportPhone, locale);
  const maskedPhone = order.customerPhone.includes("*")
    ? order.customerPhone
    : maskPhoneNumber(order.customerPhone);
  const paymentMethodLabel =
    order.paymentMethod === "qr_pay"
      ? `${paymentMethodMap.qr_pay} (${(order.manualPayChannel || "MFS").toUpperCase()})`
      : paymentMethodMap[order.paymentMethod] ?? order.paymentMethod;

  return (
    <div className="hidden print:block relative p-8 bg-white text-stone-900 font-sans text-xs space-y-6 overflow-hidden">
      {/* Dynamic Company Logo Watermark (Subtle Anti-Forgery Background) */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center select-none"
        style={{ zIndex: 0, opacity: 0.05 }}
        aria-hidden="true"
      >
        <div className="transform -rotate-12 flex flex-col items-center justify-center text-center">
          <div className="w-80 h-80 rounded-full border-8 border-stone-800 flex flex-col items-center justify-center p-6 border-dashed">
            <span className="text-4xl font-black text-[#045D41] tracking-tight">
              {brandName}
            </span>
            <span className="text-lg font-black text-[#D95D24] mt-2 tracking-wider uppercase">
              {t.invoiceBadge}
            </span>
            <span className="text-[11px] font-bold text-stone-700 mt-2 tracking-widest">
              {brandSlogan}
            </span>
          </div>
        </div>
      </div>

      <div className="relative z-10 space-y-6">
        {/* Official Invoice Header */}
        <div className="border-b-2 border-stone-900 pb-6 flex items-start justify-between">
          <div className="flex items-start gap-4">
            {settings.logoMode === "custom" && settings.logoUrl && (
              <img
                src={settings.logoUrl}
                alt={brandName}
                className="w-16 h-16 object-contain"
              />
            )}
            <div>
              <h1 className="text-2xl font-black text-[#045D41] tracking-tight">
                {brandName}
              </h1>
              <p className="text-xs font-bold text-stone-600 mt-0.5">
                {brandSlogan}
              </p>
              <div className="mt-2 text-[11px] text-stone-600 space-y-0.5">
                <p>
                  <strong>{t.dhakaOfficeLabel}</strong> {t.dhakaOfficeAddress}
                </p>
                <p>
                  <strong>{t.ruralHubLabel}</strong> {t.ruralHubAddress}
                </p>
                <p>
                  <strong>{t.hotlineLabel}</strong> {supportPhoneDisplay} •{" "}
                  <strong>{t.websiteLabel}</strong> {SITE_HOST}
                </p>
              </div>
            </div>
          </div>

          <div className="text-right space-y-1">
            <span className="inline-block px-3 py-1 bg-[#045D41] text-white text-[11px] font-black uppercase rounded shadow-xs">
              {t.invoiceBadge}
            </span>
            <p className="text-base font-black font-mono text-[#D95D24]">
              {order.orderCode}
            </p>
            <p className="text-[11px] text-stone-500">
              {t.dateLabel} {formatDateTime(order.createdAt, locale)}
            </p>
          </div>
        </div>

        {/* Recipient & Shipping Information */}
        <div className="grid grid-cols-2 gap-6 p-4 rounded-xl bg-stone-50 border border-stone-200">
          <div>
            <h3 className="text-[11px] font-black uppercase tracking-wider text-stone-500 mb-1">
              {t.billedToHeading}
            </h3>
            <p className="text-sm font-extrabold text-stone-900">
              {order.customerName}
            </p>
            <p className="font-mono text-xs">
              {t.mobileLabel} {formatPhoneDisplay(maskedPhone, locale)}
            </p>
            <p className="text-xs text-stone-700 mt-1">
              {t.addressLabel}{" "}
              {order.customerAddress.includes("*")
                ? order.customerAddress
                : maskAddress(order.customerAddress, order.customerDistrict)}
            </p>
            <p className="text-xs font-semibold text-stone-600 mt-0.5">
              {t.zoneLabel}{" "}
              {order.deliveryZone === "inside_dhaka"
                ? t.insideDhakaZone
                : t.outsideDhakaZone}
            </p>
          </div>

          <div className="space-y-1 text-right">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-stone-500 mb-1">
              {t.orderDetailsHeading}
            </h3>
            <p className="text-xs">
              {t.orderStatusLabel}{" "}
              <strong className="uppercase">
                {orderStatusMap[order.orderStatus] ?? order.orderStatus}
              </strong>
            </p>
            <p className="text-xs">
              {t.paymentMethodLabel} <strong>{paymentMethodLabel}</strong>
            </p>
            <p className="text-xs">
              {t.paymentStatusLabel}{" "}
              <strong>
                {paymentStatusMap[order.paymentStatus] ?? order.paymentStatus}
              </strong>
            </p>
            {order.manualPayTrxId && (
              <p className="text-xs">
                TrxID:{" "}
                <strong className="font-mono">{order.manualPayTrxId}</strong>
              </p>
            )}
            {order.courierName && (
              <p className="text-xs">
                {t.courierLabel} <strong>{order.courierName}</strong>
                {order.trackingReference
                  ? ` (Ref: ${order.trackingReference})`
                  : ""}
              </p>
            )}
            {order.hasPreorderItems && (
              <p className="text-xs font-bold text-amber-800">
                * {t.preorderNote}
              </p>
            )}
          </div>
        </div>

        {/* Itemized Table */}
        <div>
          <table className="w-full text-left border-collapse border border-stone-300">
            <thead>
              <tr className="bg-stone-100 text-stone-900 border-b border-stone-300 text-[11px] uppercase font-bold">
                <th className="p-2.5 border-r border-stone-300 w-12 text-center">
                  {t.tableColNum}
                </th>
                <th className="p-2.5 border-r border-stone-300">
                  {t.tableColItem}
                </th>
                <th className="p-2.5 border-r border-stone-300 w-24 text-center">
                  {t.tableColPack}
                </th>
                <th className="p-2.5 border-r border-stone-300 w-16 text-center">
                  {t.tableColQty}
                </th>
                <th className="p-2.5 border-r border-stone-300 w-24 text-right">
                  {t.tableColUnit}
                </th>
                <th className="p-2.5 w-28 text-right">{t.tableColTotal}</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, idx) => {
                const resolved = resolveOrderItemLabels(locale, item, products);
                return (
                  <tr key={item.id} className="border-b border-stone-200">
                    <td className="p-2.5 border-r border-stone-200 text-center font-mono">
                      {toLocaleDigits(idx + 1, locale)}
                    </td>
                    <td className="p-2.5 border-r border-stone-200">
                      <p className="font-extrabold text-stone-900">
                        {resolved.title}
                      </p>
                      {resolved.cuttingPreference && (
                        <p className="text-[10px] font-bold text-[#045D41] mt-0.5">
                          {t.cuttingPrefix} {resolved.cuttingPreference}
                        </p>
                      )}
                    </td>
                    <td className="p-2.5 border-r border-stone-200 text-center font-medium">
                      {resolved.variantLabel}
                    </td>
                    <td className="p-2.5 border-r border-stone-200 text-center font-bold font-mono">
                      {toLocaleDigits(item.quantity, locale)}
                    </td>
                    <td className="p-2.5 border-r border-stone-200 text-right font-mono">
                      {formatPrice(item.unitPrice, locale)}
                    </td>
                    <td className="p-2.5 text-right font-black font-mono">
                      {formatPrice(item.lineTotal, locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Financial Summary & Anti-Hacker QR Stamp */}
        <div className="grid grid-cols-2 gap-6 pt-2">
          {/* Left: QR Verification & Cold-Chain Guarantee */}
          <div className="p-4 rounded-xl border border-stone-200 bg-stone-50 flex items-start gap-4">
            {qrSvgPath && (
              <div className="bg-white p-2 rounded-lg border border-stone-200 shadow-xs shrink-0">
                <svg
                  viewBox="0 0 100 100"
                  className="w-20 h-20 fill-[#045D41]"
                  shapeRendering="crispEdges"
                >
                  <path d={qrSvgPath} />
                </svg>
                <p className="text-[8px] font-mono text-center text-stone-500 mt-1">
                  {t.scanToVerify}
                </p>
              </div>
            )}

            <div className="space-y-1.5 flex-1">
              <h4 className="text-[11px] font-bold uppercase text-[#045D41]">
                {t.qualityHeading}
              </h4>
              <p className="text-[10px] text-stone-600 leading-relaxed">
                {t.qualityDescLine1} {t.qualityDescLine2}
              </p>
              <div className="pt-1 text-[9px] font-mono text-emerald-900 space-y-0.5">
                <p>
                  <strong>{t.securityHashLabel}</strong>{" "}
                  {verificationHash || "SB-SEC-VERIFIED"}
                </p>
                <p className="text-stone-500">
                  URL: sadhyerbazar.com/{locale}/track-order?code=
                  {order.orderCode}
                </p>
              </div>
            </div>
          </div>

          {/* Right: Ledger Breakdown */}
          <div className="p-4 rounded-xl border border-stone-200 bg-stone-50 space-y-1.5 text-right">
            <div className="flex justify-between text-stone-600">
              <span>{t.subtotalLabel}</span>
              <span className="font-mono">
                {formatPrice(order.subtotal, locale)}
              </span>
            </div>

            {order.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-800 font-semibold">
                <span>
                  {t.discountLabel}{" "}
                  {order.couponCode ? `(${order.couponCode})` : ""}:
                </span>
                <span className="font-mono">
                  - {formatPrice(order.discountAmount, locale)}
                </span>
              </div>
            )}

            <div className="flex justify-between text-stone-600">
              <span>{t.deliveryLabel}</span>
              <span className="font-mono">
                {formatPrice(order.deliveryCharge, locale)}
              </span>
            </div>

            {order.weightAdjustmentAmount !== undefined &&
              order.weightAdjustmentAmount !== 0 && (
                <div className="flex justify-between text-amber-900 font-semibold">
                  <span>{t.scaleLabel}</span>
                  <span className="font-mono">
                    {formatPrice(order.weightAdjustmentAmount, locale, {
                      signed: true,
                    })}
                  </span>
                </div>
              )}

            <div className="flex justify-between text-stone-900 font-bold border-t border-stone-300 pt-1">
              <span>{t.invoiceTotalLabel}</span>
              <span className="font-mono font-black text-sm">
                {formatPrice(order.totalAmount, locale)}
              </span>
            </div>

            <div className="flex justify-between text-emerald-800 font-bold">
              <span>{t.advancePaidLabel}</span>
              <span className="font-mono">
                - {formatPrice(order.advancePaid, locale)}
              </span>
            </div>

            <div className="flex justify-between text-stone-900 font-black border-t-2 border-stone-900 pt-1.5 text-sm">
              <span>{t.dueOnDeliveryLabel}</span>
              <span className="font-mono text-base">
                {formatPrice(order.dueAmount, locale)}
              </span>
            </div>
          </div>
        </div>

        {/* Dual Signatures & Footer Notes */}
        <div className="grid grid-cols-2 gap-8 pt-8">
          <div className="text-center">
            <div className="border-t border-stone-400 w-44 mx-auto pt-1 font-mono text-[10px] text-stone-600">
              {t.qualityCheckerSig}
            </div>
          </div>
          <div className="text-center">
            <div className="border-t border-stone-400 w-44 mx-auto pt-1 font-mono text-[10px] text-stone-600">
              {t.authoritySignature}
            </div>
          </div>
        </div>

        <div className="border-t border-stone-200 pt-3 text-[10px] text-stone-500 text-center">
          <p>{t.footerLine1}</p>
          <p className="mt-0.5 font-medium">
            {t.footerThankYouPrefix} {brandName} — {brandSlogan}.{" "}
            {t.helplinePrefix} {supportPhoneDisplay}
          </p>
        </div>
      </div>
    </div>
  );
}
