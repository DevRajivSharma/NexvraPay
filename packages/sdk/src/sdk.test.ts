import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import NexvraPay, {
  NexvraPayClient,
  RgsLedgerClient,
  NexvraPayError,
  RgsError,
  AuthenticationError,
  PermissionError,
  ForbiddenError,
  ValidationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  NetworkError,
  TimeoutError,
  ServerError,
  ApiConnectionError
} from './index.js';

function makeMockFetch(
  handler: (url: string, init?: RequestInit) => Promise<{ status: number; body: any; headers?: Record<string, string> }>
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const res = await handler(url, init);
    const text = typeof res.body === 'string' ? res.body : JSON.stringify(res.body);
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      headers: new Headers(res.headers || { 'content-type': 'application/json' }),
      text: async () => text
    } as Response;
  }) as typeof fetch;
}

describe('NexvraPay Official Node.js SDK (nexvrapay 0.1.0-beta.1)', () => {
  describe('1. Client Initialization & URL Security', () => {
    it('throws ValidationError when apiKey or apiSecret is missing', () => {
      assert.throws(() => new NexvraPay({ apiKey: '', apiSecret: 'sec_123' }), ValidationError);
      assert.throws(() => new NexvraPay({ apiKey: 'rgs_test_abc', apiSecret: '' }), ValidationError);
    });

    it('rejects insecure remote HTTP URLs and embedded credentials, allows localhost HTTP', () => {
      assert.throws(
        () => new NexvraPay({ apiKey: 'rgs_test_1', apiSecret: 'sec_1', baseUrl: 'http://api.example.com' }),
        ValidationError
      );
      assert.throws(
        () => new NexvraPay({ apiKey: 'rgs_test_1', apiSecret: 'sec_1', baseUrl: 'https://user:pass@api.nexvrapay.online' }),
        ValidationError
      );

      const local = new NexvraPay({
        apiKey: 'rgs_test_1',
        apiSecret: 'sec_1',
        baseUrl: 'http://localhost:4000/api/v1/'
      });
      assert.equal(local.baseUrl, 'http://localhost:4000');
      assert.equal(local.isSandbox, true);
      assert.equal(local.isLive, false);
    });

    it('defaults to https://api.nexvrapay.online and preserves legacy aliases', () => {
      const client = new NexvraPayClient({ apiKey: 'rgs_live_1', apiSecret: 'sec_1' });
      assert.equal(client.baseUrl, 'https://api.nexvrapay.online');
      assert.equal(client.isLive, true);
      assert.ok(client.payments);
      assert.ok(client.paymentLinks);
      assert.ok(client.sandbox);
      assert.ok(client.webhooks);
      assert.equal((client as any).reconciliation, undefined);

      const legacy = new RgsLedgerClient({ keyId: 'rgs_test_1', secret: 'sec_1' });
      assert.equal(legacy.isSandbox, true);
    });
  });

  describe('2. Payments, PaymentLinks, & Sandbox Resources', () => {
    it('validates integer paise, orderId, and sends correct auth headers & paths', async () => {
      let seenUrl = '';
      let seenHeaders: Record<string, string> = {};
      const client = new NexvraPay({
        apiKey: 'rgs_test_123',
        apiSecret: 'super_secret_xyz',
        baseUrl: 'http://127.0.0.1:4000',
        fetch: makeMockFetch(async (url, init) => {
          seenUrl = url;
          seenHeaders = (init?.headers as Record<string, string>) || {};
          return {
            status: 201,
            body: { success: true, data: { payment: { id: 'p1', status: 'PENDING' }, checkoutUrl: '/checkout/chk_1' } }
          };
        })
      });

      await assert.rejects(
        () => client.payments.create({ amountPaise: 10.5, orderId: 'O1' }),
        ValidationError
      );
      await assert.rejects(
        () => client.payments.create({ amountPaise: 0, orderId: 'O1' }),
        ValidationError
      );
      await assert.rejects(
        () => client.payments.create({ amountPaise: 1000, orderId: '' }),
        ValidationError
      );

      const res = await client.payments.create({
        amountPaise: 49900,
        orderId: 'ORD_1',
        idempotencyKey: 'idem_1'
      });
      assert.equal(res.payment.id, 'p1');
      assert.equal(seenUrl, 'http://127.0.0.1:4000/api/v1/payments');
      assert.equal(seenHeaders['X-API-Key'], 'rgs_test_123');
      assert.equal(seenHeaders['X-API-Secret'], 'super_secret_xyz');
      assert.equal(seenHeaders['Idempotency-Key'], 'idem_1');
    });

    it('prevents live keys from calling sandbox.simulate and rejects unsupported scenarios', async () => {
      const liveClient = new NexvraPay({
        apiKey: 'rgs_live_123',
        apiSecret: 'sec_123',
        fetch: makeMockFetch(async () => ({ status: 200, body: {} }))
      });
      await assert.rejects(
        () => liveClient.sandbox.simulate({ paymentId: 'p1', scenario: 'DUAL_SOURCE_SUCCESS' }),
        PermissionError
      );

      const sbxClient = new NexvraPay({
        apiKey: 'rgs_test_123',
        apiSecret: 'sec_123',
        fetch: makeMockFetch(async () => ({ status: 200, body: { success: true, data: { currentStatus: 'SUCCESS' } } }))
      });
      await assert.rejects(
        () => sbxClient.sandbox.simulate({ paymentId: 'p1', scenario: 'FAKE_SCENARIO' as any }),
        ValidationError
      );

      const sim = await sbxClient.sandbox.simulate({ paymentId: 'p1', scenario: 'DUAL_SOURCE_SUCCESS' });
      assert.equal(sim.currentStatus, 'SUCCESS');
    });

    it('supports paymentLinks create, get, list, and revoke', async () => {
      const calls: string[] = [];
      const client = new NexvraPay({
        apiKey: 'rgs_test_1',
        apiSecret: 'sec_1',
        fetch: makeMockFetch(async (url, init) => {
          calls.push(`${init?.method} ${url}`);
          return { status: 200, body: { success: true, data: { link: { id: 'l1' }, links: [] } } };
        })
      });

      await client.paymentLinks.create({ title: 'Test Link', amountPaise: 10000 });
      await client.paymentLinks.get('l1');
      await client.paymentLinks.list({ status: 'ACTIVE', limit: 10 });
      await client.paymentLinks.revoke('l1');

      assert.equal(calls.length, 4);
      assert.ok(calls[3]!.includes('/api/v1/payment-links/l1/revoke'));
    });

    it('supports all 11 sandbox simulation scenarios via simulate() and simulateEvidence()', async () => {
      const scenarios = [
        'DUAL_SOURCE_SUCCESS',
        'EMAIL_ONLY',
        'ANDROID_ONLY',
        'CONFLICTING_EVIDENCE',
        'INCORRECT_AMOUNT',
        'INCORRECT_UTR',
        'DUPLICATE_EVIDENCE',
        'DUPLICATE_UTR',
        'DELAYED_EVIDENCE',
        'EXPIRE_PAYMENT',
        'LATE_EVIDENCE_AFTER_EXPIRY'
      ] as const;

      const recorded: string[] = [];
      const client = new NexvraPay({
        apiKey: 'rgs_test_123',
        apiSecret: 'sec_123',
        fetch: makeMockFetch(async (_url, init) => {
          const body = JSON.parse(String(init?.body || '{}'));
          recorded.push(body.scenario);
          return {
            status: 200,
            body: {
              success: true,
              data: {
                paymentId: body.paymentId,
                checkoutReference: 'chk_1',
                scenario: body.scenario,
                environment: 'SANDBOX',
                previousStatus: 'PENDING',
                currentStatus: 'PENDING',
                evidenceResults: []
              }
            }
          };
        })
      });

      for (const scenario of scenarios) {
        const res = await client.sandbox.simulate({ paymentId: 'pay_1', scenario });
        assert.equal(res.scenario, scenario);
      }
      const aliasRes = await client.sandbox.simulateEvidence({ paymentId: 'pay_1', scenario: 'DUAL_SOURCE_SUCCESS' });
      assert.equal(aliasRes.scenario, 'DUAL_SOURCE_SUCCESS');
      assert.equal(recorded.length, 12);

      const liveClient = new NexvraPay({ apiKey: 'rgs_live_123', apiSecret: 'sec_123' });
      await assert.rejects(
        () => liveClient.sandbox.simulate({ paymentId: 'pay_1', scenario: 'DUAL_SOURCE_SUCCESS' }),
        PermissionError
      );
    });
  });

  describe('3. Error Hierarchy, Retries, & Credential Safety', () => {
    it('maps HTTP status codes to typed errors and never leaks apiSecret', async () => {
      const secret = 'rgs_sec_ultra_secret_never_leak';
      const statuses = [
        [400, ValidationError],
        [401, AuthenticationError],
        [403, PermissionError],
        [404, NotFoundError],
        [409, ConflictError],
        [429, RateLimitError],
        [500, ServerError],
        [503, ServerError]
      ] as const;

      for (const [status, ErrClass] of statuses) {
        const client = new NexvraPay({
          apiKey: 'rgs_test_1',
          apiSecret: secret,
          maxRetries: 0,
          fetch: makeMockFetch(async () => ({
            status,
            body: { error: { code: `ERR_${status}`, message: `Failed ${status}` } },
            headers: { 'x-request-id': `req_${status}`, 'retry-after': '2' }
          }))
        });

        await assert.rejects(
          () => client.payments.get('p1'),
          (err: any) => {
            assert.ok(err instanceof ErrClass);
            assert.ok(err instanceof NexvraPayError);
            assert.ok(err instanceof RgsError);
            assert.equal(err.statusCode, status);
            assert.equal(err.requestId, `req_${status}`);
            assert.equal(JSON.stringify(err).includes(secret), false);
            return true;
          }
        );
      }

      // Legacy aliases check
      assert.equal(ForbiddenError, PermissionError);
      assert.equal(ApiConnectionError, NetworkError);
    });

    it('retries GET and idempotent POST preserving exact idempotencyKey, never retries non-idempotent POST', async () => {
      let getAttempts = 0;
      const client = new NexvraPay({
        apiKey: 'rgs_test_1',
        apiSecret: 'sec_1',
        maxRetries: 2,
        fetch: makeMockFetch(async () => {
          getAttempts++;
          if (getAttempts < 3) {
            return { status: 503, body: { error: { code: 'UNAVAILABLE', message: 'Cold start' } } };
          }
          return { status: 200, body: { success: true, data: { payment: { id: 'p_ok' } } } };
        })
      });

      const fetched = await client.payments.get('p_ok');
      assert.equal(fetched.payment.id, 'p_ok');
      assert.equal(getAttempts, 3);

      // Non-idempotent POST (cancel) is NOT retried
      let cancelAttempts = 0;
      const noRetryClient = new NexvraPay({
        apiKey: 'rgs_test_1',
        apiSecret: 'sec_1',
        maxRetries: 2,
        fetch: makeMockFetch(async () => {
          cancelAttempts++;
          return { status: 503, body: { error: { code: 'UNAVAILABLE', message: 'Down' } } };
        })
      });
      await assert.rejects(() => noRetryClient.payments.cancel('p1'), ServerError);
      assert.equal(cancelAttempts, 1);

      // Idempotent POST (create with idempotencyKey) IS retried with SAME key
      const seenKeys: string[] = [];
      let createAttempts = 0;
      const idemClient = new NexvraPay({
        apiKey: 'rgs_test_1',
        apiSecret: 'sec_1',
        maxRetries: 1,
        fetch: makeMockFetch(async (_url, init) => {
          createAttempts++;
          seenKeys.push((init?.headers as Record<string, string>)['Idempotency-Key'] || '');
          if (createAttempts === 1) {
            return { status: 502, body: { error: { code: 'BAD_GATEWAY', message: 'Transient' } } };
          }
          return { status: 201, body: { success: true, data: { payment: { id: 'p_idem' } } } };
        })
      });
      const created = await idemClient.payments.create({
        amountPaise: 10000,
        orderId: 'O1',
        idempotencyKey: 'stable_key_123'
      });
      assert.equal(created.payment.id, 'p_idem');
      assert.deepEqual(seenKeys, ['stable_key_123', 'stable_key_123']);
    });

    it('blocks HTTP redirects and handles timeout', async () => {
      const redirectClient = new NexvraPay({
        apiKey: 'rgs_test_1',
        apiSecret: 'sec_1',
        maxRetries: 0,
        fetch: makeMockFetch(async () => ({ status: 302, body: {} }))
      });
      await assert.rejects(
        () => redirectClient.payments.get('p1'),
        (err: any) => err instanceof NetworkError && err.code === 'REDIRECT_BLOCKED'
      );

      const timeoutClient = new NexvraPay({
        apiKey: 'rgs_test_1',
        apiSecret: 'sec_1',
        timeoutMs: 25,
        maxRetries: 0,
        fetch: ((_url: any, init: any) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              const e: any = new Error('Aborted');
              e.name = 'AbortError';
              reject(e);
            });
          })) as typeof fetch
      });
      await assert.rejects(() => timeoutClient.payments.get('p1'), TimeoutError);
    });
  });

  describe('4. Webhook Signature Verification & Event Construction', () => {
    it('verifies raw body HMAC-SHA256, parses typed event, and rejects tampered/expired/malformed signatures', () => {
      const secret = 'whsec_test_secret_12345';
      const rawPayload = JSON.stringify({
        id: 'whe_123',
        event: 'payment.succeeded',
        environment: 'SANDBOX',
        createdAt: new Date().toISOString(),
        data: { orderId: 'ORD_1', amountPaise: 50000 }
      });

      const ts = Math.floor(Date.now() / 1000);
      const sigHex = crypto.createHmac('sha256', secret).update(`${ts}.${rawPayload}`).digest('hex');
      const header = `t=${ts},v1=${sigHex}`;

      const event = NexvraPay.constructWebhookEvent(Buffer.from(rawPayload, 'utf8'), header, secret);
      assert.equal(event.id, 'whe_123');
      assert.equal(event.event, 'payment.succeeded');
      assert.equal(event.environment, 'SANDBOX');

      // Tampered payload fails
      assert.throws(() => NexvraPay.constructWebhookEvent(rawPayload + ' ', header, secret), ValidationError);
      // Missing/malformed signature fails
      assert.throws(() => NexvraPay.constructWebhookEvent(rawPayload, '', secret), ValidationError);
      assert.throws(() => NexvraPay.constructWebhookEvent(rawPayload, 't=123,v1=bad', secret), ValidationError);

      // Expired timestamp fails
      const oldTs = ts - 600;
      const oldSig = crypto.createHmac('sha256', secret).update(`${oldTs}.${rawPayload}`).digest('hex');
      const expired = NexvraPay.verifyWebhookSignature(rawPayload, `t=${oldTs},v1=${oldSig}`, secret, 300);
      assert.equal(expired.valid, false);
      assert.match(expired.reason || '', /tolerance/i);
    });
  });
});
