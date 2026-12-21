import React, { useRef, useState } from 'react';
import { BrandLogo } from '@nexvrapay/ui';
import {
  EmailActionLinkState,
  captureAndStripEmailActionToken,
  isValidActionTokenFormat
} from './emailActionToken';

export type { EmailActionLinkState };
export { captureAndStripEmailActionToken, isValidActionTokenFormat };

function mapTokenErrorMessage(code: string | undefined, rawMessage: string | undefined, mode: 'verify-email' | 'reset-password'): string {
  const upper = (code || '').toUpperCase();
  const msg = (rawMessage || '').toLowerCase();

  if (upper.includes('EXPIRED') || msg.includes('expired')) {
    return mode === 'verify-email'
      ? 'This verification link has expired. Please request a new verification email from Sign In or Onboarding.'
      : 'This password reset link has expired. Please request a new reset email from Sign In.';
  }
  if (upper.includes('USED') || msg.includes('already') || msg.includes('used')) {
    return mode === 'verify-email'
      ? 'This verification link has already been used. You can sign in or continue to your dashboard.'
      : 'This password reset link has already been used. Please request a new reset email if needed.';
  }
  if (upper.includes('INVALID') || msg.includes('invalid')) {
    return mode === 'verify-email'
      ? 'This verification link is invalid. Please request a fresh verification email.'
      : 'This password reset link is invalid. Please request a fresh reset email.';
  }
  return rawMessage || (mode === 'verify-email'
    ? 'Unable to verify email right now. Please try again or request a new link.'
    : 'Unable to reset password right now. Please try again or request a new link.');
}

interface EmailActionLinkScreenProps {
  apiBase: string;
  action: EmailActionLinkState;
  isAuthenticated: boolean;
  onVerificationSuccess?: () => void;
  onPasswordResetSuccess?: () => void;
  onDismiss: () => void;
}

