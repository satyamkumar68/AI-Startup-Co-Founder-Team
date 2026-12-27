import React, { useState, useRef, useEffect, useCallback } from 'react';
import { WindowSizeControls, type WindowSizeMode } from './WindowSizeControls';

export type ConsoleSection =
  | 'overview'
  | 'launcher'
  | 'market'
  | 'prd'
  | 'debate'
  | 'deliverables';

export interface ConsoleAlertItem {
  id: string;
  title: string;
  detail?: string;
  tone: 'amber' | 'rose' | 'indigo' | 'emerald';
}

interface ConsoleShellProps {
  activeSection: ConsoleSection;
  onSelectSection: (section: ConsoleSection) => void;
  pageTitle: string;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onLaunchFromSearch: (ideaText: string) => void;
  backendConnected: boolean | null;
  activeModelName: string;
  activeIdeaLabel?: string;
  isRunning?: boolean;
  alerts: ConsoleAlertItem[];
  onDismissAlert?: (id: string) => void;
  onOpenHistory: () => void;
  userEmail?: string | null;
  onSignOut?: () => void;
  onNavigateLanding?: () => void;
  children: React.ReactNode;
}

const RAIL_ITEMS: Array<{
  id: ConsoleSection;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'overview',
    label: 'General overview',
    shortLabel: 'Home',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 20V10" />
        <path d="M10 20V4" />
        <path d="M16 20v-7" />
        <path d="M22 20H2" />
      </svg>
    ),
  },
  {
    id: 'launcher',
    label: 'Thesis & Engine Setup',
    shortLabel: 'Launch',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <circle cx="12" cy="12" r="3" />
        <path d="M12 4v2M12 18v2M4 12h2M18 12h2" />
      </svg>
    ),
  },
  {
    id: 'market',
    label: 'Market & Citation Audit',
    shortLabel: 'Market',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="12" cy="6" rx="7" ry="3" />
        <path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6" />
        <path d="M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6" />
      </svg>
    ),
  },
  {
    id: 'prd',
    label: 'PRD Scope & HITL Gate',
    shortLabel: 'PRD',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M4 10h16" />
        <path d="M10 10v10" />
      </svg>
    ),
  },
  {
    id: 'debate',
    label: 'Peer Debate & CEO Gate',
    shortLabel: 'Debate',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        <path d="M8 10h8M8 13h4" />
      </svg>
    ),
  },
  {
    id: 'deliverables',
    label: 'Architecture, Deck & Exports',
    shortLabel: 'Export',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
];

const FRAME_STORAGE_KEY = 'cofounder_ui_edge_fullscreen';

