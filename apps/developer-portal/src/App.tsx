import React, { useState, useMemo, useEffect, useRef } from 'react';
import { BrandLogo, NonCustodialDisclosureBanner, APP_URLS } from '@nexvrapay/ui';
import { DOC_CATEGORIES, DOC_PAGES, DocCodeBlock } from './docsData';
import { MockSandboxPlayground } from './components/MockSandboxPlayground';

const CodeTabsBlock: React.FC<{ tabs: DocCodeBlock[]; dark: boolean }> = ({ tabs, dark }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const current = tabs[activeIdx] || tabs[0]!;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(current.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div style={{ margin: '14px 0', borderRadius: '8px', overflow: 'hidden', border: `1px solid ${dark ? '#334155' : '#1E293B'}`, background: '#0F172A' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', background: '#1E293B', borderBottom: '1px solid #334155', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
          {tabs.map((tab, idx) => (
            <button
              key={tab.label}
              onClick={() => setActiveIdx(idx)}
              style={{
                padding: '4px 10px',
                fontSize: '12px',
                fontWeight: 600,
                borderRadius: '5px',
                border: 'none',
                cursor: 'pointer',
                background: idx === activeIdx ? '#2563EB' : 'transparent',
                color: idx === activeIdx ? '#FFFFFF' : '#CBD5E1'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          onClick={handleCopy}
          style={{
            padding: '4px 10px',
            fontSize: '11px',
            fontWeight: 600,
            borderRadius: '5px',
            border: '1px solid #475569',
            background: copied ? '#059669' : '#0F172A',
            color: '#F8FAFC',
            cursor: 'pointer'
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre style={{ margin: 0, padding: '14px', color: '#E2E8F0', fontSize: '12.5px', lineHeight: 1.55, overflowX: 'auto', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
        <code>{current.code}</code>
      </pre>
    </div>
  );
};

export default function App() {
  const [dark, setDark] = useState(false);
  const [activePageId, setActivePageId] = useState<string>(() => {
    const hash = window.location.hash.replace(/^#\/?/, '').trim();
    return DOC_PAGES.some((p) => p.id === hash) ? hash : 'introduction';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.replace(/^#\/?/, '').trim();
      if (DOC_PAGES.some((p) => p.id === hash)) {
        setActivePageId(hash);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigateTo = (id: string) => {
    setActivePageId(id);
    window.location.hash = id;
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeIndex = DOC_PAGES.findIndex((p) => p.id === activePageId);
  const activePage = DOC_PAGES[activeIndex >= 0 ? activeIndex : 0]!;
  const prevPage = activeIndex > 0 ? DOC_PAGES[activeIndex - 1] : null;
  const nextPage = activeIndex >= 0 && activeIndex < DOC_PAGES.length - 1 ? DOC_PAGES[activeIndex + 1] : null;

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return DOC_PAGES.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.keywords.some((k) => k.toLowerCase().includes(q)) ||
        p.sections.some((s) => s.heading.toLowerCase().includes(q) || s.body.some((b) => b.toLowerCase().includes(q)))
    );
  }, [searchQuery]);

  const bg = dark ? '#0F172A' : '#F8FAFC';
  const surface = dark ? '#1E293B' : '#FFFFFF';
  const border = dark ? '#334155' : '#E2E8F0';
  const text = dark ? '#F1F5F9' : '#0F172A';
  const muted = dark ? '#94A3B8' : '#475569';
  const accentBg = dark ? '#1E3A8A' : '#EFF6FF';
  const accentText = dark ? '#BFDBFE' : '#1D4ED8';

  return (
    <div style={{ minHeight: '100vh', background: bg, color: text, fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      {/* Header */}
      <header style={{ position: 'sticky', top: 0, zIndex: 30, background: surface, borderBottom: `1px solid ${border}`, padding: '12px 20px' }}>
        <div style={{ maxWidth: '1360px', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              aria-label="Toggle documentation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              style={{ padding: '6px 10px', borderRadius: '6px', border: `1px solid ${border}`, background: bg, color: text, cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
            >
              Menu
            </button>
            <BrandLogo variant="combined" theme={dark ? 'dark' : 'light'} size="sm" />
            <span style={{ fontSize: '12px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: accentBg, color: accentText }}>
              DOCS
            </span>
          </div>

          <div style={{ flex: '1 1 240px', maxWidth: '400px', position: 'relative' }}>
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search docs, endpoints, errors... (Ctrl+K)"
              aria-label="Search documentation"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '8px 12px',
                borderRadius: '8px',
                border: `1px solid ${border}`,
                background: bg,
                color: text,
                fontSize: '13px'
              }}
            />
            {searchQuery.trim() && (
              <div style={{ position: 'absolute', top: '110%', left: 0, right: 0, background: surface, border: `1px solid ${border}`, borderRadius: '8px', boxShadow: '0 10px 25px rgba(0,0,0,0.12)', zIndex: 40, maxHeight: '300px', overflowY: 'auto' }}>
                {searchResults.length === 0 ? (
                  <div style={{ padding: '12px', fontSize: '13px', color: muted }}>
                    No documentation pages matched &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  searchResults.map((res) => (
                    <button
                      key={res.id}
                      onClick={() => {
                        navigateTo(res.id);
                        setSearchQuery('');
                      }}
                      style={{ width: '100%', textAlign: 'left', padding: '10px 12px', border: 'none', borderBottom: `1px solid ${border}`, background: 'transparent', color: text, cursor: 'pointer' }}
                    >
                      <div style={{ fontSize: '13px', fontWeight: 700 }}>{res.title}</div>
                      <div style={{ fontSize: '11px', color: muted }}>{res.category} — {res.summary}</div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <a href={APP_URLS.website} style={{ fontSize: '13px', fontWeight: 600, color: muted, textDecoration: 'none', padding: '6px 8px' }}>
              Website
            </a>
            <a href={APP_URLS.merchantDashboard} style={{ fontSize: '12px', fontWeight: 700, color: '#FFFFFF', background: '#2563EB', textDecoration: 'none', padding: '7px 12px', borderRadius: '6px' }}>
              Dashboard
            </a>
            <button
              onClick={() => setDark((d) => !d)}
              style={{ padding: '6px 10px', borderRadius: '6px', border: `1px solid ${border}`, background: bg, color: text, cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}
            >
              {dark ? 'Light' : 'Dark'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <div style={{ maxWidth: '1360px', margin: '0 auto', display: 'grid', gridTemplateColumns: mobileMenuOpen ? '260px 1fr' : 'minmax(220px, 260px) 1fr', gap: '24px', padding: '24px 20px' }}>
        {/* Sidebar */}
        <aside aria-label="Documentation navigation" style={{ display: 'block', alignSelf: 'start', position: 'sticky', top: '76px', background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '16px' }}>
          <div style={{ padding: '8px 10px', marginBottom: '12px', borderRadius: '6px', background: '#FEF3C7', color: '#92400E', fontSize: '11px', fontWeight: 700, lineHeight: 1.4 }}>
            SDK Status: nexvrapay@0.1.0-beta.1 (pre-release, unpublished on npm)
          </div>
          {DOC_CATEGORIES.map((category) => {
            const pages = DOC_PAGES.filter((p) => p.category === category);
            return (
              <div key={category} style={{ marginBottom: '14px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: muted, marginBottom: '6px', padding: '0 8px' }}>
                  {category}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {pages.map((p) => {
                    const isActive = p.id === activePage.id;
                    return (
                      <button
                        key={p.id}
                        onClick={() => navigateTo(p.id)}
                        style={{
                          textAlign: 'left',
                          padding: '7px 10px',
                          borderRadius: '6px',
                          border: 'none',
                          cursor: 'pointer',
                          fontSize: '13px',
                          fontWeight: isActive ? 700 : 500,
                          background: isActive ? accentBg : 'transparent',
                          color: isActive ? accentText : text
                        }}
                      >
                        {p.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </aside>

        {/* Content */}
        <main style={{ minWidth: 0, background: surface, border: `1px solid ${border}`, borderRadius: '10px', padding: '28px' }}>
          {/* Breadcrumbs */}
          <nav aria-label="Breadcrumb" style={{ fontSize: '12px', color: muted, marginBottom: '12px' }}>
            Docs / {activePage.category} / <span style={{ color: text, fontWeight: 600 }}>{activePage.title}</span>
          </nav>

          <h1 style={{ margin: '0 0 8px 0', fontSize: '26px', fontWeight: 800, color: text }}>{activePage.title}</h1>
          <p style={{ margin: '0 0 22px 0', fontSize: '15px', color: muted, lineHeight: 1.55 }}>{activePage.summary}</p>

          {activePage.sections.map((section) => (
            <section key={section.heading} style={{ marginBottom: '26px' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 10px 0', paddingBottom: '6px', borderBottom: `1px solid ${border}`, color: text }}>
                {section.heading}
              </h2>
              {section.body.map((para, idx) => (
                <p key={idx} style={{ fontSize: '14px', lineHeight: 1.65, color: dark ? '#CBD5E1' : '#334155', margin: '0 0 10px 0' }}>
                  {para}
                </p>
              ))}
              {section.bullets && (
                <ul style={{ margin: '8px 0 12px 0', paddingLeft: '20px', fontSize: '14px', lineHeight: 1.6, color: dark ? '#CBD5E1' : '#334155' }}>
                  {section.bullets.map((b, i) => (
                    <li key={i} style={{ marginBottom: '4px' }}>{b}</li>
                  ))}
                </ul>
              )}
              {section.codeTabs && <CodeTabsBlock tabs={section.codeTabs} dark={dark} />}
              {section.table && (
                <div style={{ overflowX: 'auto', margin: '12px 0' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: bg, borderBottom: `1px solid ${border}` }}>
                        {section.table.headers.map((h) => (
                          <th key={h} style={{ padding: '10px 12px', fontWeight: 700, color: text }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.table.rows.map((row, rIdx) => (
                        <tr key={rIdx} style={{ borderBottom: `1px solid ${border}` }}>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} style={{ padding: '9px 12px', color: dark ? '#CBD5E1' : '#334155', fontFamily: cIdx === 1 && cell.startsWith('/') ? 'monospace' : 'inherit' }}>
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}

          {activePage.showPlayground && (
            <div style={{ marginBottom: '26px' }}>
              <MockSandboxPlayground dark={dark} />
            </div>
          )}

          {activePage.showDownloads && (
            <div style={{ marginBottom: '26px', padding: '18px', borderRadius: '8px', background: bg, border: `1px solid ${border}` }}>
              <h3 style={{ margin: '0 0 10px 0', fontSize: '15px', fontWeight: 700 }}>Downloadable API Specifications</h3>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <a href="/downloads/openapi.json" download style={{ padding: '8px 14px', borderRadius: '6px', background: '#2563EB', color: '#FFFFFF', textDecoration: 'none', fontSize: '13px', fontWeight: 600 }}>
                  Download OpenAPI 3.0.3 JSON
                </a>
                <a href="/downloads/nexvrapay.postman_collection.json" download style={{ padding: '8px 14px', borderRadius: '6px', background: surface, color: text, border: `1px solid ${border}`, textDecoration: 'none', fontSize: '13px', fontWeight: 600 }}>
                  Download Postman Collection
                </a>
                <a href="/downloads/nexvrapay.sandbox.postman_environment.json" download style={{ padding: '8px 14px', borderRadius: '6px', background: surface, color: text, border: `1px solid ${border}`, textDecoration: 'none', fontSize: '13px', fontWeight: 600 }}>
                  Download Sandbox Environment
                </a>
              </div>
            </div>
          )}

          {/* Previous / Next Navigation */}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderTop: `1px solid ${border}`, paddingTop: '18px', marginTop: '24px', flexWrap: 'wrap' }}>
            {prevPage ? (
              <button
                onClick={() => navigateTo(prevPage.id)}
                style={{ padding: '10px 14px', borderRadius: '8px', border: `1px solid ${border}`, background: bg, color: text, cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
              >
                ← {prevPage.title}
              </button>
            ) : <span />}
            {nextPage && (
              <button
                onClick={() => navigateTo(nextPage.id)}
                style={{ padding: '10px 14px', borderRadius: '8px', border: `1px solid ${border}`, background: bg, color: text, cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}
              >
                {nextPage.title} →
              </button>
            )}
          </div>

          <div style={{ marginTop: '28px' }}>
            <NonCustodialDisclosureBanner />
          </div>
        </main>
      </div>
    </div>
  );
}
