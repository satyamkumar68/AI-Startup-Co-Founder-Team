import React, { useState } from 'react';
import type { DebateMessage, TelemetryData } from '../../types';

interface DebateViewProps {
  messages: DebateMessage[];
  scores: Record<string, number[]>;
  scoreThreshold: number;
  telemetry?: TelemetryData | null;
}

export const DebateView: React.FC<DebateViewProps> = ({
  messages,
  scores,
  scoreThreshold,
  telemetry,
}) => {
  const [roundFilter, setRoundFilter] = useState<number | 'all'>('all');

  const availableRounds = Array.from(new Set(messages.map((m) => m.round))).sort((a, b) => a - b);
  const visibleMessages =
    roundFilter === 'all' ? messages : messages.filter((m) => m.round === roundFilter);

  return (
    <div className="flex-col gap-200 anim-fade-up">
      {/* CEO Critic Gate Scorecards */}
      <div className="bento-card-white flex-col gap-100">
        <div className="flex-row items-center justify-between flex-wrap gap-100">
          <span className="t-section-title">CEO Critic Quality Gates</span>
          <span className="count-pill">Pass threshold ≥ {scoreThreshold.toFixed(1)}/10</span>
        </div>

        {Object.keys(scores || {}).length === 0 ? (
          <p className="t-body">
            CEO Critic gate scores appear here as each deliverable completes verification.
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
            {Object.entries(scores).map(([target, vals]) => {
              const latest = vals[vals.length - 1];
              const reviews = telemetry?.stages?.filter(s => s.target === target && s.review) ?? [];
              const blockers = reviews.at(-1)?.review?.required_changes ?? [];
              const passed = latest !== undefined && latest >= scoreThreshold && !blockers.length;
              return (
                <div
                  key={target}
                  className="bento-inner flex-col gap-50"
                  style={{
                    backgroundColor: '#FAFBFD',
                    borderTop: `3px solid ${passed ? 'var(--telemetry-indigo)' : 'var(--telemetry-amber-bright)'}`,
                  }}
                >
                  <span className="t-micro font-mono" style={{ textTransform: 'uppercase', fontWeight: 600 }}>
                    {target} gate
                  </span>
                  <div className="flex-row items-baseline gap-25 tabular">
                    <span
                      className="t-kpi-hero"
                      style={{
                        fontSize: '28px',
                        color: passed ? 'var(--telemetry-indigo)' : 'var(--telemetry-amber-bright)',
                      }}
                    >
                      {latest !== undefined ? latest.toFixed(1) : 'N/A'}
                    </span>
                    <span className="t-micro">/ 10</span>
                  </div>
                  <span className="t-micro">
                    {passed ? 'Passed gate' : 'Needs revision'}
                    {vals.length > 1 ? ` · ${vals.map((v) => v.toFixed(1)).join(' → ')}` : ''}
                  </span>
                  {reviews.map(({review, rubric}, index) => <details key={index} style={{overflowWrap:'anywhere'}}>
                    <summary>Review {index + 1} · Model rating {review?.score}/10{review?.required_changes?.length ? " · Changes requested" : ""}</summary>
                    {rubric && <p>{Object.entries(rubric).map(([key, value]) => key + ' ' + value + '/5').join(' · ')}</p>}
                    <p>{review?.strengths?.join(' ')}</p>
                    <p><strong>Concern</strong> · {review?.weaknesses?.join(' ')}</p>
                    {review?.required_changes?.map((change,i) => <p key={i}>Requested change · {change}</p>)}
                  </details>)}
                </div>
              );
            })}
          </div>
        )}

        {telemetry && (
          <div
            className="flex-row items-center justify-between flex-wrap gap-100 font-mono"
            style={{
              paddingTop: '12px',
              marginTop: '6px',
              borderTop: '1px solid var(--border-default)',
              fontSize: '12px',
              color: 'var(--text-secondary)',
            }}
          >
            <span>Prompt Tokens: <strong>{telemetry.tokens?.prompt ?? 0}</strong></span>
            <span>Completion Tokens: <strong>{telemetry.tokens?.completion ?? 0}</strong></span>
            <span>Retries: <strong>{telemetry.retries ?? 0}</strong></span>
            <span>Schema Repairs: <strong>{telemetry.schema_repairs ?? 0}</strong></span>
            <span>Fallbacks: <strong>{telemetry.fallback_count ?? 0}</strong></span>
          </div>
        )}
      </div>

      {/* Cross-Agent Peer Debate Transcript */}
      <div className="bento-card flex-col gap-100">
        <div className="flex-row items-center justify-between flex-wrap gap-100">
          <div>
            <span className="t-section-title">Cross-Agent Peer Debate Transcript</span>
            <p className="t-micro">
              Adversarial critiques and rebuttals exchanged before final deck synthesis.
            </p>
          </div>
          <div className="flex-row items-center gap-50">
            <button
              type="button"
              className={`btn btn-sm ${roundFilter === 'all' ? 'btn-secondary' : 'btn-ghost'}`}
              onClick={() => setRoundFilter('all')}
            >
              All Rounds
            </button>
            {availableRounds.map((r) => (
              <button
                key={r}
                type="button"
                className={`btn btn-sm ${roundFilter === r ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setRoundFilter(r)}
              >
                Round {r}
              </button>
            ))}
          </div>
        </div>

        {visibleMessages.length === 0 ? (
          <div className="bento-inner t-body">
            No peer debate transcript recorded for this run (debate hasn’t started or mode is set to single agent).
          </div>
        ) : (
          <div className="flex-col gap-100">
            {visibleMessages.map((msg, i) => (
              <div key={i} className="bento-card-white flex-col gap-75" style={{ padding: '14px 16px' }}>
                <div className="flex-row items-center justify-between gap-75">
                  <div className="flex-row items-center gap-75">
                    <span style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-primary)' }}>
                      {msg.from_agent}
                    </span>
                    <span className="font-mono t-micro">→</span>
                    <span style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--telemetry-indigo)' }}>
                      {msg.to_agent}
                    </span>
                  </div>
                  <span className="count-pill font-mono">Round {msg.round}</span>
                </div>

                {msg.content.issues && msg.content.issues.length > 0 && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: 'var(--telemetry-coral-soft)',
                      borderRadius: '8px',
                    }}
                  >
                    <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--telemetry-coral)' }}>
                      Critique:{' '}
                    </span>
                    <span className="t-body" style={{ color: 'var(--text-primary)' }}>
                      {msg.content.issues.join(' ')}
                    </span>
                  </div>
                )}

                {msg.content.suggestions && msg.content.suggestions.length > 0 && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: 'var(--telemetry-indigo-soft)',
                      borderRadius: '8px',
                    }}
                  >
                    <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--telemetry-indigo)' }}>
                      Recommendation:{' '}
                    </span>
                    <span className="t-body" style={{ color: 'var(--text-primary)' }}>
                      {msg.content.suggestions.join(' ')}
                    </span>
                  </div>
                )}

                {msg.content.accepted && msg.content.accepted.length > 0 && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: 'var(--telemetry-emerald-soft)',
                      borderRadius: '8px',
                    }}
                  >
                    <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--telemetry-emerald)' }}>
                      Accepted:{' '}
                    </span>
                    {msg.content.accepted.map((change, i) => {
                      if (!change || typeof change !== 'object' || !('before' in change) || !('after' in change)) {
                        return <p key={i}>{typeof change === 'string' ? change : JSON.stringify(change)}</p>;
                      }
                      return <details key={i} style={{overflowWrap:'anywhere'}}>
                        <summary>{String('field' in change ? change.field : 'Revision')}</summary>
                        <p>Before · {JSON.stringify(change.before)}</p>
                        <p>After · {JSON.stringify(change.after)}</p>
                        {'resolution' in change && <p>{String(change.resolution)}</p>}
                      </details>;
                    })}
                  </div>
                )}

                {msg.content.rejected?.map((reason, i) => <p key={i} style={{overflowWrap:'anywhere'}}>
                  Declined · {typeof reason === 'string' ? reason : JSON.stringify(reason)}
                </p>)}
                {(msg.content.summary || msg.content.verdict) && (
                  <div
                    style={{
                      padding: '8px 12px',
                      backgroundColor: 'rgba(20, 22, 25, 0.04)',
                      borderRadius: '8px',
                    }}
                  >
                    <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {msg.content.resolved === false ? 'Open issues' : msg.content.resolved ? 'Resolved' : 'Verdict'} ·{' '}
                    </span>
                    <span className="t-body" style={{ color: 'var(--text-primary)' }}>
                      {msg.content.summary || msg.content.verdict}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
