import type { RunDetail } from '../types';

export function agentProgress(run: RunDetail | null, current: string | null) {
  const quick = run?.options?.profile === 'quick';
  const single = !quick && run?.options?.mode === 'single_agent';
  const reviewed = !quick && !single;
  const finished = run?.status === 'completed' || run?.status === 'needs_review';
  const templated = run?.pitch?.layout === 'validation' ||
    run?.telemetry?.stages?.some(stage => stage.model === 'validation deck template');
  const steps = [
    ['market_analyst', 'Market analyst', 'market'],
    ...quick ? [] : [
      ['pm', 'Product manager', 'prd'],
      ['architect', 'Tech architect', 'architecture'],
      ['pitch_writer', templated ? 'Pitch deck · template' : 'Pitch writer', 'pitch'],
    ],
  ];
  const sections = steps.map(([id, label, key]) => {
    const done = Boolean(run?.[key as 'market' | 'prd' | 'architecture' | 'pitch']);
    const active = current === id || (single && current === 'single_agent');
    const scored = Boolean(run?.scores?.[key]?.length);
    const status = active ? 'Running' : !done ? 'No output' : !reviewed ? 'Saved' :
      scored ? 'Reviewed' : finished ? 'No score' : 'Draft saved';
    return { label, done, active, status, scored };
  });
  const debateRan = !!run?.debate_messages?.length || !!run?.telemetry?.stages?.some(s => s.agent === 'debate');
  const debate = debateRan ? 'Recorded' : current === 'debate' ? 'Running' :
    !reviewed || run?.options?.mode === 'multi_no_debate' || run?.options?.debate_rounds === 0 ?
      'Off' : finished ? 'Skipped' : 'Planned';
  const audit = { label: 'Claim audit', done: !!run?.fact_check, active: current === 'fact_check',
    status: run?.fact_check ? 'Saved' : current === 'fact_check' ? 'Running' : 'No audit', scored: false };
  return { steps: [...sections, audit], debate, reviewed, single,
    reviews: sections.filter(s => s.scored).length };
}
