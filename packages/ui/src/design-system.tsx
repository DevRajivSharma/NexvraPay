import React, { useEffect, useState } from 'react';
import { BrandLogo } from './BrandLogo.js';

export type NexvraThemeMode = 'light' | 'dark';

export const NEXVRA_COLORS = {
  primary: '#2563EB',
  primaryHover: '#1D4ED8',
  secondary: '#06B6D4',
  sidebarBg: '#101B30',
  sidebarHover: '#1A2942',
  sidebarActive: 'rgba(37, 99, 235, 0.22)',
  sidebarBorder: 'rgba(148, 163, 184, 0.16)',
  sidebarText: '#CBD5E1',
  sidebarTextMuted: '#64748B',
  success: '#16A34A',
  warning: '#D97706',
  error: '#DC2626',
  light: {
    bg: '#F4F6FA',
    surface: '#FFFFFF',
    surfaceAlt: '#F8FAFC',
    border: '#E2E8F0',
    text: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B'
  },
  dark: {
    bg: '#0B1220',
    surface: '#111A2E',
    surfaceAlt: '#162238',
    border: '#1E293B',
    text: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8'
  }
} as const;

export interface SidebarNavItem {
  id: string;
  label: string;
  badge?: string | number;
  icon?: React.ReactNode;
  href?: string;
  external?: boolean;
  onClick?: () => void;
}

export interface SidebarNavGroup {
  title: string;
  items: SidebarNavItem[];
}

export interface AppShellProps {
  brandSubtitle?: string;
  identityName?: string;
  identitySubtext?: string;
  groups: SidebarNavGroup[];
  activeId: string;
  onSelect: (id: string) => void;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  theme?: NexvraThemeMode;
  onToggleTheme?: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const iconProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const
};

