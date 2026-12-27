import React, { useState, useEffect } from 'react';
import type { TechArchitectOutput, PitchWriterOutput, ProductManagerOutput, MarketAnalystOutput } from '../../types';
import { MermaidRenderer } from './MermaidRenderer';

interface DeliverablesViewProps {
  idea?: string;
  prd?: ProductManagerOutput | null;
  market?: MarketAnalystOutput | null;
  architecture?: TechArchitectOutput | null;
  pitch?: PitchWriterOutput | null;
  canExport: boolean;
  exportingFmt: string | null;
  onExport: (format: 'pdf' | 'pptx' | 'md' | 'csv') => void;
}

export const DeliverablesView: React.FC<DeliverablesViewProps> = ({
  idea,
  prd,
  market,
  architecture,
  pitch,
  canExport,
  exportingFmt,
  onExport,
}) => {
  const [subTab, setSubTab] = useState<'architecture' | 'pitch' | 'validation'>('architecture');
  const [copiedDm, setCopiedDm] = useState(false);
  const [selectedSlide, setSelectedSlide] = useState(0);
  const [pitchViewMode, setPitchViewMode] = useState<'carousel' | 'grid'>('carousel');
  const [showSpeakerNotes, setShowSpeakerNotes] = useState(true);

  const slides = pitch?.slides || [];

  useEffect(() => {
    if (subTab !== 'pitch' || pitchViewMode !== 'carousel' || slides.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedSlide((prev) => (prev + 1) % slides.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedSlide((prev) => (prev - 1 + slides.length) % slides.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [subTab, pitchViewMode, slides.length]);

  const breakdownEntries = Object.entries(architecture?.monthly_cost_estimate?.breakdown || {});
  const maxCostItem = Math.max(1, ...breakdownEntries.map(([, val]) => Number(val) || 0));

  return (
    <div className="flex-col gap-200 anim-fade-up">
      {/* Top Sub-Tabs + Export Action Dock */}
      <div className="flex-row items-center justify-between flex-wrap gap-100">
        <div
          className="flex-row items-center gap-50"
          style={{
            backgroundColor: 'rgba(255,255,255,0.55)',
            padding: '4px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-default)',
          }}
        >
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'architecture' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setSubTab('architecture')}
          >
            Architecture & Cloud Bill
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'pitch' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setSubTab('pitch')}
          >
            16:9 Pitch Deck ({slides.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'validation' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setSubTab('validation')}
          >
            {market?.research?.contrary_case ? 'Pilot plan' : 'Talk to Humans Kit'}
          </button>
        </div>

        {/* Real Backend Export Actions */}
        <div className="flex-row items-center gap-50 flex-wrap">
          <span className="t-micro" style={{ marginRight: '4px' }}>Export package:</span>
          {(['pdf', 'pptx', 'md', 'csv'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              disabled={!canExport || exportingFmt !== null}
              onClick={() => onExport(fmt)}
              className="btn btn-sm btn-secondary font-mono"
              title={canExport ? `Download real ${fmt.toUpperCase()} artifact` : 'Run a live thesis to enable backend exports'}
            >
              {exportingFmt === fmt ? `${fmt.toUpperCase()}...` : `↓ ${fmt.toUpperCase()}`}
            </button>
          ))}
        </div>
      </div>

      {/* Subtab A: Architecture & Cloud Cost */}
      {subTab === 'architecture' && (
        !architecture ? (
          <div className="bento-card-white flex-col gap-50" style={{ padding: '32px', textAlign: 'center' }}>
            <span className="t-section-title">System Architecture Pending</span>
            <span className="t-body">
              Waiting for Tech Architect to produce diagram, stack matrix, and itemized monthly bill.
            </span>
          </div>
        ) : (
          <div className="flex-col gap-200">
            {/* Run-Rate KPI Summary */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
              <div className="bento-card flex-col gap-25" style={{ borderTop: '3px solid var(--telemetry-amber)' }}>
                <span className="t-micro" style={{ fontWeight: 600 }}>PROJECTED MONTHLY CLOUD BILL</span>
                <span className="t-kpi-hero" style={{ color: 'var(--telemetry-amber-bright)' }}>
                  ${Number(architecture.monthly_cost_estimate?.total_usd || 0).toFixed(2)}
                </span>
                <span className="t-micro">
                  {architecture.monthly_cost_estimate?.estimate_unverified
                    ? 'Contains unverified fallback tiers'
                    : 'Pinned from data/cloud_pricing.json'}
                </span>
              </div>

              <div className="bento-card flex-col gap-25" style={{ borderTop: '3px solid var(--telemetry-indigo)' }}>
                <span className="t-micro" style={{ fontWeight: 600 }}>ESTIMATED ANNUAL RUN RATE</span>
                <span className="t-kpi-hero" style={{ color: 'var(--telemetry-indigo)' }}>
                  ${(Number(architecture.monthly_cost_estimate?.total_usd || 0) * 12).toFixed(2)}
                </span>
                <span className="t-micro">MVP baseline projection</span>
              </div>
            </div>

            {/* Mermaid Blueprint */}
            <MermaidRenderer chart={architecture.diagram_mermaid} />

            {/* Itemized Cloud Bill with Telemetry Bars */}
            <div className="bento-card-white flex-col gap-100">
              <span className="t-section-title">Itemized Cloud Bill Breakdown</span>
              <div className="flex-col gap-75">
                {breakdownEntries.map(([name, val], idx) => {
                  const num = Number(val) || 0;
                  const pct = Math.round((num / maxCostItem) * 100);
                  return (
                    <div key={idx} className="flex-col gap-25">
                      <div className="flex-row justify-between t-body" style={{ fontSize: '13px' }}>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{name}</span>
                        <span className="font-mono tabular" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          ${num.toFixed(2)} / mo
                        </span>
                      </div>
                      <div style={{ height: '6px', borderRadius: '9999px', backgroundColor: 'var(--surface-well-subtle)', overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${pct}%`,
                            borderRadius: '9999px',
                            background: idx === 0
                              ? 'linear-gradient(90deg, #F59E0B, #F97316)'
                              : 'linear-gradient(90deg, #818CF8, #6675FF)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              {architecture.monthly_cost_estimate?.assumptions?.length > 0 && (
                <ul className="flex-col gap-25 t-micro" style={{ paddingLeft: '18px', marginTop: '6px' }}>
                  {architecture.monthly_cost_estimate.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              )}
            </div>

            {/* Technology Stack & System Components */}
            <div className="bento-card flex-col gap-100">
              <span className="t-section-title">Technology Stack & Components</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                {(architecture.stack || []).map((item, idx) => (
                  <div
                    key={idx}
                    className="bento-inner flex-col gap-25"
                    style={{ backgroundColor: '#FFFFFF', borderLeft: '3px solid var(--telemetry-indigo)' }}
                  >
                    <span className="t-micro font-mono" style={{ textTransform: 'uppercase' }}>{item.category}</span>
                    <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>
                      {item.technology}
                    </span>
                    <span className="t-micro">{item.justification}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Data Model & Scalability */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: '16px' }}>
              <div className="bento-card-white flex-col gap-75">
                <span className="t-section-title">Schema & Data Model</span>
                <pre
                  className="font-mono t-micro"
                  style={{
                    whiteSpace: 'pre-wrap',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--surface-card)',
                    padding: '12px',
                    borderRadius: '8px',
                  }}
                >
                  {architecture.data_model}
                </pre>
              </div>
              <div className="bento-card-white flex-col gap-75">
                <span className="t-section-title">Scalability & Risks</span>
                <p className="t-body">{architecture.scalability_notes}</p>
                <ul className="flex-col gap-25 t-micro" style={{ paddingLeft: '18px', color: 'var(--telemetry-coral)' }}>
                  {(architecture.risks || []).map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )
      )}

      {/* Subtab B: 16:9 Pitch Deck */}
      {subTab === 'pitch' && (
        slides.length === 0 ? (
          <div className="bento-card-white flex-col gap-50" style={{ padding: '32px', textAlign: 'center' }}>
            <span className="t-section-title">16:9 Pitch Deck Pending</span>
            <span className="t-body">Waiting for Pitch Writer to synthesize investor presentation slides.</span>
          </div>
        ) : (
          <div className="flex-col gap-100">
            <div className="flex-row items-center justify-between flex-wrap gap-75">
              <span className="t-micro font-mono">
                {slides.length} slides · Use ← / → arrow keys in carousel mode
              </span>
              <div className="flex-row items-center gap-50">
                {pitchViewMode === 'carousel' && (
                  <button
                    type="button"
                    className={`btn btn-sm ${showSpeakerNotes ? 'btn-secondary' : 'btn-ghost'}`}
                    onClick={() => setShowSpeakerNotes((p) => !p)}
                  >
                    {showSpeakerNotes ? 'Hide Notes' : 'Show Notes'}
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${pitchViewMode === 'carousel' ? 'btn-secondary' : 'btn-ghost'}`}
                  onClick={() => setPitchViewMode('carousel')}
                >
                  Carousel
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${pitchViewMode === 'grid' ? 'btn-secondary' : 'btn-ghost'}`}
                  onClick={() => setPitchViewMode('grid')}
                >
                  All Slides
                </button>
              </div>
            </div>

            {pitchViewMode === 'carousel' ? (
              <>
                <div className="flex-row items-center gap-50" style={{ overflowX: 'auto', paddingBottom: '6px' }}>
                  {slides.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`btn btn-sm ${selectedSlide === idx ? 'btn-indigo' : 'btn-secondary'}`}
                      onClick={() => setSelectedSlide(idx)}
                    >
                      Slide {s.slide_number}
                    </button>
                  ))}
                </div>

                {slides[selectedSlide] && (
                  <div className="bento-card-white reticle-box pitch-stage-card flex-col justify-between">
                    <span className="reticle-corner reticle-tl" />
                    <span className="reticle-corner reticle-tr" />
                    <span className="reticle-corner reticle-bl" />
                    <span className="reticle-corner reticle-br" />

                    <div>
                      <div className="flex-row justify-between items-center" style={{ marginBottom: '20px' }}>
                        <span className="telemetry-pill font-mono">
                          SLIDE {slides[selectedSlide].slide_number} OF {slides.length}
                        </span>
                        <div className="flex-row items-center gap-50">
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => setSelectedSlide((prev) => (prev - 1 + slides.length) % slides.length)}
                          >
                            ← Prev
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => setSelectedSlide((prev) => (prev + 1) % slides.length)}
                          >
                            Next →
                          </button>
                        </div>
                      </div>

                      <h3 className="t-display-title" style={{ fontSize: '26px', marginBottom: '18px' }}>
                        {slides[selectedSlide].title}
                      </h3>

                      <ul className="flex-col gap-100" style={{ listStyle: 'none', color: 'var(--text-secondary)', fontSize: '15px' }}>
                        {slides[selectedSlide].bullets.map((b, bIdx) => (
                          <li key={bIdx} className="flex-row items-start gap-75">
                            <span style={{ color: 'var(--telemetry-indigo)', fontWeight: 700 }}>■</span>
                            <span style={{ color: 'var(--text-primary)' }}>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {showSpeakerNotes && (
                      <div
                        style={{
                          marginTop: '20px',
                          padding: '12px 14px',
                          backgroundColor: 'var(--surface-card)',
                          borderRadius: '10px',
                          border: '1px solid var(--border-default)',
                        }}
                      >
                        <span className="font-mono" style={{ fontSize: '11px', fontWeight: 600, color: 'var(--telemetry-indigo)' }}>
                          PRESENTER NOTES:{' '}
                        </span>
                        <span className="t-body" style={{ color: 'var(--text-secondary)' }}>
                          {slides[selectedSlide].speaker_notes}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', gap: '16px' }}>
                {slides.map((s, idx) => (
                  <div key={idx} className="bento-card-white flex-col gap-75">
                    <span className="count-pill font-mono" style={{ alignSelf: 'flex-start' }}>Slide {s.slide_number}</span>
                    <h4 className="t-section-title">{s.title}</h4>
                    <ul className="flex-col gap-25 t-micro" style={{ paddingLeft: '16px', color: 'var(--text-secondary)' }}>
                      {s.bullets.map((b, bi) => (
                        <li key={bi}>{b}</li>
                      ))}
                    </ul>
                    <p className="t-micro" style={{ borderTop: '1px solid var(--border-default)', paddingTop: '6px' }}>
                      Notes: {s.speaker_notes}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {/* Subtab C: Talk to Humans Validation Kit */}
      {subTab === 'validation' && (() => {
        if (market?.research?.contrary_case) {
          return <div className="bento-card-white flex-col gap-100">
            <h3>Proposed pilot</h3>
            <p>{market.experiment}</p>
            <h4>Why it might fail</h4>
            <p>{market.research.contrary_case}</p>
            <h4>What to measure</h4>
            {prd?.success_metrics?.map((metric, i) => <p key={i}>{metric}</p>)}
            <h4>Questions still open</h4>
            {market.research.unknowns?.map((item, i) => <p key={i}>{item}</p>)}
          </div>;
        }
        const persona = prd?.personas?.[0];
        const targetRole = persona?.role || 'target customers';
        const topPain = persona?.pain_points?.[0] || prd?.problem_statement || 'manual, slow workflows';
        const outreachDm = `Hi [Name] — quick question from a founder researching ${targetRole} workflows. I'm building a lightweight tool around "${(idea || 'our product').slice(0, 90)}" to solve "${String(topPain).slice(0, 80)}". Not pitching yet — could I ask 3 quick questions about how you handle this today?`;
        const questions = [
          `Walk me through the last time you dealt with: ${topPain}. What tools or workarounds did you use?`,
          `How much time or money does this cost your team each week as a ${targetRole}?`,
          `What have you already tried paying for, and what broke first?`,
          `What would make an early 14-day pilot a no-brainer to test?`,
        ];
        const p0Names = (prd?.features || []).filter((f) => f.priority === 'P0').map((f) => f.name).slice(0, 3);
        const checklist = [
          `Days 1–7: Run 10 customer discovery calls with ${targetRole} using the script above.`,
          `Days 8–14: Publish a 1-page waitlist targeting ${market?.som?.value || 'your Year-1 niche'}.`,
          `Days 15–24: Ship thin P0 prototype (${p0Names.length ? p0Names.join(', ') : 'core workflow'}) to 3 design partners.`,
          `Days 25–30: Validate weekly active usage and willingness-to-pay before scaling infra.`,
        ];
        return (
          <div className="flex-col gap-150">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '16px' }}>
              <div className="bento-card-white flex-col gap-75">
                <span className="t-section-title">Customer Discovery Questions</span>
                <ul className="flex-col gap-50 t-body" style={{ paddingLeft: '18px' }}>
                  {questions.map((q, i) => <li key={i}>{q}</li>)}
                </ul>
              </div>
              <div className="bento-card flex-col justify-between gap-75">
                <div className="flex-row items-center justify-between">
                  <span className="t-section-title">Cold Outreach DM / Email</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => {
                      navigator.clipboard?.writeText(outreachDm).catch(() => {});
                      setCopiedDm(true);
                      window.setTimeout(() => setCopiedDm(false), 1800);
                    }}
                  >
                    {copiedDm ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="bento-inner t-body" style={{ backgroundColor: '#FFFFFF', lineHeight: 1.55 }}>
                  {outreachDm}
                </div>
                <span className="t-micro">
                  Landing Headline: <strong>Stop losing hours to {String(topPain).slice(0, 75)}</strong>
                </span>
              </div>
            </div>
            <div className="bento-card-white flex-col gap-75">
              <span className="t-section-title">Day 1–30 Action Checklist</span>
              <div className="flex-col gap-50">
                {checklist.map((step, i) => (
                  <div key={i} className="bento-inner t-body" style={{ backgroundColor: '#FAFBFD' }}>
                    [ ] {step}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
