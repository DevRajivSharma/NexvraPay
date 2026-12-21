<p align="left">
  <img src="packages/ui/src/assets/nexvrapay-symbol.png" alt="NexvraPay Symbol" height="48" />
  &nbsp;&nbsp;
  <img src="packages/ui/src/assets/nexvrapay-wordmark-light.png" alt="NexvraPay" height="34" />
</p>

# NexvraPay

> **Non-Custodial UPI Payment Initiation, Evidence-Based Verification, and Merchant Management Platform**

NexvraPay enables merchants to accept direct-to-bank UPI payments using dynamic or fixed-amount NPCI UPI QR codes and payment links, while verifying payment receipt through an independent **dual-source evidence matching engine** (combining automated bank credit-alert email parsing and Android Companion in-device push notification capture).

---

## Important Disclosures & Architectural Boundaries

NexvraPay is a **non-custodial** software platform:
- **Direct-to-Merchant Settlement**: Funds move directly from the customer's UPI app (GPay, PhonePe, Paytm, BHIM, etc.) to the merchant's configured UPI ID (VPA) over standard NPCI UPI rails.
- **Zero Fund Custody**: NexvraPay does **not** hold customer or merchant money, maintain digital wallets, process credit/debit cards, provide netbanking gateways, or perform fund transfers/settlement.
- **No Direct Bank APIs**: NexvraPay does **not** connect to direct bank core APIs or scrape online banking portals.
- **Evidence-Based Status**: A payment status of `SUCCESS` signifies that NexvraPay's **dual-source evidence policy** (both Email and Android Companion credit alerts) matched the same underlying bank transaction (UTR) and payment request. It does **not** constitute a direct bank-authoritative confirmation from RBI or NPCI.

---

## Problem Statement

Small businesses, SaaS products, and independent merchants in India often want to accept UPI payments directly into their own bank accounts without paying payment aggregator fees or waiting for T+1/T+2 settlements. However, raw UPI QR codes lack automated payment confirmation, webhook notifications, order reconciliation, and protection against spoofed payment screenshots. NexvraPay solves this by combining standard NPCI UPI QR initiation with automated, tamper-resistant dual-channel credit-alert verification.

---

## Main Features

- **Dynamic & Fixed-Amount UPI QR Generation**: NPCI UPI URI Specification 1.6 compliant intent links and QR codes with amount locking (`mode=04`).
- **Dual-Source Evidence Verification**: Independent ingestion from Email (`gmail.readonly` OAuth) and Android Companion (`NotificationListenerService`).
- **Hosted Checkout & Payment Links**: Customer-facing checkout sessions (`https://checkout.nexvrapay.online`) and reusable/single-use payment links.
- **Merchant Dashboard**: Portal (`https://app.nexvrapay.online`) for UPI VPA management, payment tracking, device pairing, bank templates, and API keys.
- **Admin Console**: Platform administration (`https://admin.nexvrapay.online`) for merchant approvals, suspension controls, and system health.
- **Developer Portal & Node.js SDK**: Interactive API explorer, OpenAPI specifications, and the `nexvrapay` Node.js package.
- **Durable Webhooks**: HMAC-SHA256 signed webhook deliveries with transactional outbox and exponential backoff retries.

---

## System Architecture

