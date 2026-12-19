# Nexvra Pay SDK Integration Examples

Minimal runnable examples demonstrating `nexvrapay` in ESM, CommonJS, TypeScript, Express.js, Next.js, and Sandbox simulation.

## Setup

1. Build the SDK from the repository root:
   ```bash
   npm run build --workspace=nexvrapay
   ```
2. Copy `.env.example` to `.env` and fill in your **Sandbox** (`rgs_test_*`) credentials:
   ```bash
   cp .env.example .env
   ```
3. Run an example (requires local API running at `http://localhost:4000`):
   ```bash
   node --env-file=.env basic-esm.mjs
   node --env-file=.env basic-cjs.cjs
   node --env-file=.env sandbox-simulation.mjs
   node --env-file=.env express-checkout.mjs
   ```
