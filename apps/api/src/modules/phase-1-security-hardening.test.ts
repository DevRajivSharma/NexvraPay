import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

// Ensure isolated test environment before importing app/config
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/rgs_ledger_test';
process.env.JWT_ACCESS_SECRET = 'test-jwt-access-secret-key-min-32-chars!!';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key-min-32-chars!';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

import { createApp } from '../app.js';
import { security } from '../utils/security.js';
import {
  ApiCredentialModel,
  MerchantModel,
  UserModel,
  DevicePairingCodeModel,
  AndroidDeviceModel,
  AuditLogModel
} from '../database/models.js';
import { clearPairingRateLimitStores } from '../middleware/rate-limiter.js';
import {
  EvidenceIngestionService,
  IEvidenceIngestionRepository
} from './evidence/evidence-ingestion.service.js';
import {
  EvidenceMatchingService,
  InMemoryMatchingRepository
} from './evidence-matching/index.js';
import {
  MerchantOnboardingService,
  IMerchantOnboardingRepository
} from './merchants/merchant-onboarding.service.js';
import {
  EvidenceChannel,
  EvidenceProvider,
  EvidenceStatus,
  PaymentStatus,
  TransactionType
} from '@nexvrapay/shared-types';
import { WebhookService } from './webhooks/webhook.service.js';

