# Security rotation & go-live checklist (Phase 0)

Do these **before** the first real payment. Tick each box.

## A. Treat these as compromised and replace
- [ ] **Admin passkeys** (`2026` and `SadyerBazar@2026!`) and the salt `sadyer_bazar_sec_salt_2026_9x8k`
  were shipped in the public JS bundle and in `hardened_security_rls.sql`. They are retired by the
  migration (the hash-based admin RPCs are dropped). Never reuse these strings anywhere.
- [ ] **Supabase service-role key** — rotate it in *Project Settings → API* if it was ever pasted into chat,
  a ticket, a screenshot, a `.env` committed to git, or a build log. Then store the new key only as a
  Cloudflare Worker **secret** (`npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY`).
- [ ] **bKash / Nagad credentials** — if they were ever shared in plain text, ask the gateway to reset them.
- [ ] **Git history** — the old SQL files with the admin hashes are in history. Rotating (above) is what
  matters; rewriting history is optional.

## B. Supabase dashboard settings
- [ ] *Authentication → Providers → Email*: verify email+password sign-ins are permitted only for authorized admins and edge-provisioned Verified Source accounts (disable anonymous/public client self-signup if desired; `/api/source/register` uses `service_role` Admin API with Turnstile).
- [ ] *Authentication → Policies*: minimum password length 12; enable leaked-password protection if available.
- [ ] *Authentication → URL configuration*: Site URL = `https://sadhyerbazar.com` only.
- [ ] *Database → Backups*: confirm daily backups (or PITR) are on.
- [ ] Apply ordered migrations in `supabase/migrations/` (through `20261216120022_17f_production_readiness_hardening.sql`), then run `supabase/verify/post_migration_checks.sql` and confirm 100% PASS.

## C. Cloudflare Workers + Static Assets
- [ ] Project is deployed via **Cloudflare Workers + Static Assets** (`npm run build` followed by `npx wrangler deploy`, configured in `wrangler.toml`).
- [ ] Required runtime secrets set via `npx wrangler secret put <NAME>` (or Cloudflare Dashboard → Workers & Pages → `sadhyer-bazar` → Settings → Variables and Secrets → *Secret*):
  - **Mandatory for Go-Live:** `SUPABASE_SERVICE_ROLE_KEY`, `IP_HASH_SALT` (≥ 32 random chars), `TURNSTILE_SECRET_KEY`.
  - **Optional Payment Gateways (when enabled):** `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD`, `NAGAD_MERCHANT_ID`, `NAGAD_PUBLIC_KEY`, `NAGAD_PRIVATE_KEY`.
  - **Optional Courier / Payout Integrations:** `STEADFAST_API_KEY`, `STEADFAST_SECRET_KEY`, `PATHAO_ACCESS_TOKEN`, `PATHAO_STORE_ID`, `REDX_API_TOKEN`, `BKASH_DISBURSEMENT_API_KEY`, `NAGAD_DISBURSEMENT_API_KEY`.
- [ ] **No secret has a `NEXT_PUBLIC_` prefix.** Only these build-time vars are public: `NEXT_PUBLIC_SITE_URL`,
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
- [ ] Production has `APP_ENV=production` and `PAYMENT_MODE=live` (set in `wrangler.toml`; `TURNSTILE_BYPASS` is permanently refused in production).
  Sandbox credentials must only exist in **Preview/Staging**.
- [ ] Cloudflare WAF: enable *Bot Fight Mode*; add a rate-limiting rule for `/api/*` (defense in depth on top of Postgres fixed-window rate limits).
- [ ] Custom domain forces HTTPS; HSTS, CSP, and `X-Frame-Options: DENY` are injected centrally by `functions/worker.ts` + `public/_headers`.

## D. Gateways
- [ ] bKash merchant: whitelist the production callback host `https://sadhyerbazar.com/api/payment/bkash/callback`.
- [ ] Nagad merchant: register the production callback host and upload/confirm the merchant public key.
- [ ] Run one sandbox end-to-end in **Preview** for each gateway before switching credentials to live.
