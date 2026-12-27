import React, { useState } from 'react';
import type { RunDetail } from '../../types';

interface VentureCoreSchematicProps {
  run: RunDetail | null;
  currentAgent: string | null;
  isRunning: boolean;
  isSample: boolean;
  onInspectStage?: (stageKey: string) => void;
}

const CHAMBERS = [
  {
    key: 'pitch',
    label: 'Pitch Synthesis',
    short: 'PITCH',
    role: '16:9 Narrative & Ask',
    targetSection: 'deliverables',
  },
  {
    key: 'architecture',
    label: 'Cloud Architect',
    short: 'ARCH',
    role: 'System Stack & Run Rate',
    targetSection: 'deliverables',
  },
  {
    key: 'prd',
    label: 'PRD Chamber',
    short: 'PRD',
    role: '8-Week MVP Boundaries',
    targetSection: 'prd',
  },
  {
    key: 'market',
    label: 'Market Intake',
    short: 'MARKET',
    role: 'TAM / SAM & Citations',
    targetSection: 'market',
  },
];

export const VentureCoreSchematic: React.FC<VentureCoreSchematicProps> = ({
  run,
  currentAgent,
  isRunning,
  isSample,
  onInspectStage,
}) => {
  const [focusedIdx, setFocusedIdx] = useState<number>(1);
  const focused = CHAMBERS[focusedIdx] || CHAMBERS[0];

  const monthlyUsd = run?.architecture?.monthly_cost_estimate?.total_usd;
  const wholeMonthly = monthlyUsd == null ? '—' : '$' + monthlyUsd.toFixed(2).split('.')[0];
  const decMonthly = monthlyUsd == null ? '' : monthlyUsd.toFixed(2).slice(-3);
  const scoresMap = run?.scores || {};
  const focusedScores = scoresMap[focused.key];
  const latestGateScore = focusedScores?.at(-1);

  const statusText = isRunning
    ? 'Synthesizing'
    : run?.status === 'awaiting_approval'
    ? 'Awaiting gate'
    : isSample
    ? 'Benchmark core'
    : run?.status === 'completed'
    ? 'Generated report'
    : 'Standby';

  const cycleChamber = (dir: -1 | 1) => {
    setFocusedIdx((prev) => (prev + dir + CHAMBERS.length) % CHAMBERS.length);
  };

  const isChamberLit = (key: string): boolean => {
    if (!run) return key === focused.key;
    if (isRunning && currentAgent?.includes(key)) return true;
    if (key === 'market' && Boolean(run.market)) return true;
    if (key === 'prd' && Boolean(run.prd)) return true;
    if (key === 'architecture' && Boolean(run.architecture)) return true;
    if (key === 'pitch' && Boolean(run.pitch)) return true;
    return key === focused.key;
  };

  return (
    <div className="bento-card core-schematic-card">
      {/* Top Status Pill */}
      <div
        className="telemetry-pill"
        style={{ padding: '6px 14px', borderRadius: '12px', zIndex: 10 }}
      >
        <span style={{ fontWeight: 500, fontSize: '12.5px' }}>{statusText}</span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke={isRunning ? 'var(--telemetry-amber-bright)' : 'var(--text-secondary)'}
          strokeWidth="2"
          strokeLinecap="round"
          className={isRunning ? 'anim-spin-slow' : ''}
        >
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
        </svg>
      </div>

      {/* Responsive Central Isometric Venture Core Assembly */}
      <div
        className="anim-float-core"
        style={{
          position: 'relative',
          width: 'min(245px, 64vw)',
          aspectRatio: '250 / 285',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '4px 0',
        }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 250 295"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{ filter: 'drop-shadow(0 18px 24px rgba(17, 24, 39, 0.14))' }}
        >
          <defs>
            <linearGradient id="casingLight" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DCE0E7" />
            </linearGradient>
            <linearGradient id="casingSide" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#CFD4DC" />
              <stop offset="100%" stopColor="#B4BCC7" />
            </linearGradient>
            <linearGradient id="amberCore" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="50%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>
            <linearGradient id="indigoCore" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#818CF8" />
              <stop offset="100%" stopColor="#4F5EF0" />
            </linearGradient>
          </defs>

          {/* Bottom Pedestal Flange */}
          <path d="M125 276 L190 245 L125 214 L60 245 Z" fill="#C4CBD5" stroke="#9AA3AF" strokeWidth="1" />
          <path d="M60 245 L125 276 L125 286 L60 255 Z" fill="#9FA7B4" />
          <path d="M190 245 L125 276 L125 286 L190 255 Z" fill="#7D8593" />

          {/* Vertical Plasma Core Shaft */}
          <rect
            x="105"
            y="64"
            width="40"
            height="194"
            rx="8"
            fill="url(#amberCore)"
            opacity={isRunning ? '0.95' : '0.84'}
          />
          <line
            x1="125"
            y1="252"
            x2="125"
            y2="70"
            stroke="#FFFBEB"
            strokeWidth="2.5"
            strokeLinecap="round"
            className={isRunning ? 'anim-conduit-flow' : ''}
            opacity="0.88"
          />

          {/* 4 Interactive Isometric Chambers */}
          {CHAMBERS.map((ch, idx) => {
            const topY = 54 + idx * 45;
            const lit = isChamberLit(ch.key);
            const isSelected = idx === focusedIdx;
            return (
              <g
                key={ch.key}
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setFocusedIdx(idx);
                  onInspectStage?.(ch.targetSection);
                }}
              >
                <path
                  d={`M72 ${topY + 14} L106 ${topY + 30} L106 ${topY + 64} L72 ${topY + 48} Z`}
                  fill="url(#casingLight)"
                  stroke={isSelected ? '#6675FF' : '#AEB6C2'}
                  strokeWidth={isSelected ? '1.6' : '0.9'}
                />
                <path
                  d={`M144 ${topY + 30} L178 ${topY + 14} L178 ${topY + 48} L144 ${topY + 64} Z`}
                  fill="url(#casingSide)"
                  stroke={isSelected ? '#6675FF' : '#949CA8'}
                  strokeWidth={isSelected ? '1.6' : '0.9'}
                />
                <rect
                  x="110"
                  y={topY + 26}
                  width="30"
                  height="20"
                  rx="4"
                  fill={lit ? 'url(#amberCore)' : '#E5E7EB'}
                  opacity={lit ? '0.92' : '0.45'}
                  stroke="rgba(255,255,255,0.75)"
                  strokeWidth="1"
                />
                <text
                  x="125"
                  y={topY + 39}
                  textAnchor="middle"
                  fill={lit ? '#FFFFFF' : '#646B73'}
                  fontSize="7.5"
                  fontWeight="700"
                  fontFamily="Geist Mono, monospace"
                >
                  {ch.short}
                </text>
              </g>
            );
          })}

          {/* Crown Aperture */}
          <path d="M125 22 L182 48 L125 74 L68 48 Z" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.2" />
          <path d="M125 31 L162 48 L125 65 L88 48 Z" fill="#1E293B" />
          <ellipse cx="125" cy="48" rx="16" ry="7.5" fill={isRunning ? 'url(#amberCore)' : 'url(#indigoCore)'} />
          <ellipse cx="125" cy="47" rx="9" ry="4" fill="#FFFFFF" opacity="0.65" />

          {/* Side Stabilizer Arm */}
          <path d="M174 138 L194 148 L194 210 L174 200 Z" fill="#D5DBE4" stroke="#9AA3AF" strokeWidth="1" />
          <rect x="180" y="158" width="8" height="34" rx="3" fill="#334155" />

          {/* Telemetry Hotspot Leader Pin */}
          <line x1="160" y1={75 + focusedIdx * 45} x2="212" y2={75 + focusedIdx * 45} stroke="rgba(20,22,25,0.28)" strokeWidth="1" />
          <circle cx="160" cy={75 + focusedIdx * 45} r="4" fill="#FFFFFF" stroke="var(--telemetry-indigo)" strokeWidth="2" />
          <circle
            cx="160"
            cy={75 + focusedIdx * 45}
            r="8"
            fill="none"
            stroke="var(--telemetry-indigo)"
            strokeWidth="1.5"
            className="anim-radar-ring"
            style={{ transformOrigin: `160px ${75 + focusedIdx * 45}px` }}
          />
        </svg>
      </div>

      {/* Desktop / Tablet Floating Left Lower Callout */}
      <div
        className="floating-callout core-floating-desktop"
        style={{
          position: 'absolute',
          left: '14px',
          bottom: '16px',
          minWidth: '124px',
          zIndex: 8,
        }}
      >
        <span className="t-micro" style={{ display: 'block', marginBottom: '2px' }}>
          Cloud run rate
        </span>
        <div className="flex-row items-end tabular">
          <span style={{ fontSize: '21px', fontWeight: 600, lineHeight: 1.05, color: 'var(--text-primary)' }}>
            {wholeMonthly}
          </span>
          <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '1px' }}>
            {decMonthly}
          </span>
          <span className="t-micro" style={{ marginLeft: '3px', marginBottom: '2px' }}>/mo</span>
        </div>
      </div>

      {/* Desktop / Tablet Floating Right Callout */}
      <div
        className="floating-callout core-floating-desktop"
        style={{
          position: 'absolute',
          right: '36px',
          top: `${Math.min(225, 82 + focusedIdx * 34)}px`,
          padding: '8px 12px',
          zIndex: 8,
          transition: 'top 320ms var(--ease-base)',
          cursor: 'pointer',
        }}
        onClick={() => onInspectStage?.(focused.targetSection)}
        title={`Click to open ${focused.label}`}
      >
        <span className="t-micro" style={{ display: 'block', fontSize: '10px' }}>
          {focused.label}
        </span>
        <div className="flex-row items-end tabular">
          <span style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.1 }}>
            {latestGateScore?.toFixed(2) ?? '—'}
          </span>
          <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--telemetry-indigo)', marginLeft: '4px', marginBottom: '1px' }}>
            /10
          </span>
        </div>
      </div>

      {/* Right Edge Vertical Stepper Pill */}
      <div
        style={{
          position: 'absolute',
          right: '10px',
          top: '50%',
          transform: 'translateY(-50%)',
          backgroundColor: 'rgba(255,255,255,0.88)',
          border: '1px solid var(--border-default)',
          borderRadius: '9999px',
          padding: '4px 2px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          boxShadow: 'var(--shadow-pill)',
          zIndex: 10,
        }}
      >
        <button
          type="button"
          onClick={() => cycleChamber(-1)}
          aria-label="Inspect previous chamber"
          style={{
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            color: 'var(--text-secondary)',
            fontSize: '10px',
            padding: '3px 5px',
          }}
        >
          ▲
        </button>
        <button
          type="button"
          onClick={() => cycleChamber(1)}
          aria-label="Inspect next chamber"
          style={{
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            color: 'var(--text-secondary)',
            fontSize: '10px',
            padding: '3px 5px',
          }}
        >
          ▼
        </button>
      </div>

      {/* Phone-Friendly Docked Callout HUD (Prevents SVG Overlap Below 540px) */}
      <div className="core-hud-mobile-row">
        <div className="bento-inner" style={{ backgroundColor: '#FFFFFF' }}>
          <span className="t-micro" style={{ display: 'block' }}>Cloud run rate</span>
          <div className="flex-row items-baseline tabular">
            <span style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>
              {wholeMonthly}{decMonthly}
            </span>
            <span className="t-micro" style={{ marginLeft: '3px' }}>/mo</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onInspectStage?.(focused.targetSection)}
          className="bento-inner"
          style={{ backgroundColor: '#FFFFFF', textAlign: 'left', cursor: 'pointer' }}
        >
          <span className="t-micro" style={{ display: 'block' }}>{focused.label}</span>
          <div className="flex-row items-baseline tabular">
            <span style={{ fontSize: '18px', fontWeight: 600, color: 'var(--telemetry-indigo)' }}>
              {latestGateScore?.toFixed(2) ?? '—'}
            </span>
            <span className="t-micro" style={{ marginLeft: '3px' }}>/10</span>
          </div>
        </button>
      </div>

      {/* Bottom Chamber Role Caption */}
      <div className="flex-row items-center justify-end" style={{ width: '100%', zIndex: 5, marginTop: '4px' }}>
        <span className="t-micro font-mono" style={{ color: 'var(--text-muted)' }}>
          {focused.role}
        </span>
      </div>
    </div>
  );
};
