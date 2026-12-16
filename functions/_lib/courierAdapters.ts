/**
 * Delivery Partner Consignment Adapters (Steadfast / Pathao / RedX / Manual)
 *
 * Security & Resilience:
 *  - Partner API secrets live strictly in Cloudflare Worker env secrets (`ctx.env`).
 *  - When live credentials are configured, submits real consignments over HTTPS with
 *    a bounded timeout.
 *  - When credentials are not yet configured (or provider === "manual"), falls back
 *    cleanly to a CSPRNG-backed manual_ready consignment reference so operations work
 *    immediately without blocking fulfillment.
 */
import type { Env } from "./env";

export type CourierProvider = "steadfast" | "pathao" | "redx" | "manual";

export interface CourierOrderInput {
  orderId: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerDistrict: string;
  codAmount: number;
  note?: string;
}

export interface CourierDispatchResult {
  provider: CourierProvider;
  mode: "live" | "manual_ready";
  consignmentId: string;
  trackingCode: string;
  status: "created" | "in_transit" | "failed";
  rawResponse: Record<string, unknown>;
}

export interface CourierProviderCapabilities {
  steadfast: "live" | "manual_ready";
  pathao: "live" | "manual_ready";
  redx: "live" | "manual_ready";
  manual: "ready";
}

function hasSecret(val: string | undefined): boolean {
  const s = (val ?? "").trim();
  return s.length >= 6 && !/your-|placeholder|changeme/i.test(s);
}

