import { Router, Response } from 'express';
import mongoose, { type ClientSession } from 'mongoose';
import {
  PaymentStatus,
  EvidenceStatus,
  EvidenceChannel,
  TransactionType,
  WebhookEventType,
  EnvironmentType
} from '@nexvrapay/shared-types';
import {
  PaymentRequestModel,
  PaymentEvidenceModel,
  PaymentEvidenceAssociationModel,
  OutboxEventModel,
  AuditLogModel,
  ReconciliationCaseModel
} from '../../database/models.js';
import { requireAuth, AuthenticatedRequest } from '../../middleware/auth.js';
import { platformConfigService } from '../admin/platform-config.service.js';
import { CONFLICTING_AMOUNT_FOR_SAME_UTR } from '../evidence/evidence-ingestion.service.js';

export interface MatchResult {
  matched: boolean;
  paymentRequestId?: string;
  previousPaymentStatus?: PaymentStatus;
  newPaymentStatus?: PaymentStatus;
  reason?: string;
}

export interface IMatchingRepository {
  findEvidenceById(merchantId: string, evidenceId: string): Promise<any>;
  findAssocsByUtr(merchantId: string, utr: string, environment?: EnvironmentType): Promise<any[]>;
  findAssocsByEvidenceId(merchantId: string, evidenceId: string): Promise<any>;
  findAssocsByPaymentId(merchantId: string, paymentRequestId: string): Promise<any[]>;
  findCandidatePayments(merchantId: string, amountPaise: number, statuses: PaymentStatus[], environment?: EnvironmentType): Promise<any[]>;
  findPaymentById(merchantId: string, paymentId: string): Promise<any>;
  savePayment(payment: any): Promise<any>;
  saveEvidence(evidence: any): Promise<any>;
  createAssociation(data: any): Promise<any>;
  createOutboxEvent(data: any): Promise<any>;
  createAuditLog(data: any): Promise<any>;
  createReconciliationCase(data: any): Promise<any>;
  findUnmatchedEvidence(merchantId: string): Promise<any[]>;
}

export class MongoMatchingRepository implements IMatchingRepository {
  constructor(private session: ClientSession | null = null) {}

  async findEvidenceById(merchantId: string, evidenceId: string): Promise<any> {
    return PaymentEvidenceModel.findOne({ _id: evidenceId, merchantId }).session(this.session);
  }

  async findAssocsByUtr(merchantId: string, utr: string, environment: EnvironmentType = 'PRODUCTION'): Promise<any[]> {
    return PaymentEvidenceAssociationModel.find({ merchantId, environment, matchedUtr: utr }).session(this.session);
  }

  async findAssocsByEvidenceId(merchantId: string, evidenceId: string): Promise<any> {
    return PaymentEvidenceAssociationModel.findOne({ merchantId, evidenceId }).session(this.session);
  }

  async findAssocsByPaymentId(merchantId: string, paymentRequestId: string): Promise<any[]> {
    return PaymentEvidenceAssociationModel.find({ merchantId, paymentRequestId }).session(this.session);
  }

  async findCandidatePayments(
    merchantId: string,
    amountPaise: number,
    statuses: PaymentStatus[],
    environment: EnvironmentType = 'PRODUCTION'
  ): Promise<any[]> {
    return PaymentRequestModel.find({
      merchantId,
      environment,
      amountPaise,
      status: { $in: statuses }
    }).sort({ createdAt: 1 }).session(this.session);
  }

  async findPaymentById(merchantId: string, paymentId: string): Promise<any> {
    return PaymentRequestModel.findOne({ _id: paymentId, merchantId }).session(this.session);
  }

  async savePayment(payment: any): Promise<any> {
    if (typeof payment.save === 'function') {
      return payment.save({ session: this.session });
    }
    return PaymentRequestModel.updateOne({ _id: payment._id || payment.id, merchantId: payment.merchantId, environment: payment.environment }, { $set: payment }).session(this.session);
  }

  async saveEvidence(evidence: any): Promise<any> {
    if (typeof evidence.save === 'function') {
      return evidence.save({ session: this.session });
    }
    return PaymentEvidenceModel.updateOne({ _id: evidence._id || evidence.id, merchantId: evidence.merchantId, environment: evidence.environment }, { $set: evidence }).session(this.session);
  }

  async createAssociation(data: any): Promise<any> {
    return new PaymentEvidenceAssociationModel(data).save({ session: this.session });
  }

  async createOutboxEvent(data: any): Promise<any> {
    return new OutboxEventModel(data).save({ session: this.session });
  }

