/**
 * Centralized, type-safe URL configuration for all NexvraPay frontend applications.
 * Works across independent Vercel builds without requiring VITE_* environment variables.
 */

export interface AppUrls {
  website: string;
  merchantDashboard: string;
  hostedCheckout: string;
  adminDashboard: string;
  developerPortal: string;
  api: string;
}

export const PRODUCTION_URLS: Readonly<AppUrls> = {
  website: 'https://nexvrapay.online',
  merchantDashboard: 'https://app.nexvrapay.online',
  hostedCheckout: 'https://checkout.nexvrapay.online',
  adminDashboard: 'https://admin.nexvrapay.online',
  developerPortal: 'https://docs.nexvrapay.online',
  api: 'https://api.nexvrapay.online',
};

export const DEVELOPMENT_URLS: Readonly<AppUrls> = {
  website: 'http://localhost:3000',
  merchantDashboard: 'http://localhost:3001',
  hostedCheckout: 'http://localhost:3002',
  adminDashboard: 'http://localhost:3003',
  developerPortal: 'http://localhost:3004',
  api: 'http://localhost:4000',
};

/**
 * Normalizes an API base URL by trimming whitespace, trailing slashes,
 * and an accidental `/api/v1` or `/v1` suffix so callers can append `/api/v1/...` once.
 */
export function normalizeApiBaseUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(?:api\/)?v1$/i, '');
}

function cleanOverride(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : undefined;
}

export function detectProductionEnvironment(): boolean {
  const isBrowser = typeof window !== 'undefined';
  if (isBrowser) {
    const host = window.location.hostname;
    const isLocalHost =
      host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');
    return !isLocalHost;
  }

  const metaEnv = (import.meta as any)?.env;
  if (typeof metaEnv?.PROD === 'boolean') {
    return metaEnv.PROD;
  }

  if (typeof process !== 'undefined' && process.env?.NODE_ENV) {
    return process.env.NODE_ENV === 'production';
  }

  return true;
}

export function resolveAppUrls(options?: {
  env?: Record<string, string | undefined>;
  isProd?: boolean;
}): AppUrls {
  const isProd = options?.isProd ?? detectProductionEnvironment();
  const env =
    options?.env ??
    ((import.meta as any)?.env as Record<string, string | undefined> | undefined) ??
    {};
  const defaults = isProd ? PRODUCTION_URLS : DEVELOPMENT_URLS;

  const rawApi = cleanOverride(env.VITE_API_URL) ?? defaults.api;

  return {
    website: cleanOverride(env.VITE_WEBSITE_URL) ?? defaults.website,
    merchantDashboard: cleanOverride(env.VITE_MERCHANT_DASHBOARD_URL) ?? defaults.merchantDashboard,
    hostedCheckout: cleanOverride(env.VITE_HOSTED_CHECKOUT_URL) ?? defaults.hostedCheckout,
    adminDashboard: cleanOverride(env.VITE_ADMIN_DASHBOARD_URL) ?? defaults.adminDashboard,
    developerPortal: cleanOverride(env.VITE_DEVELOPER_PORTAL_URL) ?? defaults.developerPortal,
    api: normalizeApiBaseUrl(rawApi),
  };
}

export const APP_URLS: AppUrls = resolveAppUrls();

/**
 * Query parameters supported by the merchant dashboard root page (e.g., OAuth callbacks).
 */
const SUPPORTED_MERCHANT_PARAMS = new Set(['status', 'email', 'error']);

function sanitizeMerchantParams(searchParams?: string): string {
  if (!searchParams) return '';
  const queryString = searchParams.startsWith('?') ? searchParams.slice(1) : searchParams;
  if (!queryString) return '';

  try {
    const parsed = new URLSearchParams(queryString);
    const filtered = new URLSearchParams();
    for (const [key, value] of parsed.entries()) {
      if (SUPPORTED_MERCHANT_PARAMS.has(key)) {
        filtered.set(key, value);
      }
    }
    const filteredStr = filtered.toString();
    return filteredStr ? `?${filteredStr}` : '';
  } catch {
    return '';
  }
}

export const getMerchantLoginUrl = (searchParams?: string): string => {
  const base = APP_URLS.merchantDashboard.replace(/\/+$/, '');
  const search = sanitizeMerchantParams(
    searchParams !== undefined
      ? searchParams
      : typeof window !== 'undefined'
        ? window.location.search
        : ''
  );
  return `${base}/${search}`;
};

export const getMerchantSignupUrl = (searchParams?: string): string => {
  const base = APP_URLS.merchantDashboard.replace(/\/+$/, '');
  const search = sanitizeMerchantParams(
    searchParams !== undefined
      ? searchParams
      : typeof window !== 'undefined'
        ? window.location.search
        : ''
  );
  return `${base}/${search}`;
};
