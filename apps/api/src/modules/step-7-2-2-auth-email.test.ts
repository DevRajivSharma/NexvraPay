import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { AuthService } from './auth/index.js';
import { requireAuth } from '../middleware/auth.js';
import { security } from '../utils/security.js';
import { UserModel, MerchantModel } from '../database/models.js';
import { mailerService } from '../utils/mailer.js';
import { resolveAppUrls } from '../../../../packages/ui/src/urls.js';

function makeFakeRepo(initialUser: any) {
  const user = { ...initialUser };
  return {
    user,
    findUserByEmail: async (email: string) => (user.email === email ? user : null),
    findUserById: async (id: string) => (String(user._id) === id ? user : null),
    findMerchantById: async () => null,
    createMerchant: async (d: any) => d,
    createUser: async (d: any) => d,
    updateUserRefreshToken: async () => {},
    claimVerificationSend: async (_id: string, now: Date, leaseUntil: Date) => {
      if (user.emailVerified || user.emailVerificationSendLeaseUntil > now) return false;
      if (user.emailVerificationLastSentAt > new Date(now.getTime() - 60_000)) return false;
      user.emailVerificationSendLeaseUntil = leaseUntil;
      return true;
    },
    completeVerificationSend: async (_id: string, leaseUntil: Date, token?: object) => {
      if (user.emailVerificationSendLeaseUntil !== leaseUntil || (token && user.emailVerified)) return false;
      Object.assign(user, token, { emailVerificationSendLeaseUntil: null });
      return true;
    }
  };
}

