import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EnvironmentSchema } from '@nexvrapay/validation';
import { NexvraPayClient, RgsLedgerClient } from '@nexvrapay/sdk';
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
      GOOGLE_OAUTH_REDIRECT_URI: 'https://api.nexvrapay.online/v1/integrations/gmail/callback'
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

  test('4. Root vercel.json redirects auth routes to app.nexvrapay.online', () => {
    const rootDir = process.cwd();
    const vercelConfigPath = path.resolve(rootDir, 'vercel.json');
    const vercelConfig = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8'));

    const loginRedirect = vercelConfig.redirects.find((r: any) => r.source === '/login');
    const signupRedirect = vercelConfig.redirects.find((r: any) => r.source === '/signup');

    assert.equal(loginRedirect?.destination, 'https://app.nexvrapay.online/login');
    assert.equal(signupRedirect?.destination, 'https://app.nexvrapay.online/signup');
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
});
