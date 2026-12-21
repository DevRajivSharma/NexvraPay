/**
 * Standalone public TypeScript definitions for the NexvraPay Node.js SDK.
 * Contains zero internal workspace or database dependencies.
 */

export type EnvironmentType = 'SANDBOX' | 'PRODUCTION';

export type PaymentStatus =
  | 'PENDING'
  | 'PARTIAL_SUCCESS'
  | 'SUCCESS'
  | 'REVIEW_REQUIRED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'RECONCILIATION_REQUIRED';

export type PaymentLinkStatus = 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'REVOKED';

export type SandboxScenario =
  | 'DUAL_SOURCE_SUCCESS'
  | 'EMAIL_ONLY'
  | 'ANDROID_ONLY'
  | 'CONFLICTING_EVIDENCE'
  | 'INCORRECT_AMOUNT'
  | 'INCORRECT_UTR'
  | 'DUPLICATE_EVIDENCE'
  | 'DUPLICATE_UTR'
  | 'DELAYED_EVIDENCE'
  | 'EXPIRE_PAYMENT'
  | 'LATE_EVIDENCE_AFTER_EXPIRY';

export interface NexvraPayConfig {
  /** API Key ID (e.g., rgs_test_... or rgs_live_...) */
  apiKey?: string;
  /** API Secret */
  apiSecret?: string;
  /** @deprecated Use apiKey */
  keyId?: string;
  /** @deprecated Use apiSecret */
  secret?: string;
  /** Optional API base URL (defaults to https://api.nexvrapay.online) */
  baseUrl?: string;
  /** Request timeout in milliseconds (default: 15000) */
  timeoutMs?: number;
  /** Maximum retry attempts for eligible transient failures (default: 2) */
  maxRetries?: number;
  /** Optional custom fetch implementation (defaults to global fetch) */
  fetch?: typeof fetch;
}

/** @deprecated Use NexvraPayConfig */
export type RgsClientOptions = NexvraPayConfig;

export interface CreatePaymentParams {
  /** Payment amount in integer paise (e.g., 49900 for INR 499.00) */
  amountPaise: number;
  /** Merchant order reference ID */
  orderId: string;
  /** Optional idempotency key for safe retries */
  idempotencyKey?: string;
  /** Optional payment description */
  description?: string;
  /** Optional collection bank account ID (Production only) */
  bankAccountId?: string;
  /** Optional expiry duration in minutes (1-60) */
  expiresInMinutes?: number;
  /** Optional customer email */
  customerEmail?: string;
  /** Optional customer phone in E.164 or 10-15 digit format */
  customerPhone?: string;
}

export interface PaymentEvidenceSummary {
  hasEmailEvidence: boolean;
  hasAndroidEvidence: boolean;
  emailEvidenceId?: string;
  androidEvidenceId?: string;
  utr?: string;
  matchedAmountPaise?: number;
  verifiedAt?: string;
}

export interface PaymentDto {
  id: string;
  merchantId: string;
  environment: EnvironmentType;
  orderId: string;
  amountPaise: number;
  amountRupees: number;
  currency: string;
  description?: string;
  merchantVpa: string;
  merchantName: string;
  bankAccountId?: string | null;
  bankName?: string | null;
  accountSuffix?: string | null;
  upiUri: string;
  qrDataUrl: string;
  checkoutReference: string;
  idempotencyKey?: string;
  status: PaymentStatus;
  reviewReason?: string;
  evidenceSummary?: PaymentEvidenceSummary;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentResponse {
  payment: PaymentDto;
  qrCodeUrl: string;
  checkoutUrl: string;
  dualSourceStatus: {
    hasEmailEvidence: boolean;
    hasAndroidEvidence: boolean;
    isFullyVerified: boolean;
    disclosure: string;
  };
}

export interface ListPaymentsParams {
  status?: PaymentStatus;
  limit?: number;
  skip?: number;
}

export interface ListPaymentsResponse {
  items: PaymentDto[];
  payments: PaymentDto[];
  total: number;
  limit: number;
  skip: number;
}

export interface CancelPaymentResponse {
  paymentId: string;
  orderId: string;
  status: PaymentStatus;
  cancelledAt: string;
}

export interface CreatePaymentLinkParams {
  title: string;
  amountPaise?: number | null;
  description?: string;
  bankAccountId?: string;
  isReusable?: boolean;
  expiresAt?: string;
  metadata?: Record<string, unknown>;
}

export interface PaymentLinkDto {
  id: string;
  merchantId: string;
  linkReference: string;
  title: string;
  description?: string;
  amountPaise: number | null;
  amountRupees: number | null;
  isOpenAmount: boolean;
  currency: string;
  bankAccountId?: string;
  isReusable: boolean;
  status: PaymentLinkStatus;
  expiresAt?: string;
  paymentsCount: number;
  totalCollectedPaise: number;
  checkoutUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListPaymentLinksParams {
  status?: PaymentLinkStatus | 'ALL';
  search?: string;
  limit?: number;
  skip?: number;
}

export interface SandboxSimulateParams {
  paymentId?: string;
  checkoutReference?: string;
  scenario: SandboxScenario;
  customAmountPaise?: number;
  customUtr?: string;
}

export interface SandboxSimulateResponse {
  paymentId: string;
  checkoutReference: string;
  scenario: SandboxScenario;
  environment: 'SANDBOX';
  previousStatus: PaymentStatus;
  currentStatus: PaymentStatus;
  simulatedUtr?: string;
  evidenceResults: Array<{
    channel: 'EMAIL' | 'ANDROID';
    ingestionStatus: string;
    isDuplicate: boolean;
    matched: boolean;
    reason?: string;
  }>;
}

export interface CreateWebhookEndpointParams {
  url: string;
  events?: string[];
  description?: string;
  secret?: string;
}

export interface WebhookEndpointDto {
  id: string;
  environment: EnvironmentType;
  url: string;
  secret?: string;
  events: string[];
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface WebhookDeliveryDto {
  id: string;
  environment: EnvironmentType;
  endpointId: string;
  eventId: string;
  eventType: string;
  statusCode?: number;
  responseBody?: string;
  errorMessage?: string;
  latencyMs?: number;
  attempts: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'DEAD_LETTER';
  createdAt: string;
}

export interface WebhookVerificationResult {
  valid: boolean;
  reason?: string;
  timestamp?: number;
}

export interface WebhookEvent<T = Record<string, unknown>> {
  id: string;
  event: string;
  environment?: EnvironmentType;
  createdAt: string;
  data: T;
}
