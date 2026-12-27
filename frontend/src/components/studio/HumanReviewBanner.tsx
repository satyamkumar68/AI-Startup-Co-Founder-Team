import React, { useState } from 'react';
import type { ProductManagerOutput } from '../../types';

interface HumanReviewBannerProps {
  prd: ProductManagerOutput;
  isSubmitting: boolean;
  onResume: (payload: {
    approved: boolean;
    edited_prd?: ProductManagerOutput | null;
    feedback?: string;
  }) => void;
}

export const HumanReviewBanner: React.FC<HumanReviewBannerProps> = ({
  prd,
  isSubmitting,
  onResume,
}) => {
  const [editing, setEditing] = useState(false);
  const [problemStatement, setProblemStatement] = useState(prd.problem_statement || '');
  const [mvpScope, setMvpScope] = useState(prd.mvp_scope || '');
  const [feedback, setFeedback] = useState('');

  const handleApproveAsIs = () => {
    onResume({
      approved: true,
      feedback: feedback.trim() || undefined,
    });
  };

  const handleSubmitWithEdits = () => {
    const updatedPrd: ProductManagerOutput = {
      ...prd,
      problem_statement: problemStatement.trim() || prd.problem_statement,
      mvp_scope: mvpScope.trim() || prd.mvp_scope,
    };
    onResume({
      approved: true,
      edited_prd: updatedPrd,
      feedback: feedback.trim() || 'PRD updated by founder during review gate.',
    });
  };

  return (
    <div
      className="bento-card-white flex-col gap-200 anim-fade-up"
      role="region"
      aria-label="Human-in-the-Loop PRD Review Gate"
      style={{
        borderColor: 'var(--telemetry-amber)',
        background: 'linear-gradient(180deg, rgba(245, 158, 11, 0.08) 0%, #FFFFFF 100%)',
      }}
    >
      <div className="flex-row items-center justify-between flex-wrap gap-100">
        <div className="flex-col gap-25">
          <span className="font-mono" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--telemetry-amber-bright)' }}>
            HUMAN-IN-THE-LOOP CHECKPOINT · PAUSED BEFORE ARCHITECTURE
          </span>
          <h3 className="t-card-title">Review & Approve Product Requirements (PRD)</h3>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={() => setEditing((prev) => !prev)}
          disabled={isSubmitting}
        >
          {editing ? 'Hide PRD Editor' : 'Edit PRD Scope'}
        </button>
      </div>

      {!editing ? (
        <div className="bento-inner flex-col gap-75">
          <div>
            <span className="t-micro" style={{ fontWeight: 600 }}>PROBLEM STATEMENT: </span>
            <span className="t-body" style={{ color: 'var(--text-primary)' }}>{prd.problem_statement}</span>
          </div>
          <div>
            <span className="t-micro" style={{ fontWeight: 600 }}>MVP BOUNDARY: </span>
            <span className="t-body">{prd.mvp_scope}</span>
          </div>
          <div className="flex-row items-center gap-75 flex-wrap" style={{ marginTop: '4px' }}>
            <span className="t-micro" style={{ fontWeight: 600 }}>P0 FEATURES:</span>
            {prd.features
              .filter((f) => f.priority === 'P0')
              .map((f, i) => (
                <span key={i} className="count-pill">{f.name}</span>
              ))}
          </div>
        </div>
      ) : (
        <div className="bento-inner flex-col gap-100">
          <label className="flex-col gap-50">
            <span className="t-micro" style={{ fontWeight: 600 }}>Problem Statement</span>
            <textarea
              rows={2}
              className="console-input"
              value={problemStatement}
              onChange={(e) => setProblemStatement(e.target.value)}
            />
          </label>
          <label className="flex-col gap-50">
            <span className="t-micro" style={{ fontWeight: 600 }}>8-Week MVP Scope Boundary</span>
            <textarea
              rows={2}
              className="console-input"
              value={mvpScope}
              onChange={(e) => setMvpScope(e.target.value)}
            />
          </label>
        </div>
      )}

      <div className="flex-col gap-75">
        <input
          type="text"
          className="console-input"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="Optional guidance for Tech Architect (e.g. 'Use serverless Postgres and keep monthly budget under $100')"
        />
        <div className="flex-row items-center gap-100 flex-wrap">
          <button
            type="button"
            className="btn btn-md btn-indigo"
            onClick={editing ? handleSubmitWithEdits : handleApproveAsIs}
            disabled={isSubmitting}
          >
            {isSubmitting
              ? 'Resuming Pipeline...'
              : editing
              ? 'Save PRD Edits & Continue'
              : 'Approve PRD & Continue to Architecture'}
          </button>
          {editing && (
            <button
              type="button"
              className="btn btn-md btn-secondary"
              onClick={handleApproveAsIs}
              disabled={isSubmitting}
            >
              Approve Without Edits
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
