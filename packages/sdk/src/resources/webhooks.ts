import crypto from 'node:crypto';
import { HttpClient } from '../client.js';
import { ValidationError } from '../errors.js';
import {
  CreateWebhookEndpointParams,
  WebhookDeliveryDto,
  WebhookEndpointDto,
  WebhookEvent,
  WebhookVerificationResult
} from '../types.js';

function sanitizeEventJson(obj: unknown): unknown {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeEventJson);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = sanitizeEventJson(v);
  }
  return out;
}

export class WebhooksResource {
  constructor(private readonly http: HttpClient) {}

  public async listEndpoints(): Promise<{ endpoints: WebhookEndpointDto[] }> {
    return this.http.request<{ endpoints: WebhookEndpointDto[] }>('/api/v1/webhooks/endpoints', {
      method: 'GET'
    });
  }

  public async createEndpoint(params: CreateWebhookEndpointParams): Promise<WebhookEndpointDto> {
    if (!params?.url || typeof params.url !== 'string' || !params.url.trim()) {
      throw new ValidationError('Webhook endpoint url is required.');
    }
    return this.http.request<WebhookEndpointDto>('/api/v1/webhooks/endpoints', {
      method: 'POST',
      body: params as any
    });
  }

  public async removeEndpoint(id: string): Promise<{ id: string }> {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw new ValidationError('Webhook endpoint ID is required.');
    }
    return this.http.request<{ id: string }>(
      `/api/v1/webhooks/endpoints/${encodeURIComponent(id.trim())}`,
      { method: 'DELETE' }
    );
  }

  /** @deprecated Use removeEndpoint */
  public async deleteEndpoint(id: string): Promise<{ id: string }> {
    return this.removeEndpoint(id);
  }

  public async testEndpoint(id: string): Promise<{
    success: boolean;
    statusCode?: number;
    latencyMs?: number;
    responseBody?: string;
    errorMessage?: string;
  }> {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw new ValidationError('Webhook endpoint ID is required.');
    }
    return this.http.request(`/api/v1/webhooks/endpoints/${encodeURIComponent(id.trim())}/test`, {
      method: 'POST'
    });
  }

  public async listDeliveries(params?: { limit?: number }): Promise<{ deliveries: WebhookDeliveryDto[] }> {
    return this.http.request<{ deliveries: WebhookDeliveryDto[] }>('/api/v1/webhooks/deliveries', {
      method: 'GET',
      query: params as any
    });
  }

  public async retryDelivery(id: string): Promise<{
    deliveryId: string;
    success: boolean;
    statusCode?: number;
    latencyMs?: number;
    responseBody?: string;
    errorMessage?: string;
  }> {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw new ValidationError('Webhook delivery ID is required.');
    }
    return this.http.request(`/api/v1/webhooks/deliveries/${encodeURIComponent(id.trim())}/retry`, {
      method: 'POST'
    });
  }

  public verifySignature(
    rawPayload: string | Buffer,
    signatureHeader: string,
    secret: string,
    toleranceSeconds = 300
  ): WebhookVerificationResult {
    return verifyWebhookSignature(rawPayload, signatureHeader, secret, toleranceSeconds);
  }

  public constructEvent<T = Record<string, unknown>>(
    rawPayload: string | Buffer,
    signatureHeader: string,
    secret: string,
    toleranceSeconds = 300
  ): WebhookEvent<T> {
    return constructWebhookEvent<T>(rawPayload, signatureHeader, secret, toleranceSeconds);
  }
}

export function verifyWebhookSignature(
  rawPayload: string | Buffer,
  signatureHeader: string,
  secret: string,
  toleranceSeconds = 300
): WebhookVerificationResult {
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, reason: 'Missing signature header' };
  }
  if (!secret || typeof secret !== 'string') {
    return { valid: false, reason: 'Missing webhook secret' };
  }

  const payloadStr = Buffer.isBuffer(rawPayload) ? rawPayload.toString('utf8') : rawPayload;
  if (typeof payloadStr !== 'string') {
    return { valid: false, reason: 'Raw payload must be a string or Buffer' };
  }

  const parts = signatureHeader.split(',').reduce<Record<string, string>>((acc, part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (key && val) acc[key] = val;
    }
    return acc;
  }, {});

  const timestampStr = parts['t'];
  const signatureHex = parts['v1'];

  if (!timestampStr || !signatureHex || !/^[a-f0-9]{64}$/i.test(signatureHex)) {
    return {
      valid: false,
      reason: 'Malformed signature header format. Expected t=<timestamp>,v1=<hex_signature>'
    };
  }

  const timestamp = Number(timestampStr);
  if (!Number.isInteger(timestamp) || timestamp <= 0) {
    return { valid: false, reason: 'Invalid timestamp in signature' };
  }

  const currentSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(currentSeconds - timestamp) > toleranceSeconds) {
    return {
      valid: false,
      reason: 'Webhook signature timestamp outside tolerance window (replay attack protection)'
    };
  }

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${payloadStr}`)
    .digest('hex');

  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
  const actualBuffer = Buffer.from(signatureHex.toLowerCase(), 'utf8');

  if (expectedBuffer.length !== actualBuffer.length) {
    return { valid: false, reason: 'Signature mismatch' };
  }

  const isValid = crypto.timingSafeEqual(expectedBuffer, actualBuffer);
  return isValid
    ? { valid: true, timestamp }
    : { valid: false, reason: 'Signature mismatch' };
}

export function constructWebhookEvent<T = Record<string, unknown>>(
  rawPayload: string | Buffer,
  signatureHeader: string,
  secret: string,
  toleranceSeconds = 300
): WebhookEvent<T> {
  const verification = verifyWebhookSignature(rawPayload, signatureHeader, secret, toleranceSeconds);
  if (!verification.valid) {
    throw new ValidationError(verification.reason || 'Webhook signature verification failed.', {
      code: 'WEBHOOK_SIGNATURE_INVALID',
      statusCode: 400
    });
  }

  const payloadStr = Buffer.isBuffer(rawPayload) ? rawPayload.toString('utf8') : rawPayload;
  try {
    const parsed = sanitizeEventJson(JSON.parse(payloadStr)) as WebhookEvent<T>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.event !== 'string') {
      throw new Error('Invalid webhook event structure');
    }
    return parsed;
  } catch {
    throw new ValidationError('Verified webhook payload is not valid JSON event data.', {
      code: 'WEBHOOK_PAYLOAD_INVALID',
      statusCode: 400
    });
  }
}
