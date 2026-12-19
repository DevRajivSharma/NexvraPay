import { HttpClient } from '../client.js';
import { PermissionError, ValidationError } from '../errors.js';
import {
  SandboxScenario,
  SandboxSimulateParams,
  SandboxSimulateResponse
} from '../types.js';

const SUPPORTED_SANDBOX_SCENARIOS = new Set<SandboxScenario>([
  'DUAL_SOURCE_SUCCESS',
  'EMAIL_ONLY',
  'ANDROID_ONLY',
  'CONFLICTING_EVIDENCE',
  'INCORRECT_AMOUNT',
  'INCORRECT_UTR',
  'DUPLICATE_EVIDENCE',
  'DUPLICATE_UTR',
  'DELAYED_EVIDENCE',
  'EXPIRE_PAYMENT',
  'LATE_EVIDENCE_AFTER_EXPIRY'
]);

export class SandboxResource {
  constructor(private readonly http: HttpClient) {}

  /**
   * Simulate sandbox evidence and dual-source payment state transitions.
   * Strictly restricted to SANDBOX credentials (rgs_test_*).
   */
  public async simulate(params: SandboxSimulateParams): Promise<SandboxSimulateResponse> {
    if (this.http.isLive) {
      throw new PermissionError(
        'Sandbox simulation cannot be called with live API credentials (rgs_live_*).',
        { code: 'SANDBOX_ONLY_OPERATION', statusCode: 403 }
      );
    }

    if (!params || typeof params !== 'object') {
      throw new ValidationError('Simulation parameters are required.');
    }
    if (!params.paymentId && !params.checkoutReference) {
      throw new ValidationError('Either paymentId or checkoutReference is required.');
    }
    if (!params.scenario || !SUPPORTED_SANDBOX_SCENARIOS.has(params.scenario)) {
      throw new ValidationError(`Unsupported sandbox simulation scenario: ${String(params.scenario)}`);
    }

    return this.http.request<SandboxSimulateResponse>('/api/v1/sandbox/simulate', {
      method: 'POST',
      body: params as any
    });
  }

  /**
   * Alias for `simulate()` preserved for backwards compatibility.
   */
  public async simulateEvidence(params: SandboxSimulateParams): Promise<SandboxSimulateResponse> {
    return this.simulate(params);
  }
}