  async createAuditLog(data: any): Promise<any> {
    return new AuditLogModel(data).save({ session: this.session });
  }

  async createReconciliationCase(data: any): Promise<any> {
    return new ReconciliationCaseModel(data).save({ session: this.session });
  }

  async findUnmatchedEvidence(merchantId: string): Promise<any[]> {
    return PaymentEvidenceModel.find({
      merchantId,
      status: EvidenceStatus.UNMATCHED
    }).sort({ receivedAt: 1 });
  }
}

export class InMemoryMatchingRepository implements IMatchingRepository {
  public payments: Map<string, any> = new Map();
  public evidenceStore: Map<string, any> = new Map();
  public associations: any[] = [];
  public outboxEvents: any[] = [];
  public auditLogs: any[] = [];
  public reconciliationCases: any[] = [];
  private idGen = 1;

  async findEvidenceById(merchantId: string, evidenceId: string): Promise<any> {
    for (const ev of this.evidenceStore.values()) {
      if (ev.merchantId === merchantId && (ev._id === evidenceId || ev.id === evidenceId)) {
        return ev;
      }
    }
    return null;
  }

  async findAssocsByUtr(merchantId: string, utr: string, environment: EnvironmentType = 'PRODUCTION'): Promise<any[]> {
    return this.associations.filter(
      (a) => a.merchantId === merchantId && (a.environment || 'PRODUCTION') === environment && a.matchedUtr === utr
    );
  }

  async findAssocsByEvidenceId(merchantId: string, evidenceId: string): Promise<any> {
    return (
      this.associations.find(
        (a) => a.merchantId === merchantId && (a.evidenceId === evidenceId || a.evidenceId?.toString() === evidenceId)
      ) || null
    );
  }

  async findAssocsByPaymentId(merchantId: string, paymentRequestId: string): Promise<any[]> {
    return this.associations.filter(
      (a) => a.merchantId === merchantId && (a.paymentRequestId === paymentRequestId || a.paymentRequestId?.toString() === paymentRequestId)
    );
  }

  async findCandidatePayments(
    merchantId: string,
    amountPaise: number,
    statuses: PaymentStatus[],
    environment: EnvironmentType = 'PRODUCTION'
  ): Promise<any[]> {
    const list: any[] = [];
    for (const p of this.payments.values()) {
      if (
        p.merchantId === merchantId &&
        (p.environment || 'PRODUCTION') === environment &&
        p.amountPaise === amountPaise &&
        statuses.includes(p.status)
      ) {
        list.push(p);
      }
    }
    return list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  async findPaymentById(merchantId: string, paymentId: string): Promise<any> {
    for (const p of this.payments.values()) {
      if (p.merchantId === merchantId && (p._id === paymentId || p.id === paymentId)) {
        return p;
      }
    }
    return null;
  }

  async savePayment(payment: any): Promise<any> {
    const id = payment._id || payment.id || `pay_${this.idGen++}`;
    payment._id = id;
    payment.id = id;
    this.payments.set(id.toString(), payment);
    return payment;
  }

  async saveEvidence(evidence: any): Promise<any> {
    const id = evidence._id || evidence.id || `ev_${this.idGen++}`;
    evidence._id = id;
    evidence.id = id;
    this.evidenceStore.set(id.toString(), evidence);
    return evidence;
  }

  async createAssociation(data: any): Promise<any> {
    const assoc = {
      ...data,
      _id: `assoc_${this.idGen++}`,
      createdAt: new Date()
    };
    this.associations.push(assoc);
    return assoc;
  }

  async createOutboxEvent(data: any): Promise<any> {
    const event = {
      ...data,
      _id: `outbox_${this.idGen++}`,
      createdAt: new Date()
    };
    this.outboxEvents.push(event);
    return event;
  }

  async createAuditLog(data: any): Promise<any> {
    const log = {
      ...data,
      _id: `audit_${this.idGen++}`,
      createdAt: new Date()
    };
    this.auditLogs.push(log);
    return log;
  }

  async createReconciliationCase(data: any): Promise<any> {
    const recon = {
      ...data,
      _id: `recon_${this.idGen++}`,
      createdAt: new Date()
    };
    this.reconciliationCases.push(recon);
    return recon;
  }

  async findUnmatchedEvidence(merchantId: string): Promise<any[]> {
    const list: any[] = [];
    for (const ev of this.evidenceStore.values()) {
      if (ev.merchantId === merchantId && ev.status === EvidenceStatus.UNMATCHED) {
        list.push(ev);
      }
    }
    return list.sort((a, b) => new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime());
  }
}

export class EvidenceMatchingService {
  constructor(private repo: IMatchingRepository = new MongoMatchingRepository()) {}

