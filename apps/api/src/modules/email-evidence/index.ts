import { Router, Response } from 'express';
import { requireAuth, AuthenticatedRequest } from '../../middleware/auth.js';
import { AuditLogModel } from '../../database/models.js';

const router = Router();
router.use(requireAuth);

/**
 * POST /v1/email-evidence/ingest - External manual email evidence ingestion is disabled.
 * Production email evidence must originate from server-side OAuth integration sync (Gmail/Outlook).
 */
router.post('/ingest', async (req: AuthenticatedRequest, res: Response) => {
  // Record security audit event without storing raw notification/email content or secrets
  AuditLogModel.create({
    merchantId: req.merchantId,
    actorId: req.user?.userId || 'api_key',
    actorType: req.authType === 'API_KEY' ? 'API_KEY' : 'MERCHANT_USER',
    action: 'EMAIL_EVIDENCE_MANUAL_INGEST_BLOCKED',
    entityType: 'PaymentEvidence',
    entityId: 'blocked',
    ipAddress: req.ip,
    metadata: {
      authType: req.authType,
      requestedProvider: typeof req.body?.provider === 'string' ? req.body.provider : undefined
    }
  }).catch(() => {});

  res.status(403).json({
    success: false,
    error: {
      code: 'MANUAL_EMAIL_EVIDENCE_DISABLED',
      message:
        'Manual email evidence submission is disabled. Email evidence must originate from a verified server-side OAuth integration.'
    },
    meta: { timestamp: new Date().toISOString() }
  });
});

export const emailEvidenceRouter = router;
