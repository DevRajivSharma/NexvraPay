import { HttpClient } from './client.js';
import { PaymentsResource } from './resources/payments.js';
import { PaymentLinksResource } from './resources/payment-links.js';
import { SandboxResource } from './resources/sandbox.js';
import {
  constructWebhookEvent,
  verifyWebhookSignature,
  WebhooksResource
} from './resources/webhooks.js';
import { NexvraPayConfig, WebhookEvent, WebhookVerificationResult } from './types.js';

export * from './errors.js';
export * from './types.js';
export { PaymentsResource } from './resources/payments.js';
export { PaymentLinksResource } from './resources/payment-links.js';
export { SandboxResource } from './resources/sandbox.js';
export { WebhooksResource, verifyWebhookSignature, constructWebhookEvent } from './resources/webhooks.js';

/**
 * Official NexvraPay Node.js SDK Client
 */
export class NexvraPay {
  private readonly http: HttpClient;

  public readonly payments: PaymentsResource;
  public readonly paymentLinks: PaymentLinksResource;
  public readonly sandbox: SandboxResource;
  public readonly webhooks: WebhooksResource;

  constructor(config: NexvraPayConfig) {
    this.http = new HttpClient(config);
    this.payments = new PaymentsResource(this.http);
    this.paymentLinks = new PaymentLinksResource(this.http);
    this.sandbox = new SandboxResource(this.http);
    this.webhooks = new WebhooksResource(this.http);
  }

  public get isSandbox(): boolean {
    return this.http.isSandbox;
  }

  public get isLive(): boolean {
    return this.http.isLive;
  }

  public get baseUrl(): string {
    return this.http.baseUrl;
  }

  /**
   * Static utility for verifying webhook HMAC-SHA256 signatures without instantiating the client.
   */
  public static verifyWebhookSignature(
    rawPayload: string | Buffer,
    signatureHeader: string,
    secret: string,
    toleranceSeconds = 300
  ): WebhookVerificationResult {
    return verifyWebhookSignature(rawPayload, signatureHeader, secret, toleranceSeconds);
  }

  /**
   * Static utility for verifying and parsing a webhook event from raw request body.
   */
  public static constructWebhookEvent<T = Record<string, unknown>>(
    rawPayload: string | Buffer,
    signatureHeader: string,
    secret: string,
    toleranceSeconds = 300
  ): WebhookEvent<T> {
    return constructWebhookEvent<T>(rawPayload, signatureHeader, secret, toleranceSeconds);
  }
}

export const NexvraPayClient = NexvraPay;
/** @deprecated Use NexvraPay */
export const RgsLedgerClient = NexvraPay;
export default NexvraPay;
