import React from 'react';
import type { ProductManagerOutput } from '../../types';
import { HumanReviewBanner } from './HumanReviewBanner';

interface PrdViewProps {
  prd?: ProductManagerOutput | null;
  awaitingApproval?: boolean;
  pendingPrd?: ProductManagerOutput | null;
  isResumingHitl?: boolean;
  onResumeHitl?: (payload: {
    approved: boolean;
    edited_prd?: ProductManagerOutput | null;
    feedback?: string;
  }) => void;
}

export const PrdView: React.FC<PrdViewProps> = ({
  prd,
  awaitingApproval = false,
  pendingPrd,
  isResumingHitl = false,
  onResumeHitl,
}) => {
  const effectivePrd = pendingPrd || prd;

  return (
    <div className="flex-col gap-200 anim-fade-up">
      {awaitingApproval && effectivePrd && onResumeHitl && (
        <HumanReviewBanner
          prd={effectivePrd}
          isSubmitting={isResumingHitl}
          onResume={onResumeHitl}
        />
      )}

      {!effectivePrd ? (
        <div className="bento-card-white flex-col gap-50" style={{ padding: '32px', textAlign: 'center' }}>
          <span className="t-section-title">Product Blueprint Pending</span>
          <span className="t-body">
            Waiting for Product Manager agent to scope the 8-week MVP backlog and user personas.
          </span>
        </div>
      ) : (
        <div className="flex-col gap-200">
          {/* Problem Statement & MVP Boundary Card */}
          <div className="bento-card-white flex-col gap-100" style={{ borderLeft: '4px solid var(--telemetry-indigo)' }}>
            <span className="font-mono" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--telemetry-indigo)' }}>
              CORE PROBLEM STATEMENT
            </span>
            <p className="t-card-title" style={{ fontSize: '18px' }}>
              {effectivePrd.problem_statement}
            </p>
            <div style={{ paddingTop: '10px', borderTop: '1px solid var(--border-default)' }}>
              <span className="t-micro" style={{ fontWeight: 600 }}>MVP SCOPE BOUNDARY: </span>
              <span className="t-body">{effectivePrd.mvp_scope}</span>
            </div>
          </div>

          {/* Target Personas */}
          <div className="bento-card flex-col gap-100">
            <div className="flex-row items-center justify-between">
              <span className="t-section-title">Target Buyer Personas</span>
              <span className="count-pill">{effectivePrd.personas?.length || 0} profiles</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '12px' }}>
              {(effectivePrd.personas || []).map((p, i) => (
                <div key={i} className="bento-inner flex-col gap-75" style={{ backgroundColor: '#FFFFFF' }}>
                  <div>
                    <span style={{ fontWeight: 600, fontSize: '14.5px', color: 'var(--text-primary)', display: 'block' }}>
                      {p.name}
                    </span>
                    <span className="t-micro" style={{ color: 'var(--telemetry-indigo)', fontWeight: 600 }}>
                      {p.role}
                    </span>
                  </div>
                  <div>
                    <span className="t-micro" style={{ fontWeight: 600 }}>Pain Points: </span>
                    <span className="t-micro" style={{ color: 'var(--text-secondary)' }}>
                      {(p.pain_points || []).join('; ')}
                    </span>
                  </div>
                  {p.goals?.length > 0 && (
                    <div>
                      <span className="t-micro" style={{ fontWeight: 600 }}>Goals: </span>
                      <span className="t-micro" style={{ color: 'var(--text-secondary)' }}>
                        {p.goals.join('; ')}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Feature Backlog */}
          <div className="bento-card-white flex-col gap-100">
            <div className="flex-row items-center justify-between">
              <span className="t-section-title">Prioritized Feature Backlog</span>
              <span className="count-pill">{effectivePrd.features?.length || 0} specs</span>
            </div>

            <div className="flex-col gap-75">
              {(effectivePrd.features || []).map((feat, i) => {
                const isP0 = feat.priority === 'P0';
                const isP1 = feat.priority === 'P1';
                return (
                  <div
                    key={i}
                    className="bento-inner flex-row items-center justify-between gap-100"
                    style={{ backgroundColor: '#FAFBFD' }}
                  >
                    <div className="flex-col gap-25">
                      <span style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-primary)' }}>
                        {feat.name}
                      </span>
                      {feat.description && <span className="t-micro">{feat.description}</span>}
                    </div>
                    <span
                      className="font-mono"
                      style={{
                        padding: '3px 9px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 600,
                        backgroundColor: isP0
                          ? 'var(--telemetry-indigo-soft)'
                          : isP1
                          ? 'var(--telemetry-amber-soft)'
                          : 'rgba(20,22,25,0.06)',
                        color: isP0
                          ? 'var(--telemetry-indigo)'
                          : isP1
                          ? 'var(--telemetry-amber-bright)'
                          : 'var(--text-muted)',
                        flexShrink: 0,
                      }}
                    >
                      {feat.priority}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* User Stories & Success KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: '16px' }}>
            <div className="bento-card flex-col gap-75">
              <span className="t-section-title">Core User Stories</span>
              <ul className="flex-col gap-50 t-body" style={{ paddingLeft: '18px' }}>
                {(effectivePrd.user_stories || []).map((st, idx) => (
                  <li key={idx}>{st}</li>
                ))}
              </ul>
            </div>

            <div className="bento-card flex-col gap-75">
              <span className="t-section-title" style={{ color: 'var(--telemetry-indigo)' }}>
                Success Metrics & KPIs
              </span>
              <ul className="flex-col gap-50 t-body" style={{ paddingLeft: '18px' }}>
                {(effectivePrd.success_metrics || []).map((m, idx) => (
                  <li key={idx}>{m}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
