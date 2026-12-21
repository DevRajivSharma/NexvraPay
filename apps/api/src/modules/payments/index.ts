import { Router, Response } from 'express';
import mongoose from 'mongoose';
import { PaymentRequestModel, MerchantBankAccountModel, findMerchantByIdDefensive } from '../../database/models.js';
import { requireAuth, requireScope, requireMerchantSession, AuthenticatedRequest } from '../../middleware/auth.js';
import { CreatePaymentRequestSchema } from '@nexvrapay/validation';
import { ApiResponse, CancelPaymentResponse, PaymentDetailsResponse, PaymentDto, PaymentListResponse } from '@nexvrapay/api-contracts';
import { PaymentStatus, EnvironmentType } from '@nexvrapay/shared-types';
import { UpiAdapterFactory } from '@nexvrapay/upi-adapter';
import { security } from '../../utils/security.js';
import { platformConfigService } from '../admin/platform-config.service.js';
import { merchantOnboardingService } from '../merchants/merchant-onboarding.service.js';

function buildSandboxQrDataUrl(checkoutReference: string, amountPaise: number): string {
  const amountText = `INR ${(amountPaise / 100).toFixed(2)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" rx="16" fill="#FEF3C7" stroke="#F59E0B" stroke-width="4"/><text x="120" y="90" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="bold" fill="#92400E">NEXVRA PAY TEST MODE</text><text x="120" y="118" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#92400E">NON-PAYABLE SIMULATION</text><text x="120" y="150" text-anchor="middle" font-family="monospace" font-size="14" font-weight="bold" fill="#78350F">${amountText}</text><text x="120" y="176" text-anchor="middle" font-family="monospace" font-size="10" fill="#92400E">${checkoutReference.slice(0, 18)}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

type ObjectId = mongoose.Types.ObjectId;
type StoredPayment = Omit<PaymentDto, 'id' | 'amountRupees' | 'merchantId' | 'bankAccountId' | 'evidenceSummary' | 'expiresAt' | 'createdAt' | 'updatedAt'> & {
  _id: ObjectId | string;
  merchantId: ObjectId | string;
  bankAccountId?: ObjectId | string | null;
  evidenceSummary?: Omit<NonNullable<PaymentDto['evidenceSummary']>, 'emailEvidenceId' | 'androidEvidenceId' | 'verifiedAt'> & {
    emailEvidenceId?: ObjectId | string;
    androidEvidenceId?: ObjectId | string;
    verifiedAt?: Date | string;
  };
  expiresAt: Date | string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};

function serializePayment(payment: StoredPayment): PaymentDto {
  const { evidenceSummary } = payment;
  const createdAt = payment.createdAt ?? new mongoose.Types.ObjectId(payment._id).getTimestamp();
  return {
    id: payment._id.toString(),
    merchantId: payment.merchantId.toString(),
    environment: payment.environment || 'PRODUCTION',
    orderId: payment.orderId,
    amountPaise: payment.amountPaise,
    amountRupees: payment.amountPaise / 100,
    currency: payment.currency || 'INR',
    description: payment.description,
    merchantVpa: payment.merchantVpa,
    merchantName: payment.merchantName,
    bankAccountId: payment.bankAccountId?.toString() ?? null,
    bankName: payment.bankName || null,
    accountSuffix: payment.accountSuffix || null,
    upiUri: payment.upiUri,
    qrDataUrl: payment.qrDataUrl,
    checkoutReference: payment.checkoutReference,
    idempotencyKey: payment.idempotencyKey,
    status: payment.status,
    reviewReason: payment.reviewReason,
    evidenceSummary: evidenceSummary ? {
      hasEmailEvidence: evidenceSummary.hasEmailEvidence === true,
      hasAndroidEvidence: evidenceSummary.hasAndroidEvidence === true,
      emailEvidenceId: evidenceSummary.emailEvidenceId?.toString(),
      androidEvidenceId: evidenceSummary.androidEvidenceId?.toString(),
      utr: evidenceSummary.utr,
      matchedAmountPaise: evidenceSummary.matchedAmountPaise,
      verifiedAt: evidenceSummary.verifiedAt ? new Date(evidenceSummary.verifiedAt).toISOString() : undefined
    } : undefined,
    expiresAt: new Date(payment.expiresAt).toISOString(),
    createdAt: new Date(createdAt).toISOString(),
    updatedAt: new Date(payment.updatedAt ?? createdAt).toISOString()
  };
}

export interface IPaymentRepository {
  create(merchantId: string, data: any, environment?: EnvironmentType): Promise<any>;
  findById(merchantId: string, paymentId: string, environment?: EnvironmentType): Promise<any>;
  findByIdempotencyKey(merchantId: string, key: string, environment?: EnvironmentType): Promise<any>;
  findByOrderId(merchantId: string, orderId: string, environment?: EnvironmentType): Promise<any>;
  listByMerchant(merchantId: string, filter?: { status?: string; limit?: number; skip?: number; environment?: EnvironmentType }): Promise<{ items: any[]; total: number }>;
  updateStatus(merchantId: string, paymentId: string, status: PaymentStatus, environment?: EnvironmentType): Promise<any>;
}

export class MongoPaymentRepository implements IPaymentRepository {
  async create(merchantId: string, data: any, environment: EnvironmentType = 'PRODUCTION') {
    return PaymentRequestModel.create({ ...data, merchantId, environment: data.environment || environment });
  }

  async findById(merchantId: string, paymentId: string, environment: EnvironmentType = 'PRODUCTION') {
    return PaymentRequestModel.findOne({ _id: paymentId, merchantId, environment }).lean();
  }

  async findByIdempotencyKey(merchantId: string, key: string, environment: EnvironmentType = 'PRODUCTION') {
    return PaymentRequestModel.findOne({ merchantId, environment, idempotencyKey: key }).lean();
  }

  async findByOrderId(merchantId: string, orderId: string, environment: EnvironmentType = 'PRODUCTION') {
    return PaymentRequestModel.findOne({ merchantId, environment, orderId }).lean();
  }

  async listByMerchant(merchantId: string, filter?: { status?: string; limit?: number; skip?: number; environment?: EnvironmentType }) {
    const query: any = { merchantId, environment: filter?.environment || 'PRODUCTION' };
    if (filter?.status) {
      query.status = filter.status;
    }
    const limit = filter?.limit || 50;
    const skip = filter?.skip || 0;

    const [items, total] = await Promise.all([
      PaymentRequestModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PaymentRequestModel.countDocuments(query)
    ]);

    return { items, total };
  }

  async updateStatus(merchantId: string, paymentId: string, status: PaymentStatus, environment: EnvironmentType = 'PRODUCTION') {
    return PaymentRequestModel.findOneAndUpdate(
      { _id: paymentId, merchantId, environment },
      { $set: { status } },
      { new: true }
    ).lean();
  }
}

export class PaymentService {
  private upiAdapter = UpiAdapterFactory.getAdapter();

  constructor(
    private repo: IPaymentRepository,
    private merchantFinder: (id: string) => Promise<any> = (id) => findMerchantByIdDefensive(id)
  ) {}

  async createPayment(
    merchantId: string,
    input: any,
    environment: EnvironmentType = 'PRODUCTION',
    options: { allowDuringWorkflowVerification?: boolean } = {}
  ) {
    const validated = CreatePaymentRequestSchema.parse(input);

    // Idempotency check (strictly isolated by merchantId + environment)
    if (validated.idempotencyKey) {
      const existing = await this.repo.findByIdempotencyKey(merchantId, validated.idempotencyKey, environment);
      if (existing) {
        if (existing.amountPaise !== validated.amountPaise || existing.orderId !== validated.orderId) {
          const err: any = new Error('Idempotency key already used with different payment parameters');
          err.code = 'IDEMPOTENCY_KEY_CONFLICT';
          err.statusCode = 409;
          throw err;
        }
        return this.formatPaymentResponse(existing);
      }
    }

    // Check for duplicate active orderId (strictly isolated by merchantId + environment)
    const existingOrder = await this.repo.findByOrderId(merchantId, validated.orderId, environment);
    if (existingOrder && existingOrder.status === PaymentStatus.PENDING) {
      const err: any = new Error(`An active payment request for order ID "${validated.orderId}" already exists`);
      err.code = 'ORDER_ALREADY_EXISTS';
      err.statusCode = 409;
      throw err;
    }

    // Retrieve merchant configuration snapshot
    const merchant = (await this.merchantFinder(merchantId)) as any;
    if (!merchant) {
      const err: any = new Error('Merchant account not found');
      err.code = 'MERCHANT_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    if (merchant.status === 'SUSPENDED') {
      const err: any = new Error('Merchant account is suspended.');
      err.code = 'MERCHANT_SUSPENDED';
      err.statusCode = 403;
      throw err;
    }

    if (environment === 'PRODUCTION') {
      if (mongoose.connection.readyState === 1) {
        await merchantOnboardingService.assertLiveAccessAllowed(merchantId, options);
      } else if (
        (merchant.status && merchant.status !== 'ACTIVE') ||
        (merchant.liveActivation?.status && merchant.liveActivation.status !== 'ACTIVE' && !options.allowDuringWorkflowVerification)
      ) {
        const err: any = new Error('Merchant account is not active for live payments');
        err.code = 'LIVE_ACCESS_RESTRICTED';
        err.statusCode = 403;
        throw err;
      }
    }

    if (environment === 'PRODUCTION' && merchant.upiConfig?.isAcceptingPayments === false) {
      const err: any = new Error('Merchant is currently not accepting UPI payments');
      err.code = 'PAYMENT_ACCEPTANCE_DISABLED';
      err.statusCode = 403;
      throw err;
    }

    // Expiry calculation using dynamic platformConfigService
    const durationSeconds = validated.expiresInMinutes
      ? validated.expiresInMinutes * 60
      : platformConfigService.getPaymentExpirySeconds();
    const expiresAt = new Date(Date.now() + durationSeconds * 1000);
    const checkoutReference = security.generateCheckoutReference();

    let bankAccountId: string | undefined = undefined;
    let bankName: string | undefined = undefined;
    let accountSuffix: string | undefined = undefined;
    let merchantVpa: string;
    let merchantName: string;
    let upiUri: string;
    let qrDataUrl: string;

    if (environment === 'SANDBOX') {
      // Sandbox never requires real bank/UPI configuration and never generates a payable UPI QR
      merchantVpa = 'sandbox@nexvrapay.test';
      merchantName = `${merchant.upiConfig?.businessName || merchant.name} (Test Mode)`;
      bankName = 'NexvraPay Sandbox Simulator';
      accountSuffix = 'TEST';
      upiUri = `sandbox://nexvrapay.test/pay?ref=${encodeURIComponent(checkoutReference)}&am=${(validated.amountPaise / 100).toFixed(2)}`;
      qrDataUrl = buildSandboxQrDataUrl(checkoutReference, validated.amountPaise);
    } else {
      merchantVpa = merchant.upiConfig?.vpa;
      merchantName = merchant.upiConfig?.businessName || merchant.name;

      const requestedBankAccountId = validated.bankAccountId?.trim();

      if (requestedBankAccountId && requestedBankAccountId !== '' && requestedBankAccountId !== 'default') {
        if (!mongoose.isValidObjectId(requestedBankAccountId) || !mongoose.isValidObjectId(merchantId)) {
          const err: any = new Error('Specified merchant bank account not found or is disabled');
          err.code = 'BANK_ACCOUNT_NOT_FOUND';
          err.statusCode = 404;
          throw err;
        }
        const bankAcc = (await MerchantBankAccountModel.findOne({
          _id: requestedBankAccountId,
          merchantId,
          isActive: true
        }).lean()) as any;
        if (!bankAcc) {
          const err: any = new Error('Specified merchant bank account not found or is disabled');
          err.code = 'BANK_ACCOUNT_NOT_FOUND';
          err.statusCode = 404;
          throw err;
        }
        bankAccountId = bankAcc._id.toString();
        bankName = bankAcc.bankName;
        accountSuffix = bankAcc.accountSuffix;
        merchantVpa = bankAcc.upiId;
        merchantName = bankAcc.accountHolderName || merchantName;
      } else if (mongoose.isValidObjectId(merchantId)) {
        try {
          let defaultBankAcc: any = null;
          if (merchant.upiConfig?.vpa) {
            defaultBankAcc = await MerchantBankAccountModel.findOne({
              merchantId,
              upiId: merchant.upiConfig.vpa,
              isActive: true
            }).lean();
          }
          if (!defaultBankAcc) {
            defaultBankAcc = await MerchantBankAccountModel.findOne({
              merchantId,
              isActive: true
            }).sort({ isDefault: -1, createdAt: -1 }).lean();
          }
          if (defaultBankAcc) {
            bankAccountId = defaultBankAcc._id.toString();
            bankName = defaultBankAcc.bankName;
            accountSuffix = defaultBankAcc.accountSuffix;
            merchantVpa = defaultBankAcc.upiId || merchantVpa;
            merchantName = defaultBankAcc.accountHolderName || merchantName;
          }
        } catch {
          // Fallback gracefully in mock test / non-ObjectId environments
        }
      }

      if (!merchantVpa) {
        const err: any = new Error('Merchant has not configured a UPI ID (VPA) yet');
        err.code = 'UPI_NOT_CONFIGURED';
        err.statusCode = 400;
        throw err;
      }

      const qrResult = await this.upiAdapter.generatePaymentQr({
        payeeVpa: merchantVpa,
        payeeName: merchantName,
        amountPaise: validated.amountPaise,
        orderId: validated.orderId,
        note: validated.description || `Order ${validated.orderId}`
      });
      upiUri = qrResult.upiUri;
      qrDataUrl = qrResult.qrDataUrl;
    }

    const paymentData: any = {
      environment,
      purpose: options.allowDuringWorkflowVerification ? 'LIVE_WORKFLOW_VERIFICATION' : 'STANDARD',
      orderId: validated.orderId,
      amountPaise: validated.amountPaise,
      currency: 'INR',
      description: validated.description,
      merchantVpa,
      merchantName,
      bankAccountId,
      bankName,
      accountSuffix,
      upiUri,
      qrDataUrl,
      checkoutReference,
      status: PaymentStatus.PENDING,
      evidenceSummary: {
        hasEmailEvidence: false,
        hasAndroidEvidence: false
      },
      expiresAt
    };

    if (validated.idempotencyKey) {
      paymentData.idempotencyKey = validated.idempotencyKey;
    }

    let payment: any;
    try {
      payment = await this.repo.create(merchantId, paymentData, environment);
    } catch (createErr: any) {
      // Handle race condition on duplicate key (11000) for idempotencyKey or orderId
      if (createErr.code === 11000 && validated.idempotencyKey) {
        const existingAfterRace = await this.repo.findByIdempotencyKey(merchantId, validated.idempotencyKey, environment);
        if (existingAfterRace) {
          return this.formatPaymentResponse(existingAfterRace);
        }
      }
      throw createErr;
    }

    // Auto-match if compatible UNMATCHED evidence already arrived in the SAME environment
    try {
      if (mongoose.connection?.readyState === 1) {
        const { defaultEvidenceMatchingService } = await import('../evidence-matching/index.js');
        const { PaymentEvidenceModel } = await import('../../database/models.js');
        const candidateEvidence = await PaymentEvidenceModel.find({
          merchantId,
          environment,
          amountPaise: validated.amountPaise,
          status: 'UNMATCHED'
        }).sort({ receivedAt: 1 }).limit(5);

        for (const ev of candidateEvidence) {
          await defaultEvidenceMatchingService.matchEvidenceToPayment(merchantId, ev);
        }
        const reloaded = await this.repo.findById(merchantId, payment._id.toString(), environment);
        if (reloaded) payment = reloaded;
      }
    } catch {
      // Non-blocking in mock environments
    }

    return this.formatPaymentResponse(payment);
  }

  async getPayment(merchantId: string, paymentId: string, environment: EnvironmentType = 'PRODUCTION') {
    const payment = await this.repo.findById(merchantId, paymentId, environment);
    if (!payment) {
      const err: any = new Error('Payment request not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    // Auto-expire if payment window has passed
    if (new Date() > new Date(payment.expiresAt)) {
      if (payment.status === PaymentStatus.PENDING) {
        const expired = await this.repo.updateStatus(merchantId, paymentId, PaymentStatus.EXPIRED, environment);
        return this.formatPaymentResponse(expired);
      }
      if (payment.status === PaymentStatus.PARTIAL_SUCCESS) {
        // Invariant Rule 2: No promotion on timeout. Missing second evidence source moves payment to RECONCILIATION_REQUIRED
        const updated = await this.repo.updateStatus(merchantId, paymentId, PaymentStatus.RECONCILIATION_REQUIRED, environment);
        try {
          const { ReconciliationCaseModel } = await import('../../database/models.js');
          const existingCase = await ReconciliationCaseModel.findOne({
            merchantId,
            environment,
            paymentRequestId: paymentId,
            caseType: 'MISSING_SECOND_SOURCE'
          });
          if (!existingCase) {
            await ReconciliationCaseModel.create({
              merchantId,
              environment,
              paymentRequestId: paymentId,
              caseType: 'MISSING_SECOND_SOURCE',
              severity: 'HIGH',
              reason: 'PARTIAL_PAYMENT_EXPIRED_WITHOUT_SECOND_SOURCE',
              status: 'OPEN',
              orderId: payment.orderId,
              checkoutReference: payment.checkoutReference,
              expectedAmountPaise: payment.amountPaise,
              receivedAmountPaise: payment.evidenceSummary?.matchedAmountPaise || payment.amountPaise,
              utr: payment.evidenceSummary?.utr,
              bankAccountId: payment.bankAccountId,
              hasEmailEvidence: payment.evidenceSummary?.hasEmailEvidence || false,
              hasAndroidEvidence: payment.evidenceSummary?.hasAndroidEvidence || false,
              resolutionNotes: 'Payment window expired while in PARTIAL_SUCCESS. Exactly one evidence source was captured; second source never arrived.'
            });
          }
        } catch {
          // Non-blocking in mock environments
        }
        return this.formatPaymentResponse(updated);
      }
    }

    return this.formatPaymentResponse(payment);
  }

  async listPayments(merchantId: string, filter?: { status?: string; limit?: number; skip?: number; environment?: EnvironmentType }) {
    return this.repo.listByMerchant(merchantId, filter);
  }

  async cancelPayment(merchantId: string, paymentId: string, environment: EnvironmentType = 'PRODUCTION'): Promise<CancelPaymentResponse> {
    const payment = await this.repo.findById(merchantId, paymentId, environment);
    if (!payment) {
      const err: any = new Error('Payment request not found');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    if (payment.status !== PaymentStatus.PENDING) {
      const err: any = new Error(`Cannot cancel payment in status "${payment.status}". Only PENDING payments can be cancelled.`);
      err.code = 'INVALID_STATUS_FOR_CANCEL';
      err.statusCode = 400;
      throw err;
    }

    const updated = await this.repo.updateStatus(merchantId, paymentId, PaymentStatus.CANCELLED, environment);
    return {
      paymentId: updated._id.toString(),
      orderId: updated.orderId,
      status: PaymentStatus.CANCELLED,
      cancelledAt: new Date().toISOString()
    };
  }

  private formatPaymentResponse(payment: any): PaymentDetailsResponse {
    return {
      payment: serializePayment(payment),
      qrCodeUrl: payment.qrDataUrl,
      checkoutUrl: `/checkout/${payment.checkoutReference}`,
      dualSourceStatus: {
        hasEmailEvidence: payment.evidenceSummary?.hasEmailEvidence || false,
        hasAndroidEvidence: payment.evidenceSummary?.hasAndroidEvidence || false,
        isFullyVerified: payment.status === PaymentStatus.SUCCESS,
        disclosure: 'Non-custodial: funds transfer directly to merchant UPI. Payment success requires dual-source verification.'
      }
    };
  }
}

const paymentRepo = new MongoPaymentRepository();
export const paymentService = new PaymentService(paymentRepo, findMerchantByIdDefensive);

const router = Router();

// Enforce authentication on all payments management endpoints
router.use(requireAuth);

router.post('/', requireScope('payments:write'), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const merchantId = req.merchantId!;
    const environment = req.environment || 'PRODUCTION';
    const result = await paymentService.createPayment(merchantId, req.body, environment);
    const response: ApiResponse = {
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    };
    res.status(201).json(response);
  } catch (err) {
    next(err);
  }
});

