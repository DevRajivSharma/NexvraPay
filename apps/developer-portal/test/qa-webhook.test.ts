import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { MongoClient, ObjectId } from 'mongodb';
import { PaymentStatus, WebhookEventType } from '../../../packages/shared-types/src/index.js';
import { createQaReceiptStore } from '../server/qa-webhook-receipts.js';
import { createQaWebhookHandler, readQaWebhookConfig } from '../server/qa-webhook.js';

const endpoint = 'http://localhost/api/nexvrapay-qa-webhook';
const secret = randomBytes(32).toString('hex');
const merchantId = new ObjectId().toHexString();
const successPaymentId = new ObjectId().toHexString();
const reviewPaymentId = new ObjectId().toHexString();
const success = {
  id: new ObjectId().toHexString(),
  event: WebhookEventType.PAYMENT_SUCCESS,
  environment: 'SANDBOX',
  data: { environment: 'SANDBOX', merchantId, paymentRequestId: successPaymentId, status: PaymentStatus.SUCCESS }
};
const review = {
  id: new ObjectId().toHexString(),
  event: WebhookEventType.PAYMENT_REVIEW_REQUIRED,
  environment: 'SANDBOX',
  data: { environment: 'SANDBOX', merchantId, paymentRequestId: reviewPaymentId, status: PaymentStatus.REVIEW_REQUIRED }
};

