/**
 * Configurable SMTP Mailer Adapter (Zero-Cost Ready, TLS-Enforced)
 *
 * Environment variables:
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL, SMTP_FROM_NAME
 *
 * Security properties:
 * - Enforces TLS certificate validation (rejectUnauthorized: true).
 * - Refuses to transmit SMTP AUTH credentials over an unencrypted TCP socket.
 * - Rejects CR/LF/angle-bracket characters in envelope addresses and subjects (injection protection).
 * - Parses multi-line SMTP responses properly (waits for /^\d{3} / final line).
 * - Never logs credentials, verification tokens, or password reset tokens.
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

export interface EmailSendResult {
  sent: boolean;
  configured: boolean;
  reason?: string;
}

function isSafeAddress(addr: string): boolean {
  if (!addr || typeof addr !== 'string') return false;
  if (/[\r\n<>]/.test(addr)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr.trim());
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

export function buildVerificationEmail(params: { to: string; merchantName: string; token: string; dashboardUrl?: string }) {
  const baseUrl = (params.dashboardUrl || 'https://app.nexvrapay.online').replace(/\/+$/, '');
  const link = `${baseUrl}/?verifyEmailToken=${encodeURIComponent(params.token)}`;
  return {
    subject: 'Verify your NexvraPay merchant account email',
    text: [
      `Hello ${params.merchantName.replace(/[\r\n]+/g, ' ')},`,
      '',
      'Please verify your NexvraPay account email address using the link below (valid for 24 hours):',
      link,
      '',
      'Or enter this verification token inside Onboarding & Live > Account & Business Profile:',
      params.token,
      '',
      'If you did not create a NexvraPay account, you can safely ignore this email.'
    ].join('\n'),
    html: `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#111827">
  <h2>Verify your NexvraPay email</h2>
  <p>Hello ${escapeHtml(params.merchantName)},</p>
  <p>Please verify your account email address to unlock Live Mode onboarding eligibility. This link expires in 24 hours.</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#2563EB;color:#FFFFFF;text-decoration:none;border-radius:6px;font-weight:600">Verify Email Address</a></p>
  <p style="font-size:12px;color:#6B7280">If you did not create a NexvraPay account, you can safely ignore this message.</p>
</div>`
  };
}

export function buildPasswordResetEmail(params: { to: string; token: string; dashboardUrl?: string }) {
  const baseUrl = (params.dashboardUrl || 'https://app.nexvrapay.online').replace(/\/+$/, '');
  const link = `${baseUrl}/?resetPasswordToken=${encodeURIComponent(params.token)}`;
  return {
    subject: 'Reset your NexvraPay password',
    text: [
      'A password reset was requested for your NexvraPay account.',
      '',
      'Use the link below within 1 hour to set a new password:',
      link,
      '',
      'If you did not request this, you can safely ignore this email. Your password will remain unchanged.'
    ].join('\n'),
    html: `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;color:#111827">
  <h2>Password Reset Request</h2>
  <p>A password reset was requested for your NexvraPay account. This single-use link expires in 1 hour.</p>
  <p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#2563EB;color:#FFFFFF;text-decoration:none;border-radius:6px;font-weight:600">Reset Password</a></p>
  <p style="font-size:12px;color:#6B7280">If you did not request this, ignore this email. Existing sessions are revoked once a password reset succeeds.</p>
</div>`
  };
}

export class MailerService {
  public isConfigured(): boolean {
    return getSmtpConfig() !== null;
  }

  public async sendMail(params: { to: string; subject: string; text: string; html: string }): Promise<EmailSendResult> {
    const cfg = getSmtpConfig();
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
