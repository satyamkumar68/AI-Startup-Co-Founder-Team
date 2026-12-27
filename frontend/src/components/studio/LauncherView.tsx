import React, { useState } from 'react';
import type { ActivityLogItem, ModelCatalog, RunMode } from '../../types';

interface LauncherViewProps {
  idea: string;
  onChangeIdea: (val: string) => void;
  modelCatalog: ModelCatalog | null;
  selectedModel: string;
  onChangeModel: (val: string) => void;
  loadingModels: boolean;
  onRefreshModels: () => void;
  runMode: RunMode;
  onChangeRunMode: (mode: RunMode) => void;
  debateRounds: number;
  onChangeDebateRounds: (r: number) => void;
  scoreThreshold: number;
  onChangeScoreThreshold: (t: number) => void;
  enableHumanReview: boolean;
  onChangeHumanReview: (b: boolean) => void;
  isRunning: boolean;
  isSubmitting: boolean;
  canRerun: boolean;
  onLaunch: () => void;
  onRerun: () => void;
  onCancel: () => void;
  onLoadSample: () => void;
  activityLog: ActivityLogItem[];
}

const SAMPLE_PROMPTS = [
  'Voice AI receptionist for dental clinics that books appointments into EHR',
  'Continuous cloud cost reduction agent that generates pull requests for idle AWS resources',
  'Personalized exam tutor for high school students based on past curriculum papers',
];

const FAQ_ITEMS = [
  {
    q: 'What deliverables are included in every run?',
    a: 'Four synchronized assets: cited TAM/SAM/SOM market report, 8-week MVP PRD, architecture specification with itemized cloud pricing, and a 10–12 slide pitch deck.',
  },
  {
    q: 'How does grounding prevent hallucinated metrics?',
    a: 'Every market number requires an explicit web citation URL or pinned pricing catalog reference. Ungrounded estimates are automatically flagged by the FactCheck node.',
  },
  {
    q: 'Can I pause before architecture design?',
    a: 'Yes. Enable "Pause for Human PRD Review" below to inspect and edit the scoped MVP features before Tech Architect executes.',
  },
];

