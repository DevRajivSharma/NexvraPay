import { HttpClient } from '../client.js';
import { ValidationError } from '../errors.js';
import {
  CreatePaymentLinkParams,
  ListPaymentLinksParams,
  PaymentLinkDto
} from '../types.js';

export class PaymentLinksResource {
  constructor(private readonly http: HttpClient) {}

  public async create(params: CreatePaymentLinkParams): Promise<{ link: PaymentLinkDto }> {
    if (!params || typeof params !== 'object') {
      throw new ValidationError('Payment link parameters are required.');
    }
    if (!params.title || typeof params.title !== 'string' || !params.title.trim()) {
      throw new ValidationError('Payment link title is required.');
    }
    if (params.amountPaise !== undefined && params.amountPaise !== null) {
      if (
        typeof params.amountPaise !== 'number' ||
        !Number.isInteger(params.amountPaise) ||
        !Number.isSafeInteger(params.amountPaise) ||
        params.amountPaise <= 0
      ) {
        throw new ValidationError('amountPaise must be a positive safe integer or null for open-amount links.');
      }
    }

    return this.http.request<{ link: PaymentLinkDto }>('/api/v1/payment-links', {
      method: 'POST',
      body: params as any
    });
  }

  public async get(id: string): Promise<{ link: PaymentLinkDto; recentPayments: any[] }> {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw new ValidationError('Payment link ID or reference is required.');
    }
    return this.http.request<{ link: PaymentLinkDto; recentPayments: any[] }>(
      `/api/v1/payment-links/${encodeURIComponent(id.trim())}`,
      { method: 'GET' }
    );
  }

  public async list(
    params?: ListPaymentLinksParams
  ): Promise<{ links: PaymentLinkDto[]; total: number; limit: number; skip: number }> {
    return this.http.request('/api/v1/payment-links', {
      method: 'GET',
      query: params as any
    });
  }

  public async revoke(id: string): Promise<{ link: PaymentLinkDto }> {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw new ValidationError('Payment link ID or reference is required.');
    }
    return this.http.request<{ link: PaymentLinkDto }>(
      `/api/v1/payment-links/${encodeURIComponent(id.trim())}/revoke`,
      { method: 'POST' }
    );
  }
}
