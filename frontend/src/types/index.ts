export interface MarketMetric {
  value: string;
  unit?: string;
  estimated?: boolean;
  source_url?: string | null;
  retrieved_at?: string;
  is_assumption?: boolean;
  notes?: string;
}

export interface CompetitorItem {
  category?: string;
  audience?: string;
  pricing?: string;
  differentiation?: string;
  complaints?: string[];
  name: string;
  description: string;
  strengths: string[];
  weaknesses: string[];
  url?: string;
}

export interface MarketAnalystOutput {
  research?: {
    current_alternative?: string;
    contrary_case?: string;
    unknowns?: string[];
    readings?: {id:string; matched:boolean; relevant:boolean; quote?:string; implication?:string; limitation:string}[];
  };
  opportunity?: string;
  experiment?: string;
  tam: MarketMetric;
  sam: MarketMetric;
  som: MarketMetric;
  competitors: CompetitorItem[];
  trends: string[];
  risks: string[];
  sources: string[];
}

export interface Persona {
  name: string;
  role: string;
  pain_points: string[];
  goals: string[];
}

export interface FeatureItem {
  name: string;
  priority: 'P0' | 'P1' | 'P2';
  description?: string;
}

export interface ProductManagerOutput {
  personas: Persona[];
  problem_statement: string;
  features: FeatureItem[];
  mvp_scope: string;
  user_stories: string[];
  success_metrics: string[];
}

export interface StackChoice {
  technology: string;
  category: string;
  justification: string;
}

export interface ArchitectureComponent {
  name: string;
  responsibility: string;
  technologies: string[];
}

export interface MonthlyCostEstimate {
  total_usd: number;
  breakdown: Record<string, number>;
  assumptions: string[];
  sources?: Record<string, string>;
  estimate_unverified?: boolean;
  retrieved_date?: string;
}

export interface TechArchitectOutput {
  stack: StackChoice[];
  components: ArchitectureComponent[];
  diagram_mermaid: string;
  data_model: string;
  scalability_notes: string;
  monthly_cost_estimate: MonthlyCostEstimate;
  risks: string[];
}

export interface PitchSlide {
  slide_number: number;
  title: string;
  bullets: string[];
  speaker_notes: string;
}

export interface PitchWriterOutput {
  layout?: 'validation' | 'investor';
  slides: PitchSlide[];
}

export interface FactCheckRecord {
  claim: string;
  evidence_id?: string;
  excerpt?: string;
  value: string;
  source: string;
  status: string;
  date: string;
}

export interface FactCheckReport {
  audit_version?: number;
  evidence?: { id: string; url: string; publisher: string; kind: string; excerpt: string; retrieved_at?: string }[];
  verified_count: number;
  assumption_count: number;
  unverified_count: number;
  flagged_claims: string[];
  appendix_markdown?: string;
  audit_records: FactCheckRecord[];
}

export interface TelemetryData {
  quality_flags?: string[];
  queue_ms?: number;
  first_content_ms?: number;
  human_pause_sec?: number;
  active_sec?: number;
  stages?: { review?: {weaknesses: string[]; strengths: string[]; required_changes: string[]; score:number};
    rubric?: Record<string, number>; calls?: number; agent?: string; target?: string; model?: string; latency_ms?: number; search_ms?: number; cache_hits?: number; query_count?: number; source_count?: number; tokens?: number; schema_repairs?: number }[];
  failure?: { message: string; code: string; request_id: string; stage: string; retryable: boolean };
  cancel_reason?: string;
  start_time?: number;
  latency_sec?: number;
  tokens?: {
    prompt?: number;
    completion?: number;
    total?: number;
  };
  cost_usd?: number;
  retries?: number;
  schema_repairs?: number;
  fallback_count?: number;
}

export type RunStatus =
  | 'queued'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'needs_review'
  | 'budget_exceeded';

export type RunMode = 'multi_debate' | 'multi_no_debate' | 'single_agent';

export interface RunOptions {
  profile?: 'quick' | 'standard' | 'deep';
  web_search?: boolean;
  source_notes?: { url: string; excerpt: string }[];
  geography?: string;
  industry?: string;
  problem?: string;
  business_model?: string;
  customer?: string;
  constraints?: string;
  provider?: string;
  debate_rounds?: number;
  score_threshold?: number;
  model_override?: string;
  fallback_models?: string[];
  mode?: RunMode;
  enable_human_review?: boolean;
}

export interface RunDetail {
  run_id: string;
  idea: string;
  status: RunStatus;
  market?: MarketAnalystOutput | null;
  prd?: ProductManagerOutput | null;
  architecture?: TechArchitectOutput | null;
  pitch?: PitchWriterOutput | null;
  scores: Record<string, number[]>;
  created_at: string;
  completed_at?: string | null;
  debate_messages?: DebateMessage[];
  total_tokens: number;
  total_cost_usd: number;
  fact_check?: FactCheckReport | null;
  telemetry?: TelemetryData | null;
  options?: RunOptions;
  parent_run_id?: string;
}

export interface DebateMessage {
  round: number;
  from_agent?: string;
  to_agent?: string;
  from_?: string;
  from?: string;
  to?: string;
  content: {
    issues?: string[];
    suggestions?: string[];
    accepted?: unknown[];
    rejected?: unknown[];
    output_updated?: boolean;
    score?: number;
    pass?: boolean;
    verdict?: string;
    summary?: string;
    resolved?: boolean;
    strengths?: string[];
    weaknesses?: string[];
    required_changes?: string[];
    [key: string]: unknown;
  };
  created_at?: string;
}

export interface ModelCatalogItem {
  id: string;
  name: string;
  context_length?: number;
  size_bytes?: number;
  provider: string;
  is_free?: boolean;
}

export interface ModelCatalog {
  local_only?: boolean;
  free_openrouter: ModelCatalogItem[];
  openrouter_free?: ModelCatalogItem[];
  local_ollama: ModelCatalogItem[];
  ollama_local?: ModelCatalogItem[];
  flagship: ModelCatalogItem[];
  cached_at?: number;
}

export interface PendingApprovalResponse {
  run_id: string;
  awaiting_approval: boolean;
  interrupt_payload?: Record<string, unknown> | null;
  prd?: ProductManagerOutput | null;
}

export interface WebSocketEvent {
  stream_id?: string;
  event_id?: number;
  cancel_reason?: string;
  type: string;
  agent?: string;
  target?: string;
  score?: number;
  pass_?: boolean;
  pass?: boolean;
  required_changes?: string[];
  text?: string;
  output?: unknown;
  content?: unknown;
  deliverable?: string;
  from_?: string;
  from?: string;
  to?: string;
  round?: number;
  run_id?: string;
  idea?: string;
  status?: RunStatus;
  previous_model?: string;
  new_model?: string;
  reason?: string;
  detected?: string[];
  verified_count?: number;
  assumption_count?: number;
  unverified_count?: number;
  flagged_claims?: string[];
  exports?: Record<string, string>;
  error?: string;
  ts?: string;
}

export interface ActivityLogItem {
  id: string;
  ts: string;
  type: string;
  title: string;
  detail?: string;
  tone: 'neutral' | 'accent' | 'indigo' | 'amber' | 'rose';
}
