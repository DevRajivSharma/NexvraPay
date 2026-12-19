import React, { useState, useEffect, useCallback } from 'react';
import { StatusBadge } from '@nexvrapay/ui';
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
    <div style={{ background: '#FFFFFF', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: '#111827' }}>Historical Transactions</h2>
            <span style={{ fontSize: '11px', fontWeight: 700, background: '#FEF3C7', color: '#92400E', padding: '2px 8px', borderRadius: '999px', border: '1px solid #FDE68A' }}>
              LEGACY_UNCLASSIFIED • READ-ONLY
            </span>
          </div>
          <p style={{ margin: '6px 0 0 0', fontSize: '13px', color: '#4B5563', lineHeight: 1.5 }}>
            Preserved payment records created prior to Sandbox/Production environment isolation. These records are read-only, excluded from Live revenue analytics, and cannot satisfy new Production payments.
          </p>
        </div>
        <button
          onClick={loadLegacyPayments}
          disabled={loading}
          style={{
            padding: '8px 14px',
            background: '#F3F4F6',
            color: '#111827',
            border: '1px solid #D1D5DB',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer'
          }}
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div style={{ padding: '12px 14px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '8px', color: '#991B1B', fontSize: '13px', marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <div style={{ padding: '32px', textAlign: 'center', color: '#6B7280', fontSize: '14px' }}>
          Loading historical records...
        </div>
      ) : items.length === 0 ? (
        <div style={{ padding: '32px', textAlign: 'center', background: '#F9FAFB', borderRadius: '8px', border: '1px dashed #D1D5DB', color: '#6B7280', fontSize: '14px' }}>
          No unclassified historical transactions found for this merchant account.
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <div style={{ fontSize: '12px', color: '#6B7280', marginBottom: '8px' }}>
            Showing {items.length} of {total} preserved historical records
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#F9FAFB', borderBottom: '1px solid #E5E7EB', textAlign: 'left', color: '#374151' }}>
                <th style={{ padding: '10px 12px' }}>Order ID</th>
                <th style={{ padding: '10px 12px' }}>Amount</th>
                <th style={{ padding: '10px 12px' }}>Original Status</th>
                <th style={{ padding: '10px 12px' }}>Classification</th>
                <th style={{ padding: '10px 12px' }}>Evidence / UTR</th>
                <th style={{ padding: '10px 12px' }}>Created</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} style={{ borderBottom: '1px solid #F3F4F6' }}>
                  <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontWeight: 600 }}>{item.orderId}</td>
                  <td style={{ padding: '10px 12px', fontWeight: 600 }}>INR {(item.amountPaise / 100).toFixed(2)}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <StatusBadge status={item.status} />
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, background: '#FEF3C7', color: '#92400E', padding: '2px 6px', borderRadius: '4px' }}>
                      LEGACY_UNCLASSIFIED
                    </span>
                  </td>
                  <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: '12px', color: '#4B5563' }}>
                    {item.evidenceSummary?.utr || '—'}
                  </td>
                  <td style={{ padding: '10px 12px', color: '#6B7280' }}>
                    {new Date(item.createdAt).toLocaleString()}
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
