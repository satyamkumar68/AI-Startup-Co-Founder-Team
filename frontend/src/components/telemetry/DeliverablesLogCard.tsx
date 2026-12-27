import React from 'react';
import type { RunDetail } from '../../types';
import type { ConsoleSection } from '../shell/ConsoleShell';

interface DeliverablesLogCardProps {
  run: RunDetail | null;
  currentAgent: string | null;
  onSelectDeliverable: (section: ConsoleSection) => void;
}

interface LogEntry {
  key: string;
  title: string;
  subtitle: string;
  confirmed: boolean;
  running: boolean;
  section: ConsoleSection;
  badgeBg: string;
  iconPath: React.ReactNode;
}

export const DeliverablesLogCard: React.FC<DeliverablesLogCardProps> = ({
  run,
  currentAgent,
  onSelectDeliverable,
}) => {
  const entries: LogEntry[] = [
    {
      key: 'market',
      title: 'Market Intelligence',
      subtitle: run?.market
        ? `Draft — TAM ${run.market.tam?.value || 'unknown'}`
        : currentAgent === 'market_analyst'
        ? 'Assessing market inputs...'
        : 'Awaiting Market Analyst',
      confirmed: Boolean(run?.market),
      running: currentAgent === 'market_analyst',
      section: 'market',
      badgeBg: '#27292E',
      iconPath: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F97316" strokeWidth="2">
          <path d="M12 2L2 7l10 5 10-5-10-5z" />
          <path d="M2 17l10 5 10-5" />
          <path d="M2 12l10 5 10-5" />
        </svg>
      ),
    },
    {
      key: 'prd',
      title: 'Product Blueprint (PRD)',
      subtitle: run?.prd
        ? `Draft — ${run.prd.features?.length || 0} scoped features`
        : currentAgent === 'pm'
        ? 'Drafting 8-week MVP...'
        : 'Awaiting Product Manager',
      confirmed: Boolean(run?.prd),
      running: currentAgent === 'pm',
      section: 'prd',
      badgeBg: '#1E293B',
      iconPath: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6675FF" strokeWidth="2">
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M9 12h6M9 8h6M9 16h3" />
        </svg>
      ),
    },
    {
      key: 'architecture',
      title: 'Architecture & Deck',
      subtitle: run?.architecture && run?.pitch
        ? `Draft — ${run.pitch.slides?.length || 0} slides · $${Number(
            run.architecture.monthly_cost_estimate?.total_usd || 0
          ).toFixed(0)}/mo`
        : currentAgent === 'architect' || currentAgent === 'pitch_writer'
        ? 'Synthesizing specs...'
        : 'Awaiting synthesis',
      confirmed: Boolean(run?.architecture && run?.pitch),
      running: currentAgent === 'architect' || currentAgent === 'pitch_writer',
      section: 'deliverables',
      badgeBg: '#2C241E',
      iconPath: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" strokeWidth="2">
          <polygon points="12 2 19 6 19 18 12 22 5 18 5 6 12 2" />
          <line x1="12" y1="22" x2="12" y2="12" />
        </svg>
      ),
    },
  ];

  const sectionCount =
    [run?.market, run?.prd, run?.architecture, run?.pitch].filter(Boolean).length;

  return (
    <div className="bento-card flex-col justify-between gap-100">
      <div className="flex-row items-center justify-between">
        <h3 className="t-section-title">Identification log</h3>
        <span className="count-pill">{sectionCount} sections</span>
      </div>

      <div className="flex-col gap-100" style={{ marginTop: '4px' }}>
        {entries.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelectDeliverable(item.section)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '8px',
              margin: '0 -8px',
              borderRadius: '12px',
              border: '1px solid transparent',
              backgroundColor: 'transparent',
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background-color 180ms ease, border-color 180ms ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.75)';
              e.currentTarget.style.borderColor = 'var(--border-default)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.borderColor = 'transparent';
            }}
          >
            <div className="flex-row items-center gap-100" style={{ minWidth: 0 }}>
              {/* Dark Precision Specimen Thumbnail Square */}
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: '10px',
                  background: `radial-gradient(circle at 30% 30%, #3A3D45 0%, ${item.badgeBg} 100%)`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 3px 8px rgba(0,0,0,0.1)',
                }}
              >
                {item.iconPath}
              </div>

              <div className="flex-col" style={{ minWidth: 0 }}>
                <span
                  style={{
                    fontSize: '13.5px',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {item.title}
                </span>
                <span
                  className="t-micro"
                  style={{
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {item.subtitle}
                </span>
              </div>
            </div>

            {/* Right Status Indicator: Indigo Checkmark Circle or Amber Pulse */}
            {item.confirmed ? (
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  backgroundColor: 'var(--telemetry-indigo)',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  fontSize: '11px',
                  fontWeight: 700,
                  boxShadow: '0 2px 6px rgba(102, 117, 255, 0.35)',
                }}
              >
                ✓
              </span>
            ) : item.running ? (
              <span
                className="anim-spin-slow"
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  border: '2px solid rgba(245, 158, 11, 0.25)',
                  borderTopColor: 'var(--telemetry-amber-bright)',
                  flexShrink: 0,
                }}
              />
            ) : (
              <span
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  border: '1.5px solid rgba(20,22,25,0.16)',
                  flexShrink: 0,
                }}
              />
            )}
          </button>
        ))}
      </div>
    </div>
  );
};
