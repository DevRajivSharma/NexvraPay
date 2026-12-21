/**
 * Configurable Transactional Mailer Adapter
 *
 * Supports two server-side transports:
 *   1. HTTP External Email API (`EMAIL_PROVIDER=http`)
 *      - EMAIL_API_URL (HTTPS required in production, e.g. https://mailapi-ashy.vercel.app)
 *      - EMAIL_API_KEY (Bearer secret; server-side only, never exposed to frontends)
 *      - EMAIL_API_TIMEOUT_MS (optional, default 15000 ms)
 *   2. Direct SMTP (`EMAIL_PROVIDER=smtp`, default when EMAIL_PROVIDER is unset)
 *      - SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL, SMTP_FROM_NAME
 *
 * Security properties:
 * - Never exposes EMAIL_API_KEY, SMTP passwords, tokens, OTPs, bodies, or recipient emails in logs/errors.
 * - HTTP transport uses `redirect: 'error'` so redirects never forward the Bearer secret.
 * - HTTP transport does NOT retry ambiguous failures and does NOT silently fall back to SMTP.
 * - SMTP transport enforces TLS certificate verification (rejectUnauthorized: true) and refuses
 *   plaintext AUTH credentials.
 * - Rejects CR/LF/angle-bracket characters in envelope addresses and subjects (injection protection).
 */
import net from 'node:net';
import tls from 'node:tls';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  fromEmail: string;
  fromName: string;
}

export interface HttpEmailConfig {
  endpointUrl: string;
  apiKey: string;
  timeoutMs: number;
}

export interface EmailSendResult {
  sent: boolean;
  configured: boolean;
  messageId?: string;
  reason?: string;
}

export type EmailProvider = 'http' | 'smtp';

export interface MailerServiceOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}

function isSafeAddress(addr: string): boolean {
  if (!addr || typeof addr !== 'string') return false;
  if (/[\r\n<>]/.test(addr)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr.trim());
}

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower.endsWith('.local');
}

export function resolveEmailProvider(env: NodeJS.ProcessEnv = process.env): EmailProvider {
  const raw = (env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (raw === 'http') return 'http';
  return 'smtp';
}

export function getHttpEmailConfig(env: NodeJS.ProcessEnv = process.env): HttpEmailConfig | null {
  const rawUrl = (env.EMAIL_API_URL || '').trim();
  const apiKey = (env.EMAIL_API_KEY || '').trim();
  if (!rawUrl || !apiKey) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const isProd = env.NODE_ENV === 'production';
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (isProd && (parsed.protocol !== 'https:' || isLocalHostname(parsed.hostname))) {
    return null;
  }

  // Strip trailing slashes or an already-appended /api/email/send path so we hit the fixed route exactly once
  const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\/api\/email\/send$/i, '');
  const endpointUrl = `${parsed.origin}${cleanPath}/api/email/send`;

  const parsedTimeout = Number(env.EMAIL_API_TIMEOUT_MS || 15_000);
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout >= 1_000 && parsedTimeout <= 60_000
      ? Math.floor(parsedTimeout)
      : 15_000;

  return {
    endpointUrl,
    apiKey,
    timeoutMs
  };
}