export const LauncherView: React.FC<LauncherViewProps> = ({
  idea,
  onChangeIdea,
  modelCatalog,
  selectedModel,
  onChangeModel,
  loadingModels,
  onRefreshModels,
  runMode,
  onChangeRunMode,
  debateRounds,
  onChangeDebateRounds,
  scoreThreshold,
  onChangeScoreThreshold,
  enableHumanReview,
  onChangeHumanReview,
  isRunning,
  isSubmitting,
  canRerun,
  onLaunch,
  onRerun,
  onCancel,
  onLoadSample,
  activityLog,
}) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [showProControls, setShowProControls] = useState(false);

  const ollamaModels = modelCatalog?.local_ollama || modelCatalog?.ollama_local || [];
  const freeModels = modelCatalog?.free_openrouter || modelCatalog?.openrouter_free || [];
  const flagshipModels = modelCatalog?.flagship || [];

  const allListedIds = new Set([
    ...ollamaModels.map((m) => m.id),
    ...freeModels.map((m) => m.id),
    ...flagshipModels.map((m) => m.id),
  ]);
  const isCustomModel = Boolean(selectedModel) && !allListedIds.has(selectedModel);
  const [customMode, setCustomMode] = useState(false);

  const appendContextChip = (tag: string) => {
    const base = idea.trim();
    if (!base) {
      onChangeIdea(`${tag} startup: `);
      return;
    }
    if (base.toLowerCase().includes(tag.toLowerCase())) return;
    const next = `${base} (${tag})`;
    if (next.length <= 500) onChangeIdea(next);
  };

  return (
    <div className="flex-col gap-200 anim-fade-up">
      {/* Top 2-Column Split: Venture Thesis Composer + Engine Configuration */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '16px' }}>
        {/* Left: Startup Thesis Input Card */}
        <div className="bento-card-white flex-col justify-between gap-100">
          <div className="flex-row items-center justify-between">
            <span className="t-section-title">Venture Thesis Composer</span>
            <span className="count-pill font-mono">{idea.trim().length}/500</span>
          </div>

          <form
            className="flex-col gap-100"
            onSubmit={(e) => {
              e.preventDefault();
              onLaunch();
            }}
          >
            <textarea
              rows={4}
              className="console-input"
              value={idea}
              onChange={(e) => onChangeIdea(e.target.value)}
              maxLength={500}
              disabled={isRunning || isSubmitting}
              placeholder="Describe your startup idea in 10–500 characters (e.g. Autonomous AI receptionist for independent dental clinics with real-time Dentrix sync)..."
              style={{ resize: 'vertical', minHeight: '96px' }}
            />

            {/* Quick Context Chips (Region & Category) */}
            <div className="flex-row items-center gap-50 flex-wrap">
              <span className="t-micro">Target / Focus:</span>
              {['India', 'US / EU', 'Global', 'B2B SaaS', 'Consumer AI'].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ fontSize: '11px', padding: '3px 8px', backgroundColor: 'rgba(102,117,255,0.08)', color: 'var(--telemetry-indigo)' }}
                  onClick={() => appendContextChip(tag)}
                >
                  + {tag}
                </button>
              ))}
            </div>

            {/* Sample Prompts */}
            <div className="flex-row items-center gap-50 flex-wrap">
              <span className="t-micro">Presets:</span>
              {SAMPLE_PROMPTS.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ fontSize: '11.5px', padding: '4px 8px', backgroundColor: 'rgba(20,22,25,0.03)' }}
                  onClick={() => onChangeIdea(p)}
                >
                  {p.slice(0, 34)}...
                </button>
              ))}
            </div>

            <div className="flex-row items-center justify-between flex-wrap gap-75" style={{ paddingTop: '6px' }}>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={onLoadSample}
                disabled={isRunning}
              >
                Load Benchmark Sample
              </button>

              {isRunning ? (
                <button type="button" className="btn btn-md btn-danger-outline" onClick={onCancel}>
                  Abort Active Run
                </button>
              ) : (
                <div className="flex-row items-center gap-75">
                  {canRerun && (
                    <button
                      type="button"
                      className="btn btn-md btn-secondary"
                      onClick={onRerun}
                      disabled={isSubmitting}
                    >
                      Rerun
                    </button>
                  )}
                  <button type="submit" className="btn btn-md btn-primary" disabled={isSubmitting}>
                    {isSubmitting ? 'Initializing...' : 'Run Venture Engine ↗'}
                  </button>
                </div>
              )}
            </div>
          </form>
        </div>

        {/* Right: Autopilot Summary + Collapsible Pro Controls */}
        <div className="bento-card flex-col justify-between gap-100">
          <div className="flex-row items-center justify-between flex-wrap gap-50">
            <div className="flex-col gap-25">
              <span className="t-section-title">Autopilot Engine</span>
              <span className="t-micro">One-box launch: research, MVP plan, costs & 16:9 deck</span>
            </div>
            <div className="flex-row items-center gap-50">
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={onRefreshModels}
                disabled={loadingModels}
              >
                {loadingModels ? 'Syncing...' : '↻ Sync Models'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setShowProControls((p) => !p)}
              >
                {showProControls ? 'Hide Pro Controls' : '⚙ Pro Controls'}
              </button>
            </div>
          </div>

          {/* Always-visible Model Selector */}
          <div className="flex-col gap-50">
            <label className="flex-col gap-25">
              <span className="t-micro" style={{ fontWeight: 600 }}>SELECT AI MODEL</span>
              <select
                aria-label="Select LLM model"
                className="console-select"
                value={customMode || isCustomModel ? '__custom__' : selectedModel}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    setCustomMode(true);
                  } else {
                    setCustomMode(false);
                    onChangeModel(val);
                  }
                }}
                disabled={isRunning || isSubmitting}
                style={{ width: '100%', padding: '8px 10px' }}
              >
                <option value="">Server Default (.env configuration)</option>
                {ollamaModels.length > 0 && (
                  <optgroup label="Local Ollama">
                    {ollamaModels.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </optgroup>
                )}
                {freeModels.length > 0 && (
                  <optgroup label="OpenRouter (Free Tier)">
                    {freeModels.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </optgroup>
                )}
                {flagshipModels.length > 0 && (
                  <optgroup label="Flagship Cloud">
                    {flagshipModels.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </optgroup>
                )}
                <option value="__custom__">Custom Model ID...</option>
              </select>
            </label>

            {(customMode || isCustomModel) && (
              <input
                type="text"
                className="console-input font-mono"
                value={selectedModel}
                onChange={(e) => onChangeModel(e.target.value)}
                disabled={isRunning || isSubmitting}
                placeholder="e.g. ollama:qwen3:4b or openrouter/deepseek/deepseek-r1:free"
                style={{ fontSize: '12px', padding: '7px 10px' }}
              />
            )}
          </div>

          {!showProControls ? (
            <div className="flex-col gap-75" style={{ paddingTop: '4px' }}>
              <div className="bento-inner flex-col gap-50" style={{ backgroundColor: '#FFFFFF' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  4-Step Autonomous Venture Pipeline
                </span>
                <span className="t-micro" style={{ lineHeight: 1.55 }}>
                  1. Cited Market & Competitor Research → 2. 8-Week MVP Blueprint → 3. Cloud Cost & Architecture → 4. Investor Pitch Deck + Validation Kit.
                </span>
              </div>
              <div className="flex-row items-center gap-50 flex-wrap">
                <span className="count-pill font-mono">Mode: {runMode === 'multi_debate' ? 'Multi-Agent + Debate' : runMode}</span>
                <span className="count-pill font-mono">Gate: {scoreThreshold.toFixed(1)}/10</span>
                <span className="count-pill font-mono">{selectedModel || 'Auto Model'}</span>
              </div>
            </div>
          ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>

            <label className="flex-col gap-25">
              <span className="t-micro" style={{ fontWeight: 600 }}>EXECUTION PROTOCOL</span>
              <select
                className="console-select"
                value={runMode}
                onChange={(e) => onChangeRunMode(e.target.value as RunMode)}
                disabled={isRunning || isSubmitting}
              >
                <option value="multi_debate">Multi-Agent + Peer Debate</option>
                <option value="multi_no_debate">Multi-Agent (Sequential)</option>
                <option value="single_agent">Single-Agent Baseline</option>
              </select>
            </label>

            <label className="flex-col gap-25">
              <span className="t-micro" style={{ fontWeight: 600 }}>DEBATE ROUNDS</span>
              <select
                className="console-select"
                value={debateRounds}
                disabled={runMode !== 'multi_debate' || isRunning}
                onChange={(e) => onChangeDebateRounds(Number(e.target.value))}
              >
                <option value={0}>0 Rounds</option>
                <option value={1}>1 Round</option>
                <option value={2}>2 Rounds (Standard)</option>
              </select>
            </label>

            <label className="flex-col gap-25">
              <span className="t-micro" style={{ fontWeight: 600 }}>
                CEO GATE THRESHOLD ({scoreThreshold.toFixed(1)}/10)
              </span>
              <input
                type="range"
                min={5.0}
                max={9.0}
                step={0.5}
                value={scoreThreshold}
                onChange={(e) => onChangeScoreThreshold(Number(e.target.value))}
                style={{ accentColor: 'var(--telemetry-indigo)', marginTop: '6px' }}
              />
            </label>

            <label className="flex-row items-center gap-75" style={{ cursor: 'pointer', paddingTop: '14px' }}>
              <input
                type="checkbox"
                checked={enableHumanReview}
                onChange={(e) => onChangeHumanReview(e.target.checked)}
                style={{ accentColor: 'var(--telemetry-indigo)', width: 15, height: 15 }}
              />
              <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>
                Pause for Human PRD Review
              </span>
            </label>
          </div>
          )}
        </div>
      </div>

      {/* Live Execution Telemetry Stream + Architecture Reference */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '16px' }}>
        {/* Live Stream */}
        <div className="bento-card-white flex-col gap-100">
          <div className="flex-row items-center justify-between">
            <span className="t-section-title">Real-Time Execution Stream</span>
            <span className="count-pill font-mono">{activityLog.length} events</span>
          </div>

          {activityLog.length === 0 ? (
            <div className="bento-inner t-body">
              Submit a startup thesis above to observe live WebSocket events across Market Analyst, PM, Architect, Debate, and CEO Critic.
            </div>
          ) : (
            <div className="flex-col gap-75" style={{ maxHeight: '300px', overflowY: 'auto' }}>
              {activityLog.map((item) => {
                const borderCol =
                  item.tone === 'amber'
                    ? 'var(--telemetry-amber)'
                    : item.tone === 'indigo'
                    ? 'var(--telemetry-indigo)'
                    : item.tone === 'rose'
                    ? 'var(--telemetry-coral)'
                    : item.tone === 'accent'
                    ? 'var(--telemetry-emerald)'
                    : 'var(--border-strong)';
                return (
                  <div
                    key={item.id}
                    className="bento-inner flex-row items-center justify-between gap-100"
                    style={{ borderLeft: `3px solid ${borderCol}`, backgroundColor: '#FAFBFD', padding: '10px 12px' }}
                  >
                    <div className="flex-col gap-25">
                      <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)' }}>
                        {item.title}
                      </span>
                      {item.detail && <span className="t-micro">{item.detail}</span>}
                    </div>
                    <span className="t-micro font-mono" style={{ whiteSpace: 'nowrap' }}>{item.ts}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Protocol FAQ */}
        <div className="bento-card flex-col gap-100">
          <span className="t-section-title">Engine Protocol Reference</span>
          <div className="flex-col gap-75">
            {FAQ_ITEMS.map((item, idx) => (
              <div
                key={idx}
                className="bento-inner"
                style={{ backgroundColor: '#FFFFFF', padding: '10px 14px' }}
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                    fontSize: '13px',
                  }}
                >
                  <span>{item.q}</span>
                  <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                    {openFaq === idx ? '−' : '+'}
                  </span>
                </button>
                {openFaq === idx && (
                  <p className="t-micro" style={{ marginTop: '6px', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    {item.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
