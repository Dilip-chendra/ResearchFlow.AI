import React, { useState, useEffect, Suspense, lazy } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { OverviewDashboard } from './components/overview/OverviewDashboard';
import { WarRoomView } from './components/warroom/WarRoomView';
import { ResearchListView } from './components/research/ResearchListView';
import { EvidenceExplorerView } from './components/evidence/EvidenceExplorerView';
import { IntelligenceView } from './components/intelligence/IntelligenceView';
import { CampaignsView } from './components/campaigns/CampaignsView';
import { TasksView } from './components/tasks/TasksView';
import { EvaluationView } from './components/evaluation/EvaluationView';
import { AuditView } from './components/audit/AuditView';
import { SettingsView } from './components/settings/SettingsView';
import { ArchitectureView } from './components/architecture/ArchitectureView';
import { CompanyIntelligenceDashboard } from './components/company/CompanyIntelligenceDashboard';
import { IntelligenceAdvantageCenterView } from './components/advantage/IntelligenceAdvantageCenterView';
import { AdminControlCenterView } from './components/admin/AdminControlCenterView';
import { NewResearchModal } from './components/research/NewResearchModal';
import { AuthView, AuthMode } from './components/auth/AuthView';
import { LandingPage } from './components/landing/LandingPage';
import { PublicSubPage, PublicPageRoute } from './components/landing/PublicPages';
import { OnboardingModal } from './components/auth/OnboardingModal';
import { PricingModal } from './components/pricing/PricingModal';
import { BrandSymbol } from './components/brand/BrandLogo';
import { X, CheckCircle2, AlertTriangle, Info } from 'lucide-react';

import { titleManager } from './lib/titleManager';

const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useWorkspace();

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
            {!isSuccess && !isError && !isWarning && <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />}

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

  const navigatePublic = (route: PublicPageRoute) => {
    setPublicView(route);
    if (typeof window !== 'undefined') {
      window.location.hash = route === 'landing' ? '' : `#${route}`;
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

  // Handle URL hash or query routing on load
  useEffect(() => {
    const checkRoute = () => {
      const hash = window.location.hash.toLowerCase();
      const search = window.location.search;
      if (hash.startsWith('#verify-email') || search.includes('mode=verify-email')) {
        setAuthMode('verify-email');
        setPublicView('auth');
      } else if (hash === '#login' || search.includes('mode=login')) {
        setAuthMode('login');
        setPublicView('auth');
      } else if (hash === '#signup' || search.includes('mode=signup')) {
        setAuthMode('signup');
        setPublicView('auth');
      } else if (hash === '#forgot' || search.includes('mode=forgot') || search.includes('token=')) {
        setAuthMode('forgot');
        setPublicView('auth');
      } else if (hash === '#pricing') {
        setPublicView('pricing');
      } else if (hash === '#features') {
        setPublicView('features');
      } else if (hash === '#about') {
        setPublicView('about');
      } else if (hash === '#contact') {
        setPublicView('contact');
      } else if (hash === '#docs') {
        setPublicView('docs');
      } else if (hash === '#help') {
        setPublicView('help');
      } else if (hash === '#privacy') {
        setPublicView('privacy');
      } else if (hash === '#terms') {
        setPublicView('terms');
      } else if (hash === '#security') {
        setPublicView('security');
      } else if (hash && hash !== '#' && !['#problem', '#pipeline', '#evidence', '#intelligence-flow', '#conflict-detection', '#security-architecture'].includes(hash)) {
        setPublicView('not-found');
      } else {
        setPublicView('landing');
      }
    };
    checkRoute();
    window.addEventListener('hashchange', checkRoute);
    return () => window.removeEventListener('hashchange', checkRoute);
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0A0B0F] flex flex-col items-center justify-center text-slate-300 gap-4">
        <BrandSymbol size="lg" animated={true} variant="gold" />
        <p className="text-xs font-semibold tracking-wider text-slate-400">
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
          <PricingModal
            isOpen={isPricingModalOpen}
            onClose={() => setIsPricingModalOpen(false)}
          />
          <ToastContainer />
        </>
      );
    }

    if (publicView === 'auth') {
      return (
        <>
          <AuthView
            initialMode={authMode}
            onBackToLanding={() => {
              navigatePublic('landing');
            }}
          />
          <PricingModal
            isOpen={isPricingModalOpen}
            onClose={() => setIsPricingModalOpen(false)}
          />
          <ToastContainer />
        </>
      );
    }

    return (
      <>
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
        <PricingModal
          isOpen={isPricingModalOpen}
          onClose={() => setIsPricingModalOpen(false)}
        />
        <ToastContainer />
      </>
    );
  }

  // Authenticated workspace dashboard
  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col text-[#0F172A] font-sans antialiased">
      <Navbar />
      <div className="flex-1 flex flex-col md:flex-row">
        <Sidebar />
        <main className="flex-1 p-4 md:p-6 lg:p-10 pb-24 md:pb-10 max-w-7xl w-full mx-auto overflow-x-hidden overflow-y-auto">
          {activeView === 'overview' && <OverviewDashboard />}
          {activeView === 'company' && <CompanyIntelligenceDashboard />}
          {activeView === 'war-room' && <WarRoomView />}
          {activeView === 'advantage' && <IntelligenceAdvantageCenterView />}
          {activeView === 'research' && <ResearchListView />}
          {activeView === 'evidence' && <EvidenceExplorerView />}
          {activeView === 'intelligence' && <IntelligenceView />}
          {activeView === 'campaigns' && <CampaignsView />}
          {activeView === 'tasks' && <TasksView />}
          {activeView === 'evaluation' && <EvaluationView />}
          {activeView === 'audit' && <AuditView />}
          {(activeView === 'settings' || activeView === 'pricing') && <SettingsView />}
          {activeView === 'architecture' && <ArchitectureView />}
          {activeView === 'admin' && <AdminControlCenterView />}
        </main>
      </div>

      <NewResearchModal />
      <OnboardingModal />
      <PricingModal
        isOpen={isPricingModalOpen}
        onClose={() => setIsPricingModalOpen(false)}
      />
      <ToastContainer />
    </div>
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
