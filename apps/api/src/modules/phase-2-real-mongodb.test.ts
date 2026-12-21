import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-jwt-access-secret-key-min-32-chars!!';
process.env.JWT_REFRESH_SECRET = 'test-jwt-refresh-secret-key-min-32-chars!';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

import {
  MerchantModel,
  UserModel,
  MerchantBankAccountModel,
  MerchantIntegrationModel,
  AndroidDeviceModel,
  EvidenceTemplateModel,
  PaymentRequestModel,
  PaymentEvidenceModel,
  PaymentEvidenceAssociationModel,
  WebhookEndpointModel,
  ReconciliationCaseModel,
  ApiCredentialModel,
  OutboxEventModel,
  WebhookEventModel
} from '../database/models.js';
import { createApp } from '../app.js';
import type { PaymentDto as SdkPaymentDto } from '@nexvrapay/sdk';
import type { ApiResponse, PaymentListResponse } from '@nexvrapay/api-contracts';
import { MongoPaymentRepository, PaymentService } from './payments/index.js';
import { EvidenceIngestionService, MongoEvidenceIngestionRepository } from './evidence/evidence-ingestion.service.js';
import { EvidenceMatchingService, MongoMatchingRepository } from './evidence-matching/index.js';
import { SandboxSimulationService } from './sandbox/sandbox-simulation.service.js';
import { BackgroundJobService } from './background-jobs/index.js';
import { runEnvironmentMigration, MigrationDbLike } from '../../../../infrastructure/scripts/migrate-environment-isolation.js';
import { EvidenceProvider, EvidenceStatus, PaymentStatus, TransactionType, WebhookEventType } from '@nexvrapay/shared-types';

