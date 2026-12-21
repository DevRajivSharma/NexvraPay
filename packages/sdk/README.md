# nexvrapay

Official Nexvra Pay Node.js SDK for UPI payment collection, hosted checkout, payment links, sandbox testing, and signed webhook integration.

> **Beta Notice:** `0.1.0-beta.1` is a pre-release prepared for integration testing. Note that `POST /api/v1/sandbox/simulate` requires the updated Nexvra Pay backend release; `payments.*`, `paymentLinks.*`, and local webhook signature verification work with the existing API routes.
>
> **Non-Custodial Architecture Disclosure:** Nexvra Pay is a non-custodial UPI payment initiation and notification-based evidence-matching platform. Customer funds are transferred directly to the merchant's bank account via UPI. Nexvra Pay does **not** hold, custody, or settle customer funds. Payment `SUCCESS` signifies satisfaction of Nexvra Pay's dual-source evidence-matching policy (Email + Android Companion notification), not independent bank settlement confirmation.

---

## 1. Supported Node.js Versions

- **Node.js 20+ LTS** (uses native `fetch`, `AbortController`, and `node:crypto`).
- Server-side only (Express.js, Next.js server routes, NestJS, Fastify, etc.). **Never** expose `apiSecret` in browsers, React apps, or mobile bundles.

## 2. Installation

```bash
npm install nexvrapay@beta
```

## 3. API Credentials & Environments

Generate API keys in the [Nexvra Pay Merchant Console](https://app.nexvrapay.online):
- **Sandbox (`rgs_test_*`):** Requires no bank account, UPI ID, Gmail, or Android device. Uses non-payable simulation checkout.
- **Production (`rgs_live_*`):** Requires active merchant status, configured bank/UPI VPA, Gmail integration, paired Android device, and approved templates.

The SDK automatically selects `SANDBOX` or `PRODUCTION` based on your `apiKey`.

## 4. Client Initialization

### ES Modules / TypeScript
```ts
import NexvraPay from 'nexvrapay';

const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY!,
  apiSecret: process.env.NEXVRAPAY_API_SECRET!,
  // Optional:
  // baseUrl: 'https://api.nexvrapay.online',
  // timeoutMs: 15000,
  // maxRetries: 2,
});
```

### CommonJS
```js
const NexvraPay = require('nexvrapay');

const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY,
  apiSecret: process.env.NEXVRAPAY_API_SECRET,
});
```

## 5. Payments (Integer Paise)

All monetary amounts use **positive integer paise** (e.g., `49900` = ₹499.00).

```ts
// Create Payment (requires payments:write)
const created = await nexvra.payments.create({
  amountPaise: 49900,
  orderId: 'ORDER_1001',
  idempotencyKey: 'order_1001_attempt_1',
  description: 'Pro Plan Subscription',
});

// Resolve the API's checkout path against the hosted checkout origin.
const checkoutUrl = new URL(created.checkoutUrl, 'https://checkout.nexvrapay.online').href;
console.log(checkoutUrl);

// Retrieve Payment (requires payments:read)
const details = await nexvra.payments.get(created.payment.id);

// List Payments (requires payments:read)
const list = await nexvra.payments.list({ status: 'PENDING', limit: 20, skip: 0 });

// Cancel PENDING Payment (requires payments:write)
await nexvra.payments.cancel(created.payment.id);
```

> **Important:** A customer browser redirect back from checkout is **not** proof of payment. Always verify payment status via signed webhooks or `nexvra.payments.get(id)`.

Each entry in `list.items` and its compatibility alias `list.payments` has the same `PaymentDto` fields as `payments.get(id).payment` on the updated API. Dates are ISO 8601 strings, and unavailable bank fields are `null`. The list envelope includes `total`, `limit`, and `skip`.

## 6. Payment Links

```ts
// Fixed-amount or open-amount (amountPaise: null) link (requires links:write)
const { link } = await nexvra.paymentLinks.create({
  title: 'Invoice #402',
  amountPaise: 150000,
  isReusable: false,
});

// Retrieve / List / Revoke
const fetched = await nexvra.paymentLinks.get(link.id);
const all = await nexvra.paymentLinks.list({ status: 'ACTIVE', limit: 20 });
await nexvra.paymentLinks.revoke(link.id);
```

## 7. Sandbox Simulation (`rgs_test_*` only)

Test full dual-source verification without real money, Gmail, or Android:

```ts
const sim = await nexvra.sandbox.simulate({
  paymentId: created.payment.id,
  scenario: 'DUAL_SOURCE_SUCCESS',
});
// Supported scenarios:
// DUAL_SOURCE_SUCCESS | EMAIL_ONLY | ANDROID_ONLY | CONFLICTING_EVIDENCE |
// INCORRECT_AMOUNT | INCORRECT_UTR | DUPLICATE_EVIDENCE | DUPLICATE_UTR |
// DELAYED_EVIDENCE | EXPIRE_PAYMENT | LATE_EVIDENCE_AFTER_EXPIRY
```

## 8. Webhooks & Signature Verification

Nexvra Pay signs webhook payloads with HMAC-SHA256 (`t=<epoch_seconds>,v1=<hex>`) in both `X-NexvraPay-Signature` and `X-RGS-Signature` (for backward compatibility).

```ts
import express from 'express';
import NexvraPay from 'nexvrapay';

const app = express();

// IMPORTANT: Mount raw body parser BEFORE express.json() on the webhook route
app.post('/webhooks/nexvrapay', express.raw({ type: 'application/json' }), (req, res) => {
  const sig =
    req.header('x-nexvrapay-signature') ||
    req.header('x-rgs-signature') ||
    '';

  try {
    const event = NexvraPay.constructWebhookEvent(
      req.body,
      sig,
      process.env.NEXVRAPAY_WEBHOOK_SECRET!
    );

    // Always deduplicate event.id in your database to guard against replay within the tolerance window
    console.log('Verified event:', event.id, event.event, event.environment);
    res.status(200).json({ received: true });
  } catch (err) {
    res.status(400).send('Invalid webhook signature');
  }
});
```

## 9. Error Handling, Retries & Idempotency

```ts
import NexvraPay, {
  AuthenticationError,
  PermissionError,
  ValidationError,
  ConflictError,
  RateLimitError,
  TimeoutError,
} from 'nexvrapay';
```

- **Retries:** `GET` requests retry on `429`, `502`, `503`, `504`, network errors, and timeouts with exponential backoff + jitter and `Retry-After` support.
- **POST Safety:** `POST` requests are **only** retried when an explicit `idempotencyKey` is provided, preserving the exact same key across attempts.
- **Secrets Safety:** API keys/secrets are never included in error messages or forwarded across HTTP redirects (`redirect: 'manual'`).

## 10. Troubleshooting & Support

- **Cold Starts:** Hosted free-tier API instances may take 15–30s on first request; increase `timeoutMs` (e.g., `30000`) if needed.
- **Documentation:** [https://docs.nexvrapay.online](https://docs.nexvrapay.online)
- **Website:** [https://nexvrapay.online](https://nexvrapay.online)
- **License:** [MIT](./LICENSE) — Copyright (c) 2026 NexvraPay.
