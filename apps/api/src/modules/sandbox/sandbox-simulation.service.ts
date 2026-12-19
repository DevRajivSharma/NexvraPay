import crypto from 'crypto';
import {
  EvidenceProvider,
  PaymentStatus,
  TransactionType
} from '@nexvrapay/shared-types';
import { SandboxSimulatePaymentSchema } from '@nexvrapay/validation';
import {
  AuditLogModel,
  PaymentRequestModel
} from '../../database/models.js';
import { config } from '../../config/index.js';
import { defaultEvidenceIngestionService, EvidenceIngestionService } from '../evidence/evidence-ingestion.service.js';
import { defaultEvidenceMatchingService, EvidenceMatchingService } from '../evidence-matching/index.js';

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

export interface SandboxSimulationResult {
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

export class SandboxSimulationService {
  constructor(
    private ingestionService: EvidenceIngestionService = defaultEvidenceIngestionService,
    private matchingService: EvidenceMatchingService = defaultEvidenceMatchingService
  ) {}

  /**
   * Computes a deterministic, unforgeable capability token scoped strictly to a SANDBOX checkout session.
   */
  public static computeSimulationToken(paymentId: string, checkoutReference: string): string {
    return crypto
      .createHmac('sha256', config.JWT_ACCESS_SECRET)
      .update(`sandbox_sim:${paymentId}:${checkoutReference}`)
      .digest('hex');
  }

