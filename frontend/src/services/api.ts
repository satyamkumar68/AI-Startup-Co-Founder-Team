import { watchRun, type RunSocketHandlers } from './runSocket';
import type {
  DebateMessage,
  ModelCatalog,
  PendingApprovalResponse,
  ProductManagerOutput,
  RunDetail,
  RunOptions,
} from '../types';

const rawApiBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '';
export const API_BASE = rawApiBase.replace(/\/+$/, '');
let memoryJwtToken = '';
let memoryApiKey = '';
let memoryLlmApiKey = '';

export interface AuthSession {
  id: string;
  email: string;
  authenticated: boolean;
}

export function getStoredToken(): string {
  return memoryJwtToken;
}

export function setStoredToken(token: string): void {
  memoryJwtToken = token.trim();
}

export function getStoredApiKey(): string {
  return memoryApiKey;
}

export function setStoredApiKey(key: string): void {
  memoryApiKey = key.trim();
}

export function getLlmApiKey(): string {
  return memoryLlmApiKey;
}

export function setLlmApiKey(key: string): void {
  memoryLlmApiKey = key.trim();
}

export function clearAuthCredentials(): void {
  setStoredToken('');
  setStoredApiKey('');
  setLlmApiKey('');
  void fetch(`${API_BASE}/api/v1/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  }).catch(() => {});
}

function getAuthHeaders(includeProviderKey = false): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = getStoredToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const key = getStoredApiKey();
  if (key && !token) headers['X-API-Key'] = key;
  const llmKey = getLlmApiKey();
  if (includeProviderKey && llmKey) headers['X-LLM-API-Key'] = llmKey;
  return headers;
}

function getWsBase(): string {
  if (API_BASE) {
    return API_BASE.replace(/^http/i, 'ws');
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}`;
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (body?.error?.message) return String(body.error.message);
    if (body?.detail?.error?.message) return String(body.detail.error.message);
    if (typeof body?.detail === 'string') return body.detail;
    if (body?.message) return String(body.message);
  } catch {
    // Fall through to status text
  }
  return `Request failed (${res.status} ${res.statusText || 'Error'})`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    signal: AbortSignal.timeout(20000),
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(init?.method === 'POST' && /^\/api\/v1\/runs(?:\/[^/]+\/(resume|retry|rerun))?$/.test(path)),
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    const msg = await parseErrorMessage(res);
    if (res.status === 401) {
      throw new Error(`401 Unauthorized: ${msg}`);
    }
    throw new Error(msg);
  }

  return (await res.json()) as T;
}

export function checkHealth() {
  return requestJson<{
    status: string;
    version: string;
    auth_required: boolean;
    ollama_reachable: boolean;
    providers_ready: string[];
    providers_configured: string[];
    default_provider: string;
  }>('/api/v1/health');
}

export async function checkAuthMe(): Promise<AuthSession> {
  return requestJson<AuthSession>('/api/v1/auth/me');
}

export async function loginUser(
  email: string,
  password: string
): Promise<{ access_token: string; token_type: string; user: { id: string; email: string } }> {
  const res = await requestJson<{ access_token: string; token_type: string; user: { id: string; email: string } }>(
    '/api/v1/auth/login',
    { method: 'POST', body: JSON.stringify({ email, password }) }
  );
  setStoredToken(res.access_token);
  return res;
}

export async function registerUser(
  email: string,
  password: string
): Promise<{ access_token: string; token_type: string; user: { id: string; email: string } }> {
  const res = await requestJson<{ access_token: string; token_type: string; user: { id: string; email: string } }>(
    '/api/v1/auth/register',
    { method: 'POST', body: JSON.stringify({ email, password }) }
  );
  setStoredToken(res.access_token);
  return res;
}

export async function fetchModels(refresh = false): Promise<ModelCatalog> {
  const query = refresh ? '?refresh=true' : '';
  return requestJson<ModelCatalog>(`/api/v1/models${query}`);
}

export async function createRun(
  idea: string,
  options: RunOptions
): Promise<{ run_id: string; status: string }> {
  return requestJson<{ run_id: string; status: string }>('/api/v1/runs', {
    method: 'POST',
    body: JSON.stringify({ idea, options }),
  });
}

export async function listRuns(limit = 25, offset = 0): Promise<RunDetail[]> {
  return requestJson<RunDetail[]>(`/api/v1/runs?limit=${limit}&offset=${offset}`);
}

export async function getRun(runId: string): Promise<RunDetail> {
  return requestJson<RunDetail>(`/api/v1/runs/${encodeURIComponent(runId)}`);
}

export async function getDebateTranscript(runId: string): Promise<DebateMessage[]> {
  const res = await requestJson<{ run_id: string; messages: DebateMessage[] }>(
    `/api/v1/runs/${encodeURIComponent(runId)}/debate`
  );
  return res.messages || [];
}

export async function cancelRun(runId: string): Promise<{ message: string; status: string }> {
  return requestJson<{ message: string; status: string }>(
    `/api/v1/runs/${encodeURIComponent(runId)}/cancel`,
    { method: 'POST' }
  );
}

export async function rerunRun(
  runId: string,
  idea?: string,
  options?: RunOptions
): Promise<{ run_id: string; status: string }> {
  return requestJson<{ run_id: string; status: string }>(
    `/api/v1/runs/${encodeURIComponent(runId)}/rerun`,
    {
      method: 'POST',
      body: JSON.stringify({ idea, options }),
    }
  );
}

export async function getPendingApproval(runId: string): Promise<PendingApprovalResponse> {
  return requestJson<PendingApprovalResponse>(
    `/api/v1/runs/${encodeURIComponent(runId)}/pending`
  );
}

export async function resumeRun(
  runId: string,
  payload: {
    approved: boolean;
    edited_prd?: ProductManagerOutput | null;
    feedback?: string;
  }
): Promise<{ run_id: string; status: string; message: string }> {
  return requestJson<{ run_id: string; status: string; message: string }>(
    `/api/v1/runs/${encodeURIComponent(runId)}/resume`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

function parseFilenameFromHeader(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utfMatch = header.match(/filename\*=UTF-8''([^;\n]+)/i);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1].replace(/["']/g, '').trim());
    } catch {
      return utfMatch[1].replace(/["']/g, '').trim();
    }
  }
  const plainMatch = header.match(/filename="?([^";\n]+)"?/i);
  if (plainMatch?.[1]) {
    return plainMatch[1].trim();
  }
  return fallback;
}

export async function exportRun(
  runId: string,
  format: 'pdf' | 'pptx' | 'md' | 'csv'
): Promise<string> {
  const res = await fetch(
    `${API_BASE}/api/v1/runs/${encodeURIComponent(runId)}/export?format=${format}`,
    { credentials: 'include', headers: getAuthHeaders() }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const blob = await res.blob();
  const fallbackName = `venture-package-${runId.slice(0, 8)}.${format}`;
  const filename = parseFilenameFromHeader(res.headers.get('Content-Disposition'), fallbackName);

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export function openRunSocket(runId: string, handlers: RunSocketHandlers) {
  return watchRun(`${getWsBase()}/ws/runs/${encodeURIComponent(runId)}`, runId, handlers);
}

export function retryStage(id: string) {
  return requestJson<{ run_id: string; status: string }>(`/api/v1/runs/${encodeURIComponent(id)}/retry`, { method: 'POST' });
}