```mermaid
flowchart TD
    Customer["Customer UPI App (GPay / PhonePe / Paytm)"] -->|1. Scans QR & Pays Directly| MerchantBank["Merchant Bank Account (UPI VPA)"]
    Customer -->|2. Views QR| Checkout["Hosted Checkout (checkout.nexvrapay.online)"]
    MerchantBank -->|3A. Bank Credit Email| Gmail["Gmail / Outlook Inbox"]
    MerchantBank -->|3B. Bank / UPI Push Alert| Android["Android Companion App (NotificationListenerService)"]
    Gmail -->|OAuth Sync| API["NexvraPay Express API (api.nexvrapay.online)"]
    Android -->|Encrypted Offline Queue + HTTPS Sync| API
    API -->|ACID Transactions & Outbox| MongoDB["MongoDB Atlas"]
    API -->|In-process background worker| Jobs["Scheduled sweeps and webhook retries"]
    API -->|HMAC-SHA256 Webhooks| MerchantServer["Merchant Backend"]
    Merchant["Merchant"] -->|Manage & Pair| Dashboard["Merchant Dashboard (app.nexvrapay.online)"]
```

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Monorepo** | npm workspaces (Node.js 22+, npm 10+) |
| **Backend API** | Node.js 22+, Express.js, TypeScript (strict), Mongoose 8+, Zod, Helmet, JWT |
| **Frontends** | React 18+, Vite, TypeScript, Tailwind CSS |
| **Mobile Companion** | React Native, Expo 52+, TypeScript, Android Kotlin (`NotificationListenerService`, Room SQLite, WorkManager) |
| **Database** | MongoDB Atlas (replica set for multi-document ACID transactions & transactional outbox) |
| **Hosting & CI** | Vercel (frontends), Render (Express API and scheduler), GitHub Actions (CI) |

---

## Monorepo Structure

```text
NexvraPay/
  apps/
    api/                  # Express.js Modular Monolith (Clean Architecture)
    public-website/       # Marketing site, legal pages & APK download (nexvrapay.online)
    merchant-dashboard/   # Merchant console (app.nexvrapay.online)
    hosted-checkout/      # Customer UPI checkout (checkout.nexvrapay.online)
    admin-dashboard/      # System admin console (admin.nexvrapay.online)
    developer-portal/     # API docs & explorer (docs.nexvrapay.online)
    mobile-companion/     # Android / iOS companion app (com.rgsledger.companion)
  packages/
    shared-types/         # @nexvrapay/shared-types
    api-contracts/        # @nexvrapay/api-contracts
    validation/           # @nexvrapay/validation
    ui/                   # @nexvrapay/ui
    upi-adapter/          # @nexvrapay/upi-adapter
    sdk/                  # nexvrapay
  infrastructure/
    scheduler/            # Legacy scheduler source
    docker/               # Production Dockerfiles
    deployment/           # Render & deployment manifests
    scripts/              # DB & environment verification utilities
  docs/                   # Technical architecture & migration guides
```

---

## Local Development Setup

### Prerequisites
- **Node.js**: 22+ (`>=20.0.0` supported)
- **npm**: 10+
- **MongoDB**: Local replica set or MongoDB Atlas URI

### Installation & Verification
```bash
# 1. Install dependencies
npm ci

# 2. Configure environment variables
cp .env.example .env
# Edit .env with your MONGODB_URI, JWT secrets, ENCRYPTION_KEY_HEX, and Google OAuth credentials

# 3. Typecheck all workspaces
npm run typecheck

# 4. Run automated test suite
npm test

# 5. Build all workspaces
npm run build
```

### Running Services Locally
```bash
npm --workspace=@nexvrapay/api run dev                 # API (http://localhost:4000)
npm --workspace=@nexvrapay/public-website run dev      # Public Website (http://localhost:3000)
npm --workspace=@nexvrapay/merchant-dashboard run dev  # Merchant Dashboard (http://localhost:3001)
npm --workspace=@nexvrapay/hosted-checkout run dev     # Hosted Checkout (http://localhost:3002)
npm --workspace=@nexvrapay/admin-dashboard run dev     # Admin Dashboard (http://localhost:3003)
npm --workspace=@nexvrapay/developer-portal run dev    # Developer Portal (http://localhost:3004)
```

---

## Environment Variable & MongoDB Configuration

All environment variables are validated at API startup via Zod (`packages/validation/src/index.ts`). See [`.env.example`](.env.example) and [`ENVIRONMENT_MIGRATION.md`](ENVIRONMENT_MIGRATION.md) for the complete variable reference.

- **MongoDB**: Multi-document ACID transactions are used for payment matching and transactional outbox writes (`outbox_events`). Production deployments must **not** rename existing databases or collections (e.g., `rgs_ledger`).

---

## Payment Lifecycle & Dual-Source Verification Methodology

