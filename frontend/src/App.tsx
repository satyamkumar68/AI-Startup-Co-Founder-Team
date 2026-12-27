import React, { useState, useEffect, useCallback } from 'react';
import { VentureStudio } from './components/VentureStudio';
import { RunHistoryDrawer } from './components/studio/RunHistoryDrawer';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import {
  checkAuthMe,
  checkHealth,
  clearAuthCredentials,
} from './services/api';

type AppPage = 'landing' | 'login' | 'studio';

function resolveInitialPage(): AppPage {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (params.get('run') || path.startsWith('/studio')) return 'studio';
  if (path.startsWith('/login')) return 'login';
  return 'landing';
}

export const App: React.FC = () => {
  const [page, setPage] = useState<AppPage>(() => resolveInitialPage());
  const [preview, setPreview] = useState(false);
  const [starterIdea, setStarterIdea] = useState<string | undefined>(undefined);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [backendConnected, setBackendConnected] = useState<boolean | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  const navigate = useCallback((next: AppPage) => {
    setPage(next);
    const targetPath = next === 'landing' ? '/' : `/${next}`;
    if (window.location.pathname !== targetPath) {
      const search = next === 'studio' ? window.location.search : '';
      window.history.pushState({}, '', `${targetPath}${search}`);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setPage(resolveInitialPage());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const res = await checkHealth();
        if (active) setBackendConnected(res.status === 'ok');
      } catch {
        if (active) setBackendConnected(false);
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    checkAuthMe()
      .then((me) => {
        if (!active) return;
        setIsAuthenticated(Boolean(me.authenticated));
        setUserEmail(me.email || null);
      })
      .catch(() => {
        if (!active) return;
        setIsAuthenticated(false);
        setUserEmail(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenStudio = useCallback(
    async (ideaText?: string) => {
      if (ideaText) setStarterIdea(ideaText);
      try {
        const me = await checkAuthMe();
        setIsAuthenticated(Boolean(me.authenticated));
        setUserEmail(me.email || null);
        navigate('studio');
      } catch {
        // Production backend requires sign-in before creating live runs
        navigate('login');
      }
    },
    [navigate]
  );

  const handleSignOut = useCallback(() => {
    try { if (userEmail) sessionStorage.removeItem('venture:draft:' + userEmail.toLowerCase()); } catch { /* Storage disabled. */ }
    clearAuthCredentials();
    setStarterIdea(undefined);
    setPreview(false);
    setSelectedRunId(null);
    setHistoryOpen(false);
    setIsAuthenticated(false);
    setUserEmail(null);
    navigate('login');
  }, [navigate, userEmail]);

  if (page === 'landing') {
    return (
      <LandingPage
        isAuthenticated={isAuthenticated}
        userEmail={userEmail}
        onSample={() => { setSelectedRunId(null); setPreview(true); navigate('studio'); }}
        onStartWithIdea={(text) => handleOpenStudio(text)}
        onOpenStudio={() => navigate('studio')}
        onOpenLogin={() => navigate('login')}
      />
    );
  }

  if (page === 'login') {
    return (
      <LoginPage
        onSuccess={(email) => {
          setIsAuthenticated(true);
          setUserEmail(email);
          navigate('studio');
        }}
        onBackToLanding={() => navigate('landing')}
        onContinueDemo={() => navigate('studio')}
      />
    );
  }

  return (
    <>
      <VentureStudio
        selectedRunId={selectedRunId}
        backendConnected={backendConnected}
        preview={preview}
        initialIdea={starterIdea}
        onLoginRequired={(draft) => {
          setStarterIdea(draft);
          navigate('login');
        }}
        userEmail={userEmail}
        onSignOut={handleSignOut}
        onNavigateLanding={() => { setPreview(false); setSelectedRunId(null); navigate('landing'); }}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      <RunHistoryDrawer
        key={userEmail ?? "guest"}
        isOpen={historyOpen}
        activeRunId={selectedRunId}
        onClose={() => setHistoryOpen(false)}
        onSelectRun={(runId) => setSelectedRunId(runId)}
      />
    </>
  );
};

export default App;
