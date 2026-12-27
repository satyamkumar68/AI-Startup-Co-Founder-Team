import React from 'react';
import type { RunDetail } from '../../types';

interface ModuleInspectorCardProps {
  run: RunDetail | null;
  isRunning: boolean;
  onInspectConfig?: () => void;
}

export const ModuleInspectorCard: React.FC<ModuleInspectorCardProps> = ({
  run,
  isRunning,
  onInspectConfig,
}) => {
  const tokens = run?.telemetry?.tokens?.total ?? run?.total_tokens ?? 0;
  const costUsd = run?.telemetry?.cost_usd ?? run?.total_cost_usd ?? 0.048;
  const latencySec = run?.telemetry?.latency_sec;

  return (
    <div
      className="bento-card flex-col justify-between gap-100"
      style={{ position: 'relative', overflow: 'hidden', cursor: onInspectConfig ? 'pointer' : 'default' }}
      onClick={onInspectConfig}
    >
      {/* Top Row */}
      <div className="flex-row items-center justify-between">
        <h3 className="t-section-title">Module port</h3>
        <span className="count-pill">
          {latencySec ? `${latencySec.toFixed(1)}s sync` : `${run?.debate_messages?.length ?? 0} debate messages`}
        </span>
      </div>

      {/* Dual Telemetry Metrics */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '12px',
          marginTop: '4px',
        }}
      >
        <div>
          <span className="t-micro" style={{ display: 'block' }}>Token volume</span>
          <div className="flex-row items-baseline tabular">
            <span style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>
              {tokens.toLocaleString()}
            </span>
            <span className="t-micro" style={{ marginLeft: '3px' }}>tok</span>
          </div>
        </div>

        <div>
          <span className="t-micro" style={{ display: 'block' }}>Inference drift</span>
          <div className="flex-row items-baseline tabular">
            <span style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>
              ${Number(costUsd).toFixed(3)}
            </span>
            <span className="t-micro" style={{ marginLeft: '3px' }}>usd</span>
          </div>
        </div>
      </div>

      {/* Isometric Rotor Diagram inside Corner Reticles */}
      <div
        className="reticle-box flex-row items-center justify-center"
        style={{
          height: '120px',
          marginTop: '4px',
          padding: '8px',
        }}
      >
        <span className="reticle-corner reticle-tl" />
        <span className="reticle-corner reticle-tr" />
        <span className="reticle-corner reticle-bl" />
        <span className="reticle-corner reticle-br" />

        <svg
          width="138"
          height="112"
          viewBox="0 0 140 112"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          style={{ filter: 'drop-shadow(0 8px 14px rgba(17,24,39,0.12))' }}
        >
          <defs>
            <linearGradient id="rotorMetal" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#CBD2DC" />
            </linearGradient>
            <linearGradient id="rotorCoreGlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FB923C" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>
          </defs>

          {/* Lower Orange Cylinder Base */}
          <path d="M40 74 Q70 96 100 74 L100 106 Q70 120 40 106 Z" fill="url(#rotorCoreGlow)" />
          <ellipse cx="70" cy="74" rx="34" ry="15" fill="#94A3B8" stroke="#64748B" strokeWidth="1" />

          {/* Machined Brushed Aluminum Rotor Ring */}
          <g
            className={isRunning ? 'anim-spin-rotor' : ''}
            style={{ transformOrigin: '70px 62px' }}
          >
            <ellipse cx="70" cy="60" rx="38" ry="18" fill="url(#rotorMetal)" stroke="#94A3B8" strokeWidth="1" />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const x1 = 70 + Math.cos(rad) * 20;
              const y1 = 60 + Math.sin(rad) * 9;
              const x2 = 70 + Math.cos(rad) * 35;
              const y2 = 60 + Math.sin(rad) * 16;
              return (
                <line
                  key={deg}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#64748B"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              );
            })}
          </g>

          {/* Center Spindle Axis */}
          <ellipse cx="70" cy="56" rx="13" ry="6.5" fill="#475569" />
          <rect x="65" y="26" width="10" height="30" rx="2" fill="#E2E8F0" stroke="#64748B" strokeWidth="0.9" />
          <ellipse cx="70" cy="26" rx="5" ry="2.5" fill="#94A3B8" />
          <line x1="70" y1="14" x2="70" y2="25" stroke="#475569" strokeWidth="2.5" strokeLinecap="round" />

          {/* Amber Calibration Marker Badge (▲) */}
          <rect x="63" y="81" width="14" height="12" rx="3" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
          <path d="M70 84 L74 90 L66 90 Z" fill="#F97316" />
        </svg>
      </div>
    </div>
  );
};
