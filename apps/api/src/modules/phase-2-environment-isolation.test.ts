import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://localhost:27017/rgs_ledger_test';
process.env.JWT_ACCESS_SECRET = 'test-jwt-access-secret-key-min-32-chars!!';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key-min-32-chars!';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

import { createApp } from '../app.js';
import {
  ApiCredentialModel,
  AuditLogModel,
  MerchantModel,
  OutboxEventModel,
  PaymentRequestModel,
  UserModel,
  WebhookDeliveryModel,
  WebhookEndpointModel,
  WebhookEventModel
} from '../database/models.js';
import { PaymentService, IPaymentRepository } from './payments/index.js';
import {
  EvidenceMatchingService,
  InMemoryMatchingRepository
} from './evidence-matching/index.js';
import { BackgroundJobService } from './background-jobs/index.js';
import { MerchantAnalyticsService } from './merchants/merchant-analytics.service.js';
import { SandboxSimulationService } from './sandbox/sandbox-simulation.service.js';
import {
  EvidenceChannel,
  EvidenceProvider,
  EvidenceStatus,
  PaymentStatus,
  TransactionType
} from '@nexvrapay/shared-types';
import { runEnvironmentMigration } from '../../../../infrastructure/scripts/migrate-environment-isolation.js';

describe('Phase 2 — Complete Sandbox & Production Environment Isolation', () => {
  let server: http.Server;
  let baseUrl: string;

  const merchantId = '507f1f77bcf86cd799439011';
  const userId = '507f1f77bcf86cd799439033';
  const originals: Record<string, any> = {};

  function stubMethod(obj: any, key: string, impl: any) {
    const mapKey = `${obj.modelName || obj.name || 'obj'}.${key}`;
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
    stubMethod(AuditLogModel, 'create', async () => ({ _id: 'audit_1' }));
    stubMethod(WebhookEventModel, 'create', async (doc: any) => ({ _id: 'whe_stub', ...doc, save: async () => {} }));
    stubMethod(WebhookEndpointModel, 'find', async () => []);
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

  function stubApiKey(opts: {
    keyId: string;
    secret: string;
    environment: any;
    scopes: string[];
  }) {
    const secretHash = crypto.createHash('sha256').update(opts.secret).digest('hex');
    stubMethod(ApiCredentialModel, 'findOne', async (query: any) => {
      if (query.keyId === opts.keyId) {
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
  // 1. API Key Environment Resolution & Prefix Consistency
  // ---------------------------------------------------------------------------
  describe('1. API Key Environment Resolution & Consistency', () => {
    it('rejects missing, unknown, or prefix-mismatched API key environment (401 INVALID_ENVIRONMENT)', async () => {
      stubApiKey({
        keyId: 'rgs_test_mismatch',
        secret: 'sec_1',
        environment: 'PRODUCTION', // Mismatch!
        scopes: ['*']
      });
      const resMismatch = await fetch(`${baseUrl}/api/v1/payments`, {
        headers: { 'X-API-Key': 'rgs_test_mismatch', 'X-API-Secret': 'sec_1' }
      });
      assert.equal(resMismatch.status, 401);
      assert.equal((await resMismatch.json()).error.code, 'INVALID_ENVIRONMENT');

      stubApiKey({
        keyId: 'rgs_live_unknown',
        secret: 'sec_1',
        environment: undefined,
        scopes: ['*']
      });
      const resMissing = await fetch(`${baseUrl}/api/v1/payments`, {
        headers: { 'X-API-Key': 'rgs_live_unknown', 'X-API-Secret': 'sec_1' }
      });
      assert.equal(resMissing.status, 401);
      assert.equal((await resMissing.json()).error.code, 'INVALID_ENVIRONMENT');
    });

    it('rejects SANDBOX key attempting to access PRODUCTION-only /sandbox/simulate with PRODUCTION key', async () => {
      stubApiKey({
        keyId: 'rgs_live_prod1',
        secret: 'sec_1',
        environment: 'PRODUCTION',
        scopes: ['*']
      });
      const res = await fetch(`${baseUrl}/api/v1/sandbox/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': 'rgs_live_prod1',
          'X-API-Secret': 'sec_1'
        },
        body: JSON.stringify({ paymentId: 'pay_1', scenario: 'DUAL_SOURCE_SUCCESS' })
      });
      assert.equal(res.status, 403);
      assert.equal((await res.json()).error.code, 'SANDBOX_ONLY_OPERATION');
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Payment Engine & Idempotency Environment Isolation
  // ---------------------------------------------------------------------------
  describe('2. Payment Engine & Idempotency Isolation', () => {
    it('allows same orderId and idempotencyKey in SANDBOX and PRODUCTION without collision, and uses non-payable sandbox URI', async () => {
      const store: any[] = [];
      let idSeq = 1;
      const repo: IPaymentRepository = {
        create: async (mId, data, env = 'PRODUCTION') => {
          const doc = { _id: `pay_${idSeq++}`, merchantId: mId, environment: env, ...data, createdAt: new Date(), updatedAt: new Date() };
          store.push(doc);
          return doc;
        },
        findById: async (mId, pId, env = 'PRODUCTION') =>
          store.find((p) => p._id === pId && p.merchantId === mId && p.environment === env) || null,
        findByIdempotencyKey: async (mId, key, env = 'PRODUCTION') =>
          store.find((p) => p.merchantId === mId && p.environment === env && p.idempotencyKey === key) || null,
        findByOrderId: async (mId, orderId, env = 'PRODUCTION') =>
          store.find((p) => p.merchantId === mId && p.environment === env && p.orderId === orderId) || null,
        listByMerchant: async (mId, filter) => {
          const items = store.filter((p) => p.merchantId === mId && p.environment === (filter?.environment || 'PRODUCTION'));
          return { items, total: items.length };
        },
        updateStatus: async (mId, pId, status, env = 'PRODUCTION') => {
          const doc = store.find((p) => p._id === pId && p.merchantId === mId && p.environment === env);
          if (doc) doc.status = status;
          return doc || null;
        }
      };

      // Merchant WITHOUT UPI VPA configured
      const svc = new PaymentService(repo, async () => ({
        _id: merchantId,
        name: 'No-UPI Merchant',
        upiConfig: { isAcceptingPayments: true }
      }));

      // SANDBOX succeeds without UPI VPA
      const sbx = await svc.createPayment(merchantId, { amountPaise: 50000, orderId: 'ORD_SHARED', idempotencyKey: 'idem_1' }, 'SANDBOX');
      assert.equal(sbx.payment.environment, 'SANDBOX');
      assert.ok(sbx.payment.upiUri.startsWith('sandbox://'));
      assert.equal(sbx.payment.merchantVpa, 'sandbox@nexvrapay.test');

      // PRODUCTION fails without UPI VPA
      await assert.rejects(
        () => svc.createPayment(merchantId, { amountPaise: 50000, orderId: 'ORD_SHARED', idempotencyKey: 'idem_1' }, 'PRODUCTION'),
        /UPI ID/i
      );

      // PRODUCTION with UPI VPA succeeds with the SAME orderId & idempotencyKey
      const prodSvc = new PaymentService(repo, async () => ({
        _id: merchantId,
        name: 'UPI Merchant',
        upiConfig: { vpa: 'real@okaxis', isAcceptingPayments: true }
      }));
      const prod = await prodSvc.createPayment(merchantId, { amountPaise: 50000, orderId: 'ORD_SHARED', idempotencyKey: 'idem_1' }, 'PRODUCTION');
      assert.equal(prod.payment.environment, 'PRODUCTION');
      assert.ok(prod.payment.upiUri.startsWith('upi://pay'));

      // Cross-environment retrieval/cancellation fails
      await assert.rejects(() => svc.getPayment(merchantId, prod.payment.id, 'SANDBOX'), /not found/i);
      await assert.rejects(() => prodSvc.cancelPayment(merchantId, sbx.payment.id, 'PRODUCTION'), /not found/i);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Evidence Provenance & Matching Isolation
  // ---------------------------------------------------------------------------
  describe('3. Evidence & Matching Environment Isolation', () => {
    it('prevents SANDBOX evidence from matching PRODUCTION payment and vice versa', async () => {
      const repo = new InMemoryMatchingRepository();
      const matcher = new EvidenceMatchingService(repo);

      const prodPayment = {
        _id: 'pay_prod_1',
        merchantId,
        environment: 'PRODUCTION',
        orderId: 'ORD_P1',
        amountPaise: 50000,
        status: PaymentStatus.PENDING,
        expiresAt: new Date(Date.now() + 600000),
        evidenceSummary: { hasEmailEvidence: false, hasAndroidEvidence: false }
      };
      repo.payments.set(prodPayment._id, prodPayment);

      const sbxPayment = {
        _id: 'pay_sbx_1',
        merchantId,
        environment: 'SANDBOX',
        orderId: 'ORD_S1',
        amountPaise: 50000,
        status: PaymentStatus.PENDING,
        expiresAt: new Date(Date.now() + 600000),
        evidenceSummary: { hasEmailEvidence: false, hasAndroidEvidence: false }
      };
      repo.payments.set(sbxPayment._id, sbxPayment);

      // SANDBOX evidence cannot match PRODUCTION payment (even if amount matches)
      const sbxEv = {
        _id: 'ev_sbx_1',
        merchantId,
        environment: 'SANDBOX',
        channel: EvidenceChannel.EMAIL,
        provider: EvidenceProvider.GMAIL,
        transactionType: TransactionType.CREDIT,
        amountPaise: 50000,
        utr: 'SBX1234567890',
        status: EvidenceStatus.UNMATCHED,
        provenance: 'SANDBOX_SIMULATION',
        receivedAt: new Date()
      };
      repo.evidenceStore.set(sbxEv._id, sbxEv);

      const res1 = await matcher.matchEvidenceToPayment(merchantId, sbxEv);
      assert.equal(res1.matched, true);
      assert.equal(res1.paymentRequestId, 'pay_sbx_1');
      assert.equal(prodPayment.status, PaymentStatus.PENDING);

      // PRODUCTION evidence cannot match SANDBOX payment
      const prodEv = {
        _id: 'ev_prod_1',
        merchantId,
        environment: 'PRODUCTION',
        channel: EvidenceChannel.ANDROID,
        provider: EvidenceProvider.ANDROID_COMPANION,
        transactionType: TransactionType.CREDIT,
        amountPaise: 50000,
        utr: '999988887777',
        status: EvidenceStatus.UNMATCHED,
        provenance: 'ANDROID_COMPANION_DEVICE',
        receivedAt: new Date()
      };
      repo.evidenceStore.set(prodEv._id, prodEv);

      const res2 = await matcher.matchEvidenceToPayment(merchantId, prodEv);
      assert.equal(res2.matched, true);
      assert.equal(res2.paymentRequestId, 'pay_prod_1');
      assert.equal(sbxPayment.status, PaymentStatus.PARTIAL_SUCCESS);
      assert.equal(prodPayment.status, PaymentStatus.PARTIAL_SUCCESS);
    });

    it('requires BOTH simulated channels for SANDBOX SUCCESS', async () => {
      const repo = new InMemoryMatchingRepository();
      const matcher = new EvidenceMatchingService(repo);
      const sbxPayment = {
        _id: 'pay_sbx_dual',
        merchantId,
        environment: 'SANDBOX',
        orderId: 'ORD_DUAL',
        amountPaise: 25000,
        status: PaymentStatus.PENDING,
        expiresAt: new Date(Date.now() + 600000),
        evidenceSummary: { hasEmailEvidence: false, hasAndroidEvidence: false }
      };
      repo.payments.set(sbxPayment._id, sbxPayment);

      const evEmail = {
        _id: 'ev_e1',
        merchantId,
        environment: 'SANDBOX',
        channel: EvidenceChannel.EMAIL,
        provider: EvidenceProvider.GMAIL,
        transactionType: TransactionType.CREDIT,
        amountPaise: 25000,
        utr: 'SBXDUAL000001',
        status: EvidenceStatus.UNMATCHED,
        provenance: 'SANDBOX_SIMULATION',
        receivedAt: new Date()
      };
      const evAndroid = {
        _id: 'ev_a1',
        merchantId,
        environment: 'SANDBOX',
        channel: EvidenceChannel.ANDROID,
        provider: EvidenceProvider.ANDROID_COMPANION,
        transactionType: TransactionType.CREDIT,
        amountPaise: 25000,
        utr: 'SBXDUAL000001',
        status: EvidenceStatus.UNMATCHED,
        provenance: 'SANDBOX_SIMULATION',
        receivedAt: new Date()
      };
      repo.evidenceStore.set(evEmail._id, evEmail);
      repo.evidenceStore.set(evAndroid._id, evAndroid);

      await matcher.matchEvidenceToPayment(merchantId, evEmail);
      assert.equal(sbxPayment.status, PaymentStatus.PARTIAL_SUCCESS);

      await matcher.matchEvidenceToPayment(merchantId, evAndroid);
      assert.equal(sbxPayment.status, PaymentStatus.SUCCESS);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Checkout Environment & Public Simulation Token Verification
  // ---------------------------------------------------------------------------
  describe('4. Hosted Checkout Environment & Simulation Security', () => {
    it('returns non-payable sandbox checkout with simulationToken and rejects simulation on PRODUCTION checkout', async () => {
      const sbxId = '507f1f77bcf86cd799439081';
      const prodId = '507f1f77bcf86cd799439082';
      stubMethod(PaymentRequestModel, 'findOne', async (query: any) => {
        if (query.checkoutReference === 'chk_sbx_1') {
          return {
            _id: sbxId,
            merchantId,
            environment: 'SANDBOX',
            checkoutReference: 'chk_sbx_1',
            merchantName: 'Test Merchant (Test Mode)',
            orderId: 'ORD_CHK_S1',
            amountPaise: 10000,
            upiUri: 'sandbox://nexvrapay.test/pay?ref=chk_sbx_1',
            qrDataUrl: 'data:image/svg+xml;base64,abc',
            status: PaymentStatus.PENDING,
            expiresAt: new Date(Date.now() + 600000),
            save: async () => {}
          };
        }
        if (query.checkoutReference === 'chk_prod_1') {
          return {
            _id: prodId,
            merchantId,
            environment: 'PRODUCTION',
            checkoutReference: 'chk_prod_1',
            merchantName: 'Real Merchant',
            orderId: 'ORD_CHK_P1',
            amountPaise: 10000,
            upiUri: 'upi://pay?pa=real@okaxis&pn=Real&am=100.00&cu=INR&tr=ORD_CHK_P1',
            qrDataUrl: 'data:image/png;base64,abc',
            status: PaymentStatus.PENDING,
            expiresAt: new Date(Date.now() + 600000),
            save: async () => {}
          };
        }
        return null;
      });

      const sbxRes = await fetch(`${baseUrl}/api/v1/checkout/chk_sbx_1`);
      assert.equal(sbxRes.status, 200);
      const sbxJson = await sbxRes.json();
      assert.equal(sbxJson.data.environment, 'SANDBOX');
      assert.equal(sbxJson.data.isSandbox, true);
      assert.ok(sbxJson.data.simulationToken);
      assert.ok(sbxJson.data.intentLinks.gpay.startsWith('sandbox://'));

      const prodRes = await fetch(`${baseUrl}/api/v1/checkout/chk_prod_1`);
      assert.equal(prodRes.status, 200);
      const prodJson = await prodRes.json();
      assert.equal(prodJson.data.environment, 'PRODUCTION');
      assert.equal(prodJson.data.isSandbox, false);
      assert.equal(prodJson.data.simulationToken, undefined);

      // Public simulate rejected on PRODUCTION session
      const simProd = await fetch(`${baseUrl}/api/v1/checkout/chk_prod_1/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario: 'DUAL_SOURCE_SUCCESS',
          simulationToken: SandboxSimulationService.computeSimulationToken(prodId, 'chk_prod_1')
        })
      });
      assert.equal(simProd.status, 403);
      assert.equal((await simProd.json()).error.code, 'SANDBOX_ONLY_OPERATION');

      // Invalid token rejected on SANDBOX session
      const simBadTok = await fetch(`${baseUrl}/api/v1/checkout/chk_sbx_1/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario: 'DUAL_SOURCE_SUCCESS',
          simulationToken: 'forged_token_1234567890'
        })
      });
      assert.equal(simBadTok.status, 403);
      assert.equal((await simBadTok.json()).error.code, 'INVALID_SIMULATION_TOKEN');
    });
  });

  // ---------------------------------------------------------------------------
  // 5. Webhook, Background Job, & Analytics Isolation
  // ---------------------------------------------------------------------------
  describe('5. Webhook, Background Job, & Analytics Isolation', () => {
    it('isolates webhook endpoint queries and retry processing by environment', async () => {
      const queriedEnvs: string[] = [];
      stubMethod(WebhookEventModel, 'create', async (doc: any) => ({ _id: 'whe_1', ...doc, save: async () => {} }));
      stubMethod(WebhookEndpointModel, 'find', async (q: any) => {
        queriedEnvs.push(q.environment);
        return [];
      });

      const { WebhookService } = await import('./webhooks/webhook.service.js');
      const wh = new WebhookService();
      await wh.dispatchEvent(merchantId, 'payment.succeeded', { orderId: 'O1' }, 'SANDBOX');
      await wh.dispatchEvent(merchantId, 'payment.succeeded', { orderId: 'O2' }, 'PRODUCTION');
      assert.deepEqual(queriedEnvs, ['SANDBOX', 'PRODUCTION']);

      // Retry fails closed on environment mismatch
      let updatedDelivery: any = null;
      stubMethod(WebhookDeliveryModel, 'find', () => ({
        limit: () => ({
          lean: async () => [{ _id: 'del_1', endpointId: 'ep_prod', eventId: 'ev_sbx', attempts: 1 }]
        })
      }));
      stubMethod(WebhookEndpointModel, 'findById', async () => ({ _id: 'ep_prod', isActive: true, environment: 'PRODUCTION' }));
      stubMethod(WebhookEventModel, 'findById', async () => ({ _id: 'ev_sbx', environment: 'SANDBOX', eventType: 'payment.succeeded', payload: {} }));
      stubMethod(WebhookDeliveryModel, 'findByIdAndUpdate', async (_id: any, update: any) => {
        updatedDelivery = update;
      });

      await wh.processPendingRetries();
      assert.equal(updatedDelivery.status, 'DEAD_LETTER');
    });

    it('isolates background job outbox publishing and analytics queries by environment', async () => {
      const updatedOutbox: Record<string, string> = {};
      stubMethod(OutboxEventModel, 'find', () => ({
        limit: () => ({
          lean: async () => [
            { _id: 'ob_missing', aggregateId: merchantId, eventType: 'payment.succeeded', payload: {} },
            { _id: 'ob_sbx', environment: 'SANDBOX', aggregateId: merchantId, eventType: 'payment.succeeded', payload: { merchantId } }
          ]
        })
      }));
      stubMethod(OutboxEventModel, 'findByIdAndUpdate', async (id: string, update: any) => {
        updatedOutbox[id] = update.$set.status;
      });
      stubMethod(WebhookEventModel, 'create', async (doc: any) => ({ _id: 'whe_2', ...doc, save: async () => {} }));
      stubMethod(WebhookEndpointModel, 'find', async () => []);

      const jobs = new BackgroundJobService();
      const published = await jobs.publishPendingOutboxEvents();
      assert.equal(published, 1);
      assert.equal(updatedOutbox['ob_missing'], 'FAILED');
      assert.equal(updatedOutbox['ob_sbx'], 'PUBLISHED');

      // Analytics queries include environment filter
      const seenMatches: any[] = [];
      const analyticsSvc = new MerchantAnalyticsService({
        aggregatePayments: async (pipeline) => { seenMatches.push(pipeline[0].$match); return []; },
        aggregateEvidence: async (pipeline) => { seenMatches.push(pipeline[0].$match); return []; },
        aggregateReconciliation: async (pipeline) => { seenMatches.push(pipeline[0].$match); return []; },
        findPaymentsForExport: async () => [],
        findEvidenceForExport: async () => [],
        findReconciliationForExport: async () => []
      });

      await analyticsSvc.getAnalyticsSummary(merchantId, { environment: 'SANDBOX' });
      assert.equal(seenMatches[0].environment, 'SANDBOX');
      await analyticsSvc.getAnalyticsSummary(merchantId, { environment: 'PRODUCTION' });
      assert.equal(seenMatches[1].environment, 'PRODUCTION');
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Idempotent Migration Script Verification
  // ---------------------------------------------------------------------------
  describe('6. Environment Isolation Migration Script', () => {
    it('supports dry-run, preserves existing statuses, reports ambiguous records, and is idempotent', async () => {
      const data: Record<string, any[]> = {
        payment_requests: [
          { _id: 'p1', orderId: 'O1', status: 'SUCCESS' }, // legacy without environment
          { _id: 'p2', orderId: 'O2', status: 'PENDING', environment: 'PRODUCTION' }
        ],
        payment_evidences: [
          { _id: 'e1', provenance: 'OAUTH_GMAIL_SYNC' },
          { _id: 'e2', provenance: 'SANDBOX_SIMULATION' },
          { _id: 'e3', provenance: 'UNKNOWN' }
        ],
        payment_links: [],
        evidence_ingestion_attempts: [],
        payment_evidence_associations: [],
        webhook_endpoints: [],
        webhook_events: [],
        webhook_deliveries: [],
        reconciliation_cases: [],
        background_jobs: [],
        outbox_events: []
      };
      const createdIndexes: string[] = [];
      const droppedIndexes: string[] = [];
      const indexStore: Record<string, Array<{ name: string; key: Record<string, number>; unique?: boolean; sparse?: boolean; partialFilterExpression?: Record<string, any> }>> = {
        payment_requests: [{ name: 'merchantId_1_orderId_1', key: { merchantId: 1, orderId: 1 }, unique: true }]
      };

      const mockDb: any = {
        collection: (name: string) => ({
          find: () => ({ toArray: async () => data[name] || [] }),
          updateMany: async (filter: any, update: any) => {
            let mod = 0;
            for (const doc of data[name] || []) {
              const missingEnv = !doc.environment;
              if (!missingEnv) continue;
              if (filter.provenance?.$in && !filter.provenance.$in.includes(doc.provenance)) continue;
              if (filter.provenance && typeof filter.provenance === 'string' && doc.provenance !== filter.provenance) continue;
              doc.environment = update.$set.environment;
              mod++;
            }
            return { modifiedCount: mod };
          },
          indexes: async () => indexStore[name] || [],
          createIndex: async (keys: any, opts: any) => {
            createdIndexes.push(opts.name);
            indexStore[name] = indexStore[name] || [];
            indexStore[name]!.push({
              name: opts.name,
              key: keys,
              unique: opts.unique,
              sparse: opts.sparse,
              partialFilterExpression: opts.partialFilterExpression
            });
            return opts.name;
          },
          dropIndex: async (idxName: string) => {
            droppedIndexes.push(idxName);
            indexStore[name] = (indexStore[name] || []).filter((i) => i.name !== idxName);
          }
        })
      };

      // Dry run does not mutate
      const dry = await runEnvironmentMigration(mockDb, { execute: false });
      assert.equal(dry.dryRun, true);
      assert.equal(data.payment_requests![0].environment, undefined);
      const evDry = dry.collections.find((c) => c.collection === 'payment_evidences')!;
      assert.equal(evDry.classifiedProduction, 1);
      assert.equal(evDry.classifiedSandbox, 1);
      assert.equal(evDry.classifiedLegacyAmbiguous, 1);

      // Execute migration
      const exec1 = await runEnvironmentMigration(mockDb, { execute: true, confirmToken: 'CONFIRM_ENV_MIGRATION' });
      assert.equal(exec1.dryRun, false);
      assert.equal(data.payment_requests![0].environment, 'LEGACY_UNCLASSIFIED');
      assert.equal(data.payment_requests![0].status, 'SUCCESS'); // Status preserved
      assert.equal(data.payment_evidences![0].environment, 'PRODUCTION');
      assert.equal(data.payment_evidences![1].environment, 'SANDBOX');
      assert.equal(data.payment_evidences![2].environment, 'LEGACY_UNCLASSIFIED');
      assert.ok(createdIndexes.includes('merchantId_1_environment_1_orderId_1'));
      assert.ok(droppedIndexes.includes('merchantId_1_orderId_1'));

      // Repeated execution is idempotent
      const exec2 = await runEnvironmentMigration(mockDb, { execute: true, confirmToken: 'CONFIRM_ENV_MIGRATION' });
      const totalMod2 = exec2.collections.reduce((acc, c) => acc + c.modifiedCount, 0);
      assert.equal(totalMod2, 0);
    });
  });
});
