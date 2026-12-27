import React, { useState } from 'react';
import type { MarketAnalystOutput, FactCheckReport } from '../../types';
import { FactCheckPanel } from './FactCheckPanel';

interface MarketViewProps {
  market?: MarketAnalystOutput | null;
  factCheck?: FactCheckReport | null;
  initialSubTab?: 'sizing' | 'audit';
}

export const MarketView: React.FC<MarketViewProps> = ({
  market,
  factCheck,
  initialSubTab = 'sizing',
}) => {
  const [subTab, setSubTab] = useState<'sizing' | 'audit'>(initialSubTab);

  return (
    <div className="flex-col gap-200 anim-fade-up">
      {/* Sub-navigation Pill Switcher */}
      <div className="flex-row items-center justify-between flex-wrap gap-100">
        <div
          className="flex-row items-center gap-50"
          style={{
            backgroundColor: 'rgba(255,255,255,0.55)',
            padding: '4px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-default)',
          }}
        >
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'sizing' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setSubTab('sizing')}
          >
            Market Sizing & Competitors
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'audit' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setSubTab('audit')}
          >
            Citation Audit {factCheck ? `(${factCheck.audit_records?.length ?? 0})` : ''}
          </button>
        </div>

        {market?.sources?.length ? (
          <span className="count-pill">{market.sources.length} retrieved links</span>
        ) : null}
      </div>

      {subTab === 'audit' ? (
        <FactCheckPanel factCheck={factCheck} />
      ) : !market ? (
        <div className="bento-card-white flex-col gap-50" style={{ padding: '32px', textAlign: 'center' }}>
          <span className="t-section-title">Market Intelligence Pending</span>
          <span className="t-body">Waiting for Market Analyst agent to synthesize TAM, SAM, SOM, and competitor intel.</span>
        </div>
      ) : (
        <div className="flex-col gap-200">
          {/* TAM / SAM / SOM Mixed-Scale Telemetry Row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '16px' }}>
            {(
              [
                ['TOTAL MARKET (TAM)', market.tam, 'neutral'],
                ['REACHABLE MARKET (SAM)', market.sam, 'indigo'],
                ['YEAR-1 TARGET (SOM)', market.som, 'amber'],
              ] as const
            ).map(([label, metric, tone], idx) => {
              const safeSrc = metric?.source_url && /^https?:\/\//i.test(metric.source_url.trim()) ? metric.source_url.trim() : null;
              const borderTopColor =
                tone === 'amber'
                  ? 'var(--telemetry-amber)'
                  : tone === 'indigo'
                  ? 'var(--telemetry-indigo)'
                  : 'transparent';
              return (
                <div
                  key={idx}
                  className="bento-card flex-col justify-between gap-75"
                  style={{
                    borderTop: borderTopColor !== 'transparent' ? `3px solid ${borderTopColor}` : undefined,
                  }}
                >
                  <div className="flex-row items-center justify-between gap-50">
                    <span className="t-micro" style={{ fontWeight: 600 }}>{label}</span>
                    {metric?.is_assumption && (
                      <span
                        className="font-mono"
                        style={{
                          fontSize: '10px',
                          fontWeight: 600,
                          color: 'var(--telemetry-amber-bright)',
                          backgroundColor: 'var(--telemetry-amber-soft)',
                          padding: '2px 6px',
                          borderRadius: '4px',
                        }}
                      >
                        ASSUMPTION
                      </span>
                    )}
                  </div>

                  <span
                    className="t-kpi-hero"
                    style={{
                      color:
                        tone === 'amber'
                          ? 'var(--telemetry-amber-bright)'
                          : tone === 'indigo'
                          ? 'var(--telemetry-indigo)'
                          : 'var(--text-primary)',
                    }}
                  >
                    {metric?.value || 'N/A'}
                  </span>

                  <div className="flex-col gap-25">
                    {metric?.notes && <span className="t-micro">{metric.notes}</span>}
                    {safeSrc && (
                      <a
                        href={safeSrc}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="t-micro font-mono"
                        style={{
                          color: 'var(--telemetry-indigo)',
                          textDecoration: 'none',
                          wordBreak: 'break-all',
                        }}
                      >
                        ↗ {safeSrc.replace(/^https?:\/\//, '')}
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Competitor Matrix */}
          <div className="bento-card-white flex-col gap-100">
            <div className="flex-row items-center justify-between">
              <span className="t-section-title">Competitor Matrix</span>
              <span className="count-pill">{market.competitors?.length || 0} players</span>
            </div>

            {!market.competitors?.length && <p>No competitor citations were available. Check manual workflows and substitutes during interviews.</p>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: '12px' }}>
              {(market.competitors || []).map((comp, idx) => (
                <div
                  key={idx}
                  className="bento-inner flex-col gap-75"
                  style={{ backgroundColor: '#FAFBFD' }}
                >
                  <div className="flex-row items-center justify-between gap-50">
                    <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>
                      {comp.name}
                    </span>
                    {comp.url && /^https?:\/\//i.test(comp.url.trim()) && (
                      <a
                        href={comp.url.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="t-micro font-mono"
                        style={{ color: 'var(--telemetry-indigo)', textDecoration: 'none' }}
                      >
                        ↗ Site
                      </a>
                    )}
                  </div>
                  <p className="t-micro" style={{ color: 'var(--text-secondary)' }}>
                    {comp.category && <strong>{comp.category} · </strong>}{comp.description}
                  </p>
                  <p>Audience · {comp.audience || 'Unknown'}</p>
                  <p>Reported price · {comp.pricing || 'Unknown'}</p>
                  {comp.differentiation && <p>Difference · {comp.differentiation}</p>}
                  {comp.complaints?.length ? <p>Reported complaints · {comp.complaints.join(', ')}</p> : null}
                  <div className="flex-col gap-25" style={{ paddingTop: '4px', borderTop: '1px solid var(--border-default)' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--telemetry-indigo)' }}>
                      Strengths
                    </span>
                    <span className="t-micro">{(comp.strengths || []).join(', ')}</span>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--telemetry-coral)', marginTop: '4px' }}>
                      Weaknesses
                    </span>
                    <span className="t-micro">{(comp.weaknesses || []).join(', ')}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Trends & Risks Split */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: '16px' }}>
            <div className="bento-card flex-col gap-75">
              <span className="t-section-title">Market Tailwinds</span>
              <ul className="flex-col gap-50 t-body" style={{ paddingLeft: '18px' }}>
                {(market.trends || []).map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>

            <div className="bento-card flex-col gap-75">
              <span className="t-section-title" style={{ color: 'var(--telemetry-coral)' }}>
                Market & Execution Risks
              </span>
              <ul className="flex-col gap-50 t-body" style={{ paddingLeft: '18px' }}>
                {(market.risks || []).map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
