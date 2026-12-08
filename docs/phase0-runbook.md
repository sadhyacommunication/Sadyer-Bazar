# Sadhyer Bazar — Phase 0 Human-Only Pre-flight Runbook

**Who runs this:** Project Owner / Developer with dashboard access to Supabase, Google Cloud Console, and Cloudflare.  
**When to run:** Complete **all 5 steps in order** before merging `phase0/preflight` or applying Migration `17a` to Staging or Production.  
**Security Rule:** Never paste real passwords, `SUPABASE_SERVICE_ROLE_KEY`, or database connection strings into git commits, tickets, or chat logs.

---

## Step 1 — Verify PITR (Point-in-Time Recovery) on Production Supabase

1. Open the Production Supabase Dashboard for project `uqyjtlndgnvfqjcdwbop`:  
   `https://supabase.com/dashboard/project/uqyjtlndgnvfqjcdwbop/database/backups/pitr`
2. Record the current plan & backup status:
   - **If Pro plan with PITR add-on enabled:** Confirm PITR shows **Active** and note the earliest recovery point timestamp.
   - **If Free plan or PITR is NOT enabled:** Confirm **Daily Scheduled Backups** status AND treat **Step 2 (verified manual `pg_dump`)** as a **hard mandatory gate** immediately before *every* production migration (`17a`, `17b`, `17c`, `17d`).
