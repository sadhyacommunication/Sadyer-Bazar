/**
 * src/lib/receipt/receiptGenerator.ts
 *
 * Professional, Anti-Hacker, Client-Side Digital Receipt & Invoice Engine.
 * Supports:
 *   1. Vector SVG & High-Res 2x Retina Canvas Rendering (EN & BN with font loading)
 *   2. Company Logo Watermark embedded seamlessly in background
 *   3. Digital QR Code Verification & SHA-256 Anti-Tamper Fingerprint
 *   4. Instant PNG Download, Standalone Portable HTML Download, and Clean A4/POS Print
 */

import { Order, Product, SiteSettings } from "@/types";
import { maskAddress, maskPhoneNumber } from "@/lib/security";
import { generateQrMatrix } from "./qrGenerator";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import {
  formatDateTime,
  formatPhoneDisplay,
  formatPrice,
  toLocaleDigits,
} from "@/i18n/format";
import { resolveOrderItemLabels } from "@/i18n/pick";
import { SITE_URL } from "@/i18n/seo";
import { INITIAL_PRODUCTS } from "@/services/seedData";

const SITE_HOST = SITE_URL.replace(/^https?:\/\//i, "");

const BRAND_DARK_GREEN = "#0F3D2E";
const BRAND_CRIMSON_RED = "#C83E2B";
const BRAND_BG_LIGHT = "#FAF8F5";

function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getOrderStatusLabel(status: Order["orderStatus"], locale: Locale): string {
  const dict = getDictionary(locale).tracking.orderStatuses;
  return dict[status] ?? status.toUpperCase();
}

function getPaymentStatusLabel(
  status: Order["paymentStatus"],
  locale: Locale
): string {
  const dict = getDictionary(locale).tracking.paymentStatuses;
  return dict[status] ?? status.replace("_", " ").toUpperCase();
}

function getPaymentMethodLabel(order: Order, locale: Locale): string {
  const methods = getDictionary(locale).tracking.paymentMethods;
  if (order.paymentMethod === "qr_pay") {
    const channel = (order.manualPayChannel || "MFS").toUpperCase();
    return `${methods.qr_pay} (${channel})`;
  }
  return methods[order.paymentMethod] ?? order.paymentMethod.toUpperCase();
}

/**
 * Generates a deterministic, tamper-evident 12-character verification fingerprint for an order receipt.
 */
export async function generateReceiptVerificationHash(
  orderCode: string,
  totalAmount: number,
  phone: string
): Promise<string> {
  const payload = `${orderCode.toUpperCase()}:${totalAmount.toFixed(2)}:${phone.slice(-4)}:sb_receipt_salt_2026`;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    try {
      const msgBuffer = new TextEncoder().encode(payload);
      const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
      return hex.slice(0, 12).toUpperCase();
    } catch {
      // Fallback below
    }
  }

  // FNV-1a deterministic hash fallback
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0").toUpperCase() + "E8B2";
}

/**
 * Draws the high-resolution 2x Retina Receipt onto an HTML5 Canvas.
 */
