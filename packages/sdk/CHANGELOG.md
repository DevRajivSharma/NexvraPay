# Changelog

## 0.1.0-beta.1

- Documented the shared payment detail and list contract, including `amountRupees` and pagination aliases.

- Standalone `nexvrapay` Node.js SDK prepared for public beta release (ESM, CommonJS, and TypeScript declarations).
- Zero runtime dependencies (uses Node.js 20+ native `fetch`, `AbortController`, and `node:crypto`).
- Added `NexvraPay` default and named export (`NexvraPayClient` alias, deprecated `RgsLedgerClient` alias).
- Added typed `payments` (`create`, `get`, `list`, `cancel`), `paymentLinks` (`create`, `get`, `list`, `revoke`), `sandbox` (`simulate`), and `webhooks` (`listEndpoints`, `createEndpoint`, `removeEndpoint`, `testEndpoint`, `listDeliveries`, `retryDelivery`, `verifySignature`, `constructEvent`).
- Added typed error hierarchy (`NexvraPayError`, `AuthenticationError`, `PermissionError`, `ValidationError`, `NotFoundError`, `ConflictError`, `RateLimitError`, `NetworkError`, `TimeoutError`, `ServerError`).
- Added configurable timeouts, exponential backoff with jitter, `Retry-After` support, and idempotency-safe retry rules.
- Removed session-only reconciliation methods from the API-key SDK surface.