function parsePositiveInt(val: string | undefined): number | null {
  const raw = (val ?? "").trim();
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function getCourierProviderCapabilities(env: Env): CourierProviderCapabilities {
  return {
    steadfast:
      hasSecret(env.STEADFAST_API_KEY) && hasSecret(env.STEADFAST_SECRET_KEY)
        ? "live"
        : "manual_ready",
    pathao:
      hasSecret(env.PATHAO_ACCESS_TOKEN) && parsePositiveInt(env.PATHAO_STORE_ID) !== null
        ? "live"
        : "manual_ready",
    redx: hasSecret(env.REDX_API_TOKEN) ? "live" : "manual_ready",
    manual: "ready",
  };
}

function randomShortToken(): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export async function dispatchCourierConsignment(
  env: Env,
  order: CourierOrderInput,
  provider: CourierProvider,
  manualTrackingCode?: string
): Promise<CourierDispatchResult> {
  const cleanManual = (manualTrackingCode ?? "").trim().slice(0, 100);
  const caps = getCourierProviderCapabilities(env);

  if (provider === "steadfast" && caps.steadfast === "live") {
    try {
      const res = await fetch("https://portal.packzy.com/api/v1/create_order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Api-Key": env.STEADFAST_API_KEY!.trim(),
          "Secret-Key": env.STEADFAST_SECRET_KEY!.trim(),
        },
        body: JSON.stringify({
          invoice: order.orderCode,
          recipient_name: order.customerName,
          recipient_phone: order.customerPhone,
          recipient_address: `${order.customerAddress}, ${order.customerDistrict}`,
          cod_amount: Math.max(0, Math.round(order.codAmount)),
          note: order.note || "Sadhyer Bazar perishable rural foods",
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const cons = (body.consignment ?? {}) as Record<string, unknown>;
      if (res.ok && cons.consignment_id) {
        return {
          provider: "steadfast",
          mode: "live",
          consignmentId: String(cons.consignment_id),
          trackingCode: String(cons.tracking_code ?? cons.consignment_id),
          status: "created",
          rawResponse: { mode: "live", status: body.status ?? 200, consignment_id: cons.consignment_id },
        };
      }
      return {
        provider: "steadfast",
        mode: "live",
        consignmentId: "",
        trackingCode: cleanManual || `SF-${randomShortToken()}`,
        status: "failed",
        rawResponse: { mode: "live", httpStatus: res.status, message: String(body.message ?? "Steadfast error") },
      };
    } catch (err) {
      console.error("[courier/steadfast] network error:", err instanceof Error ? err.message : err);
      return {
        provider: "steadfast",
        mode: "live",
        consignmentId: "",
        trackingCode: cleanManual || `SF-${randomShortToken()}`,
        status: "failed",
        rawResponse: { mode: "live", error: "Courier API timeout or network failure" },
      };
    }
  }

  if (provider === "pathao" && caps.pathao === "live") {
    const storeId = parsePositiveInt(env.PATHAO_STORE_ID)!;
    try {
      const res = await fetch("https://api-hermes.pathao.com/aladdin/api/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.PATHAO_ACCESS_TOKEN!.trim()}`,
        },
        body: JSON.stringify({
          store_id: storeId,
          merchant_order_id: order.orderCode,
          recipient_name: order.customerName,
          recipient_phone: order.customerPhone,
          recipient_address: `${order.customerAddress}, ${order.customerDistrict}`,
          delivery_type: 48,
          item_type: 2,
          item_quantity: 1,
          item_weight: 1,
          amount_to_collect: Math.max(0, Math.round(order.codAmount)),
          special_instruction: order.note || "Sadhyer Bazar order",
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const data = (body.data ?? {}) as Record<string, unknown>;
      if (res.ok && data.consignment_id) {
        return {
          provider: "pathao",
          mode: "live",
          consignmentId: String(data.consignment_id),
          trackingCode: String(data.consignment_id),
          status: "created",
          rawResponse: { mode: "live", consignment_id: data.consignment_id },
        };
      }
      return {
        provider: "pathao",
        mode: "live",
        consignmentId: "",
        trackingCode: cleanManual || `PT-${randomShortToken()}`,
        status: "failed",
        rawResponse: { mode: "live", httpStatus: res.status, message: String(body.message ?? "Pathao error") },
      };
    } catch (err) {
      console.error("[courier/pathao] network error:", err instanceof Error ? err.message : err);
      return {
        provider: "pathao",
        mode: "live",
        consignmentId: "",
        trackingCode: cleanManual || `PT-${randomShortToken()}`,
        status: "failed",
        rawResponse: { mode: "live", error: "Courier API timeout or network failure" },
      };
    }
  }

  if (provider === "redx" && caps.redx === "live") {
    try {
      const res = await fetch("https://openapi.redx.com.bd/v1.0.0-beta/parcel", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "API-ACCESS-TOKEN": `Bearer ${env.REDX_API_TOKEN!.trim()}`,
        },
        body: JSON.stringify({
          customer_name: order.customerName,
          customer_phone: order.customerPhone,
          delivery_area: order.customerDistrict,
          customer_address: order.customerAddress,
          merchant_invoice_id: order.orderCode,
          cash_collection_amount: Math.max(0, Math.round(order.codAmount)),
          parcel_weight: 1000,
          instruction: order.note || "Sadhyer Bazar rural food parcel",
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (res.ok && body.tracking_id) {
        return {
          provider: "redx",
          mode: "live",
          consignmentId: String(body.tracking_id),
          trackingCode: String(body.tracking_id),
          status: "created",
          rawResponse: { mode: "live", tracking_id: body.tracking_id },
        };
      }
      return {
        provider: "redx",
        mode: "live",
        consignmentId: "",
        trackingCode: cleanManual || `RX-${randomShortToken()}`,
        status: "failed",
        rawResponse: { mode: "live", httpStatus: res.status, message: String(body.message ?? "RedX error") },
      };
    } catch (err) {
      console.error("[courier/redx] network error:", err instanceof Error ? err.message : err);
      return {
        provider: "redx",
        mode: "live",
        consignmentId: "",
        trackingCode: cleanManual || `RX-${randomShortToken()}`,
        status: "failed",
        rawResponse: { mode: "live", error: "Courier API timeout or network failure" },
      };
    }
  }

  // Manual / ready mode (no live API credentials configured yet)
  const prefix =
    provider === "steadfast" ? "SF" : provider === "pathao" ? "PT" : provider === "redx" ? "RX" : "MN";
  const token = randomShortToken();
  const tracking = cleanManual || `${prefix}-${order.orderCode.slice(-6)}-${token}`;
  return {
    provider,
    mode: "manual_ready",
    consignmentId: `${prefix}M-${token}`,
    trackingCode: tracking,
    status: "created",
    rawResponse: {
      mode: "manual_ready",
      provider,
      note: "Recorded in manual-ready mode. Add provider API secret in Cloudflare Workers to dispatch live.",
    },
  };
}