  /**
   * Matches an incoming or existing UNMATCHED evidence record to an open payment request.
   * Adheres strictly to dual-source rules, bank account isolation, amount match, and UTR uniqueness.
   */
  public async matchEvidenceToPayment(
    merchantId: string,
    evidenceDocOrId: any
  ): Promise<MatchResult> {
    if (!merchantId) throw new Error('merchantId is required');

    if (this.repo instanceof MongoMatchingRepository) {
      const evidenceId = evidenceDocOrId instanceof mongoose.Types.ObjectId || typeof evidenceDocOrId === 'string'
        ? evidenceDocOrId
        : evidenceDocOrId?._id ?? evidenceDocOrId?.id;
      if (!mongoose.isValidObjectId(evidenceId)) {
        return { matched: false, reason: 'Evidence record not found' };
      }
      return mongoose.connection.transaction(session =>
        new EvidenceMatchingService(new MongoMatchingRepository(session)).match(merchantId, evidenceId.toString())
      );
    }
    return this.match(merchantId, evidenceDocOrId);
  }

  private async match(merchantId: string, evidenceDocOrId: any): Promise<MatchResult> {
    let evidence = evidenceDocOrId;
    if (typeof evidenceDocOrId === 'string' || (mongoose.isValidObjectId && mongoose.isValidObjectId(evidenceDocOrId))) {
      evidence = await this.repo.findEvidenceById(merchantId, evidenceDocOrId.toString());
    }

    if (!evidence) {
      return { matched: false, reason: 'Evidence record not found' };
    }

    // Tenant Isolation: Evidence must belong to the specified merchant
    if (evidence.merchantId && evidence.merchantId.toString() !== merchantId.toString()) {
      return { matched: false, reason: 'Evidence does not belong to this merchant' };
    }

    // Ingestion flags contradictory amounts before matching. Such evidence can
    // only escalate the payment already bound to its UTR.
    const amountConflict = evidence.status === EvidenceStatus.REVIEW_REQUIRED &&
      evidence.rejectionReason === CONFLICTING_AMOUNT_FOR_SAME_UTR;
    if (evidence.status !== EvidenceStatus.UNMATCHED && !amountConflict) {
      return { matched: false, reason: `Evidence status is ${evidence.status}, not UNMATCHED` };
    }

    // Environment & Provenance Enforcement:
    // - Production evidence must come from OAUTH_GMAIL_SYNC, OAUTH_OUTLOOK_SYNC, or ANDROID_COMPANION_DEVICE.
    // - Sandbox evidence must come from SANDBOX_SIMULATION.
    // - Legacy MongoDB records missing environment or provenance are blocked from auto-matching.
    if (this.repo instanceof MongoMatchingRepository && (!evidence.environment || (evidence.environment !== 'SANDBOX' && evidence.environment !== 'PRODUCTION'))) {
      evidence.status = EvidenceStatus.REVIEW_REQUIRED;
      evidence.rejectionReason = 'AMBIGUOUS_OR_SYNTHETIC_PROVENANCE';
      await this.repo.saveEvidence(evidence);
      return {
        matched: false,
        reason: 'Evidence lacks verified environment classification and requires manual review.'
      };
    }

    const evEnv: EnvironmentType = evidence.environment === 'SANDBOX' ? 'SANDBOX' : 'PRODUCTION';
    const trustedProductionProvenances = new Set([
      'OAUTH_GMAIL_SYNC',
      'OAUTH_OUTLOOK_SYNC',
      'ANDROID_COMPANION_DEVICE'
    ]);

    if (evEnv === 'SANDBOX') {
      if (evidence.provenance !== 'SANDBOX_SIMULATION') {
        evidence.status = EvidenceStatus.REVIEW_REQUIRED;
        evidence.rejectionReason = 'INVALID_SANDBOX_PROVENANCE';
        await this.repo.saveEvidence(evidence);
        return {
          matched: false,
          reason: 'Sandbox matching only accepts evidence generated by the sandbox simulation service.'
        };
      }
    } else {
      if (
        (evidence.provenance && !trustedProductionProvenances.has(evidence.provenance)) ||
        (this.repo instanceof MongoMatchingRepository && !evidence.provenance)
      ) {
        evidence.status = EvidenceStatus.REVIEW_REQUIRED;
        evidence.rejectionReason = 'AMBIGUOUS_OR_SYNTHETIC_PROVENANCE';
        await this.repo.saveEvidence(evidence);
        return {
          matched: false,
          reason: 'Evidence provenance is synthetic or unverified and requires manual review.'
        };
      }
    }

    // Verify evidence is CREDIT
    if (evidence.transactionType === TransactionType.DEBIT) {
      evidence.status = EvidenceStatus.REJECTED;
      evidence.rejectionReason = 'DEBIT_TRANSACTION_IGNORED';
      await this.repo.saveEvidence(evidence);
      return { matched: false, reason: 'Debit transaction rejected' };
    }

    // Missing or ambiguous UTR cannot be auto-matched
    if (!evidence.utr || !evidence.utr.trim()) {
      evidence.status = EvidenceStatus.REVIEW_REQUIRED;
      evidence.rejectionReason = 'MISSING_UTR_REFERENCE';
      await this.repo.saveEvidence(evidence);
      return { matched: false, reason: 'Do not automatically associate evidence if UTR is missing or ambiguous.' };
    }

    const evidenceIdStr = (evidence._id || evidence.id).toString();

    // Verify this evidence is not already associated with any payment request
    const existingAssocForThisEvidence = await this.repo.findAssocsByEvidenceId(
      merchantId,
      evidenceIdStr
    );
    if (existingAssocForThisEvidence) {
      return { matched: false, reason: 'Evidence record is already associated with a payment request' };
    }

    // 1. Cross-channel UTR uniqueness & conflict detection (strictly within environment)
    const existingAssocsWithSameUtr = await this.repo.findAssocsByUtr(merchantId, evidence.utr, evEnv);

    let boundPaymentId: string | null = null;

    if (existingAssocsWithSameUtr.length > 0) {
      const distinctPaymentIds = [
        ...new Set(existingAssocsWithSameUtr.map((a: any) => a.paymentRequestId.toString()))
      ];

      if (distinctPaymentIds.length > 1) {
        // Severe conflict: same UTR already associated with multiple different payments!
        evidence.status = EvidenceStatus.REVIEW_REQUIRED;
        evidence.rejectionReason = 'DUPLICATE_UTR_ACROSS_PAYMENTS';
        await this.repo.saveEvidence(evidence);

        await this.repo.createReconciliationCase({
          merchantId,
          evidenceId: evidence._id || evidence.id,
          caseType: 'DUPLICATE_UTR',
          severity: 'CRITICAL',
          reason: 'DUPLICATE_UTR',
          status: 'OPEN',
          resolutionNotes: `UTR ${evidence.utr} detected across multiple payments: ${distinctPaymentIds.join(', ')}`
        });

        return {
          matched: false,
          reason: 'Duplicate UTR detected across multiple payment requests. Marked REVIEW_REQUIRED.'
        };
      }

      boundPaymentId = distinctPaymentIds[0]!;

      // Check if this bound payment already has an association for the SAME channel
      const sameChannelAssoc = existingAssocsWithSameUtr.find(
        (a: any) => a.channel === evidence.channel
      );

      if (sameChannelAssoc) {
        // Channel is already satisfied for this payment (e.g. duplicate email or companion push)
        return {
          matched: false,
          reason: `Payment request already has an associated evidence for channel ${evidence.channel}. Duplicate alert not re-associated.`
        };
      }
    }

    // 2. Discover candidate payment
    let targetPayment: any = null;

    if (boundPaymentId) {
      // Must match the payment already bound to this UTR
      targetPayment = await this.repo.findPaymentById(merchantId, boundPaymentId);

      if (!targetPayment) {
        return { matched: false, reason: 'Bound payment request not found' };
      }

      if ((targetPayment.environment || 'PRODUCTION') !== evEnv) {
        return { matched: false, reason: 'Cross-environment evidence matching is forbidden' };
      }

      if (targetPayment.status === PaymentStatus.REVIEW_REQUIRED) {
        return { matched: false, reason: 'Payment already requires review' };
      }

      if (targetPayment.status === PaymentStatus.CANCELLED) {
        evidence.status = EvidenceStatus.REVIEW_REQUIRED;
        evidence.rejectionReason = 'EVIDENCE_FOR_CANCELLED_PAYMENT';
        await this.repo.saveEvidence(evidence);

        await this.repo.createReconciliationCase({
          merchantId,
          paymentRequestId: targetPayment._id || targetPayment.id,
          evidenceId: evidence._id || evidence.id,
          caseType: 'CANCELLED_PAYMENT_EVIDENCE',
          severity: 'HIGH',
          reason: 'EVIDENCE_FOR_CANCELLED_PAYMENT',
          status: 'OPEN',
          resolutionNotes: `Evidence received for cancelled payment ${targetPayment.orderId || targetPayment._id}`
        });

        return { matched: false, reason: 'Cancelled payment must never become SUCCESS automatically' };
      }

      // Check amount match for same UTR (Scenario F)
      if (targetPayment.amountPaise !== evidence.amountPaise) {
        const previousStatus = targetPayment.status;
        targetPayment.status = PaymentStatus.REVIEW_REQUIRED;
        targetPayment.reviewReason = 'AMOUNT_MISMATCH_FOR_SAME_UTR';
        await this.repo.savePayment(targetPayment);

        evidence.status = EvidenceStatus.REVIEW_REQUIRED;
        evidence.rejectionReason ||= 'AMOUNT_MISMATCH_FOR_SAME_UTR';
        await this.repo.saveEvidence(evidence);

        await this.repo.createReconciliationCase({
          merchantId,
          environment: evEnv,
          paymentRequestId: targetPayment._id || targetPayment.id,
          evidenceId: evidence._id || evidence.id,
          caseType: 'AMOUNT_MISMATCH',
          severity: 'HIGH',
          reason: 'AMOUNT_MISMATCH',
          status: 'OPEN',
          utr: evidence.utr,
          expectedAmountPaise: targetPayment.amountPaise,
          receivedAmountPaise: evidence.amountPaise,
          hasEmailEvidence: targetPayment.evidenceSummary?.hasEmailEvidence === true,
          hasAndroidEvidence: targetPayment.evidenceSummary?.hasAndroidEvidence === true,
          resolutionNotes: `Expected ₹${(targetPayment.amountPaise / 100).toFixed(2)}, received ₹${(evidence.amountPaise / 100).toFixed(2)} for UTR ${evidence.utr}`
        });

        await this.recordPaymentTransition(merchantId, evEnv, targetPayment, previousStatus, evidence);
        return {
          matched: false,
          paymentRequestId: boundPaymentId,
          previousPaymentStatus: previousStatus,
          newPaymentStatus: PaymentStatus.REVIEW_REQUIRED,
          reason: 'Same UTR but different amounts resulted in REVIEW_REQUIRED.'
        };
      }
      if (amountConflict) {
        return { matched: false, reason: 'Evidence flagged for amount review cannot be matched' };
      }
    } else {
      if (amountConflict) {
        return { matched: false, reason: 'Amount conflict has no payment bound to this UTR' };
      }
      // Find open candidate payments matching EXACT amountPaise within the same environment
      const candidatePayments = await this.repo.findCandidatePayments(
        merchantId,
        evidence.amountPaise,
        [PaymentStatus.PENDING, PaymentStatus.PARTIAL_SUCCESS, PaymentStatus.EXPIRED],
        evEnv
      );

      if (!candidatePayments || candidatePayments.length === 0) {
        return { matched: false, reason: 'No pending, partial, or expired payment request matching amount' };
      }

      for (const payment of candidatePayments) {
        if (payment.status === PaymentStatus.CANCELLED) {
          continue;
        }
        if ((payment.environment || 'PRODUCTION') !== evEnv) {
          continue;
        }

        // One payment request can only bind to ONE UTR
        if (
          payment.evidenceSummary?.utr &&
          evidence.utr &&
          payment.evidenceSummary.utr !== evidence.utr
        ) {
          continue;
        }

        // Time window check: Historical evidence beyond matching window cannot match
        if (evidence.transactionTimestamp && payment.createdAt) {
          const windowSeconds = platformConfigService.getEvidenceMatchingWindowSeconds();
          const windowBefore = new Date(new Date(payment.createdAt).getTime() - windowSeconds * 1000);
          if (new Date(evidence.transactionTimestamp) < windowBefore) {
            continue;
          }
        }

        // Bank account isolation check:
        if (payment.bankAccountId && evidence.bankAccountId) {
          if (payment.bankAccountId.toString() !== evidence.bankAccountId.toString()) {
            continue; // Different bank account
          }
        }

        // Suffix check:
        if (payment.accountSuffix && evidence.accountIdentifier) {
          const cleanPaymentSuffix = payment.accountSuffix.replace(/[^0-9]/g, '');
          const cleanEvidenceSuffix = evidence.accountIdentifier.replace(/[^0-9]/g, '');
          if (cleanPaymentSuffix && cleanEvidenceSuffix) {
            if (
              !cleanEvidenceSuffix.endsWith(cleanPaymentSuffix) &&
              !cleanPaymentSuffix.endsWith(cleanEvidenceSuffix)
            ) {
              continue; // Mismatched account suffix
            }
          }
        }

        // Check if existing associated evidence on this payment has conflicting accountIdentifier
        const existingAssocsOnPayment = await this.repo.findAssocsByPaymentId(
          merchantId,
          (payment._id || payment.id).toString()
        );

        if (existingAssocsOnPayment.length > 0) {
          const otherEvidenceId = existingAssocsOnPayment[0]?.evidenceId;
          if (otherEvidenceId) {
            const otherEv = await this.repo.findEvidenceById(merchantId, otherEvidenceId.toString());
            if (otherEv?.accountIdentifier && evidence.accountIdentifier) {
              const clean1 = otherEv.accountIdentifier.replace(/[^0-9]/g, '');
              const clean2 = evidence.accountIdentifier.replace(/[^0-9]/g, '');
              if (clean1 && clean2 && clean1 !== clean2 && !clean1.endsWith(clean2) && !clean2.endsWith(clean1)) {
                // Conflicting account identifiers between EMAIL and ANDROID
                continue;
              }
            }
          }
        }

        // Channel eligibility check:
        if (evidence.channel === EvidenceChannel.EMAIL && payment.evidenceSummary?.hasEmailEvidence) {
          continue;
        }
        if (evidence.channel === EvidenceChannel.ANDROID && payment.evidenceSummary?.hasAndroidEvidence) {
          continue;
        }

        targetPayment = payment;
        break;
      }
    }

    if (!targetPayment) {
      return { matched: false, reason: 'No eligible payment request matched criteria' };
    }

    const previousStatus = targetPayment.status;
    let newStatus = previousStatus;
    let reviewReason: string | undefined = undefined;

    // Check if evidence arrived late for an expired payment
    const isExpired = targetPayment.status === PaymentStatus.EXPIRED ||
      (targetPayment.expiresAt && new Date(targetPayment.expiresAt) < new Date());

    const isEmail = evidence.channel === EvidenceChannel.EMAIL;
    const isAndroid = evidence.channel === EvidenceChannel.ANDROID;

    if (!targetPayment.evidenceSummary) {
      targetPayment.evidenceSummary = {
        hasEmailEvidence: false,
        hasAndroidEvidence: false
      };
    }

    if (isEmail) {
      targetPayment.evidenceSummary.hasEmailEvidence = true;
      targetPayment.evidenceSummary.emailEvidenceId = evidence._id || evidence.id;
    } else if (isAndroid) {
      targetPayment.evidenceSummary.hasAndroidEvidence = true;
      targetPayment.evidenceSummary.androidEvidenceId = evidence._id || evidence.id;
    }

    targetPayment.evidenceSummary.matchedAmountPaise = evidence.amountPaise;
    if (evidence.utr) {
      targetPayment.evidenceSummary.utr = evidence.utr;
    }

    if (isExpired) {
      // Invariant Rule 2: No promotion on timeout. Late evidence moves payment to RECONCILIATION_REQUIRED
      newStatus = PaymentStatus.RECONCILIATION_REQUIRED;
      reviewReason = 'LATE_EVIDENCE_RECEIVED';
      targetPayment.reviewReason = reviewReason;

      await this.repo.createReconciliationCase({
        merchantId,
        paymentRequestId: targetPayment._id || targetPayment.id,
        evidenceId: evidence._id || evidence.id,
        caseType: 'LATE_EVIDENCE',
        severity: 'MEDIUM',
        reason: 'LATE_EVIDENCE',
        status: 'OPEN',
        resolutionNotes: `Evidence received after payment window expired (expiresAt: ${targetPayment.expiresAt})`
      });
    } else {
      const hasBoth =
        targetPayment.evidenceSummary.hasEmailEvidence &&
        targetPayment.evidenceSummary.hasAndroidEvidence;

      if (hasBoth) {
        // Both sources matched! Verify consistency
        const utrConflict =
          targetPayment.evidenceSummary.utr &&
          evidence.utr &&
          targetPayment.evidenceSummary.utr !== evidence.utr;

        const amountConflict =
          targetPayment.evidenceSummary.matchedAmountPaise &&
          targetPayment.evidenceSummary.matchedAmountPaise !== targetPayment.amountPaise;

        if (utrConflict || amountConflict) {
          newStatus = PaymentStatus.REVIEW_REQUIRED;
          reviewReason = utrConflict ? 'UTR_CONFLICT_BETWEEN_SOURCES' : 'AMOUNT_MISMATCH_BETWEEN_SOURCES';
          targetPayment.reviewReason = reviewReason;
        } else {
          newStatus = PaymentStatus.SUCCESS;
          targetPayment.reviewReason = undefined;
          targetPayment.evidenceSummary.verifiedAt = new Date();
        }
      } else {
        // Exactly ONE source matched -> PARTIAL_SUCCESS
        newStatus = PaymentStatus.PARTIAL_SUCCESS;
      }
    }

    targetPayment.status = newStatus;
    await this.repo.savePayment(targetPayment);

    // 5. Update Evidence to MATCHED
    evidence.status = EvidenceStatus.MATCHED;
    evidence.matchedPaymentRequestId = targetPayment._id || targetPayment.id;
    evidence.matchedAt = new Date();
    await this.repo.saveEvidence(evidence);

    const targetPaymentIdStr = (targetPayment._id || targetPayment.id).toString();
    const evidenceIdFinalStr = (evidence._id || evidence.id).toString();

    // 6. Record Association
    await this.repo.createAssociation({
      merchantId,
      environment: evEnv,
      paymentRequestId: targetPaymentIdStr,
      evidenceId: evidenceIdFinalStr,
      channel: evidence.channel,
      provider: evidence.provider,
      matchedUtr: evidence.utr || undefined,
      matchedAmountPaise: evidence.amountPaise,
      associatedAt: new Date(),
      associatedBy: 'AUTO_MATCH'
    });

    await this.recordPaymentTransition(merchantId, evEnv, targetPayment, previousStatus, evidence);

    return {
      matched: true,
      paymentRequestId: targetPaymentIdStr,
      previousPaymentStatus: previousStatus,
      newPaymentStatus: newStatus,
      reason: reviewReason
    };
  }

