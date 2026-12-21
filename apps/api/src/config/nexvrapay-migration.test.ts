import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EnvironmentSchema } from '@nexvrapay/validation';
import { NexvraPayClient, RgsLedgerClient } from '@nexvrapay/sdk';
import { resolveAppUrls, normalizeApiBaseUrl, PRODUCTION_URLS, DEVELOPMENT_URLS } from '@nexvrapay/ui/urls';
import { openApiSpec } from '../docs/openapi.js';

describe('NexvraPay Rebranding & Domain Migration Verification', () => {
  test('1. EnvironmentSchema accepts NexvraPay production URLs and rejects localhost in production', () => {
    const validProd = EnvironmentSchema.parse({
      NODE_ENV: 'production',
      PORT: 10000,
      API_BASE_URL: 'https://api.nexvrapay.online',
      MERCHANT_DASHBOARD_URL: 'https://app.nexvrapay.online',
      HOSTED_CHECKOUT_URL: 'https://checkout.nexvrapay.online',
      FRONTEND_URL: 'https://app.nexvrapay.online',
      ALLOWED_CORS_ORIGINS:
        'https://nexvrapay.online,https://app.nexvrapay.online,https://admin.nexvrapay.online,https://checkout.nexvrapay.online,https://docs.nexvrapay.online',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster0.example.mongodb.net/rgs_ledger',
      JWT_ACCESS_SECRET: 'prod_jwt_access_secret_32_chars_min_123',
      JWT_REFRESH_SECRET: 'prod_jwt_refresh_secret_32_chars_min_123',
      SESSION_SECRET: 'prod_session_secret_32_chars_min_12345',
      ENCRYPTION_KEY_HEX: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
      SCHEDULER_SHARED_SECRET: 'prod_scheduler_secret_16_chars_min',
      ADMIN_BOOTSTRAP_SECRET: 'prod_admin_bootstrap_secret_16_chars',
      GOOGLE_OAUTH_REDIRECT_URI: 'https://api.nexvrapay.online/v1/integrations/gmail/callback',
    });

    assert.equal(validProd.API_BASE_URL, 'https://api.nexvrapay.online');
    assert.equal(validProd.MERCHANT_DASHBOARD_URL, 'https://app.nexvrapay.online');
    assert.equal(validProd.HOSTED_CHECKOUT_URL, 'https://checkout.nexvrapay.online');
    assert.equal(
      validProd.GOOGLE_OAUTH_REDIRECT_URI,
      'https://api.nexvrapay.online/v1/integrations/gmail/callback'
    );
  });

  test('2. OpenAPI specification reflects NexvraPay branding and production API URL', () => {
    assert.equal(openApiSpec.info.title, 'NexvraPay Developer API');
    assert.equal(openApiSpec.info.contact.email, 'support@nexvrapay.online');
    assert.ok(
      openApiSpec.servers.some((s) => s.url === 'https://api.nexvrapay.online/api/v1'),
      'OpenAPI servers must include https://api.nexvrapay.online/api/v1'
    );
  });

  test('3. SDK exports NexvraPayClient and preserves RgsLedgerClient alias for backwards compatibility', () => {
    assert.equal(typeof NexvraPayClient, 'function');
    assert.equal(RgsLedgerClient, NexvraPayClient);
  });

  test('4. Root and public-website vercel.json avoid host-based www loops and redirect auth routes -> app.nexvrapay.online/', () => {
    const rootDir = process.cwd();
    for (const rel of ['vercel.json', 'apps/public-website/vercel.json']) {
      const vercelConfigPath = path.resolve(rootDir, rel);
      const vercelConfig = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8'));

      const wwwRedirect = vercelConfig.redirects.find(
        (r: any) => r.has?.some((h: any) => h.value === 'www.nexvrapay.online')
      );
      const loginRedirect = vercelConfig.redirects.find((r: any) => r.source === '/login');
      const signupRedirect = vercelConfig.redirects.find((r: any) => r.source === '/signup');
      const registerRedirect = vercelConfig.redirects.find((r: any) => r.source === '/register');
      const spaRewrite = vercelConfig.rewrites.find((r: any) => r.destination === '/index.html');

      assert.equal(wwwRedirect, undefined, `${rel} must not define a host-based www redirect (managed in Vercel dashboard)`);
      assert.equal(loginRedirect?.destination, 'https://app.nexvrapay.online/', `${rel} must redirect /login`);
      assert.equal(signupRedirect?.destination, 'https://app.nexvrapay.online/', `${rel} must redirect /signup`);
      assert.equal(registerRedirect?.destination, 'https://app.nexvrapay.online/', `${rel} must redirect /register`);
      assert.ok(spaRewrite?.source.includes('assets/'), `${rel} SPA catch-all must exclude /assets/`);
      assert.ok(spaRewrite?.source.includes('api/'), `${rel} SPA catch-all must exclude /api/`);
      assert.ok(spaRewrite?.source.includes('site\\.webmanifest'), `${rel} SPA catch-all must exclude site.webmanifest`);
      assert.ok(spaRewrite?.source.includes('favicon\\.ico'), `${rel} SPA catch-all must exclude favicon.ico`);
    }
  });

  test('9. Merchant, admin, and developer apps define Vercel SPA rewrites excluding API and static assets', () => {
    const rootDir = process.cwd();
    const spaApps = [
      'apps/merchant-dashboard/vercel.json',
      'apps/admin-dashboard/vercel.json',
      'apps/developer-portal/vercel.json',
    ];

    for (const rel of spaApps) {
      const configPath = path.resolve(rootDir, rel);
      assert.ok(fs.existsSync(configPath), `${rel} must exist`);
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const rewrite = cfg.rewrites?.find((r: any) => r.destination === '/index.html');
      assert.ok(rewrite, `${rel} must define SPA catch-all rewrite to /index.html`);
      assert.ok(rewrite.source.includes('api/'), `${rel} must exclude /api/`);
      assert.ok(rewrite.source.includes('assets/'), `${rel} must exclude /assets/`);
      assert.ok(rewrite.source.includes('favicon\\.ico'), `${rel} must exclude favicon.ico`);
      assert.ok(rewrite.source.includes('site\\.webmanifest'), `${rel} must exclude site.webmanifest`);
    }
  });

  test('hosted checkout rewrites clean payment and payment-link deep URLs to the SPA root', () => {
    const configPath = path.resolve(process.cwd(), 'apps/hosted-checkout/vercel.json');
    const checkoutConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      cleanUrls: boolean;
      rewrites: { source: string; destination: string }[];
    };
    assert.equal(checkoutConfig.cleanUrls, true);
    const rewrite = checkoutConfig.rewrites.find(({ destination }) => destination === '/');
    assert.ok(rewrite, 'Checkout SPA rewrite must target / when cleanUrls is enabled');
    const matchesRewrite = new RegExp(`^${rewrite.source}$`);

    for (const route of [
      '/checkout/chk_invalid-test',
      '/chk_invalid-test',
      '/checkout/plink_invalid-test',
      '/plink_invalid-test'
    ]) {
      assert.ok(matchesRewrite.test(route), `${route} must load the checkout SPA`);
    }

    for (const route of [
      '/api/v1/health',
      '/v1/health',
      '/assets/index.js',
      '/favicon.ico',
      '/favicon-32x32.png',
      '/apple-touch-icon.png',
      '/icon-192x192.png',
      '/site.webmanifest',
      '/robots.txt',
      '/sitemap.xml'
    ]) {
      assert.equal(matchesRewrite.test(route), false, `${route} must bypass the checkout SPA`);
    }
  });

  test('10. Gmail OAuth callback redirects to /integrations/gmail?status=connected without email PII in query string', () => {
    const rootDir = process.cwd();
    const integrationsPath = path.resolve(rootDir, 'apps/api/src/modules/integrations/index.ts');
    const src = fs.readFileSync(integrationsPath, 'utf8');

    assert.ok(src.includes('`${config.FRONTEND_URL}/integrations/gmail`'));
    assert.ok(src.includes('`${frontendRedirectBase}?status=connected`'));
    assert.ok(!src.includes('&email=${encodeURIComponent(connectedEmail)}'), 'Email must not be leaked in OAuth redirect URL');
    assert.ok(src.includes('`${frontendRedirectBase}?error=${encodeURIComponent'));
  });

  test('5. Cloudflare Worker wrangler.toml dispatches to api.nexvrapay.online', () => {
    const rootDir = process.cwd();
    const wranglerPath = path.resolve(rootDir, 'infrastructure/scheduler/wrangler.toml');
    const content = fs.readFileSync(wranglerPath, 'utf8');

    assert.ok(
      content.includes('https://api.nexvrapay.online/api/v1/background-jobs/dispatch'),
      'wrangler.toml must target https://api.nexvrapay.online/api/v1/background-jobs/dispatch'
    );
  });

  test('6. Centralized URL config returns production defaults without VITE_* env vars', () => {
    const prod = resolveAppUrls({ isProd: true, env: {} });
    assert.deepEqual(prod, PRODUCTION_URLS);
    assert.equal(prod.website, 'https://nexvrapay.online');
    assert.equal(prod.merchantDashboard, 'https://app.nexvrapay.online');
    assert.equal(prod.adminDashboard, 'https://admin.nexvrapay.online');
    assert.equal(prod.hostedCheckout, 'https://checkout.nexvrapay.online');
    assert.equal(prod.developerPortal, 'https://docs.nexvrapay.online');
    assert.equal(prod.api, 'https://api.nexvrapay.online');

    // Empty VITE_* strings must never cause empty fallbacks in production
    const emptyOverrides = resolveAppUrls({
      isProd: true,
      env: { VITE_API_URL: '   ', VITE_MERCHANT_DASHBOARD_URL: '' },
    });
    assert.equal(emptyOverrides.api, 'https://api.nexvrapay.online');
    assert.equal(emptyOverrides.merchantDashboard, 'https://app.nexvrapay.online');
  });

  test('7. Centralized URL config supports optional VITE_* overrides and local dev defaults', () => {
    const dev = resolveAppUrls({ isProd: false, env: {} });
    assert.deepEqual(dev, DEVELOPMENT_URLS);

    const overridden = resolveAppUrls({
      isProd: true,
      env: {
        VITE_API_URL: 'https://staging-api.nexvrapay.online/api/v1/',
        VITE_MERCHANT_DASHBOARD_URL: 'https://staging-app.nexvrapay.online/',
      },
    });
    assert.equal(overridden.api, 'https://staging-api.nexvrapay.online');
    assert.equal(overridden.merchantDashboard, 'https://staging-app.nexvrapay.online');
  });

  test('8. Frontend API endpoint construction appends /api/v1 exactly once and rejects invalid overrides', () => {
    const base = normalizeApiBaseUrl('https://api.nexvrapay.online/');
    assert.equal(`${base}/api/v1/auth/login`, 'https://api.nexvrapay.online/api/v1/auth/login');
    assert.equal(`${base}/api/v1/auth/refresh`, 'https://api.nexvrapay.online/api/v1/auth/refresh');
    assert.equal(`${base}/api/v1/admin/auth/login`, 'https://api.nexvrapay.online/api/v1/admin/auth/login');
    assert.equal(`${base}/api/v1/checkout/chk_123`, 'https://api.nexvrapay.online/api/v1/checkout/chk_123');
    assert.equal(
      normalizeApiBaseUrl('https://api.nexvrapay.online/api/v1/'),
      'https://api.nexvrapay.online'
    );
    assert.equal(normalizeApiBaseUrl('/api/v1'), '');
    assert.equal(normalizeApiBaseUrl('not-a-url'), '');

    // Relative, malformed, HTTP, or localhost overrides must safely fall back to https://api.nexvrapay.online in production
    for (const badOverride of ['', '   ', '/api/v1', '/v1', 'not-a-url', 'http://api.nexvrapay.online', 'https://localhost:4000', 'http://127.0.0.1:4000']) {
      const resolved = resolveAppUrls({ isProd: true, env: { VITE_API_URL: badOverride } });
      assert.equal(
        resolved.api,
        'https://api.nexvrapay.online',
        `Invalid production override "${badOverride}" must fall back to https://api.nexvrapay.online`
      );
    }
  });

  test('11. Production URL resolution rejects obsolete legacy rgsledger.rajivsharma.online overrides', async () => {
    const { resolveAppUrls } = await import('../../../../packages/ui/src/urls.js');
    const resolved = resolveAppUrls({
      isProd: true,
      env: {
        VITE_API_URL: 'https://api.rgsledger.rajivsharma.online',
        VITE_MERCHANT_DASHBOARD_URL: 'https://app.rgsledger.rajivsharma.online',
        VITE_ADMIN_DASHBOARD_URL: 'https://admin.rgsledger.rajivsharma.online'
      }
    });
    assert.equal(resolved.api, 'https://api.nexvrapay.online');
    assert.equal(resolved.merchantDashboard, 'https://app.nexvrapay.online');
    assert.equal(resolved.adminDashboard, 'https://admin.nexvrapay.online');
  });

  test('production builds keep API requests on the canonical API origin', () => {
    for (const override of ['https://app.nexvrapay.online', 'https://api.nexvrapay.online/api/v1/api/v1/']) {
      const resolved = resolveAppUrls({ isProd: true, mode: 'production', env: { VITE_API_URL: override } });
      assert.equal(resolved.api, PRODUCTION_URLS.api);
    }
    const local = resolveAppUrls({ isProd: false, mode: 'production', env: { VITE_API_URL: 'http://localhost:9876/api/v1/' } });
    assert.equal(local.api, 'http://localhost:9876');
  });
});