function signingHeader(raw: string, timestamp = Math.floor(Date.now() / 1000), signingSecret = secret) {
  const signature = createHmac('sha256', signingSecret).update(`${timestamp}.${raw}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

function post(raw: string, signature = signingHeader(raw), attempt = '1') {
  return new Request(endpoint, {
    method: 'POST',
    body: raw,
    headers: {
      'content-type': 'application/json',
      'x-nexvrapay-signature': signature,
      'x-nexvrapay-delivery-attempt': attempt
    }
  });
}

function fixtureEnv(uri: string) {
  return {
    NEXVRAPAY_QA_WEBHOOK_SECRET: secret,
    NEXVRAPAY_QA_WEBHOOK_MONGODB_URI: uri,
    NEXVRAPAY_QA_WEBHOOK_MERCHANT_ID: merchantId,
    NEXVRAPAY_QA_WEBHOOK_SUCCESS_PAYMENT_ID: successPaymentId,
    NEXVRAPAY_QA_WEBHOOK_REVIEW_PAYMENT_ID: reviewPaymentId,
    NEXVRAPAY_QA_WEBHOOK_UNTIL: new Date(Date.now() + 60_000).toISOString(),
    NEXVRAPAY_QA_WEBHOOK_FAIL_FIRST_REVIEW: 'true'
  };
}

test('the portal SPA fallback leaves the function and all three downloads to their own routes', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(config.framework, 'vite');
  assert.equal(config.cleanUrls, true);
  const spa = config.rewrites.find((rewrite: { destination: string }) => rewrite.destination === '/index.html');
  assert.ok(spa);
  const fallback = new RegExp(`^${spa.source}$`);
  assert.equal(fallback.test('/'), true);
  for (const path of [
    '/api/nexvrapay-qa-webhook',
    '/downloads/openapi.json',
    '/downloads/nexvrapay.postman_collection.json',
    '/downloads/nexvrapay.sandbox.postman_environment.json'
  ]) {
    assert.equal(fallback.test(path), false, path);
  }
});

test('only POST is allowed and missing, expired, or excessively long activation fails closed', async () => {
  const env = fixtureEnv('mongodb://127.0.0.1:27017');
  assert.equal(readQaWebhookConfig({}), undefined);
  for (const until of ['invalid date', new Date(0).toISOString(), new Date(Date.now() + 25 * 60 * 60_000).toISOString()]) {
    assert.equal(readQaWebhookConfig({ ...env, NEXVRAPAY_QA_WEBHOOK_UNTIL: until }), undefined);
  }
  const config = readQaWebhookConfig(env);
  assert.ok(config);
  const failConnect = () => assert.fail('disabled receiver must never connect');
  const fetch = createQaWebhookHandler({ ...config, until: 0 }, failConnect);
  const getResponse = await fetch(new Request(endpoint));
  assert.equal(getResponse.status, 405);
  assert.equal(getResponse.headers.get('allow'), 'POST');
  assert.equal((await fetch(post('{}'))).status, 404);
});

test('the receiver bounds both declared and streamed size, requiring JSON and valid UTF-8', async () => {
  const config = readQaWebhookConfig(fixtureEnv('mongodb://127.0.0.1:27017'));
  const fetch = createQaWebhookHandler(config, () => assert.fail('invalid input must never connect'));
  const declared = post('{}');
  declared.headers.set('content-length', '16385');
  assert.equal((await fetch(declared)).status, 413);
  assert.equal((await fetch(post(' '.repeat(16 * 1024 + 1)))).status, 413);
  const text = post('{}');
  text.headers.set('content-type', 'text/plain');
  assert.equal((await fetch(text)).status, 415);
  const invalidBytes = new Request(endpoint, {
    method: 'POST',
    headers: post('{}').headers,
    body: new Uint8Array([0xc0, 0xaf])
  });
  assert.equal((await fetch(invalidBytes)).status, 400);
});

test('the SDK authenticates the original bytes and rejects invalid, modified and stale deliveries', async () => {
  const config = readQaWebhookConfig(fixtureEnv('mongodb://127.0.0.1:27017'));
  const logs: unknown[] = [];
  const processed: string[] = [];
  const fetch = createQaWebhookHandler(config, () => async (id) => {
    processed.push(id);
    return 'processed';
  }, (entry) => logs.push(entry));
  const raw = JSON.stringify({ ...success, note: 'नमस्ते' }, null, 2);
  const timestamp = Math.floor(Date.now() / 1000);
  assert.equal((await fetch(post(raw, ''))).status, 401);
  assert.equal((await fetch(post(raw, signingHeader(raw, timestamp, 'different fixture key')))).status, 401);
  assert.equal((await fetch(post(raw + ' ', signingHeader(raw)))).status, 401);
  assert.equal((await fetch(post(raw, signingHeader(raw, timestamp - 301)))).status, 401);
  assert.equal((await fetch(post(raw))).status, 204);
  assert.deepEqual(processed, [success.id]);
  assert.deepEqual(logs.at(-1), {
    eventId: success.id, eventType: success.event, environment: 'SANDBOX',
    status: 'processed', attempt: 1, verification: 'passed'
  });
  assert.ok(logs.slice(0, -1).every((entry) => JSON.stringify(entry) === JSON.stringify({
    eventId: null, eventType: null, environment: null,
    status: 'signature_rejected', attempt: null, verification: 'failed'
  })));
});

test('signed deliveries are scoped to the two expected Sandbox payments and statuses', async () => {
  const config = readQaWebhookConfig(fixtureEnv('mongodb://127.0.0.1:27017'));
  const fetch = createQaWebhookHandler(config, () => assert.fail('scope mismatch must never connect'), () => {});
  for (const event of [
    { ...success, id: 'invalid-id' },
    { ...success, event: 'payment.partial_success' },
    { ...success, environment: 'PRODUCTION' },
    { ...success, data: { ...success.data, environment: 'PRODUCTION' } },
    { ...success, data: { ...success.data, merchantId: new ObjectId().toHexString() } },
    { ...success, data: { ...success.data, paymentRequestId: reviewPaymentId } },
    { ...review, data: { ...review.data, status: PaymentStatus.SUCCESS } }
  ]) {
    assert.equal((await fetch(post(JSON.stringify(event)))).status, 422);
  }
});

test('destination errors request a retry without logging internal details', async () => {
  const config = readQaWebhookConfig(fixtureEnv('mongodb://127.0.0.1:27017'));
  const logs: unknown[] = [];
  const fetch = createQaWebhookHandler(config, () => async () => {
    throw new Error('private database details');
  }, (entry) => logs.push(entry));
  assert.equal((await fetch(post(JSON.stringify(success), undefined, 'untrusted header'))).status, 503);
  assert.deepEqual(logs, [{
    eventId: success.id, eventType: success.event, environment: 'SANDBOX',
    status: 'store_unavailable', attempt: null, verification: 'passed'
  }]);
});

const mongod = process.env.NEXVRAPAY_QA_TEST_MONGOD;
test('separate receivers share a durable receipt, request one retry and process each event ID once', {
  skip: !mongod && 'Set NEXVRAPAY_QA_TEST_MONGOD to a local mongod executable.',
  timeout: 30_000
}, async (t) => {
  assert.ok(mongod);
  const portProbe = createServer().listen(0, '127.0.0.1');
  await once(portProbe, 'listening');
  const address = portProbe.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>((done) => portProbe.close(() => done()));

  const tempRoot = resolve(tmpdir());
  const dataDir = await mkdtemp(join(tempRoot, 'nexvrapay-webhook-test-'));
  const server = spawn(mongod, ['--dbpath', dataDir, '--bind_ip', '127.0.0.1', '--port', String(address.port)], {
    stdio: 'ignore', windowsHide: true
  });
  const closed = once(server, 'close');
  t.after(async () => {
    server.kill();
    await closed;
    assert.equal(dirname(resolve(dataDir)), tempRoot);
    await rm(dataDir, { recursive: true, force: true });
  });
  await once(server, 'spawn');

  const uri = `mongodb://127.0.0.1:${address.port}`;
  const mongoA = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
  const mongoB = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
  try {
    await mongoA.connect();
    const config = readQaWebhookConfig(fixtureEnv(uri));
    const logs: { eventId: string | null; status: string; attempt: number | null }[] = [];
    const fetchA = createQaWebhookHandler(config, () => createQaReceiptStore(mongoA), (entry) => logs.push(entry));
    const fetchB = createQaWebhookHandler(config, () => createQaReceiptStore(mongoB), (entry) => logs.push(entry));
    assert.equal((await fetchA(post(JSON.stringify(success)))).status, 204);
    assert.equal((await fetchA(post(JSON.stringify(review)))).status, 503);
    // Retry deliveries are re-signed by the publisher, so their bytes can differ.
    const retryRaw = JSON.stringify({ ...review, createdAt: new Date().toISOString() });
    const retries = await Promise.all([
      fetchA(post(retryRaw, undefined, '2')),
      fetchB(post(retryRaw, undefined, '2'))
    ]);
    assert.ok(retries.every((response) => response.status === 204));
    assert.equal((await fetchB(post(JSON.stringify(success), undefined, '2'))).status, 204);
    assert.deepEqual(logs.filter((entry) => entry.eventId === review.id).map((entry) => [entry.status, entry.attempt]).sort(), [
      ['duplicate', 2], ['processed', 2], ['retry_requested', 1]
    ]);
    assert.equal(logs.filter((entry) => entry.eventId === success.id && entry.status === 'processed').length, 1);
    const receipts = mongoB.db('nexvrapay_webhook_qa').collection('receipts');
    assert.equal(await receipts.countDocuments(), 2);
    for (const receipt of await receipts.find().toArray()) {
      assert.deepEqual(Object.keys(receipt).sort(), ['_id', 'expiresAt', 'processed']);
      assert.equal(receipt.processed, true);
      assert.ok(receipt.expiresAt instanceof Date && receipt.expiresAt.getTime() > Date.now());
    }
    assert.ok((await receipts.indexes()).some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0));
  } finally {
    await Promise.all([mongoA.close(), mongoB.close()]);
  }
});