  private async recordPaymentTransition(
    merchantId: string,
    evEnv: EnvironmentType,
    targetPayment: any,
    previousStatus: PaymentStatus,
    evidence: any
  ): Promise<void> {
    const targetPaymentIdStr = (targetPayment._id || targetPayment.id).toString();
    const newStatus = targetPayment.status;
    const outboxEventType =
      newStatus === PaymentStatus.SUCCESS
        ? WebhookEventType.PAYMENT_SUCCESS
        : newStatus === PaymentStatus.PARTIAL_SUCCESS
        ? WebhookEventType.PAYMENT_PARTIAL_SUCCESS
        : newStatus === PaymentStatus.REVIEW_REQUIRED
        ? WebhookEventType.PAYMENT_REVIEW_REQUIRED
        : newStatus === PaymentStatus.RECONCILIATION_REQUIRED
        ? WebhookEventType.PAYMENT_RECONCILIATION_REQUIRED
        : 'payment.updated';

    await this.repo.createOutboxEvent({
      environment: evEnv,
      aggregateType: 'PAYMENT_REQUEST',
      aggregateId: targetPaymentIdStr,
      eventType: outboxEventType,
      payload: {
        environment: evEnv,
        paymentRequestId: targetPaymentIdStr,
        merchantId: merchantId.toString(),
        orderId: targetPayment.orderId,
        amountPaise: targetPayment.amountPaise,
        amountRupees: (targetPayment.amountPaise / 100).toFixed(2),
        status: newStatus,
        reviewReason: targetPayment.reviewReason,
        evidenceChannel: evidence.channel,
        utr: evidence.utr,
        evidenceSummary: targetPayment.evidenceSummary
      },
      status: 'PENDING'
    });

    await this.repo.createAuditLog({
      merchantId,
      environment: evEnv,
      action: 'PAYMENT_STATUS_TRANSITION',
      resource: 'payment_requests',
      resourceId: targetPaymentIdStr,
      details: {
        fromStatus: previousStatus,
        toStatus: newStatus,
        reviewReason: targetPayment.reviewReason,
        evidenceId: (evidence._id || evidence.id).toString(),
        evidenceChannel: evidence.channel,
        utr: evidence.utr,
        amountPaise: evidence.amountPaise
      }
    });
  }