function findMongodExecutable(): string | null {
  const candidates = [
    process.env.MONGOD_PATH,
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe'
  ].filter(Boolean) as string[];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForPort(port: number, timeoutMs = 45000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await new Promise<void>((resolve, reject) => {
        const sock = net.connect(port, '127.0.0.1', () => {
          sock.destroy();
          resolve();
        });
        sock.on('error', reject);
      });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error(`mongod failed to listen on port ${port} within ${timeoutMs}ms`);
}

describe('Phase 2 — Real MongoDB Database & Index Isolation Integration Suite', () => {
  const mongodPath = findMongodExecutable();
  let mongodProc: ChildProcess | null = null;
  let dbDir = '';
  let merchantAId = '';
  let merchantBId = '';
  let server: Server | undefined;
  let apiUrl: string;
  const secret = 'local-mongo-fixture-secret';
  const authHeaders = { 'X-Api-Key': 'rgs_test_mongo_fixture', 'X-Api-Secret': secret };

  before(async () => {
    if (!mongodPath) {
      return;
    }
    const port = await getFreePort();
    dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexvrapay-mongo-test-'));
    const replicaSet = 'nexvrapay_fixture';
    mongodProc = spawn(mongodPath, ['--dbpath', dbDir, '--port', String(port), '--bind_ip', '127.0.0.1', '--replSet', replicaSet, '--quiet'], {
      stdio: 'ignore'
    });
    await waitForPort(port);

    const bootstrap = new mongoose.mongo.MongoClient(`mongodb://127.0.0.1:${port}/?directConnection=true`);
    try {
      await bootstrap.db('admin').command({
        replSetInitiate: { _id: replicaSet, members: [{ _id: 0, host: `127.0.0.1:${port}` }] }
      });
    } finally {
      await bootstrap.close();
    }
    const uri = `mongodb://127.0.0.1:${port}/nexvrapay_phase3_integration_test?replicaSet=${replicaSet}`;
    process.env.MONGODB_URI = uri;
    await mongoose.connect(uri, { autoIndex: true });

    await Promise.all([
      PaymentRequestModel.syncIndexes(),
      PaymentEvidenceModel.syncIndexes(),
      PaymentEvidenceAssociationModel.syncIndexes(),
      WebhookEndpointModel.syncIndexes(),
      ReconciliationCaseModel.syncIndexes()
    ]);

    const mA = await MerchantModel.create({
      name: 'Merchant Alpha',
      email: 'alpha@example.com',
      businessProfile: { contactName: 'Alpha Owner', businessCategory: 'SaaS' },
      upiConfig: { vpa: 'alpha@okaxis', businessName: 'Merchant Alpha', isAcceptingPayments: true },
      liveActivation: { status: 'ACTIVE', workflowVerifiedAt: new Date() }
    });
    const mB = await MerchantModel.create({
      name: 'Merchant Beta',
      email: 'beta@example.com',
      businessProfile: { contactName: 'Beta Owner', businessCategory: 'Retail' },
      upiConfig: { vpa: 'beta@okaxis', businessName: 'Merchant Beta', isAcceptingPayments: true },
      liveActivation: { status: 'ACTIVE', workflowVerifiedAt: new Date() }
    });
    merchantAId = mA._id.toString();
    merchantBId = mB._id.toString();
    await ApiCredentialModel.create({
      merchantId: merchantAId,
      environment: 'SANDBOX',
      name: 'Loopback integration fixture',
      keyId: authHeaders['X-Api-Key'],
      keyPrefix: 'rgs_test_mongo',
      secretHash: createHash('sha256').update(secret).digest('hex'),
      scopes: ['payments:read', 'payments:write'],
      isActive: true
    });
    await new Promise<void>((resolve) => {
      server = createApp().listen(0, '127.0.0.1', () => {
        apiUrl = `http://127.0.0.1:${(server!.address() as net.AddressInfo).port}/api/v1`;
        resolve();
      });
    });

    for (const [mId, email, suffix, vpa, fp] of [
      [mA._id, 'alpha@example.com', '1111', 'alpha@okaxis', 'fp_alpha_test'],
      [mB._id, 'beta@example.com', '2222', 'beta@okaxis', 'fp_beta_test']
    ] as const) {
      await UserModel.create({
        email,
        passwordHash: 'hashed_pw',
        merchantId: mId,
        role: 'MERCHANT_ADMIN',
        status: 'ACTIVE',
        emailVerified: true
      });
      await MerchantBankAccountModel.create({
        merchantId: mId,
        bankName: 'Test Bank',
        upiId: vpa,
        accountNumberMasked: `XXXX${suffix}`,
        accountSuffix: suffix,
        isActive: true,
        isDefault: true
      });
      await MerchantIntegrationModel.create({
        merchantId: mId,
        type: 'GMAIL',
        isActive: true,
        status: 'CONNECTED',
        encryptedRefreshToken: 'enc_refresh_fixture',
        lastSyncAt: new Date(),
        lastSyncStatus: 'SUCCESS'
      });
      await AndroidDeviceModel.create({
        merchantId: mId,
        deviceName: 'Test Phone',
        deviceFingerprint: fp,
        deviceTokenHash: `hash_${fp}`,
        status: 'PAIRED',
        notificationAccessGranted: true,
        lastHeartbeatAt: new Date()
      });
      await EvidenceTemplateModel.create([
        {
          merchantId: mId,
          channel: 'EMAIL',
          senderIdentifier: 'alerts@testbank.example',
          name: 'Test Email Template',
          regexPattern: 'Rs\\.?\\s*([\\d,]+\\.\\d{2})',
          status: 'APPROVED',
          isActive: true
        },
        {
          merchantId: mId,
          channel: 'ANDROID',
          senderIdentifier: 'com.testbank.app',
          name: 'Test Android Template',
          regexPattern: 'Rs\\.?\\s*([\\d,]+\\.\\d{2})',
          status: 'APPROVED',
          isActive: true
        }
      ]);
    }
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    }
    if (mongoose.connection.readyState === 1) {
      await mongoose.disconnect();
    }
    if (mongodProc) {
      mongodProc.kill();
      await new Promise((r) => setTimeout(r, 500));
    }
    if (dbDir && fs.existsSync(dbDir)) {
      fs.rmSync(dbDir, { recursive: true, force: true });
    }
  });

  it('returns structured 400 responses for invalid payment amounts without creating records', async (t) => {
    if (!mongodPath) return t.skip('mongod executable not available');
    for (const amountPaise of ['not-an-amount', 0, -5, 100.5]) {
      const orderId = 'NEXVRA-BETA-QA-INVALID';
      const response = await fetch(`${apiUrl}/payments`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, amountPaise })
      });
      assert.equal(await PaymentRequestModel.countDocuments({ merchantId: merchantAId, environment: 'SANDBOX', orderId }), 0);
      assert.equal(response.status, 400);
      const json = await response.json();
      assert.equal(json.error.code, 'VALIDATION_ERROR');
      assert.ok(json.error.details.some((issue: { path: string[] }) => issue.path.join('.') === 'amountPaise'));
      assert.ok(!JSON.stringify(json).includes('ZodError'));
      assert.ok(!JSON.stringify(json).includes('not-an-amount'));
    }
    const malformed = await fetch(`${apiUrl}/payments`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: '{"amountPaise":'
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual((await malformed.json()).error, {
      code: 'VALIDATION_ERROR', message: 'Request body contains invalid JSON'
    });
    const sandboxValidation = await fetch(`${apiUrl}/sandbox/simulate`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(sandboxValidation.status, 400);
    assert.equal((await sandboxValidation.json()).error.code, 'VALIDATION_ERROR');
  });

  it('serves the SDK payment DTO in both list aliases and retrieval with tenant-scoped pagination', async (t) => {
    if (!mongodPath) return t.skip('mongod executable not available');
    const before = await fetch(`${apiUrl}/payments?limit=1`, { headers: authHeaders }).then(r => r.json());
    const service = new PaymentService(new MongoPaymentRepository());
    await service.createPayment(merchantBId, { orderId: 'LIST-OTHER-MERCHANT', amountPaise: 14700 }, 'SANDBOX');
    await service.createPayment(merchantAId, { orderId: 'LIST-OTHER-ENVIRONMENT', amountPaise: 14700 }, 'PRODUCTION');
    const created = await fetch(`${apiUrl}/payments`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'LIST-SDK-DTO', amountPaise: 21458, description: 'Public fixture' })
    });
    assert.equal(created.status, 201);
    const { payment } = (await created.json()).data;
    const listResponse = await fetch(`${apiUrl}/payments?limit=1&skip=0`, { headers: authHeaders });
    assert.equal(listResponse.status, 200);
    const { data } = (await listResponse.json()) as ApiResponse<PaymentListResponse>;
    assert.ok(data);
    const { items, payments, total, limit, skip } = data;
    const listed: SdkPaymentDto = items[0]!;
    const retrieval = await fetch(`${apiUrl}/payments/${payment.id}`, { headers: authHeaders });
    assert.equal(retrieval.status, 200);
    assert.deepEqual(listed, (await retrieval.json()).data.payment);
    assert.equal(listed.merchantId, merchantAId);
    assert.equal(listed.description, 'Public fixture');
    assert.equal(listed.environment, 'SANDBOX');
    assert.equal(listed.bankAccountId, null);
    assert.equal(listed.bankName, 'NexvraPay Sandbox Simulator');
    assert.equal(listed.accountSuffix, 'TEST');
    assert.equal(listed.updatedAt, new Date(listed.updatedAt).toISOString());
    assert.equal(listed.createdAt, new Date(listed.createdAt).toISOString());
    assert.equal(listed.expiresAt, new Date(listed.expiresAt).toISOString());
    assert.ok(!('_id' in listed) && !('paymentLinkRef' in listed) && !('purpose' in listed));
    assert.deepEqual(items, payments);
    assert.equal(total, before.data.total + 1);
    assert.equal(limit, 1);
    assert.equal(skip, 0);
    const nextPage = await fetch(`${apiUrl}/payments?limit=1&skip=1`, { headers: authHeaders }).then(r => r.json());
    assert.equal(nextPage.data.skip, 1);
    assert.equal(nextPage.data.items[0]?.id, before.data.items[0]?.id);
    const override = await fetch(`${apiUrl}/payments?environment=PRODUCTION`, { headers: authHeaders });
    assert.equal(override.status, 403);
  });

  it('atomically reviews a Sandbox amount conflict, keeps it in review, and publishes one review event', async (t) => {
    if (!mongodPath) return t.skip('mongod executable not available');
    const service = new PaymentService(new MongoPaymentRepository());
    const ingester = new EvidenceIngestionService(new MongoEvidenceIngestionRepository());
    const matcher = new EvidenceMatchingService(new MongoMatchingRepository());
    const simulator = new SandboxSimulationService(ingester, matcher);
    const { payment } = await service.createPayment(merchantAId, { orderId: 'SAME-UTR-CONFLICT', amountPaise: 43889 }, 'SANDBOX');
    const { payment: otherTenant } = await service.createPayment(merchantBId, { orderId: 'SAME-UTR-CONFLICT', amountPaise: 43889 }, 'SANDBOX');
    const { payment: otherEnv } = await service.createPayment(merchantAId, { orderId: 'SAME-UTR-CONFLICT', amountPaise: 43889 }, 'PRODUCTION');
    const utr = 'SBXLOCAL1234';
    await simulator.simulate(merchantBId, { paymentId: otherTenant.id, scenario: 'EMAIL_ONLY', customUtr: utr });
    const request = { paymentId: payment.id, scenario: 'CONFLICTING_EVIDENCE', customUtr: utr };
    const applied = await simulator.simulate(merchantAId, request);
    assert.equal(applied.currentStatus, PaymentStatus.REVIEW_REQUIRED);
    const scope = { merchantId: merchantAId, environment: 'SANDBOX', utr };
    const evidence = await PaymentEvidenceModel.find(scope).lean();
    assert.equal(evidence.length, 2);
    assert.ok(evidence.every(item => item.status === EvidenceStatus.REVIEW_REQUIRED));
    assert.equal(await PaymentEvidenceAssociationModel.countDocuments({ merchantId: merchantAId, environment: 'SANDBOX', paymentRequestId: payment.id }), 1);
    // Simulate a queued legitimate matching alert that was classified before review.
    const conflict = evidence.find(item => item.provider === EvidenceProvider.ANDROID_COMPANION)!;
    const queued = await PaymentEvidenceModel.create({
      ...scope,
      channel: conflict.channel,
      provider: conflict.provider,
      source: conflict.source,
      providerMessageId: 'queued-correct-android',
      senderOrPackage: conflict.senderOrPackage,
      amountPaise: payment.amountPaise,
      transactionType: TransactionType.CREDIT,
      provenance: 'SANDBOX_SIMULATION',
      status: EvidenceStatus.UNMATCHED,
      rawPayloadHash: 'queued-correct-android',
      deduplicationHash: 'queued-correct-android'
    });
    await Promise.all([
      matcher.matchEvidenceToPayment(merchantAId, queued._id),
      matcher.matchEvidenceToPayment(merchantAId, conflict._id),
      matcher.matchEvidenceToPayment(merchantAId, conflict._id)
    ]);
    assert.equal((await service.getPayment(merchantAId, payment.id, 'SANDBOX')).payment.status, PaymentStatus.REVIEW_REQUIRED);
    assert.equal((await service.getPayment(merchantBId, otherTenant.id, 'SANDBOX')).payment.status, PaymentStatus.PARTIAL_SUCCESS);
    assert.equal((await service.getPayment(merchantAId, otherEnv.id, 'PRODUCTION')).payment.status, PaymentStatus.PENDING);
    const cases = await ReconciliationCaseModel.find({ ...scope, paymentRequestId: payment.id, caseType: 'AMOUNT_MISMATCH' }).lean();
    assert.equal(cases.length, 1);
    assert.equal(cases[0]?.receivedAmountPaise, payment.amountPaise + 100);
    const outbox = { environment: 'SANDBOX', aggregateId: payment.id };
    const events = await OutboxEventModel.find(outbox).sort({ createdAt: 1 }).lean();
    assert.deepEqual(events.map(event => [event.eventType, event.payload.status]), [
      [WebhookEventType.PAYMENT_PARTIAL_SUCCESS, PaymentStatus.PARTIAL_SUCCESS],
      [WebhookEventType.PAYMENT_REVIEW_REQUIRED, PaymentStatus.REVIEW_REQUIRED]
    ]);
    await new BackgroundJobService().publishPendingOutboxEvents();
    assert.equal(await WebhookEventModel.countDocuments({
      merchantId: merchantAId, environment: 'SANDBOX', 'payload.paymentRequestId': payment.id,
      eventType: WebhookEventType.PAYMENT_REVIEW_REQUIRED, 'payload.status': PaymentStatus.REVIEW_REQUIRED
    }), 1);
    assert.equal(await WebhookEventModel.countDocuments({ 'payload.paymentRequestId': payment.id, eventType: WebhookEventType.PAYMENT_SUCCESS }), 0);
  });

  it('commits a single review transition when MongoDB matchers handle conflicting evidence concurrently', async (t) => {
    if (!mongodPath) return t.skip('mongod executable not available');
    const service = new PaymentService(new MongoPaymentRepository());
    const ingester = new EvidenceIngestionService(new MongoEvidenceIngestionRepository());
    const matcher = new EvidenceMatchingService(new MongoMatchingRepository());
    const simulator = new SandboxSimulationService(ingester, matcher);
    const { payment } = await service.createPayment(merchantAId, { orderId: 'CONCURRENT-AMOUNT-CONFLICT', amountPaise: 48192 }, 'SANDBOX');
    const seed = await simulator.simulate(merchantAId, { paymentId: payment.id, scenario: 'EMAIL_ONLY' });
    assert.ok(seed.simulatedUtr);
    const conflictingIds: string[] = [];
    for (const difference of [100, 200]) {
      const evidence = await ingester.ingestEvidence({
        merchantId: merchantAId,
        provider: EvidenceProvider.ANDROID_COMPANION,
        providerMessageId: `concurrent-conflict-${difference}`,
        senderOrPackage: 'com.nexvrapay.sandbox',
        rawText: `Sandbox credit with conflicting amount ${difference}`,
        amountPaise: payment.amountPaise + difference,
        utr: seed.simulatedUtr,
        transactionType: TransactionType.CREDIT
      }, { trustedProvenance: 'SANDBOX_SIMULATION' });
      assert.equal(evidence.evidenceStatus, EvidenceStatus.REVIEW_REQUIRED);
      assert.ok(evidence.evidenceId);
      conflictingIds.push(evidence.evidenceId);
    }
    await Promise.all(conflictingIds.map(id => matcher.matchEvidenceToPayment(merchantAId, id)));
    assert.equal((await service.getPayment(merchantAId, payment.id, 'SANDBOX')).payment.status, PaymentStatus.REVIEW_REQUIRED);
    assert.equal(await ReconciliationCaseModel.countDocuments({ merchantId: merchantAId, environment: 'SANDBOX', paymentRequestId: payment.id, caseType: 'AMOUNT_MISMATCH' }), 1);
    assert.equal(await OutboxEventModel.countDocuments({ environment: 'SANDBOX', aggregateId: payment.id, eventType: WebhookEventType.PAYMENT_REVIEW_REQUIRED }), 1);
  });

  it('enforces partial unique idempotencyKey index, allows multiple payments without key, and isolates SANDBOX vs PRODUCTION', async (t) => {
    if (!mongodPath) {
      t.skip('mongod executable not available');
      return;
    }

    const svc = new PaymentService(new MongoPaymentRepository());

    // 1. Multiple payments WITHOUT idempotencyKey succeed (partial index ignores missing keys)
    const pNoKey1 = await svc.createPayment(merchantAId, { amountPaise: 10000, orderId: 'NO_KEY_1' }, 'SANDBOX');
    const pNoKey2 = await svc.createPayment(merchantAId, { amountPaise: 10000, orderId: 'NO_KEY_2' }, 'SANDBOX');
    assert.notEqual(pNoKey1.payment.id, pNoKey2.payment.id);

    // 2. Same orderId and same idempotencyKey in SANDBOX vs PRODUCTION do not collide
    const sbx = await svc.createPayment(
      merchantAId,
      { amountPaise: 50000, orderId: 'SHARED_ORD_1', idempotencyKey: 'shared_idem_1' },
      'SANDBOX'
    );
    const prod = await svc.createPayment(
      merchantAId,
      { amountPaise: 50000, orderId: 'SHARED_ORD_1', idempotencyKey: 'shared_idem_1' },
      'PRODUCTION'
    );
    assert.notEqual(sbx.payment.id, prod.payment.id);
    assert.equal(sbx.payment.environment, 'SANDBOX');
    assert.equal(prod.payment.environment, 'PRODUCTION');

    // 3. Repeated idempotencyKey returns existing payment; conflicting params throw 409
    const sbxReplay = await svc.createPayment(
      merchantAId,
      { amountPaise: 50000, orderId: 'SHARED_ORD_1', idempotencyKey: 'shared_idem_1' },
      'SANDBOX'
    );
    assert.equal(sbxReplay.payment.id, sbx.payment.id);

    await assert.rejects(
      () =>
        svc.createPayment(
          merchantAId,
          { amountPaise: 99900, orderId: 'SHARED_ORD_1', idempotencyKey: 'shared_idem_1' },
          'SANDBOX'
        ),
      (err: any) => err.code === 'IDEMPOTENCY_KEY_CONFLICT'
    );

    // 4. Different merchant with same orderId & idempotencyKey succeeds
    const mBPay = await svc.createPayment(
      merchantBId,
      { amountPaise: 50000, orderId: 'SHARED_ORD_1', idempotencyKey: 'shared_idem_1' },
      'SANDBOX'
    );
    assert.notEqual(mBPay.payment.id, sbx.payment.id);

    // 5. Concurrent identical requests do not create duplicates
    const [c1, c2] = await Promise.all([
      svc.createPayment(merchantAId, { amountPaise: 22000, orderId: 'CONC_1', idempotencyKey: 'conc_idem_1' }, 'SANDBOX'),
      svc.createPayment(merchantAId, { amountPaise: 22000, orderId: 'CONC_1', idempotencyKey: 'conc_idem_1' }, 'SANDBOX')
    ]);
    assert.equal(c1.payment.id, c2.payment.id);
  });

  it('exercises real MongoDB dual-source sandbox simulation, production provenance rejection, and background expiry isolation', async (t) => {
    if (!mongodPath) {
      t.skip('mongod executable not available');
      return;
    }

    const svc = new PaymentService(new MongoPaymentRepository());
    const ingester = new EvidenceIngestionService(new MongoEvidenceIngestionRepository());
    const matcher = new EvidenceMatchingService(new MongoMatchingRepository());
    const simulator = new SandboxSimulationService(ingester, matcher);

    const sbxPay = await svc.createPayment(merchantAId, { amountPaise: 75000, orderId: 'SIM_REAL_1' }, 'SANDBOX');
    const prodPay = await svc.createPayment(merchantAId, { amountPaise: 75000, orderId: 'PROD_REAL_1' }, 'PRODUCTION');

    // Run EMAIL_ONLY then DUAL_SOURCE_SUCCESS on sandbox payment
    const emailOnly = await simulator.simulate(merchantAId, {
      paymentId: sbxPay.payment.id,
      scenario: 'EMAIL_ONLY'
    });
    assert.equal(emailOnly.currentStatus, PaymentStatus.PARTIAL_SUCCESS);

    // Production payment remains PENDING
    const prodAfterEmail = await svc.getPayment(merchantAId, prodPay.payment.id, 'PRODUCTION');
    assert.equal(prodAfterEmail.payment.status, PaymentStatus.PENDING);

    // Full dual-source simulation on a fresh sandbox payment reaches SUCCESS
    const sbxPay2 = await svc.createPayment(merchantAId, { amountPaise: 85000, orderId: 'SIM_REAL_2' }, 'SANDBOX');
    const dualRes = await simulator.simulate(merchantAId, {
      paymentId: sbxPay2.payment.id,
      scenario: 'DUAL_SOURCE_SUCCESS'
    });
    assert.equal(dualRes.currentStatus, PaymentStatus.SUCCESS);

    const androidPay = await svc.createPayment(merchantAId, { amountPaise: 86500, orderId: 'ANDROID_REAL' }, 'SANDBOX');
    const androidOnly = await simulator.simulate(merchantAId, {
      paymentId: androidPay.payment.id,
      scenario: 'ANDROID_ONLY'
    });
    assert.equal(androidOnly.currentStatus, PaymentStatus.PARTIAL_SUCCESS);

    // Unknown provenance evidence in PRODUCTION is blocked (REVIEW_REQUIRED)
    const unknownEv = await ingester.ingestEvidence({
      merchantId: merchantAId,
      provider: EvidenceProvider.GMAIL,
      providerMessageId: 'unknown_real_1',
      senderOrPackage: 'unknown@bank.com',
      rawText: 'Credited Rs 750 Ref 555666777888',
      amountPaise: 75000,
      utr: '555666777888',
      transactionType: TransactionType.CREDIT
    });
    const matchRes = await matcher.matchEvidenceToPayment(merchantAId, unknownEv.evidenceId!);
    assert.equal(matchRes.matched, false);
    const prodAfterUnknown = await svc.getPayment(merchantAId, prodPay.payment.id, 'PRODUCTION');
    assert.equal(prodAfterUnknown.payment.status, PaymentStatus.PENDING);

    // Background job expiry preserves environment & ignores unclassified legacy records
    await PaymentRequestModel.collection.insertOne({
      merchantId: new mongoose.Types.ObjectId(merchantAId),
      orderId: 'LEGACY_EXP_1',
      amountPaise: 12000,
      merchantVpa: 'alpha@okaxis',
      merchantName: 'Merchant Alpha',
      upiUri: 'upi://pay?pa=alpha@okaxis',
      qrDataUrl: 'data:image/png;base64,x',
      checkoutReference: 'chk_legacy_exp_1',
      status: PaymentStatus.PENDING,
      expiresAt: new Date(Date.now() - 60000),
      createdAt: new Date(),
      updatedAt: new Date()
    });
    const jobs = new BackgroundJobService();
    await jobs.sweepExpiredPayments();
    const legacyDoc = await PaymentRequestModel.collection.findOne({ checkoutReference: 'chk_legacy_exp_1' });
    assert.equal(legacyDoc?.status, PaymentStatus.PENDING); // Unclassified legacy record untouched!
  });

  it('executes migrate-environment-isolation dry-run and idempotent execution against real MongoDB collections', async (t) => {
    if (!mongodPath) {
      t.skip('mongod executable not available');
      return;
    }

    const db = mongoose.connection.db as unknown as MigrationDbLike;
    const dry = await runEnvironmentMigration(db, { execute: false });
    assert.equal(dry.dryRun, true);
    const payReportDry = dry.collections.find((c) => c.collection === 'payment_requests')!;
    assert.ok(payReportDry.classifiedLegacyAmbiguous >= 1);

    const exec1 = await runEnvironmentMigration(db, { execute: true, confirmToken: 'CONFIRM_ENV_MIGRATION' });
    assert.equal(exec1.dryRun, false);
    const legacyDoc = await PaymentRequestModel.collection.findOne({ checkoutReference: 'chk_legacy_exp_1' });
    assert.equal(legacyDoc?.environment, 'LEGACY_UNCLASSIFIED');

    const exec2 = await runEnvironmentMigration(db, { execute: true, confirmToken: 'CONFIRM_ENV_MIGRATION' });
    const totalMod2 = exec2.collections.reduce((sum, c) => sum + c.modifiedCount, 0);
    assert.equal(totalMod2, 0);
  });

  it('enforces DB-level partial unique index allowing at most 1 active LIVE_WORKFLOW_VERIFICATION payment (PENDING or PARTIAL_SUCCESS)', async (t) => {
    if (!mongodPath) {
      t.skip('mongod executable not available');
      return;
    }

    const baseDoc = {
      merchantId: merchantAId,
      environment: 'PRODUCTION' as const,
      purpose: 'LIVE_WORKFLOW_VERIFICATION' as const,
      amountPaise: 100,
      currency: 'INR',
      merchantVpa: 'alpha@okaxis',
      merchantName: 'Merchant Alpha',
      upiUri: 'upi://pay?pa=alpha@okaxis&am=1.00',
      qrDataUrl: 'data:image/png;base64,AA==',
      expiresAt: new Date(Date.now() + 15 * 60_000)
    };

    const [r1, r2] = await Promise.allSettled([
      PaymentRequestModel.create({ ...baseDoc, orderId: 'LV_CONC_1', checkoutReference: 'chk_lv_conc_1', status: PaymentStatus.PENDING }),
      PaymentRequestModel.create({ ...baseDoc, orderId: 'LV_CONC_2', checkoutReference: 'chk_lv_conc_2', status: PaymentStatus.PENDING })
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    assert.equal(fulfilled.length, 1, 'Exactly one concurrent verification payment must succeed');
    assert.equal(rejected.length, 1, 'Second concurrent verification payment must be rejected by MongoDB');
    assert.equal((rejected[0]!.reason as any)?.code, 11000);

    // Move active verification to PARTIAL_SUCCESS — DB must STILL block a second one
    const activeDoc = (fulfilled[0] as PromiseFulfilledResult<any>).value;
    await PaymentRequestModel.updateOne({ _id: activeDoc._id }, { $set: { status: PaymentStatus.PARTIAL_SUCCESS } });
    await assert.rejects(
      () => PaymentRequestModel.create({ ...baseDoc, orderId: 'LV_CONC_3', checkoutReference: 'chk_lv_conc_3', status: PaymentStatus.PENDING }),
      (err: any) => err?.code === 11000
    );

    // Ordinary STANDARD payments remain completely unaffected
    const std1 = await PaymentRequestModel.create({ ...baseDoc, purpose: 'STANDARD', orderId: 'STD_LV_1', checkoutReference: 'chk_std_lv_1', status: PaymentStatus.PENDING });
    const std2 = await PaymentRequestModel.create({ ...baseDoc, purpose: 'STANDARD', orderId: 'STD_LV_2', checkoutReference: 'chk_std_lv_2', status: PaymentStatus.PENDING });
    assert.ok(std1._id && std2._id);

    // Once expired, a new verification payment IS permitted
    await PaymentRequestModel.updateOne({ _id: activeDoc._id }, { $set: { status: PaymentStatus.EXPIRED } });
    const nextVerify = await PaymentRequestModel.create({ ...baseDoc, orderId: 'LV_CONC_4', checkoutReference: 'chk_lv_conc_4', status: PaymentStatus.PENDING });
    assert.ok(nextVerify._id);
  });
});
