import React, { useState, useEffect, useMemo } from 'react';
import { MerchantOnboardingStatusDto } from '@nexvrapay/api-contracts';
import {
  Alert,
  Button,
  Card,
  FormField,
  PageHeader,
  SectionHeader
} from '@nexvrapay/ui';

interface OnboardingAndLiveActivationViewProps {
  apiBase: string;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onboardingStatus: MerchantOnboardingStatusDto | null;
  merchantEmail: string;
  merchantProfile: any;
  onRefreshStatus: () => Promise<void>;
  onNavigateTab: (tab: any) => void;
  onSwitchToSandbox: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type WizardStepId =
  | 'email-verify'
  | 'business'
  | 'upi'
  | 'email-integration'
  | 'android'
  | 'templates'
  | 'live-verify'
  | 'admin-approval';

interface WizardStepDef {
  id: WizardStepId;
  number: number;
  title: string;
  shortTitle: string;
  description: string;
  completed: boolean;
  blocked: boolean;
}

const STORAGE_KEY = 'nexvra_onboarding_step';

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 7,
  border: '1px solid var(--nexvra-border-strong, #CBD5E1)',
  background: 'var(--nexvra-surface, #FFFFFF)',
  color: 'var(--nexvra-text, #0F172A)',
  fontSize: 13,
  boxSizing: 'border-box'
};

