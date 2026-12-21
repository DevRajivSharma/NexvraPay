import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  Button,
  Card,
  DataTableWrapper,
  EmptyState,
  PageHeader,
  Skeleton,
  StatusBadge
} from '@nexvrapay/ui';
import { PaymentStatus } from '@nexvrapay/shared-types';

interface LegacyPaymentItem {
  id: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  merchantVpa?: string;
  checkoutReference?: string;
  status: PaymentStatus;
  environment?: string;
  createdAt: string;
  evidenceSummary?: {
    hasEmailEvidence?: boolean;
    hasAndroidEvidence?: boolean;
    utr?: string;
  };
}

interface HistoricalTransactionsViewProps {
  apiBase: string;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

export const HistoricalTransactionsView: React.FC<HistoricalTransactionsViewProps> = ({ apiBase, authFetch }) => {
  const [items, setItems] = useState<LegacyPaymentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLegacyPayments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`${apiBase}/api/v1/payments/legacy?limit=50`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || 'Failed to load historical transactions');
      }
      setItems(json.data?.items || []);
      setTotal(json.data?.total || 0);
    } catch (err: any) {
      setError(err.message || 'Unable to fetch historical transactions');
    } finally {
      setLoading(false);
    }
  }, [apiBase, authFetch]);

  useEffect(() => {
    loadLegacyPayments();
  }, [loadLegacyPayments]);

  return (
    <div>
      <PageHeader
        title="Historical Transactions"
        description="Read-only archive of payment records created before Sandbox/Production environment isolation."
        actions={
          <Button variant="secondary" onClick={loadLegacyPayments} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>
        }
      />

      <div style={{ marginBottom: 16 }}>
        <Alert variant="warning" title="LEGACY_UNCLASSIFIED • READ-ONLY">
          These preserved records have not been assigned to Sandbox or Production. They are excluded from active
          environment revenue and analytics metrics and cannot satisfy new Production payments.
        </Alert>
      </div>

      {error && (
        <div style={{ marginBottom: 16 }}>
          <Alert variant="error" title="Unable to load archive">{error}</Alert>
        </div>
      )}

      <Card padding="18px">
        {loading && items.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Skeleton height={34} />
            <Skeleton height={40} />
            <Skeleton height={40} />
            <Skeleton height={40} />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="No unclassified historical records"
            description="All transactions for this merchant account are either assigned to Sandbox/Production or none existed before environment isolation."
          />
        ) : (
          <div>
            <div style={{ fontSize: 12, color: 'var(--nexvra-text-muted, #64748B)', marginBottom: 10 }}>
              Showing {items.length} of {total} preserved historical records
            </div>
            <DataTableWrapper>
              <table style={{ width: '100%', minWidth: 680, borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: 'var(--nexvra-surface-alt, #F8FAFC)', borderBottom: '1px solid var(--nexvra-border, #E2E8F0)', textAlign: 'left', color: 'var(--nexvra-text-secondary, #475569)' }}>
                    <th style={{ padding: '10px 12px', fontWeight: 600 }}>Order ID</th>
                    <th style={{ padding: '10px 12px', fontWeight: 600 }}>Amount</th>
                    <th style={{ padding: '10px 12px', fontWeight: 600 }}>Original Status</th>
                    <th style={{ padding: '10px 12px', fontWeight: 600 }}>Classification</th>
                    <th style={{ padding: '10px 12px', fontWeight: 600 }}>Evidence / UTR</th>
                    <th style={{ padding: '10px 12px', fontWeight: 600 }}>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} style={{ borderBottom: '1px solid var(--nexvra-border, #E2E8F0)' }}>
                      <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontWeight: 600 }}>{item.orderId}</td>
                      <td style={{ padding: '10px 12px', fontWeight: 600 }}>
                        ₹{(item.amountPaise / 100).toFixed(2)}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <StatusBadge status={item.status} />
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--nexvra-warning-bg)', border: '1px solid var(--nexvra-warning-border)', color: 'var(--nexvra-warning-text)' }}>
                          {item.environment || 'LEGACY_UNCLASSIFIED'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', fontSize: 12, color: 'var(--nexvra-text-muted, #64748B)' }}>
                        {item.evidenceSummary?.utr ? (
                          <span style={{ fontFamily: 'monospace' }}>UTR: {item.evidenceSummary.utr}</span>
                        ) : (
                          <span>
                            {item.evidenceSummary?.hasEmailEvidence ? 'Email ✓ ' : ''}
                            {item.evidenceSummary?.hasAndroidEvidence ? 'Android ✓' : ''}
                            {!item.evidenceSummary?.hasEmailEvidence && !item.evidenceSummary?.hasAndroidEvidence ? '—' : ''}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px', fontSize: 12, color: 'var(--nexvra-text-muted, #64748B)' }}>
                        {new Date(item.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableWrapper>
          </div>
        )}
      </Card>
    </div>
  );
};
