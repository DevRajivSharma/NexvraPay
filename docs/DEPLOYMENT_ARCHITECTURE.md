# NexvraPay deployment and hosted Sandbox smoke test

Production uses Vercel for the five frontends, Render for the API, MongoDB Atlas for persistence, Hostinger for DNS, and the existing HTTP mail provider. Render runs the API's background worker every minute while the service is awake. Render's free service sleeps after 15 minutes without inbound traffic, so webhook scheduling can pause while it sleeps. Keep the service awake with the test traffic during the smoke test and confirm that its heartbeat advances. [Render free-service behavior](https://render.com/docs/free)

## Render

1. Review the release commit, then authorize the push to `Master`. Check auto-deploy settings before pushing. Use the existing API service at [api.nexvrapay.online](https://api.nexvrapay.online) and the repository root. The reference settings are in [render.yaml](../infrastructure/deployment/render.yaml).
2. Use Node.js 22, `npm ci --include=dev && npm run build --workspace=@nexvrapay/api`, and `node apps/api/dist/server.js`. Configure `/health/ready` as the readiness check. Confirm `API_BASE_URL=https://api.nexvrapay.online`, `MERCHANT_DASHBOARD_URL=https://app.nexvrapay.online`, `FRONTEND_URL=https://app.nexvrapay.online`, and `HOSTED_CHECKOUT_URL=https://checkout.nexvrapay.online`.
3. Keep the existing Atlas connection, signing, encryption, scheduler and admin secrets. Confirm `ALLOWED_CORS_ORIGINS` includes the approved frontend origins below and the apex website if served directly. Preserve existing OAuth settings.
4. Confirm `EMAIL_PROVIDER=http`, `EMAIL_API_URL=https://mailapi-ashy.vercel.app`, and `EMAIL_API_TIMEOUT_MS=15000`. In Render's secret settings, verify that `EMAIL_API_KEY` matches the provider's existing secret. The deployment needs no database migration.

## Vercel

Each project targets the same Git repository with production branch `Master` (uppercase M). Select its app folder as Root Directory, enable access to files outside the root for npm workspace dependencies, use the Vite preset and `npm run build` with output `dist`. Set `VITE_API_URL=https://api.nexvrapay.online` in Production. Use the per-project `vercel.json` for SPA routes. [Vercel build and root directory settings](https://vercel.com/docs/builds/configure-a-build)

| Vercel project root | Production domain |
|---|---|
| `apps/public-website` | [www.nexvrapay.online](https://www.nexvrapay.online) |
| `apps/merchant-dashboard` | [app.nexvrapay.online](https://app.nexvrapay.online) |
| `apps/admin-dashboard` | [admin.nexvrapay.online](https://admin.nexvrapay.online) |
| `apps/hosted-checkout` | [checkout.nexvrapay.online](https://checkout.nexvrapay.online) |
| `apps/developer-portal` | [docs.nexvrapay.online](https://docs.nexvrapay.online) |

## Hosted Sandbox smoke test

Run once deployment is approved. Use a dedicated test merchant and inbox, a `rgs_test_*` key with payment/link read and write scopes, the locally validated SDK tarball, and an owner-controlled public HTTPS webhook receiver.

1. Open `/health/ready` and `/health` on the API. Expect readiness, a connected database, an active worker and an advancing `worker.lastRunAt` across two checks about a minute apart. Open all five frontend domains and download the OpenAPI file and both Postman files from the developer portal.
2. Register the test merchant. Check the verification-pending screen, inbox delivery, resend and cooldown. Open the newest link, confirm explicitly, and verify access to Sandbox. Reload to confirm session restoration. Issue the Sandbox key and configure a Sandbox webhook endpoint before simulating payments.
3. From the SDK, create a payment, retrieve it, repeat creation with the same idempotency key and assert the same ID. Open its hosted checkout. Cancel a separate pending payment and verify `CANCELLED`. Create a fixed-amount payment link, open it, and initiate a Sandbox checkout.
4. Use fresh Sandbox payment IDs for each scenario. Check `EMAIL_ONLY` and `ANDROID_ONLY` yield `PARTIAL_SUCCESS`, `DUAL_SOURCE_SUCCESS` yields `SUCCESS`, conflicting evidence yields `REVIEW_REQUIRED`, and late evidence leads to reconciliation. Verify that Sandbox records stay out of Production views and that the Sandbox key rejects a Production environment override.
5. Confirm actual delivery of the success webhook and compare its environment and payment ID. Verify the signature against the raw request bytes with `NexvraPay.constructWebhookEvent`, using the endpoint secret and either supported signature header. Confirm a modified payload is rejected. Request password reset, confirm actual inbox delivery, reset the password through the link and sign in again.
6. Record the deployed commit, results, timestamps, and fixture payment/event IDs. Use only simulated payments. Keep secrets, credentials, email tokens and raw personal data out of the record.

## SDK beta

The intended artifact is the public MIT package `nexvrapay@0.1.0-beta.1` on the `beta` dist-tag. After the hosted smoke test passes, confirm package-name availability and first-publish from the reviewed artifact with an authorized npm account. If the package has not been created, configure the existing manual GitHub Trusted Publisher workflow afterward. Its runner needs Node 22.14+ and npm 11.5.1+. [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)
