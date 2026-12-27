import React, { useState, useEffect, useCallback } from 'react';
import { WindowSizeControls, type WindowSizeMode } from './shell/WindowSizeControls';

interface LandingPageProps {
  isAuthenticated: boolean;
  userEmail?: string | null;
  onSample: () => void;
  onStartWithIdea: (idea: string) => void;
  onOpenStudio: () => void;
  onOpenLogin: () => void;
}

const AGENTS = [
  { name: 'Market Analyst', desc: 'Cited TAM/SAM/SOM sizing and competitor teardown.' },
  { name: 'Product Manager', desc: '8-week MVP scope, user personas, and P0 backlog.' },
  { name: 'Tech Architect', desc: 'Cloud stack, Mermaid diagram, and monthly cost.' },
  { name: 'CEO Critic & Pitch', desc: 'Rubric gate, peer debate, and 16:9 investor deck.' },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  isAuthenticated,
  userEmail,
  onSample,
  onStartWithIdea,
  onOpenStudio,
  onOpenLogin,
}) => {
  const [starterIdea, setStarterIdea] = useState('');
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [windowMode, setWindowMode] = useState<WindowSizeMode>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 1280 ? 'maximized' : 'standard'
  );
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);

  const toggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setWindowMode('maximized');
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setWindowMode((m) => (m === 'maximized' ? 'standard' : 'maximized'));
    }
  }, []);

  useEffect(() => {
    const onFs = () => setIsNativeFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -ny * 10, ry: nx * 12 });
  };

  if (windowMode === 'minimized') {
    return (
      <div className="bezel-viewport is-minimized">
        <div className="console-shell flex-row items-center justify-between gap-75" style={{ padding: '12px 18px' }}>
          <span className="t-micro font-mono">AI Co-Founder — Minimized</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setWindowMode('standard')}>
            Restore View
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`bezel-viewport ${
        windowMode === 'maximized' || isNativeFullscreen ? 'is-full-edge' : ''
      } ${windowMode === 'compact' ? 'is-compact' : ''}`}
      style={{ backgroundColor: '#090A0C', padding: windowMode === 'maximized' || isNativeFullscreen ? 0 : '14px' }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: windowMode === 'compact' ? '960px' : '1440px',
          margin: '0 auto',
          borderRadius: windowMode === 'maximized' || isNativeFullscreen ? 0 : '18px',
          overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.08)',
          backgroundColor: '#090A0C',
          color: '#F5F5F4',
        }}
      >
        {/* Split-Screen Hero */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
            minHeight: '640px',
          }}
        >
          {/* Left Editorial Rail (Warm Stone #D5CBC1) */}
          <div
            style={{
              backgroundColor: '#D5CBC1',
              color: '#141619',
              padding: '28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Faint architectural grid */}
            <svg
              aria-hidden="true"
              viewBox="0 0 320 520"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.18, pointerEvents: 'none' }}
            >
              <line x1="0" y1="140" x2="320" y2="140" stroke="#141619" strokeWidth="1" />
              <line x1="0" y1="360" x2="320" y2="360" stroke="#141619" strokeWidth="1" />
              <polygon points="160,60 280,290 40,290" fill="none" stroke="#141619" strokeWidth="1" />
            </svg>

            {/* Top-left Prism Logo */}
            <div className="flex-row items-center gap-75" style={{ position: 'relative', zIndex: 1 }}>
              <svg width="30" height="30" viewBox="0 0 40 40" fill="none">
                <polygon
                  className="monolith-stroke"
                  points="20,4 36,34 4,34"
                  stroke="#141619"
                  strokeWidth="2.2"
                  fill="none"
                />
                <line x1="20" y1="4" x2="20" y2="34" stroke="#141619" strokeWidth="1.4" opacity="0.6" />
              </svg>
              <span style={{ fontWeight: 700, fontSize: '16px', letterSpacing: '-0.02em' }}>AI Co-Founder</span>
            </div>

            {/* Bottom-left Editorial Headline */}
            <div style={{ position: 'relative', zIndex: 1, marginTop: '48px' }}>
              <h1
                className="hero-stagger-1"
                style={{
                  fontFamily: 'Georgia, "Times New Roman", serif',
                  fontSize: 'clamp(2.1rem, 3.6vw, 3.1rem)',
                  fontWeight: 400,
                  lineHeight: 1.05,
                  letterSpacing: '-0.02em',
                  color: '#141619',
                  margin: 0,
                }}
              >
                One idea.
                <br />
                Four
                <br />
                co-founders.
              </h1>
            </div>
          </div>

          {/* Right Obsidian Stage (#090A0C) */}
          <div
            className="monolith-curtain"
            onMouseMove={handleStageMouseMove}
            onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
            style={{
              background: 'radial-gradient(circle at 50% 42%, #151821 0%, #090A0C 68%)',
              padding: '24px 32px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gridColumn: 'span 2',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Top Minimalist Nav */}
            <header className="flex-row items-center justify-between gap-100 flex-wrap" style={{ position: 'relative', zIndex: 2 }}>
              <nav className="flex-row items-center gap-150" style={{ fontSize: '13px', color: 'rgba(245,245,244,0.72)' }}>
                <a href="#agents" style={{ color: 'inherit', textDecoration: 'none' }}>Agents</a>
                <a href="#exports" style={{ color: 'inherit', textDecoration: 'none' }}>Exports</a>
              </nav>

              <div className="flex-row items-center gap-75 flex-wrap">
                <WindowSizeControls
                  mode={windowMode}
                  onChangeMode={setWindowMode}
                  isNativeFullscreen={isNativeFullscreen}
                  onToggleFullscreen={toggleFullscreen}
                />
                {isAuthenticated ? (
                  <button type="button" className="btn btn-sm btn-primary" onClick={onOpenStudio}>
                    {userEmail ? `${userEmail.split('@')[0]} · Studio` : 'Open Studio'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={onOpenLogin}
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.08)',
                      color: '#F5F5F4',
                      border: '1px solid rgba(255,255,255,0.16)',
                      borderRadius: '8px',
                    }}
                  >
                    Sign In
                  </button>
                )}
              </div>
            </header>

            {/* Centerpiece: Mouse-Reactive 3D Glowing Prism over Monolithic Slab */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '32px 0',
                position: 'relative',
                perspective: '900px',
              }}
            >
              {/* Ambient floor reflection */}
              <div
                aria-hidden="true"
                className="monolith-beam-pulse"
                style={{
                  position: 'absolute',
                  width: '340px',
                  height: '120px',
                  bottom: '4px',
                  background: 'radial-gradient(ellipse at center, rgba(251, 191, 36, 0.42), rgba(245, 158, 11, 0.14) 50%, transparent 72%)',
                  filter: 'blur(18px)',
                  pointerEvents: 'none',
                }}
              />

              {/* 3D Interactive Stage: True 360° Rotating Pyramid + Steady Monolithic Slab */}
              <div
                style={{
                  position: 'relative',
                  width: '300px',
                  height: '240px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                  transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  transformStyle: 'preserve-3d',
                }}
              >
                {/* 360° Rotating 3D Golden Pyramid */}
                <div style={{ perspective: '700px', marginBottom: '-16px', zIndex: 2 }}>
                  <div className="monolith-pyramid-3d">
                    <div className="monolith-pyramid-face" style={{ transform: 'rotateY(0deg) translateZ(48px) rotateX(22deg)' }} />
                    <div className="monolith-pyramid-face" style={{ transform: 'rotateY(90deg) translateZ(48px) rotateX(22deg)' }} />
                    <div className="monolith-pyramid-face" style={{ transform: 'rotateY(180deg) translateZ(48px) rotateX(22deg)' }} />
                    <div className="monolith-pyramid-face" style={{ transform: 'rotateY(270deg) translateZ(48px) rotateX(22deg)' }} />
                  </div>
                </div>

                {/* Steady Dark Monolithic Slab + Volumetric Light Beam */}
                <svg viewBox="0 0 300 100" style={{ width: '300px', height: '100px', zIndex: 1 }}>
                  <defs>
                    <linearGradient id="beamGlow" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="rgba(254,243,199,0.85)" />
                      <stop offset="45%" stopColor="rgba(245,158,11,0.3)" />
                      <stop offset="100%" stopColor="rgba(245,158,11,0)" />
                    </linearGradient>
                  </defs>
                  <polygon className="monolith-beam-pulse" points="116,32 184,32 222,100 78,100" fill="url(#beamGlow)" />
                  <polygon points="36,8 264,8 282,32 18,32" fill="#14161B" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
                  <line x1="36" y1="8" x2="264" y2="8" stroke="rgba(253,230,138,0.55)" strokeWidth="1.2" />
                </svg>

                {[
                  { left: '41%', bottom: '18px', size: 3, delay: '0s' },
                  { left: '46%', bottom: '26px', size: 2, delay: '0.6s' },
                  { left: '51%', bottom: '14px', size: 3, delay: '1.2s' },
                  { left: '56%', bottom: '22px', size: 2, delay: '1.8s' },
                  { left: '44%', bottom: '10px', size: 2, delay: '2.3s' },
                  { left: '53%', bottom: '30px', size: 3, delay: '0.3s' },
                ].map((p, i) => (
                  <span
                    key={i}
                    aria-hidden="true"
                    className="monolith-particle"
                    style={{
                      position: 'absolute',
                      left: p.left,
                      bottom: p.bottom,
                      width: p.size,
                      height: p.size,
                      borderRadius: '50%',
                      background: '#FEF3C7',
                      boxShadow: '0 0 8px #FBBF24',
                      animationDelay: p.delay,
                      zIndex: 3,
                    }}
                  />
                ))}
              </div>
            </div>

            <button type="button" className="btn btn-secondary" onClick={onSample} style={{ position: 'relative', zIndex: 2 }}>
              Explore a sample report · no login
            </button>
            {/* Bottom Description + Prompt/Launch CTA */}
            <form
              className="flex-row items-center justify-between gap-100 flex-wrap"
              style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '16px', position: 'relative', zIndex: 2 }}
              onSubmit={(e) => {
                e.preventDefault();
                onStartWithIdea(
                  starterIdea.trim() || 'Voice AI receptionist for dental clinics that syncs with EHR'
                );
              }}
            >
              <input
                type="text"
                className="console-input"
                value={starterIdea}
                onChange={(e) => setStarterIdea(e.target.value)}
                maxLength={500}
                placeholder="Enter a startup idea to validate..."
                style={{
                  flex: '1 1 260px',
                  backgroundColor: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  color: '#F5F5F4',
                  padding: '10px 14px',
                  borderRadius: '8px',
                }}
              />
              <button
                type="submit"
                className="btn btn-md"
                style={{
                  backgroundColor: '#F5F5F4',
                  color: '#090A0C',
                  fontWeight: 600,
                  borderRadius: '8px',
                  padding: '10px 18px',
                }}
              >
                Launch Workspace →
              </button>
            </form>
          </div>
        </div>

        {/* Below-the-Fold 4-Agent Bento Strip */}
        <div
          id="agents"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1px',
            backgroundColor: 'rgba(255,255,255,0.08)',
            borderTop: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          {AGENTS.map((a, idx) => (
            <div key={a.name} style={{ backgroundColor: '#090A0C', padding: '20px 22px' }}>
              <div className="font-mono" style={{ fontSize: '11px', color: '#F59E0B', marginBottom: '6px' }}>
                0{idx + 1}
              </div>
              <div style={{ fontWeight: 600, fontSize: '14.5px', marginBottom: '4px' }}>{a.name}</div>
              <div style={{ fontSize: '12.5px', color: 'rgba(245,245,244,0.65)', lineHeight: 1.5 }}>{a.desc}</div>
            </div>
          ))}
        </div>

        {/* Export Strip */}
        <footer
          id="exports"
          className="flex-row items-center justify-between gap-100 flex-wrap"
          style={{
            padding: '14px 24px',
            borderTop: '1px solid rgba(255,255,255,0.08)',
            fontSize: '12px',
            color: 'rgba(245,245,244,0.55)',
          }}
        >
          <span>Exports: PDF Report · 16:9 PPTX Deck · Financial CSV · Markdown</span>
          <span>Local Ollama or Cloud BYOK</span>
        </footer>
      </div>
    </div>
  );
};
