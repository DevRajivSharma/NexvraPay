import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { AuthService, IAuthRepository } from './auth/index.js';
import {
  MerchantOnboardingService,
  IMerchantOnboardingRepository,
  computeMerchantLiveConfigHash
} from './merchants/merchant-onboarding.service.js';
import { platformConfigService } from './admin/platform-config.service.js';

function createMockAuthRepo(): IAuthRepository & { users: any[]; merchants: any[] } {
  const users: any[] = [];
  const merchants: any[] = [];
  return {
    users,
    merchants,
    async findUserByEmail(email: string) {
      return users.find((u) => u.email === email) || null;
    },
    async findUserById(userId: string) {
      return users.find((u) => u._id.toString() === userId) || null;
    },
    async findUserByRefreshTokenHash(hash: string) {
      return users.find((u) => u.refreshTokenHash === hash) || null;
    },
    async findUserByVerificationTokenHash(hash: string) {
      return users.find((u) => u.emailVerificationTokenHash === hash) || null;
    },
    async findUserByPasswordResetTokenHash(hash: string) {
      return users.find((u) => u.passwordResetTokenHash === hash) || null;
    },
    async createMerchant(data: any) {
      const m = { ...data, _id: { toString: () => `m_${merchants.length + 1}` } };
      merchants.push(m);
      return m;
    },
    async createUser(data: any) {
      const u = { ...data, _id: { toString: () => `u_${users.length + 1}` } };
      users.push(u);
      return u;
    },
    async updateUserRefreshToken(userId: string, tokenHash: string | null) {
      const u = users.find((x) => x._id.toString() === userId);
      if (u) u.refreshTokenHash = tokenHash;
    },
    async updateUserFields(userId: string, updates: any) {
      const u = users.find((x) => x._id.toString() === userId);
      if (u) Object.assign(u, updates);
    },
    async claimVerificationSend(userId, now, leaseUntil) {
      const u = users.find((x) => x._id.toString() === userId);
      if (!u || u.emailVerified || u.emailVerificationSendLeaseUntil > now) return false;
      if (u.emailVerificationLastSentAt > new Date(now.getTime() - 60_000)) return false;
      u.emailVerificationSendLeaseUntil = leaseUntil;
      return true;
    },
    async completeVerificationSend(userId, leaseUntil, token) {
      const u = users.find((x) => x._id.toString() === userId);
      if (!u || u.emailVerificationSendLeaseUntil !== leaseUntil || (token && u.emailVerified)) return false;
      Object.assign(u, token, { emailVerificationSendLeaseUntil: null });
      return true;
    },
    async findMerchantById(merchantId: string) {
      return merchants.find((m) => m._id.toString() === merchantId) || null;
    }
  };
}

