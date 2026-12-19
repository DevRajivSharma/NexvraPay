import React, { useState, useEffect } from 'react';
import { MerchantOnboardingStatusDto } from '@nexvrapay/api-contracts';
import { NonCustodialDisclosureBanner } from '@nexvrapay/ui';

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
  const [subSection, setSubSection] = useState<'checklist' | 'profile' | 'sandbox-sdk' | 'verification' | 'live-activation'>('checklist');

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

  // Live workflow verification state
  const [verifyAmountPaise, setVerifyAmountPaise] = useState(100);
  const [startingVerification, setStartingVerification] = useState(false);
  const [activeVerificationPayment, setActiveVerificationPayment] = useState<any | null>(null);

  // Live activation request state
  const [activationNotes, setActivationNotes] = useState('');
  const [requestingActivation, setRequestingActivation] = useState(false);

  // SDK Quickstart tab
  const [sdkLang, setSdkLang] = useState<'node' | 'express' | 'nextjs'>('node');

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
    try {
      const res = await fetch(`${apiBase}/api/v1/auth/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: merchantEmail })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Unable to prepare verification token');
      }
      if (json.data?.devToken) {
        setVerificationToken(json.data.devToken);
        onNotify('success', 'Development verification token generated and pre-filled.');
      } else {
        onNotify('success', json.data?.message || 'Verification request recorded.');
      }
    } catch (err: any) {
      onNotify('error', err.message || 'Resend failed');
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
        throw new Error(json?.error?.message || 'Unable to start live workflow verification');
      }
      setActiveVerificationPayment(json.data);
      onNotify('success', 'Live workflow verification payment created. Complete the transfer with your own UPI app and wait for both Email + Android evidence.');
    } catch (err: any) {
      onNotify('error', err.message || 'Failed to initiate live verification');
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
        throw new Error(json?.error?.message || 'Live activation request failed');
      }
      await onRefreshStatus();
      onNotify('success', 'Live Mode activation request submitted.');
    } catch (err: any) {
      onNotify('error', err.message || 'Unable to request live activation');
    } finally {
      setRequestingActivation(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('success', `${label} copied to clipboard.`);
    } catch {
      onNotify('error', `Could not copy ${label}.`);
    }
  };

  const statusBadgeColor = (status: string) => {
    switch (status) {
      case 'COMPLETED':
      case 'ACTIVE':
      case 'HEALTHY':
      case 'ONLINE':
        return { bg: '#DEF7EC', fg: '#03543F' };
      case 'UNDER_REVIEW':
      case 'VERIFICATION_PENDING':
      case 'INITIAL_SYNC_PENDING':
        return { bg: '#E0E7FF', fg: '#3730A3' };
      case 'ACTION_REQUIRED':
      case 'BLOCKED':
      case 'SUSPENDED':
      case 'ERROR':
      case 'REVOKED':
      case 'PERMISSION_MISSING':
        return { bg: '#FDE8E8', fg: '#9B1C1C' };
      default:
        return { bg: '#FEF3C7', fg: '#92400E' };
    }
  };

  const nodeSnippet = `import NexvraPay from "nexvrapay";

const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY!, // rgs_test_...
  apiSecret: process.env.NEXVRAPAY_API_SECRET!
});

const created = await nexvra.payments.create({
  amountPaise: 49900,
  orderId: "ORDER_1001",
  idempotencyKey: "order_1001_attempt_1"
});

