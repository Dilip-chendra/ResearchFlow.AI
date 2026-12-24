import React, { useState, useEffect, Suspense, lazy } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { WorkspaceProvider, useWorkspace, useToastList } from './context/WorkspaceContext';
import { LandingPage } from './components/landing/LandingPage';
import type { PublicPageRoute } from './components/landing/PublicPages';
import type { AuthMode } from './components/auth/AuthView';
import { BrandSymbol } from './components/brand/BrandLogo';
import { X, CheckCircle2, AlertTriangle, Info } from 'lucide-react';

import { titleManager } from './lib/titleManager';

const AuthView = lazy(() => import('./components/auth/AuthView').then((m) => ({ default: m.AuthView })));
const PublicSubPage = lazy(() => import('./components/landing/PublicPages').then((m) => ({ default: m.PublicSubPage })));
const PricingModal = lazy(() => import('./components/pricing/PricingModal').then((m) => ({ default: m.PricingModal })));
const AuthenticatedShell = lazy(() => import('./components/layout/AuthenticatedShell').then((m) => ({ default: m.AuthenticatedShell })));
const SharedResearchPreviewModal = lazy(() =>
  import('./components/research/SharedResearchPreviewModal').then((m) => ({ default: m.SharedResearchPreviewModal }))
);

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-[#F6F4EF] flex items-center justify-center p-8 text-[#57564F]" aria-label="Loading module">
    <div className="flex flex-col items-center gap-3">
      <div className="w-8 h-8 border-2 border-[#0B5D4B] border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-mono tracking-wider uppercase text-[#57564F]">
        Loading Module
      </span>
    </div>
  </div>
);