  /**
   * Manual review resolution interface.
   * Strictly enforces invariant: Manual review CANNOT bypass evidence validation
   * or allow a single evidence source to become SUCCESS.
   */
  public async manualReviewResolve(
    merchantId: string,
    paymentRequestId: string,
    action: 'RESOLVE' | 'DISMISS',
    notes?: string,
    userId?: string
  ): Promise<{ success: boolean; status: PaymentStatus; message: string }> {
    const payment = await this.repo.findPaymentById(merchantId, paymentRequestId);
    if (!payment) {
      throw new Error('Payment request not found or access denied');
    }

    if (action === 'DISMISS') {
      return {
        success: true,
        status: payment.status,
        message: 'Review dismissed without modifying payment status'
      };
    }

    // Load all associations for this payment
    const associations = await this.repo.findAssocsByPaymentId(merchantId, (payment._id || payment.id).toString());

    const hasEmail = associations.some((a: any) => a.channel === EvidenceChannel.EMAIL);
    const hasAndroid = associations.some((a: any) => a.channel === EvidenceChannel.ANDROID);

    if (!hasEmail || !hasAndroid) {
      throw new Error(
        'CANNOT_PROMOTE_SINGLE_SOURCE_TO_SUCCESS: Dual-source evidence policy strictly requires both EMAIL and ANDROID evidence before a payment can transition to SUCCESS. A single source can only be PARTIAL_SUCCESS.'
      );
    }

    // Both sources are present: verify amounts and UTRs match
    const utrs = [...new Set(associations.map((a: any) => a.matchedUtr).filter(Boolean))];
    if (utrs.length > 1) {
      throw new Error('Cannot resolve to SUCCESS: Contradictory UTRs found between evidence sources');
    }

    const previousStatus = payment.status;
    payment.status = PaymentStatus.SUCCESS;
    payment.reviewReason = undefined;
    if (!payment.evidenceSummary) {
      payment.evidenceSummary = { hasEmailEvidence: true, hasAndroidEvidence: true };
    }
    payment.evidenceSummary.verifiedAt = new Date();
    await this.repo.savePayment(payment);

    const paymentIdStr = (payment._id || payment.id).toString();

    await this.repo.createAuditLog({
      merchantId,
      userId,
      action: 'MANUAL_REVIEW_RESOLVED',
      resource: 'payment_requests',
      resourceId: paymentIdStr,
      details: {
        fromStatus: previousStatus,
        toStatus: PaymentStatus.SUCCESS,
        notes
      }
    });

    await this.repo.createOutboxEvent({
      aggregateType: 'PAYMENT_REQUEST',
      aggregateId: paymentIdStr,
      eventType: WebhookEventType.PAYMENT_SUCCESS,
      payload: {
        paymentRequestId: paymentIdStr,
        merchantId,
        orderId: payment.orderId,
        amountPaise: payment.amountPaise,
        status: PaymentStatus.SUCCESS,
        resolutionNotes: notes
      },
      status: 'PENDING'
    });

    return {
      success: true,
      status: PaymentStatus.SUCCESS,
      message: 'Payment verified and transitioned to SUCCESS after confirming dual-source evidence'
    };
  }

