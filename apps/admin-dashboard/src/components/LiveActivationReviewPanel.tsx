import React, { useState, useEffect, useCallback } from 'react';

interface OnboardingSummaryItem {
  merchantId: string;
  name: string;
  email: string;
  accountStatus: string;
  createdAt: string;
  emailVerified: boolean;
  readinessStatus: string;
  liveActivationStatus: string;
  liveActivationEligible: boolean;
  missingCapabilities: string[];
  integrationHealth?: {
    gmailStatus: string;
    gmailLastSyncAt?: string | null;
    androidStatus: string;
    androidLastSeenAt?: string | null;
    androidNotificationAccess?: boolean;
  };
  liveWorkflowVerifiedAt?: string | null;
  liveActivationRequestedAt?: string | null;
  liveActivationReviewedAt?: string | null;
  liveActivationRejectionReason?: string | null;
}

interface LiveActivationReviewPanelProps {
  apiFetch: (path: string, options?: RequestInit) => Promise<any>;
  onToast: (message: string) => void;
}

export const LiveActivationReviewPanel: React.FC<LiveActivationReviewPanelProps> = ({ apiFetch, onToast }) => {
  const [items, setItems] = useState<OnboardingSummaryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actioningId, setActioningId] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/onboarding-requests');
      setItems(res.data?.items || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load onboarding requests');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleDecision = async (
    item: OnboardingSummaryItem,
    decision: 'APPROVE' | 'REJECT' | 'SUSPEND_LIVE' | 'RESTORE_LIVE'
  ) => {
    let reason: string | undefined;
    if (decision === 'REJECT' || decision === 'SUSPEND_LIVE') {
      const prompted = window.prompt(
        `Enter reason for ${decision === 'REJECT' ? 'rejecting' : 'suspending live access for'} ${item.name}:`
      );
      if (!prompted || prompted.trim().length < 3) {
        return;
      }
      reason = prompted.trim();
    }

    setActioningId(item.merchantId);
    try {
      await apiFetch(`/api/v1/admin/merchants/${item.merchantId}/live-activation`, {
        method: 'POST',
        body: JSON.stringify({ decision, ...(reason ? { reason } : {}) })
      });
      onToast(`Live activation decision (${decision}) recorded for ${item.name}.`);
      await loadRequests();
    } catch (err: any) {
      window.alert(`Action failed: ${err.message}`);
    } finally {
      setActioningId(null);
    }
  };

  const statusBadge = (status: string) => {
    let bg = '#FEF3C7';
    let fg = '#92400E';
    if (status === 'ACTIVE' || status === 'COMPLETED' || status === 'HEALTHY' || status === 'ONLINE') {
      bg = '#DEF7EC';
      fg = '#03543F';
    } else if (status === 'VERIFICATION_PENDING') {
      bg = '#E0E7FF';
      fg = '#3730A3';
    } else if (status === 'SUSPENDED' || status === 'ACTION_REQUIRED') {
      bg = '#FDE8E8';
      fg = '#9B1C1C';
    }
    return (
      <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: bg, color: fg }}>
        {status}
      </span>
    );
  };

  return (
    <div style={{ marginTop: '24px', background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '12px', flexWrap: 'wrap' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: '#0F172A' }}>Onboarding & Live Activation Review</h3>
          <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#64748B' }}>
            Review server-verified readiness before approving Live Mode access. Secrets, OAuth tokens, device tokens, and raw notifications are never exposed here.
          </p>
        </div>
        <button
          onClick={loadRequests}
          disabled={loading}
          style={{ padding: '6px 12px', background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}
        >
          {loading ? 'Refreshing...' : '↻ Refresh Readiness'}
        </button>
      </div>

      {error && (
        <div style={{ padding: '10px 12px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '6px', color: '#991B1B', fontSize: '12px', marginBottom: '12px' }}>
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div style={{ padding: '20px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
          No merchants found.
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
            <thead style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', color: '#475569' }}>
              <tr>
                <th style={{ padding: '10px 12px' }}>Merchant</th>
                <th style={{ padding: '10px 12px' }}>Email</th>
                <th style={{ padding: '10px 12px' }}>Live Status</th>
                <th style={{ padding: '10px 12px' }}>Health (Gmail / Android)</th>
                <th style={{ padding: '10px 12px' }}>Missing Requirements</th>
                <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.merchantId} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '10px 12px' }}>
                    <div style={{ fontWeight: 600, color: '#0F172A' }}>{item.name}</div>
                    <div style={{ color: '#64748B', fontSize: '11px' }}>{item.email}</div>
                  </td>
                  <td style={{ padding: '10px 12px' }}>{item.emailVerified ? 'Verified' : 'Unverified'}</td>
                  <td style={{ padding: '10px 12px' }}>{statusBadge(item.liveActivationStatus)}</td>
                  <td style={{ padding: '10px 12px', color: '#334155' }}>
                    <div>Gmail: {item.integrationHealth?.gmailStatus || 'NOT_CONNECTED'}</div>
                    <div>Android: {item.integrationHealth?.androidStatus || 'NOT_PAIRED'}</div>
                  </td>
                  <td style={{ padding: '10px 12px', color: '#475569', maxWidth: '240px' }}>
                    {item.missingCapabilities.length === 0 ? 'None' : item.missingCapabilities.join(', ')}
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: '6px' }}>
                      {item.liveActivationStatus !== 'ACTIVE' && (
                        <button
                          disabled={!item.liveActivationEligible || actioningId === item.merchantId}
                          onClick={() => handleDecision(item, 'APPROVE')}
                          style={{
                            padding: '4px 8px',
                            fontSize: '11px',
                            fontWeight: 600,
                            borderRadius: '4px',
                            border: 'none',
                            background: item.liveActivationEligible ? '#059669' : '#CBD5E1',
                            color: '#FFFFFF',
                            cursor: item.liveActivationEligible ? 'pointer' : 'not-allowed'
                          }}
                        >
                          Approve
                        </button>
                      )}
                      {item.liveActivationStatus !== 'ACTION_REQUIRED' && item.liveActivationStatus !== 'ACTIVE' && (
                        <button
                          disabled={actioningId === item.merchantId}
                          onClick={() => handleDecision(item, 'REJECT')}
                          style={{ padding: '4px 8px', fontSize: '11px', fontWeight: 600, borderRadius: '4px', border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#991B1B', cursor: 'pointer' }}
                        >
                          Reject
                        </button>
                      )}
                      {item.liveActivationStatus === 'ACTIVE' && (
                        <button
                          disabled={actioningId === item.merchantId}
                          onClick={() => handleDecision(item, 'SUSPEND_LIVE')}
                          style={{ padding: '4px 8px', fontSize: '11px', fontWeight: 600, borderRadius: '4px', border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#991B1B', cursor: 'pointer' }}
                        >
                          Suspend Live
                        </button>
                      )}
                      {item.liveActivationStatus === 'SUSPENDED' && (
                        <button
                          disabled={!item.liveActivationEligible || actioningId === item.merchantId}
                          onClick={() => handleDecision(item, 'RESTORE_LIVE')}
                          style={{ padding: '4px 8px', fontSize: '11px', fontWeight: 600, borderRadius: '4px', border: 'none', background: item.liveActivationEligible ? '#2563EB' : '#CBD5E1', color: '#FFFFFF', cursor: item.liveActivationEligible ? 'pointer' : 'not-allowed' }}
                        >
                          Restore Live
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