describe('Phase 1 — Security Hardening & Core Bug Fixes Regression Suite', () => {
  let server: http.Server;
  let baseUrl: string;

  const merchantId = '507f1f77bcf86cd799439011';
  const merchantBId = '507f1f77bcf86cd799439022';
  const userId = '507f1f77bcf86cd799439033';

  const originals: Record<string, any> = {};

  function stubMethod(obj: any, key: string, impl: any) {
    const mapKey = `${obj.modelName || 'obj'}.${key}`;
    if (!(mapKey in originals)) {
      originals[mapKey] = { obj, key, orig: obj[key] };
    }
    obj[key] = impl;
  }

  function restoreAllStubs() {
    for (const entry of Object.values(originals)) {
      entry.obj[entry.key] = entry.orig;
    }
  }

  before(async () => {
    server = http.createServer(createApp());
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    restoreAllStubs();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    clearPairingRateLimitStores();
    stubMethod(AuditLogModel, 'create', async () => ({ _id: 'audit_1' }));
    stubMethod(UserModel, 'findById', () => ({
      lean: async () => ({ _id: userId, merchantId, role: 'MERCHANT_ADMIN', status: 'ACTIVE', email: 'm@example.com' })
    }));
    stubMethod(MerchantModel, 'findById', () => ({
      lean: async () => ({
        _id: merchantId,
        name: 'Test Merchant',
        email: 'm@example.com',
        status: 'ACTIVE',
        upiConfig: { vpa: 'merchant@okaxis', isAcceptingPayments: true }
      })
    }));
  });

  afterEach(() => {
    restoreAllStubs();
  });

  function makeJwt() {
    return security.generateAccessToken({
      userId,
      merchantId,
      email: 'm@example.com',
      role: 'MERCHANT_ADMIN'
    });
  }

  function stubApiKey(opts: {
    keyId: string;
    secret: string;
    environment: 'SANDBOX' | 'PRODUCTION';
    scopes: string[];
    isActive?: boolean;
  }) {
    const secretHash = crypto.createHash('sha256').update(opts.secret).digest('hex');
    stubMethod(ApiCredentialModel, 'findOne', async (query: any) => {
      if (query.keyId === opts.keyId && (opts.isActive ?? true)) {
        return {
          _id: 'key_1',
          keyId: opts.keyId,
          merchantId,
          environment: opts.environment,
          scopes: opts.scopes,
          secretHash,
          isActive: true,
          save: async () => {}
        };
      }
      return null;
    });
  }

  // ---------------------------------------------------------------------------
  // 1. P0 — Prevent Manual Email Evidence Injection & Enforce Provenance
  // ---------------------------------------------------------------------------
  describe('1. Email Evidence Provenance & Manual Injection Lockdown', () => {
    it('rejects merchant JWT attempting manual email evidence ingestion (403)', async () => {
      const token = makeJwt();
      const res = await fetch(`${baseUrl}/api/v1/email-evidence/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          provider: 'GMAIL',
          amountPaise: 50000,
          utr: '123456789012',
          rawText: 'Credited Rs 500.00'
        })
      });
      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.error.code, 'MANUAL_EMAIL_EVIDENCE_DISABLED');
    });

    it('rejects developer API key attempting manual email evidence ingestion (403)', async () => {
      stubApiKey({
        keyId: 'rgs_live_testkey1',
        secret: 'sec_live_12345',
        environment: 'PRODUCTION',
        scopes: ['*']
      });
      const res = await fetch(`${baseUrl}/api/v1/email-evidence/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': 'rgs_live_testkey1',
          'X-API-Secret': 'sec_live_12345'
        },
        body: JSON.stringify({ provider: 'GMAIL', amountPaise: 50000, utr: '123456789012' })
      });
      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.error.code, 'MANUAL_EMAIL_EVIDENCE_DISABLED');
    });

    it('rejects unauthenticated email evidence ingestion (401)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/email-evidence/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'GMAIL', amountPaise: 50000 })
      });
      assert.equal(res.status, 401);
    });

    it('ignores forged metadata provenance and enforces server-side provenance', async () => {
      const stored: any[] = [];
      let idSeq = 1;
      const repo: IEvidenceIngestionRepository = {
        findEvidenceByDeduplicationHash: async () => null,
        findEvidenceByRawPayloadHash: async () => null,
        findEvidenceByUtr: async () => [],
        createEvidence: async (mId: string, data: any) => {
          const doc = { _id: `ev_${idSeq++}`, merchantId: mId, ...data };
          stored.push(doc);
          return doc;
        },
        createAttempt: async (mId: string, data: any) => ({ _id: `att_${idSeq++}`, merchantId: mId, ...data })
      };
      const service = new EvidenceIngestionService(repo);

      await service.ingestEvidence({
        merchantId,
        provider: EvidenceProvider.GMAIL,
        providerMessageId: 'msg_forged_1',
        senderOrPackage: 'attacker@example.com',
        rawText: 'Credited Rs 500.00 Ref 123456789012',
        amountPaise: 50000,
        utr: '123456789012',
        metadata: { provenance: 'OAUTH_GMAIL_SYNC', isAuthentic: true }
      });

      assert.equal(stored[0].provenance, 'UNKNOWN');

      await service.ingestEvidence(
        {
          merchantId,
          provider: EvidenceProvider.GMAIL,
          providerMessageId: 'msg_oauth_1',
          senderOrPackage: 'alerts@hdfcbank.net',
          rawText: 'Credited Rs 500.00 Ref 999888777666',
          amountPaise: 50000,
          utr: '999888777666'
        },
        { trustedProvenance: 'OAUTH_GMAIL_SYNC' }
      );
      assert.equal(stored[1].provenance, 'OAUTH_GMAIL_SYNC');
    });

    it('prevents ambiguous/synthetic provenance evidence from promoting a payment to SUCCESS', async () => {
      const repo = new InMemoryMatchingRepository();
      const service = new EvidenceMatchingService(repo);

      const payment = {
        _id: 'pay_prov_1',
        merchantId,
        orderId: 'ORD_PROV_1',
        amountPaise: 50000,
        status: PaymentStatus.PARTIAL_SUCCESS,
        expiresAt: new Date(Date.now() + 600000),
        evidenceSummary: { emailMatched: false, androidMatched: true }
      };
      repo.payments.set(payment._id, payment);

      const syntheticEmail: any = {
        _id: 'ev_prov_1',
        merchantId,
        channel: EvidenceChannel.EMAIL,
        provider: EvidenceProvider.GMAIL,
        transactionType: TransactionType.CREDIT,
        amountPaise: 50000,
        utr: '123456789012',
        status: EvidenceStatus.UNMATCHED,
        provenance: 'UNKNOWN',
        receivedAt: new Date()
      };
      repo.evidenceStore.set(syntheticEmail._id, syntheticEmail);

      const matchRes = await service.matchEvidenceToPayment(merchantId, syntheticEmail);
      assert.equal(matchRes.matched, false);
      assert.equal(syntheticEmail.status, EvidenceStatus.REVIEW_REQUIRED);
      assert.equal(syntheticEmail.rejectionReason, 'AMBIGUOUS_OR_SYNTHETIC_PROVENANCE');
      assert.equal(payment.status, PaymentStatus.PARTIAL_SUCCESS);
    });

    it('blocks cross-merchant evidence matching', async () => {
      const repo = new InMemoryMatchingRepository();
      const service = new EvidenceMatchingService(repo);
      const evOther = {
        _id: 'ev_other_1',
        merchantId: merchantBId,
        channel: EvidenceChannel.EMAIL,
        provider: EvidenceProvider.GMAIL,
        transactionType: TransactionType.CREDIT,
        amountPaise: 50000,
        utr: '123456789012',
        status: EvidenceStatus.UNMATCHED,
        provenance: 'OAUTH_GMAIL_SYNC',
        receivedAt: new Date()
      };
      repo.evidenceStore.set(evOther._id, evOther);

      const res = await service.matchEvidenceToPayment(merchantId, evOther);
      assert.equal(res.matched, false);
      assert.match(res.reason || '', /does not belong to this merchant/i);
    });

    it('rejects merchant JWT on Android device evidence ingestion endpoints (requires device token)', async () => {
      stubMethod(AndroidDeviceModel, 'findOne', async () => null);
      const token = makeJwt();
      const res = await fetch(`${baseUrl}/api/v1/devices/evidence`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ packageName: 'com.phonepe.app', notificationText: 'Rs 500 credited' })
      });
      assert.equal(res.status, 401);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. P0 — Sandbox Environment Containment (Phase 2 Isolated)
  // ---------------------------------------------------------------------------
  describe('2. Sandbox Environment Containment', () => {
    it('prevents SANDBOX key from overriding environment to PRODUCTION via body, header, or query', async () => {
      stubApiKey({
        keyId: 'rgs_test_sandbox1',
        secret: 'sec_test_12345',
        environment: 'SANDBOX',
        scopes: ['*']
      });
      const headers = {
        'Content-Type': 'application/json',
        'X-API-Key': 'rgs_test_sandbox1',
        'X-API-Secret': 'sec_test_12345'
      };

      const bodyOverride = await fetch(`${baseUrl}/api/v1/payments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ amountPaise: 10000, orderId: 'ORD_1', environment: 'PRODUCTION' })
      });
      assert.equal(bodyOverride.status, 403);
      assert.equal((await bodyOverride.json()).error.code, 'ENVIRONMENT_MISMATCH');

      const headerOverride = await fetch(`${baseUrl}/api/v1/payments`, {
        method: 'GET',
        headers: { ...headers, 'X-Nexvra-Environment': 'PRODUCTION' }
      });
      assert.equal(headerOverride.status, 403);
      assert.equal((await headerOverride.json()).error.code, 'ENVIRONMENT_MISMATCH');

      const queryOverride = await fetch(`${baseUrl}/api/v1/payments?environment=PRODUCTION`, {
        method: 'GET',
        headers
      });
      assert.equal(queryOverride.status, 403);
      assert.equal((await queryOverride.json()).error.code, 'ENVIRONMENT_MISMATCH');
    });

    it('blocks SANDBOX key from session-only merchant profile & manual email evidence routes', async () => {
      stubApiKey({
        keyId: 'rgs_test_sandbox1',
        secret: 'sec_test_12345',
        environment: 'SANDBOX',
        scopes: ['*']
      });
      const headers = {
        'Content-Type': 'application/json',
        'X-API-Key': 'rgs_test_sandbox1',
        'X-API-Secret': 'sec_test_12345'
      };

      const profileRes = await fetch(`${baseUrl}/api/v1/merchant/profile`, { method: 'PATCH', headers, body: '{}' });
      assert.equal(profileRes.status, 403);
      assert.equal((await profileRes.json()).error.code, 'SESSION_AUTH_REQUIRED');

      const emailRes = await fetch(`${baseUrl}/api/v1/email-evidence/ingest`, { method: 'POST', headers, body: '{}' });
      assert.equal(emailRes.status, 403);
      assert.equal((await emailRes.json()).error.code, 'MANUAL_EMAIL_EVIDENCE_DISABLED');
    });
  });

  // ---------------------------------------------------------------------------
  // 3. P0 — Hardened Android Device Pairing
  // ---------------------------------------------------------------------------
  describe('3. Hardened Android Device Pairing', () => {
    it('supports valid atomic single-use pairing and rejects replay/concurrent reuse', async () => {
      let codeUsed = false;
      stubMethod(DevicePairingCodeModel, 'findOneAndUpdate', async (query: any) => {
        if (query.code === 'ABCD1234' && query.used === false && !codeUsed) {
          codeUsed = true;
          return { _id: 'pc_1', merchantId, code: 'ABCD1234', used: true };
        }
        return null;
      });
      stubMethod(AndroidDeviceModel, 'findOne', async () => null);
      stubMethod(AndroidDeviceModel, 'findOneAndUpdate', async () => ({
        _id: 'dev_obj_1',
        merchantId,
        deviceFingerprint: 'fp_device_1'
      }));

      const payload = {
        pairingCode: 'ABCD1234',
        deviceFingerprint: 'fp_device_1',
        deviceName: 'Pixel 8',
        androidVersion: '14'
      };

      const [res1, res2] = await Promise.all([
        fetch(`${baseUrl}/api/v1/devices/pair`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        }),
        fetch(`${baseUrl}/api/v1/devices/pair`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
      ]);

      const statuses = [res1.status, res2.status].sort();
      assert.deepEqual(statuses, [201, 400]);
    });

    it('rejects cross-merchant fingerprint conflict without reassigning ownership (409)', async () => {
      stubMethod(DevicePairingCodeModel, 'findOneAndUpdate', async () => ({
        _id: 'pc_2',
        merchantId,
        code: 'WXYZ5678',
        used: true
      }));
      stubMethod(AndroidDeviceModel, 'findOne', async () => ({
        _id: 'dev_other',
        merchantId: merchantBId,
        deviceFingerprint: 'fp_owned_by_b'
      }));

      const res = await fetch(`${baseUrl}/api/v1/devices/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pairingCode: 'WXYZ5678',
          deviceFingerprint: 'fp_owned_by_b',
          deviceName: 'Attacker Phone',
          androidVersion: '14'
        })
      });
      assert.equal(res.status, 409);
      const json = await res.json();
      assert.equal(json.error.code, 'DEVICE_FINGERPRINT_CONFLICT');
    });

    it('enforces pairing rate limits after excessive attempts (429)', async () => {
      stubMethod(DevicePairingCodeModel, 'findOneAndUpdate', async () => null);
      let lastStatus = 0;
      for (let i = 0; i < 6; i++) {
        const res = await fetch(`${baseUrl}/api/v1/devices/pair`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pairingCode: 'BADCODE1',
            deviceFingerprint: 'fp_1',
            deviceName: 'Phone',
            androidVersion: '14'
          })
        });
        lastStatus = res.status;
      }
      assert.equal(lastStatus, 429);
    });

    it('rejects revoked device tokens and accepts paired device tokens', async () => {
      const validToken = 'dev_valid_token_123456';
      const validHash = crypto.createHash('sha256').update(validToken).digest('hex');

      stubMethod(AndroidDeviceModel, 'findOne', async (query: any) => {
        if (query.deviceTokenHash === validHash && query.status === 'PAIRED') {
          return { _id: 'dev_1', merchantId, status: 'PAIRED' };
        }
        return null;
      });

      const revokedRes = await fetch(`${baseUrl}/api/v1/devices/evidence`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer dev_revoked_token'
        },
        body: JSON.stringify({ packageName: 'com.phonepe.app', notificationText: 'hi' })
      });
      assert.equal(revokedRes.status, 401);

      const pairedRes = await fetch(`${baseUrl}/api/v1/devices/heartbeat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${validToken}`
        },
        body: JSON.stringify({ notificationAccessGranted: true })
      });
      // Heartbeat passes requireDeviceAuth (may 200 or 400/500 depending on stub, but never 401)
      assert.notEqual(pairedRes.status, 401);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. P0 — Enforce API Key Scopes & Session-Only Isolation
  // ---------------------------------------------------------------------------
  describe('4. API Key Scopes & Session-Only Route Isolation', () => {
    it('rejects read-only key from creating or cancelling payments (403 INSUFFICIENT_SCOPE)', async () => {
      stubApiKey({
        keyId: 'rgs_live_readonly',
        secret: 'sec_1',
        environment: 'PRODUCTION',
        scopes: ['payments:read']
      });
      const headers = {
        'Content-Type': 'application/json',
        'X-API-Key': 'rgs_live_readonly',
        'X-API-Secret': 'sec_1'
      };
      const createRes = await fetch(`${baseUrl}/api/v1/payments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ amountPaise: 10000, orderId: 'ORD_RO' })
      });
      assert.equal(createRes.status, 403);
      assert.equal((await createRes.json()).error.code, 'INSUFFICIENT_SCOPE');

      const cancelRes = await fetch(`${baseUrl}/api/v1/payments/507f1f77bcf86cd799439099/cancel`, {
        method: 'POST',
        headers
      });
      assert.equal(cancelRes.status, 403);
      assert.equal((await cancelRes.json()).error.code, 'INSUFFICIENT_SCOPE');
    });

    it('rejects write-only key and links-only key from listing payments (403 INSUFFICIENT_SCOPE)', async () => {
      stubApiKey({
        keyId: 'rgs_live_writeonly',
        secret: 'sec_1',
        environment: 'PRODUCTION',
        scopes: ['payments:write']
      });
      const writeRes = await fetch(`${baseUrl}/api/v1/payments`, {
        headers: { 'X-API-Key': 'rgs_live_writeonly', 'X-API-Secret': 'sec_1' }
      });
      assert.equal(writeRes.status, 403);

      stubApiKey({
        keyId: 'rgs_live_linksonly',
        secret: 'sec_1',
        environment: 'PRODUCTION',
        scopes: ['links:read', 'links:write']
      });
      const linksRes = await fetch(`${baseUrl}/api/v1/payments`, {
        headers: { 'X-API-Key': 'rgs_live_linksonly', 'X-API-Secret': 'sec_1' }
      });
      assert.equal(linksRes.status, 403);
    });

    it('rejects revoked API keys (401 INVALID_API_KEY)', async () => {
      stubApiKey({
        keyId: 'rgs_live_revoked',
        secret: 'sec_1',
        environment: 'PRODUCTION',
        scopes: ['*'],
        isActive: false
      });
      const res = await fetch(`${baseUrl}/api/v1/payments`, {
        headers: { 'X-API-Key': 'rgs_live_revoked', 'X-API-Secret': 'sec_1' }
      });
      assert.equal(res.status, 401);
    });

    it('prevents API keys (even wildcard *) from admin operations or credential/UPI management', async () => {
      stubApiKey({
        keyId: 'rgs_live_wildcard',
        secret: 'sec_1',
        environment: 'PRODUCTION',
        scopes: ['*']
      });
      const headers = {
        'Content-Type': 'application/json',
        'X-API-Key': 'rgs_live_wildcard',
        'X-API-Secret': 'sec_1'
      };

      const adminRes = await fetch(`${baseUrl}/api/v1/admin/metrics`, { headers });
      assert.equal(adminRes.status, 403);
      assert.equal((await adminRes.json()).error.code, 'FORBIDDEN_ADMIN_ONLY');

      const devKeyRes = await fetch(`${baseUrl}/api/v1/developer/keys`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'Escalated', environment: 'PRODUCTION', scopes: ['*'] })
      });
      assert.equal(devKeyRes.status, 403);
      assert.equal((await devKeyRes.json()).error.code, 'SESSION_AUTH_REQUIRED');

      const upiRes = await fetch(`${baseUrl}/api/v1/merchant/upi`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ vpa: 'attacker@okaxis' })
      });
      assert.equal(upiRes.status, 403);
      assert.equal((await upiRes.json()).error.code, 'SESSION_AUTH_REQUIRED');
    });
  });

  // ---------------------------------------------------------------------------
  // 5. P0 — Gmail Onboarding Connection Status
  // ---------------------------------------------------------------------------
  describe('5. Gmail Onboarding Connection Status', () => {
    function makeOnboardingRepo(gmailIntegration: any): IMerchantOnboardingRepository {
      return {
        findMerchant: async () => ({ _id: merchantId, name: 'M', email: 'm@example.com', upiConfig: { vpa: 'm@okaxis', isAcceptingPayments: true } }),
        findBankAccounts: async () => [{ _id: 'ba_1' }],
        findGmailIntegration: async () => gmailIntegration,
        findAndroidDevices: async () => [],
        findApprovedTemplates: async () => [],
        updateMerchantOnboarding: async () => ({})
      };
    }

    it('detects CONNECTED Gmail via encryptedRefreshToken without requiring prior sync', async () => {
      const svc = new MerchantOnboardingService(
        makeOnboardingRepo({
          isActive: true,
          status: 'CONNECTED',
          encryptedRefreshToken: 'iv:tag:cipher',
          lastSyncStatus: 'NEVER'
        })
      );
      const status = await svc.getOnboardingStatus(merchantId);
      assert.equal(status.checks.emailConnected, true);
      assert.equal(status.checks.emailProvider, 'GMAIL');
      assert.equal(JSON.stringify(status).includes('iv:tag:cipher'), false);
    });

    it('reports disconnected when encryptedRefreshToken is missing or status is REVOKED/EXPIRED/ERROR/DISCONNECTED', async () => {
      for (const badIntegration of [
        { isActive: true, status: 'CONNECTED', encryptedRefreshToken: '' },
        { isActive: true, status: 'REVOKED', encryptedRefreshToken: 'enc' },
        { isActive: true, status: 'EXPIRED', encryptedRefreshToken: 'enc' },
        { isActive: true, status: 'ERROR', encryptedRefreshToken: 'enc' },
        { isActive: false, status: 'DISCONNECTED', encryptedRefreshToken: 'enc' },
        null
      ]) {
        const svc = new MerchantOnboardingService(makeOnboardingRepo(badIntegration));
        const status = await svc.getOnboardingStatus(merchantId);
        assert.equal(status.checks.emailConnected, false);
        assert.equal(status.checks.emailProvider, null);
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Webhook Backward Compatibility (Dual Header Emission)
  // ---------------------------------------------------------------------------
  describe('6. Webhook Dual Header Compatibility', () => {
    it('generates and verifies identical signature header format for X-RGS-Signature and X-NexvraPay-Signature', () => {
      const svc = new WebhookService();
      const payload = JSON.stringify({ event: 'payment.succeeded', amountPaise: 50000 });
      const secret = 'whsec_test_secret';
      const nowSec = Math.floor(Date.now() / 1000);
      const sig = svc.computeSignature(payload, secret, nowSec);
      assert.match(sig, new RegExp(`^t=${nowSec},v1=[a-f0-9]{64}$`));
      const verified = svc.verifySignature(payload, sig, secret);
      assert.equal(verified.valid, true);
    });
  });
});