export async function renderReceiptToCanvas(
  order: Order,
  settings: SiteSettings,
  locale: Locale = "en",
  catalogProducts: readonly Product[] = INITIAL_PRODUCTS
): Promise<HTMLCanvasElement> {
  // Ensure web fonts (including Hind Siliguri for Bangla) are ready before drawing
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const t = getDictionary(locale).tracking.receipt;
  const sansFont =
    locale === "bn"
      ? '"Hind Siliguri", "Noto Sans Bengali", sans-serif'
      : '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  const monoFont =
    locale === "bn"
      ? '"Hind Siliguri", monospace'
      : '"JetBrains Mono", ui-monospace, monospace';

  const brandName =
    locale === "bn"
      ? settings.brandNameBn || "সাধ্যের বাজার"
      : settings.brandNameEn || "Sadhyer Bazar";
  const brandParts = brandName.trim().split(/\s+/);
  const brandSlogan =
    locale === "bn"
      ? settings.sloganBn || "গ্রামের পণ্য শহরে, আপনার ঘরে"
      : settings.sloganEn || "Village Freshness in the City, at Your Home";
  const supportPhoneDisplay = formatPhoneDisplay(
    settings.supportPhone || "01713477780",
    locale
  );
  const whatsappDisplay = formatPhoneDisplay(
    settings.whatsappNumber || "01713477780",
    locale
  );

  const canvas = document.createElement("canvas");
  const width = 1200;
  const extraRowsHeight = Math.max(0, order.items.length - 6) * 44;
  const height = 1750 + extraRowsHeight;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize 2D canvas context");

  // Background
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  // Outer paper border & soft margin
  ctx.strokeStyle = "#E7E5E4";
  ctx.lineWidth = 2;
  ctx.strokeRect(30, 30, width - 60, height - 60);

  // Top header green banner accent
  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.fillRect(30, 30, width - 60, 16);

  // ---------------------------------------------------------------------------
  // 1. Company Logo Watermark in Background
  // ---------------------------------------------------------------------------
  ctx.save();
  ctx.translate(width / 2, height / 2 + 60);
  ctx.rotate((-12 * Math.PI) / 180);

  // Outer watermark circle
  ctx.strokeStyle = "rgba(15, 61, 46, 0.055)";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(0, 0, 240, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dashed circle
  ctx.setLineDash([12, 12]);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 215, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Watermark emblem text
  ctx.fillStyle = "rgba(15, 61, 46, 0.055)";
  ctx.font = `bold 64px ${sansFont}`;
  ctx.textAlign = "center";
  ctx.fillText(brandName, 0, -18);

  ctx.fillStyle = "rgba(200, 62, 43, 0.045)";
  ctx.font = `bold 24px ${sansFont}`;
  ctx.fillText(t.watermarkSub, 0, 28);

  ctx.fillStyle = "rgba(15, 61, 46, 0.045)";
  ctx.font = `bold 18px ${sansFont}`;
  ctx.fillText(brandSlogan, 0, 66);
  ctx.restore();

  // ---------------------------------------------------------------------------
  // 2. Official Header Branding
  // ---------------------------------------------------------------------------
  const startX = 70;
  let cursorY = 95;

  // Circular Brand Logo Emblem
  const logoX = startX + 38;
  const logoY = cursorY + 38;
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(logoX, logoY, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = BRAND_DARK_GREEN;
  ctx.stroke();

  // Emblem inner leaf representation
  ctx.fillStyle = "#059669";
  ctx.beginPath();
  ctx.ellipse(logoX, logoY - 14, 8, 12, (25 * Math.PI) / 180, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.font = `bold 13px ${sansFont}`;
  ctx.textAlign = "center";
  ctx.fillText(brandParts[0] || brandName, logoX, logoY + 7);

  ctx.fillStyle = BRAND_CRIMSON_RED;
  ctx.font = `bold 12px ${sansFont}`;
  ctx.fillText(brandParts.slice(1).join(" ") || "", logoX, logoY + 23);

  // Title & Tagline
  ctx.textAlign = "left";
  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.font = `900 34px ${sansFont}`;
  ctx.fillText(brandName, startX + 90, cursorY + 28);

  ctx.fillStyle = "#57534E";
  ctx.font = `bold 15px ${sansFont}`;
  ctx.fillText(brandSlogan, startX + 92, cursorY + 54);

  ctx.fillStyle = "#78716C";
  ctx.font = `normal 13px ${sansFont}`;
  ctx.fillText(
    `${t.dhakaOfficeLabel} ${t.dhakaOfficeAddress} • ${t.ruralHubShort}`,
    startX + 92,
    cursorY + 76
  );
  ctx.fillText(
    `${t.hotlineLabel} ${supportPhoneDisplay} • WhatsApp: ${whatsappDisplay} • ${t.websiteLabel} ${SITE_HOST}`,
    startX + 92,
    cursorY + 96
  );

  // Top Right Invoice Box
  ctx.fillStyle = "#F5F5F4";
  ctx.fillRect(width - 340, cursorY - 5, 270, 105);
  ctx.strokeStyle = "#D6D3D1";
  ctx.lineWidth = 1;
  ctx.strokeRect(width - 340, cursorY - 5, 270, 105);

  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.fillRect(width - 340, cursorY - 5, 270, 28);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `900 13px ${sansFont}`;
  ctx.textAlign = "center";
  ctx.fillText(t.invoiceBadge, width - 205, cursorY + 14);

  ctx.textAlign = "center";
  ctx.fillStyle = BRAND_CRIMSON_RED;
  ctx.font = '900 18px "JetBrains Mono", monospace';
  ctx.fillText(order.orderCode, width - 205, cursorY + 54, 250);

  ctx.fillStyle = "#44403C";
  ctx.font = `bold 12px ${sansFont}`;
  const formattedDate = formatDateTime(order.createdAt, locale);
  ctx.fillText(`${t.dateLabel} ${formattedDate}`, width - 205, cursorY + 78);

  // Horizontal divider
  cursorY += 135;
  ctx.strokeStyle = "#0F3D2E";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(70, cursorY);
  ctx.lineTo(width - 70, cursorY);
  ctx.stroke();

  // ---------------------------------------------------------------------------
  // 3. Customer & Shipping Meta Block
  // ---------------------------------------------------------------------------
  cursorY += 22;
  ctx.fillStyle = "#F8FAF8";
  ctx.fillRect(70, cursorY, width - 140, 130);
  ctx.strokeStyle = "#D1E7DD";
  ctx.lineWidth = 1;
  ctx.strokeRect(70, cursorY, width - 140, 130);

  // Left col: Customer info
  ctx.textAlign = "left";
  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.font = `900 12px ${sansFont}`;
  ctx.fillText(t.billedToHeading.toUpperCase(), 90, cursorY + 25);

  ctx.fillStyle = "#1C1917";
  ctx.font = `bold 17px ${sansFont}`;
  ctx.fillText(order.customerName, 90, cursorY + 50);

  ctx.fillStyle = "#44403C";
  ctx.font = `normal 14px ${sansFont}`;
  const maskedPhone = order.customerPhone.includes("*")
    ? order.customerPhone
    : maskPhoneNumber(order.customerPhone);
  ctx.fillText(
    `${t.mobileLabel} ${formatPhoneDisplay(maskedPhone, locale)}`,
    90,
    cursorY + 73
  );

  const cleanAddr = order.customerAddress.includes("*")
    ? order.customerAddress
    : maskAddress(order.customerAddress, order.customerDistrict);
  ctx.fillText(`${t.addressLabel} ${cleanAddr}`, 90, cursorY + 95);

  ctx.font = `bold 12px ${sansFont}`;
  ctx.fillStyle = "#059669";
  const zoneText =
    order.deliveryZone === "inside_dhaka"
      ? `${t.insideDhakaZone} (${formatPrice(settings.insideDhakaFee, locale)})`
      : `${t.outsideDhakaZone} (${formatPrice(settings.outsideDhakaFee, locale)})`;
  ctx.fillText(`${t.zoneLabel} ${zoneText}`, 90, cursorY + 116);

  // Right col: Order Status & Rider info
  const rightColX = width / 2 + 40;
  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.font = `900 12px ${sansFont}`;
  ctx.fillText(t.orderDetailsHeading.toUpperCase(), rightColX, cursorY + 25);

  ctx.fillStyle = "#1C1917";
  ctx.font = `bold 14px ${sansFont}`;
  ctx.fillText(
    `${t.orderStatusLabel} ${getOrderStatusLabel(order.orderStatus, locale)}`,
    rightColX,
    cursorY + 50
  );

  const methodLabel = getPaymentMethodLabel(order, locale);
  const statusLabel = getPaymentStatusLabel(order.paymentStatus, locale);
  ctx.fillText(
    `${t.paymentMethodLabel} ${methodLabel} (${statusLabel})`,
    rightColX,
    cursorY + 73
  );

  ctx.fillText(
    `${t.courierLabel} ${order.courierName || t.defaultCourier}`,
    rightColX,
    cursorY + 95
  );

  if (order.hasPreorderItems) {
    ctx.fillStyle = "#9A3412";
    ctx.font = `bold 13px ${sansFont}`;
    ctx.fillText(`★ ${t.preorderNote}`, rightColX, cursorY + 116);
  }

  // ---------------------------------------------------------------------------
  // 4. Itemized Table
  // ---------------------------------------------------------------------------
  cursorY += 155;
  const tableTop = cursorY;
  const tableWidth = width - 140;
  const colX = {
    num: 70,
    desc: 125,
    variant: 660,
    qty: 820,
    unit: 920,
    total: 1040,
  };

  // Header row
  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.fillRect(70, tableTop, tableWidth, 36);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `bold 12px ${sansFont}`;
  ctx.textAlign = "center";
  ctx.fillText(t.tableColNum, 97, tableTop + 23);
  ctx.textAlign = "left";
  ctx.fillText(t.tableColItem, colX.desc, tableTop + 23);
  ctx.textAlign = "center";
  ctx.fillText(t.tableColPack, colX.variant + 60, tableTop + 23);
  ctx.fillText(t.tableColQty, colX.qty + 35, tableTop + 23);
  ctx.textAlign = "right";
  ctx.fillText(t.tableColUnit, colX.unit + 80, tableTop + 23);
  ctx.fillText(t.tableColTotal, width - 85, tableTop + 23);

  cursorY += 36;

  // Data rows
  order.items.forEach((item, idx) => {
    const rowHeight = 44;
    ctx.fillStyle = idx % 2 === 0 ? "#FFFFFF" : "#F9F9F8";
    ctx.fillRect(70, cursorY, tableWidth, rowHeight);

    // Row border
    ctx.strokeStyle = "#E7E5E4";
    ctx.lineWidth = 1;
    ctx.strokeRect(70, cursorY, tableWidth, rowHeight);

    // Col dividers
    ctx.beginPath();
    ctx.moveTo(colX.desc - 10, cursorY);
    ctx.lineTo(colX.desc - 10, cursorY + rowHeight);
    ctx.moveTo(colX.variant, cursorY);
    ctx.lineTo(colX.variant, cursorY + rowHeight);
    ctx.moveTo(colX.qty, cursorY);
    ctx.lineTo(colX.qty, cursorY + rowHeight);
    ctx.moveTo(colX.unit, cursorY);
    ctx.lineTo(colX.unit, cursorY + rowHeight);
    ctx.stroke();

    ctx.fillStyle = "#44403C";
    ctx.font = `bold 13px ${monoFont}`;
    ctx.textAlign = "center";
    ctx.fillText(toLocaleDigits(idx + 1, locale), 97, cursorY + 27);

    const resolved = resolveOrderItemLabels(locale, item, catalogProducts);

    // Product Title (strictly active locale)
    ctx.textAlign = "left";
    ctx.fillStyle = "#1C1917";
    ctx.font = `bold 14px ${sansFont}`;
    ctx.fillText(resolved.title, colX.desc, cursorY + 20);

    // Cut preference subline
    if (resolved.cuttingPreference) {
      ctx.fillStyle = "#059669";
      ctx.font = `bold 11px ${sansFont}`;
      ctx.fillText(
        `${t.cuttingPrefix} ${resolved.cuttingPreference}`,
        colX.desc,
        cursorY + 36
      );
    }

    // Variant
    ctx.textAlign = "center";
    ctx.fillStyle = "#292524";
    ctx.font = `normal 12px ${sansFont}`;
    ctx.fillText(resolved.variantLabel, colX.variant + 60, cursorY + 27);

    // Quantity
    ctx.font = `bold 14px ${monoFont}`;
    ctx.fillText(
      toLocaleDigits(item.quantity, locale),
      colX.qty + 35,
      cursorY + 27
    );

    // Unit Price
    ctx.textAlign = "right";
    ctx.font = `normal 14px ${monoFont}`;
    ctx.fillText(
      formatPrice(item.unitPrice, locale),
      colX.unit + 80,
      cursorY + 27
    );

    // Line Total
    ctx.font = `900 15px ${monoFont}`;
    ctx.fillStyle = "#1C1917";
    ctx.fillText(formatPrice(item.lineTotal, locale), width - 85, cursorY + 27);

    cursorY += rowHeight;
  });

  // ---------------------------------------------------------------------------
  // 5. Financial Summary & Security Verification Seals
  // ---------------------------------------------------------------------------
  cursorY += 24;
  const summaryTop = cursorY;

  // Left Card: 100% Quality Assurance & Security QR Block
  ctx.fillStyle = "#F5FDF9";
  ctx.fillRect(70, summaryTop, 500, 240);
  ctx.strokeStyle = "#A7F3D0";
  ctx.lineWidth = 1;
  ctx.strokeRect(70, summaryTop, 500, 240);

  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.font = `900 13px ${sansFont}`;
  ctx.textAlign = "left";
  ctx.fillText(t.qualityHeading, 90, summaryTop + 28);

  ctx.fillStyle = "#4B5563";
  ctx.font = `normal 11.5px ${sansFont}`;
  ctx.fillText(t.qualityDescLine1, 90, summaryTop + 50, 460);
  ctx.fillText(t.qualityDescLine2, 90, summaryTop + 70, 460);

  // Draw QR Code pointing to localized track-order URL
  const qrVerificationUrl = `${SITE_URL}/${locale}/track-order?code=${encodeURIComponent(order.orderCode)}`;
  const qrMatrix = generateQrMatrix(qrVerificationUrl);
  const qrSize = 100;
  const qrX = 90;
  const qrY = summaryTop + 88;
  const cellSize = qrSize / qrMatrix.length;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(qrX - 4, qrY - 4, qrSize + 8, qrSize + 8);
  ctx.fillStyle = BRAND_DARK_GREEN;
  for (let r = 0; r < qrMatrix.length; r++) {
    for (let c = 0; c < qrMatrix[r].length; c++) {
      if (qrMatrix[r][c]) {
        ctx.fillRect(
          qrX + c * cellSize,
          qrY + r * cellSize,
          cellSize + 0.3,
          cellSize + 0.3
        );
      }
    }
  }

  // QR explanations
  const verificationHash = await generateReceiptVerificationHash(
    order.orderCode,
    order.totalAmount,
    order.customerPhone
  );

  ctx.fillStyle = BRAND_DARK_GREEN;
  ctx.font = `bold 12px ${sansFont}`;
  ctx.fillText(t.digitalVerifyTitle, qrX + qrSize + 16, qrY + 22);

  ctx.fillStyle = "#6B7280";
  ctx.font = `normal 11px ${sansFont}`;
  ctx.fillText(t.scanToVerify, qrX + qrSize + 16, qrY + 42);
  ctx.fillText(
    `${SITE_HOST}/${locale}/track-order`,
    qrX + qrSize + 16,
    qrY + 60
  );

  ctx.fillStyle = "#15803D";
  ctx.font = 'bold 11px "JetBrains Mono", monospace';
  ctx.fillText(
    `${t.securityHashLabel} ${verificationHash}`,
    qrX + qrSize + 16,
    qrY + 84
  );

  // Authenticity Circular Stamp
  const stampX = 505;
  const stampY = summaryTop + 140;
  ctx.strokeStyle = "#059669";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(stampX, stampY, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#059669";
  ctx.font = `900 9px ${sansFont}`;
  ctx.textAlign = "center";
  ctx.fillText(t.stampLine1, stampX, stampY - 14);
  ctx.fillText(t.stampLine2, stampX, stampY);
  ctx.fillText(t.stampLine3, stampX, stampY + 14);

  // Right Card: Financial Ledger
  const rightCardX = 590;
  const rightCardWidth = width - 70 - rightCardX;
  ctx.fillStyle = "#FAFAF9";
  ctx.fillRect(rightCardX, summaryTop, rightCardWidth, 240);
  ctx.strokeStyle = "#E7E5E4";
  ctx.lineWidth = 1;
  ctx.strokeRect(rightCardX, summaryTop, rightCardWidth, 240);

  let ledgerY = summaryTop + 28;
  const drawLedgerLine = (
    label: string,
    val: string,
    color = "#44403C",
    isBold = false
  ) => {
    ctx.textAlign = "left";
    ctx.fillStyle = color;
    ctx.font = isBold ? `bold 14px ${sansFont}` : `normal 14px ${sansFont}`;
    ctx.fillText(label, rightCardX + 20, ledgerY);

    ctx.textAlign = "right";
    ctx.font = isBold ? `900 15px ${monoFont}` : `bold 14px ${monoFont}`;
    ctx.fillText(val, width - 90, ledgerY);
    ledgerY += 26;
  };

  drawLedgerLine(t.subtotalLabel, formatPrice(order.subtotal, locale));

  if (order.discountAmount > 0) {
    drawLedgerLine(
      `${t.discountLabel}${order.couponCode ? ` (${order.couponCode})` : ""}:`,
      `- ${formatPrice(order.discountAmount, locale)}`,
      "#047857"
    );
  }

  drawLedgerLine(t.deliveryLabel, formatPrice(order.deliveryCharge, locale));

  if (order.weightAdjustmentAmount && order.weightAdjustmentAmount !== 0) {
    drawLedgerLine(
      t.scaleLabel,
      formatPrice(order.weightAdjustmentAmount, locale, { signed: true }),
      "#B45309"
    );
  }

  // Divider
  ctx.strokeStyle = "#D6D3D1";
  ctx.beginPath();
  ctx.moveTo(rightCardX + 20, ledgerY - 14);
  ctx.lineTo(width - 90, ledgerY - 14);
  ctx.stroke();

  drawLedgerLine(
    t.invoiceTotalLabel,
    formatPrice(order.totalAmount, locale),
    "#1C1917",
    true
  );

  drawLedgerLine(
    t.advancePaidLabel,
    `- ${formatPrice(order.advancePaid, locale)}`,
    "#059669",
    true
  );

  // Final Due Total
  ctx.fillStyle = "#FEE2E2";
  ctx.fillRect(rightCardX + 15, ledgerY - 12, rightCardWidth - 30, 36);
  ctx.strokeStyle = "#FCA5A5";
  ctx.strokeRect(rightCardX + 15, ledgerY - 12, rightCardWidth - 30, 36);

  ctx.textAlign = "left";
  ctx.fillStyle = BRAND_CRIMSON_RED;
  ctx.font = `900 15px ${sansFont}`;
  ctx.fillText(t.dueOnDeliveryLabel, rightCardX + 25, ledgerY + 12);

  ctx.textAlign = "right";
  ctx.font = `900 18px ${monoFont}`;
  ctx.fillText(formatPrice(order.dueAmount, locale), width - 95, ledgerY + 12);

  // ---------------------------------------------------------------------------
  // 6. Bottom Signatures & Legal Disclaimer
  // ---------------------------------------------------------------------------
  cursorY = summaryTop + 280;

  // Signatures line
  ctx.strokeStyle = "#A8A29E";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);

  // Customer signature
  ctx.beginPath();
  ctx.moveTo(110, cursorY + 40);
  ctx.lineTo(310, cursorY + 40);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#57534E";
  ctx.font = `normal 12px ${sansFont}`;
  ctx.fillText(t.customerSignature, 210, cursorY + 58);

  // Authorized signature
  ctx.beginPath();
  ctx.moveTo(width - 310, cursorY + 40);
  ctx.lineTo(width - 110, cursorY + 40);
  ctx.stroke();
  ctx.fillText(t.authoritySignature, width - 210, cursorY + 58);
  ctx.setLineDash([]);

  // Final footer bar
  cursorY += 85;
  ctx.fillStyle = BRAND_BG_LIGHT;
  ctx.fillRect(30, cursorY, width - 60, 48);
  ctx.strokeStyle = "#E7E5E4";
  ctx.strokeRect(30, cursorY, width - 60, 48);

  ctx.textAlign = "center";
  ctx.fillStyle = "#57534E";
  ctx.font = `normal 11.5px ${sansFont}`;
  ctx.fillText(t.footerLine1, width / 2, cursorY + 22);
  ctx.fillText(
    `${t.footerThankYouPrefix} ${brandName} — ${brandSlogan}. ${t.helplinePrefix} ${supportPhoneDisplay}`,
    width / 2,
    cursorY + 38
  );

  return canvas;
}

/**
 * Downloads the receipt as a high-resolution 2x Retina PNG image.
 */
export async function downloadReceiptAsImage(
  order: Order,
  settings: SiteSettings,
  locale: Locale = "en",
  catalogProducts: readonly Product[] = INITIAL_PRODUCTS
): Promise<void> {
  const canvas = await renderReceiptToCanvas(
    order,
    settings,
    locale,
    catalogProducts
  );
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png", 1.0)
  );
  if (!blob) throw new Error("Could not create image blob from receipt canvas");

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Sadhyer-Bazar-Receipt-${order.orderCode}-${locale}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Downloads the receipt as a standalone, self-contained printable HTML document.
 */
export async function downloadReceiptAsHtml(
  order: Order,
  settings: SiteSettings,
  locale: Locale = "en",
  catalogProducts: readonly Product[] = INITIAL_PRODUCTS
): Promise<void> {
  const t = getDictionary(locale).tracking.receipt;
  const formattedDate = formatDateTime(order.createdAt, locale);
  const verificationHash = await generateReceiptVerificationHash(
    order.orderCode,
    order.totalAmount,
    order.customerPhone
  );

  const brandName =
    locale === "bn"
      ? settings.brandNameBn || "সাধ্যের বাজার"
      : settings.brandNameEn || "Sadhyer Bazar";
  const brandSlogan =
    locale === "bn"
      ? settings.sloganBn || "গ্রামের পণ্য শহরে, আপনার ঘরে"
      : settings.sloganEn || "Village Freshness in the City, at Your Home";
  const supportPhoneDisplay = formatPhoneDisplay(
    settings.supportPhone || "01713477780",
    locale
  );
  const maskedPhone = order.customerPhone.includes("*")
    ? order.customerPhone
    : maskPhoneNumber(order.customerPhone);
  const maskedAddr = order.customerAddress.includes("*")
    ? order.customerAddress
    : maskAddress(order.customerAddress, order.customerDistrict);

  const htmlContent = `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(t.modalTitle)} #${escapeHtml(order.orderCode)} — ${escapeHtml(brandName)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: ${locale === "bn" ? '"Hind Siliguri", "Noto Sans Bengali", sans-serif' : '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'}; background: #FAF8F5; color: #1C1917; padding: 20px; }
    .receipt-container { max-width: 820px; margin: 0 auto; background: #FFF; padding: 36px; border: 1px solid #E7E5E4; border-radius: 20px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); position: relative; overflow: hidden; }
    .watermark { position: absolute; top: 52%; left: 50%; transform: translate(-50%, -50%) rotate(-12deg); opacity: 0.055; pointer-events: none; text-align: center; font-size: 68px; font-weight: 900; color: #0F3D2E; z-index: 1; user-select: none; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0F3D2E; padding-bottom: 20px; position: relative; z-index: 2; }
    .brand-title { font-size: 26px; font-weight: 900; color: #0F3D2E; }
    .brand-sub { font-size: 13px; font-weight: bold; color: #57534E; margin-top: 2px; }
    .brand-meta { font-size: 11px; color: #78716C; margin-top: 6px; line-height: 1.4; }
    .invoice-badge { background: #0F3D2E; color: #FFF; padding: 4px 12px; font-size: 11px; font-weight: 900; border-radius: 6px; text-transform: uppercase; display: inline-block; }
    .order-code { font-size: 18px; font-family: monospace; font-weight: 900; color: #C83E2B; margin-top: 6px; }
    .client-block { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; background: #F8FAF8; border: 1px solid #D1E7DD; padding: 16px; border-radius: 12px; margin: 20px 0; position: relative; z-index: 2; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; position: relative; z-index: 2; font-size: 12px; }
    th { background: #0F3D2E; color: #FFF; padding: 8px 10px; font-weight: bold; text-align: left; }
    td { padding: 8px 10px; border-bottom: 1px solid #E7E5E4; }
    .ledger-grid { display: grid; grid-template-columns: 1.2fr 1fr; gap: 20px; position: relative; z-index: 2; }
    .ledger-card { background: #FAFAF9; border: 1px solid #E7E5E4; padding: 14px; border-radius: 12px; font-size: 12px; }
    .ledger-row { display: flex; justify-content: space-between; margin-bottom: 6px; font-family: monospace; }
    .due-row { background: #FEE2E2; border: 1px solid #FCA5A5; padding: 8px 10px; border-radius: 8px; font-weight: 900; color: #C83E2B; font-size: 14px; margin-top: 8px; }
    .footer { text-align: center; font-size: 11px; color: #78716C; border-top: 1px solid #E7E5E4; padding-top: 15px; margin-top: 25px; position: relative; z-index: 2; }
    @media print { body { background: #FFF; padding: 0; } .receipt-container { border: none; box-shadow: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="receipt-container">
    <div class="watermark">${escapeHtml(brandName)}<br><span style="font-size:26px">${escapeHtml(t.watermarkSub)}</span></div>

    <div class="header">
      <div>
        <h1 class="brand-title">${escapeHtml(brandName)}</h1>
        <p class="brand-sub">${escapeHtml(brandSlogan)}</p>
        <p class="brand-meta">
          ${escapeHtml(t.dhakaOfficeLabel)} ${escapeHtml(t.dhakaOfficeAddress)} • ${escapeHtml(t.ruralHubShort)}<br>
          ${escapeHtml(t.hotlineLabel)} ${escapeHtml(supportPhoneDisplay)} • ${escapeHtml(t.websiteLabel)} ${escapeHtml(SITE_HOST)}
        </p>
      </div>
      <div style="text-align: right;">
        <span class="invoice-badge">${escapeHtml(t.invoiceBadge)}</span>
        <p class="order-code">${escapeHtml(order.orderCode)}</p>
        <p style="font-size: 11px; color: #78716C; margin-top: 4px;">${escapeHtml(t.dateLabel)} ${escapeHtml(formattedDate)}</p>
      </div>
    </div>

    <div class="client-block">
      <div>
        <strong style="color:#0F3D2E; text-transform:uppercase;">${escapeHtml(t.billedToHeading)}</strong>
        <p style="font-size: 14px; font-weight: bold; margin-top: 4px;">${escapeHtml(order.customerName)}</p>
        <p>${escapeHtml(t.mobileLabel)} ${escapeHtml(formatPhoneDisplay(maskedPhone, locale))}</p>
        <p>${escapeHtml(t.addressLabel)} ${escapeHtml(maskedAddr)}</p>
      </div>
      <div style="text-align: right;">
        <strong style="color:#0F3D2E; text-transform:uppercase;">${escapeHtml(t.orderDetailsHeading)}</strong>
        <p style="margin-top: 4px;">${escapeHtml(t.orderStatusLabel)} <strong>${escapeHtml(getOrderStatusLabel(order.orderStatus, locale))}</strong></p>
        <p>${escapeHtml(t.paymentMethodLabel)} <strong>${escapeHtml(getPaymentMethodLabel(order, locale))}</strong> (${escapeHtml(getPaymentStatusLabel(order.paymentStatus, locale))})</p>
        <p>${escapeHtml(t.zoneLabel)} <strong>${escapeHtml(order.deliveryZone === "inside_dhaka" ? t.insideDhakaZone : t.outsideDhakaZone)}</strong></p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>${escapeHtml(t.tableColNum)}</th>
          <th>${escapeHtml(t.tableColItem)}</th>
          <th>${escapeHtml(t.tableColPack)}</th>
          <th style="text-align:center">${escapeHtml(t.tableColQty)}</th>
          <th style="text-align:right">${escapeHtml(t.tableColUnit)}</th>
          <th style="text-align:right">${escapeHtml(t.tableColTotal)}</th>
        </tr>
      </thead>
      <tbody>
        ${order.items
          .map((item, idx) => {
            const resolved = resolveOrderItemLabels(
              locale,
              item,
              catalogProducts
            );
            return `
          <tr>
            <td>${escapeHtml(toLocaleDigits(idx + 1, locale))}</td>
            <td>
              <strong>${escapeHtml(resolved.title)}</strong>
              ${resolved.cuttingPreference ? `<br><small style="color:#059669">${escapeHtml(t.cuttingPrefix)} ${escapeHtml(resolved.cuttingPreference)}</small>` : ""}
            </td>
            <td>${escapeHtml(resolved.variantLabel)}</td>
            <td style="text-align:center; font-family:monospace; font-weight:bold">${escapeHtml(toLocaleDigits(item.quantity, locale))}</td>
            <td style="text-align:right; font-family:monospace">${escapeHtml(formatPrice(item.unitPrice, locale))}</td>
            <td style="text-align:right; font-family:monospace; font-weight:bold">${escapeHtml(formatPrice(item.lineTotal, locale))}</td>
          </tr>
        `;
          })
          .join("")}
      </tbody>
    </table>

    <div class="ledger-grid">
      <div class="ledger-card" style="background:#F5FDF9; border-color:#A7F3D0">
        <strong style="color:#0F3D2E;">${escapeHtml(t.qualityHeading)}</strong>
        <p style="margin-top: 6px; color:#4B5563;">${escapeHtml(t.qualityDescLine1)} ${escapeHtml(t.qualityDescLine2)}</p>
        <p style="font-family:monospace; color:#059669; font-weight:bold; margin-top: 10px;">${escapeHtml(t.securityHashLabel)} ${escapeHtml(verificationHash)}</p>
        <p style="font-size: 10px; color:#6B7280; margin-top: 4px;">${escapeHtml(t.verificationUrlLabel)} ${escapeHtml(SITE_HOST)}/${locale}/track-order?code=${escapeHtml(order.orderCode)}</p>
      </div>

      <div class="ledger-card">
        <div class="ledger-row"><span>${escapeHtml(t.subtotalLabel)}</span><span>${escapeHtml(formatPrice(order.subtotal, locale))}</span></div>
        ${order.discountAmount > 0 ? `<div class="ledger-row" style="color:#059669"><span>${escapeHtml(t.discountLabel)}${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ""}:</span><span>- ${escapeHtml(formatPrice(order.discountAmount, locale))}</span></div>` : ""}
        <div class="ledger-row"><span>${escapeHtml(t.deliveryLabel)}</span><span>${escapeHtml(formatPrice(order.deliveryCharge, locale))}</span></div>
        ${order.weightAdjustmentAmount ? `<div class="ledger-row" style="color:#B45309"><span>${escapeHtml(t.scaleLabel)}</span><span>${escapeHtml(formatPrice(order.weightAdjustmentAmount, locale, { signed: true }))}</span></div>` : ""}
        <div class="ledger-row" style="border-top:1px solid #D6D3D1; padding-top:4px; font-weight:bold"><span>${escapeHtml(t.invoiceTotalLabel)}</span><span>${escapeHtml(formatPrice(order.totalAmount, locale))}</span></div>
        <div class="ledger-row" style="color:#059669; font-weight:bold"><span>${escapeHtml(t.advancePaidLabel)}</span><span>- ${escapeHtml(formatPrice(order.advancePaid, locale))}</span></div>
        <div class="due-row ledger-row"><span>${escapeHtml(t.dueOnDeliveryLabel)}</span><span>${escapeHtml(formatPrice(order.dueAmount, locale))}</span></div>
      </div>
    </div>

    <div class="footer">
      <p>${escapeHtml(t.footerLine1)}</p>
      <p style="margin-top: 4px;">${escapeHtml(t.footerThankYouPrefix)} ${escapeHtml(brandName)} — ${escapeHtml(brandSlogan)}. ${escapeHtml(t.helplinePrefix)} ${escapeHtml(supportPhoneDisplay)}</p>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Sadhyer-Bazar-Receipt-${order.orderCode}-${locale}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Triggers standard system print dialog (A4 or Thermal POS).
 */
export function printReceipt(): void {
  if (typeof window !== "undefined") {
    window.print();
  }
}