export const Icons = {
  home: (
    <svg {...iconProps}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 10v10h14V10" />
    </svg>
  ),
  payments: (
    <svg {...iconProps}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  ),
  link: (
    <svg {...iconProps}>
      <path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L11 4.93" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 0 0 7.07 7.07L13 19.07" />
    </svg>
  ),
  analytics: (
    <svg {...iconProps}>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 3 3 5-6" />
    </svg>
  ),
  scale: (
    <svg {...iconProps}>
      <path d="M12 3v18" />
      <path d="M5 7h14" />
      <path d="M5 7l-3 6h6l-3-6Z" />
      <path d="M19 7l-3 6h6l-3-6Z" />
    </svg>
  ),
  key: (
    <svg {...iconProps}>
      <circle cx="8" cy="12" r="4" />
      <path d="M12 12h9" />
      <path d="M18 12v3" />
    </svg>
  ),
  webhook: (
    <svg {...iconProps}>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M8.6 13.5 15.4 17.5" />
      <path d="M15.4 6.5 8.6 10.5" />
    </svg>
  ),
  book: (
    <svg {...iconProps}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  ),
  bank: (
    <svg {...iconProps}>
      <path d="M3 10h18" />
      <path d="M5 10v8M9 10v8M15 10v8M19 10v8" />
      <path d="M2 18h20M12 3l10 5H2l10-5Z" />
    </svg>
  ),
  phone: (
    <svg {...iconProps}>
      <rect x="6" y="2" width="12" height="20" rx="2" />
      <path d="M12 18h.01" />
    </svg>
  ),
  fileText: (
    <svg {...iconProps}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6M8 13h8M8 17h8" />
    </svg>
  ),
  rocket: (
    <svg {...iconProps}>
      <path d="M5 15l-2 6 6-2" />
      <path d="M15 3c3 0 6 3 6 6-2 4-7 9-11 11-3-3-3-6-6-6 2-4 7-9 11-11Z" />
    </svg>
  ),
  history: (
    <svg {...iconProps}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </svg>
  ),
  mail: (
    <svg {...iconProps}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  ),
  shield: (
    <svg {...iconProps}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
    </svg>
  ),
  check: (
    <svg {...iconProps}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  ),
  copy: (
    <svg {...iconProps}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  ),
  sun: (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4" />
    </svg>
  ),
  moon: (
    <svg {...iconProps}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  ),
  search: (
    <svg {...iconProps}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  ),
  menu: (
    <svg {...iconProps}>
      <path d="M3 6h18M3 12h18M3 18h18" />
    </svg>
  ),
  close: (
    <svg {...iconProps}>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
};

export const AppShell: React.FC<AppShellProps> = ({
  brandSubtitle,
  identityName,
  identitySubtext,
  groups,
  activeId,
  onSelect,
  headerLeft,
  headerRight,
  theme = 'light',
  onToggleTheme,
  footer,
  children
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const palette = theme === 'dark' ? NEXVRA_COLORS.dark : NEXVRA_COLORS.light;

  const sidebarWidth = collapsed ? 72 : 252;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const renderSidebarContent = (isMobileDrawer = false) => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: NEXVRA_COLORS.sidebarBg,
        color: '#FFFFFF',
        fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
      }}
    >
      {/* Brand Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed && !isMobileDrawer ? 'center' : 'space-between',
          padding: collapsed && !isMobileDrawer ? '16px 8px' : '16px 18px',
          borderBottom: `1px solid ${NEXVRA_COLORS.sidebarBorder}`,
          minHeight: 64,
          boxSizing: 'border-box'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
          <BrandLogo
            variant={collapsed && !isMobileDrawer ? 'symbol' : 'combined'}
            size="sm"
            theme="dark"
          />
          {!collapsed && brandSubtitle && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: NEXVRA_COLORS.secondary,
                background: 'rgba(6,182,212,0.14)',
                padding: '2px 6px',
                borderRadius: 4,
                whiteSpace: 'nowrap'
              }}
            >
              {brandSubtitle}
            </span>
          )}
        </div>
        {isMobileDrawer ? (
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            style={{
              background: 'transparent',
              border: 'none',
              color: NEXVRA_COLORS.sidebarText,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              padding: 4
            }}
          >
            {Icons.close}
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              onClick={() => setCollapsed(true)}
              style={{
                background: 'transparent',
                border: `1px solid ${NEXVRA_COLORS.sidebarBorder}`,
                color: NEXVRA_COLORS.sidebarText,
                borderRadius: 6,
                width: 24,
                height: 24,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 12,
                cursor: 'pointer'
              }}
            >
              ‹
            </button>
          )
        )}
      </div>

      {/* Expand button when collapsed */}
      {collapsed && !isMobileDrawer && (
        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
          <button
            type="button"
            aria-label="Expand sidebar"
            title="Expand sidebar"
            onClick={() => setCollapsed(false)}
            style={{
              background: 'transparent',
              border: `1px solid ${NEXVRA_COLORS.sidebarBorder}`,
              color: NEXVRA_COLORS.sidebarText,
              borderRadius: 6,
              width: 28,
              height: 24,
              fontSize: 12,
              cursor: 'pointer'
            }}
          >
            ›
          </button>
        </div>
      )}

      {/* Business Identity */}
      {identityName && (!collapsed || isMobileDrawer) && (
        <div
          style={{
            margin: '12px 14px 4px',
            padding: '10px 12px',
            borderRadius: 8,
            background: 'rgba(255,255,255,0.04)',
            border: `1px solid ${NEXVRA_COLORS.sidebarBorder}`
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: '#F8FAFC',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {identityName}
          </div>
          {identitySubtext && (
            <div
              style={{
                fontSize: 11,
                color: '#94A3B8',
                marginTop: 2,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {identitySubtext}
            </div>
          )}
        </div>
      )}

      {/* Grouped Navigation */}
      <nav
        aria-label="Sidebar Navigation"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '10px 10px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14
        }}
      >
        {groups.map((group) => (
          <div key={group.title}>
            {(!collapsed || isMobileDrawer) && (
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: '#94A3B8',
                  padding: '0 10px 6px'
                }}
              >
                {group.title}
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {group.items.map((item) => {
                const isActive = item.id === activeId;
                const sharedStyle: React.CSSProperties = {
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: collapsed && !isMobileDrawer ? 'center' : 'space-between',
                  gap: 10,
                  width: '100%',
                  padding: collapsed && !isMobileDrawer ? '10px 8px' : '9px 10px',
                  borderRadius: 7,
                  border: 'none',
                  borderLeft: isActive ? `3px solid ${NEXVRA_COLORS.secondary}` : '3px solid transparent',
                  background: isActive ? NEXVRA_COLORS.sidebarActive : 'transparent',
                  color: isActive ? '#FFFFFF' : NEXVRA_COLORS.sidebarText,
                  fontSize: 13,
                  fontWeight: isActive ? 600 : 500,
                  cursor: 'pointer',
                  textAlign: 'left',
                  textDecoration: 'none',
                  boxSizing: 'border-box',
                  transition: 'background 0.12s ease'
                };

                const content = (
                  <>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 9, overflow: 'hidden' }}>
                      {item.icon && <span style={{ display: 'inline-flex', width: 16, height: 16, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{item.icon}</span>}
                      {(!collapsed || isMobileDrawer) && (
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.label}
                        </span>
                      )}
                    </span>
                    {(!collapsed || isMobileDrawer) && item.badge !== undefined && item.badge !== '' && item.badge !== 0 && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: 999,
                          background: isActive ? NEXVRA_COLORS.secondary : 'rgba(148,163,184,0.2)',
                          color: isActive ? '#0F172A' : '#E2E8F0'
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </>
                );

                if (item.href) {
                  return (
                    <a
                      key={item.id}
                      href={item.href}
                      target={item.external ? '_blank' : undefined}
                      rel={item.external ? 'noopener noreferrer' : undefined}
                      title={collapsed && !isMobileDrawer ? item.label : undefined}
                      aria-label={item.label}
                      className="nexvra-nav-item"
                      style={sharedStyle}
                    >
                      {content}
                    </a>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed && !isMobileDrawer ? item.label : undefined}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    className="nexvra-nav-item"
                    onClick={() => {
                      if (item.onClick) item.onClick();
                      else onSelect(item.id);
                      if (isMobileDrawer) setMobileOpen(false);
                    }}
                    style={sharedStyle}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div
      data-nexvra-theme={theme}
      style={{
        display: 'flex',
        minHeight: '100vh',
        background: palette.bg,
        color: palette.text,
        fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
      }}
    >
      {/* Desktop Sidebar */}
      <aside
        className="nexvra-sidebar-desktop"
        style={{
          width: sidebarWidth,
          flexShrink: 0,
          position: 'sticky',
          top: 0,
          height: '100vh',
          transition: 'width 0.16s ease',
          zIndex: 30
        }}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15,23,42,0.55)',
            zIndex: 60,
            display: 'flex'
          }}
          onClick={() => setMobileOpen(false)}
        >
          <div style={{ width: 264, maxWidth: '85vw', height: '100%' }} onClick={(e) => e.stopPropagation()}>
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 25,
            minHeight: 64,
            background: palette.surface,
            borderBottom: `1px solid ${palette.border}`,
            padding: '10px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
            boxSizing: 'border-box'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button
              type="button"
              className="nexvra-mobile-menu-btn"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              style={{
                display: 'none',
                alignItems: 'center',
                justifyContent: 'center',
                width: 36,
                height: 36,
                borderRadius: 7,
                border: `1px solid ${palette.border}`,
                background: palette.surfaceAlt,
                color: palette.text,
                cursor: 'pointer'
              }}
            >
              {Icons.menu}
            </button>
            {headerLeft}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {headerRight}
            {onToggleTheme && <ThemeToggle theme={theme} onToggle={onToggleTheme} />}
          </div>
        </header>

        <main style={{ flex: 1, width: '100%', maxWidth: 1360, margin: '0 auto', padding: '24px 24px 40px', boxSizing: 'border-box' }}>
          {children}
        </main>

        {footer && (
          <footer
            style={{
              borderTop: `1px solid ${palette.border}`,
              background: palette.surface,
              padding: '14px 24px',
              fontSize: 12,
              color: palette.textMuted,
              boxSizing: 'border-box'
            }}
          >
            {footer}
          </footer>
        )}
      </div>

      <style>{`
        html, body {
          margin: 0;
          padding: 0;
        }
        :root, [data-nexvra-theme="light"] {
          --nexvra-bg: #F4F6FA;
          --nexvra-surface: #FFFFFF;
          --nexvra-surface-alt: #F8FAFC;
          --nexvra-border: #E2E8F0;
          --nexvra-border-strong: #CBD5E1;
          --nexvra-text: #0F172A;
          --nexvra-text-secondary: #475569;
          --nexvra-text-muted: #64748B;
          --nexvra-accent: #2563EB;
          --nexvra-accent-hover: #1D4ED8;
          --nexvra-info-bg: #EFF6FF;
          --nexvra-info-border: #BFDBFE;
          --nexvra-info-text: #1E40AF;
          --nexvra-success-bg: #ECFDF5;
          --nexvra-success-border: #A7F3D0;
          --nexvra-success-text: #065F46;
          --nexvra-warning-bg: #FFFBEB;
          --nexvra-warning-border: #FDE68A;
          --nexvra-warning-text: #92400E;
          --nexvra-error-bg: #FEF2F2;
          --nexvra-error-border: #FECACA;
          --nexvra-error-text: #991B1B;
        }
        [data-nexvra-theme="dark"] {
          --nexvra-bg: #0B1220;
          --nexvra-surface: #111A2E;
          --nexvra-surface-alt: #162238;
          --nexvra-border: #1E293B;
          --nexvra-border-strong: #334155;
          --nexvra-text: #F8FAFC;
          --nexvra-text-secondary: #CBD5E1;
          --nexvra-text-muted: #94A3B8;
          --nexvra-accent: #60A5FA;
          --nexvra-accent-hover: #3B82F6;
          --nexvra-info-bg: rgba(37, 99, 235, 0.16);
          --nexvra-info-border: rgba(96, 165, 250, 0.35);
          --nexvra-info-text: #BFDBFE;
          --nexvra-success-bg: rgba(22, 163, 74, 0.16);
          --nexvra-success-border: rgba(74, 222, 128, 0.35);
          --nexvra-success-text: #BBF7D0;
          --nexvra-warning-bg: rgba(217, 119, 6, 0.16);
          --nexvra-warning-border: rgba(251, 191, 36, 0.35);
          --nexvra-warning-text: #FDE68A;
          --nexvra-error-bg: rgba(220, 38, 38, 0.16);
          --nexvra-error-border: rgba(248, 113, 113, 0.35);
          --nexvra-error-text: #FECACA;
        }
        .nexvra-nav-item:hover {
          background: rgba(255, 255, 255, 0.08) !important;
        }
        .nexvra-nav-item:focus-visible,
        button:focus-visible,
        a:focus-visible,
        input:focus-visible,
        select:focus-visible,
        textarea:focus-visible {
          outline: 2px solid #2563EB;
          outline-offset: 2px;
        }
        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after {
            animation-duration: 0.01ms !important;
            transition-duration: 0.01ms !important;
          }
        }
        @media (max-width: 960px) {
          .nexvra-sidebar-desktop { display: none !important; }
          .nexvra-mobile-menu-btn { display: inline-flex !important; }
        }
        @media (max-width: 640px) {
          [data-nexvra-theme] main {
            padding: 16px 14px 32px !important;
          }
        }
        [data-nexvra-theme="dark"] main {
          color: #E2E8F0;
        }
        [data-nexvra-theme="dark"] main h1,
        [data-nexvra-theme="dark"] main h2,
        [data-nexvra-theme="dark"] main h3,
        [data-nexvra-theme="dark"] main h4,
        [data-nexvra-theme="dark"] main strong {
          color: #F8FAFC !important;
        }
        [data-nexvra-theme="dark"] main a {
          color: #60A5FA;
        }
        [data-nexvra-theme="dark"] main input,
        [data-nexvra-theme="dark"] main select,
        [data-nexvra-theme="dark"] main textarea {
          background-color: #162238 !important;
          color: #F8FAFC !important;
          border-color: #334155 !important;
        }
        [data-nexvra-theme="dark"] main table {
          background-color: #111A2E !important;
          color: #E2E8F0 !important;
        }
        [data-nexvra-theme="dark"] main thead {
          background-color: #162238 !important;
          color: #CBD5E1 !important;
        }
        [data-nexvra-theme="dark"] main td,
        [data-nexvra-theme="dark"] main th,
        [data-nexvra-theme="dark"] main tr {
          border-color: #1E293B !important;
        }
        @keyframes nexvraPulse {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 1; }
        }
      `}</style>
    </div>
  );
};

export const ThemeToggle: React.FC<{ theme: NexvraThemeMode; onToggle: () => void }> = ({ theme, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      padding: '6px 10px',
      borderRadius: 7,
      border: `1px solid ${theme === 'dark' ? NEXVRA_COLORS.dark.border : NEXVRA_COLORS.light.border}`,
      background: theme === 'dark' ? NEXVRA_COLORS.dark.surfaceAlt : NEXVRA_COLORS.light.surfaceAlt,
      color: theme === 'dark' ? NEXVRA_COLORS.dark.text : NEXVRA_COLORS.light.text,
      fontSize: 12,
      fontWeight: 600,
      cursor: 'pointer'
    }}
  >
    {theme === 'dark' ? Icons.sun : Icons.moon}
    <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
  </button>
);

export const Card: React.FC<{
  children: React.ReactNode;
  style?: React.CSSProperties;
  padding?: string;
}> = ({ children, style, padding = '20px' }) => (
  <div
    style={{
      background: 'var(--nexvra-surface, #FFFFFF)',
      border: '1px solid var(--nexvra-border, #E2E8F0)',
      borderRadius: 12,
      padding,
      color: 'var(--nexvra-text, #0F172A)',
      boxSizing: 'border-box',
      ...style
    }}
  >
    {children}
  </div>
);

export const SectionHeader: React.FC<{
  title: string;
  description?: string;
  actions?: React.ReactNode;
}> = ({ title, description, actions }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
      flexWrap: 'wrap',
      marginBottom: 14
    }}
  >
    <div>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--nexvra-text, #0F172A)' }}>{title}</h2>
      {description && (
        <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--nexvra-text-muted, #64748B)', lineHeight: 1.45 }}>
          {description}
        </p>
      )}
    </div>
    {actions && <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
  </div>
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  style,
  disabled,
  children,
  ...rest
}) => {
  const pad = size === 'sm' ? '6px 10px' : size === 'lg' ? '11px 18px' : '8px 14px';
  const fontSize = size === 'sm' ? 12 : size === 'lg' ? 14 : 13;
  const variants: Record<string, React.CSSProperties> = {
    primary: { background: NEXVRA_COLORS.primary, color: '#FFFFFF', border: '1px solid transparent' },
    secondary: {
      background: 'var(--nexvra-surface-alt, #F8FAFC)',
      color: 'var(--nexvra-text, #0F172A)',
      border: '1px solid var(--nexvra-border-strong, #CBD5E1)'
    },
    danger: { background: NEXVRA_COLORS.error, color: '#FFFFFF', border: '1px solid transparent' },
    ghost: { background: 'transparent', color: 'var(--nexvra-text-secondary, #475569)', border: '1px solid transparent' }
  };

  return (
    <button
      {...rest}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        padding: pad,
        borderRadius: 7,
        fontSize,
        fontWeight: 600,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.6 : 1,
        ...variants[variant],
        ...style
      }}
    >
      {children}
    </button>
  );
};

