import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  UserModel,
  MerchantModel,
  MerchantBankAccountModel,
  MerchantIntegrationModel,
  AndroidDeviceModel,
  EvidenceTemplateModel,
  PaymentRequestModel,
  AuditLogModel,
  findMerchantByIdDefensive,
  flexibleIdQuery
} from '../../database/models.js';
import {
  LiveActivationStatus,
  MerchantOnboardingStatusDto,
  OnboardingRequirementItemDto
} from '@nexvrapay/api-contracts';
import { platformConfigService } from '../admin/platform-config.service.js';

export interface IMerchantOnboardingRepository {
  findMerchant(merchantId: string): Promise<any>;
  findPrimaryUser?(merchantId: string): Promise<any>;
  findBankAccounts(merchantId: string): Promise<any[]>;
  findGmailIntegration(merchantId: string): Promise<any>;
  findAndroidDevices(merchantId: string): Promise<any[]>;
  findApprovedTemplates(merchantId: string): Promise<any[]>;
  findVerifiedLivePayment?(merchantId: string): Promise<any>;
  updateMerchantOnboarding(merchantId: string, updates: any): Promise<any>;
}

export class MongoMerchantOnboardingRepository implements IMerchantOnboardingRepository {
  async findMerchant(merchantId: string) {
    return findMerchantByIdDefensive(merchantId);
  }

  async findPrimaryUser(merchantId: string) {
    return UserModel.findOne({ merchantId }).sort({ createdAt: 1 }).lean();
  }

  async findBankAccounts(merchantId: string) {
    return MerchantBankAccountModel.find({ merchantId, isActive: true }).lean();
  }

  async findGmailIntegration(merchantId: string) {
    return MerchantIntegrationModel.findOne({ merchantId, type: 'GMAIL', isActive: true }).lean();
  }

  async findAndroidDevices(merchantId: string) {
    return AndroidDeviceModel.find({ merchantId, status: 'PAIRED' }).lean();
  }

  async findApprovedTemplates(merchantId: string) {
    return EvidenceTemplateModel.find({ merchantId, status: 'APPROVED', isArchived: { $ne: true } }).lean();
  }

  async findVerifiedLivePayment(merchantId: string) {
    return PaymentRequestModel.findOne({
      merchantId,
      environment: 'PRODUCTION',
      status: 'SUCCESS',
      'evidenceSummary.hasEmailEvidence': true,
      'evidenceSummary.hasAndroidEvidence': true
    })
      .sort({ updatedAt: -1 })
      .lean();
  }

  async updateMerchantOnboarding(merchantId: string, updates: any) {
    const updated = await MerchantModel.findByIdAndUpdate(merchantId, updates, { new: true }).lean();
    if (updated) return updated;
    await mongoose.connection.collection('merchants').updateOne(
      flexibleIdQuery(merchantId),
      updates
    );
    return findMerchantByIdDefensive(merchantId);
  }
}

const ANDROID_STALE_THRESHOLD_MS = Number(process.env.ANDROID_STALE_THRESHOLD_MS || 24 * 60 * 60 * 1000);

/**
 * Computes a deterministic SHA-256 hash binding live workflow verification to the
 * exact merchant configuration (bank accounts, UPI VPA, Gmail integration, Android devices,
 * and approved template versions).
 */
