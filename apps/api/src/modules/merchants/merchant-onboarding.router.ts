import { Router, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { requireAuth, requireMerchantSession, AuthenticatedRequest } from '../../middleware/auth.js';
import {
  UpdateOnboardingStepSchema,
  StartLiveVerificationSchema,
  RequestLiveActivationSchema
} from '@nexvrapay/validation';
import { merchantOnboardingService } from './merchant-onboarding.service.js';
import { paymentService } from '../payments/index.js';
import { PaymentRequestModel, MerchantModel, flexibleIdQuery } from '../../database/models.js';
import { authRateLimiter } from '../../middleware/rate-limiter.js';

export const merchantOnboardingRouter = Router();

// All onboarding endpoints require an authenticated merchant session (not API keys)
merchantOnboardingRouter.use(requireAuth, requireMerchantSession);

/**
 * GET /status - Fetch real-time onboarding checklist, health, and live activation readiness
 */
merchantOnboardingRouter.get(
  '/status',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const merchantId = req.merchantId!;
      const status = await merchantOnboardingService.getOnboardingStatus(merchantId);

      res.json({
        success: true,
        data: status,
        meta: { timestamp: new Date().toISOString() }
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /step - Update current onboarding step and mark steps completed
 */
merchantOnboardingRouter.post(
  '/step',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const merchantId = req.merchantId!;
      const validation = UpdateOnboardingStepSchema.safeParse(req.body);
      if (!validation.success) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_ONBOARDING_INPUT',
            message: 'Invalid onboarding step parameters',
            details: validation.error.flatten()
          }
        });
        return;
      }

      const { currentStep, markStepCompleted } = validation.data;
      const updated = await merchantOnboardingService.updateOnboardingStep(
        merchantId,
        currentStep,
        markStepCompleted
      );

      res.json({
        success: true,
        data: updated,
        meta: { timestamp: new Date().toISOString() }
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /live-verification/start - Initiate a merchant-authorized live workflow verification payment
 */
merchantOnboardingRouter.post(
  '/live-verification/start',
  authRateLimiter,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const merchantId = req.merchantId!;
      const parsed = StartLiveVerificationSchema.parse(req.body || {});
      await merchantOnboardingService.assertLiveAccessAllowed(merchantId, {
        allowDuringWorkflowVerification: true
      });

      // Atomic ownership-tokenized reservation lock to prevent concurrent double-creation
      const lockToken = crypto.randomBytes(16).toString('hex');
      const lockExpiry = new Date(Date.now() - 15_000);
      const locked = await MerchantModel.findOneAndUpdate(
        {
          ...flexibleIdQuery(merchantId),
          $or: [
            { 'liveActivation.verificationLockAt': { $exists: false } },
            { 'liveActivation.verificationLockAt': null },
            { 'liveActivation.verificationLockAt': { $lt: lockExpiry } }
          ]
        },
        {
          $set: {
            'liveActivation.verificationLockAt': new Date(),
            'liveActivation.verificationLockToken': lockToken
          }
        },
        { new: true }
      ).lean();

      if (!locked) {
        res.status(409).json({
          success: false,
          error: {
            code: 'VERIFICATION_REQUEST_IN_PROGRESS',
            message: 'Another live workflow verification request is already being created. Please retry shortly.'
          },
          meta: { timestamp: new Date().toISOString() }
        });
        return;
      }

      let created;
      try {
        // Prevent abuse: allow at most 1 active PENDING or PARTIAL_SUCCESS live verification payment per merchant
        const activePendingCount = await PaymentRequestModel.countDocuments({
          merchantId,
          environment: 'PRODUCTION',
          status: { $in: ['PENDING', 'PARTIAL_SUCCESS'] },
          purpose: 'LIVE_WORKFLOW_VERIFICATION',
          expiresAt: { $gt: new Date() }
        });
        if (activePendingCount >= 1) {
          res.status(429).json({
            success: false,
            error: {
              code: 'VERIFICATION_ALREADY_PENDING',
              message: 'A live workflow verification payment is already active. Complete or wait for it to expire before starting another.'
            },
            meta: { timestamp: new Date().toISOString() }
          });
          return;
        }

        const orderId = `LIVE_VERIFY_${Date.now()}`;
        created = await paymentService.createPayment(
          merchantId,
          {
            amountPaise: parsed.amountPaise,
            orderId,
            bankAccountId: parsed.bankAccountId,
            description: 'NexvraPay Live Workflow Verification (Dual-Source Evidence Test)',
            expiresInMinutes: 15
          },
          'PRODUCTION',
          { allowDuringWorkflowVerification: true }
        );
      } catch (err: any) {
        if (err?.code === 11000) {
          res.status(429).json({
            success: false,
            error: {
              code: 'VERIFICATION_ALREADY_PENDING',
              message: 'A live workflow verification payment is already active for this merchant.'
            },
            meta: { timestamp: new Date().toISOString() }
          });
          return;
        }
        throw err;
      } finally {
        // Conditional release: NEVER release a lock acquired by a different request
        await MerchantModel.updateOne(
          {
            ...flexibleIdQuery(merchantId),
            'liveActivation.verificationLockToken': lockToken
          },
          {
            $unset: {
              'liveActivation.verificationLockAt': 1,
              'liveActivation.verificationLockToken': 1
            }
          }
        ).catch(() => {});
      }

      res.status(201).json({
        success: true,
        data: created,
        meta: { timestamp: new Date().toISOString() }
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /live-activation/request - Request Live Mode activation after prerequisites & workflow verification pass
 */
merchantOnboardingRouter.post(
  '/live-activation/request',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const merchantId = req.merchantId!;
      const parsed = RequestLiveActivationSchema.parse(req.body || {});
      const status = await merchantOnboardingService.requestLiveActivation(
        merchantId,
        req.user?.userId,
        parsed.notes
      );

      res.json({
        success: true,
        data: status,
        meta: { timestamp: new Date().toISOString() }
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /dismiss - Dismiss the onboarding checklist banner
 */
merchantOnboardingRouter.post(
  '/dismiss',
  async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const merchantId = req.merchantId!;
      const result = await merchantOnboardingService.dismissOnboarding(merchantId);

      res.json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() }
      });
    } catch (err) {
      next(err);
    }
  }
);
