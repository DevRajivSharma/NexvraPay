# NexvraPay — Domain & Production Cutover Guide

This document defines the production-safe domain migration from `rgsledger.rajivsharma.online` to **`nexvrapay.online`**, including DNS, hosting, OAuth, email, SSL, verification, and rollback procedures.

---

## 1. Domain Mapping

| Service | Old Domain | New Domain | Hosting Platform |
|---|---|---|---|
| Public Website & Legal | `https://rgsledger.rajivsharma.online` | `https://nexvrapay.online` | Vercel |
| Merchant Dashboard | `https://app.rgsledger.rajivsharma.online` | `https://app.nexvrapay.online` | Vercel |
| Admin Dashboard | `https://admin.rgsledger.rajivsharma.online` | `https://admin.nexvrapay.online` | Vercel |
| Hosted Checkout | `https://pay.rgsledger.rajivsharma.online` | `https://checkout.nexvrapay.online` | Vercel |
| Developer Portal | `https://docs.rgsledger.rajivsharma.online` | `https://docs.nexvrapay.online` | Vercel |
| Backend API | `https://api.rgsledger.rajivsharma.online` | `https://api.nexvrapay.online` | Render |

---

## 2. Deployment Order (Zero-Downtime Cutover)

1. **Hostinger DNS Configuration**:
   - Add `A` / `ALIAS` record for `@` (`nexvrapay.online`) pointing to Vercel (`76.76.21.21` or Vercel-assigned IP).
   - Add `CNAME` records for `www`, `app`, `admin`, `checkout`, `docs` pointing to `cname.vercel-dns.com`.
   - Add `CNAME` record for `api` pointing to your Render service hostname (`<service>.onrender.com`).
2. **Render Custom Domain & Environment Variables**:
   - Add `api.nexvrapay.online` as a Custom Domain in Render and wait for TLS/SSL certificate issuance.
   - Update `ALLOWED_CORS_ORIGINS` to include **both** new `nexvrapay.online` origins and legacy `rgsledger.rajivsharma.online` origins.
   - Update `API_BASE_URL`, `MERCHANT_DASHBOARD_URL`, `HOSTED_CHECKOUT_URL`, `FRONTEND_URL`, and `GOOGLE_OAUTH_REDIRECT_URI` (see [`ENVIRONMENT_MIGRATION.md`](ENVIRONMENT_MIGRATION.md)).
   - Trigger a Render deploy (using updated `npm run build --workspace=@nexvrapay/api`).
3. **Vercel Custom Domains & Environment Variables**:
   - Attach `nexvrapay.online` (and `www.nexvrapay.online` redirect), `app.nexvrapay.online`, `admin.nexvrapay.online`, `checkout.nexvrapay.online`, and `docs.nexvrapay.online` to their respective Vercel projects.
   - Update `VITE_*` environment variables on each Vercel project and redeploy.
4. **Google Cloud Console (OAuth Branding & Redirect URIs)**:
   - Update OAuth Consent Screen app name to **NexvraPay**, homepage to `https://nexvrapay.online`, privacy policy to `https://nexvrapay.online/privacy`, and terms to `https://nexvrapay.online/terms`.
   - Add Authorized Redirect URI: `https://api.nexvrapay.online/v1/integrations/gmail/callback` (keep legacy `https://api.rgsledger.rajivsharma.online/v1/integrations/gmail/callback` temporarily during cutover).
5. **Microsoft Entra ID (if Outlook OAuth is enabled)**:
   - Add redirect URI `https://api.nexvrapay.online/v1/integrations/outlook/callback` and update app branding to **NexvraPay**.
6. **Zoho Mail Configuration (`nexvrapay.online`)**:
   - Add Zoho Mail `MX`, `SPF` (`v=spf1 include:zoho.in ~all` or `zoho.com`), `DKIM`, and `DMARC` records in Hostinger DNS.
   - Provision `support@nexvrapay.online` and `privacy@nexvrapay.online` mailboxes (or aliases).
7. **Google Search Console**:
   - Add domain property `nexvrapay.online`, verify via DNS TXT record in Hostinger, and submit `https://nexvrapay.online/sitemap.xml`.
8. **Cloudflare Worker Scheduler**:
   - Deploy `infrastructure/scheduler` (`wrangler deploy`) with `API_DISPATCH_URL = "https://api.nexvrapay.online/api/v1/background-jobs/dispatch"`.
9. **Android APK Release**:
   - Build a new release APK using the **existing** `com.rgsledger.companion` `applicationId` and release keystore (`rgsledger` alias) so existing merchants receive an in-place upgrade pointing to `https://api.nexvrapay.online`.

---

## 3. Backwards Compatibility & Old Domain Transition

- **API Key Prefixes**: Existing `rgs_live_*`, `rgs_test_*`, `rgs_sec_live_*`, and `rgs_sec_test_*` keys remain 100% valid.
- **Session Cookies**: The API issues `nexvrapay_refresh_token` (`HttpOnly`, `Secure`, `SameSite=Strict`, host-only on `api.nexvrapay.online`) while still accepting and clearing legacy `rgs_refresh_token` cookies.
- **MongoDB**: Database name (`rgs_ledger`) and all collections/documents remain untouched.
- **Old Domain Redirects**: After verifying `nexvrapay.online` is healthy for 48–72 hours, configure 301/308 redirects on `rgsledger.rajivsharma.online` → `nexvrapay.online` (and `app.`, `admin.`), and eventually remove legacy origins from `ALLOWED_CORS_ORIGINS` and Google OAuth redirect URIs.

---

## 4. Verification Checks

- [ ] `https://nexvrapay.online/privacy` and `https://nexvrapay.online/terms` return HTTP 200 with valid SSL.
- [ ] `https://nexvrapay.online/robots.txt` and `https://nexvrapay.online/sitemap.xml` return HTTP 200.
- [ ] `https://api.nexvrapay.online/health` returns HTTP 200.
- [ ] Merchant login/logout and refresh cookie rotation work on `https://app.nexvrapay.online`.
- [ ] Gmail OAuth connect & callback succeed via `https://api.nexvrapay.online/v1/integrations/gmail/callback`.
- [ ] Hosted checkout (`https://checkout.nexvrapay.online`) renders UPI QR and polls payment status.
- [ ] Cloudflare Worker cron dispatches successfully to `https://api.nexvrapay.online/api/v1/background-jobs/dispatch`.

---

## 5. Rollback Procedure

If any critical issue occurs during cutover:
1. Revert `API_BASE_URL`, `FRONTEND_URL`, `MERCHANT_DASHBOARD_URL`, `HOSTED_CHECKOUT_URL`, and `GOOGLE_OAUTH_REDIRECT_URI` on Render back to `*.rgsledger.rajivsharma.online`.
2. Keep `ALLOWED_CORS_ORIGINS` containing both old and new origins.
3. Revert `wrangler.toml` `API_DISPATCH_URL` if needed and redeploy.
4. No database rollback is required because **no database schemas, names, or records were altered**.