const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToastList();

  return (
    <div className="fixed bottom-16 sm:bottom-4 right-3 left-3 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 max-w-sm sm:w-full pointer-events-none">
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';
        const isWarning = toast.type === 'warning';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto p-3.5 rounded-xl border shadow-lg flex items-start gap-2.5 text-xs transition-all animate-in fade-in slide-in-from-bottom-2 ${
              isSuccess
                ? 'bg-emerald-900 text-white border-emerald-800'
                : isError
                ? 'bg-rose-900 text-white border-rose-800'
                : isWarning
                ? 'bg-amber-900 text-white border-amber-800'
                : 'bg-zinc-900 text-white border-zinc-800'
            }`}
          >
            {isSuccess && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
            {isError && <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />}
            {isWarning && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
            {!isSuccess && !isError && !isWarning && <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}

            <div className="flex-1 leading-snug">{toast.text || (toast as any).message}</div>

            <button
              onClick={() => removeToast(toast.id)}
              className="text-zinc-400 hover:text-white p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

const MainApp: React.FC = () => {
  const { activeView, selectedJobId, isAuthenticated, isLoading, isPricingModalOpen, setIsPricingModalOpen } = useWorkspace();
  const [publicView, setPublicView] = useState<PublicPageRoute>('landing');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [shareToken, setShareToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const match = window.location.pathname.match(/^\/share\/research\/([^/?#]+)/i);
    return match ? decodeURIComponent(match[1]) : null;
  });

  const navigatePublic = (route: PublicPageRoute) => {
    setPublicView(route);
    if (typeof window !== 'undefined') {
      const targetPath = route === 'landing' ? '/' : `/${route}`;
      window.history.pushState({}, '', targetPath);
      window.scrollTo({ top: 0, behavior: 'instant' as any });
    }
  };

  // Synchronize browser tab title with active view & authentication state
  useEffect(() => {
    if (!isAuthenticated) {
      titleManager.setRoute(publicView);
    } else {
      if (activeView === 'research' && selectedJobId) {
        titleManager.setRoute('research', 'Research Job Details');
      } else {
        titleManager.setRoute(activeView);
      }
    }
  }, [isAuthenticated, publicView, activeView, selectedJobId]);

  // Handle URL path, hash, or query routing on load and browser history navigation
  useEffect(() => {
    const checkRoute = () => {
      const hash = window.location.hash.toLowerCase();
      const search = window.location.search;
      const pathname = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
      if (hash.startsWith('#verify-email') || search.includes('mode=verify-email') || pathname === '/verify-email') {
        setAuthMode('verify-email');
        setPublicView('auth');
      } else if (hash === '#login' || hash === '#signin' || search.includes('mode=login') || pathname === '/signin' || pathname === '/login' || pathname === '/auth') {
        setAuthMode('login');
        setPublicView('auth');
      } else if (hash === '#signup' || search.includes('mode=signup') || pathname === '/signup' || pathname === '/register' || pathname === '/create-account') {
        setAuthMode('signup');
        setPublicView('auth');
      } else if (hash === '#forgot' || hash === '#reset-password' || search.includes('mode=forgot') || search.includes('token=') || pathname === '/forgot' || pathname === '/reset-password') {
        setAuthMode('forgot');
        setPublicView('auth');
      } else if (hash === '#pricing' || pathname === '/pricing') {
        setPublicView('pricing');
      } else if (hash === '#features' || pathname === '/features') {
        setPublicView('features');
      } else if (hash === '#about' || pathname === '/about') {
        setPublicView('about');
      } else if (hash === '#contact' || pathname === '/contact') {
        setPublicView('contact');
      } else if (hash === '#docs' || pathname === '/docs' || pathname === '/documentation') {
        setPublicView('docs');
      } else if (hash === '#help' || pathname === '/help') {
        setPublicView('help');
      } else if (hash === '#privacy' || pathname === '/privacy') {
        setPublicView('privacy');
      } else if (hash === '#terms' || pathname === '/terms') {
        setPublicView('terms');
      } else if (hash === '#security' || pathname === '/security') {
        setPublicView('security');
      } else if (hash === '#checkout-success' || search.includes('checkout=success') || pathname === '/checkout-success') {
        setPublicView('checkout-success');
      } else if (hash === '#checkout-failed' || search.includes('checkout=failed') || pathname === '/checkout-failed') {
        setPublicView('checkout-failed');
      } else if (
        pathname !== '/' &&
        ![
          '/overview',
          '/research',
          '/company',
          '/war-room',
          '/advantage',
          '/bi-os',
          '/evidence',
          '/intelligence',
          '/campaigns',
          '/tasks',
          '/eval',
          '/audit',
          '/settings',
          '/architecture',
          '/admin',
        ].includes(pathname)
      ) {
        setPublicView('not-found');
      } else if (
        hash &&
        hash !== '#' &&
        ![
          '#problem',
          '#problem-spread',
          '#pipeline',
          '#signature-transform',
          '#evidence',
          '#product-in-action',
          '#intelligence-flow',
          '#conflict-detection',
          '#security-architecture',
        ].includes(hash)
      ) {
        setPublicView('not-found');
      } else {
        setPublicView('landing');
      }
    };
    checkRoute();
    window.addEventListener('hashchange', checkRoute);
    window.addEventListener('popstate', checkRoute);
    return () => {
      window.removeEventListener('hashchange', checkRoute);
      window.removeEventListener('popstate', checkRoute);
    };
  }, []);

  if (shareToken) {
    return (
      <>
        <Suspense fallback={<RouteFallback />}>
          <SharedResearchPreviewModal
            token={shareToken}
            isStandalonePage={true}
            onClose={() => {
              setShareToken(null);
              if (typeof window !== 'undefined') {
                window.history.replaceState({}, '', '/');
              }
            }}
          />
        </Suspense>
        <ToastContainer />
      </>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F6F4EF] flex flex-col items-center justify-center text-[#111210] gap-4">
        <BrandSymbol size="lg" animated={true} variant="editorial" />
        <p className="text-xs font-semibold tracking-wider text-[#57564F]">
          Initializing Evidence Workspace...
        </p>
      </div>
    );
  }

  // If not logged in, render Landing, Auth, or Public Information Routes
  if (!isAuthenticated) {
    if (publicView === 'landing') {
      return (
        <>
          <LandingPage
            onSignIn={() => {
              setAuthMode('login');
              setPublicView('auth');
              window.scrollTo({ top: 0, behavior: 'instant' as any });
            }}
            onGetStarted={() => {
              setAuthMode('signup');
              setPublicView('auth');
              window.scrollTo({ top: 0, behavior: 'instant' as any });
            }}
            onNavigate={navigatePublic}
          />
          {isPricingModalOpen && (
            <Suspense fallback={null}>
              <PricingModal
                isOpen={isPricingModalOpen}
                onClose={() => setIsPricingModalOpen(false)}
              />
            </Suspense>
          )}
          <ToastContainer />
        </>
      );
    }

    if (publicView === 'auth') {
      return (
        <>
          <Suspense fallback={<div className="min-h-screen bg-[#F6F4EF]" />}>
            <AuthView
              initialMode={authMode}
              onBackToLanding={() => {
                navigatePublic('landing');
              }}
            />
            {isPricingModalOpen && (
              <PricingModal
                isOpen={isPricingModalOpen}
                onClose={() => setIsPricingModalOpen(false)}
              />
            )}
          </Suspense>
          <ToastContainer />
        </>
      );
    }

    return (
      <>
        <Suspense fallback={<div className="min-h-screen bg-[#F6F4EF]" />}>
          <PublicSubPage
            route={publicView}
            onNavigate={navigatePublic}
            onSignIn={() => {
              setAuthMode('login');
              setPublicView('auth');
              window.scrollTo({ top: 0, behavior: 'instant' as any });
            }}
            onGetStarted={() => {
              setAuthMode('signup');
              setPublicView('auth');
              window.scrollTo({ top: 0, behavior: 'instant' as any });
            }}
          />
        </Suspense>
        {isPricingModalOpen && (
          <Suspense fallback={null}>
            <PricingModal
              isOpen={isPricingModalOpen}
              onClose={() => setIsPricingModalOpen(false)}
            />
          </Suspense>
        )}
        <ToastContainer />
      </>
    );
  }

  // Authenticated workspace dashboard (lazy shell keeps landing JS free of workspace chrome)
  return (
    <>
      <Suspense fallback={<RouteFallback />}>
        <AuthenticatedShell />
      </Suspense>
      <ToastContainer />
    </>
  );
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider>
        <MainApp />
      </WorkspaceProvider>
    </QueryClientProvider>
  );
}