3. While in the Production SQL Editor (`https://supabase.com/dashboard/project/uqyjtlndgnvfqjcdwbop/sql/new`), run this **read-only** S1 ACL check (verifies whether Migration `14`'s 5 `admin_section_*` RPCs are already revoked from `anon`/`authenticated` on live Production):
   ```sql
   SELECT
     p.oid::regprocedure::text AS function_signature,
     p.prosecdef               AS security_definer,
     has_function_privilege('anon', p.oid, 'EXECUTE')          AS anon_can_exec,
     has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_can_exec
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND (
       has_function_privilege('anon', p.oid, 'EXECUTE')
       OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
     )
   ORDER BY 1;
   ```
   - **Expected rows ONLY:** `is_admin()`, `sb_hero_valid_image(text)`, `sb_hero_valid_link(text)`.
   - **If ANY `admin_section_*` function appears with `auth_can_exec = true` or `anon_can_exec = true`:** immediately notify engineering and revoke before exposing any non-admin `authenticated` accounts!

---

## Step 2 — Take a Manual Logical `pg_dump` Backup & Test-Restore It

> Never trust an untested backup. Prove the dump restores cleanly into a disposable local/temporary PostgreSQL database.

### 2A. Capture Encrypted Off-Box Backup (PowerShell)
1. Get the **Session Pooler** or **Direct Connection** URI for Production (`uqyjtlndgnvfqjcdwbop`) from:  
   `Supabase Dashboard → Project Settings → Database → Connection string (URI)`.
2. Store the URI in a shell variable (never commit it) and take a custom-format dump (`-Fc`) of `public` + `auth` metadata/schema:
   ```powershell
   # Set only in your current local terminal session (never save in repo)
   $env:PROD_DB_URL = "postgresql://postgres:<DB_PASSWORD>@db.uqyjtlndgnvfqjcdwbop.supabase.co:5432/postgres?sslmode=require"
   $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
   $backupDir = "$HOME\sadhyer-bazar-backups"
   New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

   # Dump public schema + data (custom compressed format, non-destructive read-only)
   pg_dump "$env:PROD_DB_URL" --schema=public --format=custom --no-owner --no-privileges --file="$backupDir\sb-prod-public-$stamp.dump"

   # Dump schema-only SQL for quick diff inspection
   pg_dump "$env:PROD_DB_URL" --schema=public --schema-only --no-owner --file="$backupDir\sb-prod-schema-$stamp.sql"

   # Verify archive integrity (lists contents without modifying anything)
   pg_restore --list "$backupDir\sb-prod-public-$stamp.dump" | Select-Object -First 30
   ```
   *(If `pg_dump` is not installed locally, install PostgreSQL 15/16 client tools or run via `docker run --rm -v "${backupDir}:/backups" postgres:16 pg_dump ...`.)*

### 2B. Test-Restore into a Disposable Local PostgreSQL Container
```powershell
# Spin up a temporary local Postgres 16 container
docker run --name sb-restore-test -e POSTGRES_PASSWORD=testpass -p 55432:5432 -d postgres:16
Start-Sleep -Seconds 5

# Create minimal auth.users stub so FKs from public.admins resolve cleanly
docker exec -i sb-restore-test psql -U postgres -c "CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);"

# Restore the dump into the disposable container
docker cp "$backupDir\sb-prod-public-$stamp.dump" sb-restore-test:/tmp/backup.dump
docker exec -i sb-restore-test pg_restore -U postgres -d postgres --no-owner --no-privileges /tmp/backup.dump

# Sanity-check restored row counts (compare against Production table counts)
docker exec -i sb-restore-test psql -U postgres -c "
  SELECT 'products' AS tbl, count(*) FROM public.products
  UNION ALL SELECT 'product_variants', count(*) FROM public.product_variants
  UNION ALL SELECT 'categories', count(*) FROM public.categories
  UNION ALL SELECT 'orders', count(*) FROM public.orders
  UNION ALL SELECT 'admins', count(*) FROM public.admins;
"

# Tear down the disposable test container once counts match
docker rm -f sb-restore-test
Remove-Item Env:PROD_DB_URL
```
3. Store `$backupDir\sb-prod-public-$stamp.dump` in encrypted off-box storage (e.g., encrypted cloud drive or password-protected 7z/age archive).

---

## Step 3 — Create the Dedicated Supabase Staging Project & Apply Migrations `01`–`16`

1. Open [Supabase Dashboard](https://supabase.com/dashboard) → **New Project**:
   - **Name:** `sadhyerbazar-staging`
   - **Region:** Same region as Production (`ap-southeast-1` / Singapore recommended for Bangladesh latency)
   - **Database Password:** Generate a strong unique password (different from Production) and store in your password manager.
   - Note the new `<STAGING_REF>` (`https://<STAGING_REF>.supabase.co`).
2. Apply `supabase/schema.sql` and Migrations `01`–`16` **in exact numerical order** to Staging (using the Staging DB connection URI, NEVER Production!):
   ```powershell
   # Set ONLY the STAGING project's URI (verify the ref is NOT uqyjtlndgnvfqjcdwbop!)
   $env:STAGING_DB_URL = "postgresql://postgres:<STAGING_DB_PASSWORD>@db.<STAGING_REF>.supabase.co:5432/postgres?sslmode=require"

   # Safety guard: abort if someone accidentally pasted the production project ref
   if ($env:STAGING_DB_URL -match "uqyjtlndgnvfqjcdwbop") { throw "ABORT: Production ref detected!" }

   psql "$env:STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql

   Get-ChildItem "supabase\migrations" -Filter "*.sql" | Sort-Object Name | ForEach-Object {
     Write-Host "Applying $($_.Name)..."
     psql "$env:STAGING_DB_URL" -v ON_ERROR_STOP=1 -f $_.FullName
     if ($LASTEXITCODE -ne 0) { throw "Failed on $($_.Name)" }
   }

   # Run the shipped 74-check security verification script on Staging
   psql "$env:STAGING_DB_URL" -v ON_ERROR_STOP=1 -f supabase/verify/post_migration_checks.sql

   Remove-Item Env:STAGING_DB_URL
   ```
3. Confirm every check in `post_migration_checks.sql` reports **`PASS`** (`0 FAIL`).
4. Create your Staging test Owner Admin user in **Staging Dashboard → Authentication → Users**, then register them in `public.admins`:
   ```sql
   INSERT INTO public.admins (user_id, email, role)
   SELECT id, email, 'owner' FROM auth.users WHERE email = '<your-staging-admin-email>'
   ON CONFLICT (user_id) DO NOTHING;
   ```
5. In Cloudflare DNS for `sadhyerbazar.com`, reserve/connect the exact staging custom domain **`https://staging.sadhyerbazar.com`** (pointing to the Staging Cloudflare Worker / Pages preview deployment, with separate Staging secrets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `IP_HASH_SALT`, `APP_ENV=staging`, `PAYMENT_MODE=sandbox`).

---

## Step 4 — Create the Staging Google OAuth 2.0 Web Client (Exact Redirect URLs — Zero Wildcards!)

> **Security Rule (S5):**
> - **NEVER** add `https://*.workers.dev/**` or `https://*.pages.dev/**` anywhere.
> - **NEVER** add `http://localhost:3000/**` to the **Production** Supabase project (`uqyjtlndgnvfqjcdwbop`).
> - Complete **Step 5 (`support@sadhyerbazar.com`)** before publishing the Google OAuth consent screen.

### 4A. Google Cloud Console (Staging Web Client)
1. Open [Google Cloud Console](https://console.cloud.google.com/) → Project **`Sadhyer Bazar`** → **APIs & Services → Credentials → + Create Credentials → OAuth client ID**.
2. Application type: **Web application** | Name: **`Sadhyer Bazar Staging Auth`**.
3. **Authorized JavaScript origins** (exact origins ONLY):
   - `https://staging.sadhyerbazar.com`
   - `http://localhost:3000`
4. **Authorized redirect URIs** (exact URIs ONLY — replace `<STAGING_REF>`):
   - `https://<STAGING_REF>.supabase.co/auth/v1/callback`
   - *(Optional, only if running local `supabase start` CLI)*: `http://127.0.0.1:54321/auth/v1/callback`
5. Click **Create** and copy the Staging **Client ID** and **Client Secret** into your password manager.

### 4B. Staging Supabase Auth Configuration
1. Open **Staging Supabase Dashboard** (`https://supabase.com/dashboard/project/<STAGING_REF>/auth/providers`):
   - Enable **Google** provider and paste the **Staging** Client ID & Client Secret.
2. Open **Staging Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** `https://staging.sadhyerbazar.com`
   - **Additional Redirect URLs** (add these **exact** 12 URLs — zero wildcards!):
     - `https://staging.sadhyerbazar.com/en/login`
     - `https://staging.sadhyerbazar.com/bn/login`
     - `https://staging.sadhyerbazar.com/en/source`
     - `https://staging.sadhyerbazar.com/bn/source`
     - `https://staging.sadhyerbazar.com/en/become-a-source`
     - `https://staging.sadhyerbazar.com/bn/become-a-source`
     - `http://localhost:3000/en/login`
     - `http://localhost:3000/bn/login`
     - `http://localhost:3000/en/source`
     - `http://localhost:3000/bn/source`
     - `http://localhost:3000/en/become-a-source`
     - `http://localhost:3000/bn/become-a-source`
3. *(Production Google OAuth client is configured separately in Gate 1A with ONLY `https://sadhyerbazar.com` origins and the 6 exact `https://sadhyerbazar.com/...` redirect URLs — zero `localhost`.)*

---

## Step 5 — Set Up Cloudflare Email Routing for `support@` and `dmarc@`

> Both `support@sadhyerbazar.com` (Google OAuth Consent Screen support & developer contact) and `dmarc@sadhyerbazar.com` (DMARC aggregate report recipient) MUST be real receiving mailboxes before publishing OAuth consent or DMARC DNS records.

1. Open [Cloudflare Dashboard](https://dash.cloudflare.com/) → Zone **`sadhyerbazar.com`** → **Email → Email Routing**.
2. Click **Enable Email Routing** (Cloudflare automatically adds the required root `MX` and `SPF` DNS records — ensure they stay **DNS only / grey cloud**).
3. Under **Destination addresses**:
   - Add the Owner / Developer's verified receiving inbox (e.g., personal Gmail / business mailbox) and click the verification link sent by Cloudflare.
4. Under **Routing rules → Custom addresses**, create two rules:
   - **`support@sadhyerbazar.com`** → Action: **Send to an email** → Destination: verified owner/support inbox.
   - **`dmarc@sadhyerbazar.com`** → Action: **Send to an email** → Destination: verified developer/ops inbox.
5. **Verify Live Delivery (Required):**
   - From an external email account, send a test email to `support@sadhyerbazar.com` and another test email to `dmarc@sadhyerbazar.com`.
   - Confirm **both** emails arrive in the destination inbox within 2 minutes.
6. *(Later in Gate 1A, once Resend Free Plan SMTP is approved by client)*: Add Resend's DKIM/SPF/MX records strictly on the dedicated sending subdomain **`auth.sadhyerbazar.com`** (**DNS only / grey cloud**) so root `sadhyerbazar.com` Cloudflare Email Routing `MX` records never conflict!

---

## Phase 0 Exit Checklist (Sign-Off Before Merging `phase0/preflight`)

- [ ] Step 1: Production PITR status recorded & read-only RPC ACL query verified (only `is_admin`, `sb_hero_valid_image`, `sb_hero_valid_link` executable by `authenticated`).
- [ ] Step 2: Manual Production `pg_dump` taken, encrypted off-box, and test-restored into disposable Postgres container with matching row counts.
- [ ] Step 3: Dedicated Staging Supabase project created, Migrations `01`–`16` applied cleanly, `post_migration_checks.sql` = `74/74 PASS`, `staging.sadhyerbazar.com` DNS connected.
- [ ] Step 4: Staging Google OAuth Web Client created with exact redirect URLs (zero wildcards) and configured in Staging Supabase Auth.
- [ ] Step 5: Cloudflare Email Routing active for `support@sadhyerbazar.com` and `dmarc@sadhyerbazar.com` with verified inbound test delivery.
- [ ] Code review of branch `phase0/preflight` complete → merge to `main` and deploy Phase 0 column-safe code to Production **before** applying Migration `17a` anywhere.