export const FormField: React.FC<{
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}> = ({ label, hint, error, required, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
    <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--nexvra-text-secondary, #475569)' }}>
      {label}
      {required && <span style={{ color: NEXVRA_COLORS.error, marginLeft: 3 }}>*</span>}
    </label>
    {children}
    {hint && !error && <span style={{ fontSize: 11, color: 'var(--nexvra-text-muted, #64748B)' }}>{hint}</span>}
    {error && <span style={{ fontSize: 11, color: NEXVRA_COLORS.error, fontWeight: 600 }}>{error}</span>}
  </div>
);

export const DataTableWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ width: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch', borderRadius: 8, border: '1px solid var(--nexvra-border, #E2E8F0)' }}>
    {children}
  </div>
);

export const SearchInput: React.FC<{
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}> = ({ value, onChange, placeholder = 'Search...', ariaLabel = 'Search' }) => (
  <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', width: '100%', maxWidth: 300 }}>
    <span style={{ position: 'absolute', left: 10, color: 'var(--nexvra-text-muted, #64748B)', display: 'inline-flex' }}>
      {Icons.search}
    </span>
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      style={{
        width: '100%',
        padding: '8px 10px 8px 34px',
        borderRadius: 7,
        border: '1px solid var(--nexvra-border-strong, #CBD5E1)',
        background: 'var(--nexvra-surface, #FFFFFF)',
        color: 'var(--nexvra-text, #0F172A)',
        fontSize: 13,
        boxSizing: 'border-box'
      }}
    />
  </div>
);

export const FilterBar: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
    {children}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
}> = ({ open, title, onClose, children, maxWidth = 520 }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.6)',
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--nexvra-surface, #FFFFFF)',
          color: 'var(--nexvra-text, #0F172A)',
          border: '1px solid var(--nexvra-border, #E2E8F0)',
          borderRadius: 12,
          padding: 20,
          boxSizing: 'border-box'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{title}</h3>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--nexvra-text-muted, #64748B)', cursor: 'pointer', display: 'inline-flex', padding: 4 }}
          >
            {Icons.close}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const ConfirmationDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel
}) => (
  <Modal open={open} title={title} onClose={onCancel} maxWidth={440}>
    <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--nexvra-text-secondary, #475569)', lineHeight: 1.5 }}>
      {description}
    </p>
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
      <Button variant="secondary" onClick={onCancel} disabled={loading}>
        {cancelLabel}
      </Button>
      <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} disabled={loading}>
        {loading ? 'Processing...' : confirmLabel}
      </Button>
    </div>
  </Modal>
);