export const OnboardingAndLiveActivationView: React.FC<OnboardingAndLiveActivationViewProps> = ({
  apiBase,
  authFetch,
  onboardingStatus,
  merchantEmail,
  merchantProfile,
  onRefreshStatus,
  onNavigateTab,
  onSwitchToSandbox,
  onNotify
}) => {
  // Business profile state (self-declared non-KYC fields)
  const [businessName, setBusinessName] = useState(merchantProfile?.name || '');
  const [contactName, setContactName] = useState(merchantProfile?.businessProfile?.contactName || '');
  const [contactPhone, setContactPhone] = useState(merchantProfile?.businessProfile?.contactPhone || '');
  const [businessCategory, setBusinessCategory] = useState(merchantProfile?.businessProfile?.businessCategory || '');
  const [websiteUrl, setWebsiteUrl] = useState(merchantProfile?.businessProfile?.websiteUrl || '');
  const [description, setDescription] = useState(merchantProfile?.businessProfile?.description || '');
  const [supportEmail, setSupportEmail] = useState(merchantProfile?.businessProfile?.supportEmail || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Email verification state
  const [verificationToken, setVerificationToken] = useState('');
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ variant: 'success' | 'warning' | 'error'; text: string } | null>(null);

  // Live workflow verification state
  const [verifyAmountPaise, setVerifyAmountPaise] = useState(100);
  const [startingVerification, setStartingVerification] = useState(false);
  const [activeVerificationPayment, setActiveVerificationPayment] = useState<any | null>(null);

  // Live activation request state
  const [activationNotes, setActivationNotes] = useState('');
  const [requestingActivation, setRequestingActivation] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (merchantProfile) {
      setBusinessName(merchantProfile.name || '');
      setContactName(merchantProfile.businessProfile?.contactName || '');
      setContactPhone(merchantProfile.businessProfile?.contactPhone || '');
      setBusinessCategory(merchantProfile.businessProfile?.businessCategory || '');
      setWebsiteUrl(merchantProfile.businessProfile?.websiteUrl || '');
      setDescription(merchantProfile.businessProfile?.description || '');
      setSupportEmail(merchantProfile.businessProfile?.supportEmail || '');
    }
  }, [merchantProfile]);

  const checks = onboardingStatus?.checks;
  const health = onboardingStatus?.integrationHealth;
  const liveStatus = onboardingStatus?.liveActivationStatus || 'NOT_READY';

  const steps: WizardStepDef[] = useMemo(() => {
    const emailVerified = Boolean(onboardingStatus?.emailVerified);
    const businessDone = Boolean(checks?.profileComplete);
    const upiDone = Boolean(checks?.upiConfigured && checks?.bankAccountActive);
    const gmailDone = Boolean(checks?.emailConnected);
    const androidDone = Boolean(checks?.androidDevicePaired);
    const templatesDone = Boolean(checks?.emailTemplateApproved && checks?.androidTemplateApproved);
    const liveVerifyDone = Boolean(onboardingStatus?.liveWorkflowVerifiedAt);
    const approved = liveStatus === 'ACTIVE';
    const actionRequired = liveStatus === 'ACTION_REQUIRED' || liveStatus === 'SUSPENDED';

    return [
      {
        id: 'email-verify',
        number: 1,
        title: 'Account Email Verification',
        shortTitle: 'Account',
        description: 'Confirm ownership of your merchant login email address.',
        completed: emailVerified,
        blocked: false
      },
      {
        id: 'business',
        number: 2,
        title: 'Business Profile',
        shortTitle: 'Business',
        description: 'Add basic non-KYC merchant display and support contact details.',
        completed: businessDone,
        blocked: false
      },
      {
        id: 'upi',
        number: 3,
        title: 'Bank Account & UPI ID',
        shortTitle: 'Bank / UPI',
        description: 'Configure your receiving UPI ID (VPA) and bank account.',
        completed: upiDone,
        blocked: false
      },
      {
        id: 'email-integration',
        number: 4,
        title: 'Bank-Alert Email Integration',
        shortTitle: 'Email Sync',
        description: 'Connect Gmail or Outlook to ingest bank credit alerts.',
        completed: gmailDone,
        blocked: Boolean(health?.gmailError) && !gmailDone
      },
      {
        id: 'android',
        number: 5,
        title: 'Android Companion App',
        shortTitle: 'Android',
        description: 'Pair your Android device with notification listener access enabled.',
        completed: androidDone,
        blocked: health?.androidStatus === 'PERMISSION_MISSING' || health?.androidStatus === 'SYNC_FAILING'
      },
      {
        id: 'templates',
        number: 6,
        title: 'Evidence Templates',
        shortTitle: 'Templates',
        description: 'Ensure bank alert parser templates are approved for matching.',
        completed: templatesDone,
        blocked: false
      },
      {
        id: 'live-verify',
        number: 7,
        title: 'Live Workflow Verification',
        shortTitle: 'Verify Live',
        description: 'Run a dedicated dual-source verification payment (e.g. ₹1.00).',
        completed: liveVerifyDone,
        blocked: !(emailVerified && upiDone && gmailDone && androidDone && templatesDone)
      },
      {
        id: 'admin-approval',
        number: 8,
        title: 'Admin Approval & Live Mode',
        shortTitle: 'Approval',
        description: 'Submit your activation request for platform review.',
        completed: approved,
        blocked: actionRequired || !liveVerifyDone
      }
    ];
  }, [onboardingStatus, checks, health, liveStatus]);

  const completedCount = steps.filter((s) => s.completed).length;
  const progressPct = Math.round((completedCount / steps.length) * 100);

  const [activeStepId, setActiveStepId] = useState<WizardStepId>(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as WizardStepId | null;
    const valid: WizardStepId[] = [
      'email-verify',
      'business',
      'upi',
      'email-integration',
      'android',
      'templates',
      'live-verify',
      'admin-approval'
    ];
    if (saved && valid.includes(saved)) return saved;
    return 'email-verify';
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, activeStepId);
  }, [activeStepId]);

  // If user has no saved step override and onboardingStatus loads, jump to first incomplete step once
  const [autoJumped, setAutoJumped] = useState(Boolean(localStorage.getItem(STORAGE_KEY)));
  useEffect(() => {
    if (autoJumped || !onboardingStatus) return;
    const firstIncomplete = steps.find((s) => !s.completed);
    if (firstIncomplete) setActiveStepId(firstIncomplete.id);
    setAutoJumped(true);
  }, [autoJumped, onboardingStatus, steps]);

  const currentIdx = Math.max(0, steps.findIndex((s) => s.id === activeStepId));
  const currentStep = steps[currentIdx] ?? steps[0]!;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveBusinessProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await authFetch(`${apiBase}/api/v1/merchants/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: businessName.trim(),
          contactName: contactName.trim() || undefined,
          contactPhone: contactPhone.trim() || undefined,
          businessCategory: businessCategory.trim() || undefined,
          websiteUrl: websiteUrl.trim() || '',
          description: description.trim() || undefined,
          supportEmail: supportEmail.trim() || ''
        })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Failed to save business profile');
      }
      await onRefreshStatus();
      onNotify('success', 'Business profile saved.');
    } catch (err: any) {
      onNotify('error', err.message || 'Unable to save business profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleVerifyEmailToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verificationToken.trim()) return;
    setVerifyingEmail(true);
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: verificationToken.trim() })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Email verification failed');
      }
      setVerificationToken('');
      await onRefreshStatus();
      onNotify('success', 'Account email verified successfully.');
    } catch (err: any) {
      onNotify('error', err.message || 'Unable to verify email token');
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingVerification(true);
    setResendFeedback(null);
    try {
      const res = await authFetch(`${apiBase}/api/v1/auth/resend-verification/me`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Unable to send verification email');
      }
      const status = json.data?.status;
      const msg = json.data?.message || 'Verification email request completed.';
      if (status === 'ACCEPTED' || status === 'ALREADY_VERIFIED') {
        setResendFeedback({ variant: 'success', text: msg });
        onNotify('success', msg);
      } else if (status === 'RATE_LIMITED' || status === 'NOT_CONFIGURED' || status === 'TIMEOUT') {
        setResendFeedback({ variant: 'warning', text: msg });
        onNotify('error', msg);
      } else {
        setResendFeedback({ variant: 'error', text: msg });
        onNotify('error', msg);
      }
      await onRefreshStatus();
    } catch (err: any) {
      const text = err.message || 'Unable to request verification email';
      setResendFeedback({ variant: 'error', text });
      onNotify('error', text);
    } finally {
      setResendingVerification(false);
    }
  };

  const handleStartLiveVerification = async () => {
    setStartingVerification(true);
    try {
      const res = await authFetch(`${apiBase}/api/v1/merchant/onboarding/live-verification/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amountPaise: Number(verifyAmountPaise) || 100 })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Could not start live workflow verification');
      }
      setActiveVerificationPayment(json.data);
      await onRefreshStatus();
      onNotify('success', 'Verification payment created. Complete the UPI transfer and wait for dual-source matching.');
    } catch (err: any) {
      onNotify('error', err.message || 'Failed to start live verification');
    } finally {
      setStartingVerification(false);
    }
  };

  const handleRequestLiveActivation = async () => {
    setRequestingActivation(true);
    try {
      const res = await authFetch(`${apiBase}/api/v1/merchant/onboarding/live-activation/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: activationNotes.trim() || undefined })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Unable to submit live activation request');
      }
      setActivationNotes('');
      await onRefreshStatus();
      onNotify('success', 'Live activation request submitted for review.');
    } catch (err: any) {
      onNotify('error', err.message || 'Failed to request live activation');
    } finally {
      setRequestingActivation(false);
    }
  };

  const renderStepContent = () => {
    switch (currentStep.id) {
      case 'email-verify':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Alert variant={currentStep.completed ? 'success' : 'warning'} title={currentStep.completed ? 'Email Verified' : 'Verification Pending'}>
              {currentStep.completed
                ? `Your login email (${merchantEmail}) is verified and satisfies the account verification requirement.`
                : `Verify ${merchantEmail} using the link sent to your inbox. Note: this is separate from your bank-alert Gmail/Outlook integration in Step 4.`}
            </Alert>
            {resendFeedback && <Alert variant={resendFeedback.variant}>{resendFeedback.text}</Alert>}
            {!currentStep.completed && (
              <>
                <div>
                  <Button onClick={handleResendVerification} disabled={resendingVerification}>
                    {resendingVerification ? 'Sending Email...' : 'Send Verification Email'}
                  </Button>
                </div>
                <details style={{ fontSize: 13, color: 'var(--nexvra-text-secondary, #475569)', borderTop: '1px solid var(--nexvra-border, #E2E8F0)', paddingTop: 12 }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Have a verification token? Enter manually</summary>
                  <form onSubmit={handleVerifyEmailToken} style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      required
                      value={verificationToken}
                      onChange={(e) => setVerificationToken(e.target.value)}
                      placeholder="Paste verification token"
                      style={{ ...inputStyle, flex: 1, minWidth: 220 }}
                    />
                    <Button type="submit" disabled={verifyingEmail}>
                      {verifyingEmail ? 'Verifying...' : 'Verify Token'}
                    </Button>
                  </form>
                </details>
              </>
            )}
          </div>
        );

      case 'business':
        return (
          <form onSubmit={handleSaveBusinessProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="nexvra-wizard-form-grid">
              <FormField label="Business / Display Name" required>
                <input type="text" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} style={inputStyle} />
              </FormField>
              <FormField label="Contact Name">
                <input type="text" value={contactName} onChange={(e) => setContactName(e.target.value)} style={inputStyle} />
              </FormField>
              <FormField label="Contact Phone">
                <input type="text" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} style={inputStyle} />
              </FormField>
              <FormField label="Business Category">
                <input type="text" value={businessCategory} onChange={(e) => setBusinessCategory(e.target.value)} placeholder="e.g. Retail, SaaS, Services" style={inputStyle} />
              </FormField>
              <FormField label="Website URL">
                <input type="url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://example.com" style={inputStyle} />
              </FormField>
              <FormField label="Customer Support Email">
                <input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="support@example.com" style={inputStyle} />
              </FormField>
            </div>
            <FormField label="Short Business Description">
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} style={{ ...inputStyle, resize: 'vertical' }} />
            </FormField>
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? 'Saving...' : 'Save Business Profile'}
              </Button>
            </div>
          </form>
        );

      case 'upi':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Alert variant={currentStep.completed ? 'success' : 'info'} title={currentStep.completed ? 'UPI & Bank Account Configured' : 'Action Required'}>
              {currentStep.completed
                ? `Your receiving UPI VPA is configured (${merchantProfile?.upiConfig?.vpa || 'Active'}). You can manage accounts anytime.`
                : 'Configure at least one active bank account and UPI ID (VPA). Customer payments settle directly to this bank account.'}
            </Alert>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button onClick={() => onNavigateTab('bank-accounts')}>Open Bank Accounts</Button>
              <Button variant="secondary" onClick={handleRefresh} disabled={refreshing}>
                {refreshing ? 'Refreshing...' : 'Re-check Readiness'}
              </Button>
            </div>
          </div>
        );

      case 'email-integration':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Alert
              variant={currentStep.completed ? 'success' : health?.gmailError ? 'error' : 'info'}
              title={currentStep.completed ? 'Bank-Alert Email Connected' : `Status: ${health?.gmailStatus || 'NOT_CONNECTED'}`}
            >
              {currentStep.completed
                ? `Gmail bank credit alert ingestion is connected.${health?.gmailLastSyncAt ? ` Last sync: ${new Date(health.gmailLastSyncAt).toLocaleString()}.` : ''}`
                : health?.gmailError || 'Connect your Gmail or Outlook inbox that receives bank credit alert emails. This counts as Evidence Channel 1 (Email).'}
            </Alert>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button onClick={() => onNavigateTab('overview')}>Open Payments &amp; Email Integration</Button>
              <Button variant="secondary" onClick={handleRefresh} disabled={refreshing}>
                {refreshing ? 'Refreshing...' : 'Re-check Status'}
              </Button>
            </div>
          </div>
        );

      case 'android':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Alert
              variant={currentStep.completed ? 'success' : currentStep.blocked ? 'warning' : 'info'}
              title={currentStep.completed ? 'Android Companion Paired' : `Status: ${health?.androidStatus || 'NOT_PAIRED'}`}
            >
              {currentStep.completed
                ? `Android device paired.${health?.androidLastSeenAt ? ` Last seen: ${new Date(health.androidLastSeenAt).toLocaleString()}.` : ''}`
                : 'Install the NexvraPay Android Companion app, pair it with your 8-character code, and grant Notification Listener access. This counts as Evidence Channel 2 (Android).'}
            </Alert>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button onClick={() => onNavigateTab('devices')}>Open Android Devices</Button>
              <Button variant="secondary" onClick={handleRefresh} disabled={refreshing}>
                {refreshing ? 'Refreshing...' : 'Re-check Status'}
              </Button>
            </div>
          </div>
        );

      case 'templates':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Alert variant={currentStep.completed ? 'success' : 'info'} title={currentStep.completed ? 'Evidence Templates Approved' : 'Templates Required'}>
              {currentStep.completed
                ? 'Approved bank alert extraction templates are active for dual-source evidence matching.'
                : 'Configure and ensure approval of regex/parser templates matching your bank credit alert emails and Android notifications.'}
            </Alert>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button onClick={() => onNavigateTab('templates')}>Open Evidence Templates</Button>
              <Button variant="secondary" onClick={handleRefresh} disabled={refreshing}>
                {refreshing ? 'Refreshing...' : 'Re-check Status'}
              </Button>
            </div>
          </div>
        );

      case 'live-verify':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {currentStep.completed ? (
              <Alert variant="success" title="Live Workflow Verified">
                Dual-source verification completed on {new Date(onboardingStatus!.liveWorkflowVerifiedAt!).toLocaleString()}.
              </Alert>
            ) : currentStep.blocked ? (
              <Alert variant="warning" title="Prerequisites Incomplete">
                Complete Steps 1 through 6 before starting your dedicated Live Workflow Verification payment.
              </Alert>
            ) : (
              <>
                <Alert variant="info" title="Dedicated Verification Payment">
                  Create a small live test payment (e.g. ₹1.00) and pay your own UPI ID to prove both Email and Android evidence channels match the same transaction.
                </Alert>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <div style={{ width: 180 }}>
                    <FormField label="Amount (paise)" hint="100 paise = ₹1.00">
                      <input
                        type="number"
                        min={100}
                        max={1000}
                        value={verifyAmountPaise}
                        onChange={(e) => setVerifyAmountPaise(Number(e.target.value))}
                        style={inputStyle}
                      />
                    </FormField>
                  </div>
                  <Button onClick={handleStartLiveVerification} disabled={startingVerification}>
                    {startingVerification ? 'Creating...' : 'Start Verification Payment'}
                  </Button>
                </div>
                {activeVerificationPayment && (
                  <Card padding="14px" style={{ background: 'var(--nexvra-surface-alt, #F8FAFC)' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Active Verification Payment</div>
                    <div style={{ fontSize: 12, color: 'var(--nexvra-text-secondary, #475569)' }}>
                      Order ID: <code>{activeVerificationPayment.orderId || activeVerificationPayment.payment?.orderId || '—'}</code>
                    </div>
                  </Card>
                )}
              </>
            )}
          </div>
        );

      case 'admin-approval':
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Alert
              variant={
                liveStatus === 'ACTIVE'
                  ? 'success'
                  : liveStatus === 'ACTION_REQUIRED' || liveStatus === 'SUSPENDED'
                    ? 'error'
                    : liveStatus === 'VERIFICATION_PENDING'
                      ? 'info'
                      : 'warning'
              }
              title={`Live Activation Status: ${liveStatus}`}
            >
              {liveStatus === 'ACTIVE'
                ? 'Live Mode is active for your merchant account. You can issue Live API keys and accept production payments.'
                : liveStatus === 'ACTION_REQUIRED' || liveStatus === 'SUSPENDED'
                  ? onboardingStatus?.liveActivationRejectionReason || 'Action is required on your activation request. Address any gaps and resubmit.'
                  : liveStatus === 'VERIFICATION_PENDING'
                    ? 'Your verification/activation request is under review. Sandbox Mode remains fully available while you wait.'
                    : onboardingStatus?.liveWorkflowVerifiedAt
                      ? 'All technical prerequisites are complete. Submit your account for final Live Mode activation review.'
                      : 'Complete Live Workflow Verification (Step 7) before requesting Live Mode approval.'}
            </Alert>
            {liveStatus !== 'ACTIVE' && liveStatus !== 'VERIFICATION_PENDING' && (
              <>
                <FormField label="Notes for Reviewer (Optional)">
                  <textarea
                    rows={3}
                    value={activationNotes}
                    onChange={(e) => setActivationNotes(e.target.value)}
                    placeholder="Optional details about your expected use case or website..."
                    style={{ ...inputStyle, resize: 'vertical' }}
                  />
                </FormField>
                <div>
                  <Button
                    onClick={handleRequestLiveActivation}
                    disabled={requestingActivation || !onboardingStatus?.liveWorkflowVerifiedAt}
                  >
                    {requestingActivation ? 'Submitting...' : 'Request Live Mode Activation'}
                  </Button>
                </div>
              </>
            )}
          </div>
        );
    }
  };

  return (
    <div>
      <style>{`
        .nexvra-wizard-layout {
          display: grid;
          grid-template-columns: 280px 1fr;
          gap: 20px;
          align-items: start;
        }
        .nexvra-wizard-mobile-progress { display: none; }
        .nexvra-wizard-form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 900px) {
          .nexvra-wizard-layout { grid-template-columns: 1fr; }
          .nexvra-wizard-rail { display: none; }
          .nexvra-wizard-mobile-progress { display: block; margin-bottom: 14px; }
          .nexvra-wizard-form-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      <PageHeader
        title="Guided Live Mode Onboarding"
        description="Complete these 8 verified steps to activate production payments. Sandbox Mode remains available anytime."
        actions={
          <>
            <Button variant="secondary" onClick={onSwitchToSandbox}>
              Use Sandbox Mode
            </Button>
            <Button variant="secondary" onClick={handleRefresh} disabled={refreshing}>
              {refreshing ? 'Refreshing...' : 'Refresh Status'}
            </Button>
          </>
        }
      />

      {/* Overall progress bar */}
      <Card padding="14px 18px" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8, fontSize: 13 }}>
          <strong style={{ color: 'var(--nexvra-text, #0F172A)' }}>
            Live Readiness: {completedCount} of {steps.length} requirements complete
          </strong>
          <span style={{ fontWeight: 700, color: completedCount === steps.length ? '#16A34A' : 'var(--nexvra-accent, #2563EB)' }}>
            {progressPct}%
          </span>
        </div>
        <div style={{ height: 8, borderRadius: 999, background: 'var(--nexvra-border, #E2E8F0)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${progressPct}%`, background: completedCount === steps.length ? '#16A34A' : '#2563EB', borderRadius: 999, transition: 'width 0.25s ease' }} />
        </div>
      </Card>

      {/* Mobile compact progress selector */}
      <div className="nexvra-wizard-mobile-progress">
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6 }}>
          {steps.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveStepId(s.id)}
              style={{
                flexShrink: 0,
                padding: '6px 10px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                border: `1px solid ${s.id === activeStepId ? '#2563EB' : s.completed ? '#16A34A' : 'var(--nexvra-border, #E2E8F0)'}`,
                background: s.id === activeStepId ? 'var(--nexvra-info-bg)' : s.completed ? 'var(--nexvra-success-bg)' : 'var(--nexvra-surface)',
                color: s.id === activeStepId ? 'var(--nexvra-info-text)' : s.completed ? 'var(--nexvra-success-text)' : 'var(--nexvra-text-secondary)'
              }}
            >
              {s.completed ? '✓ ' : `${s.number}. `}{s.shortTitle}
            </button>
          ))}
        </div>
      </div>

      <div className="nexvra-wizard-layout">
        {/* Desktop left rail */}
        <div className="nexvra-wizard-rail" style={{ position: 'sticky', top: 82 }}>
          <Card padding="10px">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {steps.map((s) => {
                const isActive = s.id === activeStepId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveStepId(s.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      width: '100%',
                      padding: '10px 10px',
                      borderRadius: 8,
                      border: `1px solid ${isActive ? '#2563EB' : 'transparent'}`,
                      background: isActive ? 'var(--nexvra-info-bg)' : 'transparent',
                      color: 'var(--nexvra-text)',
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        fontWeight: 700,
                        background: s.completed ? '#16A34A' : isActive ? '#2563EB' : s.blocked ? '#D97706' : 'var(--nexvra-border)',
                        color: s.completed || isActive || s.blocked ? '#FFFFFF' : 'var(--nexvra-text-secondary)'
                      }}
                    >
                      {s.completed ? '✓' : s.number}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: isActive ? 700 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.title}
                      </div>
                      <div style={{ fontSize: 11, color: s.completed ? '#16A34A' : s.blocked ? '#D97706' : 'var(--nexvra-text-muted)' }}>
                        {s.completed ? 'Completed' : s.blocked ? 'Blocked / Action Needed' : 'Pending'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Active single step card */}
        <Card padding="24px">
          <SectionHeader
            title={`Step ${currentStep.number} of ${steps.length}: ${currentStep.title}`}
            description={currentStep.description}
          />
          <div style={{ marginTop: 12 }}>{renderStepContent()}</div>

          {/* Step navigation footer */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              marginTop: 24,
              paddingTop: 16,
              borderTop: '1px solid var(--nexvra-border, #E2E8F0)'
            }}
          >
            <Button
              variant="secondary"
              disabled={currentIdx === 0}
              onClick={() => setActiveStepId(steps[Math.max(0, currentIdx - 1)]!.id)}
            >
              ← Back
            </Button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button
                variant="ghost"
                onClick={() => {
                  onNotify('success', 'Your onboarding progress pointer is saved. Come back anytime.');
                  onNavigateTab('overview');
                }}
              >
                Save &amp; Continue Later
              </Button>
              {currentIdx < steps.length - 1 && (
                <Button onClick={() => setActiveStepId(steps[Math.min(steps.length - 1, currentIdx + 1)]!.id)}>
                  Continue →
                </Button>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
