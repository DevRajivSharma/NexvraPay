export interface DocCodeBlock {
  label: string;
  language: string;
  code: string;
}

export interface DocPage {
  id: string;
  category: string;
  title: string;
  summary: string;
  keywords: string[];
  sections: Array<{
    heading: string;
    body: string[];
    bullets?: string[];
    codeTabs?: DocCodeBlock[];
    table?: {
      headers: string[];
      rows: string[][];
    };
  }>;
  showPlayground?: boolean;
  showDownloads?: boolean;
}

export const DOC_CATEGORIES = [
  'Getting Started',
  'Node.js SDK',
  'Payments',
  'Sandbox',
  'Webhooks',
  'API Reference',
  'Integration Guides',
  'Resources'
] as const;

export const DOC_PAGES: DocPage[] = [
  {
    id: 'introduction',
    category: 'Getting Started',
    title: 'Introduction to NexvraPay',
    summary: 'Non-custodial UPI QR payment initiation and dual-source notification evidence matching.',
    keywords: ['intro', 'non-custodial', 'upi', 'dual-source', 'evidence', 'architecture'],
    sections: [
      {
        heading: 'How NexvraPay Works',
        body: [
          'NexvraPay is a non-custodial UPI payment collection and notification-based evidence matching platform. Customer funds transfer directly from the payer’s UPI application to your configured UPI-linked bank account. NexvraPay never holds or settles customer funds.',
          'Production payment verification uses two independent logical evidence channels: (1) bank credit alert emails (Gmail; Outlook is not currently implemented as an active OAuth channel) and (2) paired Android Companion in-device push notifications.'
        ],
        bullets: [
          'PENDING: QR generated, awaiting incoming payment evidence.',
          'PARTIAL_SUCCESS: Exactly one channel (Email OR Android) matched. Timeouts never promote PARTIAL_SUCCESS to SUCCESS.',
          'SUCCESS: Both independent channels matched the same underlying transaction (UTR) and payment request.',
          'REVIEW_REQUIRED: Conflicting amount, mismatched UTR, or duplicate UTR detected.',
          'EXPIRED / RECONCILIATION_REQUIRED: Window elapsed without sufficient evidence, or late evidence arrived after expiry.'
        ]
      },
      {
        heading: 'Important Limitations & Disclosures',
        body: [
          'Payment SUCCESS indicates that NexvraPay’s dual-source notification evidence policy was satisfied — it is not direct bank API settlement confirmation.',
          'NexvraPay does not support cards, wallets, net banking, direct bank APIs, or bank statement ingestion. Do not assume forged notifications, compromised mailboxes, or compromised devices are impossible.'
        ]
      }
    ]
  },
  {
    id: 'quickstart',
    category: 'Getting Started',
    title: 'Developer Quickstart',
    summary: 'Go from registration to a verified Sandbox payment and signed webhook in minutes.',
    keywords: ['quickstart', 'setup', 'install', 'sandbox', 'getting started'],
    sections: [
      {
        heading: '1. Register & Generate Sandbox Credentials',
        body: [
          'Register at https://app.nexvrapay.online (no UPI ID required for Sandbox Mode). Open API Keys and create a SANDBOX key pair (`rgs_test_*` and `rgs_sec_test_*`).',
          'Note: `nexvrapay@0.1.0-beta.1` is prepared locally and not yet published to the public npm registry. Use a local tarball during pre-release development.'
        ],
        codeTabs: [
          {
            label: 'Pre-Release Install',
            language: 'bash',
            code: `# Pre-release local tarball (currently unpublished on npm)
npm install ./nexvrapay-0.1.0-beta.1.tgz

# Future public npm command (after authorized release)
# npm install nexvrapay`
          },
          {
            label: '.env.example',
            language: 'bash',
            code: `NEXVRAPAY_API_KEY=rgs_test_REPLACE_WITH_YOUR_KEY
NEXVRAPAY_API_SECRET=rgs_sec_test_REPLACE_WITH_YOUR_SECRET
NEXVRAPAY_WEBHOOK_SECRET=whsec_REPLACE_WITH_YOUR_SECRET`
          }
        ]
      },
      {
        heading: '2. Create a Payment & Simulate Dual-Source Success',
        body: [
          'Always initialize the SDK on a trusted server (Node.js >= 20 LTS). Pass monetary amounts as positive integers in paise (`49900` = INR 499.00).'
        ],
        codeTabs: [
          {
            label: 'Node.js SDK',
            language: 'typescript',
            code: `import NexvraPay from "nexvrapay";

const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY!,
  apiSecret: process.env.NEXVRAPAY_API_SECRET!
});

const created = await nexvra.payments.create({
  amountPaise: 49900,
  orderId: "ORDER_1001",
  idempotencyKey: "order_1001_attempt_1"
});

const sim = await nexvra.sandbox.simulate({
  paymentId: created.payment.id,
  scenario: "DUAL_SOURCE_SUCCESS"
});
console.log(sim.currentStatus); // "SUCCESS"`
          },
          {
            label: 'cURL',
            language: 'bash',
            code: `curl -X POST https://api.nexvrapay.online/api/v1/payments \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: $NEXVRAPAY_API_KEY" \\
  -H "X-API-Secret: $NEXVRAPAY_API_SECRET" \\
  -d '{
    "amountPaise": 49900,
    "orderId": "ORDER_1001",
    "idempotencyKey": "order_1001_attempt_1"
  }'`
          },
          {
            label: 'Node fetch',
            language: 'javascript',
            code: `const res = await fetch("https://api.nexvrapay.online/api/v1/payments", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-API-Key": process.env.NEXVRAPAY_API_KEY,
    "X-API-Secret": process.env.NEXVRAPAY_API_SECRET
  },
  body: JSON.stringify({
    amountPaise: 49900,
    orderId: "ORDER_1001",
    idempotencyKey: "order_1001_attempt_1"
  })
});
const data = await res.json();`
          },
          {
            label: 'Python requests',
            language: 'python',
            code: `import os, requests

res = requests.post(
    "https://api.nexvrapay.online/api/v1/payments",
    headers={
        "X-API-Key": os.environ["NEXVRAPAY_API_KEY"],
        "X-API-Secret": os.environ["NEXVRAPAY_API_SECRET"],
    },
    json={
        "amountPaise": 49900,
        "orderId": "ORDER_1001",
        "idempotencyKey": "order_1001_attempt_1",
    },
    timeout=15,
)
print(res.json())`
          }
        ]
      }
    ]
  },
  {
    id: 'authentication',
    category: 'Getting Started',
    title: 'Authentication & API Credentials',
    summary: 'API key prefixes, required headers, scopes, rotation, and server-side security rules.',
    keywords: ['auth', 'headers', 'x-api-key', 'x-api-secret', 'rgs_test', 'rgs_live', 'scopes'],
    sections: [
      {
        heading: 'API Key Authentication',
        body: [
          'Developer REST requests authenticate using `X-API-Key` and `X-API-Secret` headers. The server derives the environment (`SANDBOX` or `PRODUCTION`) strictly from the authenticated API key record — request bodies and headers can never override it.',
          'Legacy prefixes `rgs_test_*` (Sandbox) and `rgs_live_*` (Production) are preserved for compatibility. Never expose API secrets in browser JS, React bundles, mobile apps, or public repositories.'
        ],
        table: {
          headers: ['Scope', 'Allowed Operations'],
          rows: [
            ['payments:read', 'GET /api/v1/payments, GET /api/v1/payments/:id'],
            ['payments:write', 'POST /api/v1/payments, POST /api/v1/payments/:id/cancel, POST /api/v1/sandbox/simulate'],
            ['payment_links:read', 'GET /api/v1/payment-links, GET /api/v1/payment-links/:id'],
            ['payment_links:write', 'POST /api/v1/payment-links, POST /api/v1/payment-links/:id/revoke']
          ]
        }
      }
    ]
  },
  {
    id: 'sdk-reference',
    category: 'Node.js SDK',
    title: 'SDK Reference (nexvrapay@0.1.0-beta.1)',
    summary: 'Zero-dependency ESM, CommonJS, and TypeScript SDK for Node.js >= 20 LTS.',
    keywords: ['sdk', 'esm', 'commonjs', 'typescript', 'errors', 'retries', 'nexvrapay'],
    sections: [
      {
        heading: 'Package Status & Compatibility',
        body: [
          'Package name: `nexvrapay` • Version: `0.1.0-beta.1` • Status: **Built locally, NOT yet published to npm** • Runtime dependencies: `0` • Supported runtime: `Node.js >= 20.0.0` (active LTS).',
          'Supports default ESM import (`import NexvraPay from "nexvrapay"`), CommonJS (`const NexvraPay = require("nexvrapay")`), and named exports (`NexvraPayClient`, deprecated `RgsLedgerClient`).'
        ],
        table: {
          headers: ['Resource / Method', 'HTTP Mapping', 'Notes'],
          rows: [
            ['payments.create(params)', 'POST /api/v1/payments', 'Requires integer amountPaise & orderId'],
            ['payments.get(id)', 'GET /api/v1/payments/:id', 'Safe retry on transient errors'],
            ['payments.list(params)', 'GET /api/v1/payments', 'Filter by status, limit, skip'],
            ['payments.cancel(id)', 'POST /api/v1/payments/:id/cancel', 'Cancels PENDING payments'],
            ['paymentLinks.create(params)', 'POST /api/v1/payment-links', 'Fixed or open amount'],
            ['paymentLinks.get(id)', 'GET /api/v1/payment-links/:id', 'Includes link metadata'],
            ['paymentLinks.list(params)', 'GET /api/v1/payment-links', 'Environment-scoped'],
            ['paymentLinks.revoke(id)', 'POST /api/v1/payment-links/:id/revoke', 'Disables link'],
            ['sandbox.simulate(params)', 'POST /api/v1/sandbox/simulate', 'All 11 scenarios; alias simulateEvidence()'],
            ['webhooks.verifySignature / constructEvent', 'Local HMAC-SHA256', 'Verifies raw body & 300s timestamp window']
          ]
        }
      },
      {
        heading: 'Error Hierarchy, Timeouts & Retries',
        body: [
          'Default timeout is `15000ms` via `AbortController`. Default `maxRetries` is `2` with exponential backoff + jitter and `Retry-After` support. Only `GET` requests and idempotent `POST` requests (with `idempotencyKey`) are retried automatically.',
          'Typed errors: `ValidationError` (400), `AuthenticationError` (401), `PermissionError` (403, legacy alias `ForbiddenError`), `NotFoundError` (404), `ConflictError` (409), `RateLimitError` (429), `ServerError` (5xx), `NetworkError`, `TimeoutError`, and `WebhookSignatureError`.'
        ]
      }
    ]
  },
  {
    id: 'payments-lifecycle',
    category: 'Payments',
    title: 'Payments, Checkout & Idempotency',
    summary: 'Integer paise handling, payment state transitions, hosted checkout URLs, and safe retries.',
    keywords: ['payments', 'paise', 'checkout', 'idempotency', 'lifecycle', 'cancel', 'links'],
    sections: [
      {
        heading: 'Monetary Amounts & Idempotency',
        body: [
          'All amounts use positive integer paise (`100` = INR 1.00, `49900` = INR 499.00). Never pass floating-point rupee values.',
          'Supply a stable `idempotencyKey` per intended payment attempt. Replaying the same key with identical `amountPaise` and `orderId` returns the existing payment; mismatched parameters return `409 IDEMPOTENCY_KEY_CONFLICT`. Never generate a fresh key on retry after a network timeout.'
        ]
      },
      {
        heading: 'Hosted Checkout & Payment Links',
        body: [
          'After creating a payment, redirect the customer to `checkoutUrl`. Sandbox payments display a non-payable Test Mode banner and simulated SVG badge — never a payable UPI QR code.',
          'Never treat a checkout redirect or QR scan as payment proof. Always confirm status server-side via signed webhooks or `GET /api/v1/payments/:id`.'
        ]
      }
    ]
  },
  {
    id: 'sandbox-scenarios',
    category: 'Sandbox',
    title: 'Sandbox & 11 Evidence Scenarios',
    summary: 'Simulate every lifecycle transition safely using rgs_test_* credentials and the mock playground.',
    keywords: ['sandbox', 'simulate', 'scenarios', 'dual_source_success', 'email_only', 'android_only', 'playground'],
    showPlayground: true,
    sections: [
      {
        heading: 'Environment Isolation Guarantees',
        body: [
          'Sandbox keys (`rgs_test_*`) are strictly isolated from `PRODUCTION` records. Calling `/api/v1/sandbox/simulate` with live credentials returns `403 SANDBOX_ONLY_OPERATION`. Sandbox successes never activate Live Mode.'
        ]
      }
    ]
  },
  {
    id: 'webhooks',
    category: 'Webhooks',
    title: 'Webhooks & Signature Verification',
    summary: 'Raw-body HMAC-SHA256 verification, dual headers, replay protection, and deduplication.',
    keywords: ['webhooks', 'hmac', 'signature', 'x-nexvrapay-signature', 'x-rgs-signature', 'replay'],
    sections: [
      {
        heading: 'Signing Protocol & Headers',
        body: [
          'Webhook deliveries include both `X-NexvraPay-Signature` and legacy `X-RGS-Signature` in the format `t=<unix_seconds>,v1=<hmac_sha256_hex>`, signed over `<timestamp>.<raw_body>`.',
          'Always verify signatures against the **exact raw request body** before calling `JSON.parse`, use constant-time comparison, enforce a 300-second replay window, and persist processed event IDs for idempotent order fulfillment.'
        ],
        codeTabs: [
          {
            label: 'Express.js',
            language: 'typescript',
            code: `import express from "express";
import NexvraPay from "nexvrapay";

const app = express();

app.post("/webhooks/nexvrapay", express.raw({ type: "application/json" }), (req, res) => {
  const sig = (req.headers["x-nexvrapay-signature"] || req.headers["x-rgs-signature"]) as string;
  try {
    const event = NexvraPay.constructWebhookEvent(
      req.body.toString("utf8"),
      sig,
      process.env.NEXVRAPAY_WEBHOOK_SECRET!
    );
    if (event.event === "payment.succeeded") {
      // Verify orderId, amountPaise, environment, and deduplicate by event.id
    }
    res.status(200).json({ received: true });
  } catch (err) {
    res.status(401).send("Invalid signature");
  }
});`
          },
          {
            label: 'Next.js App Router',
            language: 'typescript',
            code: `import { NextRequest, NextResponse } from "next/server";
import NexvraPay from "nexvrapay";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const sig = req.headers.get("x-nexvrapay-signature") || req.headers.get("x-rgs-signature") || "";
  try {
    const event = NexvraPay.constructWebhookEvent(
      rawBody,
      sig,
      process.env.NEXVRAPAY_WEBHOOK_SECRET!
    );
    return NextResponse.json({ received: true, event: event.event });
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
}`
          }
        ]
      }
    ]
  },
  {
    id: 'api-reference',
    category: 'API Reference',
    title: 'Public Developer API Inventory',
    summary: 'Verified developer-accessible REST endpoints, scopes, environments, and SDK mappings.',
    keywords: ['api', 'rest', 'endpoints', 'payments', 'payment-links', 'sandbox', 'health', 'openapi'],
    sections: [
      {
        heading: 'Verified Endpoints',
        body: [
          'Only developer-accessible endpoints are listed below. Admin routes, device ingestion routes, and session-only onboarding routes are intentionally excluded from API-key access.'
        ],
        table: {
          headers: ['Method', 'Route', 'Scope / Auth', 'Environment', 'SDK Equivalent'],
          rows: [
            ['GET', '/api/v1/health', 'Public', 'Any', '—'],
            ['GET', '/api/v1/openapi.json', 'Public', 'Any', '—'],
            ['POST', '/api/v1/payments', 'payments:write', 'SANDBOX / LIVE*', 'payments.create()'],
            ['GET', '/api/v1/payments', 'payments:read', 'SANDBOX / LIVE', 'payments.list()'],
            ['GET', '/api/v1/payments/:id', 'payments:read', 'SANDBOX / LIVE', 'payments.get()'],
            ['POST', '/api/v1/payments/:id/cancel', 'payments:write', 'SANDBOX / LIVE', 'payments.cancel()'],
            ['POST', '/api/v1/payment-links', 'payment_links:write', 'SANDBOX / LIVE*', 'paymentLinks.create()'],
            ['GET', '/api/v1/payment-links', 'payment_links:read', 'SANDBOX / LIVE', 'paymentLinks.list()'],
            ['GET', '/api/v1/payment-links/:id', 'payment_links:read', 'SANDBOX / LIVE', 'paymentLinks.get()'],
            ['POST', '/api/v1/payment-links/:id/revoke', 'payment_links:write', 'SANDBOX / LIVE', 'paymentLinks.revoke()'],
            ['POST', '/api/v1/sandbox/simulate', 'payments:write', 'SANDBOX only', 'sandbox.simulate()']
          ]
        }
      }
    ]
  },
  {
    id: 'guides',
    category: 'Integration Guides',
    title: 'Framework Integration Guides',
    summary: 'Recommended server-side patterns for Express, Next.js, and React + backend architectures.',
    keywords: ['express', 'nextjs', 'react', 'guide', 'rest', 'backend'],
    sections: [
      {
        heading: 'React Frontend + Secure Backend',
        body: [
          'Never call the NexvraPay API directly from a React browser app with `X-API-Secret`. Instead, have your frontend call your own backend endpoint (`POST /api/checkout`), which creates the payment using `nexvrapay` and returns only `checkoutUrl` and your internal `orderId`.'
        ]
      },
      {
        heading: 'Render Cold-Start Guidance',
        body: [
          'Hosted API instances may experience brief cold starts when idle. Keep default SDK retries enabled (`maxRetries: 2`) on idempotent requests (`GET` and `POST` with `idempotencyKey`).'
        ]
      }
    ]
  },
  {
    id: 'resources',
    category: 'Resources',
    title: 'Downloads, Errors, Changelog & Support',
    summary: 'OpenAPI spec, Postman collection, error code table, release notes, and responsible disclosure.',
    keywords: ['postman', 'openapi', 'errors', 'troubleshooting', 'changelog', 'support', 'security'],
    showDownloads: true,
    sections: [
      {
        heading: 'Common Error Codes',
        body: ['Every error response follows `{ success: false, error: { code, message } }`.'],
        table: {
          headers: ['HTTP', 'Code', 'Resolution', 'Retryable'],
          rows: [
            ['400', 'VALIDATION_ERROR', 'Check required fields and positive integer amountPaise', 'No'],
            ['401', 'INVALID_CREDENTIALS', 'Verify X-API-Key and X-API-Secret headers', 'No'],
            ['403', 'LIVE_ACCESS_RESTRICTED', 'Complete Live Mode onboarding & activation', 'No'],
            ['403', 'PLATFORM_LIVE_DISABLED', 'Platform live payments paused; use Sandbox', 'No'],
            ['403', 'SANDBOX_ONLY_OPERATION', 'Use rgs_test_* credentials for simulation', 'No'],
            ['404', 'PAYMENT_NOT_FOUND', 'Confirm payment ID belongs to same merchant & environment', 'No'],
            ['409', 'IDEMPOTENCY_KEY_CONFLICT', 'Reuse original payload or pick a new key for a new order', 'No'],
            ['429', 'RATE_LIMIT_EXCEEDED', 'Respect Retry-After header with backoff', 'Yes'],
            ['5xx', 'INTERNAL_ERROR', 'Retry idempotent requests with exponential backoff', 'Yes']
          ]
        }
      },
      {
        heading: 'Changelog & Known Limitations',
        body: [
          'Implemented locally (not yet deployed or published): Phase 1 security hardening, Phase 2 Sandbox/Production isolation, Phase 3 standalone `nexvrapay@0.1.0-beta.1` SDK, Phase 4 self-service merchant onboarding & live activation enforcement, Phase 5 developer portal & OpenAPI/Postman artifacts.',
          'External blockers remaining before unrestricted launch: SMTP provider configuration, Google OAuth verification confirmation, signed Android APK Play Protect verification, production database migration, and root workspace dependency upgrades (mongoose/expo/zod major versions).'
        ]
      },
      {
        heading: 'Privacy, Terms & Security',
        body: [
          'Privacy Policy: https://nexvrapay.online/privacy • Terms of Service: https://nexvrapay.online/terms.',
          'For responsible vulnerability disclosure or support inquiries, use the contact channel published on https://nexvrapay.online (do not assume unconfigured mailboxes are active).'
        ]
      }
    ]
  }
];