function createMockOnboardingRepo(overrides: Partial<{
  merchant: any;
  primaryUser: any;
  bankAccounts: any[];
  gmailIntegration: any;
  androidDevices: any[];
  approvedTemplates: any[];
  verifiedLivePayment: any;
}> = {}): IMerchantOnboardingRepository {
  const merchant = overrides.merchant ?? {
    _id: 'm_1',
    name: 'Test Store',
    email: 'test@example.com',
    status: 'ACTIVE',
    businessProfile: { contactName: 'Test Owner', businessCategory: 'SaaS' },
    upiConfig: { vpa: 'test@okaxis', businessName: 'Test Store', isAcceptingPayments: true },
    liveActivation: { status: 'NOT_READY' },
    onboarding: { completedSteps: [] }
  };
  return {
    async findMerchant() {
      return merchant;
    },
    async findPrimaryUser() {
      return overrides.primaryUser ?? { emailVerified: true };
    },
    async findBankAccounts() {
      return overrides.bankAccounts ?? [{ _id: 'b_1', isActive: true, accountSuffix: '1234' }];
    },
    async findGmailIntegration() {
      return overrides.gmailIntegration !== undefined
        ? overrides.gmailIntegration
        : {
            isActive: true,
            status: 'CONNECTED',
            encryptedRefreshToken: 'enc_tok',
            lastSyncAt: new Date(),
            lastSyncStatus: 'SUCCESS'
          };
    },
    async findAndroidDevices() {
      return overrides.androidDevices ?? [
        {
          _id: 'd_1',
          status: 'PAIRED',
          notificationAccessGranted: true,
          lastHeartbeatAt: new Date()
        }
      ];
    },
    async findApprovedTemplates() {
      return overrides.approvedTemplates ?? [
        { channel: 'EMAIL', status: 'APPROVED', isActive: true },
        { channel: 'ANDROID', status: 'APPROVED', isActive: true }
      ];
    },
    async findVerifiedLivePayment() {
      return overrides.verifiedLivePayment !== undefined
        ? overrides.verifiedLivePayment
        : {
            status: 'SUCCESS',
            evidenceSummary: { hasEmailEvidence: true, hasAndroidEvidence: true, verifiedAt: new Date() }
          };
    },
    async updateMerchantOnboarding(_id: string, updates: any) {
      if (updates.$set) {
        for (const [k, v] of Object.entries(updates.$set)) {
          if (k.startsWith('liveActivation.')) {
            const sub = k.split('.')[1]!;
            merchant.liveActivation = merchant.liveActivation || {};
            merchant.liveActivation[sub] = v;
          } else if (k.startsWith('onboarding.')) {
            const sub = k.split('.')[1]!;
            merchant.onboarding = merchant.onboarding || {};
            merchant.onboarding[sub] = v;
          }
        }
      }
      return merchant;
    }
  };
}

