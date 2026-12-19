import React, { useState } from 'react';

export interface SandboxScenarioSpec {
  id: string;
  label: string;
  initialState: string;
  expectedState: string;
  channels: string;
  description: string;
  webhookEvent: string;
}

export const SANDBOX_SCENARIOS: SandboxScenarioSpec[] = [
  {
    id: 'DUAL_SOURCE_SUCCESS',
    label: 'Dual-Source Success',
    initialState: 'PENDING',
    expectedState: 'SUCCESS',
    channels: 'EMAIL + ANDROID',
    description: 'Simulates matching bank credit email and Android notification with identical amount and UTR.',
    webhookEvent: 'payment.succeeded'
  },
  {
    id: 'EMAIL_ONLY',
    label: 'Email Only (Partial)',
    initialState: 'PENDING',
    expectedState: 'PARTIAL_SUCCESS',
    channels: 'EMAIL',
    description: 'Simulates only the email credit alert arriving. Never promotes to SUCCESS on timeout.',
    webhookEvent: 'payment.partial'
  },
  {
    id: 'ANDROID_ONLY',
    label: 'Android Only (Partial)',
    initialState: 'PENDING',
    expectedState: 'PARTIAL_SUCCESS',
    channels: 'ANDROID',
    description: 'Simulates only the Android companion push notification arriving.',
    webhookEvent: 'payment.partial'
  },
  {
    id: 'CONFLICTING_EVIDENCE',
    label: 'Conflicting Evidence',
    initialState: 'PENDING',
    expectedState: 'REVIEW_REQUIRED',
    channels: 'EMAIL + ANDROID',
    description: 'Simulates contradictory evidence between the two channels.',
    webhookEvent: 'payment.review_required'
  },
  {
    id: 'INCORRECT_AMOUNT',
    label: 'Incorrect Amount',
    initialState: 'PENDING',
    expectedState: 'REVIEW_REQUIRED',
    channels: 'EMAIL',
    description: 'Simulates received credit amount differing from requested amountPaise.',
    webhookEvent: 'payment.review_required'
  },
  {
    id: 'INCORRECT_UTR',
    label: 'Incorrect / Mismatched UTR',
    initialState: 'PARTIAL_SUCCESS or PENDING',
    expectedState: 'REVIEW_REQUIRED',
    channels: 'ANDROID',
    description: 'Simulates mismatched UTR reference against previously matched channel.',
    webhookEvent: 'payment.review_required'
  },
  {
    id: 'DUPLICATE_EVIDENCE',
    label: 'Duplicate Evidence',
    initialState: 'Any',
    expectedState: 'Unchanged (Deduplicated)',
    channels: 'EMAIL',
    description: 'Simulates identical payload/message ID arriving twice; safely marked DUPLICATE.',
    webhookEvent: 'None'
  },
  {
    id: 'DUPLICATE_UTR',
    label: 'Duplicate UTR',
    initialState: 'PENDING',
    expectedState: 'REVIEW_REQUIRED',
    channels: 'EMAIL',
    description: 'Simulates reusing a UTR already matched to another payment request.',
    webhookEvent: 'payment.review_required'
  },
  {
    id: 'DELAYED_EVIDENCE',
    label: 'Delayed Evidence',
    initialState: 'PARTIAL_SUCCESS',
    expectedState: 'SUCCESS (within window)',
    channels: 'ANDROID',
    description: 'Simulates second channel arriving after a delay within the matching window.',
    webhookEvent: 'payment.succeeded'
  },
  {
    id: 'EXPIRE_PAYMENT',
    label: 'Expire Payment',
    initialState: 'PENDING',
    expectedState: 'EXPIRED',
    channels: 'None',
    description: 'Advances payment past expiry window without evidence.',
    webhookEvent: 'payment.expired'
  },
  {
    id: 'LATE_EVIDENCE_AFTER_EXPIRY',
    label: 'Late Evidence After Expiry',
    initialState: 'EXPIRED',
    expectedState: 'RECONCILIATION_REQUIRED',
    channels: 'EMAIL',
    description: 'Simulates credit evidence arriving after payment window expiry.',
    webhookEvent: 'payment.reconciliation_required'
  }
];

interface MockSandboxPlaygroundProps {
  dark: boolean;
}

