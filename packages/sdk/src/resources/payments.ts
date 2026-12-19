import { HttpClient } from '../client.js';
import { ValidationError } from '../errors.js';
import {
  CancelPaymentResponse,
  CreatePaymentParams,
  CreatePaymentResponse,
  ListPaymentsParams,
  ListPaymentsResponse,
  PaymentDto,
  PaymentStatus
} from '../types.js';

const VALID_PAYMENT_STATUSES = new Set<PaymentStatus>([
  'PENDING',
  'PARTIAL_SUCCESS',
  'SUCCESS',
  'REVIEW_REQUIRED',
  'EXPIRED',
  'CANCELLED',
  'RECONCILIATION_REQUIRED'
]);

export class PaymentsResource {
  constructor(private readonly http: HttpClient) {}

  /**
   * Create a UPI payment request (or simulated payment in Sandbox).
   * Amounts must be positive integer paise (e.g., 49900 = INR 499.00).
   */
  public async create(params: CreatePaymentParams): Promise<CreatePaymentResponse> {
    if (!params || typeof params !== 'object') {
      throw new ValidationError('Payment parameters object is required.');
    }
    if (
      typeof params.amountPaise !== 'number' ||
      !Number.isInteger(params.amountPaise) ||
      !Number.isSafeInteger(params.amountPaise) ||
      params.amountPaise <= 0
    ) {
      throw new ValidationError(
        'amountPaise must be a positive safe integer in paise (e.g., 49900 for INR 499.00).'
      );
    }
    if (!params.orderId || typeof params.orderId !== 'string' || !params.orderId.trim()) {
      throw new ValidationError('orderId is required and must be a non-empty string.');
    }
    if (params.idempotencyKey !== undefined) {
      if (typeof params.idempotencyKey !== 'string' || !params.idempotencyKey.trim()) {
        throw new ValidationError('idempotencyKey must be a non-empty string when provided.');
      }
    }

    const body: Record<string, unknown> = {
      amountPaise: params.amountPaise,
      orderId: params.orderId.trim()
    };
    if (params.idempotencyKey) body.idempotencyKey = params.idempotencyKey.trim();
    if (params.description !== undefined) body.description = params.description;
    if (params.bankAccountId !== undefined) body.bankAccountId = params.bankAccountId;
    if (params.expiresInMinutes !== undefined) body.expiresInMinutes = params.expiresInMinutes;
    if (params.customerEmail !== undefined) body.customerEmail = params.customerEmail;
    if (params.customerPhone !== undefined) body.customerPhone = params.customerPhone;

    return this.http.request<CreatePaymentResponse>('/api/v1/payments', {
      method: 'POST',
      body,
      idempotencyKey: body.idempotencyKey as string | undefined
    });
  }

  /**
   * Retrieve a payment request by ID within the authenticated key's environment.
   */
  public async get(id: string): Promise<{ payment: PaymentDto; qrCodeUrl: string; checkoutUrl: string; dualSourceStatus: any }> {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw new ValidationError('Payment ID is required.');
    }
    return this.http.request(`/api/v1/payments/${encodeURIComponent(id.trim())}`, {
      method: 'GET'
    });
  }

  /**
   * List payment requests for the authenticated merchant & environment.
   */
  public async list(params?: ListPaymentsParams): Promise<ListPaymentsResponse> {
    if (params?.status && !VALID_PAYMENT_STATUSES.has(params.status)) {
      throw new ValidationError(`Unsupported payment status filter: ${params.status}`);
    }
    if (params?.limit !== undefined && (!Number.isInteger(params.limit) || params.limit <= 0)) {
      throw new ValidationError('limit must be a positive integer.');
    }
    if (params?.skip !== undefined && (!Number.isInteger(params.skip) || params.skip < 0)) {
      throw new ValidationError('skip must be a non-negative integer.');
    }

    return this.http.request<ListPaymentsResponse>('/api/v1/payments', {
      method: 'GET',
      query: params as any
    });
  }

  /**
   * Cancel a PENDING payment request.
   */
  public async cancel(id: string): Promise<CancelPaymentResponse> {
    if (!id || typeof id !== 'string' || !id.trim()) {
      throw new ValidationError('Payment ID is required.');
    }
    return this.http.request<CancelPaymentResponse>(
      `/api/v1/payments/${encodeURIComponent(id.trim())}/cancel`,
      { method: 'POST' }
    );
  }
}