export const Skeleton: React.FC<{ height?: number | string; width?: number | string; radius?: number }> = ({
  height = 18,
  width = '100%',
  radius = 6
}) => (
  <div
    aria-hidden="true"
    style={{
      height,
      width,
      borderRadius: radius,
      background: 'var(--nexvra-border, #E2E8F0)',
      animation: 'nexvraPulse 1.4s ease-in-out infinite'
    }}
  />
);

export const Pagination: React.FC<{
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}> = ({ page, pageSize, total, onPageChange }) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 12, fontSize: 12, color: 'var(--nexvra-text-muted, #64748B)' }}>
      <span>
        Page {page} of {totalPages} ({total} total)
      </span>
      <div style={{ display: 'flex', gap: 6 }}>
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          Previous
        </Button>
        <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
};

export const CopyButton: React.FC<{ text: string; label?: string }> = ({ text, label = 'Copy' }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
    >
      {copied ? Icons.check : Icons.copy}
      <span>{copied ? 'Copied' : label}</span>
    </Button>
  );
};

export const IntegrationCard: React.FC<{
  title: string;
  description: string;
  statusLabel: string;
  statusVariant: 'success' | 'warning' | 'error' | 'info';
  icon?: React.ReactNode;
  meta?: string;
  actions?: React.ReactNode;
}> = ({ title, description, statusLabel, statusVariant, icon, meta, actions }) => {
  const tone = {
    success: { bg: 'var(--nexvra-success-bg)', border: 'var(--nexvra-success-border)', text: 'var(--nexvra-success-text)' },
    warning: { bg: 'var(--nexvra-warning-bg)', border: 'var(--nexvra-warning-border)', text: 'var(--nexvra-warning-text)' },
    error: { bg: 'var(--nexvra-error-bg)', border: 'var(--nexvra-error-border)', text: 'var(--nexvra-error-text)' },
    info: { bg: 'var(--nexvra-info-bg)', border: 'var(--nexvra-info-border)', text: 'var(--nexvra-info-text)' }
  }[statusVariant];

  return (
    <Card padding="18px">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          {icon && (
            <div style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--nexvra-surface-alt, #F8FAFC)', border: '1px solid var(--nexvra-border, #E2E8F0)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {icon}
            </div>
          )}
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--nexvra-text, #0F172A)' }}>{title}</div>
        </div>
        <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: tone.bg, border: `1px solid ${tone.border}`, color: tone.text, whiteSpace: 'nowrap' }}>
          {statusLabel}
        </span>
      </div>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--nexvra-text-secondary, #475569)', lineHeight: 1.45 }}>{description}</p>
      {meta && <div style={{ marginTop: 8, fontSize: 11, color: 'var(--nexvra-text-muted, #64748B)' }}>{meta}</div>}
      {actions && <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
    </Card>
  );
};

