import {
  AuthenticationError,
  ConflictError,
  NetworkError,
  NexvraPayError,
  NotFoundError,
  PermissionError,
  RateLimitError,
  ServerError,
  TimeoutError,
  ValidationError
} from './errors.js';
import { NexvraPayConfig } from './types.js';

const DEFAULT_BASE_URL = 'https://api.nexvrapay.online';
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MAX_RETRIES = 2;
const MAX_RETRY_DELAY_MS = 10000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB safety cap

function isLoopbackHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return clean === 'localhost' || clean === '127.0.0.1' || clean === '::1';
}

function sanitizeParsedJson(obj: unknown): unknown {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeParsedJson);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = sanitizeParsedJson(v);
  }
  return out;
}

export function normalizeSdkBaseUrl(rawUrl?: string): string {
  const target = (rawUrl || DEFAULT_BASE_URL).trim();
  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    throw new ValidationError('Invalid baseUrl provided. Must be a valid http(s) URL.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ValidationError('Invalid baseUrl protocol. Only HTTPS (or HTTP for localhost) is allowed.');
  }

  if (parsed.protocol === 'http:' && !isLoopbackHost(parsed.hostname)) {
    throw new ValidationError(
      'Insecure HTTP baseUrl is forbidden for remote hosts. Use HTTPS for remote API endpoints.'
    );
  }

  if (parsed.username || parsed.password) {
    throw new ValidationError('baseUrl must not contain embedded URL credentials.');
  }

  const normalizedPath = parsed.pathname
    .replace(/\/+$/, '')
    .replace(/\/api\/v1$/i, '')
    .replace(/\/v1$/i, '');

  return `${parsed.origin}${normalizedPath}`;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: Record<string, unknown>;
  query?: Record<string, string | number | boolean | undefined | null>;
  idempotencyKey?: string;
}

export class HttpClient {
  public readonly apiKey: string;
  private readonly apiSecret: string;
  public readonly baseUrl: string;
  public readonly timeoutMs: number;
  public readonly maxRetries: number;
  private readonly fetchFn: typeof fetch;

  constructor(config: NexvraPayConfig) {
    if (typeof window !== 'undefined' && typeof (globalThis as any).document !== 'undefined') {
      throw new ValidationError(
        'NexvraPay Node.js SDK must not be initialized in browser environments where API secrets would be exposed.'
      );
    }

    const rawKey = config?.apiKey ?? config?.keyId;
    const rawSecret = config?.apiSecret ?? config?.secret;

    if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
      throw new ValidationError('A valid apiKey (e.g., rgs_live_... or rgs_test_...) is required.');
    }
    if (!rawSecret || typeof rawSecret !== 'string' || !rawSecret.trim()) {
      throw new ValidationError('A valid apiSecret is required.');
    }

    this.apiKey = rawKey.trim();
    this.apiSecret = rawSecret.trim();
    this.baseUrl = normalizeSdkBaseUrl(config.baseUrl);
    this.timeoutMs =
      typeof config.timeoutMs === 'number' && config.timeoutMs > 0
        ? config.timeoutMs
        : DEFAULT_TIMEOUT_MS;
    this.maxRetries =
      typeof config.maxRetries === 'number' && config.maxRetries >= 0
        ? Math.min(5, Math.floor(config.maxRetries))
        : DEFAULT_MAX_RETRIES;

