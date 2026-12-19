import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openApiSpec } from '../../docs/openapi.js';
import { buildVerificationEmail, buildPasswordResetEmail, getSmtpConfig, mailerService } from '../../utils/mailer.js';

describe('Phase 5: Developer Portal, OpenAPI, Postman & SMTP Contracts', () => {
  const repoRoot = path.resolve(process.cwd());

  it('validates OpenAPI 3.0.3 spec matches backend CreatePaymentRequest and 11 sandbox scenarios', () => {
    assert.equal(openApiSpec.openapi, '3.0.3');
    assert.ok(openApiSpec.paths['/payments']);
    assert.ok(openApiSpec.paths['/sandbox/simulate']);
    assert.ok(openApiSpec.paths['/health']);

    const reqProps = (openApiSpec.components.schemas.CreatePaymentRequest as any).properties;
    assert.ok(reqProps.amountPaise);
    assert.ok(reqProps.orderId);
    assert.ok(reqProps.idempotencyKey);
    assert.ok(reqProps.expiresInMinutes);

    const scenarioEnum: string[] = (openApiSpec.components.schemas.SandboxScenario as any).enum;
    assert.equal(scenarioEnum.length, 11);
    for (const s of [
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
    ]) {
      assert.ok(scenarioEnum.includes(s), `Missing scenario ${s} in OpenAPI spec`);
    }
  });

  it('validates downloadable OpenAPI JSON, Postman Collection v2.1, and Sandbox Environment JSON', () => {
    const downloadsDir = path.join(repoRoot, 'apps', 'developer-portal', 'public', 'downloads');
    const openapiJson = JSON.parse(fs.readFileSync(path.join(downloadsDir, 'openapi.json'), 'utf8'));
    assert.equal(openapiJson.openapi, '3.0.3');
    assert.ok(openapiJson.paths['/sandbox/simulate']);

    const collection = JSON.parse(fs.readFileSync(path.join(downloadsDir, 'nexvrapay.postman_collection.json'), 'utf8'));
    assert.equal(collection.info.schema, 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json');
    assert.ok(Array.isArray(collection.item) && collection.item.length >= 4);

    const rawEnv = fs.readFileSync(path.join(downloadsDir, 'nexvrapay.sandbox.postman_environment.json'), 'utf8');
    const envJson = JSON.parse(rawEnv);
    assert.equal(envJson._postman_variable_scope, 'environment');
    assert.ok(rawEnv.includes('REPLACE_WITH_YOUR_KEY'), 'Postman environment must use placeholder credentials');
    assert.ok(!rawEnv.includes('rgs_live_'), 'Postman sandbox environment must never contain live keys');
  });

  it('verifies SMTP adapter reports unconfigured honestly when SMTP env vars are missing and builds valid templates', async () => {
    assert.equal(getSmtpConfig({}), null);
    const vEmail = buildVerificationEmail({ to: 'test@example.com', merchantName: 'Demo Store', token: 'tok_verify_123' });
    assert.ok(vEmail.text.includes('tok_verify_123'));
    assert.ok(vEmail.html.includes('verifyEmailToken='));

    const rEmail = buildPasswordResetEmail({ to: 'test@example.com', token: 'tok_reset_456' });
    assert.ok(rEmail.text.includes('1 hour'));
    assert.ok(rEmail.html.includes('resetPasswordToken='));

    const origHost = process.env.SMTP_HOST;
    const origFrom = process.env.SMTP_FROM_EMAIL;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM_EMAIL;
    try {
      assert.equal(mailerService.isConfigured(), false);
      const res = await mailerService.sendMail({
        to: 'test@example.com',
        subject: 'Test',
        text: 'Hello',
        html: '<p>Hello</p>'
      });
      assert.equal(res.sent, false);
      assert.equal(res.configured, false);
    } finally {
      if (origHost !== undefined) process.env.SMTP_HOST = origHost;
      if (origFrom !== undefined) process.env.SMTP_FROM_EMAIL = origFrom;
    }
  });

  it('refuses CR/LF recipient injection and refuses SMTP AUTH credentials without implicit TLS', async () => {
    const saved = {
      SMTP_HOST: process.env.SMTP_HOST,
      SMTP_PORT: process.env.SMTP_PORT,
      SMTP_SECURE: process.env.SMTP_SECURE,
      SMTP_USER: process.env.SMTP_USER,
      SMTP_PASS: process.env.SMTP_PASS,
      SMTP_FROM_EMAIL: process.env.SMTP_FROM_EMAIL
    };
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_SECURE = 'false';
    process.env.SMTP_USER = 'user@example.com';
    process.env.SMTP_PASS = 'secret';
    process.env.SMTP_FROM_EMAIL = 'noreply@nexvrapay.online';

    try {
      const crlf = await mailerService.sendMail({
        to: 'victim@example.com\r\nBcc: attacker@evil.com',
        subject: 'Test',
        text: 'Hello',
        html: '<p>Hello</p>'
      });
      assert.equal(crlf.sent, false);
      assert.ok(crlf.reason?.includes('Invalid recipient'));

      const insecureAuth = await mailerService.sendMail({
        to: 'merchant@example.com',
        subject: 'Test',
        text: 'Hello',
        html: '<p>Hello</p>'
      });
      assert.equal(insecureAuth.sent, false);
      assert.ok(insecureAuth.reason?.includes('TLS'));
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});
