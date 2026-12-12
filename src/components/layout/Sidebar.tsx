import React from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  LayoutDashboard,
  Search,
  Database,
  BrainCircuit,
  Megaphone,
  CheckSquare,
  TestTube2,
  Settings,
  X,
  Plus,
  Target,
  Building2,
  Network,
  ShieldCheck,
  Layers,
} from 'lucide-react';
import { BrandLogo } from '../brand/BrandLogo';

interface NavItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export const Sidebar: React.FC = () => {
  const {
    activeView,
    setActiveView,
    setSelectedJobId,
    isMobileNavOpen,
    setIsMobileNavOpen,
    setIsNewResearchModalOpen,
    user,
  } = useWorkspace();

  const isPlatformAdmin =
    user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN' || Boolean(user?.isFounder);

  const navGroups: NavGroup[] = [
    {
      title: 'Understand',
      items: [
        { id: 'overview', label: 'Command Center', icon: LayoutDashboard },
        { id: 'bi-hub', label: 'BI Copilot & Feed', icon: Layers, badge: 'OS' },
        { id: 'company', label: 'Company Intelligence', icon: Building2 },
        { id: 'research', label: 'Research Runs', icon: Search },
      ],
    },
    {
      title: 'Discover',
      items: [
        { id: 'intelligence', label: 'Competitor Matrix', icon: BrainCircuit },
        { id: 'war-room', label: 'Market War Room', icon: Target },
        { id: 'advantage', label: 'Advantage Graph', icon: Network },
      ],
    },
    {
      title: 'Decide',
      items: [
        { id: 'evidence', label: 'Evidence Library', icon: Database },
        { id: 'evaluation', label: 'Benchmarks & Audit', icon: TestTube2 },
      ],
    },
    {
      title: 'Execute',
      items: [
        { id: 'campaigns', label: 'Campaign Briefs', icon: Megaphone },
        { id: 'tasks', label: 'Action Tasks', icon: CheckSquare },
      ],
    },
    {
      title: 'System & Governance',
      items: [
        { id: 'settings', label: 'Settings & Billing', icon: Settings },
        ...(isPlatformAdmin
          ? [
              {
                id: 'admin',
                label: 'Admin Control',
                icon: ShieldCheck,
                badge: user?.isFounder ? 'Founder' : 'Admin',
              },
            ]
          : []),
      ],
    },
  ];

  const prefetchedViews = React.useRef<Set<string>>(new Set());
  const prefetchViewChunk = (id: string) => {
    if (prefetchedViews.current.has(id)) return;
    prefetchedViews.current.add(id);
    switch (id) {
      case 'overview': import('../overview/OverviewDashboard').catch(() => {}); break;
      case 'bi-hub': import('../bi/BiOperatingSystemView').catch(() => {}); break;
      case 'company': import('../company/CompanyIntelligenceDashboard').catch(() => {}); break;
      case 'research': import('../research/ResearchListView').catch(() => {}); break;
      case 'evidence': import('../evidence/EvidenceExplorerView').catch(() => {}); break;
      case 'war-room': import('../warroom/WarRoomView').catch(() => {}); break;
      case 'intelligence': import('../intelligence/IntelligenceView').catch(() => {}); break;
      case 'advantage': import('../advantage/IntelligenceAdvantageCenterView').catch(() => {}); break;
      case 'campaigns': import('../campaigns/CampaignsView').catch(() => {}); break;
      case 'tasks': import('../tasks/TasksView').catch(() => {}); break;
      case 'evaluation': import('../evaluation/EvaluationView').catch(() => {}); break;
      case 'settings': import('../settings/SettingsView').catch(() => {}); break;
      case 'admin': import('../admin/AdminControlCenterView').catch(() => {}); break;
    }
  };

  const handleNavigate = (id: string) => {
    if (id !== 'research') {
      setSelectedJobId(null);
    }
    setActiveView(id);
    setIsMobileNavOpen(false);
  };

  const renderGroups = (mobile = false) => (
    <div className="space-y-5">
      {navGroups.map((group) => (
        <div key={group.title} className="space-y-1">
          <div className="px-3 py-1 text-[11px] font-semibold text-[#64748B]">
            {group.title}
          </div>
          {group.items.map((item) => {
            const Icon = item.icon;
            const isSystemActive =
              item.id === 'evaluation' && ['evaluation', 'audit', 'architecture'].includes(activeView);
            const isActive = activeView === item.id || isSystemActive;
            return (
              <button
                key={item.id}
                type="button"
                id={mobile ? `mobile-nav-item-${item.id}` : `nav-item-${item.id}`}
                aria-current={isActive ? 'page' : undefined}
                onMouseEnter={() => prefetchViewChunk(item.id)}
                onFocus={() => prefetchViewChunk(item.id)}
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between px-3 rounded-lg text-[13px] font-medium transition-colors duration-150 cursor-pointer ${
                  mobile ? 'min-h-[44px] py-2.5' : 'py-2'
                } ${
                  isActive
                    ? 'bg-[#0B5D4B]/10 text-[#0B5D4B] font-semibold'
                    : 'text-[#334155] hover:bg-[#F1F5F9] hover:text-[#111210]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#0B5D4B]' : 'text-[#64748B]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#FAF6E8] text-[#7A5D0A] border border-[#E5D395] font-semibold shrink-0">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden md:flex md:w-60 lg:w-64 border-r border-[#E2E8F0] bg-white flex-col justify-between shrink-0 select-none sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto overflow-x-hidden">
        <nav aria-label="Workspace navigation" className="p-3.5 flex-1">{renderGroups(false)}</nav>

        <div className="p-3.5 border-t border-[#E2E8F0] bg-[#F8FAFC]">
          <button
            type="button"
            onClick={() => handleNavigate('architecture')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-white border border-transparent hover:border-[#E2E8F0] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[#0B5D4B]" />
              System Architecture
            </span>
            <span className="w-2 h-2 rounded-full bg-[#059669]" title="Operational" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {isMobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="dialog" aria-modal="true" aria-label="Workspace Navigation">
          <div
            onClick={() => setIsMobileNavOpen(false)}
            className="fixed inset-0 bg-[#0A0B0F]/55 backdrop-blur-[2px]"
          />

          <div className="relative w-4/5 max-w-xs bg-white h-full shadow-2xl flex flex-col justify-between z-10 border-r border-[#E2E8F0]">
            <div className="p-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <BrandLogo size="xs" variant="editorial" />
              <button
                type="button"
                onClick={() => setIsMobileNavOpen(false)}
                className="p-2 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 border-b border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => {
                  setIsNewResearchModalOpen(true);
                  setIsMobileNavOpen(false);
                }}
                className="w-full py-2.5 px-3 bg-[#0B5D4B] hover:bg-[#084739] text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Research Run</span>
              </button>
            </div>

            <nav aria-label="Mobile workspace navigation" className="p-3 overflow-y-auto flex-1">{renderGroups(true)}</nav>
          </div>
        </div>
      )}
    </>
  );
};