1. **Statuses**: `PENDING` → `PARTIAL_SUCCESS` → `SUCCESS` (or `REVIEW_REQUIRED`, `EXPIRED`, `RECONCILIATION_REQUIRED`).
2. **Dual-Source Requirement**: Both an authorized **Email** bank credit alert and an **Android Companion** push notification must match the same payment request and bank transaction (UTR) to reach `SUCCESS`.
3. **No Promotion on Timeout**: Expiry never promotes `PARTIAL_SUCCESS` to `SUCCESS`.
4. **One Transaction = One Payment**: A single UTR can never satisfy multiple payment requests.
5. **Email Channel Identity**: Gmail and Outlook belong to the same email channel; receiving both does not replace the Android Companion requirement.
6. **Deduplication**: Duplicate UTRs or raw payload hashes are marked `DUPLICATE`.

---

## Gmail, Outlook & Android Companion Setup

- **Gmail Integration**: Uses Google OAuth 2.0 with `https://www.googleapis.com/auth/gmail.readonly` and `userinfo.email` scopes. Callback URI: `https://api.nexvrapay.online/v1/integrations/gmail/callback`. OAuth tokens are encrypted at rest with AES-256-GCM.
- **Outlook Integration**: Email evidence channel architecture supports Outlook credit-alert parsing alongside Gmail.
- **Android Companion**: Native Kotlin `NotificationListenerService` (`com.rgsledger.companion`, preserved for in-place APK upgrades) captures bank/UPI credit notifications, stores them in local Room SQLite, and syncs with exponential backoff to `https://api.nexvrapay.online`.

---

## Merchant API & Webhook Integration

- **Authentication**: Dual headers `X-API-Key` (`rgs_live_...` / `rgs_test_...`) and `X-API-Secret` (`rgs_sec_live_...` / `rgs_sec_test_...`).
- **SDK**: Use `nexvrapay` (`NexvraPay`).
- **Webhooks**: Verify `X-NexvraPay-Signature` / webhook HMAC-SHA256 signatures using `NexvraPayClient.verifyWebhookSignature(rawBody, signatureHeader, secret)`.

---

## Security Architecture

- `helmet` security headers and per-IP/tenant rate limiting.
- Explicit `ALLOWED_CORS_ORIGINS` allowlist (no wildcard `*` in production).
- `HttpOnly`, `Secure` (in production), `SameSite=Strict` refresh token cookies scoped strictly to the API origin.
- AES-256-GCM encryption at rest for OAuth tokens and SHA-256 hashing for API secrets (`crypto.timingSafeEqual`).
- Strict `merchantId` tenant isolation on all queries.
- Redacted JSON structured logging.

---

## Known Limitations

- **iOS Sandbox Limitation**: Apple iOS prohibits third-party apps from reading notifications from other apps. The iOS companion build is limited to merchant dashboard viewing and device status reporting; Android is required for push notification evidence capture.
- **Non-Custodial**: NexvraPay cannot initiate refunds, chargebacks, or settlements.

---

## Deployment

- **Frontends**: Vercel (custom domains `nexvrapay.online`, `app.nexvrapay.online`, `admin.nexvrapay.online`, `checkout.nexvrapay.online`, `docs.nexvrapay.online`).
- **Backend API**: Render (`infrastructure/deployment/render.yaml`).
- **Scheduler**: The Render API process runs scheduled sweeps and webhook retries. See [deployment and hosted Sandbox checks](docs/DEPLOYMENT_ARCHITECTURE.md).
- See [`DOMAIN_MIGRATION.md`](DOMAIN_MIGRATION.md) and [`ENVIRONMENT_MIGRATION.md`](ENVIRONMENT_MIGRATION.md) for the full production cutover and rollback checklist.

---

## Contributing, License & Developer Information

- **Contributing**: Fork `https://github.com/DevRajivSharma/NexvraPay`, branch from `Master`, ensure `npm run typecheck`, `npm test`, and `npm run build` pass, and open a Pull Request.
- **License**: `UNLICENSED` (Private / Proprietary — see `package.json`).
- **Developer**: Rajiv Sharma — [GitHub](https://github.com/DevRajivSharma/NexvraPay)
