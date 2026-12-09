/**
 * Automated Source Payout Disbursement Readiness Adapter (bKash B2C / Nagad / Manual)
 *
 * Keeps manual verified TrxID ledger as the guaranteed primary flow while reporting
 * live B2C disbursement readiness cleanly when credentials are added to Worker env.
 */
import type { Env } from "./env";

export interface PayoutAutomationCapabilities {
  bkashB2c: "live" | "manual_mode";
  nagadDisburse: "live" | "manual_mode";
  manualLedger: "active";
}

function hasSecret(val: string | undefined): boolean {
  const s = (val ?? "").trim();
  return s.length >= 6 && !/your-|placeholder|changeme/i.test(s);
}

export function getPayoutAutomationCapabilities(env: Env): PayoutAutomationCapabilities {
  return {
    bkashB2c: hasSecret(env.BKASH_B2C_APP_KEY) ? "live" : "manual_mode",
    nagadDisburse: hasSecret(env.NAGAD_DISBURSE_MERCHANT_ID) ? "live" : "manual_mode",
    manualLedger: "active",
  };
}
