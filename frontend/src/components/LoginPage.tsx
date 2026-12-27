import React, { useState } from 'react';
import {
  checkAuthMe,
  loginUser,
  registerUser,
  setStoredApiKey,
} from '../services/api';

interface LoginPageProps {
  onSuccess: (email: string) => void;
  onBackToLanding: () => void;
  onContinueDemo: () => void;
}

type AuthTab = 'signin' | 'signup' | 'apikey';

export const LoginPage: React.FC<LoginPageProps> = ({
  onSuccess,
  onBackToLanding,
  onContinueDemo,
}) => {
  const [tab, setTab] = useState<AuthTab>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (tab === 'apikey') {
      if (!apiKey.trim()) {
        setError('Please enter your workspace API key.');
        return;
      }
      setSubmitting(true);
      try {
        setStoredApiKey(apiKey.trim());
        const me = await checkAuthMe();
        onSuccess(me.email || 'service@internal');
      } catch (err) {
        setStoredApiKey('');
        setError(err instanceof Error ? err.message : 'Invalid API key.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res =
        tab === 'signup'
          ? await registerUser(cleanEmail, password)
          : await loginUser(cleanEmail, password);
      onSuccess(res.user.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="bezel-viewport"
      style={{
        minHeight: '100dvh',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        className="console-shell"
        style={{
          maxWidth: '480px',
          minHeight: 'auto',
          padding: '26px',
          gap: '16px',
        }}
      >
        <div className="flex-row items-center justify-between gap-75">
          <div className="flex-row items-center gap-75">
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: '9px',
                background: 'linear-gradient(135deg, #141619, #2E3238)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '13px',
              }}
            >
              AI
            </div>
            <div className="flex-col">
              <span className="t-section-title">Venture Studio Access</span>
              <span className="t-micro">Sign in to create &amp; manage startup runs</span>
            </div>
          </div>

          <button type="button" className="btn btn-sm btn-ghost" onClick={onBackToLanding}>
            ← Home
          </button>
        </div>

        {/* Mode Switcher */}
        <div
          className="flex-row items-center gap-50"
          style={{
            backgroundColor: 'rgba(255,255,255,0.6)',
            padding: '4px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-default)',
          }}
        >
          {(
            [
              ['signin', 'Sign In'],
              ['signup', 'Create Account'],
              ['apikey', 'API Key'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`btn btn-sm ${tab === id ? 'btn-secondary' : 'btn-ghost'}`}
              style={{ flex: 1 }}
              onClick={() => {
                setTab(id);
                setError(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div
            className="bento-inner t-body"
            style={{
              backgroundColor: 'var(--telemetry-coral-soft)',
              borderColor: 'var(--telemetry-coral)',
              color: 'var(--telemetry-coral)',
              fontSize: '13px',
            }}
          >
            {error}
          </div>
        )}

        <form className="bento-card-white flex-col gap-100" onSubmit={handleSubmit}>
          {tab === 'apikey' ? (
            <label className="flex-col gap-25">
              <span className="t-micro" style={{ fontWeight: 600 }}>
                WORKSPACE API KEY (.env API_KEY)
              </span>
              <div className="flex-row gap-50">
                <input
                  type={showSecret ? 'text' : 'password'}
                  className="console-input font-mono"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Paste your workspace API key..."
                  autoComplete="off"
                  style={{ flex: 1 }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => setShowSecret((s) => !s)}
                >
                  {showSecret ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
          ) : (
            <>
              <label className="flex-col gap-25">
                <span className="t-micro" style={{ fontWeight: 600 }}>
                  EMAIL ADDRESS
                </span>
                <input
                  type="email"
                  className="console-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="founder@startup.io"
                  autoComplete="email"
                  required
                />
              </label>

              <label className="flex-col gap-25">
                <span className="t-micro" style={{ fontWeight: 600 }}>
                  PASSWORD {tab === 'signup' ? '(MIN 8 CHARS)' : ''}
                </span>
                <div className="flex-row gap-50">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    className="console-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                    minLength={8}
                    required
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setShowSecret((s) => !s)}
                  >
                    {showSecret ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>
            </>
          )}

          <button type="submit" className="btn btn-md btn-primary" disabled={submitting}>
            {submitting
              ? 'Verifying...'
              : tab === 'signup'
              ? 'Create Account & Enter Studio ↗'
              : tab === 'apikey'
              ? 'Verify API Key & Enter ↗'
              : 'Sign In to Studio ↗'}
          </button>
        </form>

        <div className="flex-row items-center justify-between flex-wrap gap-50">
          <span className="t-micro">PBKDF2-SHA256 + HS256 JWT secured</span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onContinueDemo}
            style={{ color: 'var(--telemetry-indigo)' }}
          >
            Preview Sample Benchmark →
          </button>
        </div>
      </div>
    </div>
  );
};
