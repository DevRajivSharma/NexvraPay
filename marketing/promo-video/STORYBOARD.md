# One Payment, Two Signals

## Style brief

NexvraPay’s UPI checkout and dual-source evidence matching, presented with precision, composure and depth. One fictional order moves across seven beats. The film opens on the official interlocking ribbon symbol and closes on the complete dark-surface lockup with `nexvrapay.online`.

| Element | Treatment |
| --- | --- |
| Colour | Official NexvraPay blue `#0052FF`, cyan `#00C8FF`, indigo `#5B46F6`, navy `#0A1628` and off-white `#F8FAFC`. Product status colours follow the shared UI. |
| Typography | The official wordmark artwork supplies the letterforms in every lockup. Headlines and recreated screens use the product’s system sans stack. Code uses monospace. |
| Environment | A navy studio with drifting blue, cyan and indigo light. The background grain sits behind the product artwork. Checkout and dashboard use the light-surface lockup. The opening, closing, overlay and developer header use the dark-surface lockup. |
| Motion | Two curved light trails echo the interlocking ribbon in depth. A diagonal mask reveals the wordmark while the symbol moves through uniform scale and translation. GSAP controls the camera, UI and type, and Three.js renders the light trails on the same timeline. |
| Sound | An original instrumental with sparse keys, soft chords and subtle low percussion. QR, evidence, verification, webhook and logo cues share the film clock. |

## Storyboard

| Time | Picture | Continuity and sound |
| --- | --- | --- |
| 0–3.5 s | **NexvraPay.** The official ribbon symbol leads into the full lockup. | A soft swell and a key note meet the diagonal wordmark reveal. The crossing light trails carry the camera to checkout. |
| 3.5–10 s | **Create a UPI checkout.** For `NP-DEMO-024`, the request creates an amount-specific QR demonstration. The checkout shows `Pending Payment` and a mobile UPI call to action. | The camera closes on the QR. A scan accent lands at 9.21 s. |
| 10–14 s | **Direct to your bank account.** The customer’s UPI app connects to the merchant’s UPI-linked bank account. | One animated path carries the transfer. A separate credit accent lands around 12.23 s. |
| 14–23 s | **Two sources. One match.** A bank credit email matches first. With only that source, the order remains `Partial Success (1 Evidence)`. The NexvraPay Companion notification matches the same masked UTR and amount at 20.56 s, switching the order to `Verified Success (Dual-Source)`. | The Android card uses the official launcher icon. The cyan email path and indigo Android path converge on the same order, with separate audio cues for each arrival. |
| 23–30.5 s | **Track every payment.** The same verified order appears in Overview. The view moves through analytics with simulated figures to a separate open reconciliation case caused by late evidence. | The hero order moves toward the dashboard. The chart draws in the same product panel. |
| 30.5–36.5 s | **Integrate with your stack.** The portal shows the documented create-payment route. It then shows a shortened `payment.success` payload and delivery to a fictional endpoint. | The portal stays in the same physical position while its content changes. The delivery lands around 34.52 s. |
| 36.5–40 s | **NexvraPay.** Return to the official symbol, dark-surface wordmark and `nexvrapay.online`. | The final chord resolves as the address appears and the camera continues a slow push. |

## Branding audit

The source artwork is in [LOGOS](../../LOGOS). The film copies the three prepared WebP assets from [the shared UI assets](../../packages/ui/src/assets) and follows the symbol-to-wordmark spacing and surface variants in [BrandLogo](../../packages/ui/src/BrandLogo.tsx). The [brand guidelines](../../BRAND_GUIDELINES.md) specify the palette and sizing. The artwork survey included the original and prepared PNGs, WebPs, SVG references, web favicon ICO and PNG sizes, PWA and Apple icons, and Android launcher, adaptive XML, notification and splash resources. On dark surfaces, the film pairs the official wordmark with the [transparent adaptive foreground](../../apps/mobile-companion/assets/adaptive-icon.png). That official source has a clean transparent canvas, so the film can display the ribbon without the faint rectangle in the shared WebP. The promo browser icons come from [the public website](../../apps/public-website/public), and the Android card uses the [native launcher](../../apps/mobile-companion/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png).

| Surface | Official address | Source branding used |
| --- | --- | --- |
| Public website | `https://nexvrapay.online` | Shared light header, dark footer and the official web icons |
| Merchant dashboard | `https://app.nexvrapay.online` | Light lockup and status-preserving dashboard |
| Hosted checkout | `https://checkout.nexvrapay.online` | Light lockup on the order panel |
| Admin dashboard | `https://admin.nexvrapay.online` | Shared web icon set |
| Developer portal | `https://developers.nexvrapay.online` | Dark header lockup |
| Backend API | `https://api.nexvrapay.online` | API host shown alongside `POST /api/v1/payments` |
| Android Companion | Uses the backend API host | NexvraPay Companion app name and native icon |

The addresses in the film follow the supplied migration architecture. During the audit, the live website, dashboard, checkout and admin responses still had legacy page titles. The developer and API hosts were unreachable from the review environment. The browser preview plays from local files.

## Product sources

- [Website header](../../apps/public-website/src/components/Navbar.tsx) and [website footer](../../apps/public-website/src/components/Footer.tsx)
- [Hosted checkout UI](../../apps/hosted-checkout/src/App.tsx) and [shared status labels](../../packages/ui/src/index.tsx)
- [Merchant payment requests, analytics and reconciliation UI](../../apps/merchant-dashboard/src/App.tsx)
- [Email ingestion](../../apps/api/src/modules/email-evidence/index.ts), [Android notification capture](../../apps/mobile-companion/android/app/src/main/kotlin/com/rgsledger/companion/NotificationListener.kt) and [dual-source matching](../../apps/api/src/modules/evidence-matching/index.ts)
- [API route registration](../../apps/api/src/app.ts), [payment creation](../../apps/api/src/modules/payments/index.ts), [request validation](../../packages/validation/src/index.ts) and [developer portal](../../apps/developer-portal/src/App.tsx)
- [Webhook event names](../../packages/shared-types/src/index.ts) and [signed delivery](../../apps/api/src/modules/webhooks/webhook.service.ts)

All activity is a local simulation. Studio North, order IDs, masked transaction reference, volumes and endpoint are fictional. The QR carries a plain-text demonstration message, and the webhook example abbreviates the envelope to show the relevant fields. The depicted success is a product evidence status.
