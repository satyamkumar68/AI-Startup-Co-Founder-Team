import type { RunMode, RunOptions } from '../../types';
import React, { useState } from 'react';
import type { ActivityLogItem, ModelCatalog, RunDetail } from '../../types';
import { getLlmApiKey, setLlmApiKey } from '../../services/api';

interface ChatWorkspaceProps {
  runMode: RunMode;
  onChangeMode: (mode: RunMode) => void;
  research: RunOptions;
  onResearch: (options: RunOptions) => void;
  onSample: () => void;
  idea: string;
  onChangeIdea: (val: string) => void;
  modelCatalog: ModelCatalog | null;
  selectedModel: string;
  onChangeModel: (val: string) => void;
  isRunning: boolean;
  isSubmitting: boolean;
  run: RunDetail | null;
  activityLog: ActivityLogItem[];
  onLaunch: () => void;
  onCancel: () => void;
  onFollowUp: (note: string) => void;
  onExport: (format: 'pdf' | 'pptx' | 'md' | 'csv') => void;
  onOpenSection: (section: 'overview' | 'market' | 'prd' | 'debate' | 'deliverables') => void;
  onApproveHitl?: () => void;
  onRejectHitl?: () => void;
}

const STARTER_CHIPS = [
  { label: 'Dental Voice AI', prompt: 'Voice AI receptionist for dental clinics that books appointments into EHR' },
  { label: 'Cloud Cost Agent', prompt: 'Continuous cloud cost reduction agent that opens PRs for idle AWS resources' },
  { label: 'AI Exam Tutor', prompt: 'Personalized exam tutor for high school students based on past curriculum papers' },
];

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  idea,
  onChangeIdea,
  modelCatalog,
  research, onResearch, onSample, runMode, onChangeMode,
  selectedModel,
  onChangeModel,
  isRunning,
  isSubmitting,
  run,
  activityLog,
  onLaunch,
  onCancel,
  onFollowUp,
  onExport,
  onOpenSection,
  onApproveHitl,
  onRejectHitl,
}) => {
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [keyDraft, setKeyDraft] = useState(() => getLlmApiKey());
  const [hasKey, setHasKey] = useState(() => Boolean(getLlmApiKey()));
  const [followUpText, setFollowUpText] = useState('');

  const notes = research.source_notes ?? [];
  const ollamaModels = modelCatalog?.local_ollama || modelCatalog?.ollama_local || [];
  const freeModels = modelCatalog?.free_openrouter || modelCatalog?.openrouter_free || [];
  const flagshipModels = modelCatalog?.flagship || [];

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    setLlmApiKey(keyDraft);
    setHasKey(Boolean(keyDraft.trim()));
    setShowKeyBox(false);
  };

  // Empty state: Google-like centered prompt
  if (!run && !isRunning) {
    return (
      <div
        className="flex-col items-center justify-center anim-fade-up"
        style={{ minHeight: 'calc(100vh - 180px)', padding: '24px 16px' }}
      >
        <div className="flex-col gap-150" style={{ width: '100%', maxWidth: '720px' }}>
          <div className="flex-col items-center gap-50" style={{ textAlign: 'center', marginBottom: '8px' }}>
            <h1 className="t-page-title" style={{ fontSize: '28px', letterSpacing: '-0.02em' }}>
              What startup do you want to build?
            </h1>
            <p className="t-body" style={{ color: 'var(--text-secondary)', maxWidth: '520px' }}>
              {research.profile === 'quick'
                ? 'Get a buyer hypothesis, three risks and a customer experiment. Enable search to look for market evidence instead.'
                : 'Describe who has the problem and what they do today. Get a market assessment, product plan, technical design and pitch.'}
            </p>
          </div>

          <form
            className="bento-card-white flex-col gap-100"
            style={{ padding: '16px', borderRadius: '16px', boxShadow: '0 8px 30px rgba(20,22,25,0.06)' }}
            onSubmit={(e) => {
              e.preventDefault();
              onLaunch();
            }}
          >
            <label className="flex-col gap-50">Research depth
              <select className="console-input" value={research.profile} onChange={e => onResearch({ ...research, profile: e.target.value as RunOptions['profile'] })}>
                <option value="quick">Quick · market and risks</option>
                <option value="standard">Standard · full agent team</option>
                <option value="deep">Deep · extended research</option>
              </select>
            </label>
            <textarea
              aria-label="Startup idea"
              rows={3}
              className="console-input"
              value={idea}
              onChange={(e) => onChangeIdea(e.target.value)}
              maxLength={500}
              disabled={isSubmitting}
              placeholder="e.g., AI receptionist for dental clinics that triages emergencies and syncs with EHR..."
              style={{ border: 'none', boxShadow: 'none', padding: '4px', fontSize: '15px', resize: 'none' }}
            />

            <details>
              <summary style={{cursor:'pointer'}}>Model and review settings · {selectedModel || 'Server default'}</summary>
              <div className="flex-row items-center gap-75 flex-wrap">
                <select
                  className="console-input"
                  aria-label="Generation model"
                  value={selectedModel}
                  onChange={(e) => onChangeModel(e.target.value)}
                  style={{ width: 'auto', minWidth: '175px', padding: '5px 10px', fontSize: '12.5px' }}
                >
                  <option value="">Server default</option>
                  <optgroup label="Local Ollama (Free)">
                    {ollamaModels.length > 0 ? (
                      ollamaModels.map((m) => (
                        <option key={m.id} value={m.id}>{m.name || m.id}</option>
                      ))
                    ) : (
                      <option disabled value="unavailable">No local models found</option>
                    )}
                  </optgroup>
                  {freeModels.length > 0 && (
                    <optgroup label="OpenRouter (Free)">
                      {freeModels.map((m) => (
                        <option key={m.id} value={m.id}>{m.name || m.id}</option>
                      ))}
                    </optgroup>
                  )}
                  {flagshipModels.length > 0 && (
                    <optgroup label="Cloud Flagship (API Key)">
                      {flagshipModels.map((m) => (
                        <option key={m.id} value={m.id}>{m.name || m.id}</option>
                      ))}
                    </optgroup>
                  )}
                </select>

                {!modelCatalog?.local_only && <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setShowKeyBox((v) => !v)}
                  style={{
                    fontSize: '12px',
                    border: '1px solid var(--border-default)',
                    color: hasKey ? 'var(--telemetry-emerald)' : 'var(--text-secondary)',
                  }}
                >
                  {hasKey ? 'API Key Active' : '+ Add API Key'}
                </button>}
              </div>

            {!modelCatalog?.local_only && showKeyBox && (
              <div
                className="flex-row items-center gap-75 flex-wrap"
                style={{ padding: '10px', backgroundColor: '#F8FAFC', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}
              >
                <input
                  type="password"
                  className="console-input font-mono"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="Paste Gemini, OpenAI, or OpenRouter key (memory only)..."
                  style={{ flex: '1 1 220px', fontSize: '12px', padding: '6px 10px' }}
                />
                <button type="button" className="btn btn-sm btn-primary" onClick={handleSaveKey}>
                  Save
                </button>
                {hasKey && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      setKeyDraft('');
                      setLlmApiKey('');
                      setHasKey(false);
                      setShowKeyBox(false);
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
              {research.profile !== 'quick' && <>
                <label className="flex-col gap-50">Pipeline mode
                  <select className="console-input" value={runMode} onChange={e => onChangeMode(e.target.value as RunMode)}>
                    <option value="multi_debate">Specialists with debate</option>
                    <option value="multi_no_debate">Specialists without debate</option>
                    <option value="single_agent">Single pass without reviews</option>
                  </select>
                </label>
                {runMode !== 'single_agent' && <label className="flex-col gap-50">Review threshold · {research.score_threshold ?? 7}/10
                  <input type="range" min="1" max="10" value={research.score_threshold ?? 7} onChange={e => onResearch({...research, score_threshold: Number(e.target.value)})} />
                </label>}
                {runMode === 'multi_debate' && <label className="flex-col gap-50">Maximum debate rounds (local models run at most one)
                  <select className="console-input" value={modelCatalog?.local_only ? Math.min(research.debate_rounds ?? 1, 1) : research.debate_rounds ?? 2} onChange={e => onResearch({...research, debate_rounds: Number(e.target.value)})}>
                    {(modelCatalog?.local_only ? [0, 1] : [0, 1, 2]).map(n => <option key={n}>{n}</option>)}
                  </select>
                </label>}
              </>}
            </details>
            {research.profile === 'standard' && runMode !== 'single_agent' && !research.web_search && !research.enable_human_review &&
              <small>Local specialists research your notes, review the product and design, and write the pitch. Without sources, market findings are hypotheses. Scores are model judgments.</small>}
            {modelCatalog?.local_only ? <small>Local only · Ollama on this computer · Web search off</small> : <>
            <label><input type="checkbox" checked={!!research.web_search} onChange={e => onResearch({ ...research, web_search: e.target.checked })} /> Send idea and context to web search {research.profile === 'deep' && 'and fetch public pages'}</label>
            <small>Cloud models receive your idea and may incur charges. With search off, treat all market figures as assumptions.
              {research.profile === 'deep' && !research.web_search && ' Enable search for pricing and customer complaint queries.'}
            </small></>}
            <details>
              <summary style={{ cursor: 'pointer' }}>Customer, geography and constraints</summary>
              {(['industry', 'customer', 'geography', 'problem', 'business_model', 'constraints'] as const).map((field, i) =>
                <label className="flex-col gap-50" key={field}>{['Industry', 'Target customer', 'Market or region', 'Problem to solve', 'Business model', 'Constraints'][i]}
                  <input className="console-input" maxLength={[80, 120, 80, 160, 100, 160][i]} value={research[field] ?? ''} onChange={e => onResearch({ ...research, [field]: e.target.value })} />
                </label>)}
              {research.profile !== 'quick' && <label><input type="checkbox" checked={!!research.enable_human_review} onChange={e => onResearch({ ...research, enable_human_review: e.target.checked })} /> Pause for my product review</label>}
            </details>
            <details>
              <summary style={{cursor:'pointer'}}>Use your own sources offline ({notes.length}/3)</summary>
              <p className="t-body">Select a local Ollama model and Quick or Standard with web search and approval off. Public excerpts are saved with this run and help shape hypotheses. The analyst checks quotations against your text. Links stay offline and claims remain unverified.</p>
              {notes.map((note, index) => (
                <fieldset key={index} className="flex-col gap-50" style={{minWidth: 0}}>
                  <legend>Source {index + 1}</legend>
                  <label>Public HTTPS link
                    <input type="url" required pattern="https://.+" maxLength={512} className="console-input" value={note.url}
                      onChange={e => onResearch({...research, source_notes: notes.map((n, i) => i === index ? {...n, url: e.target.value} : n)})} />
                  </label>
                  <label>Excerpt (12–600 characters)
                    <textarea className="console-input" rows={3} required minLength={12} maxLength={600} value={note.excerpt}
                      onChange={e => onResearch({...research, source_notes: notes.map((n, i) => i === index ? {...n, excerpt: e.target.value} : n)})} />
                  </label>
                  <button type="button" className="btn btn-ghost" onClick={() => onResearch({...research, source_notes: notes.filter((_, i) => i !== index)})}>Remove source {index+1}</button>
                </fieldset>
              ))}
              {notes.length < 3 && <button type="button" className="btn btn-secondary" onClick={() => onResearch({...research, source_notes: [...notes, {url:'', excerpt:''}]})}>Add source</button>}
            </details>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting || idea.trim().length < 10}>
              {isSubmitting ? 'Starting…' : 'Analyze idea'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={onSample}>Explore an offline sample report</button>
          </form>

          <div className="flex-row items-center justify-center gap-75 flex-wrap">
            {STARTER_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ border: '1px solid var(--border-default)', borderRadius: '999px', fontSize: '12px' }}
                onClick={() => onChangeIdea(chip.prompt)}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Active / Completed Run: Clean conversational thread
  return (
    <div className="flex-col gap-150 anim-fade-up" style={{ maxWidth: '860px', margin: '0 auto', width: '100%' }}>
      {/* User Prompt Bubble */}
      <div className="bento-card-white flex-row items-center justify-between gap-100" style={{ padding: '14px 18px' }}>
        <div className="flex-col gap-25">
          <span className="t-micro" style={{ color: 'var(--text-tertiary)' }}>YOUR IDEA</span>
          <span className="t-body" style={{ fontWeight: 500 }}>{run?.idea || idea}</span>
        </div>
        <div className="flex-row items-center gap-75">
          {isRunning && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={onCancel}>
              Stop
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => onOpenSection('overview')}
            style={{ border: '1px solid var(--border-default)' }}
          >
            Inspector
          </button>
        </div>
      </div>

      {/* Live Progress / Latest Event */}
      {isRunning && (
        <div className="bento-card flex-row items-center justify-between gap-100" style={{ padding: '12px 16px' }}>
          <span className="t-body" style={{ color: 'var(--telemetry-indigo)', fontWeight: 500 }}>
            {activityLog[activityLog.length - 1]?.title || 'Co-Founder agents are working...'}
          </span>
          <span className="t-micro font-mono">{activityLog.length} events</span>
        </div>
      )}

      {/* HITL Gate */}
      {run?.status === 'awaiting_approval' && onApproveHitl && onRejectHitl && (
        <div className="bento-card-white flex-row items-center justify-between gap-100" style={{ borderColor: 'var(--telemetry-amber)' }}>
          <span className="t-body" style={{ fontWeight: 500 }}>
            PRD is ready for your approval before architecture design.
          </span>
          <div className="flex-row items-center gap-75">
            <button type="button" className="btn btn-sm btn-ghost" onClick={onRejectHitl}>Reject</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={onApproveHitl}>Approve & Continue</button>
          </div>
        </div>
      )}

      {/* Stage 1: Market */}
      {run?.market && (
        <div className="bento-card-white flex-col gap-75">
          <div className="flex-row items-center justify-between">
            <span className="t-section-title">1. Market Research</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onOpenSection('market')}>
              View full report
            </button>
          </div>
          <div className="flex-row gap-150 flex-wrap">
            <span className="t-body"><strong>TAM:</strong> {run.market.tam?.value || '—'}</span>
            <span className="t-body"><strong>SAM:</strong> {run.market.sam?.value || '—'}</span>
            <span className="t-body"><strong>SOM:</strong> {run.market.som?.value || '—'}</span>
            <span className="t-body"><strong>Competitors:</strong> {run.market.competitors?.length ?? 0}</span>
          </div>
        </div>
      )}

      {/* Stage 2: PRD */}
      {run?.prd && (
        <div className="bento-card-white flex-col gap-75">
          <div className="flex-row items-center justify-between">
            <span className="t-section-title">2. MVP Blueprint (PRD)</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onOpenSection('prd')}>
              View full PRD
            </button>
          </div>
          <p className="t-body" style={{ color: 'var(--text-secondary)' }}>
            {run.prd.problem_statement || run.prd.mvp_scope || 'MVP scope generated.'}
          </p>
        </div>
      )}

      {/* Stage 3: Architecture & Pitch */}
      {(run?.architecture || run?.pitch) && (
        <div className="bento-card-white flex-col gap-100">
          <div className="flex-row items-center justify-between">
            <span className="t-section-title">3. Architecture &amp; Pitch Deck</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onOpenSection('deliverables')}>
              Open deliverables
            </button>
          </div>
          {run?.architecture && (
            <p className="t-body" style={{ color: 'var(--text-secondary)' }}>
              Architecture specification ready
              {run?.pitch?.slides?.length ? ` · ${run.pitch.slides.length} pitch slides ready` : ''}
            </p>
          )}
          <div className="flex-row items-center gap-75 flex-wrap">
            {(['pdf', 'pptx', 'md', 'csv'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ border: '1px solid var(--border-default)' }}
                onClick={() => onExport(fmt)}
              >
                Download {fmt.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Follow-up Chat Bar */}
      {!isRunning && (
        <form
          className="bento-card-white flex-row items-center gap-75"
          style={{ padding: '10px 14px', borderRadius: '999px' }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!followUpText.trim()) return;
            onFollowUp(followUpText.trim());
            setFollowUpText('');
          }}
        >
          <input
            type="text"
            className="console-input"
            value={followUpText}
            onChange={(e) => setFollowUpText(e.target.value)}
            placeholder="Ask for changes or steer the next run (e.g. Focus on India pricing)..."
            style={{ border: 'none', boxShadow: 'none', flex: 1, fontSize: '13.5px' }}
          />
          <button type="submit" className="btn btn-sm btn-primary" disabled={!followUpText.trim()} style={{ borderRadius: '999px' }}>
            Send
          </button>
        </form>
      )}
    </div>
  );
};