    const resolvedFetch = config.fetch || globalThis.fetch;
    if (typeof resolvedFetch !== 'function') {
      throw new ValidationError('Fetch implementation is unavailable. Requires Node.js 18+ or custom fetch.');
    }
    this.fetchFn = resolvedFetch;
  }

  public get isSandbox(): boolean {
    return this.apiKey.startsWith('rgs_test_');
  }

  public get isLive(): boolean {
    return this.apiKey.startsWith('rgs_live_');
  }

  public async request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    const method = options.method || 'GET';
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const apiPath = cleanPath.startsWith('/api/v1/') ? cleanPath : `/api/v1${cleanPath}`;
    let url = `${this.baseUrl}${apiPath}`;

    if (options.query) {
      const sp = new URLSearchParams();
      for (const [key, val] of Object.entries(options.query)) {
        if (val !== undefined && val !== null) {
          sp.append(key, String(val));
        }
      }
      const qs = sp.toString();
      if (qs) {
        url += (url.includes('?') ? '&' : '?') + qs;
      }
    }

    const bodyIdempotencyKey =
      typeof options.body?.idempotencyKey === 'string' && options.body.idempotencyKey.trim()
        ? options.body.idempotencyKey.trim()
        : undefined;
    const effectiveIdempotencyKey = options.idempotencyKey || bodyIdempotencyKey;

    // Safe retry eligibility:
    // - GET is always retry-safe on transient failures
    // - POST is ONLY retried if an explicit idempotencyKey is present (preserved identically)
    const canRetryMethod = method === 'GET' || (method === 'POST' && Boolean(effectiveIdempotencyKey));

    let attempt = 0;
    while (true) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': 'nexvrapay-node-sdk/0.1.0-beta.1',
          'X-API-Key': this.apiKey,
          'X-API-Secret': this.apiSecret
        };
        if (effectiveIdempotencyKey) {
          headers['Idempotency-Key'] = effectiveIdempotencyKey;
        }

        const response = await this.fetchFn(url, {
          method,
          headers,
          body: options.body ? JSON.stringify(options.body) : undefined,
          redirect: 'manual', // Never forward API secrets across HTTP redirects
          signal: controller.signal
        });

        clearTimeout(timer);

        // Reject redirects explicitly so credentials are never leaked to another origin
        if (response.status >= 300 && response.status < 400) {
          throw new NetworkError(`Unexpected HTTP redirect (${response.status}) blocked for credential safety.`, {
            statusCode: response.status,
            code: 'REDIRECT_BLOCKED'
          });
        }

        const contentLengthHeader = response.headers?.get?.('content-length');
        if (contentLengthHeader && parseInt(contentLengthHeader, 10) > MAX_RESPONSE_BYTES) {
          throw new ServerError('Response payload exceeded maximum allowed size.', {
            statusCode: response.status,
            code: 'RESPONSE_TOO_LARGE'
          });
        }

        const rawText = await response.text();
        if (rawText.length > MAX_RESPONSE_BYTES) {
          throw new ServerError('Response payload exceeded maximum allowed size.', {
            statusCode: response.status,
            code: 'RESPONSE_TOO_LARGE'
          });
        }

        let json: any = {};
        if (rawText.trim()) {
          try {
            json = sanitizeParsedJson(JSON.parse(rawText));
          } catch {
            if (response.ok) {
              throw new ServerError('Received invalid JSON response from NexvraPay API.', {
                statusCode: response.status,
                code: 'INVALID_JSON_RESPONSE'
              });
            }
            json = { error: { message: `HTTP ${response.status}: Non-JSON error response` } };
          }
        }

        const requestId =
          response.headers?.get?.('x-request-id') ||
          json?.meta?.requestId ||
          undefined;

        if (!response.ok) {
          const errorMsg = json?.error?.message || json?.message || `HTTP ${response.status} Error`;
          const errorCode = json?.error?.code || 'API_ERROR';
          const details = json?.error?.details;
          const retryAfterHeader = response.headers?.get?.('retry-after');
          const retryAfterSec = retryAfterHeader ? parseInt(retryAfterHeader, 10) : undefined;
          const retryAfter = retryAfterSec !== undefined && !Number.isNaN(retryAfterSec) ? retryAfterSec : undefined;

          const err = this.mapHttpError(response.status, errorMsg, errorCode, requestId, retryAfter, details);
          const isTransientStatus =
            response.status === 429 ||
            response.status === 502 ||
            response.status === 503 ||
            response.status === 504;

          if (canRetryMethod && isTransientStatus && attempt < this.maxRetries) {
            attempt++;
            await this.sleepWithBackoff(attempt, retryAfter);
            continue;
          }
          throw err;
        }

        return (json.data !== undefined ? json.data : json) as T;
      } catch (err: any) {
        clearTimeout(timer);

        if (err instanceof NexvraPayError) {
          throw err;
        }

        const isTimeout = err?.name === 'AbortError';
        const wrapped = isTimeout
          ? new TimeoutError(`Request timed out after ${this.timeoutMs}ms`)
          : new NetworkError(err?.message || 'Failed to communicate with NexvraPay API');

        if (canRetryMethod && attempt < this.maxRetries) {
          attempt++;
          await this.sleepWithBackoff(attempt);
          continue;
        }

        throw wrapped;
      }
    }
  }

  private mapHttpError(
    status: number,
    message: string,
    code: string,
    requestId?: string,
    retryAfter?: number,
    details?: unknown
  ): NexvraPayError {
    const opts = { code, statusCode: status, requestId, retryAfter, details };
    if (status === 400) return new ValidationError(message, opts);
    if (status === 401) return new AuthenticationError(message, opts);
    if (status === 403) return new PermissionError(message, opts);
    if (status === 404) return new NotFoundError(message, opts);
    if (status === 409) return new ConflictError(message, opts);
    if (status === 429) return new RateLimitError(message, opts);
    if (status >= 500) return new ServerError(message, opts);
    return new NexvraPayError(message, opts);
  }

  private async sleepWithBackoff(attempt: number, retryAfterSeconds?: number): Promise<void> {
    let delayMs: number;
    if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) {
      delayMs = Math.min(MAX_RETRY_DELAY_MS, retryAfterSeconds * 1000);
    } else {
      const baseDelay = Math.min(MAX_RETRY_DELAY_MS, 250 * Math.pow(2, attempt - 1));
      const jitter = Math.floor(Math.random() * 150);
      delayMs = Math.min(MAX_RETRY_DELAY_MS, baseDelay + jitter);
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}