// Simulate dual-source evidence in Sandbox Mode
const sim = await nexvra.sandbox.simulate({
  paymentId: created.payment.id,
  scenario: "DUAL_SOURCE_SUCCESS"
});
console.log(sim.currentStatus); // "SUCCESS"`;

  const expressSnippet = `import express from "express";
import NexvraPay from "nexvrapay";

const app = express();
const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY!,
  apiSecret: process.env.NEXVRAPAY_API_SECRET!
});

app.post("/webhooks/nexvrapay", express.raw({ type: "application/json" }), (req, res) => {
  const sig = (req.headers["x-nexvrapay-signature"] || req.headers["x-rgs-signature"]) as string;
  const event = NexvraPay.constructWebhookEvent(
    req.body.toString("utf8"),
    sig,
    process.env.NEXVRAPAY_WEBHOOK_SECRET!
  );
  if (event.event === "payment.succeeded") {
    // Fulfill order idempotently
  }
  res.json({ received: true });
});`;

  const nextSnippet = `import { NextResponse } from "next/server";
import NexvraPay from "nexvrapay";

const nexvra = new NexvraPay({
  apiKey: process.env.NEXVRAPAY_API_KEY!,
  apiSecret: process.env.NEXVRAPAY_API_SECRET!
});

export async function POST() {
  const res = await nexvra.payments.create({
    amountPaise: 25000,
    orderId: \`ORD_\${Date.now()}\`
  });
  return NextResponse.json({ checkoutUrl: res.checkoutUrl });
}`;

  const activeSnippet = sdkLang === 'node' ? nodeSnippet : sdkLang === 'express' ? expressSnippet : nextSnippet;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Welcome & Non-Custodial Architecture Summary */}
      <div style={{ background: 'linear-gradient(135deg, #EFF6FF 0%, #F8FAFC 100%)', border: '1px solid #BFDBFE', borderRadius: '10px', padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
          <div style={{ maxWidth: '720px' }}>
            <h2 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: 700, color: '#1E3A8A' }}>
              Merchant Onboarding & Live Activation Hub
            </h2>
            <p style={{ margin: '0 0 10px 0', fontSize: '13px', color: '#1E40AF', lineHeight: 1.55 }}>
              NexvraPay is a non-custodial UPI payment initiation and dual-source evidence matching platform. Customer funds settle directly into your configured UPI bank account. Test Mode is available immediately without bank details; Live Mode requires verified email, UPI + Bank configuration, Gmail + Android Companion health, approved templates, and live workflow verification.
            </p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '12px' }}>
              <span style={{ padding: '4px 10px', borderRadius: '999px', background: '#FEF3C7', color: '#92400E', fontWeight: 700 }}>
                Sandbox: {onboardingStatus?.sandboxAccess?.enabled !== false ? 'READY IMMEDIATELY' : 'RESTRICTED'}
              </span>
              <span style={{
                padding: '4px 10px',
                borderRadius: '999px',
                background: statusBadgeColor(onboardingStatus?.liveActivationStatus || 'NOT_READY').bg,
                color: statusBadgeColor(onboardingStatus?.liveActivationStatus || 'NOT_READY').fg,
                fontWeight: 700
              }}>
                Live Mode: {onboardingStatus?.liveActivationStatus || 'NOT_READY'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              onClick={onSwitchToSandbox}
              style={{ padding: '9px 14px', background: '#F59E0B', color: '#FFF', border: 'none', borderRadius: '6px', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
            >
              Open Sandbox Test Mode
            </button>
            <button
              onClick={() => onRefreshStatus()}
              style={{ padding: '9px 14px', background: '#FFFFFF', color: '#1E40AF', border: '1px solid #93C5FD', borderRadius: '6px', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
            >
              Refresh Readiness
            </button>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {[
          { id: 'checklist', label: '1. Readiness & Health' },
          { id: 'sandbox-sdk', label: '2. Sandbox & SDK Quickstart' },
          { id: 'profile', label: '3. Account & Business Profile' },
          { id: 'verification', label: '4. Live Workflow Verification' },
          { id: 'live-activation', label: '5. Live Mode Activation' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSubSection(tab.id as any)}
            style={{
              padding: '8px 14px',
              borderRadius: '6px',
              border: subSection === tab.id ? '1px solid #2563EB' : '1px solid #E5E7EB',
              background: subSection === tab.id ? '#EFF6FF' : '#FFFFFF',
              color: subSection === tab.id ? '#1D4ED8' : '#374151',
              fontWeight: 600,
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. Readiness & Integration Health */}
      {subSection === 'checklist' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px' }}>
            <h3 style={{ margin: '0 0 12px 0', fontSize: '15px', fontWeight: 700 }}>Server-Verified Onboarding Checklist</h3>
            <p style={{ margin: '0 0 14px 0', fontSize: '12px', color: '#6B7280' }}>
              {onboardingStatus?.recommendedNextAction || 'Complete the requirements below to qualify for Live Mode.'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {(onboardingStatus?.requirements || []).map((req) => {
                const colors = statusBadgeColor(req.status);
                return (
                  <div key={req.key} style={{ padding: '12px', border: '1px solid #F3F4F6', borderRadius: '8px', background: '#F9FAFB' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontWeight: 600, fontSize: '13px', color: '#111827' }}>{req.label}</span>
                      <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: colors.bg, color: colors.fg }}>
                        {req.status}
                      </span>
                    </div>
                    <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#4B5563' }}>{req.explanation}</p>
                    {req.actionTab && req.status !== 'COMPLETED' && (
                      <button
                        onClick={() => {
                          if (req.actionTab === 'onboarding') {
                            setSubSection(req.key === 'live_workflow_verification' ? 'verification' : req.key === 'platform_and_admin_approval' ? 'live-activation' : 'profile');
                          } else {
                            onNavigateTab(req.actionTab);
                          }
                        }}
                        style={{ marginTop: '8px', padding: '4px 10px', fontSize: '12px', fontWeight: 600, background: '#FFFFFF', border: '1px solid #D1D5DB', borderRadius: '5px', cursor: 'pointer', color: '#2563EB' }}
                      >
                        {req.actionLabel || 'Open'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px' }}>
            <h3 style={{ margin: '0 0 12px 0', fontSize: '15px', fontWeight: 700 }}>Live Integration Health</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px' }}>
              <div style={{ padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>Gmail Evidence Channel</strong>
                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: statusBadgeColor(onboardingStatus?.integrationHealth?.gmailStatus || 'NOT_CONNECTED').bg, color: statusBadgeColor(onboardingStatus?.integrationHealth?.gmailStatus || 'NOT_CONNECTED').fg }}>
                    {onboardingStatus?.integrationHealth?.gmailStatus || 'NOT_CONNECTED'}
                  </span>
                </div>
                <div style={{ marginTop: '6px', fontSize: '12px', color: '#6B7280' }}>
                  Last sync: {onboardingStatus?.integrationHealth?.gmailLastSyncAt ? new Date(onboardingStatus.integrationHealth.gmailLastSyncAt).toLocaleString() : 'Never'}
                </div>
                {onboardingStatus?.integrationHealth?.gmailError && (
                  <div style={{ marginTop: '4px', fontSize: '12px', color: '#991B1B' }}>
                    Error: {onboardingStatus.integrationHealth.gmailError}
                  </div>
                )}
              </div>

              <div style={{ padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>Android Companion Channel</strong>
                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: statusBadgeColor(onboardingStatus?.integrationHealth?.androidStatus || 'NOT_PAIRED').bg, color: statusBadgeColor(onboardingStatus?.integrationHealth?.androidStatus || 'NOT_PAIRED').fg }}>
                    {onboardingStatus?.integrationHealth?.androidStatus || 'NOT_PAIRED'}
                  </span>
                </div>
                <div style={{ marginTop: '6px', fontSize: '12px', color: '#6B7280' }}>
                  Notification Access: {onboardingStatus?.integrationHealth?.androidNotificationAccess ? 'Enabled' : 'Missing / Unconfirmed'} • Last seen: {onboardingStatus?.integrationHealth?.androidLastSeenAt ? new Date(onboardingStatus.integrationHealth.androidLastSeenAt).toLocaleString() : 'Never'}
                </div>
              </div>

              <div style={{ padding: '12px', border: '1px solid #E5E7EB', borderRadius: '8px' }}>
                <strong>Quick Links</strong>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                  <button onClick={() => onNavigateTab('bank-accounts')} style={{ padding: '6px 10px', fontSize: '12px', borderRadius: '5px', border: '1px solid #D1D5DB', background: '#F9FAFB', cursor: 'pointer' }}>Bank Accounts</button>
                  <button onClick={() => onNavigateTab('devices')} style={{ padding: '6px 10px', fontSize: '12px', borderRadius: '5px', border: '1px solid #D1D5DB', background: '#F9FAFB', cursor: 'pointer' }}>Android Devices</button>
                  <button onClick={() => onNavigateTab('templates')} style={{ padding: '6px 10px', fontSize: '12px', borderRadius: '5px', border: '1px solid #D1D5DB', background: '#F9FAFB', cursor: 'pointer' }}>Evidence Templates</button>
                  <button onClick={() => onNavigateTab('api-keys')} style={{ padding: '6px 10px', fontSize: '12px', borderRadius: '5px', border: '1px solid #D1D5DB', background: '#F9FAFB', cursor: 'pointer' }}>API Keys</button>
                  <button onClick={() => onNavigateTab('webhooks')} style={{ padding: '6px 10px', fontSize: '12px', borderRadius: '5px', border: '1px solid #D1D5DB', background: '#F9FAFB', cursor: 'pointer' }}>Webhooks</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Sandbox & SDK Quickstart */}
      {subSection === 'sandbox-sdk' && (
        <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>Sandbox Mode & Node.js SDK Quickstart</h3>
              <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#6B7280' }}>
                <code>nexvrapay@0.1.0-beta.1</code> is prepared as a standalone pre-release package (not yet published to the public npm registry). Use a local tarball during development; never expose API secrets in browser/React/mobile code.
              </p>
            </div>
            <button
              onClick={() => onNavigateTab('api-keys')}
              style={{ padding: '8px 12px', background: '#2563EB', color: '#FFF', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
            >
              Generate Sandbox API Key
            </button>
          </div>

          <div style={{ padding: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', marginBottom: '14px', fontSize: '12px' }}>
            <div><strong>Local Pre-Release Installation:</strong> <code>npm install ./nexvrapay-0.1.0-beta.1.tgz</code></div>
            <div style={{ marginTop: '4px', color: '#64748B' }}><strong>Future Public npm Command (post-release):</strong> <code>npm install nexvrapay</code></div>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
            {(['node', 'express', 'nextjs'] as const).map((lang) => (
              <button
                key={lang}
                onClick={() => setSdkLang(lang)}
                style={{
                  padding: '6px 12px',
                  fontSize: '12px',
                  fontWeight: 600,
                  borderRadius: '6px',
                  border: sdkLang === lang ? '1px solid #2563EB' : '1px solid #D1D5DB',
                  background: sdkLang === lang ? '#EFF6FF' : '#FFF',
                  color: sdkLang === lang ? '#1D4ED8' : '#374151',
                  cursor: 'pointer'
                }}
              >
                {lang === 'node' ? 'Node.js' : lang === 'express' ? 'Express.js Webhook' : 'Next.js Route'}
              </button>
            ))}
            <button
              onClick={() => copyText(activeSnippet, 'SDK snippet')}
              style={{ marginLeft: 'auto', padding: '6px 12px', fontSize: '12px', fontWeight: 600, borderRadius: '6px', border: '1px solid #D1D5DB', background: '#F9FAFB', cursor: 'pointer' }}
            >
              Copy Snippet
            </button>
          </div>

          <pre style={{ margin: 0, padding: '14px', background: '#0F172A', color: '#E2E8F0', borderRadius: '8px', overflowX: 'auto', fontSize: '12px', lineHeight: 1.5 }}>
            {activeSnippet}
          </pre>
        </div>
      )}

      {/* 3. Account Email Verification & Business Profile */}
      {subSection === 'profile' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
          <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px' }}>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '15px', fontWeight: 700 }}>Account Email Verification</h3>
            <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#6B7280' }}>
              Status: <strong>{onboardingStatus?.emailVerified ? 'Verified' : 'Unverified'}</strong> ({merchantEmail})
            </p>
            {!onboardingStatus?.emailVerified && (
              <form onSubmit={handleVerifyEmailToken} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <input
                  type="text"
                  value={verificationToken}
                  onChange={(e) => setVerificationToken(e.target.value)}
                  placeholder="Paste email verification token"
                  required
                  style={{ padding: '9px 12px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }}
                />
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="submit"
                    disabled={verifyingEmail}
                    style={{ padding: '8px 14px', background: '#2563EB', color: '#FFF', border: 'none', borderRadius: '6px', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
                  >
                    {verifyingEmail ? 'Verifying...' : 'Verify Token'}
                  </button>
                  <button
                    type="button"
                    disabled={resendingVerification}
                    onClick={handleResendVerification}
                    style={{ padding: '8px 14px', background: '#F3F4F6', color: '#111827', border: '1px solid #D1D5DB', borderRadius: '6px', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}
                  >
                    {resendingVerification ? 'Preparing...' : 'Request Token'}
                  </button>
                </div>
              </form>
            )}
          </div>

          <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px' }}>
            <h3 style={{ margin: '0 0 6px 0', fontSize: '15px', fontWeight: 700 }}>Self-Declared Business Profile</h3>
            <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#6B7280' }}>
              Displayed to customers on checkout. This is self-declared business contact information, not regulatory KYC verification.
            </p>
            <form onSubmit={handleSaveBusinessProfile} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business Display Name *" required style={{ padding: '8px 10px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }} />
              <input value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Merchant Contact Name *" required style={{ padding: '8px 10px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }} />
              <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="Contact Phone (e.g. +919876543210)" style={{ padding: '8px 10px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }} />
              <input value={businessCategory} onChange={(e) => setBusinessCategory(e.target.value)} placeholder="Business Category (e.g. SaaS, E-Commerce)" style={{ padding: '8px 10px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }} />
              <input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="Website URL (https://...)" style={{ padding: '8px 10px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }} />
              <input value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} placeholder="Customer Support Email" style={{ padding: '8px 10px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }} />
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short business description" rows={2} style={{ padding: '8px 10px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px' }} />
              <button
                type="submit"
                disabled={savingProfile}
                style={{ padding: '9px 14px', background: '#2563EB', color: '#FFF', border: 'none', borderRadius: '6px', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
              >
                {savingProfile ? 'Saving...' : 'Save Business Profile'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 4. Guided Live Workflow Verification */}
      {subSection === 'verification' && (
        <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 700 }}>Merchant-Authorized Live Workflow Verification</h3>
          <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: '#4B5563', lineHeight: 1.5 }}>
            Confirm that your configured UPI ID, Gmail alert sync, Android Companion notification listener, and approved templates work together end-to-end. Sandbox simulations never satisfy this check. Status <code>SUCCESS</code> reflects dual-source notification matching, not direct bank API settlement confirmation.
          </p>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '16px' }}>
            <label style={{ fontSize: '13px', fontWeight: 600 }}>
              Verification Amount (INR):
              <input
                type="number"
                min={1}
                max={500}
                value={verifyAmountPaise / 100}
                onChange={(e) => setVerifyAmountPaise(Math.max(100, Math.round(Number(e.target.value || 1) * 100)))}
                style={{ marginLeft: '8px', width: '90px', padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: '6px' }}
              />
            </label>
            <button
              onClick={handleStartLiveVerification}
              disabled={startingVerification}
              style={{ padding: '9px 16px', background: '#2563EB', color: '#FFF', border: 'none', borderRadius: '6px', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
            >
              {startingVerification ? 'Creating Verification QR...' : 'Initiate Live Verification Payment'}
            </button>
          </div>

          {activeVerificationPayment?.payment && (
            <div style={{ padding: '16px', background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: '8px', display: 'flex', gap: '20px', flexWrap: 'wrap', alignItems: 'center' }}>
              {activeVerificationPayment.qrCodeUrl && (
                <img src={activeVerificationPayment.qrCodeUrl} alt="Live verification UPI QR" style={{ width: '160px', height: '160px', borderRadius: '8px', border: '1px solid #E5E7EB', background: '#FFF' }} />
              )}
              <div style={{ fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div><strong>Order ID:</strong> <code>{activeVerificationPayment.payment.orderId}</code></div>
                <div><strong>Destination UPI ID:</strong> <code>{activeVerificationPayment.payment.merchantVpa}</code></div>
                <div><strong>Amount:</strong> INR {(activeVerificationPayment.payment.amountPaise / 100).toFixed(2)}</div>
                <div><strong>Current Status:</strong> {activeVerificationPayment.payment.status}</div>
                <div style={{ fontSize: '12px', color: '#6B7280' }}>
                  Scan with any UPI app to transfer to your own bank account, then refresh readiness once both Email and Android notifications arrive.
                </div>
              </div>
            </div>
          )}

          {onboardingStatus?.liveWorkflowVerifiedAt && (
            <div style={{ marginTop: '12px', padding: '10px 14px', background: '#DEF7EC', color: '#03543F', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}>
              Live workflow verified at {new Date(onboardingStatus.liveWorkflowVerifiedAt).toLocaleString()}.
            </div>
          )}
        </div>
      )}

      {/* 5. Live Mode Activation */}
      {subSection === 'live-activation' && (
        <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px' }}>
          <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 700 }}>Live Mode Activation</h3>
          <p style={{ margin: '0 0 12px 0', fontSize: '13px', color: '#4B5563' }}>
            Current Live Activation Status: <strong>{onboardingStatus?.liveActivationStatus || 'NOT_READY'}</strong>
          </p>
          {onboardingStatus?.liveActivationRejectionReason && (
            <div style={{ padding: '10px 12px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '6px', color: '#991B1B', fontSize: '13px', marginBottom: '12px' }}>
              Review Feedback: {onboardingStatus.liveActivationRejectionReason}
            </div>
          )}
          <textarea
            value={activationNotes}
            onChange={(e) => setActivationNotes(e.target.value)}
            placeholder="Optional notes for administrator review (e.g. expected monthly UPI volume or store URL)"
            rows={3}
            style={{ width: '100%', boxSizing: 'border-box', padding: '10px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '13px', marginBottom: '12px' }}
          />
          <button
            onClick={handleRequestLiveActivation}
            disabled={!onboardingStatus?.liveActivationEligible || requestingActivation || onboardingStatus?.liveActivationStatus === 'ACTIVE'}
            style={{
              padding: '10px 18px',
              background: onboardingStatus?.liveActivationEligible && onboardingStatus?.liveActivationStatus !== 'ACTIVE' ? '#059669' : '#9CA3AF',
              color: '#FFF',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 700,
              fontSize: '13px',
              cursor: onboardingStatus?.liveActivationEligible && onboardingStatus?.liveActivationStatus !== 'ACTIVE' ? 'pointer' : 'not-allowed'
            }}
          >
            {onboardingStatus?.liveActivationStatus === 'ACTIVE'
              ? 'Live Mode Active'
              : onboardingStatus?.liveActivationStatus === 'VERIFICATION_PENDING'
                ? 'Under Administrator Review'
                : requestingActivation
                  ? 'Submitting...'
                  : onboardingStatus?.requireAdminApprovalForLive
                    ? 'Request Live Mode Activation'
                    : 'Activate Live Mode'}
          </button>
          {!onboardingStatus?.liveActivationEligible && (
            <p style={{ margin: '10px 0 0 0', fontSize: '12px', color: '#6B7280' }}>
              {onboardingStatus?.recommendedNextAction}
            </p>
          )}
        </div>
      )}

      <NonCustodialDisclosureBanner />
    </div>
  );
};