export const ConsoleShell: React.FC<ConsoleShellProps> = ({
  activeSection,
  onSelectSection,
  pageTitle,
  searchQuery,
  onSearchChange,
  onLaunchFromSearch,
  backendConnected,
  activeModelName,
  activeIdeaLabel,
  isRunning = false,
  alerts,
  onDismissAlert,
  onOpenHistory,
  userEmail,
  onSignOut,
  onNavigateLanding,
  children,
}) => {
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [windowMode, setWindowMode] = useState<WindowSizeMode>(() => {
    try {
      const saved = window.localStorage.getItem(FRAME_STORAGE_KEY);
      if (saved === 'true') return 'maximized';
      if (saved === 'false') return 'standard';
    } catch {
      // Ignore storage access errors
    }
    return typeof window !== 'undefined' && window.innerWidth <= 1440 ? 'maximized' : 'standard';
  });
  const isFullEdge = windowMode === 'maximized';
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(false);

  const alertsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const handleWindowModeChange = useCallback((next: WindowSizeMode) => {
    setWindowMode(next);
    try {
      window.localStorage.setItem(FRAME_STORAGE_KEY, String(next === 'maximized'));
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleFullEdge = useCallback(() => {
    handleWindowModeChange(windowMode === 'maximized' ? 'standard' : 'maximized');
  }, [handleWindowModeChange, windowMode]);

  const toggleNativeFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        handleWindowModeChange('maximized');
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback: if browser/webview blocks native Fullscreen API, still expand edge-to-edge
      toggleFullEdge();
    }
  }, [handleWindowModeChange, toggleFullEdge]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Keyboard shortcut 'f' for rapid Fullscreen toggle when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        toggleNativeFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleNativeFullscreen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length >= 10) {
      onLaunchFromSearch(searchQuery.trim());
    } else {
      onSelectSection('launcher');
    }
  };

  const statusColor =
    backendConnected === true
      ? 'var(--telemetry-indigo)'
      : backendConnected === false
      ? 'var(--telemetry-coral)'
      : 'var(--telemetry-amber)';

  const statusText =
    backendConnected === true
      ? isRunning
        ? 'Pipeline Active'
        : 'Backend Online'
      : backendConnected === false
      ? 'Offline Preview'
      : 'Connecting';

  return (
    <div
      className={`bezel-viewport ${
        isFullEdge || isNativeFullscreen ? 'is-full-edge' : ''
      } ${windowMode === 'compact' ? 'is-compact' : ''} ${
        windowMode === 'minimized' ? 'is-minimized' : ''
      }`}
    >
      <div className="console-shell">
        {/* Top Console Header */}
        <header className="console-header">
          {/* Left: Isometric Cube Logo + Active Section Title */}
          <div className="flex-row items-center gap-100" style={{ minWidth: 0 }}>
            <button
              type="button"
              onClick={() => onSelectSection('overview')}
              title="Return to General overview"
              style={{
                width: 32,
                height: 32,
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: 'var(--text-primary)',
                flexShrink: 0,
              }}
            >
              <svg width="25" height="25" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.35L18.6 8 12 11.65 5.4 8 12 4.35zm-7 5.5l6 3.35v6.45l-6-3.35V9.85zm8 9.8v-6.45l6-3.35v6.45l-6 3.35z" />
              </svg>
            </button>
            <div className="flex-col" style={{ minWidth: 0 }}>
              <h1
                className="t-display-title"
                style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {pageTitle}
              </h1>
              {activeIdeaLabel && (
                <span
                  className="t-micro hide-on-mobile"
                  style={{
                    maxWidth: '280px',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {activeIdeaLabel}
                </span>
              )}
            </div>
          </div>

          {/* Center: Adaptive Search / Quick Thesis Command Bar */}
          <form onSubmit={handleFormSubmit} className="console-search-form">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="var(--text-muted)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0 }}
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Enter startup idea or search runs..."
              style={{
                border: 'none',
                background: 'transparent',
                outline: 'none',
                width: '100%',
                fontSize: '13px',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-primary)',
              }}
            />
            {searchQuery.trim().length >= 10 && (
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                style={{ padding: '3px 9px', fontSize: '11px' }}
              >
                Run ↵
              </button>
            )}
          </form>

          {/* Right Controls: History, Alerts, Fullscreen UI Controls, Profile Pill */}
          <div className="flex-row items-center gap-50" style={{ flexShrink: 0 }}>
            {/* Toggle Bezel Frame vs Edge-to-Edge Full Width (desktop/wide screens) */}
            <button
              type="button"
              onClick={toggleFullEdge}
              title={isFullEdge ? 'Switch to Hardware Bezel Frame' : 'Expand UI to Full Window Width'}
              aria-label={isFullEdge ? 'Switch to Hardware Bezel Frame' : 'Expand UI to Full Window Width'}
              className={`btn btn-sm hide-on-mobile ${isFullEdge ? 'btn-secondary' : 'btn-ghost'}`}
              style={{ width: 32, height: 32, padding: 0, borderRadius: 'var(--radius-md)' }}
            >
              {isFullEdge ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="4" width="16" height="16" rx="3" />
                  <path d="M9 9h6v6H9z" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 3 21 3 21 9" />
                  <polyline points="9 21 3 21 3 15" />
                  <line x1="21" y1="3" x2="14" y2="10" />
                  <line x1="3" y1="21" x2="10" y2="14" />
                </svg>
              )}
            </button>

            {/* Native Screen Fullscreen Toggle (Press F or Click) */}
            <button
              type="button"
              onClick={toggleNativeFullscreen}
              title={isNativeFullscreen ? 'Exit Full Screen (F / Esc)' : 'Full Screen Mode (F)'}
              aria-label={isNativeFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
              className={`btn btn-sm ${isNativeFullscreen ? 'btn-indigo' : 'btn-ghost'}`}
              style={{ width: 32, height: 32, padding: 0, borderRadius: 'var(--radius-md)' }}
            >
              {isNativeFullscreen ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                  <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                  <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                  <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 8V5a2 2 0 0 1 2-2h3" />
                  <path d="M16 3h3a2 2 0 0 1 2 2v3" />
                  <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
                  <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
                </svg>
              )}
            </button>

            {/* User-Controlled Minimize / Compact / Maximize / Fullscreen Controls */}
            <WindowSizeControls
              mode={windowMode}
              onChangeMode={handleWindowModeChange}
              isNativeFullscreen={isNativeFullscreen}
              onToggleFullscreen={toggleNativeFullscreen}
            />

            {/* History Flag Shortcut */}
            <button
              type="button"
              onClick={onOpenHistory}
              title="Open past venture runs"
              aria-label="Open past venture runs"
              className="btn btn-ghost btn-sm"
              style={{ width: 32, height: 32, padding: 0, borderRadius: 'var(--radius-md)' }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                <line x1="4" y1="22" x2="4" y2="15" />
              </svg>
            </button>

            {/* Telemetry Alerts Bell */}
            <div ref={alertsRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setAlertsOpen((o) => !o)}
                title="System telemetry & alerts"
                aria-label="System telemetry alerts"
                className="btn btn-ghost btn-sm"
                style={{ width: 32, height: 32, padding: 0, borderRadius: 'var(--radius-md)', position: 'relative' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {(alerts.length > 0 || backendConnected === false) && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 7,
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      backgroundColor: 'var(--telemetry-coral)',
                      boxShadow: '0 0 0 2px var(--shell-bg)',
                    }}
                  />
                )}
              </button>

              {alertsOpen && (
                <div
                  className="floating-callout flex-col gap-100 anim-fade-up"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '42px',
                    width: 'min(310px, 88vw)',
                    zIndex: 80,
                  }}
                >
                  <div className="flex-row items-center justify-between">
                    <span className="t-subhead" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      Telemetry Alerts
                    </span>
                    <span className="count-pill">{alerts.length}</span>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="t-micro" style={{ color: 'var(--text-secondary)' }}>
                      All subsystems nominal. Backend link: {statusText}.
                    </p>
                  ) : (
                    <div className="flex-col gap-75" style={{ maxHeight: '240px', overflowY: 'auto' }}>
                      {alerts.map((al) => (
                        <div
                          key={al.id}
                          style={{
                            padding: '8px 10px',
                            borderRadius: '8px',
                            backgroundColor: 'var(--surface-card)',
                            border: '1px solid var(--border-default)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: '8px',
                          }}
                        >
                          <div className="flex-col gap-25">
                            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                              {al.title}
                            </span>
                            {al.detail && <span className="t-micro">{al.detail}</span>}
                          </div>
                          {onDismissAlert && (
                            <button
                              type="button"
                              onClick={() => onDismissAlert(al.id)}
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 6px' }}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Engine Identity / Profile Selector Pill */}
            <div ref={profileRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="flex-row items-center gap-75"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.72)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-full)',
                  padding: '4px 10px 4px 4px',
                  cursor: 'pointer',
                  boxShadow: 'var(--shadow-pill)',
                  transition: 'all 200ms var(--ease-base)',
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    backgroundColor: '#141619',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    fontSize: '11px',
                    fontWeight: 600,
                    flexShrink: 0,
                  }}
                >
                  AI
                  <span
                    style={{
                      position: 'absolute',
                      bottom: -1,
                      right: -1,
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      backgroundColor: statusColor,
                      border: '2px solid #FFFFFF',
                    }}
                  />
                </div>
                <div className="flex-col items-start hide-on-mobile" style={{ textAlign: 'left', lineHeight: 1.15 }}>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 500 }}>
                    {statusText}
                  </span>
                  <span
                    style={{
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                      fontWeight: 600,
                      maxWidth: '130px',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {activeModelName || 'Multi-Agent Engine'}
                  </span>
                </div>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {profileOpen && (
                <div
                  className="floating-callout flex-col gap-75 anim-fade-up"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '44px',
                    width: 'min(250px, 85vw)',
                    zIndex: 80,
                  }}
                >
                  {userEmail && (
                    <div
                      className="t-micro font-mono"
                      style={{
                        padding: '4px 6px',
                        borderBottom: '1px solid var(--border-default)',
                        color: 'var(--text-secondary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {userEmail}
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileOpen(false);
                      toggleNativeFullscreen();
                    }}
                  >
                    ⛶ {isNativeFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm hide-on-mobile"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileOpen(false);
                      toggleFullEdge();
                    }}
                  >
                    ◫ {isFullEdge ? 'Use Bezel Frame' : 'Expand Full Width'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileOpen(false);
                      onSelectSection('launcher');
                    }}
                  >
                    ⚙ Configure Model & Pipeline
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenHistory();
                    }}
                  >
                    ◷ Past Venture Runs
                  </button>
                  {onNavigateLanding && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ justifyContent: 'flex-start' }}
                      onClick={() => {
                        setProfileOpen(false);
                        onNavigateLanding();
                      }}
                    >
                      ⌂ Landing Overview
                    </button>
                  )}
                  {onSignOut && (
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      style={{ justifyContent: 'flex-start' }}
                      onClick={() => {
                        setProfileOpen(false);
                        onSignOut();
                      }}
                    >
                      → Sign Out
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Body: Adaptive Left Rail (Bottom Dock on Mobile) + Content Workspace */}
        {windowMode === 'minimized' ? (
          <div className="flex-row items-center justify-between gap-75" style={{ padding: '6px 4px' }}>
            <span className="t-micro font-mono">Studio minimized · {pageTitle}</span>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => handleWindowModeChange('standard')}
            >
              Restore Studio
            </button>
          </div>
        ) : (
        <div className="console-body">
          <aside className="icon-rail" aria-label="Workspace navigation">
            <nav className="icon-rail-group">
              {RAIL_ITEMS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onSelectSection(item.id)}
                    className={`rail-btn ${isActive ? 'active' : ''}`}
                  >
                    {item.icon}
                    <span className="rail-btn-label">{item.shortLabel}</span>
                  </button>
                );
              })}
            </nav>

            <div className="icon-rail-group icon-rail-bottom-utility">
              <button
                type="button"
                title="Past Runs History"
                aria-label="Past Runs History"
                onClick={onOpenHistory}
                className="rail-btn"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <polyline points="12 7 12 12 15 14" />
                </svg>
              </button>
            </div>
          </aside>

          {/* Fluid Workspace Container */}
          <main className="console-workspace">{children}</main>
        </div>
        )}
      </div>
    </div>
  );
};
