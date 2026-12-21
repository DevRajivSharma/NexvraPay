import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildVerificationEmail, buildPasswordResetEmail } from '../utils/mailer.js';
import {
  captureAndStripEmailActionToken,
  isValidActionTokenFormat
} from '../../../merchant-dashboard/src/components/emailActionToken.js';

const VALID_TOKEN = 'a'.repeat(64);

function withMockWindow(search: string, pathname = '/', hash = '') {
  const originalWindow = (globalThis as any).window;
  const originalDocument = (globalThis as any).document;
  let replacedUrl = '';
  let fetchCalled = false;
  const originalFetch = globalThis.fetch;

  (globalThis as any).document = { title: 'NexvraPay' };
  (globalThis as any).window = {
    location: { search, pathname, hash },
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        replacedUrl = url;
      }
    }
  };
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('Must not fetch on initial page load');
  }) as typeof fetch;

  return {
    getReplacedUrl: () => replacedUrl,
    wasFetchCalled: () => fetchCalled,
    restore: () => {
      (globalThis as any).window = originalWindow;
      (globalThis as any).document = originalDocument;
      globalThis.fetch = originalFetch;
    }
  };
}

describe('Step 7.2.1 — Email Verification & Password Reset Link Handling', () => {
  it('1. email templates emit exact supported ?verifyEmailToken= and ?resetPasswordToken= URLs', () => {
    const vEmail = buildVerificationEmail({
      to: 'merchant@example.com',
      merchantName: 'Demo Store',
      token: VALID_TOKEN,
      dashboardUrl: 'https://app.nexvrapay.online'
    });
    const expectedVUrl = `https://app.nexvrapay.online/?verifyEmailToken=${VALID_TOKEN}`;
    assert.ok(vEmail.html.includes(expectedVUrl));
    assert.ok(vEmail.text.includes(expectedVUrl));

    const rEmail = buildPasswordResetEmail({
      to: 'merchant@example.com',
      token: VALID_TOKEN,
      dashboardUrl: 'https://app.nexvrapay.online'
    });
    const expectedRUrl = `https://app.nexvrapay.online/?resetPasswordToken=${VALID_TOKEN}`;
    assert.ok(rEmail.html.includes(expectedRUrl));
    assert.ok(rEmail.text.includes(expectedRUrl));
  });

  it('2. captures verifyEmailToken, strips it from URL, preserves other params, and never fetches on load', () => {
    const mock = withMockWindow(`?verifyEmailToken=${VALID_TOKEN}&tab=onboarding`, '/', '#top');
    try {
      const captured = captureAndStripEmailActionToken();
      assert.deepEqual(captured, { mode: 'verify-email', token: VALID_TOKEN });
      assert.equal(mock.getReplacedUrl(), '/?tab=onboarding#top');
      assert.equal(mock.wasFetchCalled(), false);
    } finally {
      mock.restore();
    }
  });

  it('3. captures resetPasswordToken, strips it from URL, and never fetches on load', () => {
    const mock = withMockWindow(`?resetPasswordToken=${VALID_TOKEN}`);
    try {
      const captured = captureAndStripEmailActionToken();
      assert.deepEqual(captured, { mode: 'reset-password', token: VALID_TOKEN });
      assert.equal(mock.getReplacedUrl(), '/');
      assert.equal(mock.wasFetchCalled(), false);
    } finally {
      mock.restore();
    }
  });

  it('4. validates action token format strictly', () => {
    assert.equal(isValidActionTokenFormat(VALID_TOKEN), true);
    assert.equal(isValidActionTokenFormat('short'), false);
    assert.equal(isValidActionTokenFormat(''), false);
    assert.equal(isValidActionTokenFormat(`${'a'.repeat(30)} bad`), false);
    assert.equal(isValidActionTokenFormat('a'.repeat(257)), false);
  });

  it('5. merchant dashboard index.html enforces no-referrer and screen enforces security guards', () => {
    const root = path.resolve(process.cwd());
    const indexHtml = fs.readFileSync(path.join(root, 'apps/merchant-dashboard/index.html'), 'utf8');
    assert.ok(indexHtml.includes('name="referrer" content="no-referrer"'));

    const screenSrc = fs.readFileSync(
      path.join(root, 'apps/merchant-dashboard/src/components/EmailActionLinkScreen.tsx'),
      'utf8'
    );
    assert.ok(!screenSrc.includes('localStorage'));
    assert.ok(!screenSrc.includes('sessionStorage'));
    assert.ok(!screenSrc.includes('console.log'));
    assert.ok(screenSrc.includes('inFlightRef.current'));
    assert.ok(screenSrc.includes('/api/v1/auth/verify-email'));
    assert.ok(screenSrc.includes('/api/v1/auth/reset-password'));
    assert.ok(screenSrc.includes('Passwords do not match.'));
    assert.ok(screenSrc.includes('Show'));
    assert.ok(screenSrc.includes('Hide'));
  });
});
