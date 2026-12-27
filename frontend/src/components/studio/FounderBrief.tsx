import { useState } from 'react';
import type { RunDetail } from '../../types';
import { scenario, economics } from '../../services/scenario';

const fields = ['Potential accounts', 'Reachable (%)', 'Adoption (%)', 'Price / month ($)', 'Variable cost / user ($)', 'Fixed cost / month ($)', 'Acquisition spend / month ($)', 'New customers / month', 'Monthly churn (%)', 'Cash on hand ($)'];
const defaults = [1000, 25, 10, 99, 20, 1500, 600, 5, 3, 10000];


export function FounderBrief({run, sample}: {run: RunDetail; sample: boolean}) {
  const [values, setValues] = useState(defaults);
  const [currency, setCurrency] = useState('USD');
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 });
  const [question, setQuestion] = useState('TAM');
  const [query, setQuery] = useState('');
  const result = scenario(values);
  const stats = economics(values);
  const evidence = sample ? [] : run.fact_check?.evidence ?? [];
  const answers = (run.fact_check?.audit_records ?? []).filter(row =>
    row.claim.toLowerCase().includes(question.toLowerCase()) &&
    evidence.some(source => source.id === row.evidence_id && source.url === row.source && source.excerpt));
  const matches = evidence.filter(row => [row.publisher, row.excerpt].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const pages = evidence.filter(row => row.kind === 'page').length;
  const notes = evidence.filter(row => row.kind === 'user_note').length;
  const research = run.market?.research;
  const risk = run.market?.risks?.[0];
  return <section className="bento-card-white flex-col gap-100" style={{padding: 22, marginBottom: 18, overflowWrap: 'anywhere'}}>
    <span className="t-micro">FOUNDER DECISION · {sample ? 'ILLUSTRATION' : 'PRELIMINARY'}</span>
    <h2 className="t-section-title">{!run.fact_check?.verified_count || !pages || run.status !== 'completed' ? 'Validate the market before building' : 'Test demand with a small pilot'}</h2>
    {run.telemetry?.quality_flags?.map(flag => <p role="status" key={flag}><strong>{flag}</strong></p>)}
    {run.market?.opportunity && <p>Buyer hypothesis · {run.market.opportunity}</p>}
    {run.market?.experiment && <p>First experiment · {run.market.experiment}</p>}
    {research?.contrary_case && <details>
      <summary>Market assumptions and counterevidence</summary>
      <p>Possible workaround · {research.current_alternative}</p>
      <p>Why the idea might fail · {research.contrary_case}</p>
      {research.unknowns?.map((gap, i) => <p key={i}>Open question · {gap}</p>)}
      {research.readings?.map(note => <article key={note.id}>
        <strong>{note.id} · {note.matched && note.relevant ? 'Matched excerpt · unverified' : 'Excluded from synthesis'}</strong>
        {note.quote && <blockquote>{note.quote}</blockquote>}
        {note.implication && <p>{note.implication}</p>}
        <p>Limit · {note.limitation}</p>
      </article>)}
    </details>}
    <p>{pages} page excerpts, {evidence.length - pages - notes} search snippets and {notes} unverified notes. Confirm market scope and pricing with buyers.
      {risk && <> First risk to investigate — {risk}</>}</p>
    <ol style={{paddingLeft: 20}}>
      <li>Interview five buyers about their last encounter with the problem.</li>
      <li>Compare their current workaround with {run.market?.competitors?.[0]?.name || 'one paid alternative'}.</li>
      <li>Ask for a paid pilot before expanding the product scope.</li>
    </ol>
    {!!run.telemetry?.stages?.length && <details>
      <summary style={{cursor:'pointer'}}>Execution details · {run.telemetry.stages.length} stages</summary>
      <p>Queue {run.telemetry.queue_ms ?? '—'} ms · First draft {run.telemetry.first_content_ms ?? '—'} ms · Active {run.telemetry.active_sec ?? '—'} s · Review pause {run.telemetry.human_pause_sec ?? 0} s</p>
      {run.telemetry.stages.map((stage, i) => <p key={i}>{stage.agent} {stage.target} · {stage.model} · {stage.latency_ms ?? '—'} ms · {stage.tokens ?? '—'} tokens
        {stage.search_ms != null && <> · Search {stage.search_ms} ms · {stage.cache_hits}/{stage.query_count} cached · {stage.source_count} sources</>}
      </p>)}
    </details>}
    <details>
      <summary style={{cursor: 'pointer'}}>Explore the evidence ({evidence.length})</summary>
      <label className="flex-col gap-50">Which source did the report cite?
        <select className="console-input" value={question} onChange={e => setQuestion(e.target.value)}>
          {['TAM', 'SAM', 'SOM', 'Competitor', 'Monthly infrastructure'].map(q => <option key={q}>{q}</option>)}
        </select>
      </label>
      <div aria-live="polite">
        {!answers.length && <p>Unknown. This report has no saved excerpt for {question}.</p>}
        {answers.map(row => <p key={row.evidence_id + row.value}>{row.value} · {row.status} ·
          {row.source.startsWith('https://') && <a target="_blank" rel="noreferrer" href={row.source}>{row.evidence_id}</a>} {row.excerpt}</p>)}
      </div>
      <input className="console-input" aria-label="Find a publisher or phrase" placeholder="Find a publisher or phrase" value={query} onChange={e => setQuery(e.target.value)} />
      {!matches.length && <p>No matching evidence. This report cannot substantiate that claim.</p>}
      {matches.map(row => <article key={row.id} style={{marginTop: 12}}>
        <strong>{row.id} · {row.publisher}</strong> · {row.kind === 'user_note' ? 'Provided by you · unverified' : row.kind} {row.retrieved_at?.slice(0,10)}
        <p>{row.excerpt}</p>
        {/^https:\/\//i.test(row.url) && <a href={row.url} target="_blank" rel="noreferrer">Inspect original source ↗</a>}
      </article>)}
    </details>
    <details>
      <summary style={{cursor: 'pointer'}}>Test market size and break-even</summary>
      <p>Illustrative inputs only. Annual revenue assumes a constant paying customer count. Changes stay on this page.</p>
      <label>Currency for all inputs (no conversion)
        <select className="console-input" value={currency} onChange={e => setCurrency(e.target.value)}>
          {['USD', 'INR', 'EUR', 'GBP'].map(c => <option key={c}>{c}</option>)}
        </select>
      </label>
      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))', gap: 12}}>
        {fields.map((name, i) => <label key={name} className="flex-col gap-50">{name.replace('$', currency)}
          <input type="number" className="console-input" min={0} max={[1, 2, 8].includes(i) ? 100 : 1e9} value={values[i]} onChange={e => {
            const next = Math.min(Number(e.target.max), Math.max(0, Number(e.target.value) || 0));
            setValues(values.map((v,j) => j === i ? next : v));
          }} />
        </label>)}
      </div>
      <p aria-live="polite">TAM {money.format(result.tam)} · SAM {money.format(result.sam)} · SOM {money.format(result.som)} ({result.customers} accounts)</p>
      <p>Recurring revenue {money.format(stats.mrr)} monthly · {money.format(stats.arr)} annualized</p>
      <p>Gross margin {stats.margin === null ? 'unknown without sales' : stats.margin.toFixed(1) + '%'} · Acquisition cost {stats.cac === null ? 'unknown without new customers' : money.format(stats.cac)} · Lifetime contribution {stats.ltv === null ? 'unknown at zero churn' : money.format(stats.ltv)}</p>
      <p>Net per month {money.format(stats.net)} · Runway {stats.runway === null ? 'no net burn' : stats.runway.toFixed(1) + ' months'}</p>
      <p>Monthly contribution after fixed costs {money.format(result.monthly)} · Break-even {result.breakEven === null ? 'unreachable at this margin' : result.breakEven + ' accounts'}</p>
      <small>TAM = accounts × price × 12. SAM applies reach. SOM applies adoption to reachable accounts. Break-even = fixed costs ÷ (price − variable cost), rounded up, before acquisition spend.</small>
      <p><small>Gross margin = unit contribution ÷ price. Acquisition cost = spend ÷ new customers. Lifetime contribution = unit contribution ÷ monthly churn rate. Runway = cash ÷ net monthly burn including acquisition.</small></p>
      <button type="button" className="btn btn-ghost" onClick={() => {setValues(defaults); setCurrency('USD');}}>Reset scenario</button>
    </details>
    <details>
      <summary style={{cursor: 'pointer'}}>30-day validation plan</summary>
      <ol style={{paddingLeft: 20}}>
        <li>Days 1–7 · Interview five buyers. Continue if three describe the same recurring pain.</li>
        <li>Days 8–14 · Show two price points. Ask two buyers to commit to a trial.</li>
        <li>Days 15–21 · Prototype one task. Observe three buyers and time their current workflow.</li>
        <li>Days 22–30 · Seek one paid pilot with a measurable time saving. Revisit the segment if nobody pays.</li>
      </ol>
    </details>
  </section>;
}
