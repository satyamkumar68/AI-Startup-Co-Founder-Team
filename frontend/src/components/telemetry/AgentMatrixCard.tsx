import type { RunDetail } from '../../types';
import { agentProgress } from '../../services/agentProgress';

export function AgentMatrixCard({run, currentAgent, sample}: {
  run: RunDetail | null;
  currentAgent: string | null;
  sample: boolean;
}) {
  const {steps, reviews, reviewed, single, debate} = agentProgress(run, currentAgent);
  return (
    <section className="bento-card flex-col gap-100" aria-label="Agent activity">
      <div className="flex-row items-center justify-between flex-wrap gap-50">
        <h3 className="t-section-title">Agent activity</h3>
        <span className="count-pill">{sample ? 'Sample' : single ? 'Single pass' : run?.options?.profile ?? 'Report'}</span>
      </div>
      {sample ? <p>Illustrative report. No agents ran.</p> : <>
        {steps.map(step => <div key={step.label} className="flex-row items-center justify-between flex-wrap gap-50">
          <span>{step.label}</span>
          <strong className="t-micro" style={{color: step.active ? 'var(--telemetry-indigo)' : 'var(--text-secondary)'}}>
            {step.status}
          </strong>
        </div>)}
        <p aria-live="polite">{reviewed ? `CEO critic · ${reviews}/4 sections scored` : 'Critic off'} · Debate · {debate}</p>
        {debate === 'Skipped' && run?.options?.profile === 'standard' &&
          <small>No debate was recorded for this report.</small>}
        {single && <small>One model generated the sections together.</small>}
      </>}
    </section>
  );
}
