import { FounderBrief } from './studio/FounderBrief';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import type {
  ActivityLogItem,
  DebateMessage,
  MarketAnalystOutput,
  ModelCatalog,
  ProductManagerOutput,
  RunDetail,
  RunMode,
  RunOptions,
  TechArchitectOutput,
  PitchWriterOutput,
  WebSocketEvent,
} from '../types';
import {
  retryStage,
  cancelRun,
  checkAuthMe,
  checkHealth,
  getLlmApiKey,
  createRun,
  exportRun,
  fetchModels,
  getDebateTranscript,
  getPendingApproval,
  getRun,
  openRunSocket,
  rerunRun,
  resumeRun,
  setStoredApiKey,
} from '../services/api';
import { createSampleRun } from '../fixtures/sampleRun';
import { ConsoleShell, type ConsoleAlertItem, type ConsoleSection } from './shell/ConsoleShell';
import { VentureCoreSchematic } from './telemetry/VentureCoreSchematic';
import { ScoreBarChart } from './telemetry/ScoreBarChart';
import { AgentMatrixCard } from './telemetry/AgentMatrixCard';
import { agentProgress } from '../services/agentProgress';
import { DeliverablesLogCard } from './telemetry/DeliverablesLogCard';
import { ModuleInspectorCard } from './telemetry/ModuleInspectorCard';
import { ChatWorkspace } from './studio/ChatWorkspace';
import { MarketView } from './studio/MarketView';
import { PrdView } from './studio/PrdView';
import { DebateView } from './studio/DebateView';
import { DeliverablesView } from './studio/DeliverablesView';

interface VentureStudioProps {
  selectedRunId?: string | null;
  backendConnected: boolean | null;
  onOpenHistory: () => void;
  preview?: boolean;
  initialIdea?: string;
  onLoginRequired: (draft: string) => void;
  userEmail?: string | null;
  onSignOut?: () => void;
  onNavigateLanding?: () => void;
}

const SECTION_TITLES: Record<ConsoleSection, string> = {
  overview: 'General overview',
  launcher: 'Thesis & Engine Setup',
  market: 'Market & Citation Audit',
  prd: 'Product Blueprint (PRD)',
  debate: 'Peer Debate & CEO Gate',
  deliverables: 'Architecture, Deck & Exports',
};

function normalizeDebateMsg(raw: DebateMessage | WebSocketEvent): DebateMessage {
  const fromAgent =
    ('from_agent' in raw ? raw.from_agent : undefined) ||
    raw.from_ ||
    raw.from ||
    'Agent';
  const toAgent = ('to_agent' in raw ? raw.to_agent : undefined) || raw.to || 'Peer';
  const createdAt =
    ('created_at' in raw ? raw.created_at : undefined) ||
    ('ts' in raw ? raw.ts : undefined);
  return {
    round: Number(raw.round || 1),
    from_agent: String(fromAgent),
    to_agent: String(toAgent),
    content: (raw.content as DebateMessage['content']) || {},
    created_at: createdAt,
  };
}

function inferProviderFromModel(modelId: string): string | undefined {
  if (!modelId) return undefined;
  if (modelId.startsWith('ollama:') || modelId.startsWith('ollama/')) return 'ollama';
  if (modelId.startsWith('openrouter/')) return 'openrouter';
  if (modelId.includes(':') && !modelId.includes('/')) return 'ollama';
  return undefined;
}

