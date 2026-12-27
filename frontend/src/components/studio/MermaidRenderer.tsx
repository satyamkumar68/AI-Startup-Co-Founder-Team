import React, { useEffect, useState } from 'react';


interface MermaidRendererProps {
  chart: string;
}

const removeStrayMermaidErrors = () => {
  if (typeof document === 'undefined') return;
  try {
    const stray = document.querySelectorAll('[id^="dmermaid"], [id^="mermaid-"], .error-icon');
    stray.forEach((el) => {
      if (el.parentElement === document.body) {
        el.remove();
      }
    });
  } catch {
    // Ignore DOM cleanup issues
  }
};

function sanitizeMermaidClient(raw: string): string {
  if (!raw) return 'flowchart TD\n  Client["Client App"] --> API["API Gateway"]';
  let cleaned = raw.trim();

  if (cleaned.startsWith('```')) {
    const lines = cleaned.replace(/%%\{[\s\S]*?\}%%/g, '').split('\n');
    if (lines[0].startsWith('```')) lines.shift();
    if (lines.length && lines[lines.length - 1].startsWith('```')) lines.pop();
    cleaned = lines.join('\n').trim();
  }

  const validTypes = [
    'graph',
    'flowchart',
    'sequenceDiagram',
    'classDiagram',
    'stateDiagram',
    'erDiagram',
    'gantt',
    'pie',
    'mindmap',
  ];

  const lines = cleaned.replace(/%%\{[\s\S]*?\}%%/g, '').split('\n');
  const firstNonEmptyIdx = lines.findIndex((l) => l.trim().length > 0);
  if (firstNonEmptyIdx === -1) {
    return 'flowchart TD\n  Client["Client App"] --> API["API Gateway"]';
  }

  const firstLine = lines[firstNonEmptyIdx].trim();
  const hasValidType = validTypes.some((t) => firstLine.startsWith(t));
  if (!hasValidType && ['-->', '->', '→', '[', '(', '{'].some((sym) => firstLine.includes(sym))) {
    lines.splice(firstNonEmptyIdx, 0, 'flowchart TD');
  }

  const sanitizedLines: string[] = [];
  for (const line of lines) {
    const stripped = line.trim();
    if (
      !stripped ||
      stripped.startsWith('%%') ||
      validTypes.some((t) => stripped.startsWith(t)) ||
      stripped.startsWith('subgraph') ||
      stripped.startsWith('end')
    ) {
      sanitizedLines.push(line);
      continue;
    }

    let l = line
      .replace(/(?<![-.=\w])(?:→|⇒|—>)(?![-.=>\w])/g, '-->')
      .replace(/(?<![-.=\w])->(?![-.=>\w])/g, '-->');

    l = l.replace(
      /(^|\s*-->\s*|\s*==>\s*|\s*-\.->\s*|\|[^|\n]*\|\s*)([A-Za-z0-9_]+(?:\s+[A-Za-z0-9_]+)+)(\s*(?:\[\(|\(\[|\[\[|\(\(|\{\{|\[|\(|\{|>))/g,
      (_m, prefix, nodeId, shapeOpen) => `${prefix}${nodeId.trim().replace(/\s+/g, '_')}${shapeOpen}`
    );

    l = l.replace(/([A-Za-z0-9_]+)\[([^([\n"][^\]\n]*)\]/g, (match, nodeId, inner) => {
      if (!inner.startsWith('"') && /[():&]/.test(inner)) {
        return `${nodeId}["${inner.replace(/"/g, "'")}"]`;
      }
      return match;
    });

    sanitizedLines.push(l);
  }

  return sanitizedLines.join('\n');
}

function sanitizeSvg(rawSvg: string): string {
  if (!rawSvg) return '';
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() !== 'svg') return '';
    const forbiddenTags = [
      'script',
      'foreignobject',
      'iframe',
      'object',
      'embed',
      'style',
      'img',
      'image',
      'audio',
      'video',
      'source',
      'track',
    ];
    for (const tag of forbiddenTags) {
      root.querySelectorAll(tag).forEach((el) => el.remove());
    }
    const allElements = [root, ...Array.from(root.querySelectorAll('*'))];
    for (const el of allElements) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim().toLowerCase();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if (
          (name === 'href' || name === 'xlink:href') &&
          (val.startsWith('javascript:') || val.startsWith('data:'))
        ) {
          el.removeAttribute(attr.name);
        }
      }
    }
    return new XMLSerializer().serializeToString(root);
  } catch {
    return '';
  }
}

export const MermaidRenderer: React.FC<MermaidRendererProps> = ({ chart }) => {
  const [svg, setSvg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showRaw, setShowRaw] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);

  const sanitized = sanitizeMermaidClient(chart);

  useEffect(() => {
    let active = true;
    const renderDiagram = async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        if (!active) return;
        mermaid.initialize({
          startOnLoad: false,
          theme: 'base',
          themeVariables: {
            primaryColor: '#FFFFFF',
            primaryTextColor: '#141619',
            primaryBorderColor: '#6675FF',
            lineColor: '#646B73',
            secondaryColor: '#F3F4F7',
            tertiaryColor: '#FEF3C7',
            fontFamily: 'Geist, sans-serif',
          },
          securityLevel: 'strict',
          flowchart: { htmlLabels: false },
        });
        const id = `mermaid-arch-${Math.random().toString(36).slice(2, 9)}`;
        const result = await mermaid.render(id, sanitized);
        if (active) {
          setSvg(sanitizeSvg(result.svg));
          setErrorMsg(null);
        }
      } catch (err) {
        removeStrayMermaidErrors();
        if (active) {
          setSvg('');
          setErrorMsg(err instanceof Error ? err.message : 'Unable to parse Mermaid diagram syntax.');
        }
      }
    };

    renderDiagram();
    return () => {
      active = false;
      removeStrayMermaidErrors();
    };
  }, [sanitized]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sanitized);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'architecture-diagram.svg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bento-card-white flex-col gap-100">
      <div className="flex-row items-center justify-between flex-wrap gap-75">
        <span className="t-section-title">System Architecture Blueprint</span>

        <div className="flex-row items-center gap-50 flex-wrap">
          {!showRaw && (
            <>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                title="Zoom out"
              >
                −
              </button>
              <span className="t-micro font-mono tabular" style={{ minWidth: '40px', textAlign: 'center' }}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
                title="Zoom in"
              >
                +
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZoom(1)}>
                Reset
              </button>
            </>
          )}
          <button
            type="button"
            className={`btn btn-sm ${showRaw ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setShowRaw((prev) => !prev)}
          >
            {showRaw ? 'Rendered View' : 'Mermaid Source'}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={handleCopy}>
            {copied ? 'Copied' : 'Copy Code'}
          </button>
          {svg && (
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleDownloadSvg}>
              Export SVG
            </button>
          )}
        </div>
      </div>

      {errorMsg && !showRaw && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--telemetry-amber)',
            backgroundColor: 'var(--telemetry-amber-soft)',
            color: 'var(--telemetry-amber-bright)',
          }}
          className="t-micro"
        >
          Diagram fallback to source: {errorMsg}
        </div>
      )}

      {showRaw || !svg ? (
        <pre
          className="font-mono"
          style={{
            padding: '16px',
            backgroundColor: 'var(--surface-card)',
            border: '1px solid var(--border-default)',
            borderRadius: 'var(--radius-md)',
            overflowX: 'auto',
            color: 'var(--text-primary)',
            fontSize: '12.5px',
            lineHeight: 1.6,
          }}
        >
          {sanitized}
        </pre>
      ) : (
        <div
          className="reticle-box"
          style={{
            backgroundColor: '#FAFBFD',
            border: '1px solid var(--border-default)',
            borderRadius: 'var(--radius-md)',
            padding: '22px',
            overflow: 'auto',
            minHeight: '250px',
          }}
        >
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
              transition: 'transform 160ms ease',
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      )}
    </div>
  );
};
