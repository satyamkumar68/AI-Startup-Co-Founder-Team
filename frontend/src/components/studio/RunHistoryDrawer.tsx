import React, { useEffect, useRef, useState } from 'react';
import { listRuns, getRun } from '../../services/api';
import type { RunDetail } from '../../types';

interface RunHistoryDrawerProps {
  isOpen: boolean;
  activeRunId?: string | null;
  onClose: () => void;
  onSelectRun: (runId: string) => void;
}

function statusStyle(status: string): { color: string; bg: string } {
  switch (status) {
    case 'completed':
      return { color: 'var(--telemetry-indigo)', bg: 'var(--telemetry-indigo-soft)' };
    case 'running':
    case 'queued':
      return { color: 'var(--telemetry-amber-bright)', bg: 'var(--telemetry-amber-soft)' };
    case 'awaiting_approval':
    case 'needs_review':
      return { color: 'var(--telemetry-amber-bright)', bg: 'var(--telemetry-amber-soft)' };
    case 'failed':
    case 'budget_exceeded':
      return { color: 'var(--telemetry-coral)', bg: 'var(--telemetry-coral-soft)' };
    default:
      return { color: 'var(--text-muted)', bg: 'rgba(20, 22, 25, 0.06)' };
  }
}

export const RunHistoryDrawer: React.FC<RunHistoryDrawerProps> = ({
  isOpen,
  activeRunId,
  onClose,
  onSelectRun,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [ids, setIds] = useState(['', '']);
  const [pair, setPair] = useState<RunDetail[]>([]);
  useEffect(() => {
    if (!isOpen || !ids.every(Boolean) || ids[0] === ids[1]) return;
    let ignore = false;
    Promise.all(ids.map(getRun)).then(rows => {
      if (!ignore) setPair(rows);
    }).catch(() => { if (!ignore) setError('Could not load comparison.'); });
    return () => { ignore = true; };
  }, [ids, isOpen]);
  const [query, setQuery] = useState('');
  const [runs, setRuns] = useState<RunDetail[]>([]);
  const [loading, setLoading] = useState(false);

  const loadHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listRuns(25, 0);
      setRuns(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load past runs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    listRuns(25, 0)
      .then((data) => {
        if (active) {
          setRuns(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load past runs.');
        }
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const drawer = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    drawer.current?.focus();
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        backgroundColor: 'rgba(20, 22, 25, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        ref={drawer}
        onKeyDown={event => {
          if (event.key === 'Escape') onClose();
          if (event.key !== 'Tab') return;
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:enabled, input:enabled, select:enabled, summary')).filter(el => el.getClientRects().length);
          const first = controls[0], last = controls.at(-1);
          if (!first || !last) return;
          const wrap = event.shiftKey ? event.target === first || event.target === event.currentTarget : event.target === last;
          if (wrap) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          }
        }}
        className="flex-col gap-200"
        style={{
          width: 'min(440px, 100vw)',
          height: '100%',
          backgroundColor: 'var(--shell-bg)',
          borderLeft: '1px solid var(--shell-border)',
          padding: '24px',
          overflowY: 'auto',
          boxShadow: '-12px 0 36px rgba(0,0,0,0.22)',
        }}
        onClick={(e) => e.stopPropagation()}
        aria-label="Run History"
      >
        <div
          className="flex-row items-center justify-between"
          style={{ borderBottom: '1px solid var(--border-default)', paddingBottom: '14px' }}
        >
          <div className="flex-col gap-25">
            <span className="t-card-title">Past Venture Runs</span>
            <span className="t-micro">Loaded from backend persistence</span>
          </div>
          <div className="flex-row items-center gap-75">
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={loadHistory}
              disabled={loading}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={onClose}
              aria-label="Close history"
            >
              ✕
            </button>
          </div>
        </div>

        {error && (
          <div
            className="bento-card-white t-micro"
            style={{ borderColor: 'var(--telemetry-coral)', color: 'var(--telemetry-coral)' }}
          >
            {error}
          </div>
        )}

        <input className="console-input" placeholder="Filter recent ideas or status" aria-label="Filter recent runs" value={query} onChange={e => setQuery(e.target.value)} />
        {runs.length > 1 && <details>
          <summary style={{cursor: 'pointer'}}>Compare two saved reports</summary>
          {ids.map((id, i) => <select key={i} className="console-input" aria-label={i ? 'Second report' : 'First report'} value={id}
            onChange={e => { setPair([]); setIds(ids.map((old,j) => i === j ? e.target.value : old)); }}>
            <option value="">Select report {i+1}</option>
            {runs.map(r => <option key={r.run_id} value={r.run_id} disabled={ids[1-i] === r.run_id}>{r.run_id.slice(0,6)} · {r.idea}</option>)}
          </select>)}
          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12}}>
            {pair.map((r, i) => <article key={r.run_id} style={{minWidth: 0, overflowWrap: 'anywhere'}}>
              <strong>{r.idea}</strong>
              <p>{r.status} · {r.total_tokens} tokens</p>
              {(['tam', 'sam', 'som'] as const).map(k => <p key={k}>{k.toUpperCase()} {r.market?.[k]?.value ?? '—'}</p>)}
              <p>{r.fact_check?.assumption_count ?? '—'} assumptions</p>
              <p>Sources unique to this report</p>
              {r.fact_check?.evidence?.filter(row => !pair[1-i].fact_check?.evidence?.some(other => other.url === row.url)).map(row =>
                <p key={row.id}>{row.publisher}</p>)}
            </article>)}
          </div>
        </details>}
        {loading && runs.length === 0 ? (
          <p className="t-body" style={{ padding: '20px 0' }}>
            Fetching run history...
          </p>
        ) : runs.length === 0 ? (
          <div className="bento-card-white flex-col gap-50" style={{ padding: '24px', textAlign: 'center' }}>
            <span className="t-section-title">No runs found</span>
            <span className="t-body">
              Launch your first venture thesis from the console to save it here.
            </span>
          </div>
        ) : (
          <div className="flex-col gap-100">
            {runs.filter(r => (r.idea + ' ' + r.status).toLowerCase().includes(query.toLowerCase())).map((run) => {
              const isSelected = run.run_id === activeRunId;
              const st = statusStyle(run.status);
              return (
                <button
                  key={run.run_id}
                  type="button"
                  onClick={() => {
                    onSelectRun(run.run_id);
                    onClose();
                  }}
                  className="bento-card-white flex-col gap-75"
                  style={{
                    textAlign: 'left',
                    cursor: 'pointer',
                    width: '100%',
                    padding: '14px 16px',
                    borderColor: isSelected ? 'var(--telemetry-indigo)' : 'var(--border-default)',
                  }}
                >
                  <div className="flex-row items-center justify-between" style={{ width: '100%' }}>
                    <span
                      className="font-mono"
                      style={{
                        color: st.color,
                        backgroundColor: st.bg,
                        fontSize: '10.5px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: '6px',
                        textTransform: 'uppercase',
                      }}
                    >
                      {run.status.replace('_', ' ')}
                    </span>
                    <span className="t-micro font-mono">{run.run_id.slice(0, 8)}</span>
                  </div>

                  <p
                    className="t-body"
                    style={{
                      color: 'var(--text-primary)',
                      fontWeight: 500,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {run.idea}
                  </p>

                  <div
                    className="flex-row items-center justify-between t-micro font-mono tabular"
                    style={{ width: '100%' }}
                  >
                    <span>{(run.total_tokens || 0).toLocaleString()} tok</span>
                    <span>${Number(run.total_cost_usd || 0).toFixed(4)}</span>
                    <span>{run.created_at ? new Date(run.created_at).toLocaleDateString() : ''}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );
};