describe('Phase 4: Self-Service Merchant Onboarding & Live Activation', () => {
  describe('1. Registration, Email Verification, & Password Recovery', () => {
    it('registers a new merchant without upiVpa, leaves email unverified, and sets liveActivation NOT_READY', async () => {
      const repo = createMockAuthRepo();
      const service = new AuthService(repo);

      const res = await service.register({
        email: 'newmerchant@example.com',
        password: 'StrongPassword123!',
        merchantName: 'Fresh Sandbox Store'
      });

      assert.equal(res.user.email, 'newmerchant@example.com');
      assert.equal((res.user as any).emailVerified, false);
      assert.equal(repo.merchants[0].liveActivation.status, 'NOT_READY');
      assert.equal(repo.merchants[0].upiConfig.isAcceptingPayments, false);

      // Duplicate email rejected
      await assert.rejects(
        () =>
          service.register({
            email: 'newmerchant@example.com',
            password: 'AnotherPassword123!',
            merchantName: 'Duplicate Store'
          }),
        (err: any) => err.statusCode === 409 && err.code === 'EMAIL_ALREADY_EXISTS'
      );
    });

    it('verifies email token once, prevents replay, and rejects expired tokens', async () => {
      const repo = createMockAuthRepo();
      const service = new AuthService(repo);
      await service.register({
        email: 'verify@example.com',
        password: 'StrongPassword123!',
        merchantName: 'Verify Store'
      });

      const resend = await service.resendVerification('verify@example.com');
      assert.ok(resend.devToken, 'Expected devToken in non-production test env');
      const token = resend.devToken!;

      const verified = await service.verifyEmail(token);
      assert.equal(verified.verified, true);
      assert.equal(repo.users[0].emailVerified, true);

      // Replay must fail
      await assert.rejects(
        () => service.verifyEmail(token),
        (err: any) => err.statusCode === 400 && err.code === 'INVALID_VERIFICATION_TOKEN'
      );

      // Expired token must fail
      const expiredRaw = crypto.randomBytes(24).toString('hex');
      repo.users[0].emailVerificationTokenHash = crypto.createHash('sha256').update(expiredRaw).digest('hex');
      repo.users[0].emailVerificationExpiresAt = new Date(Date.now() - 60_000);
      await assert.rejects(
        () => service.verifyEmail(expiredRaw),
        (err: any) => err.statusCode === 400 && err.code === 'VERIFICATION_TOKEN_EXPIRED'
      );
    });

    it('does not leak account existence on forgot-password and enforces single-use reset tokens', async () => {
      const repo = createMockAuthRepo();
      const service = new AuthService(repo);
      await service.register({
        email: 'recover@example.com',
        password: 'InitialPassword123!',
        merchantName: 'Recover Store'
      });

      const missing = await service.requestPasswordReset('nobody@example.com');
      const existing = await service.requestPasswordReset('recover@example.com');
      assert.equal(missing.message, existing.message);
      assert.equal(missing.devToken, undefined);
      assert.ok(existing.devToken);

      const resetRes = await service.resetPassword(existing.devToken!, 'NewStrongPassword456!');
      assert.equal(resetRes.reset, true);
      assert.equal(repo.users[0].refreshTokenHash, null);

      // Replay fails
      await assert.rejects(
        () => service.resetPassword(existing.devToken!, 'AnotherPassword789!'),
        (err: any) => err.statusCode === 400 && err.code === 'INVALID_RESET_TOKEN'
      );

      // New password logs in
      const loginRes = await service.login({
        email: 'recover@example.com',
        password: 'NewStrongPassword456!'
      });
      assert.ok(loginRes.tokens.accessToken);
    });
  });

  describe('2. Server-Side Live Activation Readiness Matrix', () => {
    it('allows immediate Sandbox access with zero bank/UPI/Gmail/Android config, while blocking Live Mode', async () => {
      const service = new MerchantOnboardingService(
        createMockOnboardingRepo({
          merchant: {
            _id: 'm_sbx',
            name: 'Brand New Merchant',
            email: 'sbx@example.com',
            status: 'ACTIVE',
            upiConfig: { isAcceptingPayments: false },
            liveActivation: { status: 'NOT_READY' }
          },
          primaryUser: { emailVerified: false },
          bankAccounts: [],
          gmailIntegration: null,
          androidDevices: [],
          approvedTemplates: [],
          verifiedLivePayment: null
        })
      );

      const status = await service.getOnboardingStatus('m_sbx');
      assert.equal(status.sandboxAccess?.enabled, true);
      assert.equal(status.liveActivationStatus, 'NOT_READY');
      assert.equal(status.liveActivationEligible, false);
      assert.ok(status.missingCapabilities.length >= 6);

      await assert.rejects(
        () => service.assertLiveAccessAllowed('m_sbx'),
        (err: any) => err.statusCode === 403 && err.code === 'LIVE_ACCESS_RESTRICTED'
      );
    });

    it('blocks live activation when Gmail has token error or Android lacks notification access', async () => {
      const badGmail = new MerchantOnboardingService(
        createMockOnboardingRepo({
          gmailIntegration: {
            isActive: true,
            status: 'ERROR',
            lastSyncError: 'OAuth refresh token revoked',
            encryptedRefreshToken: 'tok'
          }
        })
      );
      const s1 = await badGmail.getOnboardingStatus('m_1');
      assert.equal(s1.integrationHealth?.gmailStatus, 'TOKEN_REFRESH_FAILED');
      assert.equal(s1.liveActivationEligible, false);

      const badAndroid = new MerchantOnboardingService(
        createMockOnboardingRepo({
          androidDevices: [
            { _id: 'd_1', status: 'PAIRED', notificationAccessGranted: false, lastHeartbeatAt: new Date() }
          ]
        })
      );
      const s2 = await badAndroid.getOnboardingStatus('m_1');
      assert.equal(s2.integrationHealth?.androidStatus, 'PERMISSION_MISSING');
      assert.equal(s2.liveActivationEligible, false);
    });

    it('distinguishes READY_FOR_VERIFICATION vs READY_FOR_ACTIVATION and enforces admin approval', async () => {
      const unverifiedFlow = new MerchantOnboardingService(
        createMockOnboardingRepo({ verifiedLivePayment: null })
      );
      const sUnverified = await unverifiedFlow.getOnboardingStatus('m_1');
      assert.equal(sUnverified.liveActivationStatus, 'READY_FOR_VERIFICATION');
      assert.equal(sUnverified.liveActivationEligible, false);

      const readyService = new MerchantOnboardingService(createMockOnboardingRepo());
      const sReady = await readyService.getOnboardingStatus('m_1');
      assert.equal(sReady.liveActivationStatus, 'READY_FOR_ACTIVATION');
      assert.equal(sReady.liveActivationEligible, true);

      // Under default controlled beta policy, request moves to VERIFICATION_PENDING (not ACTIVE)
      const requested = await readyService.requestLiveActivation('m_1', 'u_1', 'Ready for beta');
      assert.equal(requested.liveActivationStatus, 'VERIFICATION_PENDING');
      await assert.rejects(
        () => readyService.assertLiveAccessAllowed('m_1'),
        (err: any) => err.statusCode === 403 && err.code === 'LIVE_ACCESS_RESTRICTED'
      );
    });

    it('blocks both Sandbox and Live when merchant is suspended, and blocks Live when platform livePaymentsEnabled is false', async () => {
      const suspendedService = new MerchantOnboardingService(
        createMockOnboardingRepo({
          merchant: { _id: 'm_sus', name: 'Suspended', email: 's@example.com', status: 'SUSPENDED' }
        })
      );
      const sSus = await suspendedService.getOnboardingStatus('m_sus');
      assert.equal(sSus.sandboxAccess?.enabled, false);
      assert.equal(sSus.liveActivationStatus, 'SUSPENDED');
      await assert.rejects(
        () => suspendedService.assertLiveAccessAllowed('m_sus'),
        (err: any) => err.statusCode === 403 && err.code === 'MERCHANT_SUSPENDED'
      );

      // Platform-wide live disabled check
      const prev = platformConfigService.getSettings();
      await platformConfigService.updateSettings({ livePaymentsEnabled: false });
      try {
        const svc = new MerchantOnboardingService(createMockOnboardingRepo());
        await assert.rejects(
          () => svc.assertLiveAccessAllowed('m_1'),
          (err: any) => err.statusCode === 403 && err.code === 'PLATFORM_LIVE_DISABLED'
        );
      } finally {
        await platformConfigService.updateSettings({ livePaymentsEnabled: prev.livePaymentsEnabled });
      }
    });

    it('invalidates live workflow verification when merchant configuration hash changes', async () => {
      const hashA = computeMerchantLiveConfigHash({
        merchantId: 'm_1',
        upiVpa: 'old@okaxis',
        bankAccountIds: ['b_1'],
        gmailIntegrationId: 'gmail',
        androidDeviceIds: ['d_1'],
        templateVersions: ['EMAIL::v1', 'ANDROID::v1']
      });
      const hashB = computeMerchantLiveConfigHash({
        merchantId: 'm_1',
        upiVpa: 'new@okaxis',
        bankAccountIds: ['b_1'],
        gmailIntegrationId: 'gmail',
        androidDeviceIds: ['d_1'],
        templateVersions: ['EMAIL::v1', 'ANDROID::v1']
      });
      assert.notEqual(hashA, hashB);

      const staleService = new MerchantOnboardingService(
        createMockOnboardingRepo({
          merchant: {
            _id: 'm_1',
            name: 'Test Store',
            email: 'test@example.com',
            status: 'ACTIVE',
            businessProfile: { contactName: 'Test Owner', businessCategory: 'SaaS' },
            upiConfig: { vpa: 'new@okaxis', businessName: 'Test Store', isAcceptingPayments: true },
            liveActivation: {
              status: 'NOT_READY',
              workflowVerifiedAt: new Date(),
              verifiedConfigHash: hashA
            },
            onboarding: { completedSteps: [] }
          }
        })
      );

      const status = await staleService.getOnboardingStatus('m_1');
      assert.equal(status.liveActivationStatus, 'READY_FOR_VERIFICATION');
      assert.equal(status.liveActivationEligible, false);
    });
  });
});
