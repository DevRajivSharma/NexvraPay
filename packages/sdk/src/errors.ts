/**
 * Typed Error Hierarchy for NexvraPay Node.js SDK.
 * Never exposes API secrets, Authorization headers, or sensitive credentials.
 */

export interface NexvraPayErrorOptions {
  code?: string;
  statusCode?: number;
  requestId?: string;
  retryAfter?: number;
  details?: unknown;
}

export class NexvraPayError extends Error {
  public readonly code: string;
  public readonly statusCode?: number;
  public readonly requestId?: string;
  public readonly retryAfter?: number;
  public readonly details?: unknown;

  constructor(message: string, options: NexvraPayErrorOptions = {}) {
    super(message);
    this.name = 'NexvraPayError';
    this.code = options.code || 'NEXVRAPAY_ERROR';
    this.statusCode = options.statusCode;
    this.requestId = options.requestId;
    this.retryAfter = options.retryAfter;
    this.details = options.details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class AuthenticationError extends NexvraPayError {
  constructor(message = 'Invalid API key or secret', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'AUTHENTICATION_FAILED', statusCode: options.statusCode ?? 401, ...options });
    this.name = 'AuthenticationError';
  }
}

export class PermissionError extends NexvraPayError {
  constructor(message = 'Access forbidden: Missing required API scope or environment permission', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'FORBIDDEN', statusCode: options.statusCode ?? 403, ...options });
    this.name = 'PermissionError';
  }
}

export class ValidationError extends NexvraPayError {
  constructor(message = 'Validation failed', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'VALIDATION_ERROR', statusCode: options.statusCode ?? 400, ...options });
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends NexvraPayError {
  constructor(message = 'Requested resource not found', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'NOT_FOUND', statusCode: options.statusCode ?? 404, ...options });
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends NexvraPayError {
  constructor(message = 'Resource conflict', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'CONFLICT', statusCode: options.statusCode ?? 409, ...options });
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends NexvraPayError {
  constructor(message = 'Rate limit exceeded', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'RATE_LIMIT_EXCEEDED', statusCode: options.statusCode ?? 429, ...options });
    this.name = 'RateLimitError';
  }
}

export class NetworkError extends NexvraPayError {
  constructor(message = 'Unable to connect to NexvraPay API', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'NETWORK_ERROR', statusCode: options.statusCode ?? 0, ...options });
    this.name = 'NetworkError';
  }
}

export class TimeoutError extends NetworkError {
  constructor(message = 'Request timed out', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'REQUEST_TIMEOUT', statusCode: 0, ...options });
    this.name = 'TimeoutError';
  }
}

export class ServerError extends NexvraPayError {
  constructor(message = 'NexvraPay server error', options: NexvraPayErrorOptions = {}) {
    super(message, { code: options.code || 'SERVER_ERROR', statusCode: options.statusCode ?? 500, ...options });
    this.name = 'ServerError';
  }
}

/** @deprecated Use NexvraPayError */
export const RgsError = NexvraPayError;
/** @deprecated Use PermissionError */
export const ForbiddenError = PermissionError;
/** @deprecated Use NetworkError */
export const ApiConnectionError = NetworkError;
