import React from 'react';
import type { FactCheckReport } from '../../types';

interface FactCheckPanelProps {
  factCheck?: FactCheckReport | null;
}

export const FactCheckPanel: React.FC<FactCheckPanelProps> = ({ factCheck }) => {
  if (!factCheck) {
    return (
      <div className="bento-card-white flex-col gap-100" style={{ padding: '32px', textAlign: 'center' }}>
        <span className="t-section-title">Fact-Check & Citation Audit Pending</span>
        <p className="t-body" style={{ maxWidth: '520px', margin: '0 auto' }}>
          Once Market Analyst and Tech Architect complete their deliverables, the FactCheck gate audits every TAM/SAM/SOM number and cloud pricing tier here.
        </p>
      </div>
    );
  }

  const verified = factCheck.audit_version === 2 ? factCheck.verified_count : 0;
  const assumptions = factCheck.assumption_count ?? 0;
  const unverified = factCheck.unverified_count ?? 0;
  const flagged = factCheck.flagged_claims || [];
  const records = factCheck.audit_records || [];

  return (
    <div className="flex-col gap-200">
      {factCheck.evidence?.length ? <section className="bento-card-white flex-col gap-75">
        <h3>Source material</h3>
        {factCheck.evidence.map(row => <details key={row.id}>
          <summary style={{cursor:'pointer', overflowWrap:'anywhere'}}>{row.id} · {row.publisher} · {row.kind === 'page' ? 'Page excerpt' : row.kind === 'user_note' ? 'Provided by you · unverified' : 'Search snippet'}</summary>
          <p style={{overflowWrap:'anywhere'}}>{row.excerpt}</p>
          {row.retrieved_at && <small>Retrieved {row.retrieved_at} · </small>}
          {/^https:\/\//i.test(row.url) && <a href={row.url} target="_blank" rel="noopener noreferrer">View original</a>}
        </details>)}
      </section> : <p role="status">No source material collected. Treat this report as a set of hypotheses.</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: '16px' }}>
        <div className="bento-card flex-col gap-25">
          <span className="t-micro">SCOPED PAGE MATCHES</span>
          <div className="flex-row items-baseline gap-50 tabular">
            <span className="t-kpi-hero" style={{ color: 'var(--telemetry-indigo)' }}>{verified}</span>
            <span className="t-micro">claims</span>
          </div>
          <span className="t-micro">Links alone do not confirm claims</span>
        </div>

        <div className="bento-card flex-col gap-25">
          <span className="t-micro">EXPLICIT ASSUMPTIONS</span>
          <div className="flex-row items-baseline gap-50 tabular">
            <span className="t-kpi-hero" style={{ color: 'var(--telemetry-amber-bright)' }}>{assumptions}</span>
            <span className="t-micro">derived</span>
          </div>
          <span className="t-micro">Flagged heuristic figures</span>
        </div>

        <div className="bento-card flex-col gap-25">
          <span className="t-micro">UNGROUNDED CLAIMS</span>
          <div className="flex-row items-baseline gap-50 tabular">
            <span
              className="t-kpi-hero"
              style={{ color: unverified > 0 ? 'var(--telemetry-coral)' : 'var(--text-primary)' }}
            >
              {unverified}
            </span>
            <span className="t-micro">issues</span>
          </div>
          <span className="t-micro">
            {unverified === 0 ? 'Check scope manually' : 'Check supporting evidence'}
          </span>
        </div>
      </div>

      {/* Verification Status Banner */}
      {flagged.length > 0 ? (
        <div
          className="bento-card-white flex-col gap-75"
          style={{ borderColor: 'var(--telemetry-coral)', backgroundColor: 'var(--telemetry-coral-soft)' }}
        >
          <span className="t-section-title" style={{ color: 'var(--telemetry-coral)' }}>
            Claims needing review
          </span>
          <ul className="flex-col gap-50 t-body" style={{ paddingLeft: '18px', color: 'var(--text-primary)' }}>
            {flagged.map((claim, idx) => (
              <li key={idx}>{claim}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div
          className="bento-card-white flex-row items-center justify-between gap-100"
          style={{ borderColor: 'rgba(102, 117, 255, 0.35)' }}
        >
          <div className="flex-col gap-25">
            <span className="t-subhead" style={{ color: 'var(--telemetry-indigo)', fontWeight: 600 }}>
              No additional flags in this audit
            </span>
            <span className="t-micro" style={{ color: 'var(--text-secondary)' }}>
              Review assumptions, dates and source scope before using any figure. The audit covers selected claims.
            </span>
          </div>
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: '50%',
              backgroundColor: 'var(--telemetry-indigo)',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '13px',
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            ✓
          </span>
        </div>
      )}

      {/* Itemized Citation Audit Table */}
      <div className="bento-card-white flex-col gap-100">
        <div className="flex-row items-center justify-between">
          <span className="t-section-title">Itemized Citation Audit</span>
          <span className="count-pill">{records.length} records</span>
        </div>

        {records.length === 0 ? (
          <p className="t-body" style={{ color: 'var(--text-muted)' }}>
            No granular audit records available yet. Refresh run details after completion.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-default)', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Metric / Claim</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Value</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Source</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 8px', fontWeight: 600 }}>Date</th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec, idx) => {
                  const isVerified = rec.status === 'VERIFIED SOURCE' && factCheck.audit_version === 2;
                  const isAssumption =
                    rec.status.includes('ASSUMPTION') ||
                    rec.status.includes('PARTIAL') ||
                    rec.status.includes('ASSUMED');
                  const statusColor = isVerified
                    ? 'var(--telemetry-indigo)'
                    : isAssumption
                    ? 'var(--telemetry-amber-bright)'
                    : 'var(--telemetry-coral)';
                  const statusBg = isVerified
                    ? 'var(--telemetry-indigo-soft)'
                    : isAssumption
                    ? 'var(--telemetry-amber-soft)'
                    : 'var(--telemetry-coral-soft)';
                  const isUrl = Boolean(rec.source && /^https?:\/\//i.test(rec.source.trim()));
                  const safeUrl = isUrl ? rec.source.trim() : '#';

                  return (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--border-default)' }}>
                      <td style={{ padding: '10px 8px', color: 'var(--text-primary)', fontWeight: 500 }}>
                        {rec.claim}
                        {rec.excerpt && <details><summary style={{cursor:'pointer'}}>{rec.evidence_id} · Show excerpt</summary>{rec.excerpt}</details>}
                      </td>
                      <td className="font-mono tabular" style={{ padding: '10px 8px', color: 'var(--text-primary)', fontWeight: 600 }}>
                        {rec.value}
                      </td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-secondary)', maxWidth: '280px', wordBreak: 'break-all' }}>
                        {isUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: 'var(--telemetry-indigo)', textDecoration: 'underline' }}
                          >
                            {rec.source}
                          </a>
                        ) : (
                          rec.source
                        )}
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <span
                          className="font-mono"
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            backgroundColor: statusBg,
                            color: statusColor,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {!factCheck.audit_version && /VERIFIED|PINNED/.test(rec.status) ? 'LEGACY · REVIEW SOURCE' : rec.status}
                        </span>
                      </td>
                      <td className="font-mono" style={{ padding: '10px 8px', color: 'var(--text-muted)', fontSize: '12px' }}>
                        {rec.date}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