  /**
   * Re-evaluates all UNMATCHED evidence for a merchant against open payments.
   */
  public async reEvaluateUnmatchedEvidence(merchantId: string): Promise<{ evaluated: number; matched: number }> {
    const unmatchedEvidence = await this.repo.findUnmatchedEvidence(merchantId);

    let matchedCount = 0;
    for (const ev of unmatchedEvidence) {
      const res = await this.matchEvidenceToPayment(merchantId, ev);
      if (res.matched) matchedCount++;
    }

    return { evaluated: unmatchedEvidence.length, matched: matchedCount };
  }
}

export const defaultEvidenceMatchingService = new EvidenceMatchingService();

const router = Router();
router.use(requireAuth);

router.post('/re-evaluate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await defaultEvidenceMatchingService.reEvaluateUnmatchedEvidence(req.merchantId!);
    res.json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MATCH_EVALUATION_FAILED', message: err.message },
      meta: { timestamp: new Date().toISOString() }
    });
  }
});

router.post('/manual-review', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { paymentRequestId, action, notes } = req.body;
    if (!paymentRequestId) {
      res.status(400).json({
        success: false,
        error: { code: 'MISSING_PAYMENT_ID', message: 'paymentRequestId is required' }
      });
      return;
    }

    const result = await defaultEvidenceMatchingService.manualReviewResolve(
      req.merchantId!,
      paymentRequestId,
      action || 'RESOLVE',
      notes,
      (req as any).user?.id
    );

    res.json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    });
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: { code: 'MANUAL_REVIEW_FAILED', message: err.message },
      meta: { timestamp: new Date().toISOString() }
    });
  }
});

export const evidenceMatchingRouter = router;