  public static verifySimulationToken(paymentId: string, checkoutReference: string, providedToken: string): boolean {
    if (!providedToken || typeof providedToken !== 'string') return false;
    const expected = this.computeSimulationToken(paymentId, checkoutReference);
    const bufA = Buffer.from(expected, 'utf8');
    const bufB = Buffer.from(providedToken.trim(), 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  public static generateSandboxUtr(): string {
    const rand = crypto.randomBytes(5).toString('hex').toUpperCase();
    return `SBX${rand}`.slice(0, 14);
  }

  /**
   * Executes a server-side sandbox payment simulation using the real evidence ingestion & matching engine.
   * Strictly rejects non-SANDBOX payments.
   */
  public async simulate(
    merchantId: string,
    rawInput: unknown,
    actorId = 'sandbox_simulator'
  ): Promise<SandboxSimulationResult> {
    const parsed = SandboxSimulatePaymentSchema.parse(rawInput);

    if (!parsed.paymentId && !parsed.checkoutReference) {
      const err: any = new Error('Either paymentId or checkoutReference is required.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const query: any = { merchantId, environment: 'SANDBOX' };
    if (parsed.paymentId) {
      query._id = parsed.paymentId;
    } else if (parsed.checkoutReference) {
      query.checkoutReference = parsed.checkoutReference;
    }

    const payment = await PaymentRequestModel.findOne(query);
    if (!payment) {
      const err: any = new Error('Sandbox payment request not found.');
      err.code = 'NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    if (payment.environment !== 'SANDBOX') {
      const err: any = new Error('Simulation is strictly restricted to SANDBOX payments.');
      err.code = 'SANDBOX_ONLY_OPERATION';
      err.statusCode = 403;
      throw err;
    }

    const previousStatus = payment.status as PaymentStatus;
    const scenario = parsed.scenario as SandboxScenario;
    const paymentIdStr = payment._id.toString();
    const utr = parsed.customUtr || SandboxSimulationService.generateSandboxUtr();
    const evidenceResults: SandboxSimulationResult['evidenceResults'] = [];

    const ingestAndMatch = async (opts: {
      channel: 'EMAIL' | 'ANDROID';
      amountPaise: number;
      utrValue: string;
      msgId: string;
      receivedAtOffsetMs?: number;
    }) => {
      const provider = opts.channel === 'EMAIL' ? EvidenceProvider.GMAIL : EvidenceProvider.ANDROID_COMPANION;
      const senderOrPackage = opts.channel === 'EMAIL' ? 'sandbox-alerts@nexvrapay.test' : 'com.nexvrapay.sandbox';
      const ts = new Date(Date.now() + (opts.receivedAtOffsetMs || 0));
      const amountRupees = (opts.amountPaise / 100).toFixed(2);

      const ing = await this.ingestionService.ingestEvidence(
        {
          merchantId,
          provider,
          providerMessageId: opts.msgId,
          senderOrPackage,
          rawText: `[SANDBOX SIMULATION] Credited INR ${amountRupees} via UPI Ref ${opts.utrValue}`,
          amountPaise: opts.amountPaise,
          utr: opts.utrValue,
          transactionTimestamp: ts,
          transactionType: TransactionType.CREDIT
        },
        { trustedProvenance: 'SANDBOX_SIMULATION', environment: 'SANDBOX' }
      );

      let matched = false;
      let reason: string | undefined;
      if (ing.evidenceId && !ing.isDuplicate) {
        const mRes = await this.matchingService.matchEvidenceToPayment(merchantId, ing.evidenceId);
        matched = mRes.matched;
        reason = mRes.reason;
      } else if (ing.isDuplicate) {
        reason = 'DUPLICATE_EVIDENCE';
      }

      evidenceResults.push({
        channel: opts.channel,
        ingestionStatus: ing.status,
        isDuplicate: ing.isDuplicate,
        matched,
        reason
      });
    };

    switch (scenario) {
      case 'DUAL_SOURCE_SUCCESS': {
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_email_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        await ingestAndMatch({
          channel: 'ANDROID',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_android_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        break;
      }

      case 'EMAIL_ONLY':
      case 'DELAYED_EVIDENCE': {
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_email_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`,
          receivedAtOffsetMs: scenario === 'DELAYED_EVIDENCE' ? 120000 : 0
        });
        break;
      }

      case 'ANDROID_ONLY': {
        await ingestAndMatch({
          channel: 'ANDROID',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_android_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        break;
      }

      case 'CONFLICTING_EVIDENCE': {
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_email_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        await ingestAndMatch({
          channel: 'ANDROID',
          amountPaise: payment.amountPaise + 100, // Deliberate mismatch on same UTR
          utrValue: utr,
          msgId: `sbx_android_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        break;
      }

      case 'INCORRECT_AMOUNT': {
        const wrongAmount = parsed.customAmountPaise || payment.amountPaise + 500;
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: wrongAmount,
          utrValue: utr,
          msgId: `sbx_email_amt_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        break;
      }

      case 'INCORRECT_UTR': {
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_email_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        const otherUtr = SandboxSimulationService.generateSandboxUtr();
        await ingestAndMatch({
          channel: 'ANDROID',
          amountPaise: payment.amountPaise,
          utrValue: otherUtr,
          msgId: `sbx_android_mismatch_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        break;
      }

      case 'DUPLICATE_EVIDENCE': {
        const fixedMsgId = `sbx_dup_${paymentIdStr}_${utr}`;
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: fixedMsgId
        });
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: fixedMsgId
        });
        break;
      }

      case 'DUPLICATE_UTR': {
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_email_u1_${crypto.randomBytes(4).toString('hex')}`
        });
        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_email_u2_${crypto.randomBytes(4).toString('hex')}`
        });
        break;
      }

      case 'EXPIRE_PAYMENT': {
        payment.expiresAt = new Date(Date.now() - 60000);
        if (payment.status === PaymentStatus.PENDING) {
          payment.status = PaymentStatus.EXPIRED;
        }
        await payment.save();
        break;
      }

      case 'LATE_EVIDENCE_AFTER_EXPIRY': {
        payment.expiresAt = new Date(Date.now() - 60000);
        if (payment.status === PaymentStatus.PENDING) {
          payment.status = PaymentStatus.EXPIRED;
        }
        await payment.save();

        await ingestAndMatch({
          channel: 'EMAIL',
          amountPaise: payment.amountPaise,
          utrValue: utr,
          msgId: `sbx_late_${paymentIdStr}_${crypto.randomBytes(4).toString('hex')}`
        });
        break;
      }
    }

    const updatedPayment = await PaymentRequestModel.findById(payment._id);
    const currentStatus = (updatedPayment?.status || previousStatus) as PaymentStatus;

    AuditLogModel.create({
      merchantId,
      environment: 'SANDBOX',
      actorId,
      action: 'SANDBOX_SIMULATION_EXECUTED',
      resource: 'payment_requests',
      resourceId: paymentIdStr,
      details: {
        scenario,
        previousStatus,
        currentStatus
      }
    }).catch(() => {});

    return {
      paymentId: paymentIdStr,
      checkoutReference: payment.checkoutReference,
      scenario,
      environment: 'SANDBOX',
      previousStatus,
      currentStatus,
      simulatedUtr: utr,
      evidenceResults
    };
  }
}

export const defaultSandboxSimulationService = new SandboxSimulationService();