export const PageHeader: React.FC<{
  title: string;
  description?: string;
  actions?: React.ReactNode;
}> = ({ title, description, actions }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 16,
      flexWrap: 'wrap',
      marginBottom: 20
    }}
  >
    <div>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--nexvra-text, #0F172A)' }}>{title}</h1>
      {description && (
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--nexvra-text-muted, #64748B)', lineHeight: 1.45 }}>{description}</p>
      )}
    </div>
    {actions && <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
  </div>
);

export const MetricCard: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  accent?: string;
}> = ({ label, value, hint, accent = NEXVRA_COLORS.primary }) => (
  <div
    style={{
      background: 'var(--nexvra-surface, #FFFFFF)',
      border: '1px solid var(--nexvra-border, #E2E8F0)',
      borderRadius: 10,
      padding: '16px 18px',
      borderTop: `3px solid ${accent}`
    }}
  >
    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--nexvra-text-muted, #64748B)', marginBottom: 6 }}>{label}</div>
    <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--nexvra-text, #0F172A)', letterSpacing: '-0.02em' }}>{value}</div>
    {hint && <div style={{ fontSize: 11, color: 'var(--nexvra-text-muted, #64748B)', marginTop: 4 }}>{hint}</div>}
  </div>
);

export const Alert: React.FC<{
  variant?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: React.ReactNode;
}> = ({ variant = 'info', title, children }) => {
  const styles = {
    info: { bg: 'var(--nexvra-info-bg, #EFF6FF)', border: 'var(--nexvra-info-border, #BFDBFE)', color: 'var(--nexvra-info-text, #1E40AF)' },
    success: { bg: 'var(--nexvra-success-bg, #ECFDF5)', border: 'var(--nexvra-success-border, #A7F3D0)', color: 'var(--nexvra-success-text, #065F46)' },
    warning: { bg: 'var(--nexvra-warning-bg, #FFFBEB)', border: 'var(--nexvra-warning-border, #FDE68A)', color: 'var(--nexvra-warning-text, #92400E)' },
    error: { bg: 'var(--nexvra-error-bg, #FEF2F2)', border: 'var(--nexvra-error-border, #FECACA)', color: 'var(--nexvra-error-text, #991B1B)' }
  }[variant];

  return (
    <div
      role="alert"
      style={{
        background: styles.bg,
        border: `1px solid ${styles.border}`,
        color: styles.color,
        borderRadius: 8,
        padding: '12px 14px',
        fontSize: 13,
        lineHeight: 1.45
      }}
    >
      {title && <div style={{ fontWeight: 700, marginBottom: 2 }}>{title}</div>}
      <div>{children}</div>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div
    style={{
      padding: '36px 24px',
      textAlign: 'center',
      border: '1px dashed var(--nexvra-border-strong, #CBD5E1)',
      borderRadius: 10,
      background: 'var(--nexvra-surface-alt, #F8FAFC)'
    }}
  >
    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--nexvra-text, #0F172A)' }}>{title}</div>
    {description && <p style={{ fontSize: 13, color: 'var(--nexvra-text-muted, #64748B)', margin: '6px auto 14px', maxWidth: 420 }}>{description}</p>}
    {action}
  </div>
);

export const Stepper: React.FC<{
  steps: Array<{ id: string; label: string; completed?: boolean; active?: boolean; blocked?: boolean }>;
  onStepClick?: (id: string) => void;
}> = ({ steps, onStepClick }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
    {steps.map((step, idx) => {
      const bg = step.active
        ? 'var(--nexvra-info-bg, #EFF6FF)'
        : step.completed
          ? 'var(--nexvra-success-bg, #ECFDF5)'
          : step.blocked
            ? 'var(--nexvra-warning-bg, #FFFBEB)'
            : 'var(--nexvra-surface-alt, #F8FAFC)';
      const border = step.active
        ? '#2563EB'
        : step.completed
          ? '#16A34A'
          : step.blocked
            ? '#D97706'
            : 'var(--nexvra-border, #E2E8F0)';
      const color = step.active
        ? 'var(--nexvra-info-text, #1D4ED8)'
        : step.completed
          ? 'var(--nexvra-success-text, #15803D)'
          : step.blocked
            ? 'var(--nexvra-warning-text, #92400E)'
            : 'var(--nexvra-text-muted, #64748B)';
      return (
        <button
          key={step.id}
          type="button"
          onClick={() => onStepClick?.(step.id)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 12px',
            borderRadius: 999,
            border: `1px solid ${border}`,
            background: bg,
            color,
            fontSize: 12,
            fontWeight: 600,
            cursor: onStepClick ? 'pointer' : 'default'
          }}
        >
          <span>{step.completed ? '✓' : idx + 1}</span>
          <span>{step.label}</span>
        </button>
      );
    })}
  </div>
);
