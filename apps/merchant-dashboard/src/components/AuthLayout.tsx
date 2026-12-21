import React from 'react';
import { BrandLogo, APP_URLS, NexvraThemeMode, ThemeToggle, NEXVRA_COLORS } from '@nexvrapay/ui';

interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  theme: NexvraThemeMode;
  onToggleTheme: () => void;
  children: React.ReactNode;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  title,
  subtitle,
  theme,
  onToggleTheme,
  children
}) => {
  const palette = theme === 'dark' ? NEXVRA_COLORS.dark : NEXVRA_COLORS.light;

  return (
    <div
      data-nexvra-auth-theme={theme}
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: palette.bg,
        color: palette.text,
        fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
      }}
    >
      <style>{`
        html, body {
          margin: 0;
          padding: 0;
        }
        .nexvra-auth-grid {
          flex: 1;
          display: grid;
          grid-template-columns: minmax(340px, 44%) 1fr;
          box-sizing: border-box;
        }
        .nexvra-auth-brand-panel {
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding: 40px 44px;
          background: linear-gradient(160deg, #0F172A 0%, #101B30 60%, #0E2A47 100%);
          color: #F8FAFC;
          box-sizing: border-box;
        }
        .nexvra-auth-form-panel {
          display: flex;
          flex-direction: column;
          padding: 16px 24px 32px 24px;
          box-sizing: border-box;
        }
        .nexvra-auth-topbar {
          display: flex;
          justify-content: flex-end;
          align-items: center;
          margin-bottom: 12px;
        }
        .nexvra-auth-card-wrap {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }
        .nexvra-auth-mobile-logo { display: none; }
        @media (max-width: 900px) {
          .nexvra-auth-grid { grid-template-columns: 1fr; }
          .nexvra-auth-brand-panel { display: none; }
          .nexvra-auth-mobile-logo { display: flex; justify-content: center; margin-bottom: 18px; }
        }
        [data-nexvra-auth-theme="dark"] input:focus,
        [data-nexvra-auth-theme="light"] input:focus {
          outline: 2px solid #2563EB;
          outline-offset: 1px;
        }
      `}</style>

      <div className="nexvra-auth-grid">
        {/* Branded Left Panel (Desktop) */}
        <aside className="nexvra-auth-brand-panel">
          <div>
            <BrandLogo variant="combined" size="md" theme="dark" />
          </div>

          <div style={{ maxWidth: 420 }}>
            <div
              style={{
                display: 'inline-block',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#06B6D4',
                background: 'rgba(6, 182, 212, 0.14)',
                border: '1px solid rgba(6, 182, 212, 0.3)',
                padding: '4px 10px',
                borderRadius: 999,
                marginBottom: 18
              }}
            >
              Non-Custodial UPI Infrastructure
            </div>
            <h2 style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.2, letterSpacing: '-0.02em', margin: '0 0 14px 0', color: '#FFFFFF' }}>
              Direct UPI QR collection with dual-source evidence matching.
            </h2>
            <p style={{ fontSize: 14, lineHeight: 1.6, color: '#CBD5E1', margin: '0 0 24px 0' }}>
              Customer funds settle directly into your bank account. Start immediately in isolated Sandbox Mode after verifying your email address.
            </p>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, color: '#E2E8F0' }}>
              <li>• Isolated Test Mode (Sandbox) with 11 simulation scenarios</li>
              <li>• Email + Android notification dual-source verification policy</li>
              <li>• Server-side Node.js SDK, webhooks, and hosted checkout</li>
            </ul>
          </div>

          <div style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.5 }}>
            NexvraPay never holds funds, wallets, or balances. Payment SUCCESS reflects dual-source evidence policy completion.
          </div>
        </aside>

        {/* Form Panel */}
        <div className="nexvra-auth-form-panel">
          <div className="nexvra-auth-topbar">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          </div>

          <div className="nexvra-auth-card-wrap">
            <div style={{ width: '100%', maxWidth: 440 }}>
              <div className="nexvra-auth-mobile-logo">
                <BrandLogo variant="combined" size="md" theme={theme} />
              </div>

              <div
                style={{
                  background: palette.surface,
                  border: `1px solid ${palette.border}`,
                  borderRadius: 14,
                  padding: '28px 26px',
                  boxShadow: theme === 'dark' ? '0 10px 30px rgba(0,0,0,0.35)' : '0 8px 24px rgba(15,23,42,0.06)'
                }}
              >
                <h1 style={{ margin: '0 0 6px 0', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: palette.text }}>
                  {title}
                </h1>
                {subtitle && (
                  <p style={{ margin: '0 0 20px 0', fontSize: 13, color: palette.textMuted, lineHeight: 1.45 }}>
                    {subtitle}
                  </p>
                )}
                {children}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer
        style={{
          minHeight: 48,
          padding: '10px 24px',
          boxSizing: 'border-box',
          borderTop: `1px solid ${palette.border}`,
          background: palette.surface,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          fontSize: 12,
          color: palette.textMuted
        }}
      >
        <span>© {new Date().getFullYear()} NexvraPay</span>
        <div style={{ display: 'flex', gap: 16 }}>
          <a href={`${APP_URLS.website}/privacy`} target="_blank" rel="noopener noreferrer" style={{ color: palette.textMuted, textDecoration: 'none' }}>
            Privacy Policy
          </a>
          <a href={`${APP_URLS.website}/terms`} target="_blank" rel="noopener noreferrer" style={{ color: palette.textMuted, textDecoration: 'none' }}>
            Terms of Service
          </a>
          <a
            href={APP_URLS.developerPortal}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: theme === 'dark' ? '#60A5FA' : NEXVRA_COLORS.primary, textDecoration: 'none', fontWeight: 600 }}
          >
            Documentation
          </a>
        </div>
      </footer>
    </div>
  );
};