export function computeMerchantLiveConfigHash(params: {
  merchantId: string;
  upiVpa?: string | null;
  bankAccountIds: string[];
  gmailIntegrationId?: string | null;
  androidDeviceIds: string[];
  templateVersions: string[];
}): string {
  const normalized = JSON.stringify({
    merchantId: String(params.merchantId),
    upiVpa: (params.upiVpa || '').trim().toLowerCase(),
    bankAccountIds: [...params.bankAccountIds].sort(),
    gmailIntegrationId: params.gmailIntegrationId || null,
    androidDeviceIds: [...params.androidDeviceIds].sort(),
    templateVersions: [...params.templateVersions].sort()
  });
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export class MerchantOnboardingService {
  constructor(private repo: IMerchantOnboardingRepository = new MongoMerchantOnboardingRepository()) {}

  /**
   * Derive dynamic onboarding, integration health, and live activation status strictly from authoritative DB state.
   */
  async getOnboardingStatus(merchantId: string): Promise<MerchantOnboardingStatusDto> {
    const [merchant, primaryUser, bankAccounts, gmailIntegration, androidDevices, approvedTemplates, verifiedLivePayment] =
      await Promise.all([
        this.repo.findMerchant(merchantId),
        this.repo.findPrimaryUser ? this.repo.findPrimaryUser(merchantId) : Promise.resolve(null),
        this.repo.findBankAccounts(merchantId),
        this.repo.findGmailIntegration(merchantId),
        this.repo.findAndroidDevices(merchantId),
        this.repo.findApprovedTemplates(merchantId),
        this.repo.findVerifiedLivePayment ? this.repo.findVerifiedLivePayment(merchantId) : Promise.resolve(null)
      ]);

    if (!merchant) {
      const err: any = new Error('Merchant not found');
      err.code = 'MERCHANT_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const settings = platformConfigService.getSettings();
    const platformLiveEnabled = settings.livePaymentsEnabled !== false;
    const requireAdminApprovalForLive = settings.requireAdminApprovalForLive !== false;

    const emailVerified = primaryUser ? Boolean(primaryUser.emailVerified) : false;
    const accountSuspended = merchant.status === 'SUSPENDED' || merchant.liveActivation?.status === 'SUSPENDED';

    const profileComplete = Boolean(
      merchant.name &&
        merchant.email &&
        (merchant.businessProfile?.contactName || merchant.businessProfile?.businessCategory || merchant.upiConfig?.businessName)
    );
    const upiConfigured = Boolean(merchant.upiConfig?.vpa && merchant.upiConfig?.isAcceptingPayments);
    const bankAccountActive = Array.isArray(bankAccounts) && bankAccounts.length > 0;
    const bankAccountCount = bankAccounts?.length || 0;

    // Gmail health evaluation
    const hasAuthoritativeGmailToken = Boolean(
      gmailIntegration?.encryptedRefreshToken || gmailIntegration?.config?.refreshToken
    );
    let gmailStatus: NonNullable<MerchantOnboardingStatusDto['integrationHealth']>['gmailStatus'] = 'NOT_CONNECTED';
    if (gmailIntegration?.isActive) {
      if (gmailIntegration.status === 'REVOKED') {
        gmailStatus = 'REVOKED';
      } else if (gmailIntegration.status === 'DISCONNECTED') {
        gmailStatus = 'NOT_CONNECTED';
      } else if (gmailIntegration.status === 'EXPIRED') {
        gmailStatus = 'RECONNECT_REQUIRED';
      } else if (gmailIntegration.status === 'ERROR') {
        gmailStatus = gmailIntegration.lastSyncError?.toLowerCase().includes('refresh')
          ? 'TOKEN_REFRESH_FAILED'
          : 'ERROR';
      } else if (!hasAuthoritativeGmailToken) {
        gmailStatus = 'RECONNECT_REQUIRED';
      } else if (gmailIntegration.lastSyncStatus === 'FAILED') {
        gmailStatus = 'ERROR';
      } else if (!gmailIntegration.lastSyncAt || gmailIntegration.lastSyncStatus === 'NEVER') {
        gmailStatus = 'INITIAL_SYNC_PENDING';
      } else {
        gmailStatus = 'HEALTHY';
      }
    }

    const emailConnected = Boolean(
      gmailIntegration?.isActive &&
        hasAuthoritativeGmailToken &&
        (gmailStatus === 'HEALTHY' || gmailStatus === 'INITIAL_SYNC_PENDING')
    );
    const emailProvider = emailConnected ? 'GMAIL' : null;

    // Android device health evaluation
    const pairedDevices = Array.isArray(androidDevices) ? androidDevices : [];
    const pairedDeviceCount = pairedDevices.length;
    const androidDevicePaired = pairedDeviceCount > 0;
    const now = Date.now();
    const healthyDevice = pairedDevices.find((d: any) => {
      const lastSeen = d.lastHeartbeatAt ? new Date(d.lastHeartbeatAt).getTime() : 0;
      const isRecent = lastSeen > 0 && now - lastSeen <= ANDROID_STALE_THRESHOLD_MS;
      return Boolean(d.notificationAccessGranted) && isRecent;
    });
    const anyPermissionGranted = pairedDevices.some((d: any) => Boolean(d.notificationAccessGranted));
    const latestDevice = pairedDevices[0];

    let androidStatus: NonNullable<MerchantOnboardingStatusDto['integrationHealth']>['androidStatus'] = 'NOT_PAIRED';
    if (androidDevicePaired) {
      if (healthyDevice) {
        androidStatus = 'ONLINE';
      } else if (!anyPermissionGranted) {
        androidStatus = 'PERMISSION_MISSING';
      } else if (latestDevice?.lastError) {
        androidStatus = 'SYNC_FAILING';
      } else {
        androidStatus = 'OFFLINE_OR_STALE';
      }
    }

    const emailTemplateApproved =
      Array.isArray(approvedTemplates) &&
      approvedTemplates.some((t: any) => t.channel === 'EMAIL' && t.isActive !== false);
    const androidTemplateApproved =
      Array.isArray(approvedTemplates) &&
      approvedTemplates.some((t: any) => t.channel === 'ANDROID' && t.isActive !== false);

    const currentConfigHash = computeMerchantLiveConfigHash({
      merchantId,
      upiVpa: merchant.upiConfig?.vpa || null,
      bankAccountIds: (bankAccounts || []).map((b: any) => (b._id || b.id || '').toString()).filter(Boolean),
      gmailIntegrationId: gmailIntegration ? (gmailIntegration._id || gmailIntegration.id || 'gmail').toString() : null,
      androidDeviceIds: pairedDevices.map((d: any) => (d._id || d.id || '').toString()).filter(Boolean),
      templateVersions: (approvedTemplates || [])
        .map((t: any) => `${t.channel}:${(t._id || t.id || '').toString()}:v${t.version || 1}`)
    });

    const verifiedConfigHash = merchant.liveActivation?.verifiedConfigHash || null;
    const isConfigHashStale = Boolean(verifiedConfigHash && verifiedConfigHash !== currentConfigHash);

    const liveWorkflowVerifiedAt = isConfigHashStale
      ? null
      : merchant.liveActivation?.workflowVerifiedAt ||
        verifiedLivePayment?.evidenceSummary?.verifiedAt ||
        verifiedLivePayment?.updatedAt ||
        null;
    const workflowVerified = Boolean(liveWorkflowVerifiedAt);

    // Dual-source technical readiness
    const isReadyForDualSource =
      bankAccountActive &&
      upiConfigured &&
      emailConnected &&
      androidDevicePaired &&
      anyPermissionGranted &&
      emailTemplateApproved &&
      androidTemplateApproved;

    const isPartiallyReady = bankAccountActive && (emailConnected || androidDevicePaired);

    let readinessStatus: 'NOT_READY' | 'PARTIALLY_READY' | 'FULLY_READY' = 'NOT_READY';
    let readinessMessage =
      'Setup incomplete. Active receiving bank account, UPI ID, Gmail, Android Companion, and approved templates are required for Live Mode.';

    if (isReadyForDualSource) {
      readinessStatus = 'FULLY_READY';
      readinessMessage =
        'Dual-source verification configuration is complete. Payments can transition to SUCCESS upon matching both Email and Android evidence.';
    } else if (isPartiallyReady) {
      readinessStatus = 'PARTIALLY_READY';
      readinessMessage =
        'Single-source evidence mode detected. Full SUCCESS strictly requires both Email and Android Companion sources.';
    }

    const missingCapabilities: string[] = [];
    if (!emailVerified) missingCapabilities.push('Verified account email');
    if (!profileComplete) missingCapabilities.push('Business profile details');
    if (!bankAccountActive) missingCapabilities.push('Active receiving bank account');
    if (!upiConfigured) missingCapabilities.push('Merchant UPI ID (VPA)');
    if (!emailConnected) missingCapabilities.push('Gmail credit alert integration');
    if (!androidDevicePaired) missingCapabilities.push('Android companion device pairing');
    if (androidDevicePaired && !anyPermissionGranted) missingCapabilities.push('Android notification access permission');
    if (!emailTemplateApproved) missingCapabilities.push('Approved Email evidence template');
    if (!androidTemplateApproved) missingCapabilities.push('Approved Android notification template');

    // Compute authoritative Live Activation Status
    const storedLiveStatus = merchant.liveActivation?.status as LiveActivationStatus | undefined;
    let liveActivationStatus: LiveActivationStatus = 'NOT_READY';
    let recommendedNextAction = 'Complete your Sandbox test integration or configure your receiving bank account and UPI ID.';

    if (accountSuspended) {
      liveActivationStatus = 'SUSPENDED';
      recommendedNextAction = 'Live access is suspended. Contact platform support or resolve account restrictions.';
    } else if (storedLiveStatus === 'ACTION_REQUIRED') {
      liveActivationStatus = 'ACTION_REQUIRED';
      recommendedNextAction =
        merchant.liveActivation?.rejectionReason ||
        'Action required before Live Mode activation. Review missing requirements and resubmit.';
    } else if (storedLiveStatus === 'ACTIVE') {
      if (!platformLiveEnabled || !isReadyForDualSource) {
        liveActivationStatus = 'ACTION_REQUIRED';
        recommendedNextAction = !platformLiveEnabled
          ? 'Platform-wide live payments are currently paused by administrator policy.'
          : `Restore missing live requirements: ${missingCapabilities.join(', ')}.`;
      } else {
        liveActivationStatus = 'ACTIVE';
        recommendedNextAction = 'Live Mode is active. Monitor integration health and incoming payments.';
      }
    } else if (storedLiveStatus === 'VERIFICATION_PENDING') {
      liveActivationStatus = 'VERIFICATION_PENDING';
      recommendedNextAction = 'Your Live Mode activation request is under administrator review.';
    } else if (isReadyForDualSource && emailVerified && profileComplete && workflowVerified) {
      liveActivationStatus = 'READY_FOR_ACTIVATION';
      recommendedNextAction = requireAdminApprovalForLive
        ? 'All technical and workflow verification checks passed. Submit your Live Mode activation request for review.'
        : 'All checks passed. Activate Live Mode now.';
    } else if (isReadyForDualSource && emailVerified && profileComplete) {
      liveActivationStatus = 'READY_FOR_VERIFICATION';
      recommendedNextAction = 'Complete a merchant-authorized Live Workflow Verification payment to verify end-to-end evidence matching.';
    } else {
      liveActivationStatus = 'NOT_READY';
      if (missingCapabilities.length > 0) {
        recommendedNextAction = `Next required step: ${missingCapabilities[0]}.`;
      }
    }

    const requirements: OnboardingRequirementItemDto[] = [
      {
        key: 'email_verified',
        label: 'Account Email Verified',
        status: emailVerified ? 'COMPLETED' : 'PENDING',
        requiredForLive: true,
        explanation: emailVerified
          ? 'Your primary account email has been verified.'
          : 'Verify your account email address before requesting Live Mode.',
        actionLabel: 'Verify Email',
        actionTab: 'onboarding'
      },
      {
        key: 'business_profile',
        label: 'Business Profile',
        status: profileComplete ? 'COMPLETED' : 'PENDING',
        requiredForLive: true,
        explanation: 'Self-declared business display name, contact, and category for checkout clarity.',
        actionLabel: 'Complete Profile',
        actionTab: 'onboarding'
      },
      {
        key: 'bank_account',
        label: 'Receiving Bank Account',
        status: bankAccountActive ? 'COMPLETED' : 'PENDING',
        requiredForLive: true,
        explanation: 'Masked account suffix used to associate bank credit alerts with your payments.',
        actionLabel: 'Configure Bank Account',
        actionTab: 'accounts'
      },
      {
        key: 'upi_config',
        label: 'Merchant UPI ID (VPA)',
        status: upiConfigured ? 'COMPLETED' : 'PENDING',
        requiredForLive: true,
        explanation: 'Customer UPI payments settle directly to this VPA. NexvraPay never holds funds.',
        actionLabel: 'Configure UPI ID',
        actionTab: 'settings'
      },
      {
        key: 'gmail_integration',
        label: 'Gmail Credit Alert Integration',
        status:
          gmailStatus === 'HEALTHY' || gmailStatus === 'INITIAL_SYNC_PENDING'
            ? 'COMPLETED'
            : gmailStatus === 'NOT_CONNECTED'
              ? 'PENDING'
              : 'ACTION_REQUIRED',
        requiredForLive: true,
        explanation: 'Read-only Gmail access extracts bank credit alert emails as the first evidence channel.',
        actionLabel: emailConnected ? 'Check Gmail Sync' : 'Connect Gmail',
        actionTab: 'integrations',
        lastVerifiedAt: gmailIntegration?.lastSyncAt ? new Date(gmailIntegration.lastSyncAt).toISOString() : null
      },
      {
        key: 'android_companion',
        label: 'Android Companion & Notification Access',
        status:
          androidDevicePaired && anyPermissionGranted
            ? 'COMPLETED'
            : androidDevicePaired
              ? 'ACTION_REQUIRED'
              : 'PENDING',
        requiredForLive: true,
        explanation: 'Paired Android device captures banking push notifications as the second independent evidence channel.',
        actionLabel: androidDevicePaired ? 'Check Device Health' : 'Pair Android Device',
        actionTab: 'devices',
        lastVerifiedAt: latestDevice?.lastHeartbeatAt ? new Date(latestDevice.lastHeartbeatAt).toISOString() : null
      },
      {
        key: 'evidence_templates',
        label: 'Approved Evidence Templates (Email & Android)',
        status: emailTemplateApproved && androidTemplateApproved ? 'COMPLETED' : 'PENDING',
        requiredForLive: true,
        explanation: 'Approved parser rules for both EMAIL and ANDROID channels.',
        actionLabel: 'Configure Templates',
        actionTab: 'templates'
      },
      {
        key: 'live_workflow_verification',
        label: 'Live Workflow Verification',
        status: workflowVerified ? 'COMPLETED' : isReadyForDualSource ? 'PENDING' : 'BLOCKED',
        requiredForLive: true,
        explanation:
          'Merchant-authorized live test payment confirming real Email + Android evidence matching. SUCCESS indicates dual-source notification matching, not direct bank API settlement.',
        actionLabel: 'Run Verification',
        actionTab: 'onboarding',
        lastVerifiedAt: liveWorkflowVerifiedAt ? new Date(liveWorkflowVerifiedAt).toISOString() : null
      },
      {
        key: 'platform_and_admin_approval',
        label: requireAdminApprovalForLive ? 'Administrator Live Activation Review' : 'Platform Live Activation',
        status:
          !platformLiveEnabled
            ? 'BLOCKED'
            : liveActivationStatus === 'ACTIVE'
              ? 'COMPLETED'
              : liveActivationStatus === 'VERIFICATION_PENDING'
                ? 'UNDER_REVIEW'
                : liveActivationStatus === 'ACTION_REQUIRED'
                  ? 'ACTION_REQUIRED'
                  : liveActivationStatus === 'READY_FOR_ACTIVATION'
                    ? 'PENDING'
                    : 'BLOCKED',
        requiredForLive: true,
        explanation: !platformLiveEnabled
          ? 'Platform-wide live payments are currently disabled.'
          : requireAdminApprovalForLive
            ? 'Controlled beta requires administrator review before issuing live credentials or accepting live payments.'
            : 'Self-service live activation.',
        actionLabel: 'Request Live Activation',
        actionTab: 'onboarding',
        lastVerifiedAt: merchant.liveActivation?.reviewedAt
          ? new Date(merchant.liveActivation.reviewedAt).toISOString()
          : null
      }
    ];

    // Derived completed steps for checklist compatibility
    const derivedCompletedSteps: string[] = [];
    if (profileComplete) derivedCompletedSteps.push('business');
    if (upiConfigured && bankAccountActive) derivedCompletedSteps.push('upi');
    if (emailConnected) derivedCompletedSteps.push('email');
    if (androidDevicePaired && anyPermissionGranted) derivedCompletedSteps.push('android');
    if (emailTemplateApproved && androidTemplateApproved) derivedCompletedSteps.push('templates');
    if (isReadyForDualSource && workflowVerified) derivedCompletedSteps.push('review');

    const storedSteps = merchant.onboarding?.completedSteps || [];
    const allCompletedSteps = Array.from(new Set([...storedSteps, ...derivedCompletedSteps]));

    const currentStep = (merchant.onboarding?.currentStep ||
      (liveActivationStatus === 'ACTIVE' ? 'completed' : 'business')) as any;
    const isCompleted = Boolean(merchant.onboarding?.completed || liveActivationStatus === 'ACTIVE');
    const isDismissed = Boolean(merchant.onboarding?.dismissedAt);

    return {
      currentStep,
      completedSteps: allCompletedSteps,
      isCompleted,
      isDismissed,
      checks: {
        profileComplete,
        upiConfigured,
        bankAccountActive,
        bankAccountCount,
        emailConnected,
        emailProvider,
        androidDevicePaired,
        pairedDeviceCount,
        emailTemplateApproved,
        androidTemplateApproved
      },
      readinessStatus,
      readinessMessage,
      missingCapabilities,
      accountStatus: merchant.status,
      emailVerified,
      sandboxAccess: {
        enabled: merchant.status !== 'SUSPENDED',
        reason: merchant.status === 'SUSPENDED' ? 'Merchant account is suspended.' : undefined
      },
      liveActivationStatus,
      liveActivationEligible:
        platformLiveEnabled &&
        !accountSuspended &&
        emailVerified &&
        profileComplete &&
        isReadyForDualSource &&
        workflowVerified,
      platformLiveEnabled,
      requireAdminApprovalForLive,
      recommendedNextAction,
      liveWorkflowVerifiedAt: liveWorkflowVerifiedAt ? new Date(liveWorkflowVerifiedAt).toISOString() : null,
      liveActivationRequestedAt: merchant.liveActivation?.requestedAt
        ? new Date(merchant.liveActivation.requestedAt).toISOString()
        : null,
      liveActivationReviewedAt: merchant.liveActivation?.reviewedAt
        ? new Date(merchant.liveActivation.reviewedAt).toISOString()
        : null,
      liveActivationRejectionReason: merchant.liveActivation?.rejectionReason || null,
      integrationHealth: {
        gmailStatus,
        gmailLastSyncAt: gmailIntegration?.lastSyncAt ? new Date(gmailIntegration.lastSyncAt).toISOString() : null,
        gmailError: gmailIntegration?.lastSyncError || null,
        androidStatus,
        androidLastSeenAt: latestDevice?.lastHeartbeatAt ? new Date(latestDevice.lastHeartbeatAt).toISOString() : null,
        androidNotificationAccess: anyPermissionGranted,
        androidPendingSyncCount: latestDevice?.pendingUploadCount || 0
      },
      requirements
    };
  }

  /**
   * Authoritative server-side enforcement for Live Mode operations (payments, links, checkout, live keys).
   */
  async assertLiveAccessAllowed(
    merchantId: string,
    options: { allowDuringWorkflowVerification?: boolean } = {}
  ): Promise<MerchantOnboardingStatusDto> {
    const status = await this.getOnboardingStatus(merchantId);

    if (status.accountStatus === 'SUSPENDED' || status.liveActivationStatus === 'SUSPENDED') {
      const err: any = new Error('Merchant account or live access is suspended.');
      err.code = 'MERCHANT_SUSPENDED';
      err.statusCode = 403;
      throw err;
    }

    if (!status.platformLiveEnabled) {
      const err: any = new Error('Live Mode payments are currently disabled by platform policy. Use Sandbox Mode for testing.');
      err.code = 'PLATFORM_LIVE_DISABLED';
      err.statusCode = 403;
      throw err;
    }

    if (options.allowDuringWorkflowVerification) {
      if (
        !status.emailVerified ||
        !status.checks.profileComplete ||
        !status.checks.bankAccountActive ||
        !status.checks.upiConfigured ||
        !status.checks.emailConnected ||
        !status.checks.androidDevicePaired ||
        !status.checks.emailTemplateApproved ||
        !status.checks.androidTemplateApproved
      ) {
        const err: any = new Error(
          `Cannot start Live Workflow Verification until prerequisites are complete: ${status.missingCapabilities.join(', ')}`
        );
        err.code = 'LIVE_VERIFICATION_PREREQUISITES_MISSING';
        err.statusCode = 403;
        throw err;
      }
      return status;
    }

    if (status.liveActivationStatus !== 'ACTIVE') {
      const err: any = new Error(
        `Live Mode is not active for this merchant (current status: ${status.liveActivationStatus}). ${status.recommendedNextAction}`
      );
      err.code = 'LIVE_ACCESS_RESTRICTED';
      err.statusCode = 403;
      throw err;
    }

    return status;
  }

  /**
   * Merchant requests Live Mode activation once prerequisites & workflow verification pass.
   */
  async requestLiveActivation(merchantId: string, userId?: string, notes?: string): Promise<MerchantOnboardingStatusDto> {
    const status = await this.getOnboardingStatus(merchantId);
    if (!status.liveActivationEligible) {
      const err: any = new Error(
        `Live Mode activation requirements are not satisfied: ${status.recommendedNextAction}`
      );
      err.code = 'LIVE_ACTIVATION_NOT_ELIGIBLE';
      err.statusCode = 400;
      throw err;
    }

    const nextStatus: LiveActivationStatus = status.requireAdminApprovalForLive ? 'VERIFICATION_PENDING' : 'ACTIVE';
    await this.repo.updateMerchantOnboarding(merchantId, {
      $set: {
        'liveActivation.status': nextStatus,
        'liveActivation.requestedAt': new Date(),
        'liveActivation.rejectionReason': null,
        ...(nextStatus === 'ACTIVE'
          ? {
              'liveActivation.reviewedAt': new Date(),
              'liveActivation.reviewedBy': 'AUTO_POLICY',
              'onboarding.completed': true,
              'onboarding.currentStep': 'completed'
            }
          : {})
      }
    });

    await AuditLogModel.create({
      merchantId,
      environment: 'PRODUCTION',
      userId,
      action: nextStatus === 'ACTIVE' ? 'LIVE_ACTIVATION_SELF_APPROVED' : 'LIVE_ACTIVATION_REQUESTED',
      resource: 'merchants',
      resourceId: merchantId,
      details: { notes: notes || null, nextStatus }
    }).catch(() => {});

    return this.getOnboardingStatus(merchantId);
  }

  /**
   * Update the current step in the guided onboarding wizard.
   */
  async updateOnboardingStep(
    merchantId: string,
    currentStep: string,
    markStepCompleted?: string
  ): Promise<MerchantOnboardingStatusDto> {
    const updateOps: any = {
      $set: {
        'onboarding.currentStep': currentStep
      }
    };

    if (markStepCompleted) {
      updateOps.$addToSet = {
        'onboarding.completedSteps': markStepCompleted
      };
    }

    if (currentStep === 'completed') {
      updateOps.$set['onboarding.completed'] = true;
    }

    await this.repo.updateMerchantOnboarding(merchantId, updateOps);
    return this.getOnboardingStatus(merchantId);
  }

  /**
   * Dismiss the onboarding checklist banner on merchant dashboard.
   */
  async dismissOnboarding(merchantId: string): Promise<{ success: boolean }> {
    await this.repo.updateMerchantOnboarding(merchantId, {
      $set: {
        'onboarding.dismissedAt': new Date()
      }
    });
    return { success: true };
  }
}

export const merchantOnboardingService = new MerchantOnboardingService();