export const VentureStudio: React.FC<VentureStudioProps> = ({
  selectedRunId = null,
  backendConnected,
  onOpenHistory,
  preview = false,
  initialIdea,
  onLoginRequired,
  userEmail,
  onSignOut,
  onNavigateLanding,
}) => {
  const [activeSection, setActiveSection] = useState<ConsoleSection>(preview ? 'overview' : 'launcher');
  const [searchQuery, setSearchQuery] = useState('');

  // Thesis & Pipeline Options
  const draftKey = userEmail ? 'venture:draft:' + userEmail.toLowerCase() : null;
  const [idea, setIdea] = useState(() => {
    let draft = '';
    try { if (draftKey) draft = sessionStorage.getItem(draftKey) || ''; } catch { /* Storage may be disabled. */ }
    return initialIdea || draft ||
      'Voice AI receptionist for dental clinics that triages emergencies and syncs with EHR';
  });
  const editIdea = (next: string) => {
    setIdea(next);
    try { if (draftKey) sessionStorage.setItem(draftKey, next); } catch { /* In-memory draft still works. */ }
  };
  const [modelCatalog, setModelCatalog] = useState<ModelCatalog | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      return window.localStorage.getItem('cofounder_selected_model') || '';
    } catch {
      return '';
    }
  });
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [runMode, setRunMode] = useState<RunMode>('multi_debate');
  const [research, setResearch] = useState<RunOptions>({ profile: 'standard', web_search: false });

  const debateRounds = modelCatalog?.local_only ? Math.min(research.debate_rounds ?? 1, 1) : research.debate_rounds ?? 2;
  const scoreThreshold = research.score_threshold ?? 7;

  // Active Run State (clean empty state for new users)
  const [activeRun, setActiveRun] = useState<RunDetail | null>(() => preview ? createSampleRun() : null);
  const [isSamplePreview, setIsSamplePreview] = useState<boolean>(true);
  const [currentAgent, setCurrentAgent] = useState<string | null>(null);
  const [activityLog, setActivityLog] = useState<ActivityLogItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResumingHitl, setIsResumingHitl] = useState(false);
  const [pendingPrd, setPendingPrd] = useState<ProductManagerOutput | null>(null);
  const [alerts, setAlerts] = useState<ConsoleAlertItem[]>([]);
  const [exportingFmt, setExportingFmt] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const selection = useRef<string | null>(null);
  const requestVersion = useRef(0);
  const wsCleanupRef = useRef<(() => void) | null>(null);

  const pushAlert = useCallback((alert: Omit<ConsoleAlertItem, 'id'>) => {
    setAlerts((prev) => [
      { ...alert, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
      ...prev.slice(0, 9),
    ]);
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const appendLog = useCallback((item: Omit<ActivityLogItem, 'id' | 'ts'>) => {
    setActivityLog((prev) => [
      ...prev,
      {
        ...item,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ts: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      },
    ]);
  }, []);

  const preflight = async (draft: string, options?: RunOptions) => {
    const health = await checkHealth();
    if (health.auth_required) {
      try {
        await checkAuthMe();
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('401')) {
          onLoginRequired(draft);
          return false;
        }
        throw err;
      }
    }
    if (!options) return true;
    const provider = options.provider || health.default_provider;
    if (provider === 'ollama') {
      if (!health.ollama_reachable) throw new Error('Start Ollama and try again.');
      if (!health.providers_ready.includes('ollama')) throw new Error('Install an Ollama model and refresh models.');
    } else if (!health.providers_configured.includes(provider) && !getLlmApiKey()) {
      throw new Error('Add a provider key or select a configured model before starting.');
    }
    return true;
  };

  const loadModels = async (force = false) => {
    setLoadingModels(true);
    try {
      if (force && !(await preflight(idea))) return;
      const catalog = await fetchModels(force);
      setModelCatalog(catalog);
      setErrorBanner(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to refresh models. Check the connection.');
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    try {
      window.localStorage.setItem('cofounder_selected_model', selectedModel);
    } catch {
      // Ignore storage errors
    }
  }, [selectedModel]);

  useEffect(() => {
    let active = true;
    fetchModels(false)
      .then((catalog) => {
        if (active) setModelCatalog(catalog);
      })
      .catch(() => { if (active) setErrorBanner('Model list unavailable. Check your connection and retry.'); });
    return () => {
      active = false;
    };
  }, []);

  const syncRunFromServer = useCallback(async (runId: string) => {
    if (selection.current !== runId) return null;
    const version = ++requestVersion.current;
    const stale = () => version !== requestVersion.current || selection.current !== runId;
    try {
      const [detail, debate] = await Promise.all([
        getRun(runId),
        getDebateTranscript(runId).catch(() => null),
      ]);
      if (stale()) return null;
      if (!debate) setErrorBanner('Debate history unavailable. Refresh this run to retry.');
      const normalizedDebate = (debate || []).map(normalizeDebateMsg);
      setActiveRun((prev) => ({
        ...detail,
        debate_messages:
          normalizedDebate.length > 0
            ? normalizedDebate
            : prev?.run_id === runId
            ? prev.debate_messages
            : [],
        fact_check: detail.fact_check ?? (prev?.run_id === runId ? prev.fact_check : null),
      }));

      if (!['queued', 'running'].includes(detail.status)) setCurrentAgent(null);
      if (detail.status === 'awaiting_approval') {
        const pending = await getPendingApproval(runId).catch(() => null);
        if (stale()) return null;
        if (!pending) setPendingPrd(detail.prd || null);
        if (pending?.awaiting_approval) {
          setPendingPrd(pending.prd || detail.prd || null);
        }
      } else {
        setPendingPrd(null);
      }
      return detail;
    } catch (err) {
      if (!stale()) setErrorBanner(err instanceof Error ? err.message : 'Failed to load run state.');
      return null;
    }
  }, []);

  const attachWebSocket = useCallback(
    (runId: string) => {
      if (wsCleanupRef.current) {
        wsCleanupRef.current();
        wsCleanupRef.current = null;
      }

      wsCleanupRef.current = openRunSocket(runId, {
        reconcile: () => { void syncRunFromServer(runId); },
        onOpen: () => {
          appendLog({
            type: 'ws_connected',
            title: 'Real-time WebSocket stream connected',
            detail: `Listening to run ${runId.slice(0, 8)}`,
            tone: 'accent',
          });
        },
        onEvent: (ev: WebSocketEvent) => {
          if (selection.current !== runId) return;
          ++requestVersion.current;
          switch (ev.type) {
            case 'sync_error':
              setErrorBanner(ev.error || 'Refresh to check saved progress.');
              break;
            case 'run_cancelled':
              setPendingPrd(null);
              setCurrentAgent(null);
              appendLog({ type: ev.type, title: ev.cancel_reason === 'review_rejected' ? 'Review rejected' : 'Run cancelled', tone: 'neutral' });
              void syncRunFromServer(runId);
              break;
            case 'run_started':
              setActiveRun((prev) => (prev ? { ...prev, status: 'running' } : prev));
              appendLog({
                type: 'run_started',
                title: 'Pipeline started',
                detail: 'Idea sanitized and initialized across LangGraph state.',
                tone: 'accent',
              });
              break;

            case 'security_warning':
              pushAlert({
                title: 'Prompt injection neutralized',
                detail: (ev.detected || []).join(', '),
                tone: 'amber',
              });
              appendLog({
                type: 'security_warning',
                title: 'Prompt injection boundary triggered',
                detail: (ev.detected || []).join(', '),
                tone: 'amber',
              });
              break;

            case 'model_switched':
              pushAlert({
                title: `Failover: ${ev.previous_model} → ${ev.new_model}`,
                detail: ev.reason,
                tone: 'amber',
              });
              appendLog({
                type: 'model_switched',
                title: `Failover: ${ev.previous_model} → ${ev.new_model}`,
                detail: ev.reason,
                tone: 'amber',
              });
              break;

            case 'agent_started':
              setCurrentAgent(ev.agent || null);
              appendLog({
                type: 'agent_started',
                title: `${ev.agent || 'Agent'} started`,
                tone: 'indigo',
              });
              break;

            case 'agent_completed': {
              const agent = ev.agent;
              const out = ev.output as Record<string, unknown> | undefined;
              setCurrentAgent(null);
              if (out) {
                setActiveRun((prev) => {
                  if (!prev) return prev;
                  if (agent === 'single_agent') {
                    return {
                      ...prev,
                      market: (out.market as MarketAnalystOutput) || prev.market,
                      prd: (out.prd as ProductManagerOutput) || prev.prd,
                      architecture: (out.architecture as TechArchitectOutput) || prev.architecture,
                      pitch: (out.pitch as PitchWriterOutput) || prev.pitch,
                    };
                  }
                  const updated = { ...prev };
                  if (agent === 'market_analyst') updated.market = out as unknown as MarketAnalystOutput;
                  if (agent === 'pm') updated.prd = out as unknown as ProductManagerOutput;
                  if (agent === 'architect') updated.architecture = out as unknown as TechArchitectOutput;
                  if (agent === 'pitch_writer') updated.pitch = out as unknown as PitchWriterOutput;
                  return updated;
                });
              }
              appendLog({
                type: 'agent_completed',
                title: `${agent || 'Agent'} completed deliverable`,
                tone: 'accent',
              });
              break;
            }

            case 'score_posted': {
              setCurrentAgent(null);
              const target = ev.target || 'deliverable';
              const scoreVal = typeof ev.score === 'number' ? ev.score : 0;
              const passed = ev.pass_ ?? ev.pass ?? scoreVal >= scoreThreshold;
              setActiveRun((prev) => {
                if (!prev) return prev;
                const nextScores = { ...(prev.scores || {}) };
                nextScores[target] = [...(nextScores[target] || []), scoreVal];
                return { ...prev, scores: nextScores };
              });
              appendLog({
                type: 'score_posted',
                title: `CEO Critic scored ${target}: ${scoreVal.toFixed(1)}/10 (${passed ? 'PASS' : 'BELOW TARGET'})`,
                detail: ev.required_changes?.length ? ev.required_changes.join(' · ') : undefined,
                tone: passed ? 'accent' : 'amber',
              });
              break;
            }

            case 'awaiting_human_review':
              setActiveRun((prev) => (prev ? { ...prev, status: 'awaiting_approval' } : prev));
              if (ev.content) {
                setPendingPrd(ev.content as ProductManagerOutput);
              } else {
                syncRunFromServer(runId);
              }
              pushAlert({
                title: 'Paused for Human PRD Review',
                detail: 'Open Product Blueprint to approve and resume.',
                tone: 'amber',
              });
              appendLog({
                type: 'awaiting_human_review',
                title: 'Paused for Human-in-the-Loop PRD Review',
                tone: 'amber',
              });
              break;

            case 'human_review_completed':
              setPendingPrd(null);
              setActiveRun((prev) => (prev ? { ...prev, status: 'running' } : prev));
              appendLog({
                type: 'human_review_completed',
                title: 'Human PRD review approved — resuming pipeline',
                tone: 'accent',
              });
              break;

            case 'debate_started':
              setCurrentAgent('debate');
              appendLog({
                type: 'debate_started',
                title: `Peer debate round ${ev.round || 1} started`,
                tone: 'indigo',
              });
              break;

            case 'debate_message': {
              const msg = normalizeDebateMsg(ev);
              setActiveRun((prev) =>
                prev
                  ? { ...prev, debate_messages: [...(prev.debate_messages || []), msg] }
                  : prev
              );
              appendLog({
                type: 'debate_message',
                title: `Round ${msg.round}: ${msg.from_agent} → ${msg.to_agent}`,
                detail: msg.content.verdict || msg.content.issues?.[0],
                tone: 'indigo',
              });
              break;
            }

            case 'fact_check_completed':
              setActiveRun((prev) =>
                prev
                  ? {
                      ...prev,
                      fact_check: {
                        verified_count: ev.verified_count || 0,
                        assumption_count: ev.assumption_count || 0,
                        unverified_count: ev.unverified_count || 0,
                        flagged_claims: ev.flagged_claims || [],
                        audit_records: prev.fact_check?.audit_records || [],
                      },
                    }
                  : prev
              );
              appendLog({
                type: 'fact_check_completed',
                title: `FactCheck: ${ev.verified_count || 0} verified, ${ev.assumption_count || 0} assumptions`,
                tone: (ev.unverified_count || 0) > 0 ? 'amber' : 'accent',
              });
              break;

            case 'run_completed':
              setCurrentAgent(null);
              appendLog({
                type: 'run_completed',
                title: `Run finished (${ev.status || 'completed'})`,
                tone: 'accent',
              });
              syncRunFromServer(runId);
              break;

            case 'run_failed':
              setCurrentAgent(null);


              pushAlert({
                title: 'Pipeline run failed',
                detail: ev.error,
                tone: 'rose',
              });
              appendLog({
                type: 'run_failed',
                title: 'Run failed',
                detail: ev.error,
                tone: 'rose',
              });
              syncRunFromServer(runId);
              break;
          }
        },
      });
    },
    [appendLog, pushAlert, scoreThreshold, syncRunFromServer]
  );

  const activeRunId = activeRun?.run_id;
  const watch = !isSamplePreview && ['queued', 'running', 'awaiting_approval'].includes(activeRun?.status || '');
  useEffect(() => {
    if (!watch || !activeRunId || selection.current !== activeRunId) return;
    attachWebSocket(activeRunId);
    return () => {
      wsCleanupRef.current?.();
      wsCleanupRef.current = null;
    };
  }, [activeRunId, watch, attachWebSocket]);

  useEffect(() => {
    if (preview && !selectedRunId) return;
    const id = selectedRunId || new URLSearchParams(window.location.search).get('run');
    if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return;
    selection.current = id;
    let cancelled = false;
    const restore = async () => {
      const detail = await syncRunFromServer(id);
      if (cancelled) return;
      if (!detail || selection.current !== id) return;
      setIsSamplePreview(false);
      setCurrentAgent(null);
      setIdea(detail.idea);
      if (detail.options) {
        const {mode, model_override, ...restored} = detail.options;
        setResearch({...restored, fallback_models: [], web_search: false});
        if (mode) setRunMode(mode);
        if (model_override) setSelectedModel(model_override);
      }
      setActiveSection('overview');
      setActivityLog([]);
    };
    void restore();
    return () => { cancelled = true; };
  }, [preview, selectedRunId, syncRunFromServer]);

  useEffect(() => {
    if (!activeRun?.run_id || isSamplePreview) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('run') !== activeRun.run_id) {
      url.searchParams.set('run', activeRun.run_id);
      window.history.replaceState({}, '', url.toString());
    }
  }, [activeRun?.run_id, isSamplePreview]);

  const buildRunOptions = useCallback((): RunOptions => {
    const opts: RunOptions = {
      ...research,
      mode: research.profile === 'quick' ? 'multi_no_debate' : runMode,
      debate_rounds: runMode === 'multi_debate' ? debateRounds : 0,
      score_threshold: scoreThreshold,
      enable_human_review: research.profile !== "quick" && research.enable_human_review,
    };
    if (selectedModel) {
      opts.model_override = selectedModel;
      const prov = inferProviderFromModel(selectedModel);
      if (prov) opts.provider = prov;
    }
    return opts;
  }, [debateRounds, research, runMode, scoreThreshold, selectedModel]);

  const handleLaunchRun = async (overrideIdea?: string) => {
    const targetIdea = (overrideIdea ?? idea).trim();
    if (targetIdea.length < 10 || targetIdea.length > 500) {
      setErrorBanner('Startup idea must be between 10 and 500 characters.');
      return;
    }

    if (research.source_notes?.length && (inferProviderFromModel(selectedModel) !== 'ollama' ||
        research.web_search || research.profile === 'deep' || (research.profile !== 'quick' &&
        (research.enable_human_review || runMode === 'single_agent')))) {
      setErrorBanner('For offline sources, choose a local Ollama model and Quick or Standard with specialists, web search off and approval off.');
      return;
    }
    if (overrideIdea) setIdea(targetIdea);
    setErrorBanner(null);
    setPendingPrd(null);
    setIsSubmitting(true);

    const options = buildRunOptions();
    try {
      const previous = selection.current;
      if (!(await preflight(targetIdea, options)) || previous !== selection.current) return;
      const res = await createRun(targetIdea, options);
      if (previous !== selection.current) return;
      selection.current = res.run_id;
      setIsSamplePreview(false);
      setCurrentAgent(null);
      setActivityLog([]);
      const placeholder: RunDetail = {
        run_id: res.run_id,
        idea: targetIdea,
        options,
        status: 'queued',
        scores: {},
        created_at: new Date().toISOString(),
        total_tokens: 0,
        total_cost_usd: 0,
        debate_messages: [],
      };
      setActiveRun(placeholder);
      setActiveSection('overview');
      appendLog({
        type: 'queued',
        title: `Run ${res.run_id.slice(0, 8)} queued`,
        detail: `Mode: ${options.mode} · Model: ${options.model_override || 'server default'}`,
        tone: 'accent',
      });
      await syncRunFromServer(res.run_id);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('401')) onLoginRequired(targetIdea);
      else setErrorBanner(err instanceof Error ? err.message : 'Failed to start run.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeRun || isSamplePreview) return;
    try {
      await cancelRun(activeRun.run_id);
      if (selection.current !== activeRun.run_id) return;
      setCurrentAgent(null);
      await syncRunFromServer(activeRun.run_id);
    } catch (err) {
      if (selection.current !== activeRun.run_id) return;
      await syncRunFromServer(activeRun.run_id);
      setErrorBanner(err instanceof Error ? err.message : 'Failed to cancel run.');
    }
  };

  const handleRerun = async (retry = false) => {
    if (!activeRun || isSamplePreview) return;
    const targetIdea = activeRun.idea.trim();
    if (targetIdea.length < 10 || targetIdea.length > 500) {
      setErrorBanner('Startup idea must be between 10 and 500 characters.');
      return;
    }
    setErrorBanner(null);
    setIsSubmitting(true);
    setActivityLog([]);
    try {
      if (!window.confirm(retry
        ? 'Resume saved work with the original run settings? A timed-out provider may already have billed you.'
        : 'Regenerate all sections with current model settings? Provider charges may apply.')) return;
      if (!(await preflight(targetIdea, retry && activeRun.options ? activeRun.options : buildRunOptions()))) return;
      const res = retry ? await retryStage(activeRun.run_id) : await rerunRun(activeRun.run_id, targetIdea, buildRunOptions());
      if (selection.current !== activeRun.run_id) return;
      selection.current = res.run_id;
      setActiveRun({
        run_id: res.run_id,
        idea: targetIdea,
        status: 'queued',
        scores: {},
        created_at: new Date().toISOString(),
        total_tokens: 0,
        total_cost_usd: 0,
        debate_messages: [],
      });
      setActiveSection('overview');
      appendLog({ type: 'rerun', title: `Rerun ${res.run_id.slice(0, 8)} created`, tone: 'accent' });
      await syncRunFromServer(res.run_id);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to rerun thesis.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResumeHitl = async (payload: {
    approved: boolean;
    edited_prd?: ProductManagerOutput | null;
    feedback?: string;
  }) => {
    if (!activeRun || isSamplePreview) return;
    setIsResumingHitl(true);
    setErrorBanner(null);
    try {
      await resumeRun(activeRun.run_id, payload);
      if (selection.current !== activeRun.run_id) return;
      if (!payload.approved) {
        await syncRunFromServer(activeRun.run_id);
        return;
      }
      setPendingPrd(null);
      setActiveRun((prev) =>
        prev?.run_id === activeRun.run_id && prev.status === 'awaiting_approval' ? { ...prev, status: 'running', prd: payload.edited_prd || prev.prd } : prev
      );
      appendLog({
        type: 'human_review_completed',
        title: 'Submitted founder PRD approval — continuing pipeline',
        detail: payload.feedback,
        tone: 'accent',
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to resume run.');
    } finally {
      setIsResumingHitl(false);
    }
  };

  const handleLoadSample = () => {
    if (wsCleanupRef.current) {
      wsCleanupRef.current();
      wsCleanupRef.current = null;
    }
    selection.current = null;
    const sample = createSampleRun();
    setActiveRun(sample);
    setIsSamplePreview(true);
    setErrorBanner(null);
    setPendingPrd(null);
    setCurrentAgent(null);
    setActiveSection('overview');
    setActivityLog([
      {
        id: 'sample-1',
        ts: 'Offline',
        type: 'sample',
        title: 'Loaded sample report (Dental Voice AI)',
        detail: 'Submit a real thesis from Search bar or Launcher tab to execute live agents.',
        tone: 'neutral',
      },
    ]);
  };

  const handleDownload = async (format: 'pdf' | 'pptx' | 'md' | 'csv') => {
    if (!activeRun || isSamplePreview) return;
    setExportingFmt(format);
    setErrorBanner(null);
    try {
      const savedName = await exportRun(activeRun.run_id, format);
      appendLog({
        type: 'export',
        title: `Exported ${format.toUpperCase()}`,
        detail: savedName,
        tone: 'accent',
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}.`);
    } finally {
      setExportingFmt(null);
    }
  };

  const isRunning = activeRun?.status === 'queued' || activeRun?.status === 'running';
  const canExport = Boolean(
    activeRun &&
      !isSamplePreview &&
      (activeRun.market || activeRun.prd || activeRun.architecture || activeRun.pitch)
  );

  const activeModelDisplay = selectedModel
    ? selectedModel.split('/').pop() || selectedModel
    : isSamplePreview
    ? 'Illustrative sample'
    : 'Default LLM Engine';



  return (
    <ConsoleShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      pageTitle={SECTION_TITLES[activeSection]}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      onLaunchFromSearch={(text) => {
        setSearchQuery('');
        handleLaunchRun(text);
      }}
      backendConnected={backendConnected}
      activeModelName={activeModelDisplay}
      activeIdeaLabel={activeRun?.idea}
      isRunning={isRunning}
      alerts={alerts}
      onDismissAlert={dismissAlert}
      onOpenHistory={onOpenHistory}
      userEmail={userEmail}
      onSignOut={onSignOut}
      onNavigateLanding={onNavigateLanding}
    >
      {activeRun && !watch && (
        <div className="flex-row items-center flex-wrap gap-100" style={{ marginBottom: 14 }}>
          {isSamplePreview ? <strong>Sample report · simulated results, scores and costs</strong> : <>
            <button className="btn btn-sm btn-secondary" disabled={isSubmitting} onClick={() => void handleRerun()}>Run again</button>
            {activeRun.status === 'failed' && <button className="btn btn-sm btn-secondary" disabled={isSubmitting} onClick={() => void handleRerun(true)}>Retry failed stage{activeRun.options?.web_search ? ' with web search' : ''}</button>}
          </>}
          <button className="btn btn-sm btn-ghost" onClick={() => {
            selection.current = null;
            const url = new URL(window.location.href);
            url.searchParams.delete('run');
            window.history.replaceState({}, '', url);
            setActiveRun(null);
            setIsSamplePreview(false);
            setActivityLog([]);
            setErrorBanner(null);
            setActiveSection('launcher');
            editIdea('');
            setResearch({profile: 'standard', web_search: false});
            setRunMode('multi_debate');
          }}>New idea</button>
          {!isSamplePreview && <button className="btn btn-sm btn-ghost" onClick={() => {
            const restored = activeRun.options ?? {};
            editIdea(activeRun.idea);
            setResearch({...restored, web_search: false, fallback_models: []});
            setRunMode(restored.profile === 'quick' ? 'multi_debate' : restored.mode ?? 'multi_debate');
            setSelectedModel(restored.model_override ?? '');
            selection.current = null;
            const url = new URL(window.location.href);
            url.searchParams.delete('run');
            window.history.replaceState({}, '', url);
            setActiveRun(null);
            setActiveSection('launcher');
          }}>Restore as editable draft</button>}
        </div>
      )}
      {activeSection === 'launcher' && !activeRun && (
        <button className="btn btn-sm btn-ghost" type="button" disabled={loadingModels} onClick={() => void loadModels(true)}>
          {loadingModels ? 'Checking models…' : 'Sync models'}
        </button>
      )}
      {activeRun && !watch && !isSamplePreview && activeRun.status !== 'completed' && (
        <div role="status" className="bento-card-white" style={{ padding: 16 }}>
          {activeRun.status === 'budget_exceeded' && 'Budget reached. Review saved sections before starting a smaller run.'}
          {activeRun.status === 'needs_review' && 'Review required. Inspect missing sections and the latest critic scores.'}
          {activeRun.status === 'cancelled' && (activeRun.telemetry?.cancel_reason === 'review_rejected' ? 'Review rejected.' : 'Run cancelled.')}
          {activeRun.status === 'failed' && (activeRun.telemetry?.failure?.message || 'Run failed. Check saved sections and retry.')}
        </div>
      )}
      {errorBanner && (
        <div
          className="bento-card-white flex-col gap-75 anim-fade-up"
          style={{
            padding: '10px 16px',
            borderColor: 'var(--telemetry-coral)',
            backgroundColor: 'var(--telemetry-coral-soft)',
          }}
        >
          <div className="flex-row items-center justify-between gap-100">
            <span className="t-body" style={{ color: 'var(--telemetry-coral)', fontWeight: 500 }}>
              {errorBanner}
            </span>
            {activeRun && <button type="button" className="btn btn-sm btn-ghost"
              onClick={() => { setErrorBanner(null); if (selection.current) void syncRunFromServer(selection.current); }}>Refresh run</button>}
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setErrorBanner(null)}
            >
              Dismiss
            </button>
          </div>

          {/401|unauthorized|authentication|api key/i.test(errorBanner) && (
            <form
              className="flex-row items-center gap-75 flex-wrap"
              onSubmit={(e) => {
                e.preventDefault();
                if (!apiKeyDraft.trim()) return;
                setStoredApiKey(apiKeyDraft);
                setApiKeyDraft('');
                setErrorBanner(null);
                loadModels(true);
              }}
            >
              <input
                type="password"
                className="console-input font-mono"
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
                placeholder="Enter backend API_KEY from .env (saved locally)..."
                style={{ flex: '1 1 240px', padding: '6px 10px', fontSize: '12px', backgroundColor: '#FFFFFF' }}
              />
              <button type="submit" className="btn btn-sm btn-primary">
                Save Key &amp; Continue
              </button>
              {onSignOut && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={onSignOut}
                >
                  Sign In / Create Account →
                </button>
              )}
            </form>
          )}
        </div>
      )}

      {activeRun?.status === 'awaiting_approval' && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={handleCancel}>Cancel paused run</button>
      )}
      {activeRun?.status === 'awaiting_approval' && activeSection !== 'prd' && (
        <div
          className="bento-card-white flex-row items-center justify-between gap-100 anim-fade-up"
          style={{
            padding: '10px 16px',
            borderColor: 'var(--telemetry-amber)',
            backgroundColor: 'var(--telemetry-amber-soft)',
          }}
        >
          <span className="t-body" style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
            Pipeline paused for Human PRD Review. Approve or edit scope before architecture generation.
          </span>
          <button
            type="button"
            className="btn btn-sm btn-indigo"
            onClick={() => setActiveSection('prd')}
          >
            Review PRD →
          </button>
        </div>
      )}

      {isRunning && !isSamplePreview && (
        <div
          className="bento-card-white flex-col gap-75 anim-fade-up"
          style={{ padding: '12px 16px' }}
        >
          <div className="flex-row items-center justify-between flex-wrap gap-50">
            <span className="t-section-title">Autopilot Progress</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={handleCancel}>Cancel run</button>
            <span className="count-pill font-mono">{currentAgent || activeRun?.status || 'running'}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px' }}>
            {agentProgress(activeRun, currentAgent).steps.map((step) => (
              <div
                key={step.label}
                className="bento-inner flex-row items-center justify-between gap-50"
                style={{
                  padding: '8px 10px',
                  borderLeft: `3px solid ${
                    step.done
                      ? 'var(--telemetry-emerald)'
                      : step.active
                      ? 'var(--telemetry-indigo)'
                      : 'var(--border-default)'
                  }`,
                }}
              >
                <span className="t-micro" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                  {step.label}
                </span>
                <span className="font-mono" style={{ fontSize: '11px', color: step.done ? 'var(--telemetry-emerald)' : 'var(--text-muted)' }}>
                  {step.done || step.active ? step.status : 'Waiting'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 1: Asymmetric Bento Overview (Matches uploaded mockup faithfully) */}
      {activeSection === 'overview' && activeRun?.market && !watch && (
        <FounderBrief key={activeRun.run_id} run={activeRun} sample={isSamplePreview} />
      )}
      {activeSection === 'overview' && (
        <div className="overview-bento-grid anim-fade-up">
          {/* Left Column: Venture Core Schematic + Agent Matrix */}
          <div className="bento-col-left">
            <VentureCoreSchematic
              run={activeRun}
              currentAgent={currentAgent}
              isRunning={isRunning}
              isSample={isSamplePreview}
              onInspectStage={(targetSection) =>
                setActiveSection(targetSection as ConsoleSection)
              }
            />
            <AgentMatrixCard
              run={activeRun}
              sample={isSamplePreview}
              currentAgent={currentAgent}
            />
          </div>

          {/* Right Column: Top Score Bar Chart + Bottom 2-Card Split */}
          <div className="bento-col-right">
            <ScoreBarChart
              run={activeRun}
              isRunning={isRunning}
              onViewReport={() => setActiveSection('deliverables')}
              onSelectBarStage={(sec) => setActiveSection(sec as ConsoleSection)}
            />

            <div className="bento-split-bottom">
              <DeliverablesLogCard
                run={activeRun}
                currentAgent={currentAgent}
                onSelectDeliverable={setActiveSection}
              />
              <ModuleInspectorCard
                run={activeRun}
                isRunning={isRunning}
                onInspectConfig={() => setActiveSection('launcher')}
              />
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: Google-style Chat Workspace */}
      {activeSection === 'launcher' && (
        <ChatWorkspace
          runMode={runMode}
          onChangeMode={setRunMode}
          research={research}
          onResearch={setResearch}
          onSample={handleLoadSample}
          idea={idea}
          onChangeIdea={editIdea}
          modelCatalog={modelCatalog}
          selectedModel={selectedModel}
          onChangeModel={setSelectedModel}
          isRunning={isRunning}
          isSubmitting={isSubmitting}
          run={activeRun}
          activityLog={activityLog}
          onLaunch={() => handleLaunchRun()}
          onCancel={handleCancel}
          onFollowUp={(note) => {
            const base = (activeRun?.idea || idea).trim();
            const nextIdea = `${base} — ${note}`.slice(0, 500);
            setIdea(nextIdea);
            void handleLaunchRun(nextIdea);
          }}
          onExport={handleDownload}
          onOpenSection={(sec) => setActiveSection(sec)}
        />
      )}

      {/* VIEW 3: Market Intelligence & Citation Audit */}
      {activeSection === 'market' && (
        <MarketView
          market={activeRun?.market}
          factCheck={activeRun?.fact_check}
        />
      )}

      {/* VIEW 4: Product Blueprint (PRD) & HITL Gate */}
      {activeSection === 'prd' && (
        <PrdView
          prd={activeRun?.prd}
          awaitingApproval={activeRun?.status === 'awaiting_approval'}
          pendingPrd={pendingPrd}
          isResumingHitl={isResumingHitl}
          onResumeHitl={handleResumeHitl}
        />
      )}

      {/* VIEW 5: Peer Debate & CEO Rubric */}
      {activeSection === 'debate' && (
        <DebateView
          messages={activeRun?.debate_messages || []}
          scores={activeRun?.scores || {}}
          scoreThreshold={scoreThreshold}
          telemetry={activeRun?.telemetry}
        />
      )}

      {/* VIEW 6: Architecture, Pitch Deck & Exports */}
      {activeSection === 'deliverables' && (
        <DeliverablesView
          idea={activeRun?.idea}
          prd={activeRun?.prd}
          market={activeRun?.market}
          architecture={activeRun?.architecture}
          pitch={activeRun?.pitch}
          canExport={canExport}
          exportingFmt={exportingFmt}
          onExport={handleDownload}
        />
      )}
    </ConsoleShell>
  );
};
