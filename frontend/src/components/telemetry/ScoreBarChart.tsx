import React, { useState } from 'react';
import type { RunDetail } from '../../types';

interface ScoreBarChartProps {
  run: RunDetail | null;
  isRunning: boolean;
  onViewReport: () => void;
  onSelectBarStage?: (stageKey: string) => void;
}

interface BarDatum {
  key: string;
  label: string;
  value: number;
  section: 'market' | 'prd' | 'deliverables' | 'debate';
  tone: 'neutral' | 'indigo' | 'amber';
}

export const ScoreBarChart: React.FC<ScoreBarChartProps> = ({
  run,
  isRunning,
  onViewReport,
  onSelectBarStage,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const scores = run?.scores || {};
  const getScorePct = (key: string) => (scores[key]?.at(-1) ?? 0) * 10;
  const bars: BarDatum[] = [
    { key: 'market', label: 'Market', value: getScorePct('market'), section: 'market', tone: 'indigo' },
    { key: 'prd', label: 'PRD', value: getScorePct('prd'), section: 'prd', tone: 'neutral' },
    { key: 'architecture', label: 'Arch', value: getScorePct('architecture'), section: 'deliverables', tone: 'neutral' },
    { key: 'debate', label: 'Debate', value: getScorePct('debate'), section: 'debate', tone: 'amber' },
    { key: 'pitch', label: 'Pitch', value: getScorePct('pitch'), section: 'deliverables', tone: 'neutral' },
  ];

  // Dynamically highlight peak bar in Amber and first/grounding bar in Indigo
  const maxVal = Math.max(...bars.map((b) => b.value));
  const rated = bars.filter(b => b.value > 0);
  const avgScore = rated.reduce((sum, b) => sum + b.value, 0) / Math.max(1, rated.length) / 10;
  const avgWhole = Math.floor(avgScore);
  const avgDec = (avgScore - avgWhole).toFixed(2).slice(1); // ".75"

  return (
    <div className="bento-card score-chart-card flex-col justify-between">
      {/* Top Header + Nominal Pill */}
      <div className="flex-row items-start justify-between flex-wrap gap-100">
        <div className="flex-col gap-25">
          <h2 className="t-card-title">Review scores</h2>
          <span className="t-micro" style={{ color: 'var(--text-secondary)' }}>
            Latest critic score per section. A dash means no score.
          </span>
        </div>

        <div className="telemetry-pill" style={{ flexShrink: 0 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: '3px',
              backgroundColor: isRunning ? 'var(--telemetry-amber-bright)' : 'var(--telemetry-indigo)',
            }}
          />
          <span style={{ fontSize: '12px', fontWeight: 500 }}>
            {isRunning ? 'Pipeline active' : run?.status.replaceAll('_', ' ') ?? 'Idle'}
          </span>
        </div>
      </div>

      {/* Main Chart Body: Left Summary Hero + Gradient Top-Capped Bars */}
      <div
        className="flex-row items-end justify-between flex-wrap gap-200"
        style={{ marginTop: '14px', flex: 1 }}
      >
        {/* Left Bottom Hero KPI Anchor ("53.3 kg Average yield" + "View report ↗") */}
        <div
          className="flex-col justify-end gap-100 score-kpi-mobile-row"
          style={{ minWidth: '136px', paddingBottom: '4px' }}
        >
          <div>
            <div className="flex-row items-end tabular">
              <span className="t-kpi-hero">{rated.length ? avgWhole : '—'}</span>
              <span className="t-kpi-dec">{rated.length ? avgDec : ''}</span>
              <span className="t-kpi-unit">/10</span>
            </div>
            <span className="t-micro" style={{ display: 'block', marginTop: '2px' }}>
              Average gate score
            </span>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ alignSelf: 'flex-start', borderRadius: '8px', fontWeight: 600 }}
            onClick={onViewReport}
          >
            View report ↗
          </button>
        </div>

        {/* Right Top-Capped Gradient Bar Area */}
        <div className="score-bars-container">
          {bars.map((bar, idx) => {
            const isPeak = bar.value === maxVal;
            const barTone = isPeak ? 'amber' : bar.key === 'market' ? 'indigo' : 'neutral';
            const heightPct = Math.min(100, bar.value);
            const isHovered = hoveredKey === bar.key;

            const bgGradient =
              barTone === 'amber'
                ? 'linear-gradient(180deg, rgba(245, 158, 11, 0.28) 0%, rgba(245, 158, 11, 0.03) 100%)'
                : barTone === 'indigo'
                ? 'linear-gradient(180deg, rgba(102, 117, 255, 0.24) 0%, rgba(102, 117, 255, 0.02) 100%)'
                : 'linear-gradient(180deg, rgba(255, 255, 255, 0.94) 0%, rgba(255, 255, 255, 0.14) 100%)';

            const topCapColor =
              barTone === 'amber'
                ? '#F59E0B'
                : barTone === 'indigo'
                ? '#6675FF'
                : 'transparent';

            return (
              <div
                key={bar.key}
                className="flex-col items-center justify-end"
                style={{
                  height: '100%',
                  cursor: 'pointer',
                }}
                onMouseEnter={() => setHoveredKey(bar.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => onSelectBarStage?.(bar.section)}
                title={`Click to inspect ${bar.label}`}
              >
                {/* Numeric Label Floating Above Column */}
                <span
                  className="tabular"
                  style={{
                    fontSize: '11.5px',
                    fontWeight: isHovered || isPeak ? 600 : 500,
                    color: isHovered ? 'var(--text-primary)' : 'var(--text-secondary)',
                    marginBottom: '6px',
                    transition: 'color 180ms ease',
                  }}
                >
                  {bar.value ? (bar.value / 10).toFixed(1) : '—'}
                </span>

                {/* Vertical Gradient Bar with Crisp Top Cap */}
                <div
                  className="anim-bar-grow"
                  style={{
                    width: '100%',
                    height: `${heightPct * 0.72}%`,
                    minHeight: '34px',
                    background: bgGradient,
                    borderTop: topCapColor !== 'transparent' ? `2.5px solid ${topCapColor}` : '1px solid rgba(255,255,255,0.9)',
                    borderLeft: '1px solid rgba(255,255,255,0.45)',
                    borderRight: '1px solid rgba(255,255,255,0.45)',
                    borderRadius: '4px 4px 2px 2px',
                    animationDelay: `${idx * 65}ms`,
                    transform: isHovered ? 'translateY(-2px)' : 'none',
                    transition: 'transform 200ms var(--ease-base), filter 200ms ease',
                  }}
                />

                {/* Stage X-Axis Label */}
                <span
                  className="t-micro"
                  style={{
                    marginTop: '8px',
                    color: isHovered ? 'var(--text-primary)' : 'var(--text-muted)',
                    fontWeight: isHovered ? 600 : 500,
                  }}
                >
                  {bar.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