export const MockSandboxPlayground: React.FC<MockSandboxPlaygroundProps> = ({ dark }) => {
  const [selectedId, setSelectedId] = useState<string>('DUAL_SOURCE_SUCCESS');
  const [amountPaise, setAmountPaise] = useState<number>(49900);
  const [orderId, setOrderId] = useState<string>('ORDER_1001');

  const scenario = SANDBOX_SCENARIOS.find((s) => s.id === selectedId) || SANDBOX_SCENARIOS[0]!;

  const cardBg = dark ? '#1E293B' : '#FFFFFF';
  const border = dark ? '#334155' : '#E2E8F0';
  const text = dark ? '#F1F5F9' : '#0F172A';
  const muted = dark ? '#94A3B8' : '#64748B';

  const requestJson = JSON.stringify(
    {
      paymentId: 'pay_sbx_mock_01',
      scenario: scenario.id
    },
    null,
    2
  );

  const responseJson = JSON.stringify(
    {
      success: true,
      data: {
        paymentId: 'pay_sbx_mock_01',
        orderId,
        amountPaise,
        checkoutReference: 'chk_sbx_demo_9f81a7',
        scenario: scenario.id,
        environment: 'SANDBOX',
        previousStatus: scenario.initialState,
        currentStatus: scenario.expectedState,
        note: 'Illustrative mock response — no network request made and no API secrets required.'
      }
    },
    null,
    2
  );

  return (
    <div style={{ background: cardBg, border: `1px solid ${border}`, borderRadius: '10px', padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', color: text }}>Interactive Mock Sandbox Playground</h3>
          <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: muted }}>
            Illustrative browser-only simulator. Never asks for or stores API secrets and never touches Production.
          </p>
        </div>
        <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: '#FEF3C7', color: '#92400E' }}>
          MOCK ONLY • NO SECRETS
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '14px' }}>
        <label style={{ fontSize: '12px', color: muted, display: 'flex', flexDirection: 'column', gap: '4px' }}>
          Scenario
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            style={{ padding: '8px', borderRadius: '6px', border: `1px solid ${border}`, background: dark ? '#0F172A' : '#F8FAFC', color: text, fontSize: '13px' }}
          >
            {SANDBOX_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id}
              </option>
            ))}
          </select>
        </label>
        <label style={{ fontSize: '12px', color: muted, display: 'flex', flexDirection: 'column', gap: '4px' }}>
          Amount (paise)
          <input
            type="number"
            min={100}
            value={amountPaise}
            onChange={(e) => setAmountPaise(Math.max(100, Number(e.target.value) || 100))}
            style={{ padding: '8px', borderRadius: '6px', border: `1px solid ${border}`, background: dark ? '#0F172A' : '#F8FAFC', color: text, fontSize: '13px' }}
          />
        </label>
        <label style={{ fontSize: '12px', color: muted, display: 'flex', flexDirection: 'column', gap: '4px' }}>
          Order ID
          <input
            type="text"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            style={{ padding: '8px', borderRadius: '6px', border: `1px solid ${border}`, background: dark ? '#0F172A' : '#F8FAFC', color: text, fontSize: '13px' }}
          />
        </label>
      </div>

      <div style={{ padding: '12px', borderRadius: '8px', background: dark ? '#0F172A' : '#F8FAFC', border: `1px solid ${border}`, fontSize: '12px', color: text, marginBottom: '14px' }}>
        <strong>{scenario.label}:</strong> {scenario.description}
        <div style={{ marginTop: '6px', color: muted }}>
          Channels: <code>{scenario.channels}</code> • Webhook: <code>{scenario.webhookEvent}</code>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: muted, marginBottom: '6px' }}>POST /api/v1/sandbox/simulate</div>
          <pre style={{ margin: 0, padding: '12px', background: '#0F172A', color: '#E2E8F0', borderRadius: '8px', fontSize: '12px', overflowX: 'auto' }}>
            {requestJson}
          </pre>
        </div>
        <div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: muted, marginBottom: '6px' }}>Illustrative Response</div>
          <pre style={{ margin: 0, padding: '12px', background: '#0F172A', color: '#86EFAC', borderRadius: '8px', fontSize: '12px', overflowX: 'auto' }}>
            {responseJson}
          </pre>
        </div>
      </div>
    </div>
  );
};
