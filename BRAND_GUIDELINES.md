# NexvraPay Brand Guidelines

This document defines the official visual identity, asset structure, color palette, and component usage for **NexvraPay**.

---

## 1. Official Source Assets

The original supplied brand assets are preserved unmodified in [`LOGOS/`](LOGOS/):

- `LOGOS/NexvraPay_Logo.png` — Official graphical symbol featuring the interlocking blue, cyan, and purple gradient ribbon.
- `LOGOS/NexvraPay_Text.png` — Official NexvraPay wordmark featuring dark navy (`Nexvra`) and blue-cyan gradient (`Pay`) typography.

---

## 2. Prepared Variants & Locations

Transparent, trimmed, anti-aliased WebP and PNG variants are centralized in [`packages/ui/src/assets/`](packages/ui/src/assets/):

| Asset | Purpose | Light / Dark Surface |
|---|---|---|
| `nexvrapay-symbol.webp` / `.png` | Compact icon, collapsed sidebar, favicon source | Both light & dark |
| `nexvrapay-wordmark-light.webp` / `.png` | Wordmark with dark navy `Nexvra` + gradient `Pay` | Light backgrounds |
| `nexvrapay-wordmark-dark.webp` / `.png` | Wordmark with crisp `#F8FAFC` `Nexvra` + gradient `Pay` | Dark backgrounds |

### Web App Favicons & Manifests (`apps/*/public/`)
Each frontend (`public-website`, `merchant-dashboard`, `admin-dashboard`, `hosted-checkout`, `developer-portal`) includes:
- `favicon.ico` (16×16, 32×32, 48×48)
- `favicon-16x16.png`, `favicon-32x32.png`, `favicon-48x48.png`
- `apple-touch-icon.png` (180×180)
- `icon-192x192.png`, `icon-512x512.png`
- `site.webmanifest`
- `apps/public-website/public/og-image.png` (1200×630 social sharing card)

### Android Companion Assets (`apps/mobile-companion/`)
- Mipmap launcher icons (`ic_launcher.png`, `ic_launcher_round.png`, `ic_launcher_foreground.png`) across `mdpi` (48×48), `hdpi` (72×72), `xhdpi` (96×96), `xxhdpi` (144×144), and `xxxhdpi` (192×192).
- Adaptive launcher XMLs in `mipmap-anydpi-v26/` with monochrome support (`drawable/ic_launcher_monochrome.png`).
- Monochrome notification silhouette (`drawable/ic_notification.png`) and splash asset (`drawable/splash_logo.png`).
- Expo assets in `apps/mobile-companion/assets/` (`icon.png`, `adaptive-icon.png`, `splash.png`, `favicon.png`).

---

## 3. Official Brand Color Palette

Derived directly from the supplied NexvraPay brand assets:

| Token | Hex | Usage |
|---|---|---|
| `primaryBlue` | `#0052FF` | Primary brand accent, focus rings, theme color |
| `cyanAccent` | `#00C8FF` | Secondary highlight & gradient endpoint |
| `indigoPurple` | `#5B46F6` | Symbol gradient accent |
| `navyText` | `#0A1628` | Primary dark typography on light surfaces |
| `darkSurfaceText` | `#F8FAFC` | Primary light typography on dark surfaces |

> **Note**: Semantic status colors (success green, warning amber, error red) remain unchanged across dashboards and checkout flows.

---

## 4. Reusable Component (`@nexvrapay/ui`)

Use `<BrandLogo />` from `@nexvrapay/ui` ([`packages/ui/src/BrandLogo.tsx`](packages/ui/src/BrandLogo.tsx)) instead of hardcoding image paths:

```tsx
import { BrandLogo } from '@nexvrapay/ui';

// Full header branding on light background
<BrandLogo variant="combined" size="md" theme="light" />

// Dark header / footer branding
<BrandLogo variant="combined" size="md" theme="dark" />

// Compact / collapsed sidebar icon
<BrandLogo variant="symbol" size="sm" />

// Wordmark only
<BrandLogo variant="wordmark" size="md" theme="light" />
```

### Props
- `variant`: `'symbol' | 'wordmark' | 'combined'` (default: `'combined'`)
- `theme`: `'light' | 'dark'` (default: `'light'`)
- `size`: `'xs' (20px) | 'sm' (24px) | 'md' (32px) | 'lg' (40px) | 'xl' (52px) | number`
- `decorative`: `boolean` (sets `alt=""` and `aria-hidden` when paired with adjacent heading text)

---

## 5. Sizing, Spacing & Usage Rules

- **Minimum Sizes**: Symbol minimum `20px` height (`16px` for favicons); combined lockup minimum `24px` height.
- **Clear Space**: Maintain at least `0.25×` the symbol height around the logo perimeter.
- **Do**:
  - Preserve original aspect ratios (`width: auto`, `object-fit: contain`).
  - Use `theme="dark"` on dark backgrounds (`#0F172A`, `#111827`).
- **Do Not**:
  - Stretch, skew, rotate, or recolor the symbol gradients.
  - Place the dark-navy `theme="light"` wordmark on dark backgrounds.
  - Place logos inside opaque white rectangular boxes on dark interfaces.
  - Wrap raster PNG/WebP logos inside `<svg>` and treat them as vector graphics.
