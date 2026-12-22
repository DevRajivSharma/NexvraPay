import { PaymentStatus, WebhookEventType } from '../../../packages/shared-types/src/index.js';
import { constructWebhookEvent } from '../../../packages/sdk/src/resources/webhooks.js';
import type { RecordReceipt, ReceiptStatus } from './qa-webhook-receipts.js';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_ENABLE_MS = 24 * 60 * 60 * 1000;
const MONGO_ID = /^[a-f0-9]{24}$/;
const utf8 = new TextDecoder('utf-8', { fatal: true });

interface QaWebhookConfig {
  secret: string;
  receiptUri: string;
  merchantId: string;
  successPaymentId: string;
  reviewPaymentId: string;
  until: number;
  failFirstReview: boolean;
}

interface QaLog {
  eventId: string | null;
  eventType: WebhookEventType | null;
  environment: 'SANDBOX' | 'PRODUCTION' | null;
  status: ReceiptStatus | 'signature_rejected' | 'scope_rejected' | 'store_unavailable';
  attempt: number | null;
  verification: 'passed' | 'failed';
}

export function readQaWebhookConfig(env: NodeJS.ProcessEnv): QaWebhookConfig | undefined {
  const {
    NEXVRAPAY_QA_WEBHOOK_SECRET: secret,
    NEXVRAPAY_QA_WEBHOOK_MONGODB_URI: receiptUri,
    NEXVRAPAY_QA_WEBHOOK_MERCHANT_ID: merchantId,
    NEXVRAPAY_QA_WEBHOOK_SUCCESS_PAYMENT_ID: successPaymentId,
    NEXVRAPAY_QA_WEBHOOK_REVIEW_PAYMENT_ID: reviewPaymentId,
    NEXVRAPAY_QA_WEBHOOK_UNTIL: enableUntil,
    NEXVRAPAY_QA_WEBHOOK_FAIL_FIRST_REVIEW: failFirstReview
  } = env;
  const until = Date.parse(enableUntil ?? '');
  const now = Date.now();
  if (!secret || secret.length < 32 || !receiptUri || !merchantId || !successPaymentId || !reviewPaymentId ||
      !MONGO_ID.test(merchantId) || !MONGO_ID.test(successPaymentId) || !MONGO_ID.test(reviewPaymentId) ||
      successPaymentId === reviewPaymentId || !(until > now && until <= now + MAX_ENABLE_MS)) {
    return undefined;
  }
  return { secret, receiptUri, merchantId, successPaymentId, reviewPaymentId, until, failFirstReview: failFirstReview === 'true' };
}

async function readRawBody(request: Request): Promise<Buffer | undefined> {
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null && Number(contentLength) > MAX_BODY_BYTES) return undefined;

  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const raw = Buffer.alloc(MAX_BODY_BYTES);
  let bytesRead = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return raw.subarray(0, bytesRead);
      if (bytesRead + value.byteLength > MAX_BODY_BYTES) {
        await reader.cancel();
        return undefined;
      }
      raw.set(value, bytesRead);
      bytesRead += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

export function createQaWebhookHandler(
  config: QaWebhookConfig | undefined,
  connect: (uri: string) => RecordReceipt,
  log: (entry: QaLog) => void = (entry) => console.info(JSON.stringify(entry))
) {
  let recordReceipt: RecordReceipt | undefined;
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    if (!config || Date.now() >= config.until) return new Response(null, { status: 404 });
    if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
      return new Response(null, { status: 415 });
    }

    const signature = request.headers.get('x-nexvrapay-signature') ?? '';
    if (!signature || signature.length > 256) return new Response(null, { status: 401 });

    let raw: Buffer | undefined;
    try {
      raw = await readRawBody(request);
      if (raw === undefined) return new Response(null, { status: 413 });
      // The SDK interprets the raw Buffer as UTF-8. Require that decoding preserve the signed bytes.
      utf8.decode(raw);
    } catch {
      return new Response(null, { status: 400 });
    }

    let event;
    try {
      event = constructWebhookEvent<Record<string, unknown>>(raw, signature, config.secret);
    } catch {
      log({ eventId: null, eventType: null, environment: null, status: 'signature_rejected', attempt: null, verification: 'failed' });
      return new Response(null, { status: 401 });
    }

    const eventId = typeof event.id === 'string' && MONGO_ID.test(event.id) ? event.id : null;
    const eventType = event.event === WebhookEventType.PAYMENT_SUCCESS ||
      event.event === WebhookEventType.PAYMENT_REVIEW_REQUIRED ? event.event : null;
    const isSuccess = eventType === WebhookEventType.PAYMENT_SUCCESS;
    const environment = event.environment === 'SANDBOX' || event.environment === 'PRODUCTION' ? event.environment : null;
    const attemptHeader = request.headers.get('x-nexvrapay-delivery-attempt');
    // The delivery attempt header is unsigned and serves only as bounded telemetry.
    const attempt = attemptHeader && /^[1-9][0-9]?$/.test(attemptHeader) ? Number(attemptHeader) : null;
    const metadata = { eventId, eventType, environment, attempt, verification: 'passed' } as const;
    const expectedPaymentId = isSuccess ? config.successPaymentId : config.reviewPaymentId;
    const expectedStatus = isSuccess ? PaymentStatus.SUCCESS : PaymentStatus.REVIEW_REQUIRED;

    if (!eventId || !eventType || environment !== 'SANDBOX' || event.data?.environment !== 'SANDBOX' ||
        event.data.merchantId !== config.merchantId || event.data.paymentRequestId !== expectedPaymentId ||
        event.data.status !== expectedStatus) {
      log({ ...metadata, status: 'scope_rejected' });
      return new Response(null, { status: 422 });
    }

    try {
      recordReceipt ??= connect(config.receiptUri);
      const failFirst = eventType === WebhookEventType.PAYMENT_REVIEW_REQUIRED && config.failFirstReview;
      const status = await recordReceipt(eventId, failFirst);
      log({ ...metadata, status });
      return new Response(null, { status: status === 'retry_requested' ? 503 : 204 });
    } catch {
      log({ ...metadata, status: 'store_unavailable' });
      return new Response(null, { status: 503 });
    }
  };
}
