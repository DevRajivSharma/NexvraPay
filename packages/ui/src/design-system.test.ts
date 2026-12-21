import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Step 7.2.2 Task B — Shared Design System & Merchant Dashboard Contracts', () => {
  it('1. exports complete design system components and semantic tokens', () => {
    const file = path.resolve(process.cwd(), 'packages/ui/src/design-system.tsx');
    const src = fs.readFileSync(file, 'utf8');

    assert.ok(src.includes("primary: '#2563EB'"));
    assert.ok(src.includes("secondary: '#06B6D4'"));
    assert.ok(src.includes("sidebarBg: '#101B30'"));
    assert.ok(src.includes('[data-nexvra-theme="light"]'));
    assert.ok(src.includes('[data-nexvra-theme="dark"]'));
    assert.ok(src.includes('prefers-reduced-motion'));

    const expectedExports = [
      'AppShell',
      'ThemeToggle',
      'Card',
      'SectionHeader',
      'Button',
      'FormField',
      'DataTableWrapper',
      'SearchInput',
      'FilterBar',
      'Modal',
      'ConfirmationDialog',
      'Skeleton',
      'Pagination',
      'CopyButton',
      'IntegrationCard',
      'PageHeader',
      'MetricCard',
      'Alert',
      'EmptyState',
      'Stepper',
      'Icons'
    ];
    for (const name of expectedExports) {
      assert.ok(src.includes(`export const ${name}`), `Expected export const ${name}`);
    }
  });

  it('2. OnboardingAndLiveActivationView implements 8-step guided wizard with authoritative readiness checks', () => {
    const file = path.resolve(process.cwd(), 'apps/merchant-dashboard/src/components/OnboardingAndLiveActivationView.tsx');
    const src = fs.readFileSync(file, 'utf8');

    const expectedSteps = [
      'email-verify',
      'business',
      'upi',
      'email-integration',
      'android',
      'templates',
      'live-verify',
      'admin-approval'
    ];
    for (const id of expectedSteps) {
      assert.ok(src.includes(`'${id}'`), `Missing guided wizard step: ${id}`);
    }

    assert.ok(src.includes('checks?.profileComplete'), 'Must use exact OnboardingChecksDto.profileComplete');
    assert.ok(src.includes('checks?.bankAccountActive'), 'Must use exact OnboardingChecksDto.bankAccountActive');
    assert.ok(src.includes('checks?.emailConnected'), 'Must use exact OnboardingChecksDto.emailConnected');
    assert.ok(src.includes('checks?.androidDevicePaired'), 'Must use exact OnboardingChecksDto.androidDevicePaired');
    assert.ok(src.includes('checks?.emailTemplateApproved'), 'Must use exact OnboardingChecksDto.emailTemplateApproved');
    assert.ok(src.includes('checks?.androidTemplateApproved'), 'Must use exact OnboardingChecksDto.androidTemplateApproved');
    assert.ok(src.includes('nexvra_onboarding_step'), 'Must persist non-sensitive UI step pointer');
    assert.ok(src.includes('/api/v1/auth/resend-verification/me'), 'Must use authenticated resend endpoint');
    assert.ok(src.includes('/api/v1/merchant/onboarding/live-verification/start'), 'Must preserve live workflow verification');
    assert.ok(src.includes('/api/v1/merchant/onboarding/live-activation/request'), 'Must preserve admin approval request');
    assert.ok(src.includes('Save &amp; Continue Later'), 'Must provide Save & Continue Later action');
  });

  it('3. HistoricalTransactionsView enforces read-only LEGACY_UNCLASSIFIED presentation', () => {
    const file = path.resolve(process.cwd(), 'apps/merchant-dashboard/src/components/HistoricalTransactionsView.tsx');
    const src = fs.readFileSync(file, 'utf8');

    assert.ok(src.includes('LEGACY_UNCLASSIFIED • READ-ONLY'));
    assert.ok(src.includes('/api/v1/payments/legacy'));
    assert.ok(!src.includes("method: 'POST'"));
    assert.ok(!src.includes("method: 'PATCH'"));
    assert.ok(!src.includes("method: 'DELETE'"));
  });
});
