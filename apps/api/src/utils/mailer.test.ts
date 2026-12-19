import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MailerService,
  resolveEmailProvider,
  getHttpEmailConfig,
  getSmtpConfig,
  buildVerificationEmail,
  buildPasswordResetEmail
} from './mailer.js';

const MOCK_API_KEY = 'mock_secret_email_api_key_9876543210abcdef';
const MOCK_TOKEN = 'mock_one_time_verification_token_abcdef123456';

function mockResponse(status: number, body: unknown, isRawText = false): Response {
  const payload = isRawText ? String(body) : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (isRawText) throw new SyntaxError('Unexpected token');
      return body;
    },
    text: async () => payload
  } as unknown as Response;
}

describe('MailerService — HTTP External Email API & SMTP Compatibility', () => {
  it('1. resolves provider and validates HTTP config strictly', () => {
    assert.equal(resolveEmailProvider({}), 'smtp');
    assert.equal(resolveEmailProvider({ EMAIL_PROVIDER: 'http' }), 'http');
    assert.equal(resolveEmailProvider({ EMAIL_PROVIDER: ' HTTP ' }), 'http');

    assert.equal(getHttpEmailConfig({ EMAIL_PROVIDER: 'http', EMAIL_API_URL: 'https://mailapi-ashy.vercel.app' }), null);
    assert.equal(
      getHttpEmailConfig({
        NODE_ENV: 'production',
        EMAIL_PROVIDER: 'http',
        EMAIL_API_URL: 'http://mailapi-ashy.vercel.app',
        EMAIL_API_KEY: MOCK_API_KEY
      }),
      null
    );
    assert.equal(
      getHttpEmailConfig({
        NODE_ENV: 'production',
        EMAIL_PROVIDER: 'http',
        EMAIL_API_URL: 'https://localhost:3000',
        EMAIL_API_KEY: MOCK_API_KEY
      }),
      null
    );

    const valid = getHttpEmailConfig({
      NODE_ENV: 'production',
      EMAIL_PROVIDER: 'http',
      EMAIL_API_URL: 'https://mailapi-ashy.vercel.app/',
      EMAIL_API_KEY: MOCK_API_KEY,
      EMAIL_API_TIMEOUT_MS: '12000'
    });
    assert.ok(valid);
    assert.equal(valid.endpointUrl, 'https://mailapi-ashy.vercel.app/api/email/send');
    assert.equal(valid.timeoutMs, 12000);

    // Deduplicates accidental /api/email/send suffix
    const dedup = getHttpEmailConfig({
      NODE_ENV: 'production',
      EMAIL_PROVIDER: 'http',
      EMAIL_API_URL: 'https://mailapi-ashy.vercel.app/api/email/send',
      EMAIL_API_KEY: MOCK_API_KEY
    });
    assert.equal(dedup?.endpointUrl, 'https://mailapi-ashy.vercel.app/api/email/send');
  });

  it('2. sends authenticated POST with Bearer header, redirect: error, and exact contract', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const svc = new MailerService({
      env: {
        NODE_ENV: 'production',
        EMAIL_PROVIDER: 'http',
        EMAIL_API_URL: 'https://mailapi-ashy.vercel.app',
        EMAIL_API_KEY: MOCK_API_KEY,
        EMAIL_API_TIMEOUT_MS: '15000'
      },
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(url);
        capturedInit = init;
        return mockResponse(200, {
          success: true,
          message: 'Email sent successfully',
          messageId: '<msg-123@mailapi>'
        });
      }) as typeof fetch
    });

    assert.equal(svc.isConfigured(), true);
    const email = buildVerificationEmail({
      to: 'merchant@example.com',
      merchantName: 'Test Store',
      token: MOCK_TOKEN,
      dashboardUrl: 'https://app.nexvrapay.online'
    });
    const res = await svc.sendMail({ to: 'merchant@example.com', ...email });

    assert.equal(res.sent, true);
    assert.equal(res.configured, true);
    assert.equal(res.messageId, '<msg-123@mailapi>');
    assert.equal(capturedUrl, 'https://mailapi-ashy.vercel.app/api/email/send');
    assert.equal(capturedInit?.method, 'POST');
    assert.equal(capturedInit?.redirect, 'error');
    const headers = capturedInit?.headers as Record<string, string>;
    assert.equal(headers.Authorization, `Bearer ${MOCK_API_KEY}`);
    assert.equal(headers['Content-Type'], 'application/json');
    const parsedBody = JSON.parse(String(capturedInit?.body));
    assert.equal(parsedBody.to, 'merchant@example.com');
    assert.ok(parsedBody.html.includes('NexvraPay'));
    assert.ok(parsedBody.html.includes(`verifyEmailToken=${encodeURIComponent(MOCK_TOKEN)}`));
    assert.ok(parsedBody.text.includes('24 hours'));
  });

  it('3. fails safely without SMTP fallback when HTTP EMAIL_API_KEY is missing', async () => {
    let called = false;
    const svc = new MailerService({
      env: {
        NODE_ENV: 'production',
        EMAIL_PROVIDER: 'http',
        EMAIL_API_URL: 'https://mailapi-ashy.vercel.app',
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_FROM_EMAIL: 'no-reply@nexvrapay.online'
      },
      fetchImpl: (async () => {
        called = true;
        return mockResponse(200, { success: true });
      }) as typeof fetch
    });

    assert.equal(svc.isConfigured(), false);
    const res = await svc.sendMail({ to: 'a@example.com', subject: 'Hi', text: 'Body', html: '<p>Body</p>' });
    assert.equal(res.sent, false);
    assert.equal(res.configured, false);
    assert.equal(called, false);
  });

  it('4. handles HTTP 401, 403, 429, 500, and 503 with redacted error messages and no retries', async () => {
    for (const status of [401, 403, 429, 500, 503]) {
      let attempts = 0;
      const svc = new MailerService({
        env: {
          NODE_ENV: 'production',
          EMAIL_PROVIDER: 'http',
          EMAIL_API_URL: 'https://mailapi-ashy.vercel.app',
          EMAIL_API_KEY: MOCK_API_KEY
        },
        fetchImpl: (async () => {
          attempts++;
          return mockResponse(status, { success: false, message: `Internal secret ${MOCK_API_KEY} ${MOCK_TOKEN}` });
        }) as typeof fetch
      });

      const res = await svc.sendMail({
        to: 'user@example.com',
        subject: 'Verify',
        text: MOCK_TOKEN,
        html: `<p>${MOCK_TOKEN}</p>`
      });
      assert.equal(res.sent, false);
      assert.equal(res.configured, true);
      assert.equal(attempts, 1, `HTTP ${status} must not retry ambiguously`);
      assert.ok(res.reason?.includes(String(status)));
      assert.ok(!res.reason?.includes(MOCK_API_KEY));
      assert.ok(!res.reason?.includes(MOCK_TOKEN));
      assert.ok(!res.reason?.includes('user@example.com'));
    }
  });

  it('5. handles timeout (AbortError), network error, malformed JSON, and HTTP 200 success:false', async () => {
    const baseEnv = {
      NODE_ENV: 'production',
      EMAIL_PROVIDER: 'http',
      EMAIL_API_URL: 'https://mailapi-ashy.vercel.app',
      EMAIL_API_KEY: MOCK_API_KEY
    };

    const timeoutSvc = new MailerService({
      env: baseEnv,
      fetchImpl: (async () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }) as typeof fetch
    });
    const tRes = await timeoutSvc.sendMail({ to: 'a@example.com', subject: 'S', text: 'T', html: '<p>H</p>' });
    assert.equal(tRes.sent, false);
    assert.ok(tRes.reason?.toLowerCase().includes('timed out'));

    const netSvc = new MailerService({
      env: baseEnv,
      fetchImpl: (async () => {
        throw new TypeError('redirect mode error');
      }) as typeof fetch
    });
    const nRes = await netSvc.sendMail({ to: 'a@example.com', subject: 'S', text: 'T', html: '<p>H</p>' });
    assert.equal(nRes.sent, false);
    assert.ok(nRes.reason?.toLowerCase().includes('network'));

    const badJsonSvc = new MailerService({
      env: baseEnv,
      fetchImpl: (async () => mockResponse(200, '<html>bad</html>', true)) as typeof fetch
    });
    const bjRes = await badJsonSvc.sendMail({ to: 'a@example.com', subject: 'S', text: 'T', html: '<p>H</p>' });
    assert.equal(bjRes.sent, false);
    assert.ok(bjRes.reason?.toLowerCase().includes('malformed'));

    const falseOkSvc = new MailerService({
      env: baseEnv,
      fetchImpl: (async () => mockResponse(200, { success: false, message: 'nope' })) as typeof fetch
    });
    const fRes = await falseOkSvc.sendMail({ to: 'a@example.com', subject: 'S', text: 'T', html: '<p>H</p>' });
    assert.equal(fRes.sent, false);
    assert.ok(fRes.reason?.toLowerCase().includes('unsuccessful'));
  });

  it('6. rejects header-injection recipient and preserves password reset template & SMTP config', async () => {
    const svc = new MailerService({
      env: {
        NODE_ENV: 'production',
        EMAIL_PROVIDER: 'http',
        EMAIL_API_URL: 'https://mailapi-ashy.vercel.app',
        EMAIL_API_KEY: MOCK_API_KEY
      },
      fetchImpl: (async () => {
        throw new Error('must not be called');
      }) as typeof fetch
    });

    const badAddr = await svc.sendMail({
      to: 'a@example.com\r\nBcc:evil@attacker.com',
      subject: 'Hi',
      text: 'T',
      html: '<p>H</p>'
    });
    assert.equal(badAddr.sent, false);

    const resetEmail = buildPasswordResetEmail({
      to: 'merchant@example.com',
      token: MOCK_TOKEN,
      dashboardUrl: 'https://app.nexvrapay.online'
    });
    assert.equal(resetEmail.subject, 'Reset your NexvraPay password');
    assert.ok(resetEmail.html.includes(`resetPasswordToken=${encodeURIComponent(MOCK_TOKEN)}`));
    assert.ok(resetEmail.html.includes('1 hour'));
    assert.ok(resetEmail.text.includes('nexvrapay.online'));

    // SMTP config remains intact and compatible
    const smtpCfg = getSmtpConfig({
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_FROM_EMAIL: 'no-reply@nexvrapay.online'
    });
    assert.ok(smtpCfg);
    assert.equal(smtpCfg.secure, true);
    assert.equal(smtpCfg.port, 465);
  });
});
