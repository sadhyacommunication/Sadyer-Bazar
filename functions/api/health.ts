/**
 * GET /api/health
 * Mobile-App & Partner Integration Readiness Contract.
 *
 * Security:
 *  - Exposes ZERO secrets, ZERO internal credentials, and ZERO customer/source PII.
 *  - Reports stable API version and high-level capability flags so future React Native /
 *    Flutter apps and courier integrations can negotiate feature support cleanly.
 */
import { getCourierProviderCapabilities } from "../_lib/courierAdapters";
import { json } from "../_lib/http";
import { getPayoutAutomationCapabilities } from "../_lib/payoutAdapters";
import type { PagesContext } from "../_lib/types";

export const onRequestGet = async (ctx: PagesContext): Promise<Response> => {
  return json(
    {
      ok: true,
      service: "sadhyer-bazar",
      apiVersion: "v1",
      capabilities: {
        sourcePortal: true,
        orderTracking: true,
        complaints: true,
        sourceMonthlyStatements: true,
        isolatedSourcePreorders: true,
        regionalHubs: true,
        sourceSelfDelivery: true,
        courierProviders: getCourierProviderCapabilities(ctx.env),
        payoutAutomation: getPayoutAutomationCapabilities(ctx.env),
      },
      timestamp: new Date().toISOString(),
    },
    200
  );
};