describe('Step 7.2.2 — Authenticated Email Resend, Cooldown, Token Preservation & URL Guard', () => {
  it('1. returns ALREADY_VERIFIED when user is already verified', async () => {
    const repo = makeFakeRepo({
      _id: 'u1',
      email: 'verified@example.com',
      status: 'ACTIVE',
      emailVerified: true
    });
    const svc = new AuthService(repo as any);
    const res = await svc.resendVerificationForAuthenticatedUser('u1');
    assert.equal(res.sent, false);
    assert.equal(res.status, 'ALREADY_VERIFIED');
  });

  it('2. enforces 60s cooldown and returns RATE_LIMITED', async () => {
    const repo = makeFakeRepo({
      _id: 'u2',
      email: 'cooldown@example.com',
      status: 'ACTIVE',
      emailVerified: false,
      emailVerificationLastSentAt: new Date(Date.now() - 10_000)
    });
    const svc = new AuthService(repo as any);
    const res = await svc.resendVerificationForAuthenticatedUser('u2');
    assert.equal(res.sent, false);
    assert.equal(res.status, 'RATE_LIMITED');
    assert.ok((res.cooldownSeconds ?? 0) >= 1 && (res.cooldownSeconds ?? 0) <= 60);
  });

  it('3. preserves existing valid token hash when mailer is NOT_CONFIGURED or FAILED', async () => {
    const existingHash = crypto.createHash('sha256').update('existing_valid_token').digest('hex');
    const repo = makeFakeRepo({
      _id: 'u3',
      email: 'merchant@example.com',
      status: 'ACTIVE',
      emailVerified: false,
      emailVerificationTokenHash: existingHash,
      emailVerificationExpiresAt: new Date(Date.now() + 3600_000)
    });

    const origIsConfigured = mailerService.isConfigured.bind(mailerService);
    const origSendMail = mailerService.sendMail.bind(mailerService);

    try {
      // Case A: NOT_CONFIGURED
      (mailerService as any).isConfigured = () => false;
      const svc = new AuthService(repo as any);
      const r1 = await svc.resendVerificationForAuthenticatedUser('u3');
      assert.equal(r1.sent, false);
      assert.equal(r1.status, 'NOT_CONFIGURED');
      assert.equal(repo.user.emailVerificationTokenHash, existingHash);

      // Case B: TIMEOUT
      (mailerService as any).isConfigured = () => true;
      (mailerService as any).sendMail = async () => ({
        sent: false,
        configured: true,
        reason: 'Email API request timed out.'
      });
      const r2 = await svc.resendVerificationForAuthenticatedUser('u3');
      assert.equal(r2.sent, false);
      assert.equal(r2.status, 'TIMEOUT');
      assert.equal(repo.user.emailVerificationTokenHash, existingHash);

      // Case C: ACCEPTED rotates token hash and sets emailVerificationLastSentAt
      (mailerService as any).sendMail = async () => ({
        sent: true,
        configured: true,
        messageId: '<ok@mailapi>'
      });
      const r3 = await svc.resendVerificationForAuthenticatedUser('u3');
      assert.equal(r3.sent, true);
      assert.equal(r3.status, 'ACCEPTED');
      assert.notEqual(repo.user.emailVerificationTokenHash, existingHash);
      assert.ok(repo.user.emailVerificationLastSentAt instanceof Date);
    } finally {
      (mailerService as any).isConfigured = origIsConfigured;
      (mailerService as any).sendMail = origSendMail;
    }
  });

  it('4. resolveAppUrls rejects stale VITE_API_URL=https://api.rgsledger.rajivsharma.online in production', () => {
    const resolved = resolveAppUrls({
      isProd: true,
      env: {
        VITE_API_URL: 'https://api.rgsledger.rajivsharma.online',
        VITE_WEBSITE_URL: 'https://rgsledger.rajivsharma.online',
        VITE_HOSTED_CHECKOUT_URL: 'https://checkout.rgsledger.rajivsharma.online',
        VITE_DEVELOPER_PORTAL_URL: 'https://docs.rgsledger.rajivsharma.online'
      }
    });
    assert.equal(resolved.api, 'https://api.nexvrapay.online');
    assert.equal(resolved.website, 'https://nexvrapay.online');
    assert.equal(resolved.hostedCheckout, 'https://checkout.nexvrapay.online');
    assert.equal(resolved.developerPortal, 'https://docs.nexvrapay.online');
  });

  it('5. resendVerificationForAuthenticatedUser does not overwrite a concurrently verified account', async () => {
    const repo = makeFakeRepo({
      _id: 'u5',
      email: 'race@example.com',
      status: 'ACTIVE',
      emailVerified: false,
      emailVerificationTokenHash: null
    });
    const origIsConfigured = mailerService.isConfigured.bind(mailerService);
    const origSendMail = mailerService.sendMail.bind(mailerService);
    try {
      (mailerService as any).isConfigured = () => true;
      (mailerService as any).sendMail = async () => {
        // Simulate concurrent verification completing while email send is in flight
        repo.user.emailVerified = true;
        repo.user.emailVerificationTokenHash = null;
        return { sent: true, configured: true, messageId: '<ok@mailapi>' };
      };
      const svc = new AuthService(repo as any);
      const res = await svc.resendVerificationForAuthenticatedUser('u5');
      assert.equal(res.sent, false);
      assert.equal(res.status, 'ALREADY_VERIFIED');
      assert.equal(repo.user.emailVerificationTokenHash, null);
    } finally {
      (mailerService as any).isConfigured = origIsConfigured;
      (mailerService as any).sendMail = origSendMail;
    }
  });

  it('shares the in-flight lease and cooldown across both resend routes', async (t) => {
    const repo = makeFakeRepo({ _id: 'race', email: 'race@example.com', status: 'ACTIVE' });
    const service = new AuthService(repo as any);
    const otherService = new AuthService(repo as any);
    let notifyStarted!: () => void;
    let releaseSend!: () => void;
    const started = new Promise<void>((resolve) => { notifyStarted = resolve; });
    const blocked = new Promise<void>((resolve) => { releaseSend = resolve; });
    t.mock.method(mailerService, 'isConfigured', () => true);
    const send = t.mock.method(mailerService, 'sendMail', async () => {
      notifyStarted();
      await blocked;
      return { sent: true, configured: true };
    });

    const first = service.resendVerificationForAuthenticatedUser('race');
    await started;
    try {
      const parallel = await otherService.resendVerification('race@example.com');
      assert.equal(parallel.sent, false);
      assert.equal(send.mock.callCount(), 1);
    } finally {
      releaseSend();
      assert.equal((await first).status, 'ACCEPTED');
    }
    const cooldown = await otherService.resendVerificationForAuthenticatedUser('race');
    assert.equal(cooldown.status, 'RATE_LIMITED');
    assert.equal(send.mock.callCount(), 1);
  });

  it('6. requireAuth blocks unverified new merchant JWT on protected routes but allows auth exempt routes', async () => {
    const origUserFindById = (UserModel as any).findById;
    const origMerchantFindById = (MerchantModel as any).findById;
    const origVerify = security.verifyAccessToken.bind(security);

    const makeRes = () => {
      const out: { statusCode: number; body: any } = { statusCode: 200, body: null };
      return {
        out,
        status(code: number) {
          out.statusCode = code;
          return this;
        },
        json(payload: any) {
          out.body = payload;
          return this;
        }
      };
    };

    const mockChain = (doc: any) => ({ lean: async () => doc });

    try {
      (security as any).verifyAccessToken = () => ({
        userId: '507f1f77bcf86cd799439011',
        merchantId: '507f1f77bcf86cd799439012',
        email: 'new@example.com',
        role: 'MERCHANT_OWNER'
      });
      (UserModel as any).findById = () =>
        mockChain({
          _id: '507f1f77bcf86cd799439011',
          merchantId: '507f1f77bcf86cd799439012',
          email: 'new@example.com',
          role: 'MERCHANT_OWNER',
          status: 'ACTIVE',
          emailVerificationRequired: true,
          emailVerified: false
        });
      (MerchantModel as any).findById = () =>
        mockChain({
          _id: '507f1f77bcf86cd799439012',
          status: 'ACTIVE'
        });

      // Blocked: /api/v1/payments
      let nextCalled = false;
      const resPayments = makeRes();
      await requireAuth(
        { headers: { authorization: 'Bearer fake.jwt' }, baseUrl: '/api/v1', path: '/payments', method: 'GET', query: {} } as any,
        resPayments as any,
        () => { nextCalled = true; }
      );
      assert.equal(nextCalled, false);
      assert.equal(resPayments.out.statusCode, 403);
      assert.equal(resPayments.out.body?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');

      // Blocked: /api/v1/developer/keys
      nextCalled = false;
      const resKeys = makeRes();
      await requireAuth(
        { headers: { authorization: 'Bearer fake.jwt' }, baseUrl: '/api/v1/developer', path: '/keys', method: 'POST', query: {} } as any,
        resKeys as any,
        () => { nextCalled = true; }
      );
      assert.equal(nextCalled, false);
      assert.equal(resKeys.out.statusCode, 403);
      assert.equal(resKeys.out.body?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');

      // Allowed: /api/v1/auth/me
      nextCalled = false;
      const resMe = makeRes();
      await requireAuth(
        { headers: { authorization: 'Bearer fake.jwt' }, baseUrl: '/api/v1/auth', path: '/me', method: 'GET', query: {} } as any,
        resMe as any,
        () => { nextCalled = true; }
      );
      assert.equal(nextCalled, true);

      // Allowed: /api/v1/auth/resend-verification/me
      nextCalled = false;
      const resResend = makeRes();
      await requireAuth(
        { headers: { authorization: 'Bearer fake.jwt' }, baseUrl: '/api/v1/auth', path: '/resend-verification/me', method: 'POST', query: {} } as any,
        resResend as any,
        () => { nextCalled = true; }
      );
      assert.equal(nextCalled, true);
    } finally {
      (UserModel as any).findById = origUserFindById;
      (MerchantModel as any).findById = origMerchantFindById;
      (security as any).verifyAccessToken = origVerify;
    }
  });

  it('7. requireAuth allows legacy merchant JWT where emailVerificationRequired is unset', async () => {
    const origUserFindById = (UserModel as any).findById;
    const origMerchantFindById = (MerchantModel as any).findById;
    const origVerify = security.verifyAccessToken.bind(security);
    const mockChain = (doc: any) => ({ lean: async () => doc });

    try {
      (security as any).verifyAccessToken = () => ({
        userId: '507f1f77bcf86cd799439011',
        merchantId: '507f1f77bcf86cd799439012',
        email: 'legacy@example.com',
        role: 'MERCHANT_OWNER'
      });
      (UserModel as any).findById = () =>
        mockChain({
          _id: '507f1f77bcf86cd799439011',
          merchantId: '507f1f77bcf86cd799439012',
          email: 'legacy@example.com',
          role: 'MERCHANT_OWNER',
          status: 'ACTIVE',
          emailVerified: false
        });
      (MerchantModel as any).findById = () =>
        mockChain({
          _id: '507f1f77bcf86cd799439012',
          status: 'ACTIVE'
        });

      let nextCalled = false;
      const res = {
        status() { return this; },
        json() { return this; }
      };
      await requireAuth(
        { headers: { authorization: 'Bearer fake.jwt' }, baseUrl: '/api/v1', path: '/payments', method: 'GET', query: {} } as any,
        res as any,
        () => { nextCalled = true; }
      );
      assert.equal(nextCalled, true);
    } finally {
      (UserModel as any).findById = origUserFindById;
      (MerchantModel as any).findById = origMerchantFindById;
      (security as any).verifyAccessToken = origVerify;
    }
  });
});
