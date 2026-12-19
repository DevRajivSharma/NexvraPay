import { Router, Response } from 'express';
import { requireAuth, requireScope, AuthenticatedRequest } from '../../middleware/auth.js';
import { defaultSandboxSimulationService } from './sandbox-simulation.service.js';
import { ApiResponse } from '@nexvrapay/api-contracts';

const router = Router();
router.use(requireAuth);

/**
 * POST /api/v1/sandbox/simulate
 * Simulates sandbox payment evidence and state transitions.
 * Strictly requires SANDBOX environment (via rgs_test_* API key or SANDBOX dashboard session).
 */
router.post('/simulate', requireScope('payments:write'), async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    if (req.environment !== 'SANDBOX') {
      res.status(403).json({
        success: false,
        error: {
          code: 'SANDBOX_ONLY_OPERATION',
          message: 'Payment simulation is strictly forbidden in PRODUCTION. Use SANDBOX credentials or Test Mode.'
        },
        meta: { timestamp: new Date().toISOString() }
      });
      return;
    }

    const result = await defaultSandboxSimulationService.simulate(
      req.merchantId!,
      req.body,
      req.user?.userId || 'api_key'
    );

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

export const sandboxRouter = router;
export * from './sandbox-simulation.service.js';