export const EmailActionLinkScreen: React.FC<EmailActionLinkScreenProps> = ({
  apiBase,
  action,
  isAuthenticated,
  onVerificationSuccess,
  onPasswordResetSuccess,
  onDismiss
}) => {
  const inFlightRef = useRef(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>(
    isValidActionTokenFormat(action.token) ? 'idle' : 'error'
  );
  const [errorMessage, setErrorMessage] = useState<string>(
    isValidActionTokenFormat(action.token)
      ? ''
      : action.mode === 'verify-email'
        ? 'This verification link is missing or malformed. Please request a new verification email.'
        : 'This password reset link is missing or malformed. Please request a new reset email.'
  );
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleVerifyEmail = async () => {
    if (inFlightRef.current || status === 'loading' || status === 'success') return;
    if (!isValidActionTokenFormat(action.token)) {
      setStatus('error');
      setErrorMessage('This verification link is missing or malformed.');
      return;
    }

    inFlightRef.current = true;
    setStatus('loading');
    setErrorMessage('');
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: action.token })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setStatus('error');
        setErrorMessage(mapTokenErrorMessage(json?.error?.code, json?.error?.message, 'verify-email'));
        return;
      }

      setVerifiedEmail(typeof json?.data?.email === 'string' ? json.data.email : null);
      setStatus('success');
      if (onVerificationSuccess) onVerificationSuccess();
    } catch {
      setStatus('error');
      setErrorMessage('Network error while verifying email. Please try again.');
    } finally {
      inFlightRef.current = false;
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || status === 'loading' || status === 'success') return;
    if (!isValidActionTokenFormat(action.token)) {
      setStatus('error');
      setErrorMessage('This password reset link is missing or malformed.');
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      setStatus('error');
      setErrorMessage('Password must be between 8 and 128 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setStatus('error');
      setErrorMessage('Passwords do not match.');
      return;
    }

    inFlightRef.current = true;
    setStatus('loading');
    setErrorMessage('');
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: action.token, newPassword })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setStatus('error');
        setErrorMessage(mapTokenErrorMessage(json?.error?.code, json?.error?.message, 'reset-password'));
        return;
      }

      setNewPassword('');
      setConfirmPassword('');
      setStatus('success');
      if (onPasswordResetSuccess) onPasswordResetSuccess();
    } catch {
      setStatus('error');
      setErrorMessage('Network error while resetting password. Please try again.');
    } finally {
      inFlightRef.current = false;
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F3F4F6',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        fontFamily: 'system-ui, -apple-system, sans-serif'
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '440px',
          background: '#FFFFFF',
          borderRadius: '14px',
          border: '1px solid #E5E7EB',
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)',
          padding: '32px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
          <BrandLogo variant="combined" size="md" theme="light" />
        </div>

        {action.mode === 'verify-email' ? (
          <div>
            <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#111827', margin: '0 0 8px 0', textAlign: 'center' }}>
              Verify Your Email Address
            </h1>

            {status === 'idle' && (
              <>
                <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: '1.5', textAlign: 'center', margin: '0 0 20px 0' }}>
                  Click the button below to confirm your NexvraPay merchant account email address.
                </p>
                <button
                  type="button"
                  onClick={handleVerifyEmail}
                  style={{
                    width: '100%',
                    padding: '11px 16px',
                    background: '#2563EB',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Verify Email
                </button>
              </>
            )}

            {status === 'loading' && (
              <div style={{ textAlign: 'center', padding: '16px 0', color: '#4B5563', fontSize: '14px' }}>
                Verifying your email address...
              </div>
            )}

            {status === 'success' && (
              <div>
                <div
                  style={{
                    background: '#ECFDF5',
                    border: '1px solid #10B981',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    color: '#065F46',
                    fontSize: '13px',
                    marginBottom: '18px',
                    lineHeight: '1.4'
                  }}
                >
                  Your email address{verifiedEmail ? ` (${verifiedEmail})` : ''} has been verified successfully.
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  style={{
                    width: '100%',
                    padding: '11px 16px',
                    background: '#2563EB',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {isAuthenticated ? 'Continue to Dashboard' : 'Sign In'}
                </button>
              </div>
            )}

            {status === 'error' && (
              <div>
                <div
                  style={{
                    background: '#FEF2F2',
                    border: '1px solid #EF4444',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    color: '#991B1B',
                    fontSize: '13px',
                    marginBottom: '16px',
                    lineHeight: '1.4'
                  }}
                >
                  {errorMessage}
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  style={{
                    width: '100%',
                    padding: '10px 16px',
                    background: '#111827',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {isAuthenticated ? 'Continue to Dashboard' : 'Back to Sign In'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div>
            <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#111827', margin: '0 0 8px 0', textAlign: 'center' }}>
              Reset Your Password
            </h1>

            {status === 'success' ? (
              <div>
                <div
                  style={{
                    background: '#ECFDF5',
                    border: '1px solid #10B981',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    color: '#065F46',
                    fontSize: '13px',
                    marginBottom: '18px',
                    lineHeight: '1.4'
                  }}
                >
                  Your password has been updated. All previous sessions have been revoked for your security.
                </div>
                <button
                  type="button"
                  onClick={onDismiss}
                  style={{
                    width: '100%',
                    padding: '11px 16px',
                    background: '#2563EB',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <p style={{ fontSize: '13px', color: '#4B5563', lineHeight: '1.4', textAlign: 'center', margin: '0 0 4px 0' }}>
                  Enter a new password (minimum 8 characters) for your NexvraPay account.
                </p>

                {status === 'error' && errorMessage && (
                  <div
                    style={{
                      background: '#FEF2F2',
                      border: '1px solid #EF4444',
                      borderRadius: '8px',
                      padding: '10px 12px',
                      color: '#991B1B',
                      fontSize: '12px',
                      lineHeight: '1.4'
                    }}
                  >
                    {errorMessage}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#374151', marginBottom: '4px' }}>
                    New Password
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={128}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      autoComplete="new-password"
                      style={{ flex: 1, padding: '9px 11px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      style={{ padding: '0 10px', border: '1px solid #D1D5DB', borderRadius: '6px', background: '#F9FAFB', fontSize: '12px', cursor: 'pointer' }}
                    >
                      {showNewPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#374151', marginBottom: '4px' }}>
                    Confirm New Password
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      autoComplete="new-password"
                      style={{ flex: 1, padding: '9px 11px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      style={{ padding: '0 10px', border: '1px solid #D1D5DB', borderRadius: '6px', background: '#F9FAFB', fontSize: '12px', cursor: 'pointer' }}
                    >
                      {showConfirmPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={status === 'loading' || !isValidActionTokenFormat(action.token)}
                  style={{
                    width: '100%',
                    marginTop: '4px',
                    padding: '11px 16px',
                    background: status === 'loading' ? '#9CA3AF' : '#2563EB',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: status === 'loading' ? 'not-allowed' : 'pointer'
                  }}
                >
                  {status === 'loading' ? 'Updating Password...' : 'Reset Password'}
                </button>

                <button
                  type="button"
                  onClick={onDismiss}
                  style={{
                    width: '100%',
                    padding: '8px',
                    background: 'transparent',
                    color: '#4B5563',
                    border: 'none',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Back to Sign In
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
