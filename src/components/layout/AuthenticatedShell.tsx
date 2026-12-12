import React, { Suspense, lazy } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { SkeletonBlock } from '../ui/States';

const OverviewDashboard = lazy(() =>
  import('../overview/OverviewDashboard').then((m) => ({ default: m.OverviewDashboard }))
);
const WarRoomView = lazy(() =>
  import('../warroom/WarRoomView').then((m) => ({ default: m.WarRoomView }))
);
const ResearchListView = lazy(() =>
  import('../research/ResearchListView').then((m) => ({ default: m.ResearchListView }))
);
const EvidenceExplorerView = lazy(() =>
  import('../evidence/EvidenceExplorerView').then((m) => ({ default: m.EvidenceExplorerView }))
);
const IntelligenceView = lazy(() =>
  import('../intelligence/IntelligenceView').then((m) => ({ default: m.IntelligenceView }))
);
const CampaignsView = lazy(() =>
  import('../campaigns/CampaignsView').then((m) => ({ default: m.CampaignsView }))
);
const TasksView = lazy(() =>
  import('../tasks/TasksView').then((m) => ({ default: m.TasksView }))
);
const EvaluationView = lazy(() =>
  import('../evaluation/EvaluationView').then((m) => ({ default: m.EvaluationView }))
);
const AuditView = lazy(() =>
  import('../audit/AuditView').then((m) => ({ default: m.AuditView }))
);
const SettingsView = lazy(() =>
  import('../settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const ArchitectureView = lazy(() =>
  import('../architecture/ArchitectureView').then((m) => ({ default: m.ArchitectureView }))
);
const CompanyIntelligenceDashboard = lazy(() =>
  import('../company/CompanyIntelligenceDashboard').then((m) => ({
    default: m.CompanyIntelligenceDashboard,
  }))
);
const IntelligenceAdvantageCenterView = lazy(() =>
  import('../advantage/IntelligenceAdvantageCenterView').then((m) => ({
    default: m.IntelligenceAdvantageCenterView,
  }))
);
const AdminControlCenterView = lazy(() =>
  import('../admin/AdminControlCenterView').then((m) => ({ default: m.AdminControlCenterView }))
);
const BiOperatingSystemView = lazy(() =>
  import('../bi/BiOperatingSystemView').then((m) => ({ default: m.BiOperatingSystemView }))
);
const NewResearchModal = lazy(() =>
  import('../research/NewResearchModal').then((m) => ({ default: m.NewResearchModal }))
);
const OnboardingModal = lazy(() =>
  import('../auth/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const PricingModal = lazy(() =>
  import('../pricing/PricingModal').then((m) => ({ default: m.PricingModal }))
);

const RouteFallback: React.FC = () => (
  <div className="space-y-5" aria-label="Loading module">
    <div className="space-y-2 pb-5 border-b border-[#E2E8F0]">
      <SkeletonBlock className="h-8 w-64" />
      <SkeletonBlock className="h-4 w-96" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <SkeletonBlock className="h-36 w-full rounded-xl" />
      <SkeletonBlock className="h-36 w-full rounded-xl" />
      <SkeletonBlock className="h-36 w-full rounded-xl" />
    </div>
  </div>
);

export const AuthenticatedShell: React.FC = () => {
  const { activeView, isPricingModalOpen, setIsPricingModalOpen } = useWorkspace();

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col text-[#0F172A] font-sans antialiased">
      <Navbar />
      <div className="flex-1 flex flex-col md:flex-row">
        <Sidebar />
        <main className="flex-1 p-4 md:p-6 lg:p-10 pb-24 md:pb-10 max-w-7xl w-full mx-auto overflow-x-hidden overflow-y-auto">
          <Suspense fallback={<RouteFallback />}>
            {activeView === 'overview' && <OverviewDashboard />}
            {activeView === 'bi-hub' && <BiOperatingSystemView />}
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
          </Suspense>
        </main>
      </div>

      <Suspense fallback={null}>
        <NewResearchModal />
        <OnboardingModal />
        <PricingModal
          isOpen={isPricingModalOpen}
          onClose={() => setIsPricingModalOpen(false)}
        />
      </Suspense>
    </div>
  );
};