export function getSmtpConfig(env: NodeJS.ProcessEnv = process.env): SmtpConfig | null {
  const host = (env.SMTP_HOST || '').trim();
  const fromEmail = (env.SMTP_FROM_EMAIL || '').trim();
  if (!host || !isSafeAddress(fromEmail)) {
    return null;
  }
  const port = Number(env.SMTP_PORT || 465);
  const secure = env.SMTP_SECURE !== 'false' && (env.SMTP_SECURE === 'true' || port === 465);
  return {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 465,
    secure,
    user: env.SMTP_USER?.trim() || undefined,
    pass: env.SMTP_PASS || undefined,
    fromEmail,
    fromName: (env.SMTP_FROM_NAME || 'NexvraPay').replace(/[\r\n"]/g, '').trim()
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeBaseDashboardUrl(raw?: string): string {
  const fallback = 'https://app.nexvrapay.online';
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return fallback;
  }
}

export function buildVerificationEmail(params: { to: string; merchantName: string; token: string; dashboardUrl?: string }) {
  const baseUrl = sanitizeBaseDashboardUrl(params.dashboardUrl);
  const link = `${baseUrl}/?verifyEmailToken=${encodeURIComponent(params.token)}`;
  const safeName = params.merchantName.replace(/[\r\n]+/g, ' ').trim() || 'Merchant';

  return {
    subject: 'Verify your NexvraPay account',
    text: [
      `Hello ${safeName},`,
      '',
      'Please verify your NexvraPay merchant account email address using the link below (valid for 24 hours):',
      link,
      '',
      'Or enter this verification token inside Onboarding & Live > Account & Business Profile:',
      params.token,
      '',
      'Security notice: This single-use link expires in 24 hours. If you did not create a NexvraPay account, you can safely ignore this email.',
      '',
      '— NexvraPay',
      'https://nexvrapay.online'
    ].join('\n'),
    html: `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F3F4F6;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:12px;border:1px solid #E5E7EB;overflow:hidden">
    <tr>
      <td style="padding:20px 28px;background:#0F172A;color:#FFFFFF">
        <strong style="font-size:18px;letter-spacing:-0.01em">NexvraPay</strong>
      </td>
    </tr>
    <tr>
      <td style="padding:28px">
        <h2 style="margin:0 0 12px 0;font-size:20px;color:#111827">Verify your account email</h2>
        <p style="margin:0 0 14px 0;font-size:14px;line-height:1.5;color:#374151">Hello ${escapeHtml(safeName)},</p>
        <p style="margin:0 0 20px 0;font-size:14px;line-height:1.5;color:#374151">Please confirm your email address to complete your NexvraPay account verification and unlock Live Mode onboarding eligibility.</p>
        <p style="margin:0 0 22px 0">
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 22px;background:#2563EB;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600">Verify Email Address</a>
        </p>
        <p style="margin:0 0 8px 0;font-size:12px;color:#6B7280">This single-use link expires in <strong>24 hours</strong>.</p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280">Security notice: If you did not create a NexvraPay account, you can safely ignore this message.</p>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 28px;background:#F9FAFB;border-top:1px solid #E5E7EB;font-size:11px;color:#6B7280">
        NexvraPay &bull; <a href="https://nexvrapay.online" style="color:#2563EB;text-decoration:none">nexvrapay.online</a>
      </td>
    </tr>
  </table>
</body>
</html>`
  };
}

export function buildPasswordResetEmail(params: { to: string; token: string; dashboardUrl?: string }) {
  const baseUrl = sanitizeBaseDashboardUrl(params.dashboardUrl);
  const link = `${baseUrl}/?resetPasswordToken=${encodeURIComponent(params.token)}`;

  return {
    subject: 'Reset your NexvraPay password',
    text: [
      'A password reset was requested for your NexvraPay account.',
      '',
      'Use the single-use link below within 1 hour to set a new password:',
      link,
      '',
      'Security notice: If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged. Existing sessions are revoked once a reset completes.',
      '',
      '— NexvraPay',
      'https://nexvrapay.online'
    ].join('\n'),
    html: `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F3F4F6;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111827">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:12px;border:1px solid #E5E7EB;overflow:hidden">
    <tr>
      <td style="padding:20px 28px;background:#0F172A;color:#FFFFFF">
        <strong style="font-size:18px;letter-spacing:-0.01em">NexvraPay</strong>
      </td>
    </tr>
    <tr>
      <td style="padding:28px">
        <h2 style="margin:0 0 12px 0;font-size:20px;color:#111827">Reset your password</h2>
        <p style="margin:0 0 20px 0;font-size:14px;line-height:1.5;color:#374151">A password reset was requested for your NexvraPay account. Click the button below to choose a new password.</p>
        <p style="margin:0 0 22px 0">
          <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 22px;background:#2563EB;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600">Reset Password</a>
        </p>
        <p style="margin:0 0 8px 0;font-size:12px;color:#6B7280">This single-use link expires in <strong>1 hour</strong>.</p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280">Security notice: If you did not request this, you can safely ignore this message. Existing sessions are revoked once a password reset succeeds.</p>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 28px;background:#F9FAFB;border-top:1px solid #E5E7EB;font-size:11px;color:#6B7280">
        NexvraPay &bull; <a href="https://nexvrapay.online" style="color:#2563EB;text-decoration:none">nexvrapay.online</a>
      </td>
    </tr>
  </table>
</body>
</html>`
  };
}

export class MailerService {
  private readonly envOverride?: NodeJS.ProcessEnv;
  private readonly fetchImpl: typeof fetch;

  constructor(options?: MailerServiceOptions) {
    this.envOverride = options?.env;
    this.fetchImpl = options?.fetchImpl ?? globalThis.fetch;
  }

  private getEnv(): NodeJS.ProcessEnv {
    return this.envOverride ?? process.env;
  }

  public isConfigured(): boolean {
    const env = this.getEnv();
    if (resolveEmailProvider(env) === 'http') {
      return getHttpEmailConfig(env) !== null;
    }
    return getSmtpConfig(env) !== null;
  }

  public async sendMail(params: { to: string; subject: string; text: string; html: string }): Promise<EmailSendResult> {
    const env = this.getEnv();
    const provider = resolveEmailProvider(env);

    if (provider === 'http') {
      return this.sendViaHttp(params, env);
    }
    return this.sendViaSmtp(params, env);
  }

  private async sendViaHttp(
    params: { to: string; subject: string; text: string; html: string },
    env: NodeJS.ProcessEnv
  ): Promise<EmailSendResult> {
    const cfg = getHttpEmailConfig(env);
    if (!cfg) {
      console.warn(
        JSON.stringify({
          event: 'email_delivery_unconfigured',
          provider: 'http'
        })
      );
      return {
        sent: false,
        configured: false,
        reason: 'HTTP email transport is not configured (requires valid HTTPS EMAIL_API_URL and EMAIL_API_KEY).'
      };
    }

    if (!isSafeAddress(params.to)) {
      return {
        sent: false,
        configured: true,
        reason: 'Invalid recipient email address.'
      };
    }

    const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

    try {
      const response = await this.fetchImpl(cfg.endpointUrl, {
        method: 'POST',
        redirect: 'error', // Never allow redirects to forward Authorization: Bearer secret
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`
        },
        body: JSON.stringify({
          to: params.to.trim(),
          subject: safeSubject,
          html: params.html,
          text: params.text
        })
      });

      if (!response.ok) {
        console.warn(
          JSON.stringify({
            event: 'email_delivery_failed',
            provider: 'http',
            statusCode: response.status
          })
        );
        return {
          sent: false,
          configured: true,
          reason: `Email API rejected delivery with HTTP ${response.status}.`
        };
      }

      let data: any;
      try {
        data = await response.json();
      } catch {
        console.warn(
          JSON.stringify({
            event: 'email_delivery_failed',
            provider: 'http',
            reason: 'malformed_json'
          })
        );
        return {
          sent: false,
          configured: true,
          reason: 'Email API returned malformed JSON response.'
        };
      }

      if (!data || data.success !== true) {
        console.warn(
          JSON.stringify({
            event: 'email_delivery_failed',
            provider: 'http',
            reason: 'provider_reported_unsuccessful'
          })
        );
        return {
          sent: false,
          configured: true,
          reason: 'Email API reported unsuccessful delivery.'
        };
      }

      console.log(
        JSON.stringify({
          event: 'email_delivery_accepted',
          provider: 'http',
          messageId: typeof data.messageId === 'string' ? data.messageId : null
        })
      );

      return {
        sent: true,
        configured: true,
        ...(typeof data.messageId === 'string' && data.messageId ? { messageId: data.messageId } : {})
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        console.warn(
          JSON.stringify({
            event: 'email_delivery_failed',
            provider: 'http',
            reason: 'timeout'
          })
        );
        return {
          sent: false,
          configured: true,
          reason: 'Email API request timed out.'
        };
      }
      console.warn(
        JSON.stringify({
          event: 'email_delivery_failed',
          provider: 'http',
          reason: 'network_or_redirect_error'
        })
      );
      return {
        sent: false,
        configured: true,
        reason: 'Email API network request failed or redirect was rejected.'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async sendViaSmtp(
    params: { to: string; subject: string; text: string; html: string },
    env: NodeJS.ProcessEnv
  ): Promise<EmailSendResult> {
    const cfg = getSmtpConfig(env);
    if (!cfg) {
      return {
        sent: false,
        configured: false,
        reason: 'SMTP_HOST and valid SMTP_FROM_EMAIL are not configured.'
      };
    }

    if (!isSafeAddress(params.to)) {
      return {
        sent: false,
        configured: true,
        reason: 'Invalid recipient email address.'
      };
    }

    if (!cfg.secure && cfg.user && cfg.pass) {
      return {
        sent: false,
        configured: true,
        reason: 'Refusing to send SMTP authentication credentials without implicit TLS (use port 465 / SMTP_SECURE=true).'
      };
    }

    const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();

    return new Promise<EmailSendResult>((resolve) => {
      const timeoutMs = 10_000;
      let socket: net.Socket | tls.TLSSocket;
      let settled = false;
      const done = (result: EmailSendResult) => {
        if (settled) return;
        settled = true;
        try {
          socket?.destroy();
        } catch {
          // ignore
        }
        resolve(result);
      };

      try {
        socket = cfg.secure
          ? tls.connect({
              host: cfg.host,
              port: cfg.port,
              servername: cfg.host,
              rejectUnauthorized: true,
              timeout: timeoutMs
            })
          : net.connect({ host: cfg.host, port: cfg.port, timeout: timeoutMs });
      } catch {
        done({ sent: false, configured: true, reason: 'SMTP connection failed.' });
        return;
      }

      socket.on('timeout', () => done({ sent: false, configured: true, reason: 'SMTP connection timed out.' }));
      socket.on('error', () => done({ sent: false, configured: true, reason: 'SMTP transport error.' }));

      let buffer = '';
      const commands: string[] = [
        'EHLO nexvrapay.online',
        ...(cfg.user && cfg.pass
          ? [
              'AUTH LOGIN',
              Buffer.from(cfg.user, 'utf8').toString('base64'),
              Buffer.from(cfg.pass, 'utf8').toString('base64')
            ]
          : []),
        `MAIL FROM:<${cfg.fromEmail}>`,
        `RCPT TO:<${params.to.trim()}>`,
        'DATA',
        [
          `From: "${cfg.fromName}" <${cfg.fromEmail}>`,
          `To: <${params.to.trim()}>`,
          `Subject: ${safeSubject}`,
          'MIME-Version: 1.0',
          'Content-Type: text/plain; charset=utf-8',
          '',
          params.text.replace(/^\./gm, '..'),
          '.'
        ].join('\r\n'),
        'QUIT'
      ];
      let step = 0;

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (!buffer.endsWith('\r\n')) return;
        const lines = buffer.trim().split('\r\n');
        const lastLine = lines[lines.length - 1] || '';
        // Multi-line SMTP responses use "250-..." until final line "250 ..."
        if (/^\d{3}-/.test(lastLine)) return;
        buffer = '';

        const code = Number(lastLine.slice(0, 3));
        if (!Number.isFinite(code) || code >= 400) {
          done({ sent: false, configured: true, reason: `SMTP rejected command with status ${code || 'unknown'}` });
          return;
        }
        if (step >= commands.length) {
          done({ sent: true, configured: true });
          return;
        }
        const nextCmd = commands[step++]!;
        socket.write(`${nextCmd}\r\n`);
      });
    });
  }
}

export const mailerService = new MailerService();