router.get('/', requireScope('payments:read'), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const merchantId = req.merchantId!;
    const environment = req.environment || 'PRODUCTION';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
    const limit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 50;
    const skip = typeof req.query.skip === 'string' ? parseInt(req.query.skip, 10) : 0;

    const { items, total } = await paymentService.listPayments(merchantId, { status, limit, skip, environment });
    const formattedItems = items.map(serializePayment);

    const response: ApiResponse<PaymentListResponse> = {
      success: true,
      data: {
        items: formattedItems,
        payments: formattedItems,
        total,
        limit,
        skip
      },
      meta: { timestamp: new Date().toISOString() }
    };
    res.json(response);
  } catch (err) {
    next(err);
  }
});

router.get('/legacy', requireMerchantSession, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const merchantId = req.merchantId!;
    const limit = typeof req.query.limit === 'string' ? Math.min(100, Math.max(1, parseInt(req.query.limit, 10))) : 50;
    const skip = typeof req.query.skip === 'string' ? Math.max(0, parseInt(req.query.skip, 10)) : 0;
    const legacyQuery = {
      merchantId,
      $or: [
        { environment: 'LEGACY_UNCLASSIFIED' },
        { environment: { $exists: false } },
        { environment: null }
      ]
    };

    const [items, total] = await Promise.all([
      PaymentRequestModel.find(legacyQuery).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PaymentRequestModel.countDocuments(legacyQuery)
    ]);

    const formatted = items.map((item: any) => ({
      id: item._id.toString(),
      orderId: item.orderId,
      amountPaise: item.amountPaise,
      amountRupees: item.amountPaise / 100,
      status: item.status,
      environment: 'LEGACY_UNCLASSIFIED',
      isLegacyUnclassified: true,
      readOnly: true,
      checkoutReference: item.checkoutReference,
      createdAt: item.createdAt
    }));

    res.json({
      success: true,
      data: {
        items: formatted,
        payments: formatted,
        total,
        limit,
        skip,
        readOnly: true
      },
      meta: { timestamp: new Date().toISOString() }
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireScope('payments:read'), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const merchantId = req.merchantId!;
    const paymentId = req.params.id!;
    const environment = req.environment || 'PRODUCTION';
    const result = await paymentService.getPayment(merchantId, paymentId, environment);
    const response: ApiResponse = {
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    };
    res.json(response);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/cancel', requireScope('payments:write'), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const merchantId = req.merchantId!;
    const paymentId = req.params.id!;
    const environment = req.environment || 'PRODUCTION';
    const result = await paymentService.cancelPayment(merchantId, paymentId, environment);
    const response: ApiResponse<CancelPaymentResponse> = {
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    };
    res.json(response);
  } catch (err) {
    next(err);
  }
});

export const paymentsRouter = router;
