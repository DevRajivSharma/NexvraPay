import React, { useEffect, useState } from 'react';
import { Alert, NexvraThemeMode, NEXVRA_COLORS } from '@nexvrapay/ui';
import { AuthLayout } from './AuthLayout';

export type VerificationDeliveryStatus =
  | 'ACCEPTED'
  | 'ALREADY_VERIFIED'
  | 'NOT_CONFIGURED'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'FAILED'
  | 'UNKNOWN';

interface EmailVerificationPendingScreenProps {
  apiBase: string;
  email: string;
  initialStatus?: VerificationDeliveryStatus;
  theme: NexvraThemeMode;
  onToggleTheme: () => void;
  authFetch: (path: string, init?: RequestInit) => Promise<Response>;
  onVerified: () => Promise<void> | void;
  onSignOut: () => void;
}

export const EmailVerificationPendingScreen: React.FC<EmailVerificationPendingScreenProps> = ({
  apiBase,
  email,
  initialStatus = 'UNKNOWN',
  theme,
  onToggleTheme,
  authFetch,
  onVerified,
  onSignOut
}) => {
  const palette = theme === 'dark' ? NEXVRA_COLORS.dark : NEXVRA_COLORS.light;
  const [deliveryStatus, setDeliveryStatus] = useState<VerificationDeliveryStatus>(initialStatus);
  const [statusMessage, setStatusMessage] = useState<string>(() => {
    if (initialStatus === 'ACCEPTED') {
      return 'The email service accepted your verification email. Please check your inbox and spam folder.';
    }
    if (initialStatus === 'NOT_CONFIGURED') {
      return 'Outbound email delivery is not configured on this server. You can enter a token manually below once available.';
    }
    if (initialStatus === 'TIMEOUT') {
      return 'Email delivery timed out. Please try resending in a moment.';
    }
    if (initialStatus === 'FAILED') {
      return 'We could not deliver your verification email automatically. Please click Resend Verification Email to try again.';
    }
    return 'Please verify your email address to unlock your NexvraPay workspace and Sandbox Mode.';
  });
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cooldown, setCooldown] = useState(initialStatus === 'ACCEPTED' ? 60 : 0);

  const [manualToken, setManualToken] = useState('');
  const [verifyingManual, setVerifyingManual] = useState(false);
  const [manualError, setManualError] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (sending || cooldown > 0) return;
    setSending(true);
    setManualError('');
    try {
      const res = await authFetch(`${apiBase}/api/v1/auth/resend-verification/me`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setDeliveryStatus('FAILED');
        setStatusMessage(json?.error?.message || 'Unable to send verification email right now.');
        return;
      }

      const nextStatus: VerificationDeliveryStatus = json.data?.status || 'FAILED';
      setDeliveryStatus(nextStatus);
      setStatusMessage(json.data?.message || 'Verification email request completed.');

      if (typeof json.data?.cooldownSeconds === 'number' && json.data.cooldownSeconds > 0) {
        setCooldown(json.data.cooldownSeconds);
      } else if (nextStatus === 'ACCEPTED') {
        setCooldown(60);
      }

      if (nextStatus === 'ALREADY_VERIFIED') {
        await onVerified();
      }
    } catch {
      setDeliveryStatus('FAILED');
      setStatusMessage('Network error while sending verification email. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleCheckVerified = async () => {
    if (checking) return;
    setChecking(true);
    setManualError('');
    try {
      const res = await authFetch(`${apiBase}/api/v1/auth/me`);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.data?.emailVerified === true) {
        setDeliveryStatus('ALREADY_VERIFIED');
        setStatusMessage('Your email address is verified! Loading your workspace...');
        await onVerified();
      } else if (res.ok && json?.success && json.data?.emailVerified === false) {
        setDeliveryStatus('UNKNOWN');
        setStatusMessage('Your email is still unverified. Click the link in your email first, then check again.');
      } else {
        setDeliveryStatus('FAILED');
        setStatusMessage('Unable to refresh account status right now.');
      }
    } catch {
      setDeliveryStatus('FAILED');
      setStatusMessage('Unable to refresh account status right now.');
    } finally {
      setChecking(false);
    }
  };

  const handleManualVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingManual || !manualToken.trim()) return;
    setVerifyingManual(true);
    setManualError('');
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: manualToken.trim() })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setManualError(json?.error?.message || 'Invalid or expired verification token.');
        return;
      }
      setManualToken('');
      setDeliveryStatus('ALREADY_VERIFIED');
      await onVerified();
    } catch {
      setManualError('Network error while verifying token.');
    } finally {
      setVerifyingManual(false);
    }
  };

  const alertVariant: 'success' | 'error' | 'warning' | 'info' =
    deliveryStatus === 'ACCEPTED' || deliveryStatus === 'ALREADY_VERIFIED'
      ? 'success'
      : deliveryStatus === 'RATE_LIMITED' || deliveryStatus === 'NOT_CONFIGURED' || deliveryStatus === 'TIMEOUT'
        ? 'warning'
        : deliveryStatus === 'FAILED'
          ? 'error'
          : 'info';

  return (
    <AuthLayout
      title="Verify Your Email"
      subtitle={`We need to verify ${email} before unlocking your NexvraPay workspace.`}
      theme={theme}
      onToggleTheme={onToggleTheme}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Alert variant={alertVariant}>{statusMessage}</Alert>

        <div style={{ fontSize: 13, color: palette.textSecondary, lineHeight: 1.5 }}>
          When your verification email arrives, open it and click the confirmation button.
          If you do not see it within a minute, check your <strong>Spam / Junk</strong> folder.
        </div>

        <button
          type="button"
          disabled={checking}
          onClick={handleCheckVerified}
          style={{
            width: '100%',
            padding: '11px 16px',
            background: NEXVRA_COLORS.primary,
            color: '#FFFFFF',
            border: 'none',
            borderRadius: 8,
            fontSize: 14,
            fontWeight: 700,
            cursor: checking ? 'not-allowed' : 'pointer'
          }}
        >
          {checking ? 'Checking Status...' : "I've Verified My Email"}
        </button>

        <button
          type="button"
          disabled={sending || cooldown > 0}
          onClick={handleResend}
          style={{
            width: '100%',
            padding: '10px 16px',
            background: palette.surfaceAlt,
            color: palette.text,
            border: `1px solid ${palette.border}`,
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: sending || cooldown > 0 ? 'not-allowed' : 'pointer',
            opacity: sending || cooldown > 0 ? 0.7 : 1
          }}
        >
          {sending
            ? 'Sending Email...'
            : cooldown > 0
              ? `Resend Verification Email (${cooldown}s)`
              : 'Resend Verification Email'}
        </button>

        <details style={{ fontSize: 12, color: palette.textSecondary, borderTop: `1px solid ${palette.border}`, paddingTop: 12 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Have a verification token? Enter manually</summary>
          <form onSubmit={handleManualVerify} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {manualError && <Alert variant="error">{manualError}</Alert>}
            <input
              type="text"
              required
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste verification token"
              style={{
                width: '100%',
                padding: '9px 11px',
                borderRadius: 6,
                border: `1px solid ${palette.border}`,
                background: palette.surface,
                color: palette.text,
                fontSize: 13,
                boxSizing: 'border-box'
              }}
            />
            <button
              type="submit"
              disabled={verifyingManual}
              style={{
                padding: '8px 14px',
                background: '#111827',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 600,
                cursor: verifyingManual ? 'not-allowed' : 'pointer'
              }}
            >
              {verifyingManual ? 'Verifying...' : 'Verify Token'}
            </button>
          </form>
        </details>

        <button
          type="button"
          onClick={onSignOut}
          style={{
            width: '100%',
            padding: '8px',
            background: 'transparent',
            border: 'none',
            color: palette.textMuted,
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Sign Out &amp; Return to Login
        </button>
      </div>
    </AuthLayout>
  );
};
