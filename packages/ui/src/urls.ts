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

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower.endsWith('.local');
}

function isLegacyObsoleteHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'rgsledger.rajivsharma.online' ||
    lower.endsWith('.rgsledger.rajivsharma.online') ||
    lower.endsWith('.rajivsharma.online') ||
    lower === 'rajivsharma.online'
  );
}

/**
 * Normalizes an API base URL by trimming whitespace, trailing slashes,
 * and an accidental `/api/v1` or `/v1` suffix so callers can append `/api/v1/...` once.
 * Returns an empty string if the input is empty, relative, or malformed.
 */
export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('/')) {
    return '';
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const cleanPath = parsed.pathname
      .replace(/\/+$/, '')
      .replace(/\/(?:api\/)?v1$/i, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

function validateUrlOverride(
  val: unknown,
  isProd: boolean,
  isApi = false
): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.startsWith('/')) return undefined;

  try {
    const parsed = new URL(trimmed);
    if (isProd) {
      if (parsed.protocol !== 'https:') return undefined;
      if (isLocalHostname(parsed.hostname)) return undefined;
      if (isLegacyObsoleteHostname(parsed.hostname)) return undefined;
    } else if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }

    if (isApi) {
      const normalized = normalizeApiBaseUrl(trimmed);
      return normalized.length > 0 ? normalized : undefined;
    }

    return trimmed.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

function readBuildTimeEnv(): Record<string, string | undefined> {
  const metaEnv = (import.meta as any)?.env;
  return {
    VITE_WEBSITE_URL: metaEnv?.VITE_WEBSITE_URL,
    VITE_MERCHANT_DASHBOARD_URL: metaEnv?.VITE_MERCHANT_DASHBOARD_URL,
    VITE_HOSTED_CHECKOUT_URL: metaEnv?.VITE_HOSTED_CHECKOUT_URL,
    VITE_ADMIN_DASHBOARD_URL: metaEnv?.VITE_ADMIN_DASHBOARD_URL,
    VITE_DEVELOPER_PORTAL_URL: metaEnv?.VITE_DEVELOPER_PORTAL_URL,
    VITE_API_URL: metaEnv?.VITE_API_URL,
  };
}

export function detectProductionEnvironment(): boolean {
  const isBrowser = typeof window !== 'undefined';
  if (isBrowser) {
    return !isLocalHostname(window.location.hostname);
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
  mode?: string;
}): AppUrls {
  const isProd = options?.isProd ?? detectProductionEnvironment();
  const env = options?.env ?? readBuildTimeEnv();
  const defaults = isProd ? PRODUCTION_URLS : DEVELOPMENT_URLS;
  const mode = options?.mode ?? (import.meta as ImportMeta & { env?: { MODE?: string } }).env?.MODE;
  const isProductionBuild = isProd && mode === 'production';

  return {
    website: validateUrlOverride(env.VITE_WEBSITE_URL, isProd) ?? defaults.website,
    merchantDashboard:
      validateUrlOverride(env.VITE_MERCHANT_DASHBOARD_URL, isProd) ?? defaults.merchantDashboard,
    hostedCheckout:
      validateUrlOverride(env.VITE_HOSTED_CHECKOUT_URL, isProd) ?? defaults.hostedCheckout,
    adminDashboard:
      validateUrlOverride(env.VITE_ADMIN_DASHBOARD_URL, isProd) ?? defaults.adminDashboard,
    developerPortal:
      validateUrlOverride(env.VITE_DEVELOPER_PORTAL_URL, isProd) ?? defaults.developerPortal,
    api: isProductionBuild
      ? PRODUCTION_URLS.api
      : validateUrlOverride(env.VITE_API_URL, isProd, true) ?? defaults.api,
  };
}

export const APP_URLS: AppUrls = resolveAppUrls();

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
