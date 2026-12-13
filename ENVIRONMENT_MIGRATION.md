# NexvraPay — Environment Variable Migration Guide

> **Security Notice**: This document lists **only** environment variable names, non-secret URL values, and hosting platforms. **Never commit secrets, API keys, passwords, or OAuth credentials to Git.**

---

## 1. Backend API (Render — `nexvrapay-api`)

| Variable Name | Old Non-Secret Value | New Required Value | Notes / Migration Behavior |
|---|---|---|---|
| `NODE_ENV` | `production` | `production` | Unchanged |
| `PORT` | `10000` | `10000` | Managed by Render (`render.yaml`) |
| `API_BASE_URL` | `https://api.rgsledger.rajivsharma.online` | `https://api.nexvrapay.online` | Primary API origin |
| `MERCHANT_DASHBOARD_URL` | `https://app.rgsledger.rajivsharma.online` | `https://app.nexvrapay.online` | Rejects `localhost` in production |
| `HOSTED_CHECKOUT_URL` | `https://pay.rgsledger.rajivsharma.online` (or `checkout`) | `https://checkout.nexvrapay.online` | Used to generate payment link & checkout URLs |
| `FRONTEND_URL` | `https://app.rgsledger.rajivsharma.online` | `https://app.nexvrapay.online` | Used for Gmail OAuth completion redirect (`/integrations/gmail`) |
| `ALLOWED_CORS_ORIGINS` | `https://rgsledger.rajivsharma.online,https://app.rgsledger.rajivsharma.online,https://admin.rgsledger.rajivsharma.online` | **During migration:** `https://nexvrapay.online,https://app.nexvrapay.online,https://admin.nexvrapay.online,https://checkout.nexvrapay.online,https://docs.nexvrapay.online,https://rgsledger.rajivsharma.online,https://app.rgsledger.rajivsharma.online,https://admin.rgsledger.rajivsharma.online` | Keep old origins during cutover; remove legacy origins after DNS/traffic migration is complete |
| `GOOGLE_OAUTH_REDIRECT_URI` | `https://api.rgsledger.rajivsharma.online/v1/integrations/gmail/callback` | `https://api.nexvrapay.online/v1/integrations/gmail/callback` | Must match Google Cloud Console Authorized Redirect URI |
| `MONGODB_URI` | *(Secret — unchanged)* | *(Secret — unchanged)* | **CRITICAL**: Keep the exact existing database name (`rgs_ledger`) |
| `JWT_ACCESS_SECRET` | *(Secret — unchanged)* | *(Secret — unchanged)* | Preserve existing secret to avoid invalidating active sessions |
| `JWT_REFRESH_SECRET` | *(Secret — unchanged)* | *(Secret — unchanged)* | Preserve existing secret |
| `SESSION_SECRET` | *(Secret — unchanged)* | *(Secret — unchanged)* | Preserve existing secret |
| `ENCRYPTION_KEY_HEX` | *(Secret — unchanged)* | *(Secret — unchanged)* | **CRITICAL**: Preserve to keep encrypted Gmail OAuth tokens decryptable |
| `SCHEDULER_SHARED_SECRET` | *(Secret — unchanged)* | *(Secret — unchanged)* | Preserve to match Cloudflare Worker |
| `ADMIN_BOOTSTRAP_SECRET` | *(Secret — unchanged)* | *(Secret — unchanged)* | Preserve existing secret |
| `GOOGLE_CLIENT_ID` | *(Secret — unchanged)* | *(Secret — unchanged)* | Preserve existing Google OAuth Client |
| `GOOGLE_CLIENT_SECRET` | *(Secret — unchanged)* | *(Secret — unchanged)* | Preserve existing Google OAuth Client |

---

## 2. Frontend Applications (Vercel) — Optional Overrides Only

> **No Vercel `VITE_*` environment variables are required for standard production deployments.** All five frontends share [`packages/ui/src/urls.ts`](packages/ui/src/urls.ts), which automatically defaults to the production `nexvrapay.online` URLs whenever built for production and not running on `localhost` / `127.0.0.1`. Configure `VITE_*` variables in Vercel **only** if you need to override defaults (e.g., for a staging preview).

| Vercel Project | Variable Name | Optional Override Default | Required? |
|---|---|---|---|
| `public-website` (`nexvrapay.online`) | `VITE_WEBSITE_URL` | `https://nexvrapay.online` | Optional |
| `public-website` | `VITE_MERCHANT_DASHBOARD_URL` | `https://app.nexvrapay.online` | Optional |
| `public-website` | `VITE_HOSTED_CHECKOUT_URL` | `https://checkout.nexvrapay.online` | Optional |
| `public-website` | `VITE_ADMIN_DASHBOARD_URL` | `https://admin.nexvrapay.online` | Optional |
| `public-website` | `VITE_DEVELOPER_PORTAL_URL` | `https://docs.nexvrapay.online` | Optional |
| `public-website` | `VITE_API_URL` | `https://api.nexvrapay.online` | Optional |
| `merchant-dashboard` (`app.nexvrapay.online`) | `VITE_API_URL` | `https://api.nexvrapay.online` | Optional |
| `admin-dashboard` (`admin.nexvrapay.online`) | `VITE_API_URL` | `https://api.nexvrapay.online` | Optional |
| `hosted-checkout` (`checkout.nexvrapay.online`) | `VITE_API_URL` | `https://api.nexvrapay.online` | Optional |
| `developer-portal` (`docs.nexvrapay.online`) | `VITE_API_URL` | `https://api.nexvrapay.online` | Optional |

---

## 3. Cloudflare Worker Scheduler (`infrastructure/scheduler`)

| Variable Name | Old Non-Secret Value | New Required Value | Platform |
|---|---|---|---|
| `API_DISPATCH_URL` | `https://api.rgsledger.com/api/v1/background-jobs/dispatch` | `https://api.nexvrapay.online/api/v1/background-jobs/dispatch` | Cloudflare Workers (`wrangler.toml`) |
| `SCHEDULER_SHARED_SECRET` | *(Secret — unchanged)* | *(Secret — unchanged)* | Cloudflare Worker Secret |

---

## 4. Android Companion Build (`apps/mobile-companion`)

| Variable / Property | Old Value | New Value | Notes |
|---|---|---|---|
| `NEXVRAPAY_API_URL` (or `RGS_API_URL`) | `https://api.rgsledger.rajivsharma.online` | `https://api.nexvrapay.online` | Embedded into `BuildConfig.DEFAULT_API_URL` for release builds |
| `RGS_RELEASE_STORE_FILE` | `keystore/release.keystore` | `keystore/release.keystore` | **Unchanged** — preserve existing signing key |
| `RGS_RELEASE_KEY_ALIAS` | `rgsledger` | `rgsledger` | **Unchanged** — preserve existing signing key |
| `RGS_RELEASE_STORE_PASSWORD` | *(Secret)* | *(Secret)* | **Unchanged** |
| `RGS_RELEASE_KEY_PASSWORD` | *(Secret)* | *(Secret)* | **Unchanged** |
