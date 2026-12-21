import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logger } from '../utils/logger.js';
import { ApiResponse } from '@nexvrapay/api-contracts';

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const schemaError = err instanceof ZodError;
  const invalidJson = err?.type === 'entity.parse.failed';
  const invalidRequest = schemaError || invalidJson;
  const statusCode = invalidRequest ? 400 : err?.statusCode || 500;
  const errorCode = invalidRequest ? 'VALIDATION_ERROR' : err?.code || 'INTERNAL_SERVER_ERROR';
  const message = invalidJson
    ? 'Request body contains invalid JSON'
    : schemaError
      ? 'Request validation failed'
      : statusCode >= 500
        ? 'An unexpected internal error occurred'
        : err?.message || 'Request failed';

  logger.error(`[${req.method}] ${req.url} failed: ${message}`, {
    errorCode,
    statusCode,
    url: req.url,
    method: req.method,
    stack: !invalidRequest && process.env.NODE_ENV === 'development' ? err?.stack : undefined
  });

  const response: ApiResponse = {
    success: false,
    error: {
      code: errorCode,
      message,
      details: schemaError
        ? err.issues.map(({ path, code }) => ({ path: path.map(String), code }))
        : invalidRequest || statusCode >= 500 ? undefined : err?.details
    },
    meta: {
      timestamp: new Date().toISOString()
    }
  };

  res.status(statusCode).json(response);
}
